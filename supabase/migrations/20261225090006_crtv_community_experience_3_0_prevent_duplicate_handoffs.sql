-- Refuse a second active or completed TV Guide handoff for the same episode submission.
-- The function also verifies approval, required QC, active channel, valid YouTube ID, actual runtime and schedule conflicts.
create or replace function public.crtv_admin_schedule_approved_episode(p_submission_id uuid,p_channel_id text,p_starts_at timestamptz,p_duration_seconds integer,p_featured boolean default false)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare s public.crtv_episode_submissions%rowtype; p public.crtv_shared_episode_projects%rowtype; cp public.crtv_creator_profiles%rowtype; video text; pid uuid; rid uuid; ends timestamptz;
begin
 if coalesce(auth.jwt()->'app_metadata'->>'role','') not in ('network_admin','network_owner') then raise exception 'Network administrator access required' using errcode='42501'; end if;
 if p_starts_at is null or p_duration_seconds is null or p_duration_seconds<30 or p_duration_seconds>86400 then raise exception 'Provide a valid start time and runtime (30 seconds to 24 hours).'; end if;
 select * into s from public.crtv_episode_submissions where id=p_submission_id for update;
 if not found or s.status not in ('approved','published') then raise exception 'Only approved episodes can be handed off to the TV Guide.'; end if;
 if s.qc_status<>'passed' or exists(select 1 from public.crtv_episode_qc_checks where submission_id=s.id and is_required=true and is_complete=false) then raise exception 'Complete every required quality-control check before scheduling this episode.'; end if;
 if exists(select 1 from public.crtv_network_release_pipeline where submission_id=s.id and release_status in ('scheduled','aired')) then raise exception 'This episode is already scheduled or has aired.'; end if;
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
