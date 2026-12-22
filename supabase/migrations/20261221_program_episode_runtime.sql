-- CrowRules TV: verified episode runtimes for guide scheduling.
-- Apply after supabase/schema.sql. Existing schedule entries remain valid.
alter table public.crtv_programs
  add column if not exists video_id text,
  add column if not exists duration_seconds integer;
alter table public.crtv_programs
  drop constraint if exists crtv_programs_duration_positive;
alter table public.crtv_programs
  add constraint crtv_programs_duration_positive
  check (duration_seconds is null or duration_seconds > 0);
