-- CrowRules TV: initial Supabase schema
-- Apply in the SQL Editor of the dedicated CrowRules TV project.
-- Public viewers can read active channel/programme data without signing in.
-- Only users with trusted app_metadata.role = network_admin or network_owner can manage it.
-- Never put a service_role/secret key in browser code.

create table if not exists public.crtv_channels (
  id text primary key,
  channel_number integer not null unique,
  name text not null,
  genre text,
  description text,
  playlist_id text,
  video_id text,
  artwork_url text,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.crtv_programs (
  id uuid primary key default gen_random_uuid(),
  channel_id text not null references public.crtv_channels(id) on delete cascade,
  title text not null,
  description text,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  constraint crtv_programs_valid_time check (ends_at > starts_at)
);

create index if not exists crtv_channels_active_order_idx on public.crtv_channels(is_active, sort_order, channel_number);
create index if not exists crtv_programs_channel_time_idx on public.crtv_programs(channel_id, starts_at, ends_at);

alter table public.crtv_channels enable row level security;
alter table public.crtv_programs enable row level security;

grant select on public.crtv_channels to anon, authenticated;
grant select on public.crtv_programs to anon, authenticated;
grant insert, update, delete on public.crtv_channels to authenticated;
grant insert, update, delete on public.crtv_programs to authenticated;

drop policy if exists "Public can view active CrowRules TV channels" on public.crtv_channels;
create policy "Public can view active CrowRules TV channels"
on public.crtv_channels for select to anon, authenticated
using (is_active = true);

drop policy if exists "Network admins manage CrowRules TV channels" on public.crtv_channels;
create policy "Network admins manage CrowRules TV channels"
on public.crtv_channels for all to authenticated
using ((select auth.jwt() -> 'app_metadata' ->> 'role') in ('network_admin','network_owner'))
with check ((select auth.jwt() -> 'app_metadata' ->> 'role') in ('network_admin','network_owner'));

drop policy if exists "Public can view published CrowRules TV programmes" on public.crtv_programs;
create policy "Public can view published CrowRules TV programmes"
on public.crtv_programs for select to anon, authenticated
using (is_published = true);

drop policy if exists "Network admins manage CrowRules TV programmes" on public.crtv_programs;
create policy "Network admins manage CrowRules TV programmes"
on public.crtv_programs for all to authenticated
using ((select auth.jwt() -> 'app_metadata' ->> 'role') in ('network_admin','network_owner'))
with check ((select auth.jwt() -> 'app_metadata' ->> 'role') in ('network_admin','network_owner'));

insert into public.crtv_channels (id, channel_number, name, genre, description, sort_order)
values
('tacoma-nights',1,'Tacoma Nights','Local Original','The flagship Tacoma and 253 conversation series — community, culture and real-life stories.',1),
('back-deck-live',2,'Back Deck Live','Live Conversations','Guest conversations, community topics and the Saturday live-show experience.',2),
('crowrules-originals',3,'CrowRules Originals','Original Productions','Original series, independent productions, documentaries and special presentations.',3),
('community-253',4,'Community 253','People & Places','Local voices, small businesses, neighborhood stories and community events.',4),
('sports-beyond',5,'Sports & Beyond','Sports & Culture','Sports conversations, fan perspectives and Pacific Northwest sports culture.',5),
('pnw-explorer',6,'PNW Explorer','Regional Discovery','Explore Washington, the South Sound, Pacific Northwest destinations and outdoor life.',6)
on conflict (id) do update set
  channel_number=excluded.channel_number,
  name=excluded.name,
  genre=excluded.genre,
  description=excluded.description,
  sort_order=excluded.sort_order;

-- Assign an administrator in Supabase Dashboard > Authentication > Users:
-- Edit app_metadata to include {"role":"network_owner"} or {"role":"network_admin"}.
-- Do not use user_metadata for authorization; users can edit their own user_metadata.
