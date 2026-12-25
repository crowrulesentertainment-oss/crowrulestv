-- CrowRules TV Network Foundation 2.0
-- Additive, re-runnable foundation for future editorial, creator, events,
-- community voting and CrowPass features. Existing broadcast/membership tables
-- remain in place and are not renamed or modified.
--
-- Apply to the CrowRules TV Supabase project (the project configured in
-- assets/js/supabase-config.js), using the Supabase SQL Editor.

begin;

-- One settings registry for network-wide configuration and feature flags.
create table if not exists public.crtv_network_settings (
  setting_key text primary key check (length(trim(setting_key)) between 1 and 100),
  setting_value jsonb not null default '{}'::jsonb,
  description text,
  is_public boolean not null default false,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Homepage shelves are editorial containers; items can point to channels,
-- programs, creators, events or future content types without tight coupling.
create table if not exists public.crtv_editorial_shelves (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9_-]{1,79}$'),
  title text not null check (length(trim(title)) between 1 and 120),
  subtitle text,
  shelf_type text not null default 'manual'
    check (shelf_type in ('manual','trending','popular','recent','spotlight','community_choice')),
  display_order integer not null default 100,
  is_published boolean not null default false,
  starts_at timestamptz,
  ends_at timestamptz,
  settings jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint crtv_editorial_shelf_window check (ends_at is null or starts_at is null or ends_at > starts_at)
);
create index if not exists crtv_editorial_shelves_public_order_idx
  on public.crtv_editorial_shelves(is_published, display_order);

create table if not exists public.crtv_editorial_shelf_items (
  id uuid primary key default gen_random_uuid(),
  shelf_id uuid not null references public.crtv_editorial_shelves(id) on delete cascade,
  item_type text not null check (item_type in ('channel','program','creator','event','external')),
  item_key text not null,
  title_override text,
  description_override text,
  image_url text,
  display_order integer not null default 100,
  is_visible boolean not null default true,
  starts_at timestamptz,
  ends_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint crtv_editorial_item_window check (ends_at is null or starts_at is null or ends_at > starts_at),
  unique(shelf_id, item_type, item_key)
);
create index if not exists crtv_editorial_items_shelf_order_idx
  on public.crtv_editorial_shelf_items(shelf_id, is_visible, display_order);

-- Curated creator network profiles are separate from member profiles:
-- a member profile is not automatically a creator listing or an endorsement.
create table if not exists public.crtv_creator_profiles (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid references auth.users(id) on delete set null,
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9_-]{1,79}$'),
  display_name text not null check (length(trim(display_name)) between 1 and 100),
  bio text,
  avatar_url text,
  cover_url text,
  website_url text,
  youtube_channel_url text,
  social_links jsonb not null default '{}'::jsonb,
  portfolio jsonb not null default '[]'::jsonb,
  approval_status text not null default 'pending'
    check (approval_status in ('pending','approved','declined','suspended')),
  is_featured boolean not null default false,
  is_published boolean not null default false,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists crtv_creator_profiles_public_idx
  on public.crtv_creator_profiles(is_published, is_featured, display_name);

-- Creator applications continue to enter through the existing
-- crtv_playlist_submissions workflow; this table is the approved public profile
-- registry, not a duplicate application inbox.

create table if not exists public.crtv_network_events (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9_-]{1,99}$'),
  title text not null check (length(trim(title)) between 1 and 160),
  description text,
  event_type text not null default 'premiere'
    check (event_type in ('premiere','live_broadcast','special','community','awards')),
  image_url text,
  destination_url text,
  starts_at timestamptz not null,
  ends_at timestamptz,
  timezone text not null default 'America/Los_Angeles',
  status text not null default 'draft'
    check (status in ('draft','scheduled','live','completed','cancelled')),
  is_published boolean not null default false,
  metadata jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint crtv_network_event_window check (ends_at is null or ends_at > starts_at)
);
create index if not exists crtv_network_events_public_start_idx
  on public.crtv_network_events(is_published, status, starts_at);

create table if not exists public.crtv_community_polls (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9_-]{1,99}$'),
  question text not null check (length(trim(question)) between 1 and 300),
  description text,
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null,
  status text not null default 'draft'
    check (status in ('draft','scheduled','open','closed','cancelled')),
  is_published boolean not null default false,
  allow_multiple boolean not null default false,
  show_results_before_close boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint crtv_community_poll_window check (ends_at > starts_at)
);
create index if not exists crtv_community_polls_public_idx
  on public.crtv_community_polls(is_published, status, starts_at, ends_at);

create table if not exists public.crtv_community_poll_options (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.crtv_community_polls(id) on delete cascade,
  label text not null check (length(trim(label)) between 1 and 180),
  display_order integer not null default 100,
  created_at timestamptz not null default now(),
  unique(poll_id, id)
);
create index if not exists crtv_community_poll_options_order_idx
  on public.crtv_community_poll_options(poll_id, display_order);

create table if not exists public.crtv_community_poll_votes (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.crtv_community_polls(id) on delete cascade,
  option_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint crtv_community_vote_option_fk
    foreign key (poll_id, option_id)
    references public.crtv_community_poll_options(poll_id, id) on delete cascade,
  unique(poll_id, user_id, option_id)
);
create index if not exists crtv_community_poll_votes_results_idx
  on public.crtv_community_poll_votes(poll_id, option_id);

-- CrowPass is a recognition ledger, not a payment or paid-tier system.
create table if not exists public.crtv_crowpass_achievements (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z0-9][a-z0-9_-]{1,79}$'),
  name text not null check (length(trim(name)) between 1 and 100),
  description text,
  icon text,
  points integer not null default 0 check (points >= 0),
  criteria jsonb not null default '{}'::jsonb,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.crtv_member_achievements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  achievement_id uuid not null references public.crtv_crowpass_achievements(id) on delete cascade,
  awarded_by uuid references auth.users(id) on delete set null,
  awarded_at timestamptz not null default now(),
  note text,
  unique(user_id, achievement_id)
);
create index if not exists crtv_member_achievements_user_idx
  on public.crtv_member_achievements(user_id, awarded_at desc);

-- RLS: public users may read only published network content. Only trusted
-- app_metadata roles can manage network configuration and editorial content.
do $$
declare
  t text;
begin
  foreach t in array array[
    'crtv_network_settings',
    'crtv_editorial_shelves',
    'crtv_editorial_shelf_items',
    'crtv_creator_profiles',
    'crtv_network_events',
    'crtv_community_polls',
    'crtv_community_poll_options',
    'crtv_community_poll_votes',
    'crtv_crowpass_achievements',
    'crtv_member_achievements'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('grant select on public.%I to anon, authenticated', t);
    execute format('grant insert, update, delete on public.%I to authenticated', t);
    execute format(
      'drop policy if exists "Network administrators manage %1$s" on public.%1$I',
      t
    );
    execute format(
      'create policy "Network administrators manage %1$s" on public.%1$I for all to authenticated using ((select auth.jwt() -> ''app_metadata'' ->> ''role'') in (''network_admin'',''network_owner'')) with check ((select auth.jwt() -> ''app_metadata'' ->> ''role'') in (''network_admin'',''network_owner''))',
      t
    );
  end loop;
end $$;

drop policy if exists "Public reads published network settings" on public.crtv_network_settings;
create policy "Public reads published network settings"
  on public.crtv_network_settings for select to anon, authenticated
  using (is_public = true);

drop policy if exists "Public reads published editorial shelves" on public.crtv_editorial_shelves;
create policy "Public reads published editorial shelves"
  on public.crtv_editorial_shelves for select to anon, authenticated
  using (is_published = true and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at > now()));

drop policy if exists "Public reads visible items in published shelves" on public.crtv_editorial_shelf_items;
create policy "Public reads visible items in published shelves"
  on public.crtv_editorial_shelf_items for select to anon, authenticated
  using (
    is_visible = true
    and (starts_at is null or starts_at <= now())
    and (ends_at is null or ends_at > now())
    and exists (
      select 1 from public.crtv_editorial_shelves s
      where s.id = shelf_id and s.is_published = true
        and (s.starts_at is null or s.starts_at <= now())
        and (s.ends_at is null or s.ends_at > now())
    )
  );

drop policy if exists "Public reads approved creator profiles" on public.crtv_creator_profiles;
create policy "Public reads approved creator profiles"
  on public.crtv_creator_profiles for select to anon, authenticated
  using (is_published = true and approval_status = 'approved');

drop policy if exists "Public reads published network events" on public.crtv_network_events;
create policy "Public reads published network events"
  on public.crtv_network_events for select to anon, authenticated
  using (is_published = true and status in ('scheduled','live','completed'));

drop policy if exists "Public reads published polls" on public.crtv_community_polls;
create policy "Public reads published polls"
  on public.crtv_community_polls for select to anon, authenticated
  using (is_published = true and status in ('scheduled','open','closed'));

drop policy if exists "Public reads options for published polls" on public.crtv_community_poll_options;
create policy "Public reads options for published polls"
  on public.crtv_community_poll_options for select to anon, authenticated
  using (exists (
    select 1 from public.crtv_community_polls p
    where p.id = poll_id and p.is_published = true
      and p.status in ('scheduled','open','closed')
  ));

-- Voting requires a signed-in member and an open, published poll. Each member
-- may vote once per option; single-choice enforcement is handled by the
-- application layer and should be backed by a transaction/RPC in the voting UI.
drop policy if exists "Members submit own votes in open polls" on public.crtv_community_poll_votes;
create policy "Members submit own votes in open polls"
  on public.crtv_community_poll_votes for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.crtv_community_polls p
      where p.id = poll_id and p.is_published = true and p.status = 'open'
        and p.starts_at <= now() and p.ends_at > now()
    )
  );

drop policy if exists "Members read own CrowPass awards" on public.crtv_member_achievements;
create policy "Members read own CrowPass awards"
  on public.crtv_member_achievements for select to authenticated
  using (user_id = (select auth.uid()));

-- Private votes and member awards are never publicly enumerable.
revoke all on public.crtv_community_poll_votes from anon;
revoke all on public.crtv_member_achievements from anon;

commit;
