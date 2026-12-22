-- CrowRules TV 3.0: broadcast control plane
-- Apply after supabase/schema.sql. Worker writes must use a server-side service-role key only.
alter table public.crtv_channels
  add column if not exists fallback_source_type text,
  add column if not exists fallback_source_id text,
  add column if not exists fallback_enabled boolean not null default false;

create table if not exists public.crtv_broadcast_state (
  channel_id text primary key references public.crtv_channels(id) on delete cascade,
  status text not null default 'offline'
    check (status in ('offline','starting','on_air','fallback','degraded','error')),
  current_playout_id uuid references public.crtv_playout_schedule(id) on delete set null,
  current_title text,
  worker_id text,
  worker_version text,
  heartbeat_at timestamptz,
  stream_checked_at timestamptz,
  stream_ok boolean,
  stream_detail text,
  last_error text,
  updated_at timestamptz not null default now()
);

create table if not exists public.crtv_broadcast_events (
  id bigint generated always as identity primary key,
  channel_id text references public.crtv_channels(id) on delete set null,
  event_type text not null,
  severity text not null default 'info' check (severity in ('info','warning','error')),
  message text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists crtv_broadcast_events_created_idx
  on public.crtv_broadcast_events(created_at desc);
create index if not exists crtv_broadcast_state_heartbeat_idx
  on public.crtv_broadcast_state(heartbeat_at desc);

alter table public.crtv_broadcast_state enable row level security;
alter table public.crtv_broadcast_events enable row level security;
grant select on public.crtv_broadcast_state to anon, authenticated;
grant select on public.crtv_broadcast_events to authenticated;

drop policy if exists "Public can view broadcast status" on public.crtv_broadcast_state;
create policy "Public can view broadcast status"
  on public.crtv_broadcast_state for select to anon, authenticated using (true);

drop policy if exists "Network admins view broadcast events" on public.crtv_broadcast_events;
create policy "Network admins view broadcast events"
  on public.crtv_broadcast_events for select to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') in ('network_admin','network_owner'));

-- No browser write policies are created for either table. The private worker uses
-- its server-side service-role credential and must never expose it to the browser.
