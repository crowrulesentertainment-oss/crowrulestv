-- CrowRules+ sitewide live visitor presence.
-- One anonymous browser identity is counted across every public and admin page.
-- No names, emails, IP addresses, or query strings are stored.

create table if not exists public.crtv_site_live_visitors (
  visitor_id uuid primary key,
  page_path text not null check (char_length(page_path) between 1 and 300),
  first_seen_at timestamptz not null default clock_timestamp(),
  last_seen_at timestamptz not null default clock_timestamp()
);

create index if not exists crtv_site_live_visitors_seen_idx
  on public.crtv_site_live_visitors (last_seen_at desc);

alter table public.crtv_site_live_visitors enable row level security;
revoke all on table public.crtv_site_live_visitors from public, anon, authenticated;

create or replace function public.crtv_site_live_visitor_heartbeat(
  _visitor_id uuid,
  _page_path text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  safe_path text := left(btrim(coalesce(_page_path, '')), 300);
  live_total integer;
  page_totals jsonb;
begin
  if _visitor_id is null then
    raise exception 'visitor_id is required';
  end if;

  if safe_path = '' or left(safe_path, 1) <> '/' then
    raise exception 'A valid page path is required';
  end if;

  insert into public.crtv_site_live_visitors (visitor_id, page_path, last_seen_at)
  values (_visitor_id, safe_path, pg_catalog.clock_timestamp())
  on conflict (visitor_id)
  do update set
    page_path = excluded.page_path,
    last_seen_at = excluded.last_seen_at;

  -- Keep the presence table compact without a separate scheduled job.
  delete from public.crtv_site_live_visitors
   where last_seen_at < pg_catalog.clock_timestamp() - interval '1 day';

  select count(*)::integer
    into live_total
    from public.crtv_site_live_visitors
   where last_seen_at >= pg_catalog.clock_timestamp() - interval '75 seconds';

  select coalesce(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object('path', page_path, 'count', visitor_count)
      order by visitor_count desc, page_path
    ),
    '[]'::jsonb
  )
    into page_totals
    from (
      select page_path, count(*)::integer as visitor_count
        from public.crtv_site_live_visitors
       where last_seen_at >= pg_catalog.clock_timestamp() - interval '75 seconds'
       group by page_path
    ) active_pages;

  return pg_catalog.jsonb_build_object(
    'total', live_total,
    'pages', page_totals,
    'updated_at', pg_catalog.clock_timestamp()
  );
end;
$function$;

revoke all on function public.crtv_site_live_visitor_heartbeat(uuid, text) from public, anon, authenticated;
grant execute on function public.crtv_site_live_visitor_heartbeat(uuid, text) to anon, authenticated;
