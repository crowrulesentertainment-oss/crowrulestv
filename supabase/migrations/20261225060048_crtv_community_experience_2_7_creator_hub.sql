-- CrowRules TV Community Experience 2.7
-- Creator pages, episode announcements, discussions, comments and private aggregate analytics.

alter table public.crtv_creator_updates
  add column if not exists update_kind text not null default 'announcement',
  add column if not exists episode_title text,
  add column if not exists episode_url text,
  add column if not exists episode_thumbnail_url text,
  add column if not exists episode_number text,
  add column if not exists episode_release_at timestamptz;
do $$ begin
 if not exists(select 1 from pg_constraint where conname='crtv_creator_updates_kind_check') then alter table public.crtv_creator_updates add constraint crtv_creator_updates_kind_check check(update_kind in ('announcement','episode')); end if;
 if not exists(select 1 from pg_constraint where conname='crtv_creator_updates_episode_url_check') then alter table public.crtv_creator_updates add constraint crtv_creator_updates_episode_url_check check(episode_url is null or episode_url ~* '^https?://'); end if;
 if not exists(select 1 from pg_constraint where conname='crtv_creator_updates_episode_thumb_check') then alter table public.crtv_creator_updates add constraint crtv_creator_updates_episode_thumb_check check(episode_thumbnail_url is null or episode_thumbnail_url ~* '^https?://'); end if;
end $$;
create table if not exists public.crtv_creator_discussions (
 id uuid primary key default gen_random_uuid(), creator_profile_id uuid not null references public.crtv_creator_profiles(id) on delete cascade,
 author_user_id uuid not null references auth.users(id) on delete cascade, title text not null, body text not null,
 is_pinned boolean not null default false, is_locked boolean not null default false, is_hidden boolean not null default false,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 constraint crtv_creator_discussion_title_len check(char_length(title) between 1 and 140),
 constraint crtv_creator_discussion_body_len check(char_length(body) between 1 and 3000)
);
create table if not exists public.crtv_creator_discussion_comments (
 id uuid primary key default gen_random_uuid(), discussion_id uuid not null references public.crtv_creator_discussions(id) on delete cascade,
 author_user_id uuid not null references auth.users(id) on delete cascade, body text not null, is_hidden boolean not null default false,
 created_at timestamptz not null default now(), constraint crtv_creator_comment_body_len check(char_length(body) between 1 and 2000)
);
create table if not exists public.crtv_creator_page_views (
 creator_profile_id uuid not null references public.crtv_creator_profiles(id) on delete cascade, visitor_key uuid not null,
 view_date date not null default (timezone('utc',now())::date), created_at timestamptz not null default now(),
 primary key(creator_profile_id,visitor_key,view_date)
);
alter table public.crtv_creator_discussions enable row level security;
alter table public.crtv_creator_discussion_comments enable row level security;
alter table public.crtv_creator_page_views enable row level security;
revoke all on public.crtv_creator_discussions,public.crtv_creator_discussion_comments,public.crtv_creator_page_views from anon,authenticated;
grant select (id,creator_profile_id,title,body,is_pinned,is_locked,is_hidden,created_at,updated_at) on public.crtv_creator_discussions to anon,authenticated;
grant select (id,discussion_id,body,is_hidden,created_at) on public.crtv_creator_discussion_comments to anon,authenticated;
grant insert,update,delete on public.crtv_creator_discussions,public.crtv_creator_discussion_comments to authenticated;
grant insert on public.crtv_creator_page_views to anon,authenticated;
drop policy if exists "Public reads visible creator discussions" on public.crtv_creator_discussions;
create policy "Public reads visible creator discussions" on public.crtv_creator_discussions for select to anon,authenticated using(is_hidden=false and exists(select 1 from public.crtv_creator_profiles cp where cp.id=creator_profile_id and cp.approval_status='approved' and cp.is_published=true));
drop policy if exists "Active TV members start creator discussions" on public.crtv_creator_discussions;
create policy "Active TV members start creator discussions" on public.crtv_creator_discussions for insert to authenticated with check(author_user_id=(select auth.uid()) and exists(select 1 from public.membership_subscriptions ms where ms.user_id=(select auth.uid()) and ms.site_key='tv' and ms.status in ('active','trialing')) and exists(select 1 from public.crtv_creator_profiles cp where cp.id=creator_profile_id and cp.approval_status='approved' and cp.is_published=true));
drop policy if exists "Authors delete their own creator discussions" on public.crtv_creator_discussions;
create policy "Authors delete their own creator discussions" on public.crtv_creator_discussions for delete to authenticated using(author_user_id=(select auth.uid()));
drop policy if exists "Network admins moderate creator discussions" on public.crtv_creator_discussions;
create policy "Network admins moderate creator discussions" on public.crtv_creator_discussions for all to authenticated using(coalesce(auth.jwt()->'app_metadata'->>'role','') in ('network_admin','network_owner')) with check(coalesce(auth.jwt()->'app_metadata'->>'role','') in ('network_admin','network_owner'));
drop policy if exists "Public reads visible creator comments" on public.crtv_creator_discussion_comments;
create policy "Public reads visible creator comments" on public.crtv_creator_discussion_comments for select to anon,authenticated using(is_hidden=false and exists(select 1 from public.crtv_creator_discussions d join public.crtv_creator_profiles cp on cp.id=d.creator_profile_id where d.id=discussion_id and d.is_hidden=false and cp.approval_status='approved' and cp.is_published=true));
drop policy if exists "Active members comment in open creator discussions" on public.crtv_creator_discussion_comments;
create policy "Active members comment in open creator discussions" on public.crtv_creator_discussion_comments for insert to authenticated with check(author_user_id=(select auth.uid()) and exists(select 1 from public.membership_subscriptions ms where ms.user_id=(select auth.uid()) and ms.site_key='tv' and ms.status in ('active','trialing')) and exists(select 1 from public.crtv_creator_discussions d join public.crtv_creator_profiles cp on cp.id=d.creator_profile_id where d.id=discussion_id and d.is_hidden=false and d.is_locked=false and cp.approval_status='approved' and cp.is_published=true));
drop policy if exists "Authors delete their own creator comments" on public.crtv_creator_discussion_comments;
create policy "Authors delete their own creator comments" on public.crtv_creator_discussion_comments for delete to authenticated using(author_user_id=(select auth.uid()));
drop policy if exists "Network admins moderate creator comments" on public.crtv_creator_discussion_comments;
create policy "Network admins moderate creator comments" on public.crtv_creator_discussion_comments for all to authenticated using(coalesce(auth.jwt()->'app_metadata'->>'role','') in ('network_admin','network_owner')) with check(coalesce(auth.jwt()->'app_metadata'->>'role','') in ('network_admin','network_owner'));
drop policy if exists "Public records one daily creator page view" on public.crtv_creator_page_views;
create policy "Public records one daily creator page view" on public.crtv_creator_page_views for insert to anon,authenticated with check(exists(select 1 from public.crtv_creator_profiles cp where cp.id=creator_profile_id and cp.approval_status='approved' and cp.is_published=true) and view_date=(timezone('utc',now())::date));
create index if not exists crtv_creator_discussions_feed_idx on public.crtv_creator_discussions(creator_profile_id,is_pinned desc,created_at desc) where is_hidden=false;
create index if not exists crtv_creator_discussion_comments_thread_idx on public.crtv_creator_discussion_comments(discussion_id,created_at) where is_hidden=false;
create index if not exists crtv_creator_page_views_daily_idx on public.crtv_creator_page_views(creator_profile_id,view_date desc);
create index if not exists crtv_creator_updates_episode_idx on public.crtv_creator_updates(creator_profile_id,episode_release_at desc) where is_published=true and update_kind='episode';
create schema if not exists private;
revoke all on schema private from public,anon;
grant usage on schema private to authenticated;
create or replace function private.crtv_creator_engagement(p_creator_profile_id uuid)
returns table(profile_views_30d bigint,followers_total bigint,announcements_30d bigint,episodes_30d bigint,discussions_30d bigint,comments_30d bigint)
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not exists(select 1 from public.crtv_creator_profiles cp where cp.id=p_creator_profile_id and cp.owner_user_id=auth.uid()) then raise exception 'Not authorized to view creator analytics' using errcode='42501'; end if;
 return query select
 (select count(*) from public.crtv_creator_page_views v where v.creator_profile_id=p_creator_profile_id and v.view_date >= (timezone('utc',now())::date-29)),
 (select count(*) from public.crtv_member_creator_follows f where f.creator_profile_id=p_creator_profile_id),
 (select count(*) from public.crtv_creator_updates u where u.creator_profile_id=p_creator_profile_id and u.update_kind='announcement' and u.is_published and u.published_at >= now()-interval '30 days'),
 (select count(*) from public.crtv_creator_updates u where u.creator_profile_id=p_creator_profile_id and u.update_kind='episode' and u.is_published and u.published_at >= now()-interval '30 days'),
 (select count(*) from public.crtv_creator_discussions d where d.creator_profile_id=p_creator_profile_id and not d.is_hidden and d.created_at >= now()-interval '30 days'),
 (select count(*) from public.crtv_creator_discussion_comments c join public.crtv_creator_discussions d on d.id=c.discussion_id where d.creator_profile_id=p_creator_profile_id and not d.is_hidden and not c.is_hidden and c.created_at >= now()-interval '30 days');
end $$;
revoke all on function private.crtv_creator_engagement(uuid) from public,anon;
grant execute on function private.crtv_creator_engagement(uuid) to authenticated;
create or replace function public.crtv_get_creator_engagement(p_creator_profile_id uuid)
returns table(profile_views_30d bigint,followers_total bigint,announcements_30d bigint,episodes_30d bigint,discussions_30d bigint,comments_30d bigint)
language sql security invoker set search_path='' as $$ select * from private.crtv_creator_engagement(p_creator_profile_id) $$;
revoke all on function public.crtv_get_creator_engagement(uuid) from public,anon;
grant execute on function public.crtv_get_creator_engagement(uuid) to authenticated;
alter table public.crtv_creator_discussions replica identity full;
alter table public.crtv_creator_discussion_comments replica identity full;
do $$ begin
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='crtv_creator_discussions') then alter publication supabase_realtime add table public.crtv_creator_discussions; end if;
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='crtv_creator_discussion_comments') then alter publication supabase_realtime add table public.crtv_creator_discussion_comments; end if;
end $$;
