import { gzip } from 'zlib';
import type { NextFunction, Request, Response } from 'express';

/**
 * Gzip JSON and text answers before they leave the function.
 *
 * Vercel bills Fast Origin Transfer on the bytes that pass between its CDN and
 * this function, in both directions. Its CDN compresses for the visitor, but
 * only AFTER the function has sent the full body: /public/categories left the
 * function as 102 KB and reached a browser as 29 KB, and the 102 KB is what was
 * billed. Compressing here makes the function send the small copy. The
 * callers all decode gzip on their own: the website's server (Cloudflare
 * Worker and build), the admin panel's browser and Vercel's CDN.
 *
 * Deliberately narrow:
 *   - only a body sent in one piece (`res.json` / `res.send`); anything
 *     written in parts, such as the brochure PDF stream, passes untouched;
 *   - only JSON, XML and text, the types that shrink (PDFs and images don't);
 *   - only from COMPRESS_MIN_BYTES up, where the gzip framing pays for itself;
 *   - never a HEAD, a 204 or 304, or a body that already has an encoding;
 *   - only when the caller's Accept-Encoding allows gzip.
 * If compression fails the original body is sent as it was.
 *
 * No dependency: Node's zlib, and Express's own Accept-Encoding parsing.
 */
export const COMPRESS_MIN_BYTES = 1024;

const COMPRESSIBLE_TYPE = /^(application\/(json|xml|[a-z0-9.+-]*\+(json|xml))|text\/)/i;

/** gzip level 6: zlib's default, close to the smallest output at low CPU. */
const GZIP_LEVEL = 6;

type EndArgs = [chunk?: unknown, encoding?: unknown, callback?: unknown];

export function compressJson(req: Request, res: Response, next: NextFunction): void {
  if (req.method === 'HEAD') return next();

  const originalWrite = res.write;
  const originalEnd = res.end;
  let writtenInParts = false;

  res.write = function write(this: Response, ...args: unknown[]) {
    writtenInParts = true;
    return (originalWrite as (...a: unknown[]) => boolean).apply(this, args);
  } as typeof res.write;

  res.end = function end(this: Response, ...args: EndArgs) {
    const passThrough = () => (originalEnd as (...a: unknown[]) => Response).apply(this, args);
    const [chunk, encoding, callback] = args;

    if (writtenInParts || res.headersSent) return passThrough();
    if (chunk === undefined || chunk === null || typeof chunk === 'function') return passThrough();
    if (typeof chunk !== 'string' && !Buffer.isBuffer(chunk)) return passThrough();
    if (res.statusCode === 204 || res.statusCode === 304) return passThrough();
    if (res.getHeader('Content-Encoding')) return passThrough();

    const type = String(res.getHeader('Content-Type') ?? '');
    if (!COMPRESSIBLE_TYPE.test(type)) return passThrough();

    const body = Buffer.isBuffer(chunk)
      ? chunk
      : Buffer.from(chunk, typeof encoding === 'string' ? (encoding as BufferEncoding) : 'utf8');
    if (body.length < COMPRESS_MIN_BYTES) return passThrough();

    // The answer depends on Accept-Encoding from here on, whichever way this
    // request goes, so no shared cache may hand a gzip copy to a caller that
    // did not ask for one.
    res.vary('Accept-Encoding');
    if (!req.acceptsEncodings('gzip')) return passThrough();

    const done = typeof callback === 'function' ? callback : typeof encoding === 'function' ? encoding : undefined;
    gzip(body, { level: GZIP_LEVEL }, (err, zipped) => {
      if (err || res.headersSent) {
        (originalEnd as (...a: unknown[]) => Response).call(res, body, done);
        return;
      }
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Content-Length', zipped.length);
      (originalEnd as (...a: unknown[]) => Response).call(res, zipped, done);
    });
    return res;
  } as typeof res.end;

  next();
}
