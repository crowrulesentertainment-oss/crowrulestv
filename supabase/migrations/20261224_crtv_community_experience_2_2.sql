-- CrowRules TV Community Experience 2.2
-- CrowPass challenges, weekly participation goals, seasonal badges, and community awards.
begin;
alter table public.crtv_crowpass_achievements add column if not exists season_key text,add column if not exists available_from timestamptz,add column if not exists available_until timestamptz;

create table if not exists public.crtv_crowpass_challenges(
 id uuid primary key default gen_random_uuid(),slug text not null unique,title text not null,description text,
 event_type text not null check(event_type in('channel_visit','community_vote','any_activity')),
 target_count integer not null default 1 check(target_count between 1 and 10000),
 starts_at timestamptz not null,ends_at timestamptz not null,
 cadence text not null default 'one_time' check(cadence in('one_time','weekly','seasonal')),season_key text,
 reward_achievement_id uuid references public.crtv_crowpass_achievements(id) on delete set null,
 is_published boolean not null default false,created_at timestamptz not null default now(),created_by uuid,
 check(ends_at>starts_at)
);
create index if not exists crtv_challenges_window_idx on public.crtv_crowpass_challenges(is_published,starts_at,ends_at);
create table if not exists public.crtv_member_challenge_progress(
 id uuid primary key default gen_random_uuid(),user_id uuid not null references auth.users(id) on delete cascade,
 challenge_id uuid not null references public.crtv_crowpass_challenges(id) on delete cascade,
 progress_count integer not null default 0 check(progress_count>=0),completed_at timestamptz,
 updated_at timestamptz not null default now(),unique(user_id,challenge_id)
);
alter table public.crtv_member_challenge_progress enable row level security;
revoke all on public.crtv_member_challenge_progress from public,anon,authenticated;
grant select on public.crtv_member_challenge_progress to authenticated;
drop policy if exists "Members read own challenge progress" on public.crtv_member_challenge_progress;
create policy "Members read own challenge progress" on public.crtv_member_challenge_progress for select to authenticated using(user_id=(select auth.uid()));
alter table public.crtv_crowpass_challenges enable row level security;
revoke all on public.crtv_crowpass_challenges from public,anon,authenticated;
grant select,insert,update,delete on public.crtv_crowpass_challenges to authenticated;
grant select on public.crtv_crowpass_challenges to anon;
drop policy if exists "Public reads published active challenges" on public.crtv_crowpass_challenges;
create policy "Public reads published active challenges" on public.crtv_crowpass_challenges for select to anon,authenticated using(is_published=true);
drop policy if exists "Network admins manage CrowPass challenges" on public.crtv_crowpass_challenges;
create policy "Network admins manage CrowPass challenges" on public.crtv_crowpass_challenges for all to authenticated using((select auth.jwt()->'app_metadata'->>'role') in('network_admin','network_owner')) with check((select auth.jwt()->'app_metadata'->>'role') in('network_admin','network_owner'));

create or replace function private.crtv_apply_challenge_event(p_user_id uuid,p_event_type text,p_event_id uuid,p_event_at timestamptz)
returns void language plpgsql security definer set search_path=''
as $$
declare r record;v_progress integer;v_completed timestamptz;
begin
 if p_user_id is null or not exists(select 1 from public.membership_subscriptions s where s.user_id=p_user_id and s.site_key='tv' and s.status in('active','trialing')) then return;end if;
 for r in select c.id,c.target_count,c.reward_achievement_id from public.crtv_crowpass_challenges c
  where c.is_published=true and p_event_at>=c.starts_at and p_event_at<c.ends_at and(c.event_type=p_event_type or c.event_type='any_activity')
 loop
  insert into public.crtv_member_challenge_progress(user_id,challenge_id,progress_count,updated_at) values(p_user_id,r.id,1,p_event_at)
  on conflict(user_id,challenge_id) do update set progress_count=least(r.target_count,public.crtv_member_challenge_progress.progress_count+1),updated_at=excluded.updated_at
  returning progress_count,completed_at into v_progress,v_completed;
  if v_progress>=r.target_count and v_completed is null then
   update public.crtv_member_challenge_progress set completed_at=p_event_at where user_id=p_user_id and challenge_id=r.id and completed_at is null;
   if r.reward_achievement_id is not null then insert into public.crtv_member_achievements(user_id,achievement_id,note) values(p_user_id,r.reward_achievement_id,'CrowPass challenge completed.') on conflict(user_id,achievement_id) do nothing;end if;
  end if;
 end loop;
end;$$;
revoke all on function private.crtv_apply_challenge_event(uuid,text,uuid,timestamptz) from public,anon,authenticated;
create or replace function private.crtv_challenge_from_channel_visit() returns trigger language plpgsql security definer set search_path='' as $$begin perform private.crtv_apply_challenge_event(new.user_id,'channel_visit',new.id,new.visited_at);return new;end;$$;
revoke all on function private.crtv_challenge_from_channel_visit() from public,anon,authenticated;
drop trigger if exists crtv_challenge_channel_visit_trigger on public.crtv_member_channel_visits;
create trigger crtv_challenge_channel_visit_trigger after insert on public.crtv_member_channel_visits for each row execute function private.crtv_challenge_from_channel_visit();
create or replace function private.crtv_challenge_from_poll_vote() returns trigger language plpgsql security definer set search_path='' as $$begin perform private.crtv_apply_challenge_event(new.user_id,'community_vote',new.id,new.created_at);return new;end;$$;
revoke all on function private.crtv_challenge_from_poll_vote() from public,anon,authenticated;
drop trigger if exists crtv_challenge_poll_vote_trigger on public.crtv_community_poll_votes;
create trigger crtv_challenge_poll_vote_trigger after insert on public.crtv_community_poll_votes for each row execute function private.crtv_challenge_from_poll_vote();

create table if not exists public.crtv_award_seasons(
 id uuid primary key default gen_random_uuid(),season_key text not null unique,title text not null,description text,
 starts_at timestamptz not null,ends_at timestamptz not null,voting_opens_at timestamptz not null,voting_closes_at timestamptz not null,
 status text not null default 'draft' check(status in('draft','published','voting_open','voting_closed','archived')),
 created_at timestamptz not null default now(),created_by uuid,check(ends_at>starts_at),check(voting_closes_at>voting_opens_at)
);
create table if not exists public.crtv_award_categories(
 id uuid primary key default gen_random_uuid(),season_id uuid not null references public.crtv_award_seasons(id) on delete cascade,
 name text not null,description text,display_order integer not null default 0,unique(season_id,name),unique(id,season_id)
);
create table if not exists public.crtv_award_nominees(
 id uuid primary key default gen_random_uuid(),season_id uuid not null,category_id uuid not null,nominee_name text not null,
 nominee_description text,nominee_url text,image_url text,display_order integer not null default 0,is_published boolean not null default true,
 foreign key(category_id,season_id) references public.crtv_award_categories(id,season_id) on delete cascade
);
create table if not exists public.crtv_award_votes(
 id uuid primary key default gen_random_uuid(),season_id uuid not null references public.crtv_award_seasons(id) on delete cascade,
 category_id uuid not null,nominee_id uuid not null,user_id uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default now(),
 foreign key(category_id,season_id) references public.crtv_award_categories(id,season_id) on delete cascade,
 foreign key(nominee_id) references public.crtv_award_nominees(id) on delete cascade,unique(user_id,category_id)
);
create index if not exists crtv_award_nominees_category_idx on public.crtv_award_nominees(category_id,display_order);
create index if not exists crtv_award_votes_category_idx on public.crtv_award_votes(category_id,nominee_id);
alter table public.crtv_award_seasons enable row level security;alter table public.crtv_award_categories enable row level security;alter table public.crtv_award_nominees enable row level security;alter table public.crtv_award_votes enable row level security;
revoke all on public.crtv_award_seasons,public.crtv_award_categories,public.crtv_award_nominees,public.crtv_award_votes from public,anon,authenticated;
grant select,insert,update,delete on public.crtv_award_seasons,public.crtv_award_categories,public.crtv_award_nominees to authenticated;
grant select on public.crtv_award_seasons,public.crtv_award_categories,public.crtv_award_nominees to anon;
grant select,insert on public.crtv_award_votes to authenticated;
drop policy if exists "Public reads published award seasons" on public.crtv_award_seasons;
create policy "Public reads published award seasons" on public.crtv_award_seasons for select to anon,authenticated using(status in('published','voting_open','voting_closed'));
drop policy if exists "Public reads award categories" on public.crtv_award_categories;
create policy "Public reads award categories" on public.crtv_award_categories for select to anon,authenticated using(exists(select 1 from public.crtv_award_seasons s where s.id=season_id and s.status in('published','voting_open','voting_closed')));
drop policy if exists "Public reads published nominees" on public.crtv_award_nominees;
create policy "Public reads published nominees" on public.crtv_award_nominees for select to anon,authenticated using(is_published and exists(select 1 from public.crtv_award_seasons s where s.id=season_id and s.status in('published','voting_open','voting_closed')));
drop policy if exists "Members read own award votes" on public.crtv_award_votes;
create policy "Members read own award votes" on public.crtv_award_votes for select to authenticated using(user_id=(select auth.uid()));
drop policy if exists "Eligible members cast one award vote per category" on public.crtv_award_votes;
create policy "Eligible members cast one award vote per category" on public.crtv_award_votes for insert to authenticated with check(user_id=(select auth.uid()) and exists(select 1 from public.membership_subscriptions s where s.user_id=(select auth.uid()) and s.site_key='tv' and s.status in('active','trialing')) and exists(select 1 from public.crtv_award_seasons s where s.id=season_id and s.status='voting_open' and now()>=s.voting_opens_at and now()<s.voting_closes_at) and exists(select 1 from public.crtv_award_nominees n where n.id=nominee_id and n.category_id=crtv_award_votes.category_id and n.season_id=crtv_award_votes.season_id and n.is_published=true));
drop policy if exists "Network admins manage award seasons" on public.crtv_award_seasons;
create policy "Network admins manage award seasons" on public.crtv_award_seasons for all to authenticated using((select auth.jwt()->'app_metadata'->>'role') in('network_admin','network_owner')) with check((select auth.jwt()->'app_metadata'->>'role') in('network_admin','network_owner'));
drop policy if exists "Network admins manage award categories" on public.crtv_award_categories;
create policy "Network admins manage award categories" on public.crtv_award_categories for all to authenticated using((select auth.jwt()->'app_metadata'->>'role') in('network_admin','network_owner')) with check((select auth.jwt()->'app_metadata'->>'role') in('network_admin','network_owner'));
drop policy if exists "Network admins manage award nominees" on public.crtv_award_nominees;
create policy "Network admins manage award nominees" on public.crtv_award_nominees for all to authenticated using((select auth.jwt()->'app_metadata'->>'role') in('network_admin','network_owner')) with check((select auth.jwt()->'app_metadata'->>'role') in('network_admin','network_owner'));
drop policy if exists "Public reads active CrowPass achievements" on public.crtv_crowpass_achievements;
create policy "Public reads active CrowPass achievements" on public.crtv_crowpass_achievements for select to anon,authenticated using(is_active=true and(available_from is null or available_from<=now())and(available_until is null or available_until>now()));

drop view if exists public.crtv_public_award_results;
create view public.crtv_public_award_results as select v.season_id,v.category_id,v.nominee_id,count(*)::bigint as vote_count from public.crtv_award_votes v join public.crtv_award_seasons s on s.id=v.season_id and s.status in('voting_closed','archived') group by v.season_id,v.category_id,v.nominee_id;
revoke all on public.crtv_public_award_results from public,anon,authenticated;
grant select on public.crtv_public_award_results to anon,authenticated;

do $$begin
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='crtv_crowpass_challenges') then alter publication supabase_realtime add table public.crtv_crowpass_challenges;end if;
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='crtv_award_seasons') then alter publication supabase_realtime add table public.crtv_award_seasons;end if;
end$$;
commit;

-- Initial launch challenges and a seasonal reward badge.
insert into public.crtv_crowpass_achievements(code,name,description,icon,points,is_active,season_key,available_from,available_until)
values('winter-2027-explorer','Winter Network Explorer','Explore five different CrowRules TV channels during the Winter 2027 season.','❄️',75,true,'winter-2027',now(),timestamptz '2027-02-01 00:00:00-08')
on conflict(code) do update set name=excluded.name,description=excluded.description,season_key=excluded.season_key,available_from=excluded.available_from,available_until=excluded.available_until;
insert into public.crtv_crowpass_challenges(slug,title,description,event_type,target_count,starts_at,ends_at,cadence,season_key,reward_achievement_id,is_published)
values
('weekly-channel-explorer-2026-12-24','Weekly Channel Explorer','Visit three different active CrowRules TV channels this week.','channel_visit',3,now(),timestamptz '2026-12-31 23:59:59-08','weekly','week-2026-12-24',null,true),
('weekly-community-voice-2026-12-24','Weekly Community Voice','Cast one vote in a CrowRules TV community poll this week.','community_vote',1,now(),timestamptz '2026-12-31 23:59:59-08','weekly','week-2026-12-24',null,true),
('winter-2027-explorer','Winter Network Explorer','Explore five different CrowRules TV channels during the Winter 2027 season and earn the limited Winter Explorer CrowPass badge.','channel_visit',5,now(),timestamptz '2027-02-01 00:00:00-08','seasonal','winter-2027',(select id from public.crtv_crowpass_achievements where code='winter-2027-explorer'),true)
on conflict(slug) do nothing;
