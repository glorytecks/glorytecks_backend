import { coursesTable } from '../db/schema';

/**
 * Course video: a YouTube link set in the admin course editor (the "Course
 * video (YouTube)" card under "Brochure (PDF)"), shown on the course page
 * above "Prerequisites & Eligibility". Owner's request, 2026-12-07.
 *
 * THE SWITCH: the API stores and returns `videoUrl` only while the courses
 * TableDef maps it to `video_url` (db/schema.ts). Add that entry only after
 * migration 20261207000000_course_video_url.sql has run on the live database:
 * every course read selects the mapped columns by name, so mapping a column the
 * database lacks fails every course read, on every course page.
 *
 * Switched on 2026-12-07, once the owner had run the migration on the live
 * database (Supabase SQL editor).
 *
 * Checked on each call rather than once at load, so a test can switch it.
 */
export const keepsCourseVideo = (): boolean =>
  Object.prototype.hasOwnProperty.call(coursesTable.columns, 'videoUrl');

/** A YouTube video id: 11 characters of [A-Za-z0-9_-]. */
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

/**
 * 11-character path words YouTube uses for things that are not one video:
 * a playlist player (/embed/videoseries?list=…) and a channel's live player
 * (/embed/live_stream?channel=…). Their embeds play nothing without the
 * parameter, which the site's player link does not carry.
 */
const NOT_A_VIDEO = new Set(['videoseries', 'live_stream']);

const isVideoId = (value: string) => VIDEO_ID.test(value) && !NOT_A_VIDEO.has(value);

/** Hosts that serve a video page or player. youtu.be is handled on its own. */
const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
]);

/** youtube.com/<kind>/<id>: the player, a Short, a live stream, the old player path. */
const ID_PATHS = new Set(['embed', 'shorts', 'live', 'v']);

/**
 * The video id of a YouTube video link, or null for anything else.
 *
 * Accepts the links YouTube's own Share button and address bar give:
 *  - https://www.youtube.com/watch?v=ID (extra parameters such as &t= are fine)
 *  - https://youtu.be/ID
 *  - https://www.youtube.com/shorts/ID, /live/ID, /embed/ID
 *
 * A channel, playlist or search link has no single video, so it is refused,
 * and so is a link that names two videos (a path id plus ?v=).
 *
 * The same function, case for case, is in the admin form
 * (admin-frontend/src/lib/youtube.ts) and on the course page
 * (main-website/lib/youtube.ts, youtubeVideoId), so a link accepted here is
 * the same video everywhere. Each app's tests hold the same cases.
 */
export function youtubeVideoId(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const raw = input.trim();
  if (!raw) return null;

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;

  const host = url.hostname.toLowerCase();
  // Path segments as written: a doubled slash is refused, not tidied away.
  // One trailing slash is fine.
  const parts = url.pathname.split('/').slice(1);
  if (parts.length > 1 && parts[parts.length - 1] === '') parts.pop();

  if (host === 'youtu.be' || host === 'www.youtu.be') {
    return parts.length === 1 && isVideoId(parts[0]) ? parts[0] : null;
  }
  if (!YOUTUBE_HOSTS.has(host)) return null;

  if (parts.length === 1 && parts[0] === 'watch') {
    const id = url.searchParams.get('v') ?? '';
    return isVideoId(id) ? id : null;
  }
  if (parts.length === 2 && ID_PATHS.has(parts[0]) && isVideoId(parts[1]) && !url.searchParams.has('v')) {
    return parts[1];
  }
  return null;
}
