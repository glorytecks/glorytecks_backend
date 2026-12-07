import { Request, Response } from 'express';
import https from 'https';
import { IncomingMessage } from 'http';
import { asyncHandler } from '../utils/asyncHandler';
import { ApiError } from '../utils/ApiError';
import { courseRepo, brochureRepo } from '../repositories';
import { CONTENT_STATUS } from '../constants';
import { cacheWrap, CACHE_TTL } from '../lib/cache';
import { logger } from '../config/logger';
import { env } from '../config/env';
import { isAllowedMediaHost } from '../utils/mediaUrl';

interface BrochureInfo {
  url: string;
  title: string;
}

/** Give up rather than hold a socket open indefinitely. */
const UPSTREAM_TIMEOUT_MS = 15_000;
/** Refuse to relay more than a brochure could plausibly be. */
const MAX_STREAM_BYTES = env.upload.docMaxBytes;
/** Cloudinary answers with a redirect in some delivery configurations. */
const MAX_REDIRECTS = 3;

/**
 * How long Vercel's CDN keeps a brochure it has fetched through this proxy:
 * one day, so repeat requests are answered by the CDN and never run this
 * function or stream the file again.
 *
 * Why it matters (2026-12-07): since the website moved to a Cloudflare Worker
 * on 2026-12-04, its /brochures/<slug>.pdf route asks this endpoint on EVERY
 * request (the Worker keeps no copy), and crawlers fetch the PDFs as readily
 * as people do. Each request streamed a 0.6-2.5 MB file through this function,
 * and PDFs do not compress: the backend's Fast Origin Transfer went from
 * ~10-30 MB to ~400 MB a day, with a function run per request. While the site
 * was on Vercel, its own CDN held each PDF for this same day
 * (main-website/lib/brochures.ts, BROCHURE_CDN_SECONDS).
 *
 * The cost is the same trade-off the site already accepted: for up to a day
 * the stored copy is still served when a brochure is REPLACED or REMOVED in
 * the admin, or its course is renamed (the file name comes from the title) or
 * unpublished. A brochure added to a course that had none is not delayed,
 * because a missing brochure (404) is never stored.
 *
 * To make any of those show at once, purge the tag `brochure-<course-slug>`
 * (Vercel → the backend project → CDN → Caches → Purge cache), or `*` for all.
 * A new backend deployment also starts with an empty cache.
 *
 * `Vercel-CDN-Cache-Control` is read by Vercel's CDN only and removed before
 * the response leaves it, so browsers and the website still see just the
 * Cache-Control below. Set on GET only: an answer to HEAD has no body, and
 * must never be stored where a GET could be served from it.
 */
const CDN_CACHE = 'max-age=86400';

/** The purge tag of one course's brochure. The slug is already [a-z0-9-]. */
const cdnCacheTag = (courseSlug: string) => `brochure-${courseSlug}`;

/**
 * Headers that describe one request, not the file. A stored copy is served to
 * everyone, so they must not be in it: the rate limiter's (`pk` there is a hash
 * of the first caller's address, and the counts are theirs) and the request id
 * (an error to quote, never this success).
 */
const PER_REQUEST_HEADERS = ['RateLimit', 'RateLimit-Policy', 'X-Request-Id'];

/** The headers that make an answer the file, removed again if the file fails before its first byte. */
const FILE_HEADERS = [
  'Content-Type',
  'Content-Disposition',
  'Content-Length',
  'Vercel-CDN-Cache-Control',
  'Vercel-Cache-Tag',
];

/** What Cloudinary sends a stored PDF as. Anything else is relayed but never stored. */
const STORABLE_UPSTREAM_TYPE = /^application\/(pdf|octet-stream)\b/i;

/**
 * Whether this answer may be stored by the CDN: a GET that storage answered
 * with the whole file (200, not a 206 part), unencoded, with its length
 * declared (checked against the relay limit just before), as a PDF or as
 * generic binary. A chunked reply has no declared length to check a stored
 * copy against, so it is relayed as before and not stored.
 */
function isStorable(req: Request, upstream: IncomingMessage, declaredLength: number): boolean {
  return (
    req.method === 'GET' &&
    upstream.statusCode === 200 &&
    !upstream.headers['content-encoding'] &&
    Number.isFinite(declaredLength) &&
    declaredLength > 0 &&
    STORABLE_UPSTREAM_TYPE.test(String(upstream.headers['content-type'] ?? ''))
  );
}

/**
 * Resolve the Cloudinary URL for a course brochure.
 *
 * Lookup order (unchanged):
 *  1. `courses.brochure_url` for the given slug.
 *  2. `brochures.file_url` where `course_slug` matches.
 *
 * The result is cached so repeated downloads don't hit the database each time.
 */
async function resolveBrochureUrl(courseSlug: string): Promise<BrochureInfo | null> {
  const cacheKey = `brochure:resolve:${courseSlug}`;

  return cacheWrap(cacheKey, CACHE_TTL.COURSES, async (): Promise<BrochureInfo | null> => {
    // 1. Check the course record first.
    const course = await courseRepo.findOne(
      { slug: courseSlug, status: CONTENT_STATUS.PUBLISHED },
      { fields: ['brochureUrl', 'title'] },
    );

    if (course?.brochureUrl) {
      return { url: course.brochureUrl, title: course.title ?? courseSlug };
    }

    // 2. Fall back to the standalone brochures table.
    const brochure = await brochureRepo.findOne(
      { courseSlug, isActive: true },
      { fields: ['fileUrl', 'title'] },
    );

    if (brochure?.fileUrl) {
      return { url: brochure.fileUrl, title: brochure.title ?? courseSlug };
    }

    return null;
  });
}

/**
 * Sanitise a string for use in a Content-Disposition filename.
 * Removes characters that are invalid or problematic in filenames — including
 * CR/LF, which would otherwise let a stored title inject response headers.
 */
function safeFilename(name: string): string {
  return (
    name
      .replace(/[^a-zA-Z0-9_\-. ]/g, '')
      .replace(/\s+/g, '-')
      .slice(0, 120) || 'brochure'
  );
}

/**
 * Decide whether we are willing to make a server-side request to `raw`.
 *
 * This endpoint is anonymous and it makes an outbound request on the caller's
 * behalf, so the stored URL is the pivot: whoever can write `brochure_url` can
 * otherwise aim the server at any address reachable from it — cloud metadata
 * endpoints, internal services, an attacker's collector — and read the reply
 * through the response body.
 *
 * Writes are constrained by `guardMediaUrls`, but this check is deliberately
 * repeated here rather than assumed: rows predating that guard, or written by
 * a future path that bypasses it, must still not become an SSRF primitive.
 */
function assertFetchable(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw ApiError.notFound('No brochure found for this course');
  }
  if (url.protocol !== 'https:' || !isAllowedMediaHost(url.hostname)) {
    logger.error('Brochure proxy refused a non-approved upstream URL', {
      host: url.hostname,
      protocol: url.protocol,
    });
    // Deliberately indistinguishable from "no brochure": the caller learns
    // nothing about what is stored or which hosts are approved.
    throw ApiError.notFound('No brochure found for this course');
  }
  return url;
}

/** GET the URL, following only redirects that stay on an approved host. */
function fetchUpstream(url: URL, depth = 0): Promise<IncomingMessage> {
  return new Promise<IncomingMessage>((resolve, reject) => {
    const request = https.get(
      url,
      { timeout: UPSTREAM_TIMEOUT_MS, headers: { Accept: 'application/pdf' } },
      (upstream) => {
        const status = upstream.statusCode ?? 0;

        if (status >= 300 && status < 400 && upstream.headers.location) {
          upstream.resume(); // drain
          if (depth >= MAX_REDIRECTS) {
            reject(ApiError.notFound('No brochure found for this course'));
            return;
          }
          let next: URL;
          try {
            next = new URL(upstream.headers.location, url);
          } catch {
            reject(ApiError.notFound('No brochure found for this course'));
            return;
          }
          // Re-validate every hop: an approved host redirecting elsewhere is
          // exactly the bypass this endpoint has to survive.
          if (next.protocol !== 'https:' || !isAllowedMediaHost(next.hostname)) {
            logger.error('Brochure proxy refused a redirect off the approved hosts', {
              host: next.hostname,
            });
            reject(ApiError.notFound('No brochure found for this course'));
            return;
          }
          fetchUpstream(next, depth + 1).then(resolve, reject);
          return;
        }

        if (status < 200 || status >= 300) {
          upstream.resume();
          logger.error('Brochure proxy: upstream returned an error status', { status });
          reject(ApiError.internal('Failed to fetch brochure file'));
          return;
        }

        resolve(upstream);
      },
    );

    request.on('timeout', () => {
      request.destroy();
      reject(ApiError.internal('Failed to fetch brochure file'));
    });
    request.on('error', (err) => {
      logger.error('Brochure proxy: connection error', { reason: err.message });
      reject(ApiError.internal('Could not connect to file storage'));
    });
  });
}

/**
 * Public controller that proxies/streams course brochure PDFs so that the
 * Cloudinary URL is never exposed to the end user's browser address bar.
 *
 * GET /api/v1/public/brochures/:courseSlug/download
 */
export const brochureProxyController = {
  stream: asyncHandler(async (req: Request, res: Response) => {
    const rawSlug = String(req.params.courseSlug ?? '').toLowerCase();
    // The slug becomes part of a Redis key on an anonymous, high-volume
    // endpoint; constrain it so a caller cannot mint unbounded cache entries
    // or smuggle separators into the key namespace.
    if (!/^[a-z0-9][a-z0-9-]{0,99}$/.test(rawSlug)) {
      throw ApiError.notFound('No brochure found for this course');
    }

    const info = await resolveBrochureUrl(rawSlug);
    if (!info) throw ApiError.notFound('No brochure found for this course');

    const url = assertFetchable(info.url);
    const filename = `${safeFilename(info.title)}-Brochure.pdf`;
    const disposition = req.query.dl === '1' ? 'attachment' : 'inline';

    const upstream = await fetchUpstream(url);

    try {
      // The upstream Content-Type is NOT forwarded. Whatever Cloudinary holds at
      // that path, this endpoint serves it from the API's own origin — the
      // origin that carries the admin refresh cookie and has CSP disabled. An
      // `image/svg+xml` or `text/html` reply relayed verbatim and rendered
      // inline would execute in that origin. This endpoint has exactly one
      // content type.
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      // Belt and braces: even a PDF viewer gets no ambient authority here.
      res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
      res.setHeader('Content-Disposition', `${disposition}; filename="${filename}"`);
      res.setHeader('Cache-Control', 'public, max-age=86400'); // 1 day

      const declaredLength = Number(upstream.headers['content-length']);
      if (Number.isFinite(declaredLength)) {
        if (declaredLength > MAX_STREAM_BYTES) {
          upstream.destroy();
          logger.error('Brochure proxy: upstream body exceeds the relay limit', {
            bytes: declaredLength,
          });
          throw ApiError.internal('Failed to fetch brochure file');
        }
        res.setHeader('Content-Length', String(declaredLength));
      }

      // Only a whole PDF that is about to be relayed may be offered to the CDN.
      if (isStorable(req, upstream, declaredLength)) {
        for (const name of PER_REQUEST_HEADERS) res.removeHeader(name);
        res.setHeader('Vercel-CDN-Cache-Control', CDN_CACHE);
        res.setHeader('Vercel-Cache-Tag', cdnCacheTag(rawSlug));
      }

      await new Promise<void>((resolve, reject) => {
        let relayed = 0;

        upstream.on('data', (chunk: Buffer) => {
          relayed += chunk.length;
          // A chunked reply declares no length, so enforce the cap as it flows.
          if (relayed > MAX_STREAM_BYTES) {
            upstream.destroy();
            res.destroy();
            reject(ApiError.internal('Failed to fetch brochure file'));
          }
        });
        upstream.on('error', (err) => {
          logger.error('Brochure proxy: stream error', { reason: err.message });
          reject(ApiError.internal('Error streaming brochure file'));
        });
        upstream.on('end', resolve);
        res.on('close', () => upstream.destroy());

        upstream.pipe(res);
      });
    } catch (err) {
      // Failed before the first byte: the error handler answers with JSON
      // instead. None of the file's headers belong on that answer, least of
      // all the CDN's permission to keep it, and its request id comes back.
      if (!res.headersSent) {
        for (const name of FILE_HEADERS) res.removeHeader(name);
        res.setHeader('Cache-Control', 'no-store');
        if (req.requestId) res.setHeader('X-Request-Id', req.requestId);
      }
      throw err;
    }
  }),
};
