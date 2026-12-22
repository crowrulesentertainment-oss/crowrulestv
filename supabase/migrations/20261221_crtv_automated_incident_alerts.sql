-- Automated broadcast incident detection, recovery and notification queue.
-- Runs once per minute using pg_cron. Only active channels with a previously
-- active/expected transmission and a stale heartbeat or failed output are incidents.
create table if not exists public.crtv_incident_notifications (
 id uuid primary key default gen_random_uuid(),
 incident_id uuid not null references public.crtv_incidents(id) on delete cascade,
 event_type text not null check(event_type in ('opened','recovered')),
 recipient_email text not null,
 delivery_status text not null default 'pending' check(delivery_status in ('pending','sent','failed','skipped')),
 created_at timestamptz not null default now(),
 sent_at timestamptz,
 provider_message_id text,
 last_error text,
 unique(incident_id,event_type,recipient_email)
);
create index if not exists crtv_incident_notifications_pending_idx on public.crtv_incident_notifications(delivery_status,created_at);
alter table public.crtv_incident_notifications enable row level security;
revoke all on public.crtv_incident_notifications from anon,authenticated;
grant select on public.crtv_incident_notifications to authenticated;
grant all on public.crtv_incident_notifications to service_role;
drop policy if exists "Network admins read incident notifications" on public.crtv_incident_notifications;
create policy "Network admins read incident notifications" on public.crtv_incident_notifications for select to authenticated
using ((auth.jwt()->'app_metadata'->>'role') in ('network_admin','network_owner'));

create or replace function public.crtv_scan_broadcast_incidents()
returns integer language plpgsql security definer set search_path = '' as $$
declare r record; v_count integer:=0; v_incident uuid; v_now timestamptz:=now();
begin
 for r in
  select s.channel_id,s.status,s.heartbeat_at,s.stream_ok,s.last_error,c.channel_number,c.name
  from public.crtv_broadcast_state s join public.crtv_channels c on c.id=s.channel_id
  where c.is_active is true and (
   (s.status in ('on_air','fallback','degraded') and
    (s.heartbeat_at is null or s.heartbeat_at < v_now-interval '90 seconds' or s.stream_ok is false))
   or (s.heartbeat_at is not null and s.status not in ('offline') and s.heartbeat_at < v_now-interval '90 seconds')
  )
 loop
  if not exists(select 1 from public.crtv_incidents i where i.channel_id=r.channel_id and i.title like '[AUTO] Broadcast unavailable%' and i.status<>'resolved') then
   insert into public.crtv_incidents(channel_id,title,description,severity,status,opened_at)
   values(r.channel_id,'[AUTO] Broadcast unavailable — CH '||r.channel_number||' '||r.name,
    'Automated monitor detected an unhealthy broadcast state. Status: '||coalesce(r.status,'unknown')||
    '; last heartbeat: '||coalesce(r.heartbeat_at::text,'not received')||
    '; stream check: '||coalesce(r.stream_ok::text,'unknown')||
    case when r.last_error is not null then '; last error: '||left(r.last_error,1000) else '' end,
    case when r.status='degraded' or r.stream_ok is false then 'critical' else 'error' end,'open',v_now)
   returning id into v_incident;
   insert into public.crtv_incident_notifications(incident_id,event_type,recipient_email)
   values(v_incident,'opened','crowrulesentertainment@gmail.com') on conflict do nothing;
   v_count:=v_count+1;
  end if;
 end loop;
 for r in
  select i.id,i.channel_id from public.crtv_incidents i
  join public.crtv_broadcast_state s on s.channel_id=i.channel_id
  where i.title like '[AUTO] Broadcast unavailable%' and i.status<>'resolved'
   and s.status in ('on_air','fallback') and s.stream_ok is true
   and s.heartbeat_at is not null and s.heartbeat_at>=v_now-interval '90 seconds'
 loop
  update public.crtv_incidents set status='resolved',resolved_at=v_now,updated_at=v_now,
   resolution_notes=concat_ws(E'\n',nullif(resolution_notes,''),'Automatically resolved after a healthy stream check and fresh worker heartbeat.')
  where id=r.id;
  insert into public.crtv_incident_notifications(incident_id,event_type,recipient_email)
  values(r.id,'recovered','crowrulesentertainment@gmail.com') on conflict do nothing;
  v_count:=v_count+1;
 end loop;
 return v_count;
end $$;
revoke all on function public.crtv_scan_broadcast_incidents() from public,anon,authenticated;
grant execute on function public.crtv_scan_broadcast_incidents() to service_role;
do $$ begin
 if exists(select 1 from cron.job where jobname='crtv-automated-incident-monitor') then
  perform cron.unschedule((select jobid from cron.job where jobname='crtv-automated-incident-monitor' limit 1));
 end if;
 perform cron.schedule('crtv-automated-incident-monitor','* * * * *','select public.crtv_scan_broadcast_incidents();');
end $$;
