-- CrowRules TV: align public current-viewer counts with Mission Control.
-- Only sessions with a heartbeat in the last 75 seconds and no explicit close count.
create or replace function public.crtv_public_current_viewers()
returns table(channel_id text, viewer_count bigint)
language sql
stable
security definer
set search_path = public
as $$
  select c.id as channel_id,
         count(distinct h.session_id)::bigint as viewer_count
    from public.crtv_channels c
    left join public.crtv_viewer_heartbeats h
      on h.channel_id = c.id
     and h.seen_at >= now() - interval '75 seconds'
    left join public.crtv_viewer_sessions s
      on s.session_id = h.session_id
     and s.channel_id = h.channel_id
     and s.ended_at is null
   where c.is_active = true
     and (h.session_id is null or s.session_id is not null)
   group by c.id;
$$;
revoke all on function public.crtv_public_current_viewers() from public;
grant execute on function public.crtv_public_current_viewers() to anon, authenticated;
