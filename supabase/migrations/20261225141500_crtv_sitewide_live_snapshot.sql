-- Read-only public snapshot for the CrowRules+ sitewide live visitor counter.
create or replace function public.crtv_site_live_visitor_snapshot()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $function$
  select pg_catalog.jsonb_build_object(
    'total',
      (select count(*)::integer
         from public.crtv_site_live_visitors
        where last_seen_at >= pg_catalog.now() - interval '75 seconds'),
    'pages',
      coalesce((
        select pg_catalog.jsonb_agg(
          pg_catalog.jsonb_build_object('path', page_path, 'count', visitor_count)
          order by visitor_count desc, page_path
        )
        from (
          select page_path, count(*)::integer as visitor_count
            from public.crtv_site_live_visitors
           where last_seen_at >= pg_catalog.now() - interval '75 seconds'
           group by page_path
        ) active_pages
      ), '[]'::jsonb),
    'updated_at', pg_catalog.now()
  );
$function$;
revoke all on function public.crtv_site_live_visitor_snapshot() from public, anon, authenticated;
grant execute on function public.crtv_site_live_visitor_snapshot() to anon, authenticated;
