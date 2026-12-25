-- CrowRules TV Community Experience 3.1
-- Creator Broadcast & Programming Automation
-- Applied to the linked production database before this file was committed.
create table if not exists public.crtv_programming_queue (
 id uuid primary key default gen_random_uuid(),
 submission_id uuid not null references public.crtv_episode_submissions(id) on delete cascade,
 channel_id text not null references public.crtv_channels(id) on delete restrict,
 title text not null, description text, planned_start timestamptz not null,
 duration_seconds integer not null check(duration_seconds between 30 and 86400),
 rotation_mode text not null default 'sequential' check(rotation_mode in ('sequential','round_robin','shuffle')),
 rotation_order integer not null default 100, series_schedule_id uuid,
 status text not null default 'queued' check(status in ('queued','scheduled','cancelled','aired','conflict')),
 program_id uuid references public.crtv_programs(id) on delete set null,
 created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), scheduled_end timestamptz
);
create unique index if not exists crtv_programming_queue_one_active_submission on public.crtv_programming_queue(submission_id) where status in ('queued','scheduled','aired');
create index if not exists crtv_programming_queue_channel_start on public.crtv_programming_queue(channel_id,planned_start,status);
create table if not exists public.crtv_series_schedules (
 id uuid primary key default gen_random_uuid(),
 project_id uuid not null references public.crtv_shared_episode_projects(id) on delete cascade,
 creator_profile_id uuid not null references public.crtv_creator_profiles(id) on delete cascade,
 channel_id text not null references public.crtv_channels(id) on delete restrict,
 series_title text not null, weekday integer not null check(weekday between 0 and 6),
 local_start_time time not null, timezone text not null default 'America/Los_Angeles',
 duration_seconds integer not null check(duration_seconds between 30 and 86400),
 rotation_mode text not null default 'sequential' check(rotation_mode in ('sequential','round_robin','shuffle')),
 next_run_at timestamptz not null, is_active boolean not null default true,
 created_by uuid not null, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists crtv_series_schedules_due on public.crtv_series_schedules(next_run_at) where is_active=true;
alter table public.crtv_programming_queue enable row level security;
alter table public.crtv_series_schedules enable row level security;
create policy "Network admins manage programming queue" on public.crtv_programming_queue for all to authenticated using(coalesce(auth.jwt()->'app_metadata'->>'role','') in ('network_admin','network_owner')) with check(coalesce(auth.jwt()->'app_metadata'->>'role','') in ('network_admin','network_owner'));
create policy "Public read scheduled programming queue" on public.crtv_programming_queue for select to anon,authenticated using(status in ('scheduled','aired'));
create policy "Network admins manage recurring series schedules" on public.crtv_series_schedules for all to authenticated using(coalesce(auth.jwt()->'app_metadata'->>'role','') in ('network_admin','network_owner')) with check(coalesce(auth.jwt()->'app_metadata'->>'role','') in ('network_admin','network_owner'));
grant insert,update,delete on public.crtv_programming_queue to authenticated;
grant select (id,submission_id,channel_id,title,description,planned_start,duration_seconds,rotation_mode,rotation_order,series_schedule_id,status,program_id,created_at,updated_at,scheduled_end) on public.crtv_programming_queue to authenticated;
grant select (id,channel_id,title,description,planned_start,scheduled_end,duration_seconds,rotation_mode,status,program_id) on public.crtv_programming_queue to anon;
grant select,insert,update,delete on public.crtv_series_schedules to authenticated;
revoke select on public.crtv_programming_queue from anon;
create or replace view public.crtv_public_programming_calendar with (security_invoker=false) as select q.id,q.channel_id,c.channel_number,c.name as channel_name,q.title,q.description,q.planned_start,q.scheduled_end,q.duration_seconds,q.rotation_mode,q.status,q.program_id from public.crtv_programming_queue q join public.crtv_channels c on c.id=q.channel_id where q.status in ('scheduled','aired') and c.is_active=true;
grant select on public.crtv_public_programming_calendar to anon,authenticated;
create or replace function private.crtv_process_programming_queue() returns jsonb language plpgsql security definer set search_path='' as $$
declare s record; v_submission public.crtv_episode_submissions%rowtype; q record; v_video_id text; v_program_id uuid; v_generated integer:=0; v_scheduled integer:=0; v_conflicts integer:=0; v_next timestamptz;
begin
 for s in select * from public.crtv_series_schedules where is_active=true and next_run_at<=now()+interval '14 days' order by next_run_at for update skip locked loop
  select es.* into v_submission from public.crtv_episode_submissions es where es.project_id=s.project_id and es.status in ('approved','published') and es.qc_status='passed' and es.release_status not in ('scheduled','aired') and not exists(select 1 from public.crtv_programming_queue pq where pq.submission_id=es.id and pq.status in ('queued','scheduled','aired')) order by case when s.rotation_mode='shuffle' then random() else 0 end,es.submitted_at asc limit 1;
  if found then insert into public.crtv_programming_queue(submission_id,channel_id,title,description,planned_start,duration_seconds,rotation_mode,series_schedule_id,status) values(v_submission.id,s.channel_id,v_submission.submission_title,v_submission.episode_description,s.next_run_at,s.duration_seconds,s.rotation_mode,s.id,'queued') on conflict do nothing; if found then v_generated:=v_generated+1; end if; end if;
  v_next:=(s.next_run_at at time zone s.timezone+interval '7 days') at time zone s.timezone;
  update public.crtv_series_schedules set next_run_at=v_next,updated_at=now() where id=s.id;
 end loop;
 for q in select pq.*,es.video_url,c.youtube_channel_url from public.crtv_programming_queue pq join public.crtv_episode_submissions es on es.id=pq.submission_id join public.crtv_channels c on c.id=pq.channel_id where pq.status='queued' order by pq.planned_start asc,pq.rotation_order asc,pq.created_at asc for update of pq skip locked loop
  if q.planned_start<now()-interval '15 minutes' then update public.crtv_programming_queue set status='conflict',updated_at=now() where id=q.id;v_conflicts:=v_conflicts+1;continue;end if;
  if q.video_url~*'^[a-zA-Z0-9_-]{11}$' then v_video_id:=q.video_url;else v_video_id:=(regexp_match(q.video_url,'(?:youtu\.be/|[?&]v=|/embed/|/shorts/)([A-Za-z0-9_-]{11})'))[1];end if;
  if v_video_id is null or exists(select 1 from public.crtv_programs p where p.channel_id=q.channel_id and p.is_published=true and p.starts_at<q.planned_start+make_interval(secs=>q.duration_seconds) and p.ends_at>q.planned_start) then update public.crtv_programming_queue set status='conflict',updated_at=now() where id=q.id;v_conflicts:=v_conflicts+1;continue;end if;
  insert into public.crtv_programs(channel_id,title,description,starts_at,ends_at,is_published,is_featured,video_id,duration_seconds,youtube_channel_url) values(q.channel_id,q.title,q.description,q.planned_start,q.planned_start+make_interval(secs=>q.duration_seconds),true,false,v_video_id,q.duration_seconds,q.youtube_channel_url) returning id into v_program_id;
  update public.crtv_programming_queue set status='scheduled',program_id=v_program_id,scheduled_end=q.planned_start+make_interval(secs=>q.duration_seconds),updated_at=now() where id=q.id;
  update public.crtv_episode_submissions set release_status='scheduled',updated_at=now() where id=q.submission_id;
  insert into public.crtv_network_release_pipeline(submission_id,channel_id,program_id,release_status,scheduled_start,scheduled_end,created_by,updated_at) values(q.submission_id,q.channel_id,v_program_id,'scheduled',q.planned_start,q.planned_start+make_interval(secs=>q.duration_seconds),null,now()) on conflict(submission_id) do update set channel_id=excluded.channel_id,program_id=excluded.program_id,release_status='scheduled',scheduled_start=excluded.scheduled_start,scheduled_end=excluded.scheduled_end,updated_at=now();
  insert into public.crtv_network_notifications(recipient_user_id,notification_type,title,message,href,dedupe_key) select es.submitted_by,'broadcast_scheduled','Episode scheduled','“'||es.submission_title||'” is scheduled on '||c.name||' for '||to_char(q.planned_start at time zone 'America/Los_Angeles','Dy, Mon DD at FMHH12:MI AM')||' Pacific.','programming.html','broadcast-scheduled:'||q.id::text from public.crtv_episode_submissions es join public.crtv_channels c on c.id=q.channel_id where es.id=q.submission_id and not exists(select 1 from public.crtv_network_notifications n where n.recipient_user_id=es.submitted_by and n.dedupe_key='broadcast-scheduled:'||q.id::text);
  v_scheduled:=v_scheduled+1;
 end loop;
 return jsonb_build_object('series_slots_created',v_generated,'episodes_scheduled',v_scheduled,'conflicts',v_conflicts);
end $$;
revoke all on function private.crtv_process_programming_queue() from public,anon,authenticated;
do $$ begin if exists(select 1 from cron.job where jobname='crtv-programming-queue-15m') then perform cron.unschedule('crtv-programming-queue-15m');end if;perform cron.schedule('crtv-programming-queue-15m','*/15 * * * *','select private.crtv_process_programming_queue();');end $$;
