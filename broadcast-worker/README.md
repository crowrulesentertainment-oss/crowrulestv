# CrowRules TV 3.0 Broadcast Worker

This is the private, always-on playout worker. It is not deployed to GitHub Pages and must never run in the browser.

## Current engine behavior

- Polls active channel schedules every 10 seconds (configurable).
- Selects the highest-priority currently scheduled item per channel.
- Starts independent FFmpeg outputs for YouTube Live RTMP and HLS.
- Publishes HLS segments and the live manifest to Cloudflare R2 using the S3-compatible API.
- Reports worker heartbeats, channel state, output process health, and errors to `crtv_broadcast_state` / `crtv_broadcast_events`.
- Uses a configured fallback source when no schedule item is active and fallback is enabled.

## Required Render environment variables

Set these directly in Render. Never paste secrets into GitHub or chat.

| Variable | Purpose |
|---|---|
| `SUPABASE_URL` | CrowRules TV's dedicated Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only Supabase service-role key |
| `R2_ACCOUNT_ID` | Cloudflare account ID |
| `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` | R2 S3 credentials |
| `R2_BUCKET` | Private bucket name |
| `R2_PUBLIC_BASE_URL` | Public R2 custom-domain/base URL for HLS playback |
| `YOUTUBE_STREAM_KEY_<CHANNEL>` | Authorized YouTube Live key for each of six channels |

Create one R2 bucket and a public custom domain for HLS delivery. Use a dedicated R2 access key scoped to this bucket with object read/write permissions. Keep the bucket private until its public custom domain and access policy are configured correctly; do not expose the S3 API credentials.

## Channel keys

- `YOUTUBE_STREAM_KEY_TACOMA_NIGHTS`
- `YOUTUBE_STREAM_KEY_BACK_DECK_LIVE`
- `YOUTUBE_STREAM_KEY_CROWRULES_ORIGINALS`
- `YOUTUBE_STREAM_KEY_COMMUNITY_253`
- `YOUTUBE_STREAM_KEY_SPORTS_BEYOND`
- `YOUTUBE_STREAM_KEY_PNW_EXPLORER`

Create/authorize each stream in YouTube Studio > Go Live and add its stream key directly as a secret environment variable in Render. Keys are never read by browser code or written to Supabase.

## Supported playout source types

For safety and reliability, this first engine version accepts authorized HTTPS `direct_media` and `live_input` URLs. YouTube video IDs and playlist IDs are rejected as ingest sources; a YouTube embed/playlist is not a lawful or dependable FFmpeg playout source. Use media you own or are licensed to rebroadcast, or an authorized live contribution feed.

## Deployment

The repository's root `render.yaml` defines a Render Background Worker. Review the resource plan and costs before approving its creation. Add all required environment values in Render before starting the worker. The worker cannot transmit until the database migration is applied, each active channel has a scheduled/fallback source, each channel has an authorized YouTube Live key, and R2 is configured.

## Important production hardening

This is the first operational engine foundation, not a guarantee of broadcast availability. Before public 24/7 operation, add stream-level probes against YouTube ingest and the public HLS URL, restart/backoff supervision, schedule preflight validation, R2 stale-object cleanup, multi-worker leader election, and a viewer player that consumes the HLS manifest. Use one worker instance until distributed leader election is implemented.
