-- Enable public channel pages to receive Mission Control changes through Supabase Realtime.
-- RLS remains the authorization boundary; this migration only adds existing public tables
-- to the Realtime publication. No new table grants or policies are introduced.

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'crtv_channels',
    'crtv_channel_playlists',
    'crtv_programs',
    'crtv_broadcast_state'
  ]
  loop
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = table_name
    ) then
      execute format(
        'alter publication supabase_realtime add table public.%I',
        table_name
      );
    end if;
  end loop;
end
$$;
