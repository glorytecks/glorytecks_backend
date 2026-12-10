import './setup';
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import { gunzipSync } from 'zlib';
import { AddressInfo } from 'net';
import express from 'express';
import { compressJson, COMPRESS_MIN_BYTES } from '../src/middlewares/compressJson';
import app from '../src/app';

/**
 * middlewares/compressJson: JSON leaves the function gzipped when the caller
 * accepts it, so Vercel's Fast Origin Transfer counts the small copy. Every
 * other kind of answer must pass through byte for byte.
 */

const big = { success: true, data: Array.from({ length: 200 }, (_, i) => ({ slug: `post-${i}`, title: 'A title' })) };
const small = { success: true, data: { ok: true } };
const pdf = Buffer.alloc(4096, 0x25);

const mini = express();
mini.use(compressJson);
mini.get('/big', (_req, res) => res.json(big));
mini.get('/small', (_req, res) => res.json(small));
mini.get('/pdf', (_req, res) => res.type('application/pdf').send(pdf));
mini.get('/parts', (_req, res) => {
  res.type('application/json');
  res.write(JSON.stringify(big).slice(0, 2000));
  res.end(JSON.stringify(big).slice(2000));
});
mini.get('/encoded', (_req, res) => {
  res.set('Content-Encoding', 'br').type('application/json').send(Buffer.alloc(2048, 1));
});
mini.get('/empty', (_req, res) => res.status(204).end());

interface Reply {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: Buffer;
}

function call(base: string, path: string, headers: Record<string, string> = {}, method = 'GET'): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const url = new URL(base + path);
    const req = http.request(
      { hostname: url.hostname, port: url.port, path: url.pathname + url.search, method, headers },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks) }));
      },
    );
    req.on('error', reject);
    req.end();
  });
}

let server: http.Server;
let base: string;
let appServer: http.Server;
let appBase: string;

test.before(async () => {
  server = http.createServer(mini);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  appServer = http.createServer(app);
  await new Promise<void>((resolve) => appServer.listen(0, '127.0.0.1', resolve));
  appBase = `http://127.0.0.1:${(appServer.address() as AddressInfo).port}`;
});

test.after(() => {
  server.close();
  appServer.close();
});

test('a large JSON answer is gzipped for a caller that accepts gzip', async () => {
  const r = await call(base, '/big', { 'Accept-Encoding': 'gzip, deflate, br' });
  assert.equal(r.status, 200);
  assert.equal(r.headers['content-encoding'], 'gzip');
  assert.match(String(r.headers.vary), /Accept-Encoding/i);
  assert.equal(Number(r.headers['content-length']), r.body.length);
  const plain = gunzipSync(r.body);
  assert.deepEqual(JSON.parse(plain.toString('utf8')), big);
  assert.ok(r.body.length < plain.length / 3, `expected a much smaller body, got ${r.body.length} of ${plain.length}`);
});

test('without Accept-Encoding the same answer is sent as plain JSON, marked as varying', async () => {
  const r = await call(base, '/big');
  assert.equal(r.headers['content-encoding'], undefined);
  assert.match(String(r.headers.vary), /Accept-Encoding/i);
  assert.deepEqual(JSON.parse(r.body.toString('utf8')), big);
  assert.equal(Number(r.headers['content-length']), r.body.length);
});

test('gzip refused with q=0, or identity only, means plain JSON', async () => {
  for (const ae of ['gzip;q=0', 'identity', 'br']) {
    const r = await call(base, '/big', { 'Accept-Encoding': ae });
    assert.equal(r.headers['content-encoding'], undefined, ae);
    assert.deepEqual(JSON.parse(r.body.toString('utf8')), big, ae);
  }
});

test(`an answer under ${COMPRESS_MIN_BYTES} bytes is not compressed`, async () => {
  const r = await call(base, '/small', { 'Accept-Encoding': 'gzip' });
  assert.equal(r.headers['content-encoding'], undefined);
  assert.deepEqual(JSON.parse(r.body.toString('utf8')), small);
});

test('a PDF passes through untouched', async () => {
  const r = await call(base, '/pdf', { 'Accept-Encoding': 'gzip' });
  assert.equal(r.headers['content-encoding'], undefined);
  assert.equal(r.headers['content-type'], 'application/pdf');
  assert.ok(r.body.equals(pdf));
});

test('an answer written in parts (a stream) passes through untouched', async () => {
  const r = await call(base, '/parts', { 'Accept-Encoding': 'gzip' });
  assert.equal(r.headers['content-encoding'], undefined);
  assert.deepEqual(JSON.parse(r.body.toString('utf8')), big);
});

test('a body that already has an encoding is left alone', async () => {
  const r = await call(base, '/encoded', { 'Accept-Encoding': 'gzip' });
  assert.equal(r.headers['content-encoding'], 'br');
  assert.equal(r.body.length, 2048);
});

test('HEAD, 204 and 304 answers carry no compressed body', async () => {
  const head = await call(base, '/big', { 'Accept-Encoding': 'gzip' }, 'HEAD');
  assert.equal(head.headers['content-encoding'], undefined);
  assert.equal(head.body.length, 0);

  const empty = await call(base, '/empty', { 'Accept-Encoding': 'gzip' });
  assert.equal(empty.status, 204);
  assert.equal(empty.body.length, 0);

  const first = await call(base, '/big', { 'Accept-Encoding': 'gzip' });
  const etag = String(first.headers.etag);
  assert.ok(etag, 'Express sets an ETag on JSON');
  const again = await call(base, '/big', { 'Accept-Encoding': 'gzip', 'If-None-Match': etag });
  assert.equal(again.status, 304);
  assert.equal(again.body.length, 0);
  assert.equal(again.headers['content-encoding'], undefined);
});

test('the real app compresses its JSON answers (mounted in app.ts)', async () => {
  // The 404 answer is small, so ask for an unknown public path with a long
  // name: the body stays under the threshold and must come back plain...
  const plain = await call(appBase, '/api/v1/public/no-such-thing', { 'Accept-Encoding': 'gzip' });
  assert.equal(plain.status, 404);
  assert.equal(plain.headers['content-encoding'], undefined);
  JSON.parse(plain.body.toString('utf8'));
  // ...and the middleware is in the app's stack, ahead of the routers.
  const stack = (app as unknown as { _router: { stack: { handle: unknown }[] } })._router.stack;
  const at = stack.findIndex((layer) => layer.handle === compressJson);
  assert.ok(at >= 0, 'compressJson is mounted');
  assert.ok(at < stack.findIndex((layer) => (layer.handle as { name?: string }).name === 'router'), 'before the routers');
});
