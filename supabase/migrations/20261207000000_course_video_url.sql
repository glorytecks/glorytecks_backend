-- ============================================================================
-- Course video (YouTube link)
--
-- Additive only: one new, nullable column with no default, so no existing row
-- is rewritten and nothing that reads the table changes until the API uses it
-- (the API selects course columns by name; see backend/src/lib/courseVideo.ts).
-- Rollback: backend/supabase/rollbacks/20261207000000_course_video_url.down.sql.
--
-- The owner asked (2026-12-07) for a YouTube video on the course pages, set in
-- the admin course editor under "Brochure (PDF)". The website shows it above
-- "Prerequisites & Eligibility" when a course has one.
--
-- NULL means "no video", which is every course today. The API stores only a
-- YouTube video link here (backend/src/validators/course.validator.ts).
-- ============================================================================

alter table public.courses add column if not exists video_url text;

comment on column public.courses.video_url is
  'YouTube video link shown on the course page above Prerequisites & Eligibility. NULL = no video.';
