-- CrowRules TV Community Experience 3.2 — Intelligent Network Programming
-- Rule-based recommendations; no existing published airtime is moved automatically.

create table if not exists public.crtv_channel_programming_strategy (
 channel_id text primary key references public.crtv_channels(id) on delete cascade,
 target_weekly_hours numeric(5,1) not null default 120 check(target_weekly_hours between 1 and 168),
 prime_time_start time not null default '18:00',
 prime_time_end time not null default '23:00',
 rotation_mode text not null default 'round_robin' check(rotation_mode in ('sequential','round_robin','shuffle')),
 promotion_enabled boolean not null default true,
 balancing_weight numeric(5,2) not null default 1 check(balancing_weight between 0 and 5),
 updated_by uuid,
 updated_at timestamptz not null default now()
);
create table if not exists public.crtv_channel_programming_insights (
 channel_id text primary key references public.crtv_channels(id) on delete cascade,
 total_views bigint not null default 0,
 visits_30d bigint not null default 0,
 live_viewers bigint not null default 0,
 upcoming_programs_7d integer not null default 0,
 scheduled_hours_7d numeric(8,2) not null default 0,
 open_hour_slots_7d integer not null default 0,
 audience_score numeric(6,2) not null default 0,
 recommended_rotation text not null default 'round_robin',
 signal_strength text not null default 'limited',
 recommended_weekly_hours numeric(8,2) not null default 120,
 calculated_at timestamptz not null default now()
);
create table if not exists public.crtv_programming_recommendations (
 id uuid primary key default gen_random_uuid(),
 channel_id text not null references public.crtv_channels(id) on delete cascade,
 recommendation_type text not null check(recommendation_type in ('promote_premiere','fill_schedule_gap','balance_schedule','rotation_review')),
 program_id uuid references public.crtv_programs(id) on delete set null,
 suggested_start timestamptz,
 score numeric(6,2) not null default 0,
 title text not null,
 rationale text not null,
 evidence jsonb not null default '{}'::jsonb,
 status text not null default 'pending' check(status in ('pending','accepted','dismissed','expired')),
 generated_at timestamptz not null default now(),
 reviewed_at timestamptz,
 reviewed_by uuid
);
create index if not exists crtv_programming_recommendations_status_score_idx on public.crtv_programming_recommendations(status,score desc,generated_at desc);
create table if not exists public.crtv_premiere_promotions (
 id uuid primary key default gen_random_uuid(),
 program_id uuid not null unique references public.crtv_programs(id) on delete cascade,
 channel_id text not null references public.crtv_channels(id) on delete cascade,
 headline text not null,
 message text,
 image_url text,
 is_published boolean not null default false,
 starts_at timestamptz not null,
 ends_at timestamptz not null,
 created_by uuid,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 constraint crtv_premiere_promotions_valid_window check(ends_at>starts_at),
 constraint crtv_premiere_promotions_safe_image check(image_url is null or image_url ~* '^https?://')
);
alter table public.crtv_channel_programming_strategy enable row level security;
alter table public.crtv_channel_programming_insights enable row level security;
alter table public.crtv_programming_recommendations enable row level security;
alter table public.crtv_premiere_promotions enable row level security;
drop policy if exists "Network admins manage channel programming strategy" on public.crtv_channel_programming_strategy;
create policy "Network admins manage channel programming strategy" on public.crtv_channel_programming_strategy for all to authenticated using(coalesce((auth.jwt()->'app_metadata'->>'role'),'') in ('network_admin','network_owner')) with check(coalesce((auth.jwt()->'app_metadata'->>'role'),'') in ('network_admin','network_owner'));
drop policy if exists "Network admins read programming insights" on public.crtv_channel_programming_insights;
create policy "Network admins read programming insights" on public.crtv_channel_programming_insights for select to authenticated using(coalesce((auth.jwt()->'app_metadata'->>'role'),'') in ('network_admin','network_owner'));
drop policy if exists "Network admins manage programming recommendations" on public.crtv_programming_recommendations;
create policy "Network admins manage programming recommendations" on public.crtv_programming_recommendations for all to authenticated using(coalesce((auth.jwt()->'app_metadata'->>'role'),'') in ('network_admin','network_owner')) with check(coalesce((auth.jwt()->'app_metadata'->>'role'),'') in ('network_admin','network_owner'));
drop policy if exists "Public can view published premiere promotions" on public.crtv_premiere_promotions;
create policy "Public can view published premiere promotions" on public.crtv_premiere_promotions for select to anon,authenticated using(is_published=true and starts_at<=now()+interval '30 days' and ends_at>now());
drop policy if exists "Network admins manage premiere promotions" on public.crtv_premiere_promotions;
create policy "Network admins manage premiere promotions" on public.crtv_premiere_promotions for all to authenticated using(coalesce((auth.jwt()->'app_metadata'->>'role'),'') in ('network_admin','network_owner')) with check(coalesce((auth.jwt()->'app_metadata'->>'role'),'') in ('network_admin','network_owner'));
revoke all on public.crtv_channel_programming_strategy,public.crtv_channel_programming_insights,public.crtv_programming_recommendations,public.crtv_premiere_promotions from anon,authenticated;
grant select,insert,update,delete on public.crtv_channel_programming_strategy to authenticated;
grant select on public.crtv_channel_programming_insights to authenticated;
grant select,insert,update,delete on public.crtv_programming_recommendations to authenticated;
grant select,insert,update,delete on public.crtv_premiere_promotions to authenticated;
grant select on public.crtv_premiere_promotions to anon;
insert into public.crtv_channel_programming_strategy(channel_id) select id from public.crtv_channels where is_active on conflict(channel_id) do nothing;

create or replace function private.crtv_refresh_intelligent_programming()
returns jsonb language plpgsql security definer set search_path='' as $$
declare c record; v_visits bigint; v_live bigint; v_programs integer; v_hours numeric; v_gaps integer; v_score numeric; v_target numeric; v_rotation text; v_strength text; v_first_gap timestamptz; v_recs integer:=0; v_insights integer:=0; v_premiere record;
begin
 if auth.uid() is not null and coalesce(auth.jwt()->'app_metadata'->>'role','') not in ('network_admin','network_owner') then raise exception 'Network administrator access required' using errcode='42501'; end if;
 insert into public.crtv_channel_programming_strategy(channel_id) select id from public.crtv_channels where is_active on conflict(channel_id) do nothing;
 delete from public.crtv_programming_recommendations where status='pending' and generated_at<now()-interval '7 days';
 delete from public.crtv_programming_recommendations where status='pending' and recommendation_type='promote_premiere';
 for c in select ch.id,ch.name,ch.genre,ch.playlist_rotation_mode,st.target_weekly_hours,st.prime_time_start,st.prime_time_end,st.rotation_mode,st.promotion_enabled,st.balancing_weight,coalesce(v.total_views,0) total_views
  from public.crtv_channels ch join public.crtv_channel_programming_strategy st on st.channel_id=ch.id left join public.crtv_channel_view_totals v on v.channel_id=ch.id where ch.is_active
 loop
  select count(*) into v_visits from public.crtv_member_channel_visits where channel_id=c.id and visited_at>=now()-interval '30 days';
  select count(distinct h.session_id) into v_live from public.crtv_viewer_heartbeats h join public.crtv_viewer_sessions s on s.session_id=h.session_id and s.channel_id=h.channel_id and s.ended_at is null where h.channel_id=c.id and h.seen_at>=now()-interval '75 seconds';
  select count(*) into v_programs from public.crtv_programs pr where pr.channel_id=c.id and pr.is_published and pr.starts_at<now()+interval '7 days' and pr.ends_at>now();
  select coalesce(sum(extract(epoch from (least(pr.ends_at,now()+interval '7 days')-greatest(pr.starts_at,now())))/3600),0) into v_hours from public.crtv_programs pr where pr.channel_id=c.id and pr.is_published and pr.starts_at<now()+interval '7 days' and pr.ends_at>now();
  select count(*) into v_gaps from generate_series(date_trunc('hour',now()),date_trunc('hour',now())+interval '167 hours',interval '1 hour') g(slot) where not exists(select 1 from public.crtv_programs pr where pr.channel_id=c.id and pr.is_published and pr.starts_at<g.slot+interval '1 hour' and pr.ends_at>g.slot);
  select min(g.slot) into v_first_gap from generate_series(date_trunc('hour',now()),date_trunc('hour',now())+interval '167 hours',interval '1 hour') g(slot) where not exists(select 1 from public.crtv_programs pr where pr.channel_id=c.id and pr.is_published and pr.starts_at<g.slot+interval '1 hour' and pr.ends_at>g.slot);
  v_score:=round((case when (select max(total_views) from public.crtv_channel_view_totals)>0 then c.total_views::numeric/(select max(total_views) from public.crtv_channel_view_totals)*70 else 0 end)+(least(v_visits,50)::numeric/50*20)+(least(v_live,10)::numeric/10*10),2);
  v_target:=round(least(168,greatest(1,c.target_weekly_hours*(0.8+(v_score/100*0.4))*c.balancing_weight)),2);
  v_rotation:=case when (select count(*) from public.crtv_channel_playlists cp where cp.channel_id=c.id)>1 then c.rotation_mode else c.playlist_rotation_mode end;
  v_strength:=case when v_visits>=10 or c.total_views>=100 then 'strong' when v_visits>=3 or c.total_views>=25 then 'moderate' else 'limited' end;
  insert into public.crtv_channel_programming_insights(channel_id,total_views,visits_30d,live_viewers,upcoming_programs_7d,scheduled_hours_7d,open_hour_slots_7d,audience_score,recommended_rotation,signal_strength,recommended_weekly_hours,calculated_at)
  values(c.id,c.total_views,v_visits,v_live,v_programs,round(v_hours,2),v_gaps,v_score,v_rotation,v_strength,v_target,now())
  on conflict(channel_id) do update set total_views=excluded.total_views,visits_30d=excluded.visits_30d,live_viewers=excluded.live_viewers,upcoming_programs_7d=excluded.upcoming_programs_7d,scheduled_hours_7d=excluded.scheduled_hours_7d,open_hour_slots_7d=excluded.open_hour_slots_7d,audience_score=excluded.audience_score,recommended_rotation=excluded.recommended_rotation,signal_strength=excluded.signal_strength,recommended_weekly_hours=excluded.recommended_weekly_hours,calculated_at=now();
  v_insights:=v_insights+1;
  if c.promotion_enabled then
   for v_premiere in select pr.id,pr.title,pr.starts_at,pr.is_featured from public.crtv_programs pr where pr.channel_id=c.id and pr.is_published and pr.starts_at>now() and pr.starts_at<now()+interval '7 days'
    and not exists(select 1 from public.crtv_premiere_promotions pp where pp.program_id=pr.id and pp.is_published)
    and not exists(select 1 from public.crtv_programming_recommendations rr where rr.program_id=pr.id and rr.recommendation_type='promote_premiere' and rr.status in ('dismissed','accepted') and rr.generated_at>now()-interval '30 days')
    order by pr.is_featured desc,pr.starts_at limit 2
   loop
    insert into public.crtv_programming_recommendations(channel_id,recommendation_type,program_id,suggested_start,score,title,rationale,evidence)
    values(c.id,'promote_premiere',v_premiere.id,v_premiere.starts_at,least(100,v_score+case when v_premiere.is_featured then 15 else 5 end+case when (v_premiere.starts_at at time zone 'America/Los_Angeles')::time between c.prime_time_start and c.prime_time_end then 10 else 0 end),'Promote: '||v_premiere.title,'Upcoming premiere is within seven days. Feature it on the public programming calendar and network discovery surfaces.',jsonb_build_object('audience_score',v_score,'total_views',c.total_views,'visits_30d',v_visits,'featured',v_premiere.is_featured,'signal_strength',v_strength));
    v_recs:=v_recs+1;
   end loop;
  end if;
  if v_gaps>0 and not exists(select 1 from public.crtv_programming_recommendations rr where rr.channel_id=c.id and rr.recommendation_type='fill_schedule_gap' and rr.status='pending') then
   insert into public.crtv_programming_recommendations(channel_id,recommendation_type,suggested_start,score,title,rationale,evidence) values(c.id,'fill_schedule_gap',v_first_gap,least(100,40+v_score/2),'Open programming window: '||c.name,'The next seven days contain uncovered hourly windows. Review eligible QC-approved episodes before assigning airtime.',jsonb_build_object('open_hour_slots_7d',v_gaps,'first_gap',v_first_gap,'audience_score',v_score));
   v_recs:=v_recs+1;
  end if;
  if v_hours<v_target and v_gaps>0 and not exists(select 1 from public.crtv_programming_recommendations rr where rr.channel_id=c.id and rr.recommendation_type='balance_schedule' and rr.status='pending') then
   insert into public.crtv_programming_recommendations(channel_id,recommendation_type,suggested_start,score,title,rationale,evidence) values(c.id,'balance_schedule',v_first_gap,least(100,50+v_score/2),'Balance airtime: '||c.name,'Scheduled hours are below the audience-adjusted weekly target. Consider filling an open window; existing broadcasts will not be moved automatically.',jsonb_build_object('scheduled_hours_7d',round(v_hours,2),'recommended_weekly_hours',v_target,'audience_score',v_score));
   v_recs:=v_recs+1;
  end if;
  if (select count(*) from public.crtv_channel_playlists cp where cp.channel_id=c.id)>1 and c.playlist_rotation_mode<>c.rotation_mode and not exists(select 1 from public.crtv_programming_recommendations rr where rr.channel_id=c.id and rr.recommendation_type='rotation_review' and rr.status='pending') then
   insert into public.crtv_programming_recommendations(channel_id,recommendation_type,score,title,rationale,evidence) values(c.id,'rotation_review',v_score,'Review playlist rotation: '||c.name,'This channel has multiple linked playlists. Review its configured rotation against the network recommendation.',jsonb_build_object('current_rotation',c.playlist_rotation_mode,'recommended_rotation',c.rotation_mode,'playlist_count',(select count(*) from public.crtv_channel_playlists cp where cp.channel_id=c.id),'audience_score',v_score));
   v_recs:=v_recs+1;
  end if;
 end loop;
 return jsonb_build_object('channels_analyzed',v_insights,'recommendations_created',v_recs,'refreshed_at',now());
end $$;
revoke all on function private.crtv_refresh_intelligent_programming() from public,anon;
grant execute on function private.crtv_refresh_intelligent_programming() to authenticated;
create or replace function public.crtv_admin_refresh_intelligent_programming()
returns jsonb language plpgsql security invoker set search_path='' as $
begin
 if auth.uid() is null or coalesce(auth.jwt()->'app_metadata'->>'role','') not in ('network_admin','network_owner') then raise exception 'Network administrator access required' using errcode='42501'; end if;
 return private.crtv_refresh_intelligent_programming();
end $$;
revoke all on function public.crtv_admin_refresh_intelligent_programming() from public,anon;
grant execute on function public.crtv_admin_refresh_intelligent_programming() to authenticated;
do $$ begin
 if exists(select 1 from cron.job where jobname='crtv-intelligent-programming-6h') then perform cron.unschedule('crtv-intelligent-programming-6h'); end if;
 perform cron.schedule('crtv-intelligent-programming-6h','17 */6 * * *',$cmd$select private.crtv_refresh_intelligent_programming();$cmd$);
end $$;
