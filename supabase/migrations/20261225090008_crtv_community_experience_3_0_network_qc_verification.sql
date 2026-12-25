-- Require network-level verification in addition to creator completion for every required QC check.
create table if not exists public.crtv_episode_qc_verifications (
 id uuid primary key default gen_random_uuid(),check_id uuid not null unique references public.crtv_episode_qc_checks(id) on delete cascade,
 verified_by uuid not null references auth.users(id) on delete cascade,verified_at timestamptz not null default now(),reviewer_note text,
 check(reviewer_note is null or char_length(reviewer_note)<=1000));
alter table public.crtv_episode_qc_verifications enable row level security;
grant select,insert,update,delete on public.crtv_episode_qc_verifications to authenticated;
create policy "Project participants read QC verifications" on public.crtv_episode_qc_verifications for select to authenticated using (
 exists(select 1 from public.crtv_episode_qc_checks q join public.crtv_episode_submissions s on s.id=q.submission_id join public.crtv_shared_episode_projects p on p.id=s.project_id where q.id=check_id and
 (s.submitted_by=(select auth.uid()) or p.owner_user_id=(select auth.uid()) or exists(select 1 from public.crtv_shared_episode_project_participants pp join public.crtv_creator_profiles cp on cp.id=pp.creator_profile_id where pp.project_id=p.id and pp.status='accepted' and cp.owner_user_id=(select auth.uid()))))
 or coalesce(auth.jwt()->'app_metadata'->>'role','') in ('network_admin','network_owner'));
create policy "Network admins verify episode QC" on public.crtv_episode_qc_verifications for insert to authenticated with check (verified_by=(select auth.uid()) and coalesce(auth.jwt()->'app_metadata'->>'role','') in ('network_admin','network_owner'));
create policy "Network admins update episode QC verification" on public.crtv_episode_qc_verifications for update to authenticated using (coalesce(auth.jwt()->'app_metadata'->>'role','') in ('network_admin','network_owner')) with check (coalesce(auth.jwt()->'app_metadata'->>'role','') in ('network_admin','network_owner'));
create policy "Network admins remove episode QC verification" on public.crtv_episode_qc_verifications for delete to authenticated using (coalesce(auth.jwt()->'app_metadata'->>'role','') in ('network_admin','network_owner'));
create or replace function private.crtv_refresh_episode_qc_status() returns trigger language plpgsql security definer set search_path='' as $$
declare sid uuid; all_done boolean;
begin
 if tg_table_name='crtv_episode_qc_checks' then sid:=new.submission_id;
 else select submission_id into sid from public.crtv_episode_qc_checks where id=case when tg_op='DELETE' then old.check_id else new.check_id end; end if;
 select coalesce(bool_and(q.is_complete and (not q.is_required or exists(select 1 from public.crtv_episode_qc_verifications v where v.check_id=q.id))),false)
 into all_done from public.crtv_episode_qc_checks q where q.submission_id=sid and q.is_required=true;
 update public.crtv_episode_submissions set qc_status=case when all_done then 'passed' else 'in_progress' end where id=sid;
 if tg_op='DELETE' then return old; else return new; end if; end $$;
revoke all on function private.crtv_refresh_episode_qc_status() from public,anon,authenticated;
drop trigger if exists crtv_episode_qc_refresh_status on public.crtv_episode_qc_checks;
create trigger crtv_episode_qc_refresh_status after insert or update of is_complete on public.crtv_episode_qc_checks for each row execute function private.crtv_refresh_episode_qc_status();
drop trigger if exists crtv_episode_qc_verification_refresh_status on public.crtv_episode_qc_verifications;
create trigger crtv_episode_qc_verification_refresh_status after insert or delete on public.crtv_episode_qc_verifications for each row execute function private.crtv_refresh_episode_qc_status();
-- Updated handoff RPC requires both creator completion and admin verification.
create or replace function public.crtv_admin_schedule_approved_episode(p_submission_id uuid,p_channel_id text,p_starts_at timestamptz,p_duration_seconds integer,p_featured boolean default false)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare s public.crtv_episode_submissions%rowtype; p public.crtv_shared_episode_projects%rowtype; cp public.crtv_creator_profiles%rowtype; video text; pid uuid; rid uuid; ends timestamptz;
begin
 if coalesce(auth.jwt()->'app_metadata'->>'role','') not in ('network_admin','network_owner') then raise exception 'Network administrator access required' using errcode='42501'; end if;
 if p_starts_at is null or p_duration_seconds is null or p_duration_seconds<30 or p_duration_seconds>86400 then raise exception 'Provide a valid start time and runtime (30 seconds to 24 hours).'; end if;
 select * into s from public.crtv_episode_submissions where id=p_submission_id for update;
 if not found or s.status not in ('approved','published') then raise exception 'Only approved episodes can be handed off to the TV Guide.'; end if;
 if s.qc_status<>'passed' or exists(select 1 from public.crtv_episode_qc_checks q where q.submission_id=s.id and q.is_required=true and (q.is_complete=false or not exists(select 1 from public.crtv_episode_qc_verifications v where v.check_id=q.id))) then raise exception 'All required checks must be creator-complete and network-verified before scheduling.'; end if;
 if exists(select 1 from public.crtv_network_release_pipeline where submission_id=s.id and release_status in ('scheduled','aired')) then raise exception 'This episode is already scheduled or has aired.'; end if;
 select * into p from public.crtv_shared_episode_projects where id=s.project_id; select * into cp from public.crtv_creator_profiles where id=p.creator_profile_id;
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
