create table if not exists public.crtv_output_readiness (
  id uuid primary key default gen_random_uuid(),
  channel_id text not null references public.crtv_channels(id) on delete cascade,
  output_type text not null check (output_type in ('youtube_live','website_hls','cloudflare_r2')),
  readiness_status text not null default 'not_configured' check (readiness_status in ('not_configured','awaiting_credentials','ready_to_start','starting','live','degraded','offline','error')),
  diagnostic_message text not null default 'Output has not been configured.',
  checked_at timestamptz,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  unique(channel_id,output_type)
);
alter table public.crtv_output_readiness enable row level security;
revoke all on public.crtv_output_readiness from anon;
grant select,insert,update on public.crtv_output_readiness to authenticated;
drop policy if exists "Network admins can read output readiness" on public.crtv_output_readiness;
create policy "Network admins can read output readiness" on public.crtv_output_readiness for select to authenticated
using ((auth.jwt()->'app_metadata'->>'role') in ('network_admin','network_owner'));
drop policy if exists "Network admins can insert output readiness" on public.crtv_output_readiness;
create policy "Network admins can insert output readiness" on public.crtv_output_readiness for insert to authenticated
with check ((auth.jwt()->'app_metadata'->>'role') in ('network_admin','network_owner') and (updated_by is null or updated_by=(select auth.uid())));
drop policy if exists "Network admins can update output readiness" on public.crtv_output_readiness;
create policy "Network admins can update output readiness" on public.crtv_output_readiness for update to authenticated
using ((auth.jwt()->'app_metadata'->>'role') in ('network_admin','network_owner'))
with check ((auth.jwt()->'app_metadata'->>'role') in ('network_admin','network_owner') and (updated_by is null or updated_by=(select auth.uid())));
insert into public.crtv_output_readiness(channel_id,output_type,readiness_status,diagnostic_message)
select c.id,o.output_type,'not_configured',
case o.output_type when 'youtube_live' then 'No YouTube Live output configuration has been reported. Add the channel stream key privately to the broadcast worker.'
when 'website_hls' then 'The HLS packaging and publishing process has not reported a successful start.'
else 'Cloudflare R2 credentials and bucket connectivity have not been verified by the worker.' end
from public.crtv_channels c cross join (values ('youtube_live'),('website_hls'),('cloudflare_r2')) o(output_type)
on conflict(channel_id,output_type) do nothing;
