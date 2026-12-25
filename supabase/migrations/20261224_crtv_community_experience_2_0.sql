-- CrowRules TV Community Experience 2.0
-- Public poll aggregates, single-choice voting, automatic first-vote CrowPass award.
begin;

create table if not exists public.crtv_community_poll_totals (
  poll_id uuid not null references public.crtv_community_polls(id) on delete cascade,
  option_id uuid not null,
  vote_count bigint not null default 0 check (vote_count >= 0),
  updated_at timestamptz not null default now(),
  primary key (poll_id, option_id),
  foreign key (poll_id, option_id) references public.crtv_community_poll_options(poll_id, id) on delete cascade
);
alter table public.crtv_community_poll_totals enable row level security;
revoke all on public.crtv_community_poll_totals from anon, authenticated;
grant select on public.crtv_community_poll_totals to anon, authenticated;
drop policy if exists "Public reads visible poll totals" on public.crtv_community_poll_totals;
create policy "Public reads visible poll totals" on public.crtv_community_poll_totals
for select to anon, authenticated using (exists (
 select 1 from public.crtv_community_polls p where p.id=crtv_community_poll_totals.poll_id
 and p.is_published=true and p.status in ('open','closed')
 and (p.status='closed' or p.show_results_before_close=true)
));

create unique index if not exists crtv_community_one_vote_per_member_idx
on public.crtv_community_poll_votes(poll_id,user_id);

create or replace function public.crtv_refresh_community_poll_totals()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
 if tg_op='INSERT' then
  insert into public.crtv_community_poll_totals(poll_id,option_id,vote_count,updated_at)
  values(new.poll_id,new.option_id,1,now())
  on conflict(poll_id,option_id) do update
  set vote_count=public.crtv_community_poll_totals.vote_count+1,updated_at=now();
  return new;
 elsif tg_op='DELETE' then
  update public.crtv_community_poll_totals set vote_count=greatest(0,vote_count-1),updated_at=now()
  where poll_id=old.poll_id and option_id=old.option_id;
  return old;
 end if;
 return null;
end; $$;
revoke all on function public.crtv_refresh_community_poll_totals() from public,anon,authenticated;
grant execute on function public.crtv_refresh_community_poll_totals() to service_role;
drop trigger if exists crtv_community_vote_totals_trigger on public.crtv_community_poll_votes;
create trigger crtv_community_vote_totals_trigger after insert or delete
on public.crtv_community_poll_votes for each row execute function public.crtv_refresh_community_poll_totals();

insert into public.crtv_community_poll_totals(poll_id,option_id,vote_count)
select poll_id,option_id,count(*)::bigint from public.crtv_community_poll_votes group by poll_id,option_id
on conflict(poll_id,option_id) do update set vote_count=excluded.vote_count,updated_at=now();

create or replace function public.crtv_award_community_voice()
returns trigger language plpgsql security definer set search_path=''
as $$
declare v_achievement_id uuid;
begin
 select id into v_achievement_id from public.crtv_crowpass_achievements
 where code='community-voice' and is_active=true limit 1;
 if v_achievement_id is not null then
  insert into public.crtv_member_achievements(user_id,achievement_id,note)
  values(new.user_id,v_achievement_id,'Automatically awarded for casting a first community poll vote.')
  on conflict(user_id,achievement_id) do nothing;
 end if;
 return new;
end; $$;
revoke all on function public.crtv_award_community_voice() from public,anon,authenticated;
grant execute on function public.crtv_award_community_voice() to service_role;
drop trigger if exists crtv_community_voice_award_trigger on public.crtv_community_poll_votes;
create trigger crtv_community_voice_award_trigger after insert
on public.crtv_community_poll_votes for each row execute function public.crtv_award_community_voice();

revoke insert,update,delete,truncate,references,trigger on public.crtv_community_polls from anon;
revoke insert,update,delete,truncate,references,trigger on public.crtv_community_poll_options from anon;
revoke insert,update,delete,truncate,references,trigger on public.crtv_crowpass_achievements from anon;
grant select on public.crtv_community_polls,public.crtv_community_poll_options,public.crtv_crowpass_achievements to anon,authenticated;
grant select,insert,update,delete on public.crtv_community_polls,public.crtv_community_poll_options,public.crtv_crowpass_achievements to authenticated;
grant select,insert,delete on public.crtv_community_poll_votes to authenticated;
revoke all on public.crtv_member_achievements from anon,authenticated;
grant select,insert,update,delete on public.crtv_member_achievements to authenticated;
revoke truncate,references,trigger on public.crtv_community_polls,public.crtv_community_poll_options,
public.crtv_community_poll_votes,public.crtv_crowpass_achievements,public.crtv_member_achievements from authenticated;

drop policy if exists "Public reads active CrowPass achievements" on public.crtv_crowpass_achievements;
create policy "Public reads active CrowPass achievements" on public.crtv_crowpass_achievements
for select to anon,authenticated using(is_active=true);

insert into public.crtv_crowpass_achievements(code,name,description,icon,points,criteria,is_active) values
('first-look','First Look','Your first visit to the CrowRules TV network.','🎬',10,'{"type":"welcome"}',true),
('channel-explorer','Channel Explorer','Recognizes members who explore the network lineup.','📺',25,'{"type":"exploration"}',true),
('community-voice','Community Voice','Cast your first vote in a CrowRules TV community poll.','🗳️',20,'{"type":"first_vote"}',true),
('founding-crow','Founding CROW','A founding member of the free CrowRules TV community.','🪶',100,'{"type":"manual"}',true),
('raven-regular','Raven Regular','A familiar face who keeps coming back to the network.','🐦‍⬛',50,'{"type":"manual"}',true),
('network-neighbor','Network Neighbor','Recognized for helping make the community welcoming.','🤝',40,'{"type":"manual"}',true)
on conflict(code) do update set name=excluded.name,description=excluded.description,icon=excluded.icon,
points=excluded.points,criteria=excluded.criteria,is_active=true;

do $$
begin
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='crtv_community_polls') then
  alter publication supabase_realtime add table public.crtv_community_polls;
 end if;
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='crtv_community_poll_totals') then
  alter publication supabase_realtime add table public.crtv_community_poll_totals;
 end if;
end $$;
commit;
-- Award First Look when a free membership profile is first created.
create or replace function public.crtv_award_first_look()
returns trigger language plpgsql security definer set search_path=''
as $$
declare v_achievement_id uuid;
begin
 select id into v_achievement_id from public.crtv_crowpass_achievements
 where code='first-look' and is_active=true limit 1;
 if v_achievement_id is not null then
  insert into public.crtv_member_achievements(user_id,achievement_id,note)
  values(new.id,v_achievement_id,'Automatically awarded when the free CROW membership profile was created.')
  on conflict(user_id,achievement_id) do nothing;
 end if;
 return new;
end; $$;
revoke all on function public.crtv_award_first_look() from public,anon,authenticated;
grant execute on function public.crtv_award_first_look() to service_role;
drop trigger if exists crtv_first_look_award_trigger on public.membership_profiles;
create trigger crtv_first_look_award_trigger after insert on public.membership_profiles
for each row execute function public.crtv_award_first_look();

-- Public badge summary only for members who explicitly publish their profile.
-- The view returns aggregate points and badge metadata, never vote rows or private profiles.
create or replace view public.tv_public_member_crowpass as
select p.id,p.username,p.display_name,
 coalesce(b.crowpass_points,0)::bigint as crowpass_points,
 coalesce(b.badges,'[]'::jsonb) as badges
from public.membership_profiles p
join public.membership_subscriptions s on s.user_id=p.id
 and s.site_key='tv' and s.status in ('active','trialing')
left join lateral (
 select sum(a.points)::bigint as crowpass_points,
  jsonb_agg(jsonb_build_object('code',a.code,'name',a.name,'description',a.description,'icon',a.icon,'points',a.points,'awarded_at',ma.awarded_at)
   order by ma.awarded_at desc) as badges
 from public.crtv_member_achievements ma
 join public.crtv_crowpass_achievements a on a.id=ma.achievement_id and a.is_active=true
 where ma.user_id=p.id
) b on true
where p.is_public=true and nullif(trim(p.username),'') is not null;
revoke all on public.tv_public_member_crowpass from public,anon,authenticated;
grant select on public.tv_public_member_crowpass to anon,authenticated;

-- Scheduled polls become visible and voteable automatically inside their date window.
drop policy if exists "Members submit own votes in open polls" on public.crtv_community_poll_votes;
drop policy if exists "Members submit own votes during active window" on public.crtv_community_poll_votes;
create policy "Members submit own votes during active window"
on public.crtv_community_poll_votes for insert to authenticated
with check (
 user_id=(select auth.uid()) and exists (
  select 1 from public.crtv_community_polls p
  where p.id=crtv_community_poll_votes.poll_id and p.is_published=true
   and p.status in ('scheduled','open') and p.starts_at<=now() and p.ends_at>now()
 )
);
drop policy if exists "Public reads visible poll totals" on public.crtv_community_poll_totals;
create policy "Public reads visible poll totals"
on public.crtv_community_poll_totals for select to anon,authenticated
using (exists (
 select 1 from public.crtv_community_polls p
 where p.id=crtv_community_poll_totals.poll_id and p.is_published=true
  and p.status in ('scheduled','open','closed')
  and (p.status='closed' or (p.show_results_before_close=true and p.starts_at<=now() and p.ends_at>now()))
));
