-- Schema-complete disposable fixture for the Owner/Admin boundary migration tests.
-- Contains only the legacy relation/function surface touched by the branch migrations.
-- No production rows or secrets are included.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create schema private;
grant usage on schema private to authenticated;
create table auth.users (
  id uuid primary key,
  aud text,
  role text,
  email text,
  raw_app_meta_data jsonb not null default '{}'::jsonb,
  raw_user_meta_data jsonb not null default '{}'::jsonb
);
create or replace function auth.uid()
returns uuid language sql stable
as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), '')::uuid,
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid
  )
$$;
create or replace function auth.jwt()
returns jsonb language sql stable
as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb)
$$;
grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
grant execute on function auth.jwt() to anon, authenticated, service_role;

-- Legacy tables referenced by the existing privileged RPC definitions.
create table public.crtv_creator_applications (
  id uuid primary key, user_id uuid, creator_name text, bio text,
  portfolio_url text, youtube_channel_url text, status text,
  admin_notes text, reviewed_by uuid, reviewed_at timestamptz
);
create table public.crtv_creator_profiles (
  id uuid primary key default gen_random_uuid(), owner_user_id uuid,
  slug text, display_name text, bio text, website_url text,
  youtube_channel_url text, approval_status text, is_published boolean,
  approved_at timestamptz
);
create table public.crtv_hall_of_fame (
  id uuid primary key default gen_random_uuid(), display_name text,
  member_username text, honor_title text, citation text, award_year integer,
  image_url text, profile_url text, is_published boolean, created_by uuid
);
create table public.crtv_episode_submissions (
  id uuid primary key, project_id uuid, status text, qc_status text,
  video_url text, submission_title text, episode_description text,
  release_status text
);
create table public.crtv_shared_episode_projects (
  id uuid primary key, creator_profile_id uuid
);
create table public.crtv_episode_qc_checks (
  id uuid primary key, submission_id uuid, is_required boolean,
  is_complete boolean
);
create table public.crtv_episode_qc_verifications (
  id uuid primary key, check_id uuid
);
create table public.crtv_channels (
  id text primary key, is_active boolean, channel_number integer, name text
);
create table public.crtv_programs (
  id uuid primary key default gen_random_uuid(), channel_id text, title text,
  description text, starts_at timestamptz, ends_at timestamptz,
  is_published boolean, is_featured boolean, video_id text,
  duration_seconds integer, youtube_channel_url text
);
create table public.crtv_network_release_pipeline (
  id uuid primary key default gen_random_uuid(), submission_id uuid unique,
  channel_id text, program_id uuid, release_status text,
  scheduled_start timestamptz, scheduled_end timestamptz, created_by uuid,
  updated_at timestamptz
);
create table public.crtv_creator_performance_history (
  creator_profile_id uuid, followers_total integer, profile_views_30d integer,
  episodes_30d integer, community_posts_30d integer, ranking_score numeric,
  captured_at timestamptz default now()
);
create or replace function public.crtv_creator_growth_rankings()
returns table (
  creator_profile_id uuid, follower_count bigint, profile_views_30d bigint,
  episodes_30d bigint, community_posts_30d bigint, growth_score numeric
)
language sql stable as $$ select null::uuid,0::bigint,0::bigint,0::bigint,0::bigint,0::numeric where false $$;
create or replace function private.crtv_refresh_intelligent_programming()
returns jsonb language sql as $$ select '{}'::jsonb $$;
create or replace function public.crtv_increment_channel_view_total()
returns trigger language plpgsql as $$ begin return new; end $$;
create or replace function public.crtv_join_free_membership()
returns jsonb language sql as $$ select '{}'::jsonb $$;

create extension pgtap;
