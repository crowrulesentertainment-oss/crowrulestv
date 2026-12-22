-- CrowRules TV: allow each channel to curate multiple YouTube playlist collections.
create table if not exists public.crtv_channel_playlists (
  id uuid primary key default gen_random_uuid(),
  channel_id text not null references public.crtv_channels(id) on delete cascade,
  title text not null check (length(trim(title)) between 1 and 120),
  playlist_id text not null check (playlist_id ~ '^[A-Za-z0-9_-]{10,80}$'),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  unique(channel_id, playlist_id)
);
create index if not exists crtv_channel_playlists_channel_order_idx
  on public.crtv_channel_playlists(channel_id, sort_order, created_at);
alter table public.crtv_channel_playlists enable row level security;
grant select on public.crtv_channel_playlists to anon, authenticated;
grant insert, update, delete on public.crtv_channel_playlists to authenticated;
drop policy if exists "Public can read channel playlists" on public.crtv_channel_playlists;
create policy "Public can read channel playlists" on public.crtv_channel_playlists
  for select to anon, authenticated using (true);
drop policy if exists "Network admins manage channel playlists" on public.crtv_channel_playlists;
create policy "Network admins manage channel playlists" on public.crtv_channel_playlists
  for all to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') in ('network_admin','network_owner'))
  with check ((select auth.jwt() -> 'app_metadata' ->> 'role') in ('network_admin','network_owner'));
insert into public.crtv_channel_playlists(channel_id,title,playlist_id,sort_order)
select id, name, playlist_id, 0 from public.crtv_channels
where coalesce(playlist_id,'') <> ''
on conflict(channel_id,playlist_id) do nothing;
insert into public.crtv_channel_playlists(channel_id,title,playlist_id,sort_order)
values
('crowrules-originals','Talk Radio: Season 1','PLXptfWTKLcCu_lTbNegjLUDVSY4TUTB9e',0),
('crowrules-originals','Talk Radio: Season 2','PLXptfWTKLcCvlG38PUlghfql_IHqE5L6P',1),
('crowrules-originals','Talk Radio: Season 3','PLXptfWTKLcCtqf79j-tkFM_lysVX_9knZ',2),
('crowrules-originals','D&J Show','PLXptfWTKLcCtHV3QupW55wBi2-lO323fE',3)
on conflict(channel_id,playlist_id) do nothing;
notify pgrst, 'reload schema';
