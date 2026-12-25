-- CrowRules TV Community Experience 2.1
-- Additive opt-in activity feed, CrowPass levels, progress and public leaderboard.
begin;
create schema if not exists private;
revoke all on schema private from public,anon,authenticated;

create table if not exists public.crtv_crowpass_public_leaderboard (
 username text primary key, display_name text not null, points integer not null default 0 check(points>=0),
 level_name text not null default 'Hatchling', level_order integer not null default 1,
 next_level_points integer not null default 100, level_progress integer not null default 0 check(level_progress between 0 and 100),
 updated_at timestamptz not null default now()
);
alter table public.crtv_crowpass_public_leaderboard enable row level security;
revoke all on public.crtv_crowpass_public_leaderboard from public,anon,authenticated;
grant select on public.crtv_crowpass_public_leaderboard to anon,authenticated;
drop policy if exists "Public reads opted-in CrowPass leaderboard" on public.crtv_crowpass_public_leaderboard;
create policy "Public reads opted-in CrowPass leaderboard" on public.crtv_crowpass_public_leaderboard
for select to anon,authenticated using(true);

create table if not exists public.crtv_member_activity (
 id uuid primary key default gen_random_uuid(),
 source_type text not null check(source_type in ('achievement','poll_vote','channel_visit')),
 source_event_id uuid not null, member_username text not null, display_name text not null,
 event_type text not null, event_label text not null, created_at timestamptz not null default now(),
 unique(source_type,source_event_id)
);
create index if not exists crtv_member_activity_created_idx on public.crtv_member_activity(created_at desc);
alter table public.crtv_member_activity enable row level security;
revoke all on public.crtv_member_activity from public,anon,authenticated;
grant select on public.crtv_member_activity to anon,authenticated;
drop policy if exists "Public reads opted-in member activity" on public.crtv_member_activity;
create policy "Public reads opted-in member activity" on public.crtv_member_activity
for select to anon,authenticated using(true);

create table if not exists private.crtv_crowpass_member_index (
 user_id uuid primary key, username text not null, display_name text not null,
 points integer not null default 0, level_name text not null default 'Hatchling',
 level_order integer not null default 1, next_level_points integer not null default 100,
 level_progress integer not null default 0
);

create or replace function private.crtv_sync_crowpass_member(p_user_id uuid)
returns void language plpgsql security definer set search_path=''
as $$
declare v_username text;v_display text;v_public boolean:=false;v_points integer:=0;
 v_level text:='Hatchling';v_order integer:=1;v_next integer:=100;v_progress integer:=0;v_old_username text;
begin
 if p_user_id is null then return; end if;
 select username into v_old_username from private.crtv_crowpass_member_index where user_id=p_user_id;
 select coalesce(nullif(trim(p.display_name),''),nullif(trim(p.username),''),'CROW Member'),
 nullif(trim(p.username),''),p.is_public into v_display,v_username,v_public
 from public.membership_profiles p where p.id=p_user_id;
 if v_username is null then
  delete from public.crtv_crowpass_public_leaderboard where username=v_old_username;
  delete from public.crtv_member_activity where member_username=v_old_username;
  delete from private.crtv_crowpass_member_index where user_id=p_user_id;return;
 end if;
 v_public:=coalesce(v_public,false) and exists(select 1 from public.membership_subscriptions s
 where s.user_id=p_user_id and s.site_key='tv' and s.status in ('active','trialing'));
 select coalesce(sum(a.points),0)::integer into v_points from public.crtv_member_achievements ma
 join public.crtv_crowpass_achievements a on a.id=ma.achievement_id and a.is_active=true where ma.user_id=p_user_id;
 if v_points>=1000 then v_level:='Legend';v_order:=5;v_next:=1000;v_progress:=100;
 elsif v_points>=500 then v_level:='Sentinel';v_order:=4;v_next:=1000;v_progress:=least(100,((v_points-500)*100/500));
 elsif v_points>=250 then v_level:='Pathfinder';v_order:=3;v_next:=500;v_progress:=least(100,((v_points-250)*100/250));
 elsif v_points>=100 then v_level:='Scout';v_order:=2;v_next:=250;v_progress:=least(100,((v_points-100)*100/150));
 else v_progress:=least(100,(v_points*100/100));end if;
 if v_old_username is not null and v_old_username<>v_username then
  delete from public.crtv_crowpass_public_leaderboard where username=v_old_username;
  update public.crtv_member_activity set member_username=v_username,display_name=v_display where member_username=v_old_username;
 end if;
 insert into private.crtv_crowpass_member_index(user_id,username,display_name,points,level_name,level_order,next_level_points,level_progress)
 values(p_user_id,v_username,v_display,v_points,v_level,v_order,v_next,v_progress)
 on conflict(user_id) do update set username=excluded.username,display_name=excluded.display_name,points=excluded.points,
 level_name=excluded.level_name,level_order=excluded.level_order,next_level_points=excluded.next_level_points,level_progress=excluded.level_progress;
 if v_public then
  insert into public.crtv_crowpass_public_leaderboard(username,display_name,points,level_name,level_order,next_level_points,level_progress,updated_at)
  values(v_username,v_display,v_points,v_level,v_order,v_next,v_progress,now())
  on conflict(username) do update set display_name=excluded.display_name,points=excluded.points,level_name=excluded.level_name,
  level_order=excluded.level_order,next_level_points=excluded.next_level_points,level_progress=excluded.level_progress,updated_at=now();
 else
  delete from public.crtv_crowpass_public_leaderboard where username=v_username;
  delete from public.crtv_member_activity where member_username=v_username;
 end if;
end;$$;
revoke all on function private.crtv_sync_crowpass_member(uuid) from public,anon,authenticated;

create or replace function private.crtv_sync_crowpass_award()
returns trigger language plpgsql security definer set search_path=''
as $$
declare v_user uuid;
begin
 v_user:=case when tg_op='DELETE' then old.user_id else new.user_id end;
 perform private.crtv_sync_crowpass_member(v_user);
 if tg_op='INSERT' then
  insert into public.crtv_member_activity(source_type,source_event_id,member_username,display_name,event_type,event_label,created_at)
  select 'achievement',new.id,i.username,i.display_name,'achievement','Earned '||a.name,new.awarded_at
  from private.crtv_crowpass_member_index i join public.crtv_crowpass_achievements a on a.id=new.achievement_id
  join public.crtv_crowpass_public_leaderboard l on l.username=i.username where i.user_id=new.user_id
  on conflict(source_type,source_event_id) do nothing;return new;
 end if;
 if tg_op='DELETE' then delete from public.crtv_member_activity where source_type='achievement' and source_event_id=old.id;return old;end if;
 return null;
end;$$;
revoke all on function private.crtv_sync_crowpass_award() from public,anon,authenticated;

create or replace function private.crtv_log_community_vote()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
 perform private.crtv_sync_crowpass_member(new.user_id);
 insert into public.crtv_member_activity(source_type,source_event_id,member_username,display_name,event_type,event_label,created_at)
 select 'poll_vote',new.id,i.username,i.display_name,'community_vote','Voted in a CrowRules TV community poll',new.created_at
 from private.crtv_crowpass_member_index i join public.crtv_crowpass_public_leaderboard l on l.username=i.username
 where i.user_id=new.user_id on conflict(source_type,source_event_id) do nothing;return new;
end;$$;
revoke all on function private.crtv_log_community_vote() from public,anon,authenticated;

create or replace function private.crtv_sync_profile_crowpass()
returns trigger language plpgsql security definer set search_path=''
as $$begin perform private.crtv_sync_crowpass_member(new.id);return new;end;$$;
revoke all on function private.crtv_sync_profile_crowpass() from public,anon,authenticated;

create or replace function private.crtv_sync_subscription_crowpass()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
 if tg_op='DELETE' then perform private.crtv_sync_crowpass_member(old.user_id);return old;end if;
 perform private.crtv_sync_crowpass_member(new.user_id);return new;
end;$$;
revoke all on function private.crtv_sync_subscription_crowpass() from public,anon,authenticated;

drop trigger if exists crtv_crowpass_sync_award_trigger on public.crtv_member_achievements;
create trigger crtv_crowpass_sync_award_trigger after insert or delete on public.crtv_member_achievements
for each row execute function private.crtv_sync_crowpass_award();
drop trigger if exists crtv_community_vote_activity_trigger on public.crtv_community_poll_votes;
create trigger crtv_community_vote_activity_trigger after insert on public.crtv_community_poll_votes
for each row execute function private.crtv_log_community_vote();
drop trigger if exists crtv_profile_crowpass_sync_trigger on public.membership_profiles;
create trigger crtv_profile_crowpass_sync_trigger after insert or update of username,display_name,is_public on public.membership_profiles
for each row execute function private.crtv_sync_profile_crowpass();
drop trigger if exists crtv_subscription_crowpass_sync_trigger on public.membership_subscriptions;
create trigger crtv_subscription_crowpass_sync_trigger after insert or update of status,site_key or delete on public.membership_subscriptions
for each row execute function private.crtv_sync_subscription_crowpass();

create table if not exists public.crtv_member_channel_visits (
 id uuid primary key default gen_random_uuid(),user_id uuid not null references auth.users(id) on delete cascade,
 channel_id text not null,visited_at timestamptz not null default now(),unique(user_id,channel_id)
);
alter table public.crtv_member_channel_visits enable row level security;
revoke all on public.crtv_member_channel_visits from public,anon,authenticated;
grant select,insert on public.crtv_member_channel_visits to authenticated;
drop policy if exists "Members read own channel exploration" on public.crtv_member_channel_visits;
create policy "Members read own channel exploration" on public.crtv_member_channel_visits
for select to authenticated using(user_id=(select auth.uid()));
drop policy if exists "Members record own channel exploration" on public.crtv_member_channel_visits;
create policy "Members record own channel exploration" on public.crtv_member_channel_visits
for insert to authenticated with check(user_id=(select auth.uid()));

create or replace function private.crtv_log_channel_visit()
returns trigger language plpgsql security definer set search_path=''
as $$
declare v_achievement uuid;v_count integer;
begin
 perform private.crtv_sync_crowpass_member(new.user_id);
 insert into public.crtv_member_activity(source_type,source_event_id,member_username,display_name,event_type,event_label,created_at)
 select 'channel_visit',new.id,i.username,i.display_name,'channel_visit','Explored a CrowRules TV channel',new.visited_at
 from private.crtv_crowpass_member_index i join public.crtv_crowpass_public_leaderboard l on l.username=i.username
 where i.user_id=new.user_id on conflict(source_type,source_event_id) do nothing;
 select count(*)::integer into v_count from public.crtv_member_channel_visits where user_id=new.user_id;
 if v_count>=3 then
  select id into v_achievement from public.crtv_crowpass_achievements where code='channel-explorer' and is_active=true limit 1;
  if v_achievement is not null then
   insert into public.crtv_member_achievements(user_id,achievement_id,note)
   values(new.user_id,v_achievement,'Automatically awarded for exploring three different CrowRules TV channels.')
   on conflict(user_id,achievement_id) do nothing;
  end if;
 end if;return new;
end;$$;
revoke all on function private.crtv_log_channel_visit() from public,anon,authenticated;
drop trigger if exists crtv_channel_visit_activity_trigger on public.crtv_member_channel_visits;
create trigger crtv_channel_visit_activity_trigger after insert on public.crtv_member_channel_visits
for each row execute function private.crtv_log_channel_visit();

do $$
declare r record;
begin
 for r in select p.id from public.membership_profiles p where p.is_public=true and exists(
  select 1 from public.membership_subscriptions s where s.user_id=p.id and s.site_key='tv' and s.status in ('active','trialing'))
 loop perform private.crtv_sync_crowpass_member(r.id);end loop;
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='crtv_crowpass_public_leaderboard') then
  alter publication supabase_realtime add table public.crtv_crowpass_public_leaderboard;end if;
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='crtv_member_activity') then
  alter publication supabase_realtime add table public.crtv_member_activity;end if;
end$$;

insert into public.crtv_member_activity(source_type,source_event_id,member_username,display_name,event_type,event_label,created_at)
select 'achievement',ma.id,i.username,i.display_name,'achievement','Earned '||a.name,ma.awarded_at
from public.crtv_member_achievements ma join private.crtv_crowpass_member_index i on i.user_id=ma.user_id
join public.crtv_crowpass_achievements a on a.id=ma.achievement_id
join public.crtv_crowpass_public_leaderboard l on l.username=i.username
on conflict(source_type,source_event_id) do nothing;
insert into public.crtv_member_activity(source_type,source_event_id,member_username,display_name,event_type,event_label,created_at)
select 'poll_vote',v.id,i.username,i.display_name,'community_vote','Voted in a CrowRules TV community poll',v.created_at
from public.crtv_community_poll_votes v join private.crtv_crowpass_member_index i on i.user_id=v.user_id
join public.crtv_crowpass_public_leaderboard l on l.username=i.username
on conflict(source_type,source_event_id) do nothing;
commit;
-- Keep public badge summaries on the deliberately limited opt-in leaderboard table.
alter table public.crtv_crowpass_public_leaderboard add column if not exists badges jsonb not null default '[]'::jsonb;
create or replace function private.crtv_sync_crowpass_member(p_user_id uuid)
returns void language plpgsql security definer set search_path=''
as $$
declare v_username text;v_display text;v_public boolean:=false;v_points integer:=0;v_badges jsonb:='[]'::jsonb;
 v_level text:='Hatchling';v_order integer:=1;v_next integer:=100;v_progress integer:=0;v_old_username text;
begin
 if p_user_id is null then return; end if;
 select username into v_old_username from private.crtv_crowpass_member_index where user_id=p_user_id;
 select coalesce(nullif(trim(p.display_name),''),nullif(trim(p.username),''),'CROW Member'),
 nullif(trim(p.username),''),p.is_public into v_display,v_username,v_public
 from public.membership_profiles p where p.id=p_user_id;
 if v_username is null then
  delete from public.crtv_crowpass_public_leaderboard where username=v_old_username;
  delete from public.crtv_member_activity where member_username=v_old_username;
  delete from private.crtv_crowpass_member_index where user_id=p_user_id;return;
 end if;
 v_public:=coalesce(v_public,false) and exists(select 1 from public.membership_subscriptions s
 where s.user_id=p_user_id and s.site_key='tv' and s.status in ('active','trialing'));
 select coalesce(sum(a.points),0)::integer,
  coalesce(jsonb_agg(jsonb_build_object('code',a.code,'name',a.name,'description',a.description,'icon',a.icon,'points',a.points,'awarded_at',ma.awarded_at) order by ma.awarded_at desc),'[]'::jsonb)
 into v_points,v_badges from public.crtv_member_achievements ma
 join public.crtv_crowpass_achievements a on a.id=ma.achievement_id and a.is_active=true where ma.user_id=p_user_id;
 if v_points>=1000 then v_level:='Legend';v_order:=5;v_next:=1000;v_progress:=100;
 elsif v_points>=500 then v_level:='Sentinel';v_order:=4;v_next:=1000;v_progress:=least(100,((v_points-500)*100/500));
 elsif v_points>=250 then v_level:='Pathfinder';v_order:=3;v_next:=500;v_progress:=least(100,((v_points-250)*100/250));
 elsif v_points>=100 then v_level:='Scout';v_order:=2;v_next:=250;v_progress:=least(100,((v_points-100)*100/150));
 else v_progress:=least(100,(v_points*100/100));end if;
 if v_old_username is not null and v_old_username<>v_username then
  delete from public.crtv_crowpass_public_leaderboard where username=v_old_username;
  update public.crtv_member_activity set member_username=v_username,display_name=v_display where member_username=v_old_username;
 end if;
 insert into private.crtv_crowpass_member_index(user_id,username,display_name,points,level_name,level_order,next_level_points,level_progress)
 values(p_user_id,v_username,v_display,v_points,v_level,v_order,v_next,v_progress)
 on conflict(user_id) do update set username=excluded.username,display_name=excluded.display_name,points=excluded.points,
 level_name=excluded.level_name,level_order=excluded.level_order,next_level_points=excluded.next_level_points,level_progress=excluded.level_progress;
 if v_public then
  insert into public.crtv_crowpass_public_leaderboard(username,display_name,points,level_name,level_order,next_level_points,level_progress,badges,updated_at)
  values(v_username,v_display,v_points,v_level,v_order,v_next,v_progress,v_badges,now())
  on conflict(username) do update set display_name=excluded.display_name,points=excluded.points,level_name=excluded.level_name,
  level_order=excluded.level_order,next_level_points=excluded.next_level_points,level_progress=excluded.level_progress,badges=excluded.badges,updated_at=now();
 else
  delete from public.crtv_crowpass_public_leaderboard where username=v_username;
  delete from public.crtv_member_activity where member_username=v_username;
 end if;
end;$$;
revoke all on function private.crtv_sync_crowpass_member(uuid) from public,anon,authenticated;
revoke all on public.tv_public_member_crowpass from public,anon,authenticated;

-- Require an active CrowRules TV membership and an active channel for exploration tracking.
drop policy if exists "Members record own channel exploration" on public.crtv_member_channel_visits;
create policy "Members record own channel exploration"
on public.crtv_member_channel_visits for insert to authenticated
with check (
 user_id=(select auth.uid())
 and exists(select 1 from public.membership_subscriptions s
  where s.user_id=(select auth.uid()) and s.site_key='tv' and s.status in ('active','trialing'))
 and exists(select 1 from public.crtv_channels c
  where c.id=crtv_member_channel_visits.channel_id and c.is_active=true)
);

-- Existing active TV members receive the same First Look milestone as new signups.
insert into public.crtv_member_achievements(user_id,achievement_id,note)
select p.id,a.id,'Community Experience 2.1 backfill: recognized an existing free CrowRules TV member.'
from public.membership_profiles p
join public.membership_subscriptions s on s.user_id=p.id and s.site_key='tv' and s.status in ('active','trialing')
join public.crtv_crowpass_achievements a on a.code='first-look' and a.is_active=true
where not exists(select 1 from public.crtv_member_achievements ma where ma.user_id=p.id and ma.achievement_id=a.id)
on conflict(user_id,achievement_id) do nothing;

-- Retire the earlier public badge view; the limited leaderboard is the only public badge source.
alter view public.tv_public_member_crowpass set (security_invoker=true);
revoke all on public.tv_public_member_crowpass from public,anon,authenticated;
