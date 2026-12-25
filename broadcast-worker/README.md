# CrowRules TV 3.4 Broadcast Worker

This is the private, always-on playout worker. It is not deployed to GitHub Pages and must never run in the browser.

## Current engine behavior

- Polls active channel schedules every 10 seconds (configurable).
- Selects the highest-priority currently scheduled item per channel.
- Starts independent FFmpeg outputs for YouTube Live RTMP and HLS; scheduled direct-media files loop for the full scheduled block.
- Publishes HLS segments and the live manifest to Cloudflare R2 using the S3-compatible API.
- Reports worker heartbeats, channel state, output process health, and errors to `crtv_broadcast_state` / `crtv_broadcast_events`.
- Updates per-output readiness diagnostics for YouTube Live, Website HLS, Cloudflare R2, and assigned YouTube playlists in `crtv_output_readiness`.
- Applies per-channel exponential retry backoff after sync/launch failures (10 seconds increasing to a five-minute cap) so a broken channel does not trigger a tight restart loop. FFmpeg spawn errors are logged with output identity.
- Mission Control shows the latest network event timeline and the latest 24-hour preflight findings.
- Verifies the public R2 HLS manifest and a referenced segment before marking the website output healthy. The YouTube indicator confirms the FFmpeg RTMP process is running, not YouTube Studio's viewer-facing live status. Direct-media files loop during their scheduled window; live-input feeds are not looped.
- Uses the private `crtv_channel_fallbacks` table for configured backup sources when a schedule gap exists or a scheduled source fails.
- When a scheduled episode fails, switches to the configured fallback, retries the original scheduled source every 60 seconds, and returns to primary programming after both FFmpeg outputs start. If fallback output exits, it is restarted with a 30-second backoff.
- Records fallback start/restart, primary recovery attempt, and primary recovery failure events in `crtv_broadcast_events`.
- Waits for both FFmpeg processes to emit their `spawn` event before recording a launch as started; immediate spawn failures are handled without waiting for the next schedule poll.
- Primary recovery confirms process startup and then continues the existing public R2 HLS manifest/segment probes. It does not claim YouTube Studio ingest acceptance.
- Runs a 24-hour schedule preflight every five minutes, checking source types/HTTPS URLs, schedule overlaps, YouTube key configuration, and fallback readiness. Changes in findings are written to the broadcast event log.
- Reports YouTube process state separately from HLS process, R2 manifest, and R2 segment reachability. A running RTMP process is not proof that YouTube has accepted the stream.
- Direct-media assets loop for the duration of their scheduled window; live-input feeds are passed through without file looping.
- Schedule recurrence (`repeat_rule`) is not executed yet; create explicit dated schedule entries for each playout window.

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

Create one R2 bucket and a public custom domain for HLS delivery. Use a dedicated R2 access key scoped to this bucket with object read/write permissions. Keep the S3 API credentials private. Set the public custom domain in `R2_PUBLIC_BASE_URL` without a trailing slash.

### R2 CORS policy for the GitHub Pages player

Configure the bucket's CORS policy to allow browser playback from the CrowRules TV Pages origin. Example:

```json
[
  {
    "AllowedOrigins": ["https://crowrulesentertainment-oss.github.io"],
    "AllowedMethods": ["GET", "HEAD"],
    "AllowedHeaders": ["Range", "Content-Type"],
    "ExposeHeaders": ["Content-Length", "Content-Range", "Accept-Ranges", "ETag"],
    "MaxAgeSeconds": 3600
  }
]
```

The public custom domain must serve the HLS manifest and its referenced media segments. The worker now uploads new segments once, publishes the refreshed manifest after the segments, and probes the public manifest plus one segment before reporting the website output healthy. Configure an R2 lifecycle rule to expire old objects under `channels/*/` after a retention window you choose; each playout session uses unique segment names, so old session segments otherwise accumulate.

## Channel keys

- `YOUTUBE_STREAM_KEY_TACOMA_NIGHTS`
- `YOUTUBE_STREAM_KEY_BACK_DECK_LIVE`
- `YOUTUBE_STREAM_KEY_CROWRULES_ORIGINALS`
- `YOUTUBE_STREAM_KEY_COMMUNITY_253`
- `YOUTUBE_STREAM_KEY_SPORTS_BEYOND`
- `YOUTUBE_STREAM_KEY_PNW_EXPLORER`

Create/authorize each stream in YouTube Studio > Go Live and add its stream key directly as a secret environment variable in Render. Keys are never read by browser code or written to Supabase.

## YouTube playlist support

Channels can have multiple YouTube playlists assigned in Mission Control. The public channel player now randomly selects one of the assigned playlists when a viewer opens a channel (unless a currently scheduled individual episode takes precedence). The playlist itself plays through YouTube’s official embedded player. Mission Control reports playlist assignment separately from RTMP/HLS outputs.

Important: a YouTube playlist embed is browser playback, not an FFmpeg ingest source. This worker does not download, extract, or rebroadcast playlist videos into a YouTube Live RTMP stream or HLS output. For continuous RTMP/HLS playout, use authorized HTTPS `direct_media` or `live_input` sources for content you own or are licensed to rebroadcast. YouTube playlist embeds remain on YouTube’s player and are not represented as an independently verified broadcast output.

## Supported playout source types

The broadcast worker accepts authorized HTTPS `direct_media` and `live_input` URLs for RTMP/HLS processing. A playlist can be assigned for the public web player, but it cannot be used as a worker ingest URL.

## Deployment

The repository's root `render.yaml` defines a Render Background Worker. Review the resource plan and costs before approving its creation. Add all required environment values in Render before starting the worker. The worker cannot transmit until the database migration is applied, each active channel has a scheduled/fallback source, each channel has an authorized YouTube Live key, and R2 is configured.

## Important production hardening

This is an operational continuity foundation, not a guarantee of broadcast availability. YouTube RTMP process state does not prove YouTube accepted the stream. The worker verifies its own output processes and public R2 HLS manifest/segment, but YouTube-side ingest acceptance remains unverified. R2 stale-object cleanup, multi-worker leader election, and end-to-end production stream testing are still required before claiming fully autonomous 24/7 service. Use one worker instance until distributed leader election is implemented.

### Community Experience 3.4 deployment status

The worker source and recovery tests are committed, but the connected Render workspace currently has no registered CrowRules TV background-worker service. The `render.yaml` blueprint is the deployment definition; create/adopt the worker in Render and set the required secrets there before the new recovery loop can run. No credentials belong in GitHub. Do not treat the source commit as a live deployment.
