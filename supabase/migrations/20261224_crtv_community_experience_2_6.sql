-- Community Experience 2.6 — CrowPass Connections & Creator Updates
create table if not exists public.crtv_member_creator_follows (
 user_id uuid not null references auth.users(id) on delete cascade,
 creator_profile_id uuid not null references public.crtv_creator_profiles(id) on delete cascade,
 followed_at timestamptz not null default now(),
 primary key(user_id,creator_profile_id)
);
create table if not exists public.crtv_creator_updates (
 id uuid primary key default gen_random_uuid(),
 creator_profile_id uuid not null references public.crtv_creator_profiles(id) on delete cascade,
 title text not null,
 body text not null,
 link_url text,
 is_published boolean not null default false,
 published_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 constraint crtv_creator_update_title_len check(char_length(title) between 1 and 120),
 constraint crtv_creator_update_body_len check(char_length(body) between 1 and 2000),
 constraint crtv_creator_update_link_protocol check(link_url is null or link_url ~* '^https?://')
);
alter table public.crtv_member_creator_follows enable row level security;
alter table public.crtv_creator_updates enable row level security;
revoke all on public.crtv_member_creator_follows,public.crtv_creator_updates from anon,authenticated;
grant select,insert,delete on public.crtv_member_creator_follows to authenticated;
grant select,insert,update,delete on public.crtv_creator_updates to authenticated;
grant select on public.crtv_creator_updates to anon;
create policy "Members read their own creator follows" on public.crtv_member_creator_follows for select to authenticated using(user_id=(select auth.uid()));
create policy "Active members follow approved creators" on public.crtv_member_creator_follows for insert to authenticated with check(user_id=(select auth.uid()) and exists(select 1 from public.membership_subscriptions ms where ms.user_id=(select auth.uid()) and ms.site_key='tv' and ms.status in ('active','trialing')) and exists(select 1 from public.crtv_creator_profiles cp where cp.id=creator_profile_id and cp.approval_status='approved' and cp.is_published=true));
create policy "Members unfollow their own creators" on public.crtv_member_creator_follows for delete to authenticated using(user_id=(select auth.uid()));
create policy "Published creator updates are public" on public.crtv_creator_updates for select to anon,authenticated using(is_published and exists(select 1 from public.crtv_creator_profiles cp where cp.id=creator_profile_id and cp.approval_status='approved' and cp.is_published=true));
create policy "Creators read their own unpublished updates" on public.crtv_creator_updates for select to authenticated using(exists(select 1 from public.crtv_creator_profiles cp where cp.id=creator_profile_id and cp.owner_user_id=(select auth.uid())));
create policy "Creators create their own updates" on public.crtv_creator_updates for insert to authenticated with check(exists(select 1 from public.crtv_creator_profiles cp where cp.id=creator_profile_id and cp.owner_user_id=(select auth.uid()) and cp.approval_status='approved' and cp.is_published=true));
create policy "Creators update their own updates" on public.crtv_creator_updates for update to authenticated using(exists(select 1 from public.crtv_creator_profiles cp where cp.id=creator_profile_id and cp.owner_user_id=(select auth.uid()))) with check(exists(select 1 from public.crtv_creator_profiles cp where cp.id=creator_profile_id and cp.owner_user_id=(select auth.uid())));
create policy "Creators delete their own updates" on public.crtv_creator_updates for delete to authenticated using(exists(select 1 from public.crtv_creator_profiles cp where cp.id=creator_profile_id and cp.owner_user_id=(select auth.uid())));
create policy "Network admins manage creator updates" on public.crtv_creator_updates for all to authenticated using(coalesce(auth.jwt()->'app_metadata'->>'role','') in ('network_admin','network_owner')) with check(coalesce(auth.jwt()->'app_metadata'->>'role','') in ('network_admin','network_owner'));
create index if not exists crtv_member_creator_follows_creator_idx on public.crtv_member_creator_follows(creator_profile_id,followed_at desc);
create index if not exists crtv_creator_updates_public_feed_idx on public.crtv_creator_updates(is_published,published_at desc);
alter table public.crtv_member_creator_follows replica identity full;
alter table public.crtv_creator_updates replica identity full;
do $$ begin
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='crtv_member_creator_follows') then alter publication supabase_realtime add table public.crtv_member_creator_follows; end if;
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='crtv_creator_updates') then alter publication supabase_realtime add table public.crtv_creator_updates; end if;
end $$;