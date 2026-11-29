import './setup';
import { DB, SUBJECT, resetDb } from './pageSeoTestEnv';
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import jwt from 'jsonwebtoken';
import { AddressInfo } from 'net';
import app from '../src/app';
import { todayInIndia } from '../src/lib/blogDates';

/**
 * Blog dates through the API (2026-11-28, once `written_date` exists): `date`
 * is the public publish date and `writtenDate` the admin's writing day. A
 * draft's first publish — by status change, bulk Publish or an editor save —
 * makes the publish day public and keeps the writing day; nothing else moves
 * a date. The public API never shows the written date. Runs on the in-memory
 * PostgREST stand-in; site refreshes are not configured here.
 */

let server: http.Server;
let base: string;

test.before(async () => {
  process.env.SITE_REVALIDATE_URL = '';
  server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1`;
});

test.after(() => {
  server.close();
});

const token = () => jwt.sign({ sub: SUBJECT.admin, aud: 'authenticated' }, process.env.SUPABASE_JWT_SECRET as string, { expiresIn: '1h' });

async function call(method: string, path: string, body?: unknown, auth = true) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: `Bearer ${token()}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const raw = await res.text();
  return { status: res.status, raw, json: raw ? JSON.parse(raw) : null };
}

const now = '2026-11-23T05:00:00.000Z';
const id = (n: number) => `d3000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const post = (n: number, over: Record<string, unknown> = {}) => ({
  id: id(n),
  slug: `post-${n}`,
  title: `Post ${n}`,
  category: 'Data Science',
  category_slug: 'data-science',
  status: 'draft',
  published_at: null,
  date: '2026-11-23',
  updated: '2026-11-23',
  written_date: null,
  tags: [],
  content: [],
  created_at: now,
  updated_at: now,
  ...over,
});
const row = (n: number) => DB.blogs.find((r) => r.id === id(n)) as Record<string, unknown>;

test('a draft written on 23-11 and published today shows today, and keeps 23-11 as written', async () => {
  resetDb({ blogs: [post(1)] });
  const res = await call('PATCH', `/blogs/${id(1)}/status`, { status: 'published' });
  assert.equal(res.status, 200, res.raw);
  const today = todayInIndia();
  assert.equal(row(1).date, today);
  assert.equal(row(1).written_date, '2026-11-23');
  assert.equal(row(1).updated, today);
  assert.ok(row(1).published_at, 'publishedAt is stamped as before');
});

test('the bulk Publish does the same, and leaves a post published before as it is', async () => {
  resetDb({
    blogs: [
      post(2),
      post(3, { status: 'draft', published_at: '2026-05-06T10:00:00.000Z', date: '2026-05-06', updated: '2026-05-06' }),
    ],
  });
  const res = await call('POST', '/blogs/bulk-status', { ids: [id(2), id(3)], status: 'published' });
  assert.equal(res.status, 200, res.raw);
  assert.equal(row(2).date, todayInIndia());
  assert.equal(row(2).written_date, '2026-11-23');
  // Published once already (then moved to draft): its public date never moves.
  assert.equal(row(3).date, '2026-05-06');
  assert.equal(row(3).written_date, null);
});

test('a publish date chosen in the editor before publishing is kept', async () => {
  resetDb({ blogs: [post(4)] });
  const res = await call('PUT', `/blogs/${id(4)}`, { status: 'published', date: '2026-12-01', writtenDate: '2026-11-23' });
  assert.equal(res.status, 200, res.raw);
  assert.equal(row(4).date, '2026-12-01');
  assert.equal(row(4).written_date, '2026-11-23');
  assert.equal(row(4).updated, '2026-12-01');
});

test('moving a published post’s publish date drags "updated" along, and keeps the written date', async () => {
  resetDb({ blogs: [post(5, { status: 'published', published_at: now })] });
  const res = await call('PUT', `/blogs/${id(5)}`, { date: '2026-12-05', writtenDate: '2026-11-23' });
  assert.equal(res.status, 200, res.raw);
  assert.equal(row(5).date, '2026-12-05');
  assert.equal(row(5).updated, '2026-12-05');
  assert.equal(row(5).written_date, '2026-11-23');
});

test('the admin sees the written date; the public API never does', async () => {
  resetDb({ blogs: [post(6, { status: 'published', published_at: now, written_date: '2026-11-20' })] });
  const admin = await call('GET', `/blogs/${id(6)}`);
  assert.equal(admin.status, 200, admin.raw);
  assert.equal(admin.json.data.writtenDate, '2026-11-20');

  const pub = await call('GET', '/public/blogs/post-6', undefined, false);
  assert.equal(pub.status, 200, pub.raw);
  assert.equal(pub.json.data.date, '2026-11-23');
  assert.equal('writtenDate' in pub.json.data, false);
});

test('a post with no written date yet still comes back to the admin with the key, as null', async () => {
  // The editor shows its Dates box only when the key is there (the mapper
  // leaves null fields out, so the service adds it).
  resetDb({ blogs: [post(8, { status: 'published', published_at: now })] });
  const admin = await call('GET', `/blogs/${id(8)}`);
  assert.equal(admin.status, 200, admin.raw);
  assert.equal('writtenDate' in admin.json.data, true);
  assert.equal(admin.json.data.writtenDate, null);
});

test('a written date that is not a date is refused', async () => {
  resetDb({ blogs: [post(7)] });
  const res = await call('PUT', `/blogs/${id(7)}`, { writtenDate: 'yesterday' });
  assert.equal(res.status, 422, res.raw);
  assert.equal(res.json.errors[0].field, 'writtenDate');
});
