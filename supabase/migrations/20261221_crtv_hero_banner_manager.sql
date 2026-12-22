create table if not exists public.crtv_hero_banners (
  id uuid primary key default gen_random_uuid(),
  eyebrow text not null default 'CROWRULES TV',
  title text not null,
  description text not null default '',
  image_url text not null,
  cta_label text,
  cta_url text,
  secondary_cta_label text,
  secondary_cta_url text,
  display_order integer not null default 100,
  is_active boolean not null default true,
  starts_at timestamptz,
  ends_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint crtv_hero_banners_title_len check (char_length(title) between 1 and 120),
  constraint crtv_hero_banners_description_len check (char_length(description) <= 600),
  constraint crtv_hero_banners_image_https check (image_url ~* '^https://'),
  constraint crtv_hero_banners_cta_https check (cta_url is null or cta_url ~* '^https://'),
  constraint crtv_hero_banners_cta2_https check (secondary_cta_url is null or secondary_cta_url ~* '^https://'),
  constraint crtv_hero_banners_dates check (starts_at is null or ends_at is null or ends_at > starts_at)
);
alter table public.crtv_hero_banners enable row level security;
grant select on public.crtv_hero_banners to anon, authenticated;
grant insert, update, delete on public.crtv_hero_banners to authenticated;
drop policy if exists "Public can read active hero banners" on public.crtv_hero_banners;
create policy "Public can read active hero banners"
on public.crtv_hero_banners for select to anon, authenticated
using (is_active = true and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at > now()));
drop policy if exists "Network admins manage hero banners" on public.crtv_hero_banners;
create policy "Network admins manage hero banners"
on public.crtv_hero_banners for all to authenticated
using ((select auth.jwt() -> 'app_metadata' ->> 'role') in ('network_admin','network_owner'))
with check ((select auth.jwt() -> 'app_metadata' ->> 'role') in ('network_admin','network_owner'));
create index if not exists crtv_hero_banners_public_order_idx on public.crtv_hero_banners (display_order, created_at) where is_active = true;
