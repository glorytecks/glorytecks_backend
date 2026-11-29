-- ============================================================================
-- Blog written date
--
-- Additive only: one new, nullable column with no default, so no existing row
-- is rewritten and nothing that reads the table changes until the API uses it.
-- Rollback: backend/supabase/rollbacks/20261127000000_blog_written_date.down.sql.
--
-- The admin shows two dates per post (owner's request, 2026-11-27): when it was
-- written and when it was published. `date` stays the public date (the one the
-- website and its structured data show) and becomes the publish date: the
-- first publish of a draft sets it to that day (backend blog.service.ts,
-- firstPublishDates). `written_date` keeps the day the post was written.
--
-- NULL means "the same day as `date`". That is every post existing today, so
-- their dates stay exactly as they are, written and published alike.
-- Same text form as `date` (YYYY-MM-DD), checked by the API.
-- ============================================================================

alter table public.blogs add column if not exists written_date text;

comment on column public.blogs.written_date is
  'Day the post was written (YYYY-MM-DD), shown only in the admin. NULL = same as date, the public publish date.';
