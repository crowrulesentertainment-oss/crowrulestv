-- CrowRules TV Community Experience 3.0 — Creator Network Operations
create table if not exists public.crtv_production_team_assignments (
 id uuid primary key default gen_random_uuid(), project_id uuid not null references public.crtv_shared_episode_projects(id) on delete cascade,
 creator_profile_id uuid not null references public.crtv_creator_profiles(id) on delete cascade, assigned_by uuid not null references auth.users(id) on delete cascade,
 role text not null check(role in ('producer','host','co_host','editor','researcher','guest_coordinator','production_assistant')),
 can_manage_tasks boolean not null default false,can_edit_documents boolean not null default false,can_manage_guests boolean not null default false,can_submit_episodes boolean not null default false,
 status text not null default 'active' check(status in ('active','paused','removed')),created_at timestamptz not null default now(),unique(project_id,creator_profile_id));
create table if not exists public.crtv_episode_qc_checks (
 id uuid primary key default gen_random_uuid(),submission_id uuid not null references public.crtv_episode_submissions(id) on delete cascade,
 check_key text not null,label text not null,is_required boolean not null default true,is_complete boolean not null default false,
 completed_by uuid references auth.users(id) on delete set null,completed_at timestamptz,sort_order integer not null default 0,created_at timestamptz not null default now(),unique(submission_id,check_key));
create table if not exists public.crtv_creator_contribution_ledger (
 id uuid primary key default gen_random_uuid(),submission_id uuid not null references public.crtv_episode_submissions(id) on delete cascade,
 creator_profile_id uuid not null references public.crtv_creator_profiles(id) on delete cascade,
 contribution_type text not null check(contribution_type in ('hosting','production','editing','research','guest_coordination','writing','camera_audio','other')),
 contribution_units numeric(10,2) not null default 1 check(contribution_units>0),allocation_percent numeric(5,2) not null default 0 check(allocation_percent between 0 and 100),
 note text,recorded_by uuid not null references auth.users(id) on delete cascade,created_at timestamptz not null default now(),unique(submission_id,creator_profile_id,contribution_type));
create table if not exists public.crtv_network_notifications (
 id uuid primary key default gen_random_uuid(),recipient_user_id uuid not null references auth.users(id) on delete cascade,
 notification_type text not null,title text not null,message text not null,href text,dedupe_key text unique,created_at timestamptz not null default now(),read_at timestamptz);
create table if not exists public.crtv_network_release_pipeline (
 id uuid primary key default gen_random_uuid(),submission_id uuid not null unique references public.crtv_episode_submissions(id) on delete cascade,
 channel_id text references public.crtv_channels(id) on delete set null,program_id uuid references public.crtv_programs(id) on delete set null,
 release_status text not null default 'approved_ready' check(release_status in ('approved_ready','scheduled','aired','cancelled')),
 scheduled_start timestamptz,scheduled_end timestamptz,created_by uuid references auth.users(id) on delete set null,
 updated_at timestamptz not null default now(),created_at timestamptz not null default now(),check(scheduled_end is null or scheduled_start is null or scheduled_end>scheduled_start));
alter table public.crtv_episode_submissions add column if not exists qc_status text not null default 'pending' check(qc_status in ('pending','in_progress','passed','failed'));
alter table public.crtv_episode_submissions add column if not exists release_status text not null default 'not_handed_off' check(release_status in ('not_handed_off','approved_ready','scheduled','aired','cancelled'));
create index if not exists crtv_team_assignments_creator on public.crtv_production_team_assignments(creator_profile_id,status);
create index if not exists crtv_qc_submission_order on public.crtv_episode_qc_checks(submission_id,sort_order);
create index if not exists crtv_contribution_creator_date on public.crtv_creator_contribution_ledger(creator_profile_id,created_at desc);
create index if not exists crtv_network_notifications_recipient on public.crtv_network_notifications(recipient_user_id,created_at desc);
create index if not exists crtv_release_pipeline_schedule on public.crtv_network_release_pipeline(channel_id,scheduled_start);
alter table public.crtv_production_team_assignments enable row level security;
alter table public.crtv_episode_qc_checks enable row level security;
alter table public.crtv_creator_contribution_ledger enable row level security;
alter table public.crtv_network_notifications enable row level security;
alter table public.crtv_network_release_pipeline enable row level security;
grant select,insert,update,delete on public.crtv_production_team_assignments to authenticated;
grant select,update(is_complete,completed_by,completed_at) on public.crtv_episode_qc_checks to authenticated;
grant select,insert,update,delete on public.crtv_creator_contribution_ledger to authenticated;
grant select,update(read_at) on public.crtv_network_notifications to authenticated;
grant select,insert,update,delete on public.crtv_network_release_pipeline to authenticated;
create policy "Team members read their assignments" on public.crtv_production_team_assignments for select to authenticated using (
 exists(select 1 from public.crtv_creator_profiles cp where cp.id=creator_profile_id and cp.owner_user_id=(select auth.uid()))
 or exists(select 1 from public.crtv_shared_episode_projects p where p.id=project_id and p.owner_user_id=(select auth.uid()))
 or coalesce(auth.jwt()->'app_metadata'->>'role','') in ('network_admin','network_owner'));
create policy "Project owners assign production teams" on public.crtv_production_team_assignments for insert to authenticated with check (
 assigned_by=(select auth.uid()) and (exists(select 1 from public.crtv_shared_episode_projects p where p.id=project_id and p.owner_user_id=(select auth.uid())) or coalesce(auth.jwt()->'app_metadata'->>'role','') in ('network_admin','network_owner'))
 and exists(select 1 from public.crtv_shared_episode_project_participants pp where pp.project_id=project_id and pp.creator_profile_id=crtv_production_team_assignments.creator_profile_id and pp.status='accepted'));
create policy "Project owners update production teams" on public.crtv_production_team_assignments for update to authenticated using (
 exists(select 1 from public.crtv_shared_episode_projects p where p.id=project_id and p.owner_user_id=(select auth.uid())) or coalesce(auth.jwt()->'app_metadata'->>'role','') in ('network_admin','network_owner'))
 with check (exists(select 1 from public.crtv_shared_episode_projects p where p.id=project_id and p.owner_user_id=(select auth.uid())) or coalesce(auth.jwt()->'app_metadata'->>'role','') in ('network_admin','network_owner'));
create policy "Project owners remove production teams" on public.crtv_production_team_assignments for delete to authenticated using (
 exists(select 1 from public.crtv_shared_episode_projects p where p.id=project_id and p.owner_user_id=(select auth.uid())) or coalesce(auth.jwt()->'app_metadata'->>'role','') in ('network_admin','network_owner'));
create policy "Project participants read episode QC" on public.crtv_episode_qc_checks for select to authenticated using (
 exists(select 1 from public.crtv_episode_submissions s join public.crtv_shared_episode_projects p on p.id=s.project_id where s.id=submission_id and
 (s.submitted_by=(select auth.uid()) or p.owner_user_id=(select auth.uid()) or exists(select 1 from public.crtv_shared_episode_project_participants pp join public.crtv_creator_profiles cp on cp.id=pp.creator_profile_id where pp.project_id=p.id and pp.status='accepted' and cp.owner_user_id=(select auth.uid()))))
 or coalesce(auth.jwt()->'app_metadata'->>'role','') in ('network_admin','network_owner'));
create policy "Project participants complete QC checks" on public.crtv_episode_qc_checks for update to authenticated using (
 exists(select 1 from public.crtv_episode_submissions s join public.crtv_shared_episode_projects p on p.id=s.project_id where s.id=submission_id and
 (s.submitted_by=(select auth.uid()) or p.owner_user_id=(select auth.uid()) or exists(select 1 from public.crtv_shared_episode_project_participants pp join public.crtv_creator_profiles cp on cp.id=pp.creator_profile_id where pp.project_id=p.id and pp.status='accepted' and cp.owner_user_id=(select auth.uid()))))
 or coalesce(auth.jwt()->'app_metadata'->>'role','') in ('network_admin','network_owner'))
 with check (completed_by=(select auth.uid()) or coalesce(auth.jwt()->'app_metadata'->>'role','') in ('network_admin','network_owner'));
create policy "Creators read their contribution records" on public.crtv_creator_contribution_ledger for select to authenticated using (
 exists(select 1 from public.crtv_creator_profiles cp where cp.id=creator_profile_id and cp.owner_user_id=(select auth.uid()))
 or coalesce(auth.jwt()->'app_metadata'->>'role','') in ('network_admin','network_owner'));
create policy "Network admins manage creator contribution ledger" on public.crtv_creator_contribution_ledger for all to authenticated using (coalesce(auth.jwt()->'app_metadata'->>'role','') in ('network_admin','network_owner')) with check (coalesce(auth.jwt()->'app_metadata'->>'role','') in ('network_admin','network_owner'));
create policy "Members read their own network notifications" on public.crtv_network_notifications for select to authenticated using (recipient_user_id=(select auth.uid()));
create policy "Members mark their own network notifications read" on public.crtv_network_notifications for update to authenticated using (recipient_user_id=(select auth.uid())) with check (recipient_user_id=(select auth.uid()));
create policy "Network admins manage release pipeline" on public.crtv_network_release_pipeline for all to authenticated using (coalesce(auth.jwt()->'app_metadata'->>'role','') in ('network_admin','network_owner')) with check (coalesce(auth.jwt()->'app_metadata'->>'role','') in ('network_admin','network_owner'));
create or replace function private.crtv_seed_episode_qc_checks() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.crtv_episode_qc_checks(submission_id,check_key,label,is_required,sort_order) values
 (new.id,'rights','Creator confirms they own or have permission to use all submitted content.',true,10),
 (new.id,'audio','Audio is clear and dialogue is understandable.',true,20),
 (new.id,'video','Video plays correctly and picture is watchable.',true,30),
 (new.id,'branding','Episode title, description and creator attribution are correct.',true,40),
 (new.id,'safety','Episode has been reviewed for safety, privacy and appropriate disclosures.',true,50),
 (new.id,'captions','Captions or accessibility notes are included where available.',false,60),
 (new.id,'thumbnail','Thumbnail and artwork are ready for network display.',false,70),
 (new.id,'runtime','Episode runtime and intended channel placement are confirmed.',true,80)
 on conflict(submission_id,check_key) do nothing; return new; end $$;
revoke all on function private.crtv_seed_episode_qc_checks() from public,anon,authenticated;
drop trigger if exists crtv_episode_submission_seed_qc on public.crtv_episode_submissions;
create trigger crtv_episode_submission_seed_qc after insert on public.crtv_episode_submissions for each row execute function private.crtv_seed_episode_qc_checks();
create or replace function private.crtv_notify_episode_status_change() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status is distinct from old.status then
  insert into public.crtv_network_notifications(recipient_user_id,notification_type,title,message,href,dedupe_key)
  values(new.submitted_by,'episode_status','Episode review updated','Your episode "'||new.submission_title||'" is now marked '||replace(new.status,'_',' ')||'.','membership.html','episode:'||new.id::text||':'||new.status)
  on conflict(dedupe_key) do nothing; end if; return new; end $$;
revoke all on function private.crtv_notify_episode_status_change() from public,anon,authenticated;
drop trigger if exists crtv_episode_submission_notify on public.crtv_episode_submissions;
create trigger crtv_episode_submission_notify after update of status on public.crtv_episode_submissions for each row execute function private.crtv_notify_episode_status_change();
create or replace function public.crtv_admin_schedule_approved_episode(p_submission_id uuid,p_channel_id text,p_starts_at timestamptz,p_duration_seconds integer,p_featured boolean default false)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare s public.crtv_episode_submissions%rowtype; p public.crtv_shared_episode_projects%rowtype; cp public.crtv_creator_profiles%rowtype; video text; pid uuid; rid uuid; ends timestamptz;
begin
 if coalesce(auth.jwt()->'app_metadata'->>'role','') not in ('network_admin','network_owner') then raise exception 'Network administrator access required' using errcode='42501'; end if;
 if p_starts_at is null or p_duration_seconds is null or p_duration_seconds<30 or p_duration_seconds>86400 then raise exception 'Provide a valid start time and runtime (30 seconds to 24 hours).'; end if;
 select * into s from public.crtv_episode_submissions where id=p_submission_id for update;
 if not found or s.status not in ('approved','published') then raise exception 'Only approved episodes can be handed off to the TV Guide.'; end if;
 if s.qc_status<>'passed' or exists(select 1 from public.crtv_episode_qc_checks where submission_id=s.id and is_required=true and is_complete=false) then raise exception 'Complete every required quality-control check before scheduling this episode.'; end if;
 select * into p from public.crtv_shared_episode_projects where id=s.project_id;
 select * into cp from public.crtv_creator_profiles where id=p.creator_profile_id;
 if not exists(select 1 from public.crtv_channels where id=p_channel_id and is_active=true) then raise exception 'Select an active CrowRules TV channel.'; end if;
 video:=substring(s.video_url from '(?:youtu\.be/|youtube(?:-nocookie)?\.com/(?:watch\?v=|embed/|live/|shorts/))([A-Za-z0-9_-]{11})');
 if video is null and s.video_url ~ '^[A-Za-z0-9_-]{11}$' then video:=s.video_url; end if;
 if video is null then raise exception 'Episode URL must be a public YouTube video URL or 11-character video ID.'; end if;
 ends:=p_starts_at+make_interval(secs=>p_duration_seconds);
 if exists(select 1 from public.crtv_programs x where x.channel_id=p_channel_id and x.is_published=true and x.starts_at<ends and x.ends_at>p_starts_at) then raise exception 'This channel already has a published program during that time. Choose another time.'; end if;
 insert into public.crtv_programs(channel_id,title,description,starts_at,ends_at,is_published,is_featured,video_id,duration_seconds,youtube_channel_url)
 values(p_channel_id,s.submission_title,left(s.episode_description,500),p_starts_at,ends,true,p_featured,video,p_duration_seconds,cp.youtube_channel_url) returning id into pid;
 insert into public.crtv_network_release_pipeline(submission_id,channel_id,program_id,release_status,scheduled_start,scheduled_end,created_by)
 values(s.id,p_channel_id,pid,'scheduled',p_starts_at,ends,auth.uid())
 on conflict(submission_id) do update set channel_id=excluded.channel_id,program_id=excluded.program_id,release_status='scheduled',scheduled_start=excluded.scheduled_start,scheduled_end=excluded.scheduled_end,updated_at=now() returning id into rid;
 update public.crtv_episode_submissions set release_status='scheduled' where id=s.id;
 return jsonb_build_object('release_id',rid,'program_id',pid,'channel_id',p_channel_id,'starts_at',p_starts_at,'ends_at',ends,'video_id',video);
end $$;
revoke all on function public.crtv_admin_schedule_approved_episode(uuid,text,timestamptz,integer,boolean) from public,anon;
grant execute on function public.crtv_admin_schedule_approved_episode(uuid,text,timestamptz,integer,boolean) to authenticated;
drop policy if exists "Network admins manage TV programs" on public.crtv_programs;
create policy "Network admins manage TV programs" on public.crtv_programs for all to authenticated using (coalesce(auth.jwt()->'app_metadata'->>'role','') in ('network_admin','network_owner')) with check (coalesce(auth.jwt()->'app_metadata'->>'role','') in ('network_admin','network_owner'));
drop policy if exists "Public read published TV programs" on public.crtv_programs;
create policy "Public read published TV programs" on public.crtv_programs for select to anon,authenticated using (is_published=true);
create or replace function private.crtv_enqueue_production_reminders() returns integer language plpgsql set search_path='' as $$
declare inserted_count integer:=0; n integer:=0;
begin
 insert into public.crtv_network_notifications(recipient_user_id,notification_type,title,message,href,dedupe_key)
 select distinct coalesce(cp.owner_user_id,t.created_by),'task_due','Production task due soon','Task "'||t.title||'" is due within 24 hours.','membership.html','task:'||t.id::text||':24h'
 from public.crtv_production_tasks t left join public.crtv_creator_profiles cp on cp.id=t.assigned_creator_profile_id
 where t.status not in ('done','blocked') and t.due_at>now() and t.due_at<=now()+interval '24 hours' on conflict(dedupe_key) do nothing;
 get diagnostics n=row_count; inserted_count:=inserted_count+n;
 insert into public.crtv_network_notifications(recipient_user_id,notification_type,title,message,href,dedupe_key)
 select g.created_by,'guest_recording','Guest recording coming up','Recording "'||g.session_title||'" with '||g.guest_name||' starts within 24 hours.','membership.html','guest:'||g.id::text||':24h'
 from public.crtv_guest_recording_sessions g where g.recording_status in ('scheduled','confirmed') and g.starts_at>now() and g.starts_at<=now()+interval '24 hours'
 on conflict(dedupe_key) do nothing;
 get diagnostics n=row_count; inserted_count:=inserted_count+n;return inserted_count;end $$;
revoke all on function private.crtv_enqueue_production_reminders() from public,anon,authenticated;
do $$ begin if exists(select 1 from pg_extension where extname='pg_cron') then perform cron.schedule('crtv-production-reminders-15m','*/15 * * * *','select private.crtv_enqueue_production_reminders()'); end if; end $$;
