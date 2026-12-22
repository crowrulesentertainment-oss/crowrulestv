-- Protect source URLs and fallback configuration from public/ordinary-user reads.
-- Apply after 20261221_broadcast_control_plane.sql.

create table if not exists public.crtv_channel_fallbacks (
  channel_id text primary key references public.crtv_channels(id) on delete cascade,
  source_type text not null check (source_type in ('direct_media','live_input')),
  source_url text not null,
  enabled boolean not null default false,
  updated_at timestamptz not null default now(),
  constraint crtv_fallback_https check (source_url ~* '^https://')
);

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='crtv_channels' and column_name='fallback_source_type'
  ) then
    execute $migration$
      insert into public.crtv_channel_fallbacks(channel_id,source_type,source_url,enabled)
      select id,fallback_source_type,fallback_source_id,fallback_enabled
      from public.crtv_channels
      where fallback_source_type in ('direct_media','live_input')
        and fallback_source_id ~* '^https://'
      on conflict (channel_id) do update set
        source_type=excluded.source_type,
        source_url=excluded.source_url,
        enabled=excluded.enabled,
        updated_at=now()
    $migration$;
  end if;
end $$;

alter table public.crtv_channel_fallbacks enable row level security;
revoke all on public.crtv_channel_fallbacks from public, anon;
grant select,insert,update,delete on public.crtv_channel_fallbacks to authenticated;
grant select,insert,update,delete on public.crtv_channel_fallbacks to service_role;
grant select on public.crtv_channels to service_role;
grant select on public.crtv_playout_schedule to service_role;
grant select,insert,update on public.crtv_broadcast_state to service_role;
grant insert on public.crtv_broadcast_events to service_role;

drop policy if exists "Network admins manage channel fallbacks" on public.crtv_channel_fallbacks;
create policy "Network admins manage channel fallbacks"
  on public.crtv_channel_fallbacks for all to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') in ('network_admin','network_owner'))
  with check ((select auth.jwt() -> 'app_metadata' ->> 'role') in ('network_admin','network_owner'));

alter table public.crtv_channels
  drop column if exists fallback_source_type,
  drop column if exists fallback_source_id,
  drop column if exists fallback_enabled;

-- Anonymous viewers only receive the fields needed to render the public channel directory.
revoke select on public.crtv_channels from public, anon;
grant select (
  id,channel_number,name,genre,description,playlist_id,video_id,artwork_url,
  is_active,sort_order,created_at,updated_at,logo_url,stream_url,is_featured
) on public.crtv_channels to anon;

-- Playout source URLs are private operational configuration, not public EPG data.
revoke select on public.crtv_playout_schedule from public, anon;
drop policy if exists "Public can view enabled playout schedule" on public.crtv_playout_schedule;
drop policy if exists "Network admins view playout schedule" on public.crtv_playout_schedule;
create policy "Network admins view playout schedule"
  on public.crtv_playout_schedule for select to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') in ('network_admin','network_owner'));
