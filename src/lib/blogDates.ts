/**
 * Blog dates (owner's request, 2026-11-27). A post has two:
 *
 *   • `date`        — the PUBLIC date, shown on the website and in its
 *                     structured data: the publish date.
 *   • `writtenDate` — the day the post was written, shown only in the admin.
 *                     null means "the same day as `date`": every post that
 *                     existed before the column was added, so none of their
 *                     dates moved.
 *
 * A draft carries its writing day in `date` until it is published. Its FIRST
 * publish moves that day to `writtenDate` and sets `date` to the publish day,
 * unless a publish date was chosen in the admin beforehand (a `date` that
 * differs from a set `writtenDate`), which is kept. Later publishes (after a
 * move to draft or archive) change nothing.
 */

/** YYYY-MM-DD part of a stored date ('' when empty). */
export const day = (value: unknown): string => (typeof value === 'string' ? value.slice(0, 10) : '');

/**
 * Today in India, YYYY-MM-DD. The audience and the team are in India; the UTC
 * date is still the previous day until 05:30 IST.
 */
export function todayInIndia(now: Date = new Date()): string {
  return now.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

/** The later of two YYYY-MM-DD days ('' counts as no day). */
export const laterDay = (a: string, b: string): string => (a > b ? a : b);

export interface PostDates {
  date?: string | null;
  writtenDate?: string | null;
  updated?: string | null;
}

/**
 * The dates a post gets on its first publish. `updated` is raised to the
 * publish day when it is earlier: the site shows "Last updated" only when it
 * differs from `date`, and never a day before the post was published.
 */
export function firstPublishDates(
  cur: PostDates,
  today: string = todayInIndia(),
): { date: string; writtenDate: string; updated: string } {
  const date = day(cur.date);
  const written = day(cur.writtenDate);
  const chosen = written !== '' && date !== '' && date !== written;
  const publishDay = chosen ? date : today;
  return {
    date: publishDay,
    writtenDate: written || date || today,
    updated: laterDay(day(cur.updated), publishDay),
  };
}
