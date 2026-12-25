-- Community Experience 2.5 — CrowPass Social Identity
-- Additive migration. Run against the CrowRules TV Supabase project.
create table if not exists public.crtv_member_social_identity (
 user_id uuid primary key references auth.users(id) on delete cascade,
 headline text not null default '',
 theme_key text not null default 'raven',
 featured_achievement_id uuid references public.crtv_crowpass_achievements(id) on delete set null,
 featured_card_id uuid,
 showcase_opt_in boolean not null default true,
 updated_at timestamptz not null default now(),
 constraint crtv_member_social_identity_headline_len check(char_length(headline)<=120),
 constraint crtv_member_social_identity_theme check(theme_key in ('raven','crimson','gold','pnw'))
);
create table if not exists public.crtv_crowpass_card_catalog (
 id uuid primary key default gen_random_uuid(),card_code text not null unique,title text not null,
 description text not null default '',card_type text not null default 'community',artwork_url text,
 rarity text not null default 'common',is_published boolean not null default true,
 sort_order integer not null default 0,created_at timestamptz not null default now(),
 constraint crtv_crowpass_card_rarity check(rarity in ('common','uncommon','rare','legendary'))
);
create table if not exists public.crtv_member_collectible_cards (
 id uuid primary key default gen_random_uuid(),user_id uuid not null references auth.users(id) on delete cascade,
 card_id uuid not null references public.crtv_crowpass_card_catalog(id) on delete restrict,
 earned_reason text not null default 'community',earned_at timestamptz not null default now(),unique(user_id,card_id)
);
create table if not exists public.crtv_creator_supporter_clubs (
 id uuid primary key default gen_random_uuid(),creator_profile_id uuid not null unique references public.crtv_creator_profiles(id) on delete cascade,
 club_name text not null,club_slug text not null unique,description text not null default '',banner_url text,
 is_published boolean not null default true,created_at timestamptz not null default now(),updated_at timestamptz not null default now()
);
create table if not exists public.crtv_creator_club_members (
 id uuid primary key default gen_random_uuid(),club_id uuid not null references public.crtv_creator_supporter_clubs(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,joined_at timestamptz not null default now(),unique(club_id,user_id)
);
insert into public.crtv_crowpass_card_catalog(card_code,title,description,card_type,rarity,sort_order) values
('first-look','First Look','A welcome collectible for joining the CrowRules TV community.','milestone','common',10),
('channel-explorer','Channel Explorer','For discovering the many channels across the network.','discovery','uncommon',20),
('community-voice','Community Voice','For taking part in community polls and decisions.','community','uncommon',30),
('founding-crow','Founding Crow','A founding-era CrowRules TV community collectible.','legacy','legendary',40),
('raven-regular','Raven Regular','For showing up and being part of the flock.','streak','rare',50),
('network-neighbor','Network Neighbor','For helping the community grow.','community','rare',60)
on conflict(card_code) do nothing;
insert into public.crtv_member_collectible_cards(user_id,card_id,earned_reason)
select ma.user_id,cc.id,'achievement:'||ca.code from public.crtv_member_achievements ma
join public.crtv_crowpass_achievements ca on ca.id=ma.achievement_id
join public.crtv_crowpass_card_catalog cc on cc.card_code=ca.code
on conflict(user_id,card_id) do nothing;
insert into public.crtv_creator_supporter_clubs(creator_profile_id,club_name,club_slug,description)
select cp.id,cp.display_name||' Supporter Club',cp.slug||'-supporters','A free community club for viewers who enjoy '||cp.display_name||' on CrowRules TV.'
from public.crtv_creator_profiles cp where cp.approval_status='approved' and cp.is_published=true
on conflict(creator_profile_id) do nothing;
alter table public.crtv_member_social_identity enable row level security;
alter table public.crtv_crowpass_card_catalog enable row level security;
alter table public.crtv_member_collectible_cards enable row level security;
alter table public.crtv_creator_supporter_clubs enable row level security;
alter table public.crtv_creator_club_members enable row level security;
revoke all on public.crtv_member_social_identity,public.crtv_crowpass_card_catalog,public.crtv_member_collectible_cards,public.crtv_creator_supporter_clubs,public.crtv_creator_club_members from anon,authenticated;
grant select on public.crtv_member_social_identity,public.crtv_crowpass_card_catalog,public.crtv_member_collectible_cards,public.crtv_creator_supporter_clubs,public.crtv_creator_club_members to anon,authenticated;
grant insert,update on public.crtv_member_social_identity to authenticated;
grant insert,delete on public.crtv_member_collectible_cards to authenticated;
grant insert,delete on public.crtv_creator_club_members to authenticated;
grant insert,update,delete on public.crtv_creator_supporter_clubs to authenticated;
create policy "Members read own or opted-in active social identities" on public.crtv_member_social_identity for select to anon,authenticated using(user_id=(select auth.uid()) or (showcase_opt_in and exists(select 1 from public.membership_profiles mp where mp.id=user_id and mp.is_public) and exists(select 1 from public.membership_subscriptions ms where ms.user_id=user_id and ms.site_key='tv' and ms.status in ('active','trialing'))));
create policy "Members create own social identity" on public.crtv_member_social_identity for insert to authenticated with check(user_id=(select auth.uid()) and exists(select 1 from public.membership_subscriptions ms where ms.user_id=(select auth.uid()) and ms.site_key='tv' and ms.status in ('active','trialing')));
create policy "Members update own social identity" on public.crtv_member_social_identity for update to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()) and exists(select 1 from public.membership_subscriptions ms where ms.user_id=(select auth.uid()) and ms.site_key='tv' and ms.status in ('active','trialing')));
create policy "Published CrowPass cards are public" on public.crtv_crowpass_card_catalog for select to anon,authenticated using(is_published);
create policy "Members read own or active public showcase cards" on public.crtv_member_collectible_cards for select to anon,authenticated using(user_id=(select auth.uid()) or (exists(select 1 from public.membership_profiles mp where mp.id=user_id and mp.is_public) and exists(select 1 from public.membership_subscriptions ms where ms.user_id=user_id and ms.site_key='tv' and ms.status in ('active','trialing'))));
create policy "Active members collect published cards" on public.crtv_member_collectible_cards for insert to authenticated with check(user_id=(select auth.uid()) and exists(select 1 from public.membership_subscriptions ms where ms.user_id=(select auth.uid()) and ms.site_key='tv' and ms.status in ('active','trialing')) and exists(select 1 from public.crtv_crowpass_card_catalog cc where cc.id=card_id and cc.is_published));
create policy "Members remove own collectible cards" on public.crtv_member_collectible_cards for delete to authenticated using(user_id=(select auth.uid()));
create policy "Published creator clubs are public" on public.crtv_creator_supporter_clubs for select to anon,authenticated using(is_published);
create policy "Network admins manage creator clubs" on public.crtv_creator_supporter_clubs for all to authenticated using(coalesce(auth.jwt()->'app_metadata'->>'role','') in ('network_admin','network_owner')) with check(coalesce(auth.jwt()->'app_metadata'->>'role','') in ('network_admin','network_owner'));
create policy "Members read own or active public club memberships" on public.crtv_creator_club_members for select to anon,authenticated using(user_id=(select auth.uid()) or (exists(select 1 from public.membership_profiles mp where mp.id=user_id and mp.is_public) and exists(select 1 from public.membership_subscriptions ms where ms.user_id=user_id and ms.site_key='tv' and ms.status in ('active','trialing'))));
create policy "Active members join published clubs" on public.crtv_creator_club_members for insert to authenticated with check(user_id=(select auth.uid()) and exists(select 1 from public.membership_subscriptions ms where ms.user_id=(select auth.uid()) and ms.site_key='tv' and ms.status in ('active','trialing')) and exists(select 1 from public.crtv_creator_supporter_clubs c where c.id=club_id and c.is_published));
create policy "Members leave own clubs" on public.crtv_creator_club_members for delete to authenticated using(user_id=(select auth.uid()));
create index if not exists crtv_member_cards_user_idx on public.crtv_member_collectible_cards(user_id,earned_at desc);
create index if not exists crtv_club_members_club_idx on public.crtv_creator_club_members(club_id,joined_at desc);
create index if not exists crtv_social_identity_showcase_idx on public.crtv_member_social_identity(showcase_opt_in,updated_at desc);
alter table public.crtv_member_social_identity replica identity full;
alter table public.crtv_member_collectible_cards replica identity full;
alter table public.crtv_creator_supporter_clubs replica identity full;
alter table public.crtv_creator_club_members replica identity full;
do $$ begin
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='crtv_member_social_identity') then alter publication supabase_realtime add table public.crtv_member_social_identity; end if;
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='crtv_member_collectible_cards') then alter publication supabase_realtime add table public.crtv_member_collectible_cards; end if;
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='crtv_creator_supporter_clubs') then alter publication supabase_realtime add table public.crtv_creator_supporter_clubs; end if;
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='crtv_creator_club_members') then alter publication supabase_realtime add table public.crtv_creator_club_members; end if;
end $$;
create or replace function public.crtv_award_collectible_for_achievement() returns trigger language plpgsql security definer set search_path='' as $$
declare v_code text; begin
 select ca.code into v_code from public.crtv_crowpass_achievements ca where ca.id=new.achievement_id;
 insert into public.crtv_member_collectible_cards(user_id,card_id,earned_reason)
 select new.user_id,cc.id,'achievement:'||v_code from public.crtv_crowpass_card_catalog cc where cc.card_code=v_code and cc.is_published
 on conflict(user_id,card_id) do nothing; return new; end $$;
revoke all on function public.crtv_award_collectible_for_achievement() from public,anon,authenticated;
drop trigger if exists crtv_achievement_collectible_trigger on public.crtv_member_achievements;
create trigger crtv_achievement_collectible_trigger after insert on public.crtv_member_achievements for each row execute function public.crtv_award_collectible_for_achievement();
create or replace function public.crtv_set_featured_social_badge(p_achievement_id uuid) returns jsonb language plpgsql security invoker set search_path='' as $$
begin
 if not exists(select 1 from public.crtv_member_achievements where user_id=(select auth.uid()) and achievement_id=p_achievement_id) then raise exception 'You can feature only a CrowPass badge you have earned.'; end if;
 insert into public.crtv_member_social_identity(user_id,featured_achievement_id) values((select auth.uid()),p_achievement_id)
 on conflict(user_id) do update set featured_achievement_id=excluded.featured_achievement_id,updated_at=now();
 return jsonb_build_object('success',true); end $$;
revoke all on function public.crtv_set_featured_social_badge(uuid) from public,anon;
grant execute on function public.crtv_set_featured_social_badge(uuid) to authenticated;
create or replace function public.crtv_join_creator_supporter_club(p_club_id uuid) returns jsonb language plpgsql security invoker set search_path='' as $$
begin
 if not exists(select 1 from public.crtv_creator_supporter_clubs where id=p_club_id and is_published) then raise exception 'This supporter club is not available.'; end if;
 insert into public.crtv_creator_club_members(club_id,user_id) values(p_club_id,(select auth.uid())) on conflict(club_id,user_id) do nothing;
 return jsonb_build_object('success',true,'message','You joined the creator supporter club.'); end $$;
revoke all on function public.crtv_join_creator_supporter_club(uuid) from public,anon;
grant execute on function public.crtv_join_creator_supporter_club(uuid) to authenticated;
create or replace function public.crtv_seed_creator_supporter_club() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.approval_status='approved' and new.is_published then
  insert into public.crtv_creator_supporter_clubs(creator_profile_id,club_name,club_slug,description,is_published)
  values(new.id,new.display_name||' Supporter Club',new.slug||'-supporters','A free community club for viewers who enjoy '||new.display_name||' on CrowRules TV.',true)
  on conflict(creator_profile_id) do update set club_name=excluded.club_name,club_slug=excluded.club_slug,description=excluded.description,is_published=true,updated_at=now();
 else
  update public.crtv_creator_supporter_clubs set is_published=false,updated_at=now() where creator_profile_id=new.id;
 end if; return new; end $$;
revoke all on function public.crtv_seed_creator_supporter_club() from public,anon,authenticated;
drop trigger if exists crtv_seed_creator_supporter_club_trigger on public.crtv_creator_profiles;
create trigger crtv_seed_creator_supporter_club_trigger after insert or update of approval_status,is_published,display_name,slug on public.crtv_creator_profiles for each row execute function public.crtv_seed_creator_supporter_club();
