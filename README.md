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

## CrowRules TV 3.0 Broadcast Control Plane\n- New migration `supabase/migrations/20261221_broadcast_control_plane.sql` adds per-channel broadcast state, worker heartbeats, stream-check fields, fallback source configuration, and an administrator-visible event log.\n- Network Mission Control displays worker heartbeat age, reported channel state, stream-check result, and last reported error. A missing or stale heartbeat is shown as offline/stale rather than incorrectly marked on air.\n- Apply the 3.0 migration after `supabase/schema.sql`. The migration intentionally creates no browser write policy for telemetry; a private server-side worker must write using a server-only service-role credential.\n- This is the control-plane foundation, not yet a live playout engine. Automated source decoding, transitions, fallback switching, and continuous RTMP/HLS output require a deployed always-on worker plus a chosen streaming destination and source rights. Never put the service-role key or stream-ingest credentials in GitHub Pages.\n\n## Current limitations
- The six channels are channel destinations, not six independent always-on broadcasts.
- Playlist IDs are intentionally blank until verified playlist sources are assigned.
- The guide displays starter programming blocks; full schedule-driven EPG rendering is the next integration step.
- Mission Control requires a configured Supabase project and an administrator account.
- Image artwork is loaded from Unsplash URLs and requires an internet connection.
- No account is required to watch.

## Next stage: real 24/7 playout
A real linear channel needs a continuously running playout process, media-rights checks, schedule automation, stream monitoring, and a live stream output. The website is designed to switch from playlist embeds to continuous channel stream URLs without changing the viewer experience.

Brand: **CrowRules TV** · **One company. One universe.**
