-- Initialize telemetry rows for every configured CrowRules TV channel.
-- These rows explicitly start offline until a private worker reports a heartbeat.
insert into public.crtv_broadcast_state (channel_id, status, stream_ok, updated_at)
select id, 'offline', null, now()
from public.crtv_channels
on conflict (channel_id) do nothing;
