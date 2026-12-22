-- Publish every Mission Control table that can change network-facing state.
-- The public site listens for these events and rehydrates its current data from Supabase.
do $$
declare
  t text;
  mission_tables text[] := array[
    'crtv_channels','crtv_channel_playlists','crtv_channel_fallbacks',
    'crtv_programs','crtv_playout_schedule','crtv_output_readiness',
    'crtv_broadcast_state','crtv_broadcast_events','crtv_incidents',
    'crtv_broadcast_health_samples','crtv_incident_notifications'
  ];
begin
  for t in select unnest(mission_tables)
  loop
    if exists (
      select 1 from pg_class c
      join pg_namespace n on n.oid=c.relnamespace
      where n.nspname='public' and c.relname=t and c.relkind in ('r','p')
    ) and not exists (
      select 1 from pg_publication_tables
      where pubname='supabase_realtime'
        and schemaname='public'
        and tablename=t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;