-- guardrail: destructive-approved rollback of 20261127000000_blog_written_date.sql, run by hand only
-- ============================================================================
-- Rollback for 20261127000000_blog_written_date.sql
--
-- NOT a migration: this directory is outside supabase/migrations, so neither
-- `supabase db push` nor `supabase db reset` ever runs it. Run it by hand, and
-- only after deploying an API that no longer selects `written_date` (the blog
-- TableDef in backend/src/db/schema.ts), or every blog read fails.
--
-- It DELETES the written dates kept for posts published since the column was
-- added. Their public dates (`date`) are unaffected.
-- ============================================================================

begin;

alter table public.blogs drop column if exists written_date;

commit;
