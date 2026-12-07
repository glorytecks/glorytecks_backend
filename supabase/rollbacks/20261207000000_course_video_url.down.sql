-- guardrail: destructive-approved rollback of 20261207000000_course_video_url.sql, run by hand only
-- ============================================================================
-- Rollback for 20261207000000_course_video_url.sql
--
-- NOT a migration: this directory is outside supabase/migrations, so neither
-- `supabase db push` nor `supabase db reset` ever runs it. Run it by hand, and
-- only after deploying an API that no longer selects `video_url` (the courses
-- TableDef in backend/src/db/schema.ts, `videoUrl`), or every course read fails.
--
-- It DELETES every course's video link. Nothing else on the courses changes.
-- ============================================================================

begin;

alter table public.courses drop column if exists video_url;

commit;
