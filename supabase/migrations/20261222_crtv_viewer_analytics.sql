-- CrowRules TV live viewer analytics.
-- Public viewers can register a pseudonymous session and append heartbeats.
-- Only network admins can read audience records or count snapshots.

create table if not exists public.crtv_viewer_sessions (
  session_id uuid primary key,
  channel_id text not null references public.crtv_channels(id) on delete cascade,
  started_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index if not exists crtv_viewer_sessions_channel_seen_idx
  on public.crtv_viewer_sessions(channel_id,last_seen_at desc);
create index if not exists crtv_viewer_sessions_started_idx
  on public.crtv_viewer_sessions(started_at desc);
alter table public.crtv_viewer_sessions enable row level security;
grant insert, select, delete on public.crtv_viewer_sessions to authenticated;
grant insert on public.crtv_viewer_sessions to anon;

drop policy if exists "Public can start and heartbeat viewer sessions" on public.crtv_viewer_sessions;
create policy "Public can start and heartbeat viewer sessions"
  on public.crtv_viewer_sessions for insert to anon, authenticated
  with check (last_seen_at > now() - interval '2 minutes' and last_seen_at < now() + interval '1 minute');
drop policy if exists "Network admins can view viewer sessions" on public.crtv_viewer_sessions;
create policy "Network admins can view viewer sessions"
  on public.crtv_viewer_sessions for select to authenticated
  using ((select auth.jwt()->'app_metadata'->>'role') in ('network_admin','network_owner'));
drop policy if exists "Network admins prune old viewer sessions" on public.crtv_viewer_sessions;
create policy "Network admins prune old viewer sessions"
  on public.crtv_viewer_sessions for delete to authenticated
  using ((select auth.jwt()->'app_metadata'->>'role') in ('network_admin','network_owner'));
revoke update on public.crtv_viewer_sessions from anon, authenticated;

create table if not exists public.crtv_viewer_heartbeats (
  id bigint generated always as identity primary key,
  session_id uuid not null,
  channel_id text not null references public.crtv_channels(id) on delete cascade,
  seen_at timestamptz not null default now()
);
create index if not exists crtv_viewer_heartbeats_seen_idx
  on public.crtv_viewer_heartbeats(seen_at desc);
create index if not exists crtv_viewer_heartbeats_session_seen_idx
  on public.crtv_viewer_heartbeats(session_id,seen_at desc);
alter table public.crtv_viewer_heartbeats enable row level security;
grant insert, select, delete on public.crtv_viewer_heartbeats to authenticated;
grant insert on public.crtv_viewer_heartbeats to anon;
drop policy if exists "Public can record viewer heartbeats" on public.crtv_viewer_heartbeats;
create policy "Public can record viewer heartbeats"
  on public.crtv_viewer_heartbeats for insert to anon, authenticated
  with check (seen_at > now() - interval '2 minutes' and seen_at < now() + interval '1 minute');
drop policy if exists "Network admins can view viewer heartbeats" on public.crtv_viewer_heartbeats;
create policy "Network admins can view viewer heartbeats"
  on public.crtv_viewer_heartbeats for select to authenticated
  using ((select auth.jwt()->'app_metadata'->>'role') in ('network_admin','network_owner'));
drop policy if exists "Network admins prune old viewer heartbeats" on public.crtv_viewer_heartbeats;
create policy "Network admins prune old viewer heartbeats"
  on public.crtv_viewer_heartbeats for delete to authenticated
  using ((select auth.jwt()->'app_metadata'->>'role') in ('network_admin','network_owner'));

create table if not exists public.crtv_viewer_count_samples (
  id bigint generated always as identity primary key,
  channel_id text not null references public.crtv_channels(id) on delete cascade,
  sample_at timestamptz not null default now(),
  viewer_count integer not null default 0 check (viewer_count >= 0),
  unique(channel_id,sample_at)
);
create index if not exists crtv_viewer_count_samples_channel_time_idx
  on public.crtv_viewer_count_samples(channel_id,sample_at desc);
alter table public.crtv_viewer_count_samples enable row level security;
grant select, insert, delete on public.crtv_viewer_count_samples to authenticated;
drop policy if exists "Network admins view viewer count samples" on public.crtv_viewer_count_samples;
create policy "Network admins view viewer count samples"
  on public.crtv_viewer_count_samples for select to authenticated
  using ((select auth.jwt()->'app_metadata'->>'role') in ('network_admin','network_owner'));
drop policy if exists "Network admins record viewer count samples" on public.crtv_viewer_count_samples;
create policy "Network admins record viewer count samples"
  on public.crtv_viewer_count_samples for insert to authenticated
  with check ((select auth.jwt()->'app_metadata'->>'role') in ('network_admin','network_owner'));
drop policy if exists "Network admins prune old viewer samples" on public.crtv_viewer_count_samples;
create policy "Network admins prune old viewer samples"
  on public.crtv_viewer_count_samples for delete to authenticated
  using ((select auth.jwt()->'app_metadata'->>'role') in ('network_admin','network_owner'));

create or replace view public.crtv_viewer_daily_analytics
with (security_invoker = true)
as
select
  channel_id,
  (sample_at at time zone 'UTC')::date as sample_day,
  max(viewer_count)::integer as peak_viewers,
  sum(viewer_count::bigint * 5)::bigint as viewer_minutes,
  count(*)::integer as sample_count
from public.crtv_viewer_count_samples
group by channel_id, (sample_at at time zone 'UTC')::date;
grant select on public.crtv_viewer_daily_analytics to authenticated;
