-- Cron finalizes aired episodes and queues in-app notifications, alongside task/guest reminders.
create or replace function private.crtv_enqueue_production_reminders()
returns integer language plpgsql set search_path='' as $$
declare inserted_count integer:=0; n integer:=0;
begin
 update public.crtv_network_release_pipeline set release_status='aired',updated_at=now()
 where release_status='scheduled' and scheduled_end<=now();
 get diagnostics n=row_count; inserted_count:=inserted_count+n;
 insert into public.crtv_network_notifications(recipient_user_id,notification_type,title,message,href,dedupe_key)
 select s.submitted_by,'episode_aired','Your episode has aired','Your episode "'||s.submission_title||'" has completed its scheduled CrowRules TV broadcast.','membership.html','aired:'||s.id::text
 from public.crtv_episode_submissions s join public.crtv_network_release_pipeline r on r.submission_id=s.id
 where r.release_status='aired' and s.release_status='scheduled' on conflict(dedupe_key) do nothing;
 get diagnostics n=row_count; inserted_count:=inserted_count+n;
 update public.crtv_episode_submissions s set release_status='aired'
 where s.release_status='scheduled' and exists(select 1 from public.crtv_network_release_pipeline r where r.submission_id=s.id and r.release_status='aired');
 insert into public.crtv_network_notifications(recipient_user_id,notification_type,title,message,href,dedupe_key)
 select distinct coalesce(cp.owner_user_id,t.created_by),'task_due','Production task due soon','Task "'||t.title||'" is due within 24 hours.','membership.html','task:'||t.id::text||':24h'
 from public.crtv_production_tasks t left join public.crtv_creator_profiles cp on cp.id=t.assigned_creator_profile_id
 where t.status not in ('done','blocked') and t.due_at>now() and t.due_at<=now()+interval '24 hours' on conflict(dedupe_key) do nothing;
 get diagnostics n=row_count; inserted_count:=inserted_count+n;
 insert into public.crtv_network_notifications(recipient_user_id,notification_type,title,message,href,dedupe_key)
 select g.created_by,'guest_recording','Guest recording coming up','Recording "'||g.session_title||'" with '||g.guest_name||' starts within 24 hours.','membership.html','guest:'||g.id::text||':24h'
 from public.crtv_guest_recording_sessions g where g.recording_status in ('scheduled','confirmed') and g.starts_at>now() and g.starts_at<=now()+interval '24 hours' on conflict(dedupe_key) do nothing;
 get diagnostics n=row_count; inserted_count:=inserted_count+n;return inserted_count;end $$;
revoke all on function private.crtv_enqueue_production_reminders() from public,anon,authenticated;
