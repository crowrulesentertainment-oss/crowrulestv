-- Admin-only performance snapshot capture, using the network's actual creator ranking aggregates.
create schema if not exists private;
create or replace function private.crtv_capture_creator_performance()
returns integer language plpgsql security definer set search_path='' as $$
declare captured integer:=0;
begin
 if coalesce(auth.jwt()->'app_metadata'->>'role','') not in ('network_admin','network_owner') then
  raise exception 'Network administrator access required' using errcode='42501';
 end if;
 insert into public.crtv_creator_performance_history
 (creator_profile_id,followers_total,profile_views_30d,episodes_30d,community_posts_30d,ranking_score)
 select creator_profile_id,follower_count::integer,profile_views_30d::integer,episodes_30d::integer,community_posts_30d::integer,growth_score::numeric
 from public.crtv_creator_growth_rankings()
 on conflict(creator_profile_id,captured_at) do nothing;
 get diagnostics captured = row_count;
 return captured;
end $$;
revoke all on function private.crtv_capture_creator_performance() from public,anon;
grant usage on schema private to authenticated;
grant execute on function private.crtv_capture_creator_performance() to authenticated;
create or replace function public.crtv_capture_creator_performance()
returns integer language sql security invoker set search_path='' as $$ select private.crtv_capture_creator_performance() $$;
revoke all on function public.crtv_capture_creator_performance() from public,anon;
grant execute on function public.crtv_capture_creator_performance() to authenticated;