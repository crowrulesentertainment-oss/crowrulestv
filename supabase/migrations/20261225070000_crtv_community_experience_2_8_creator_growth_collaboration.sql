-- CrowRules TV Community Experience 2.8 — Creator Growth & Collaboration Network
create table if not exists public.crtv_creator_applications (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 creator_name text not null,
 youtube_channel_url text,
 portfolio_url text,
 bio text not null,
 application_note text,
 status text not null default 'pending' check(status in ('pending','under_review','approved','declined')),
 admin_notes text,
 reviewed_by uuid references auth.users(id) on delete set null,
 reviewed_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 constraint crtv_creator_app_name_len check(char_length(creator_name) between 2 and 120),
 constraint crtv_creator_app_bio_len check(char_length(bio) between 20 and 2500),
 constraint crtv_creator_app_note_len check(application_note is null or char_length(application_note)<=2000),
 constraint crtv_creator_app_youtube_url check(youtube_channel_url is null or youtube_channel_url ~* '^https?://'),
 constraint crtv_creator_app_portfolio_url check(portfolio_url is null or portfolio_url ~* '^https?://')
);
create unique index if not exists crtv_creator_app_one_pending_per_user on public.crtv_creator_applications(user_id) where status in ('pending','under_review');
create index if not exists crtv_creator_app_status_created on public.crtv_creator_applications(status,created_at desc);

create table if not exists public.crtv_creator_collaboration_requests (
 id uuid primary key default gen_random_uuid(),
 requester_user_id uuid not null references auth.users(id) on delete cascade,
 requester_creator_profile_id uuid references public.crtv_creator_profiles(id) on delete set null,
 target_creator_profile_id uuid not null references public.crtv_creator_profiles(id) on delete cascade,
 request_type text not null default 'collaboration' check(request_type in ('collaboration','guest_appearance')),
 title text not null,
 message text not null,
 proposed_date timestamptz,
 status text not null default 'pending' check(status in ('pending','accepted','declined','cancelled')),
 response_note text,
 responded_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 constraint crtv_collab_title_len check(char_length(title) between 3 and 140),
 constraint crtv_collab_message_len check(char_length(message) between 20 and 3000)
);
create index if not exists crtv_collab_target_status_idx on public.crtv_creator_collaboration_requests(target_creator_profile_id,status,created_at desc);
create index if not exists crtv_collab_requester_idx on public.crtv_creator_collaboration_requests(requester_user_id,created_at desc);

create table if not exists public.crtv_shared_episode_projects (
 id uuid primary key default gen_random_uuid(),
 creator_profile_id uuid not null references public.crtv_creator_profiles(id) on delete cascade,
 owner_user_id uuid not null references auth.users(id) on delete cascade,
 title text not null,
 description text not null,
 episode_number text,
 target_release_at timestamptz,
 status text not null default 'planning' check(status in ('planning','in_production','ready','released','paused')),
 is_public boolean not null default true,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 constraint crtv_shared_project_title_len check(char_length(title) between 3 and 160),
 constraint crtv_shared_project_description_len check(char_length(description) between 20 and 3000)
);
create index if not exists crtv_shared_project_creator_idx on public.crtv_shared_episode_projects(creator_profile_id,status,created_at desc);

create table if not exists public.crtv_shared_episode_project_participants (
 id uuid primary key default gen_random_uuid(),
 project_id uuid not null references public.crtv_shared_episode_projects(id) on delete cascade,
 creator_profile_id uuid not null references public.crtv_creator_profiles(id) on delete cascade,
 invited_by_user_id uuid not null references auth.users(id) on delete cascade,
 role text not null default 'collaborator',
 status text not null default 'invited' check(status in ('invited','accepted','declined')),
 invited_at timestamptz not null default now(),
 responded_at timestamptz,
 unique(project_id,creator_profile_id),
 constraint crtv_project_participant_role_len check(char_length(role) between 2 and 80)
);
create index if not exists crtv_project_participant_creator_idx on public.crtv_shared_episode_project_participants(creator_profile_id,status);

create or replace function public.crtv_touch_growth_updated_at()
returns trigger language plpgsql set search_path='' as $$ begin new.updated_at=now(); return new; end $$;
drop trigger if exists crtv_creator_app_touch on public.crtv_creator_applications;
create trigger crtv_creator_app_touch before update on public.crtv_creator_applications for each row execute function public.crtv_touch_growth_updated_at();
drop trigger if exists crtv_creator_collab_touch on public.crtv_creator_collaboration_requests;
create trigger crtv_creator_collab_touch before update on public.crtv_creator_collaboration_requests for each row execute function public.crtv_touch_growth_updated_at();
drop trigger if exists crtv_shared_project_touch on public.crtv_shared_episode_projects;
create trigger crtv_shared_project_touch before update on public.crtv_shared_episode_projects for each row execute function public.crtv_touch_growth_updated_at();

alter table public.crtv_creator_applications enable row level security;
alter table public.crtv_creator_collaboration_requests enable row level security;
alter table public.crtv_shared_episode_projects enable row level security;
alter table public.crtv_shared_episode_project_participants enable row level security;
revoke all on public.crtv_creator_applications,public.crtv_creator_collaboration_requests,public.crtv_shared_episode_projects,public.crtv_shared_episode_project_participants from anon,authenticated;
grant select,insert on public.crtv_creator_applications to authenticated;
grant select,insert,delete on public.crtv_creator_collaboration_requests to authenticated;
grant update(status,response_note,responded_at) on public.crtv_creator_collaboration_requests to authenticated;
grant select,insert,update,delete on public.crtv_shared_episode_projects to authenticated;
grant select,insert,delete on public.crtv_shared_episode_project_participants to authenticated;
grant update(status,responded_at) on public.crtv_shared_episode_project_participants to authenticated;

drop policy if exists "Applicants read their own applications" on public.crtv_creator_applications;
create policy "Applicants read their own applications" on public.crtv_creator_applications for select to authenticated using(user_id=(select auth.uid()));
drop policy if exists "Active members submit creator applications" on public.crtv_creator_applications;
create policy "Active members submit creator applications" on public.crtv_creator_applications for insert to authenticated with check(user_id=(select auth.uid()) and exists(select 1 from public.membership_subscriptions ms where ms.user_id=(select auth.uid()) and ms.site_key='tv' and ms.status in ('active','trialing')));
drop policy if exists "Network admins manage creator applications" on public.crtv_creator_applications;
create policy "Network admins manage creator applications" on public.crtv_creator_applications for all to authenticated using(coalesce(auth.jwt()->'app_metadata'->>'role','') in ('network_admin','network_owner')) with check(coalesce(auth.jwt()->'app_metadata'->>'role','') in ('network_admin','network_owner'));

drop policy if exists "Participants read collaboration requests" on public.crtv_creator_collaboration_requests;
create policy "Participants read collaboration requests" on public.crtv_creator_collaboration_requests for select to authenticated using(requester_user_id=(select auth.uid()) or exists(select 1 from public.crtv_creator_profiles cp where cp.id=target_creator_profile_id and cp.owner_user_id=(select auth.uid())) or coalesce(auth.jwt()->'app_metadata'->>'role','') in ('network_admin','network_owner'));
drop policy if exists "Active members request creator collaborations" on public.crtv_creator_collaboration_requests;
create policy "Active members request creator collaborations" on public.crtv_creator_collaboration_requests for insert to authenticated with check(requester_user_id=(select auth.uid()) and exists(select 1 from public.membership_subscriptions ms where ms.user_id=(select auth.uid()) and ms.site_key='tv' and ms.status in ('active','trialing')) and exists(select 1 from public.crtv_creator_profiles cp where cp.id=target_creator_profile_id and cp.approval_status='approved' and cp.is_published=true) and (requester_creator_profile_id is null or exists(select 1 from public.crtv_creator_profiles cp where cp.id=requester_creator_profile_id and cp.owner_user_id=(select auth.uid()) and cp.approval_status='approved' and cp.is_published=true)));
drop policy if exists "Target creators respond to collaboration requests" on public.crtv_creator_collaboration_requests;
create policy "Target creators respond to collaboration requests" on public.crtv_creator_collaboration_requests for update to authenticated using(exists(select 1 from public.crtv_creator_profiles cp where cp.id=target_creator_profile_id and cp.owner_user_id=(select auth.uid()))) with check(exists(select 1 from public.crtv_creator_profiles cp where cp.id=target_creator_profile_id and cp.owner_user_id=(select auth.uid())) and status in ('accepted','declined'));
drop policy if exists "Requesters cancel their pending collaborations" on public.crtv_creator_collaboration_requests;
create policy "Requesters cancel their pending collaborations" on public.crtv_creator_collaboration_requests for delete to authenticated using(requester_user_id=(select auth.uid()) and status in ('pending','cancelled'));
drop policy if exists "Network admins manage collaboration requests" on public.crtv_creator_collaboration_requests;
create policy "Network admins manage collaboration requests" on public.crtv_creator_collaboration_requests for all to authenticated using(coalesce(auth.jwt()->'app_metadata'->>'role','') in ('network_admin','network_owner')) with check(coalesce(auth.jwt()->'app_metadata'->>'role','') in ('network_admin','network_owner'));

drop policy if exists "Public reads public shared episode projects" on public.crtv_shared_episode_projects;
create policy "Public reads public shared episode projects" on public.crtv_shared_episode_projects for select to anon,authenticated using(is_public=true and exists(select 1 from public.crtv_creator_profiles cp where cp.id=creator_profile_id and cp.approval_status='approved' and cp.is_published=true));
drop policy if exists "Owners read their shared episode projects" on public.crtv_shared_episode_projects;
create policy "Owners read their shared episode projects" on public.crtv_shared_episode_projects for select to authenticated using(owner_user_id=(select auth.uid()));
drop policy if exists "Creator owners create shared episode projects" on public.crtv_shared_episode_projects;
create policy "Creator owners create shared episode projects" on public.crtv_shared_episode_projects for insert to authenticated with check(owner_user_id=(select auth.uid()) and exists(select 1 from public.crtv_creator_profiles cp where cp.id=creator_profile_id and cp.owner_user_id=(select auth.uid()) and cp.approval_status='approved' and cp.is_published=true));
drop policy if exists "Creator owners update shared episode projects" on public.crtv_shared_episode_projects;
create policy "Creator owners update shared episode projects" on public.crtv_shared_episode_projects for update to authenticated using(owner_user_id=(select auth.uid())) with check(owner_user_id=(select auth.uid()) and exists(select 1 from public.crtv_creator_profiles cp where cp.id=creator_profile_id and cp.owner_user_id=(select auth.uid())));
drop policy if exists "Creator owners delete shared episode projects" on public.crtv_shared_episode_projects;
create policy "Creator owners delete shared episode projects" on public.crtv_shared_episode_projects for delete to authenticated using(owner_user_id=(select auth.uid()));
drop policy if exists "Network admins manage shared episode projects" on public.crtv_shared_episode_projects;
create policy "Network admins manage shared episode projects" on public.crtv_shared_episode_projects for all to authenticated using(coalesce(auth.jwt()->'app_metadata'->>'role','') in ('network_admin','network_owner')) with check(coalesce(auth.jwt()->'app_metadata'->>'role','') in ('network_admin','network_owner'));

drop policy if exists "Project owners and invited creators read participants" on public.crtv_shared_episode_project_participants;
create policy "Project owners and invited creators read participants" on public.crtv_shared_episode_project_participants for select to authenticated using(exists(select 1 from public.crtv_shared_episode_projects p where p.id=project_id and (p.owner_user_id=(select auth.uid()) or p.is_public=true)) or exists(select 1 from public.crtv_creator_profiles cp where cp.id=creator_profile_id and cp.owner_user_id=(select auth.uid())));
drop policy if exists "Project owners invite creators" on public.crtv_shared_episode_project_participants;
create policy "Project owners invite creators" on public.crtv_shared_episode_project_participants for insert to authenticated with check(invited_by_user_id=(select auth.uid()) and exists(select 1 from public.crtv_shared_episode_projects p where p.id=project_id and p.owner_user_id=(select auth.uid())) and exists(select 1 from public.crtv_creator_profiles cp where cp.id=creator_profile_id and cp.approval_status='approved' and cp.is_published=true));
drop policy if exists "Invited creators respond to project invitations" on public.crtv_shared_episode_project_participants;
create policy "Invited creators respond to project invitations" on public.crtv_shared_episode_project_participants for update to authenticated using(exists(select 1 from public.crtv_creator_profiles cp where cp.id=creator_profile_id and cp.owner_user_id=(select auth.uid()))) with check(exists(select 1 from public.crtv_creator_profiles cp where cp.id=creator_profile_id and cp.owner_user_id=(select auth.uid())) and status in ('accepted','declined'));
drop policy if exists "Project owners remove participants" on public.crtv_shared_episode_project_participants;
create policy "Project owners remove participants" on public.crtv_shared_episode_project_participants for delete to authenticated using(exists(select 1 from public.crtv_shared_episode_projects p where p.id=project_id and p.owner_user_id=(select auth.uid())));
drop policy if exists "Network admins manage project participants" on public.crtv_shared_episode_project_participants;
create policy "Network admins manage project participants" on public.crtv_shared_episode_project_participants for all to authenticated using(coalesce(auth.jwt()->'app_metadata'->>'role','') in ('network_admin','network_owner')) with check(coalesce(auth.jwt()->'app_metadata'->>'role','') in ('network_admin','network_owner'));

create or replace function public.crtv_creator_growth_rankings()
returns table(creator_profile_id uuid,slug text,display_name text,bio text,avatar_url text,youtube_channel_url text,follower_count bigint,profile_views_30d bigint,episodes_30d bigint,community_posts_30d bigint,growth_score bigint)
language sql stable security definer set search_path='' as $$
 select cp.id,cp.slug,cp.display_name,cp.bio,cp.avatar_url,cp.youtube_channel_url,
  coalesce(f.followers,0)::bigint,coalesce(v.views,0)::bigint,coalesce(e.episodes,0)::bigint,coalesce(d.posts,0)::bigint,
  (coalesce(f.followers,0)*5+coalesce(v.views,0)+coalesce(e.episodes,0)*10+coalesce(d.posts,0)*3)::bigint
 from public.crtv_creator_profiles cp
 left join lateral(select count(*) followers from public.crtv_member_creator_follows x where x.creator_profile_id=cp.id) f on true
 left join lateral(select count(*) views from public.crtv_creator_page_views x where x.creator_profile_id=cp.id and x.view_date >= (timezone('utc',now())::date-29)) v on true
 left join lateral(select count(*) episodes from public.crtv_creator_updates x where x.creator_profile_id=cp.id and x.is_published=true and x.update_kind='episode' and x.published_at >= now()-interval '30 days') e on true
 left join lateral(select (select count(*) from public.crtv_creator_discussions x where x.creator_profile_id=cp.id and x.is_hidden=false and x.created_at >= now()-interval '30 days')+(select count(*) from public.crtv_creator_discussion_comments x join public.crtv_creator_discussions t on t.id=x.discussion_id where t.creator_profile_id=cp.id and t.is_hidden=false and x.is_hidden=false and x.created_at >= now()-interval '30 days') posts) d on true
 where cp.approval_status='approved' and cp.is_published=true
 order by (coalesce(f.followers,0)*5+coalesce(v.views,0)+coalesce(e.episodes,0)*10+coalesce(d.posts,0)*3) desc,cp.display_name asc limit 50
$$;
revoke all on function public.crtv_creator_growth_rankings() from public;
grant execute on function public.crtv_creator_growth_rankings() to anon,authenticated;
