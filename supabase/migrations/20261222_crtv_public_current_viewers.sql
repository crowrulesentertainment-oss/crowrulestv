-- Public, privacy-preserving aggregate for current CrowRules TV channel audiences.
-- Exposes counts only; raw viewer session and heartbeat rows remain admin-only.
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
  where c.is_active = true
  group by c.id;
$$;
revoke all on function public.crtv_public_current_viewers() from public;
grant execute on function public.crtv_public_current_viewers() to anon, authenticated;
