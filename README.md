# CrowRules TV — Streaming Network

A responsive, playlist-first streaming network for Tacoma, the 253, South Sound and the Pacific Northwest. Built with HTML, CSS and vanilla JavaScript for GitHub Pages.

## Included
- CrowRules TV homepage with cinematic regional imagery
- Six channel destinations: Tacoma Nights, Back Deck Live, CrowRules Originals, Community 253, Sports & Beyond, PNW Explorer
- YouTube playlist/video embeds using the privacy-enhanced YouTube player domain
- Live TV channel directory, channel player, channel guide and On Demand page
- Separate Network Mission Control with Supabase email/password authentication
- Channel metadata and playlist source management
- Basic programming schedule management
- Supabase schema with Row Level Security policies

## Publish
The repository is configured for a static GitHub Pages site. Once GitHub Pages is enabled for the `main` branch, the site is available at:

`https://crowrulesentertainment-oss.github.io/crowrulestv/`

## Connect YouTube playlists
Open `assets/js/catalog.js` or, after Supabase setup, use Network Mission Control to set the YouTube playlist ID for each channel. Enter the playlist ID only (not the full URL). The player uses:

`https://www.youtube-nocookie.com/embed/videoseries?list=PLAYLIST_ID`

A playlist embed plays the playlist sequence; it is not a guaranteed linear 24/7 broadcast. For continuous channels, add a playout service that schedules and loops authorized videos and feeds a continuous YouTube Live or compatible stream.

## Supabase setup
1. Choose/create a dedicated CrowRules TV Supabase project.
2. Open the SQL Editor and run `supabase/schema.sql`.
3. Paste the project URL and publishable (or legacy anon) key into `assets/js/supabase-config.js`.
4. In Supabase Authentication, create an administrator account.
5. In the user's trusted `app_metadata`, set `role` to `network_owner` or `network_admin`. Do not use editable `user_metadata` for authorization.
6. Open `admin/index.html` and sign in.

Only the public publishable/anon key belongs in the browser. Never expose a service-role or secret key. RLS permits public read access to active channels and published programs; writes require the trusted app_metadata role claim.

## CrowRules TV 2.0 Broadcast Operations
- Full-screen player mode and channel-number jump control.
- Schedule-driven Now & Next EPG cards using published Supabase program times.
- Administrator-managed channel logos, featured channel spotlight, and optional direct HTTPS stream sources.
- Continue Watching resume position for direct HTML5 video streams where the browser exposes playback time. YouTube embeds do not expose reliable episode progress to this site.
- Supabase playout schedule table (`crtv_playout_schedule`) is the queue foundation for a future always-on playout worker.

To activate the 2.0 database fields, re-run the updated `supabase/schema.sql` in the Supabase SQL Editor. Add logo URLs, mark featured channels, and optionally provide a direct HTTPS media stream URL in Mission Control. Direct streams must be media files or browser-compatible stream URLs and must permit playback from this site.

## CrowRules TV 3.0 Broadcast Network — R2 + YouTube Live

- A private Render Background Worker now provides the first playout-engine implementation in `broadcast-worker/`.
- Each active channel can run one scheduled authorized HTTPS media/live-input source to two independent outputs: YouTube Live RTMP and HLS packaged to Cloudflare R2.
- The worker polls `crtv_playout_schedule`, chooses the highest-priority currently active item, applies configured channel fallback sources, and reports heartbeats/output process health to the broadcast control-plane tables.
- The viewer app reads public broadcast state and plays the channel's R2 HLS manifest with HLS.js (or native HLS where supported).
- Apply `supabase/migrations/20261221_broadcast_control_plane.sql` and then `supabase/migrations/20261221_private_broadcast_sources.sql` after `supabase/schema.sql`. The second migration moves fallback URLs into a private table, removes anonymous access to playout source URLs, and restricts anonymous channel reads to viewer-safe columns. Then configure the private worker environment variables listed in `broadcast-worker/README.md`.
- Root `render.yaml` defines a Render Background Worker. It has not been deployed. Review its resource plan and costs before approving creation.
- Each channel needs its own authorized YouTube Live stream key. Add the six `YOUTUBE_STREAM_KEY_*` values directly in Render's secret environment settings. Never paste keys into chat, GitHub, browser code, or Supabase.
- R2 needs a bucket, scoped S3 access key, and public custom domain/base URL. The worker uploads HLS segments and a short-cache manifest under `channels/<channel-id>/`, avoids re-uploading already-published segments, and checks the public manifest plus one segment before marking R2 playback healthy. Configure the R2 bucket CORS policy for `https://crowrulesentertainment-oss.github.io`; see `broadcast-worker/README.md`.
- This first engine accepts authorized HTTPS `direct_media` and `live_input` URLs only. YouTube video/playlist IDs are not treated as downloadable ingest sources. Use content you own or are licensed to rebroadcast.
- Mission Control now exposes per-channel fallback settings, YouTube-key presence (never the key itself), separate R2 delivery checks, and output details. YouTube process status is not the same as a confirmed public YouTube Live event.\n- This is an initial operational foundation, not proof of an active broadcast. Actual transmission requires the migration, correct Render secrets, six YouTube stream keys, R2 configuration, valid scheduled/fallback media sources, and a reviewed deployment.

## Current limitations
- The six channels are channel destinations, not six independent always-on broadcasts.
- Playlist IDs are intentionally blank until verified playlist sources are assigned.
- The guide displays starter programming blocks; full schedule-driven EPG rendering is the next integration step.
- Mission Control requires a configured Supabase project and an administrator account.
- Image artwork is loaded from Unsplash URLs and requires an internet connection.
- No account is required to watch.

## Next stage: real 24/7 playout
A real linear channel needs a continuously running playout process, media-rights checks, schedule automation, stream monitoring, and a live stream output. The website is designed to switch from playlist embeds to continuous channel stream URLs without changing the viewer experience.

Brand: **CrowRules TV** · **One company. One universe.**

## Free CrowRules TV membership

The viewer site now includes a free CROW account experience at `membership.html`. Visitors can continue watching public channels without signing in. Members can sign up/sign in with Supabase Auth, receive the site-scoped free CROW membership, edit their member profile, save channels to My List, and see channel visits in their watch history.

- Apply `supabase/migrations/20261222_crowrules_tv_membership.sql` to the shared CrowRules Supabase project if it has not already been applied.
- The migration scopes the free plan and subscriptions to `site_key='tv'`; it does not disable or change shared plans used by other CrowRules divisions.
- Member profile, subscription, favorites, and watch-history access is protected by Row Level Security. The enrollment RPC is executable only by authenticated users.
- The browser uses only the existing Supabase publishable key in `assets/js/supabase-config.js`. Never expose a service-role or secret key.
- Set Supabase Auth Site URL to `https://crowrulesentertainment-oss.github.io/crowrulestv/` and add both `https://crowrulesentertainment-oss.github.io/crowrulestv/` and `https://crowrulesentertainment-oss.github.io/crowrulestv/membership.html` to the Redirect URLs allowlist. The membership flow now sends confirmation links back to `membership.html`.
- Paid membership and checkout are intentionally not enabled for CrowRules TV yet.
