import './setup';
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import https from 'https';
import { EventEmitter } from 'events';
import { PassThrough } from 'stream';
import { AddressInfo } from 'net';
import app from '../src/app';
import { courseRepo, brochureRepo, settingsRepo } from '../src/repositories';

/**
 * The brochure proxy's CDN copy (brochure.controller.ts, CDN_CACHE).
 *
 * The website on Cloudflare asks this endpoint for the PDF on every request,
 * so the copy Vercel's CDN keeps is what stops each one from running the
 * function and streaming the file again. These tests pin down WHICH answers
 * may be stored: a whole PDF fetched with GET, and nothing else.
 */

let server: http.Server;
let base: string;

test.before(async () => {
  server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1`;
});

test.after(() => server.close());
test.afterEach(() => mock.restoreAll());

interface Reply {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: Buffer;
}

function call(path: string, method = 'GET'): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const url = new URL(base + path);
    const req = http.request(
      { hostname: url.hostname, port: url.port, path: url.pathname + url.search, method },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () =>
          resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks) }),
        );
      },
    );
    req.on('error', reject);
    req.end();
  });
}

const PDF = Buffer.from('%PDF-1.7\n% a small stand-in for a course brochure\n%%EOF\n');

/** A course whose brochure is stored at an approved host. */
function storedBrochure() {
  mock.method(courseRepo, 'findOne', async () => ({
    brochureUrl: 'https://res.cloudinary.com/test-cloud/raw/upload/brochure.pdf',
    title: 'Data Science',
  }));
  mock.method(brochureRepo, 'findOne', async () => null);
}

/** No brochure anywhere: the proxy's 404. */
function noBrochure() {
  mock.method(courseRepo, 'findOne', async () => ({ brochureUrl: null, title: 'Data Science' }));
  mock.method(brochureRepo, 'findOne', async () => null);
}

interface StorageReply {
  status?: number;
  /** The Content-Length storage declares; `null` for a chunked reply that declares none. */
  declaredLength?: number | null;
  type?: string;
  /** Any other headers storage sends. */
  headers?: Record<string, string>;
  /** Break the transfer before its first byte, once the proxy is listening. */
  failFirst?: boolean;
  /** Send this many bytes of `body`, then break the transfer. */
  cutAfter?: number;
}

/**
 * Answer the proxy's outbound request with `body` (status 200, a PDF of its
 * own length) instead of reaching the network. Counts the requests, so a test
 * can see one was made.
 */
function storageAnswers(body: Buffer, reply: StorageReply = {}): { requests: number } {
  const { status = 200, declaredLength = body.length, type = 'application/pdf', failFirst = false, cutAfter } = reply;
  const seen = { requests: 0 };
  mock.method(https, 'get', (_url: unknown, _options: unknown, onResponse: (res: unknown) => void) => {
    seen.requests++;
    const headers: Record<string, string> = { 'content-type': type, ...reply.headers };
    if (declaredLength !== null) headers['content-length'] = String(declaredLength);
    const upstream = Object.assign(new PassThrough(), { statusCode: status, headers });
    const request = Object.assign(new EventEmitter(), { destroy: () => {} });
    process.nextTick(() => {
      onResponse(upstream);
      if (failFirst) {
        setImmediate(() => upstream.destroy(new Error('socket hang up')));
      } else if (cutAfter !== undefined) {
        upstream.write(body.subarray(0, cutAfter));
        setImmediate(() => upstream.destroy(new Error('aborted')));
      } else {
        upstream.end(body);
      }
    });
    return request;
  });
  return seen;
}

/**
 * GET `path` and wait for the connection to close, however it ends: for an
 * answer the proxy has to cut off part-way, which `call` would see as an error.
 */
function callUntilClosed(
  path: string,
): Promise<{ status: number; headers: http.IncomingHttpHeaders; bytes: number; complete: boolean }> {
  return new Promise((resolve, reject) => {
    const url = new URL(base + path);
    const req = http.request(
      { hostname: url.hostname, port: url.port, path: url.pathname + url.search, method: 'GET' },
      (res) => {
        let bytes = 0;
        res.on('data', (c: Buffer) => {
          bytes += c.length;
        });
        res.on('error', () => {}); // the cut-off connection is what this test expects
        res.on('close', () =>
          resolve({ status: res.statusCode ?? 0, headers: res.headers, bytes, complete: res.complete }),
        );
      },
    );
    req.on('error', reject);
    req.end();
  });
}

/** Headers about one caller and one request, which a copy served to everyone must not carry. */
const PER_REQUEST = ['ratelimit', 'ratelimit-policy', 'x-request-id'];

test('a brochure fetched with GET may be kept by the CDN for a day', async () => {
  storedBrochure();
  const storage = storageAnswers(PDF);

  const res = await call('/public/brochures/data-science/download');

  assert.equal(res.status, 200);
  assert.equal(storage.requests, 1, 'the file came from storage once');
  assert.deepEqual(res.body, PDF, 'the whole file is relayed unchanged');
  assert.equal(res.headers['content-type'], 'application/pdf');
  assert.equal(res.headers['content-length'], String(PDF.length));
  assert.equal(res.headers['vercel-cdn-cache-control'], 'max-age=86400');
  // The tag the owner purges to show a replaced brochure at once.
  assert.equal(res.headers['vercel-cache-tag'], 'brochure-data-science');
  // What browsers and the website see is unchanged.
  assert.equal(res.headers['cache-control'], 'public, max-age=86400');
  assert.equal(res.headers['set-cookie'], undefined, 'a response with a cookie is never cached');
  for (const name of PER_REQUEST) {
    assert.equal(res.headers[name], undefined, `${name} would reach every later visitor`);
  }
});

test('an answer that is not stored keeps its per-request headers', async () => {
  // The other side of the test above: the limiter and the request id are
  // active here, so their absence there is the stored copy's doing.
  storedBrochure();
  storageAnswers(PDF);

  const res = await call('/public/brochures/data-science/download', 'HEAD');

  for (const name of PER_REQUEST) assert.ok(res.headers[name], `${name} is set on an ordinary answer`);
});

test('a HEAD answer is never offered to the CDN', async () => {
  storedBrochure();
  storageAnswers(PDF);

  const res = await call('/public/brochures/data-science/download', 'HEAD');

  assert.equal(res.status, 200);
  assert.equal(res.body.length, 0);
  assert.equal(res.headers['vercel-cdn-cache-control'], undefined);
  assert.equal(res.headers['vercel-cache-tag'], undefined);
});

test("Cloudinary's generic binary type is stored like a PDF", async () => {
  storedBrochure();
  storageAnswers(PDF, { type: 'application/octet-stream' });

  const res = await call('/public/brochures/data-science/download');

  assert.equal(res.status, 200);
  assert.equal(res.headers['content-type'], 'application/pdf');
  assert.equal(res.headers['vercel-cdn-cache-control'], 'max-age=86400');
});

test('a reply that declares no length is relayed but not stored', async () => {
  // Without a declared length nothing tells a cache that a copy is whole.
  storedBrochure();
  storageAnswers(PDF, { declaredLength: null });

  const res = await call('/public/brochures/data-science/download');

  assert.equal(res.status, 200);
  assert.deepEqual(res.body, PDF);
  assert.equal(res.headers['vercel-cdn-cache-control'], undefined);
  assert.equal(res.headers['vercel-cache-tag'], undefined);
});

test('a stored file that is not a PDF is relayed as before but not stored', async () => {
  storedBrochure();
  const page = Buffer.from('<html><body>not a brochure</body></html>');
  storageAnswers(page, { type: 'text/html; charset=utf-8' });

  const res = await call('/public/brochures/data-science/download');

  assert.equal(res.status, 200);
  // The upstream type is never forwarded (brochure.controller.ts).
  assert.equal(res.headers['content-type'], 'application/pdf');
  assert.equal(res.headers['vercel-cdn-cache-control'], undefined);
  assert.equal(res.headers['vercel-cache-tag'], undefined);
});

test('an empty file is relayed but not stored', async () => {
  storedBrochure();
  storageAnswers(Buffer.alloc(0));

  const res = await call('/public/brochures/data-science/download');

  assert.equal(res.status, 200);
  assert.equal(res.body.length, 0);
  assert.equal(res.headers['vercel-cdn-cache-control'], undefined);
  assert.equal(res.headers['vercel-cache-tag'], undefined);
});

test('only a whole, unencoded file from storage is stored', async () => {
  // A part of the file (206) or an encoded body is relayed, but a copy of it
  // must never stand in for the file for a day.
  storedBrochure();
  storageAnswers(PDF, { status: 206, headers: { 'content-range': `bytes 0-${PDF.length - 1}/999999` } });
  const part = await call('/public/brochures/data-science/download');
  assert.equal(part.headers['vercel-cdn-cache-control'], undefined, 'a 206 part is not stored');

  mock.restoreAll();
  storedBrochure();
  storageAnswers(PDF, { headers: { 'content-encoding': 'gzip' } });
  const encoded = await call('/public/brochures/data-science/download');
  assert.equal(encoded.headers['vercel-cdn-cache-control'], undefined, 'an encoded body is not stored');
});

test('a transfer that breaks part-way is cut off, never ended as if whole', async () => {
  // Once the first bytes have gone the answer cannot become an error any more.
  // It must then end as an incomplete message (declared length not reached,
  // connection closed), which no cache keeps, rather than as a short "file".
  storedBrochure();
  const big = Buffer.concat([PDF, Buffer.alloc(64 * 1024, 0x20)]);
  storageAnswers(big, { cutAfter: 16 * 1024 });

  const res = await callUntilClosed('/public/brochures/data-science/download');

  assert.equal(res.status, 200);
  assert.equal(res.headers['content-length'], String(big.length));
  assert.equal(res.complete, false, 'the message is visibly incomplete');
  assert.ok(res.bytes < big.length, `only part of the file arrived (${res.bytes} of ${big.length})`);
});

test('a transfer that breaks before its first byte answers as an error, not as the file', async () => {
  storedBrochure();
  storageAnswers(PDF, { failFirst: true });

  const res = await call('/public/brochures/data-science/download');

  assert.ok(res.status >= 500, `a broken transfer is a server error, got ${res.status}`);
  assert.equal(res.headers['vercel-cdn-cache-control'], undefined);
  assert.equal(res.headers['vercel-cache-tag'], undefined);
  assert.equal(res.headers['content-disposition'], undefined);
  assert.match(String(res.headers['content-type']), /^application\/json/);
  assert.equal(res.headers['cache-control'], 'no-store');
  assert.ok(res.headers['x-request-id'], 'the error can still be quoted to support');
  const body = JSON.parse(res.body.toString('utf8')) as { success: boolean; requestId?: string };
  assert.equal(body.success, false);
  assert.equal(body.requestId, res.headers['x-request-id']);
});

test('a course with no brochure is a 404 the CDN may not keep', async () => {
  // Otherwise a brochure uploaded afterwards would stay missing for a day.
  noBrochure();
  const storage = storageAnswers(PDF);

  const res = await call('/public/brochures/data-science/download');

  assert.equal(res.status, 404);
  assert.equal(storage.requests, 0, 'storage is not asked when there is no file');
  assert.equal(res.headers['vercel-cdn-cache-control'], undefined);
  assert.match(String(res.headers['cache-control']), /s-maxage=0/);
});

test('a storage failure is not offered to the CDN', async () => {
  storedBrochure();
  storageAnswers(Buffer.from('gone'), { status: 404 });

  const res = await call('/public/brochures/data-science/download');

  assert.ok(res.status >= 500, `a missing upstream file is a server error, got ${res.status}`);
  assert.equal(res.headers['vercel-cdn-cache-control'], undefined);
  assert.doesNotMatch(String(res.headers['cache-control']), /max-age=86400/);
});

test('a file over the relay limit is refused without a CDN copy', async () => {
  // The size check runs after the PDF headers are set; the refusal must not
  // carry the CDN's permission with it.
  storedBrochure();
  storageAnswers(PDF, { declaredLength: 1024 * 1024 * 1024 });

  const res = await call('/public/brochures/data-science/download');

  assert.ok(res.status >= 500, `an over-size file is a server error, got ${res.status}`);
  assert.equal(res.headers['vercel-cdn-cache-control'], undefined);
  assert.equal(res.headers['vercel-cache-tag'], undefined);
  // Nor is the refusal dressed as the file, or kept for a day anywhere.
  assert.match(String(res.headers['content-type']), /^application\/json/);
  assert.equal(res.headers['cache-control'], 'no-store');
});

test('the JSON reads keep revalidating at the origin', async () => {
  // The CDN copy is for the brochure file only. The public JSON reads stay
  // uncached at the edge on purpose (public.routes.ts, REVALIDATE_AT_ORIGIN).
  mock.method(settingsRepo, 'get', async () => ({ siteName: 'Glory Tecks' }));

  const settings = await call('/public/settings');

  assert.equal(settings.status, 200, 'a real answer, not an error page');
  assert.equal(settings.headers['vercel-cdn-cache-control'], undefined);
  assert.equal(settings.headers['vercel-cache-tag'], undefined);
  assert.match(String(settings.headers['cache-control']), /s-maxage=0/);
});
