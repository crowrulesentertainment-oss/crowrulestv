-- CrowRules TV: per-channel fallback source configuration.
-- Browser writes are restricted to authenticated network owners/admins.

create table if not exists public.crtv_channel_fallbacks (
  channel_id text primary key references public.crtv_channels(id) on delete cascade,
  source_type text not null check (source_type in ('direct_media','live_input')),
  source_url text not null check (source_url ~* '^https://'),
  enabled boolean not null default false,
  updated_at timestamptz not null default now()
);

create index if not exists crtv_channel_fallbacks_enabled_idx
  on public.crtv_channel_fallbacks(enabled) where enabled = true;

alter table public.crtv_channel_fallbacks enable row level security;

grant select, insert, update, delete on public.crtv_channel_fallbacks to authenticated;

drop policy if exists "Network admins manage channel fallbacks" on public.crtv_channel_fallbacks;
create policy "Network admins manage channel fallbacks"
  on public.crtv_channel_fallbacks
  for all
  to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') in ('network_admin','network_owner'))
  with check ((select auth.jwt() -> 'app_metadata' ->> 'role') in ('network_admin','network_owner'));
