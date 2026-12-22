-- Existing channel hero slides are now managed as banner records.
alter table public.crtv_hero_banners add column if not exists channel_id text references public.crtv_channels(id) on delete cascade;
create unique index if not exists crtv_hero_banners_channel_unique on public.crtv_hero_banners(channel_id) where channel_id is not null;
insert into public.crtv_hero_banners(channel_id,eyebrow,title,description,image_url,cta_label,cta_url,display_order,is_active)
select c.id,'THE NORTHWEST, ON YOUR SCREEN · CHANNEL '||lpad(c.channel_number::text,3,'0')||' · '||coalesce(c.genre,'PROGRAMMING'),c.name,coalesce(nullif(c.description,''),'Watch on CrowRules TV.'),
case c.id
when 'tacoma-nights' then 'https://images.unsplash.com/photo-1519608487953-e999c86e7455?auto=format&fit=crop&w=1400&q=85'
when 'back-deck-live' then 'https://images.unsplash.com/photo-1492684223066-81342ee5ff30?auto=format&fit=crop&w=1400&q=85'
when 'crowrules-originals' then 'https://images.unsplash.com/photo-1485846234645-a62644f84728?auto=format&fit=crop&w=1400&q=85'
when 'community-253' then 'https://images.unsplash.com/photo-1511632765486-a01980e01a18?auto=format&fit=crop&w=1400&q=85'
when 'sports-beyond' then 'https://images.unsplash.com/photo-1461896836934-ffe607ba8211?auto=format&fit=crop&w=1400&q=85'
else coalesce(nullif(c.artwork_url,''),'https://images.unsplash.com/photo-1519608487953-e999c86e7455?auto=format&fit=crop&w=1400&q=85') end,
'WATCH CHANNEL','https://crowrulesentertainment-oss.github.io/crowrulestv/channel.html?id='||c.id,c.sort_order,c.is_active
from public.crtv_channels c where c.is_active=true
on conflict (channel_id) where channel_id is not null do nothing;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('crtv-hero-assets','crtv-hero-assets',true,26214400,array['image/jpeg','image/png','image/webp','image/gif','image/avif','image/svg+xml'])
on conflict(id) do update set public=true,file_size_limit=26214400,allowed_mime_types=excluded.allowed_mime_types;
drop policy if exists "Public can view CrowRules TV hero assets" on storage.objects;
create policy "Public can view CrowRules TV hero assets" on storage.objects for select to anon,authenticated using(bucket_id='crtv-hero-assets');
drop policy if exists "Network admins upload CrowRules TV hero assets" on storage.objects;
create policy "Network admins upload CrowRules TV hero assets" on storage.objects for insert to authenticated with check(bucket_id='crtv-hero-assets' and (select auth.jwt()->'app_metadata'->>'role') in ('network_admin','network_owner'));
drop policy if exists "Network admins update CrowRules TV hero assets" on storage.objects;
create policy "Network admins update CrowRules TV hero assets" on storage.objects for update to authenticated using(bucket_id='crtv-hero-assets' and (select auth.jwt()->'app_metadata'->>'role') in ('network_admin','network_owner')) with check(bucket_id='crtv-hero-assets' and (select auth.jwt()->'app_metadata'->>'role') in ('network_admin','network_owner'));
drop policy if exists "Network admins delete CrowRules TV hero assets" on storage.objects;
create policy "Network admins delete CrowRules TV hero assets" on storage.objects for delete to authenticated using(bucket_id='crtv-hero-assets' and (select auth.jwt()->'app_metadata'->>'role') in ('network_admin','network_owner'));
