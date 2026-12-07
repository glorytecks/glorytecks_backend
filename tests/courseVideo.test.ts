import './setup';
import { DB, IDS, SUBJECT, WRITES, resetDb } from './pageSeoTestEnv';
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import jwt from 'jsonwebtoken';
import { AddressInfo } from 'net';
import app from '../src/app';
import { coursesTable } from '../src/db/schema';
import { keepsCourseVideo, youtubeVideoId } from '../src/lib/courseVideo';
import { LIMITS } from '../src/validators/common';

/**
 * Course video (owner's request, 2026-12-07): a YouTube link set in the admin
 * course editor, shown on the course page above Prerequisites & Eligibility.
 *
 * Runs against the in-memory PostgREST (pageSeoTestEnv), which records every
 * write, so each test asserts what reached the database as well as the reply.
 *
 * The column has a switch (lib/courseVideo.ts): the courses TableDef's
 * `videoUrl` entry, added only once the live database has the column. The
 * tests set it each way and put back what the code ships with.
 */

const ID = 'aj1u0IiVZpI';
const LINK = `https://www.youtube.com/watch?v=${ID}`;

const SHIPPED = keepsCourseVideo();
function setSwitch(on: boolean) {
  if (on) coursesTable.columns.videoUrl = 'video_url';
  else delete coursesTable.columns.videoUrl;
}

let server: http.Server;
let base: string;

test.before(async () => {
  server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
test.after(() => {
  setSwitch(SHIPPED);
  server.close();
});
test.beforeEach(() => {
  resetDb({ course_categories: [{ id: 'cat-1', slug: 'data', name: 'Data', is_active: true, order_index: 0 }] });
  setSwitch(true);
});

const token = () =>
  jwt.sign({ sub: SUBJECT.admin, aud: 'authenticated' }, process.env.SUPABASE_JWT_SECRET as string, { expiresIn: '1h' });

async function call(path: string, opts: { method?: string; body?: unknown; auth?: boolean } = {}) {
  const res = await fetch(base + path, {
    method: opts.method ?? 'GET',
    headers: {
      ...(opts.auth === false ? {} : { Authorization: `Bearer ${token()}` }),
      ...(opts.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const raw = await res.text();
  return { status: res.status, raw, json: raw ? JSON.parse(raw) : null };
}

const save = (body: Record<string, unknown>) =>
  call(`/api/v1/courses/${IDS.course}`, { method: 'PUT', body });
const stored = () => DB.courses.find((c) => c.id === IDS.course) as Record<string, unknown>;
const publicCourse = async () => (await call('/api/v1/public/courses/data-science', { auth: false })).json.data;
const courseWrites = () => WRITES.filter((w) => w.table === 'courses');

/* ── The link ─────────────────────────────────────────────────────────────── */

test('reads the video from every link YouTube gives for one video, and nothing else', () => {
  for (const link of [
    LINK,
    `${LINK}&t=42s&si=abc`,
    `https://youtube.com/watch?v=${ID}`,
    `https://m.youtube.com/watch?v=${ID}`,
    `https://youtu.be/${ID}?si=share`,
    `https://www.youtube.com/shorts/${ID}`,
    `https://www.youtube.com/live/${ID}`,
    `https://www.youtube.com/embed/${ID}`,
    `https://www.youtube-nocookie.com/embed/${ID}`,
    `https://youtu.be/${ID}/`, // one trailing slash
    `https://www.youtube.com/shorts/${ID}/`,
  ]) {
    assert.equal(youtubeVideoId(link), ID, link);
  }
  for (const link of [
    '',
    ID,
    'https://www.youtube.com/@glorytecks',
    'https://www.youtube.com/playlist?list=PL1234567890',
    'https://www.youtube.com/c/abcdefghijk',
    'https://www.youtube.com/watch?v=short',
    'https://youtube.com.evil.example/watch?v=aj1u0IiVZpI',
    'https://vimeo.com/123456789',
    'javascript:alert(1)//https://youtu.be/aj1u0IiVZpI',
    // 11-character words that are a playlist or channel player, not a video
    'https://www.youtube.com/embed/videoseries?list=PL1234567890',
    'https://www.youtube.com/embed/live_stream?channel=UC1234567890abcdefghijkl',
    // a doubled slash, and a link naming two videos: the pages would disagree on which
    `https://youtu.be//${ID}`,
    `https://www.youtube.com//watch?v=${ID}`,
    'https://www.youtube.com/embed/AAAAAAAAAAA?v=BBBBBBBBBBB',
    null,
    42,
  ]) {
    assert.equal(youtubeVideoId(link), null, String(link));
  }
});

/* ── Saving ───────────────────────────────────────────────────────────────── */

test('a YouTube link is saved trimmed, and the course page gets it', async () => {
  const res = await save({ videoUrl: `  ${LINK}  ` });
  assert.equal(res.status, 200, res.raw);
  assert.equal(res.json.data.videoUrl, LINK);
  assert.equal(stored().video_url, LINK);
  assert.equal((await publicCourse()).videoUrl, LINK);
});

test('an empty box removes the video: null in the database, no key on the course page', async () => {
  stored().video_url = LINK;
  for (const videoUrl of ['', '   ', null]) {
    WRITES.length = 0;
    const res = await save({ videoUrl });
    assert.equal(res.status, 200, res.raw);
    assert.equal(stored().video_url, null, JSON.stringify(videoUrl));
    assert.equal((courseWrites()[0]?.body as Record<string, unknown>)?.video_url, null);
    assert.equal('videoUrl' in (await publicCourse()), false);
  }
});

test('a save that does not mention the video leaves it alone', async () => {
  stored().video_url = LINK;
  const res = await save({ tagline: 'A new tagline' });
  assert.equal(res.status, 200, res.raw);
  assert.equal(stored().video_url, LINK);
  assert.equal('video_url' in (courseWrites()[0]?.body as Record<string, unknown>), false);
});

test('anything but one YouTube video is refused with 422, and nothing is written', async () => {
  for (const videoUrl of [
    'https://vimeo.com/123456789',
    'https://www.youtube.com/@glorytecks',
    'https://www.youtube.com/playlist?list=PL1234567890',
    ID,
    'javascript:alert(1)',
    `https://youtu.be/${ID}?x=${'a'.repeat(LIMITS.URL)}`,
    42,
    { url: LINK },
  ]) {
    WRITES.length = 0;
    const res = await save({ videoUrl });
    assert.equal(res.status, 422, `${JSON.stringify(videoUrl).slice(0, 60)}: ${res.raw}`);
    assert.equal(courseWrites().length, 0);
  }
  const res = await save({ videoUrl: 'https://vimeo.com/123456789' });
  assert.match(res.raw, /YouTube video link/);
});

test('a new course can be created with its video', async () => {
  const res = await call('/api/v1/courses', {
    method: 'POST',
    body: { title: 'Video Course', category: 'Data', videoUrl: `https://youtu.be/${ID}` },
  });
  assert.equal(res.status, 201, res.raw);
  assert.equal(res.json.data.videoUrl, `https://youtu.be/${ID}`);
  const row = DB.courses.find((c) => c.slug === 'video-course') as Record<string, unknown>;
  assert.equal(row.video_url, `https://youtu.be/${ID}`);
});

test('the admin record always names the video, null when there is none', async () => {
  // rowToApi drops null fields and the admin merges a saved record into its
  // copy, so without the key a removed video would come back into the form.
  const read = await call(`/api/v1/courses/${IDS.course}`);
  assert.equal(read.status, 200, read.raw);
  assert.equal(read.json.data.videoUrl, null);

  stored().video_url = LINK;
  const cleared = await save({ videoUrl: '' });
  assert.equal(cleared.status, 200, cleared.raw);
  assert.equal('videoUrl' in cleared.json.data, true);
  assert.equal(cleared.json.data.videoUrl, null);
});

test('the card list never carries the video; only the course page does', async () => {
  stored().video_url = LINK;
  const cards = (await call('/api/v1/public/courses?view=card', { auth: false })).json.data as Record<string, unknown>[];
  assert.ok(cards.length > 0);
  for (const card of cards) assert.equal('videoUrl' in card, false);
});

/* ── Switched off (before the migration runs) ─────────────────────────────── */

test('switched off: a link is refused with a plain reason, never dropped silently', async () => {
  setSwitch(false);
  const res = await save({ videoUrl: LINK, tagline: 'Not saved either' });
  assert.equal(res.status, 400, res.raw);
  assert.match(res.raw, /not switched on in this server yet/);
  assert.equal(courseWrites().length, 0);
  assert.notEqual(stored().tagline, 'Not saved either');
});

test('switched off: an empty box saves everything else, and the API neither reads nor writes the column', async () => {
  setSwitch(false);
  stored().video_url = LINK; // as if the column existed with a value
  const res = await save({ videoUrl: '', tagline: 'Saved' });
  assert.equal(res.status, 200, res.raw);
  assert.equal(stored().tagline, 'Saved');
  assert.equal('video_url' in (courseWrites()[0]?.body as Record<string, unknown>), false);
  assert.equal(stored().video_url, LINK, 'untouched');
  assert.equal('videoUrl' in res.json.data, false);
  assert.equal('videoUrl' in (await publicCourse()), false);
});
