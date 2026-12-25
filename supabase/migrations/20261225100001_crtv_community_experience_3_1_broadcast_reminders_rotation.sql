-- 3.1 follow-up: broadcast reminder delivery, aired-state reconciliation,
-- and contributor-aware round-robin episode rotation.
create or replace function private.crtv_process_programming_queue()
returns jsonb language plpgsql security definer set search_path='' as $$
declare s record; v_submission public.crtv_episode_submissions%rowtype; q record;
v_video_id text; v_program_id uuid; v_generated integer:=0; v_scheduled integer:=0; v_conflicts integer:=0; v_next timestamptz;
begin
 for s in select * from public.crtv_series_schedules where is_active=true and next_run_at<=now()+interval '14 days' order by next_run_at for update skip locked loop
  select es.* into v_submission from public.crtv_episode_submissions es
  where es.project_id=s.project_id and es.status in ('approved','published') and es.qc_status='passed'
    and es.release_status not in ('scheduled','aired')
    and not exists(select 1 from public.crtv_programming_queue pq where pq.submission_id=es.id and pq.status in ('queued','scheduled','aired'))
  order by case when s.rotation_mode='shuffle' then random() else 0 end,
    case when s.rotation_mode='round_robin' and es.submitted_by=s.last_submitter_id then 1 else 0 end,
    es.submitted_at asc limit 1;
  if found then
   insert into public.crtv_programming_queue(submission_id,channel_id,title,description,planned_start,duration_seconds,rotation_mode,series_schedule_id,status)
   values(v_submission.id,s.channel_id,v_submission.submission_title,v_submission.episode_description,s.next_run_at,s.duration_seconds,s.rotation_mode,s.id,'queued')
   on conflict do nothing;
   if found then v_generated:=v_generated+1;end if;
  end if;
  v_next:=(s.next_run_at at time zone s.timezone+interval '7 days') at time zone s.timezone;
  update public.crtv_series_schedules set next_run_at=v_next,last_submitter_id=coalesce(v_submission.submitted_by,last_submitter_id),updated_at=now() where id=s.id;
 end loop;
 for q in select pq.*,es.video_url,c.youtube_channel_url from public.crtv_programming_queue pq join public.crtv_episode_submissions es on es.id=pq.submission_id join public.crtv_channels c on c.id=pq.channel_id where pq.status='queued' order by pq.planned_start,pq.rotation_order,pq.created_at for update of pq skip locked loop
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
 update public.crtv_programming_queue set status='aired',updated_at=now() where status='scheduled' and scheduled_end<=now();
 insert into public.crtv_network_notifications(recipient_user_id,notification_type,title,message,href,dedupe_key)
 select es.submitted_by,'broadcast_reminder','Your episode airs within 24 hours','“'||q.title||'” is scheduled on '||c.name||' for '||to_char(q.planned_start at time zone 'America/Los_Angeles','Dy, Mon DD at FMHH12:MI AM')||' Pacific.','programming.html','broadcast-reminder:'||q.id::text
 from public.crtv_programming_queue q join public.crtv_episode_submissions es on es.id=q.submission_id join public.crtv_channels c on c.id=q.channel_id
 where q.status='scheduled' and q.planned_start between now() and now()+interval '24 hours'
 and not exists(select 1 from public.crtv_network_notifications n where n.recipient_user_id=es.submitted_by and n.dedupe_key='broadcast-reminder:'||q.id::text);
 return jsonb_build_object('series_slots_created',v_generated,'episodes_scheduled',v_scheduled,'conflicts',v_conflicts);
end $$;
revoke all on function private.crtv_process_programming_queue() from public,anon,authenticated;