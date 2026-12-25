# Community Experience 3.3 — Autonomous Broadcast Continuity & Network Operations

## Mission Control

The Broadcast Continuity console is loaded in \`admin/index.html\` through \`assets/js/broadcast-continuity-admin.js\` and styled by \`assets/css/broadcast-continuity.css\`.

It provides:
- Network-wide channel health cards using the existing \`crtv_broadcast_state\` heartbeat and stream-check fields.
- Recent health sample review from \`crtv_broadcast_health_samples\`.
- Per-channel HTTPS fallback source configuration using \`crtv_channel_fallbacks\`.
- Open incident review and status updates using \`crtv_incidents\`.
- Overlap detection for enabled upcoming \`crtv_playout_schedule\` entries.

## Existing automation reused

- \`crtv-automated-incident-monitor\` runs every minute and calls \`public.crtv_scan_broadcast_incidents()\`.
- The incident scanner opens incidents for stale or unhealthy active broadcasts and automatically resolves eligible incidents after a fresh healthy heartbeat.
- Existing RLS restricts health samples, incident management, and fallback configuration to \`network_admin\` / \`network_owner\`. Public broadcast-state access remains read-only.
- Existing playout queue and TV Guide are not replaced.

## Operational boundaries

The console configures fallback URLs and exposes channel health; it does not itself run a media relay or prove that an upstream source is playable. Actual automatic failover and playlist recovery require the playout worker to consume the fallback configuration, test the source, switch playback, and report the new state/heartbeat. The existing repository search did not establish that the current worker consumes \`crtv_channel_fallbacks\`, so this release does not claim automatic failover is complete.

Schedule overlap detection is advisory. It identifies conflicting enabled playout entries but does not silently delete, disable, or move a program. Operators resolve conflicts in the existing playout schedule.

## Verification

- New Mission Control JavaScript passed a syntax parse check.
- Existing tables retain RLS; fallback and incident writes are covered by admin-only policies.
- The existing one-minute incident-monitor cron job is active.
- No new database tables or schema changes were needed.
- Live signed-in browser testing and GitHub Pages deployment verification remain outstanding.
