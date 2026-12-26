-- Complete the administrator-facing RPC authorization audit.
-- Operational review/approval remains available to both trusted network roles.
-- Governance and role assignment are kept owner-only in the separate endpoint.
begin;

create or replace function public.crtv_admin_review_creator_application(
  p_application_id uuid,
  p_decision text,
  p_admin_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  a public.crtv_creator_applications%rowtype;
  p public.crtv_creator_profiles%rowtype;
  base_slug text;
  final_slug text;
  suffix integer:=1;
begin
  if auth.uid() is null or not private.crtv_is_network_admin() then
    raise exception 'Not authorized' using errcode='42501';
  end if;
  if p_decision not in ('approved','declined','under_review') then
    raise exception 'Invalid decision' using errcode='22023';
  end if;
  select * into a from public.crtv_creator_applications where id=p_application_id for update;
  if not found then raise exception 'Application not found' using errcode='P0002'; end if;
  update public.crtv_creator_applications
    set status=p_decision,admin_notes=left(coalesce(p_admin_notes,''),2000),
        reviewed_by=auth.uid(),reviewed_at=now()
    where id=p_application_id;
  if p_decision='approved' then
    select * into p from public.crtv_creator_profiles where owner_user_id=a.user_id limit 1;
    if not found then
      base_slug:=trim(both '-' from regexp_replace(lower(a.creator_name),'[^a-z0-9]+','-','g'));
      if length(base_slug)<2 then base_slug:='creator-'||substr(a.user_id::text,1,8); end if;
      base_slug:=left(base_slug,70); final_slug:=base_slug;
      while exists(select 1 from public.crtv_creator_profiles where slug=final_slug) loop
        suffix:=suffix+1;
        final_slug:=left(base_slug,70-length(suffix::text)-1)||'-'||suffix::text;
      end loop;
      insert into public.crtv_creator_profiles(owner_user_id,slug,display_name,bio,website_url,youtube_channel_url,approval_status,is_published,approved_at)
      values(a.user_id,final_slug,a.creator_name,a.bio,a.portfolio_url,a.youtube_channel_url,'approved',true,now())
      returning * into p;
    else
      update public.crtv_creator_profiles
        set approval_status='approved',is_published=true,approved_at=coalesce(approved_at,now()),
            display_name=a.creator_name,bio=a.bio,
            youtube_channel_url=coalesce(a.youtube_channel_url,youtube_channel_url),
            website_url=coalesce(a.portfolio_url,website_url)
        where id=p.id returning * into p;
    end if;
    return jsonb_build_object('status','approved','creator_profile_id',p.id,'slug',p.slug);
  end if;
  return jsonb_build_object('status',p_decision);
end $$;
revoke all on function public.crtv_admin_review_creator_application(uuid,text,text) from public,anon;
grant execute on function public.crtv_admin_review_creator_application(uuid,text,text) to authenticated;

create or replace function private.crtv_award_hall_of_fame_entry(
  p_display_name text,p_username text,p_title text,p_citation text,p_year integer,
  p_image text,p_profile text,p_publish boolean
)
returns uuid
language plpgsql
security definer
set search_path=''
as $$
declare v_id uuid;
begin
  if not private.crtv_is_network_admin() then
    raise exception 'Network administrator access required.' using errcode='42501';
  end if;
  if nullif(trim(p_display_name),'') is null or nullif(trim(p_title),'') is null then
    raise exception 'Name and honor title are required.';
  end if;
  insert into public.crtv_hall_of_fame(display_name,member_username,honor_title,citation,award_year,image_url,profile_url,is_published,created_by)
  values(left(trim(p_display_name),120),nullif(left(trim(p_username),80),''),left(trim(p_title),160),
    nullif(left(trim(p_citation),1000),''),p_year,nullif(left(trim(p_image),1000),''),
    nullif(left(trim(p_profile),1000),''),coalesce(p_publish,false),auth.uid())
  returning id into v_id;
  return v_id;
end $$;
revoke all on function private.crtv_award_hall_of_fame_entry(text,text,text,text,integer,text,text,boolean) from public,anon,authenticated;
grant execute on function private.crtv_award_hall_of_fame_entry(text,text,text,text,integer,text,text,boolean) to authenticated;

create or replace function public.crtv_admin_schedule_approved_episode(
  p_submission_id uuid,p_channel_id text,p_starts_at timestamptz,
  p_duration_seconds integer,p_featured boolean default false
)
returns jsonb
language plpgsql
security invoker
set search_path=''
as $$
declare
  s public.crtv_episode_submissions%rowtype;
  p public.crtv_shared_episode_projects%rowtype;
  cp public.crtv_creator_profiles%rowtype;
  video text;
  pid uuid;
  rid uuid;
  ends timestamptz;
begin
  if not private.crtv_is_network_admin() then
    raise exception 'Network administrator access required' using errcode='42501';
  end if;
  if p_starts_at is null or p_duration_seconds is null or p_duration_seconds<30 or p_duration_seconds>86400 then
    raise exception 'Provide a valid start time and runtime (30 seconds to 24 hours).';
  end if;
  select * into s from public.crtv_episode_submissions where id=p_submission_id for update;
  if not found or s.status not in ('approved','published') then
    raise exception 'Only approved episodes can be handed off to the TV Guide.';
  end if;
  if s.qc_status<>'passed' or exists(
    select 1 from public.crtv_episode_qc_checks q
    where q.submission_id=s.id and q.is_required=true
      and (q.is_complete=false or not exists(select 1 from public.crtv_episode_qc_verifications v where v.check_id=q.id))
  ) then raise exception 'All required checks must be creator-complete and network-verified before scheduling.'; end if;
  if exists(select 1 from public.crtv_network_release_pipeline where submission_id=s.id and release_status in ('scheduled','aired')) then
    raise exception 'This episode is already scheduled or has aired.';
  end if;
  select * into p from public.crtv_shared_episode_projects where id=s.project_id;
  select * into cp from public.crtv_creator_profiles where id=p.creator_profile_id;
  if not exists(select 1 from public.crtv_channels where id=p_channel_id and is_active=true) then
    raise exception 'Select an active CrowRules TV channel.';
  end if;
  video:=substring(s.video_url from '(?:youtu\.be/|youtube(?:-nocookie)?\.com/(?:watch\?v=|embed/|live/|shorts/))([A-Za-z0-9_-]{11})');
  if video is null and s.video_url ~ '^[A-Za-z0-9_-]{11}$' then video:=s.video_url; end if;
  if video is null then raise exception 'Episode URL must be a public YouTube video URL or 11-character video ID.'; end if;
  ends:=p_starts_at+make_interval(secs=>p_duration_seconds);
  if exists(select 1 from public.crtv_programs x where x.channel_id=p_channel_id and x.is_published=true and x.starts_at<ends and x.ends_at>p_starts_at) then
    raise exception 'This channel already has a published program during that time. Choose another time.';
  end if;
  insert into public.crtv_programs(channel_id,title,description,starts_at,ends_at,is_published,is_featured,video_id,duration_seconds,youtube_channel_url)
  values(p_channel_id,s.submission_title,left(s.episode_description,500),p_starts_at,ends,true,p_featured,video,p_duration_seconds,cp.youtube_channel_url)
  returning id into pid;
  insert into public.crtv_network_release_pipeline(submission_id,channel_id,program_id,release_status,scheduled_start,scheduled_end,created_by)
  values(s.id,p_channel_id,pid,'scheduled',p_starts_at,ends,auth.uid())
  on conflict(submission_id) do update set channel_id=excluded.channel_id,program_id=excluded.program_id,
    release_status='scheduled',scheduled_start=excluded.scheduled_start,scheduled_end=excluded.scheduled_end,updated_at=now()
  returning id into rid;
  update public.crtv_episode_submissions set release_status='scheduled' where id=s.id;
  return jsonb_build_object('release_id',rid,'program_id',pid,'channel_id',p_channel_id,'starts_at',p_starts_at,'ends_at',ends,'video_id',video);
end $$;
revoke all on function public.crtv_admin_schedule_approved_episode(uuid,text,timestamptz,integer,boolean) from public,anon;
grant execute on function public.crtv_admin_schedule_approved_episode(uuid,text,timestamptz,integer,boolean) to authenticated;

-- This is a trigger-only SECURITY DEFINER function; browser roles must not invoke it directly.
revoke all on function public.crtv_increment_channel_view_total() from public,anon,authenticated;

-- Free membership enrollment is self-service but must not be callable by anonymous roles.
revoke all on function public.crtv_join_free_membership() from public,anon;
grant execute on function public.crtv_join_free_membership() to authenticated;

-- Other privileged administrator entry points found in the function inventory.
create or replace function private.crtv_capture_creator_performance()
returns integer
language plpgsql
security definer
set search_path=''
as $$
declare captured integer:=0;
begin
  if not private.crtv_is_network_admin() then
    raise exception 'Network administrator access required' using errcode='42501';
  end if;
  insert into public.crtv_creator_performance_history
    (creator_profile_id,followers_total,profile_views_30d,episodes_30d,community_posts_30d,ranking_score)
  select creator_profile_id,follower_count::integer,profile_views_30d::integer,
    episodes_30d::integer,community_posts_30d::integer,growth_score::numeric
  from public.crtv_creator_growth_rankings()
  on conflict(creator_profile_id,captured_at) do nothing;
  get diagnostics captured = row_count;
  return captured;
end $$;
revoke all on function private.crtv_capture_creator_performance() from public,anon;
grant execute on function private.crtv_capture_creator_performance() to authenticated;

create or replace function public.crtv_admin_refresh_intelligent_programming()
returns jsonb
language plpgsql
security invoker
set search_path=''
as $$
begin
  if auth.uid() is null or not private.crtv_is_network_admin() then
    raise exception 'Network administrator access required' using errcode='42501';
  end if;
  return private.crtv_refresh_intelligent_programming();
end $$;
revoke all on function public.crtv_admin_refresh_intelligent_programming() from public,anon;
grant execute on function public.crtv_admin_refresh_intelligent_programming() to authenticated;

commit;
