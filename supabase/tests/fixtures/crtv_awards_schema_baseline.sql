-- TEST FIXTURE ONLY: schema-only baseline for the legacy CrowRules TV awards.
-- Run against a disposable local/test Supabase database BEFORE applying
-- 20261226230000_crtv_public_award_results_aggregate.sql.
-- This file creates no production objects and inserts no production data.
-- Supabase local Auth must already provide auth.users and auth.uid().
-- The membership_subscriptions stub exists only to compile the original vote
-- eligibility policy; tests insert as the database owner and do not use it.

create schema if not exists private;

create table public.crtv_award_seasons (
  id uuid primary key default gen_random_uuid(),
  season_key text not null unique,
  title text not null,
  description text,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  voting_opens_at timestamptz not null,
  voting_closes_at timestamptz not null,
  status text not null default 'draft',
  created_at timestamptz not null default now(),
  created_by uuid,
  ceremony_at timestamptz,
  ceremony_timezone text not null default 'America/Los_Angeles',
  ceremony_location text,
  ceremony_stream_url text,
  ceremony_notes text,
  ceremony_is_published boolean not null default false,
  constraint crtv_award_seasons_check check (ends_at > starts_at),
  constraint crtv_award_seasons_check1 check (voting_closes_at > voting_opens_at),
  constraint crtv_award_seasons_status_check
    check (status in ('draft','published','voting_open','voting_closed','archived'))
);

create table public.crtv_award_categories (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.crtv_award_seasons(id) on delete cascade,
  name text not null,
  description text,
  display_order integer not null default 0,
  constraint crtv_award_categories_id_season_id_key unique (id, season_id),
  constraint crtv_award_categories_season_id_name_key unique (season_id, name)
);

create table public.crtv_award_nominees (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null,
  category_id uuid not null,
  nominee_name text not null,
  nominee_description text,
  nominee_url text,
  image_url text,
  display_order integer not null default 0,
  is_published boolean not null default true,
  constraint crtv_award_nominees_category_id_season_id_fkey
    foreign key (category_id, season_id)
    references public.crtv_award_categories(id, season_id) on delete cascade
);

-- Minimal test-only dependency used by the existing eligibility policy.
create table public.membership_subscriptions (
  user_id uuid not null,
  site_key text not null,
  status text not null
);

create table public.crtv_award_votes (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.crtv_award_seasons(id) on delete cascade,
  category_id uuid not null,
  nominee_id uuid not null references public.crtv_award_nominees(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint crtv_award_votes_category_id_season_id_fkey
    foreign key (category_id, season_id)
    references public.crtv_award_categories(id, season_id) on delete cascade,
  constraint crtv_award_votes_user_id_category_id_key unique (user_id, category_id)
);

alter table public.crtv_award_seasons enable row level security;
alter table public.crtv_award_categories enable row level security;
alter table public.crtv_award_nominees enable row level security;
alter table public.crtv_award_votes enable row level security;

grant select on public.crtv_award_seasons,
                public.crtv_award_categories,
                public.crtv_award_nominees to anon, authenticated;
grant select, insert on public.crtv_award_votes to authenticated;

create policy "Public reads published award seasons"
  on public.crtv_award_seasons for select to anon, authenticated
  using (status in ('published','voting_open','voting_closed'));

create policy "Network admins manage award seasons"
  on public.crtv_award_seasons for all to authenticated
  using ((select auth.jwt()->'app_metadata'->>'role') in ('network_admin','network_owner'))
  with check ((select auth.jwt()->'app_metadata'->>'role') in ('network_admin','network_owner'));

create policy "Public reads award categories"
  on public.crtv_award_categories for select to anon, authenticated
  using (exists (
    select 1 from public.crtv_award_seasons s
    where s.id=crtv_award_categories.season_id
      and s.status in ('published','voting_open','voting_closed')
  ));

create policy "Network admins manage award categories"
  on public.crtv_award_categories for all to authenticated
  using ((select auth.jwt()->'app_metadata'->>'role') in ('network_admin','network_owner'))
  with check ((select auth.jwt()->'app_metadata'->>'role') in ('network_admin','network_owner'));

create policy "Public reads published nominees"
  on public.crtv_award_nominees for select to anon, authenticated
  using (is_published and exists (
    select 1 from public.crtv_award_seasons s
    where s.id=crtv_award_nominees.season_id
      and s.status in ('published','voting_open','voting_closed')
  ));

create policy "Network admins manage award nominees"
  on public.crtv_award_nominees for all to authenticated
  using ((select auth.jwt()->'app_metadata'->>'role') in ('network_admin','network_owner'))
  with check ((select auth.jwt()->'app_metadata'->>'role') in ('network_admin','network_owner'));

create policy "Members read own award votes"
  on public.crtv_award_votes for select to authenticated
  using (user_id=(select auth.uid()));

create policy "Eligible members cast one award vote per category"
  on public.crtv_award_votes for insert to authenticated
  with check (
    user_id=(select auth.uid())
    and exists (
      select 1 from public.membership_subscriptions s
      where s.user_id=(select auth.uid())
        and s.site_key='tv'
        and s.status in ('active','trialing')
    )
    and exists (
      select 1 from public.crtv_award_seasons s
      where s.id=crtv_award_votes.season_id
        and s.status='voting_open'
        and now() >= s.voting_opens_at
        and now() < s.voting_closes_at
    )
    and exists (
      select 1 from public.crtv_award_nominees n
      where n.id=crtv_award_votes.nominee_id
        and n.category_id=crtv_award_votes.category_id
        and n.season_id=crtv_award_votes.season_id
        and n.is_published
    )
  );

-- Recreate the existing SECURITY DEFINER view shape so the migration can
-- replace it and the test can verify the SECURITY INVOKER version afterwards.
create view public.crtv_public_award_results as
select v.season_id, v.category_id, v.nominee_id, count(*) as vote_count
from public.crtv_award_votes v
join public.crtv_award_seasons s
  on s.id=v.season_id and s.status in ('voting_closed','archived')
group by v.season_id, v.category_id, v.nominee_id;

grant select on public.crtv_public_award_results to anon, authenticated;
