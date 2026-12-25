# CrowRules TV — Community Experience 3.2
## Intelligent Network Programming

Community Experience 3.2 adds a rules-based programming intelligence layer on top of the 3.1 queue and existing electronic program guide.

### Mission Control
- Channel-specific strategy settings: weekly airtime target, prime-time window, playlist/episode rotation mode, promotion enablement, and balancing weight.
- Audience insights by channel: recorded all-time channel views, member visits in the last 30 days, current live viewers, upcoming programs in the next seven days, scheduled hours, open hourly slots, and an audience score.
- Recommendation review queue with promote-premiere, fill-schedule-gap, balance-schedule, and rotation-review recommendation types.
- Admin actions to publish a premiere promotion, apply a recommended channel rotation, or dismiss a suggestion.

### Audience score
The deterministic score is normalized across the active network:
- 70% recorded channel views (all-time totals)
- 20% member channel visits during the last 30 days
- 10% current viewers (recent active heartbeat sessions)

Signal labels are conservative: strong requires at least 10 recent member visits or 100 recorded views; moderate requires at least 3 recent visits or 25 recorded views; otherwise the signal is limited. The UI shows the signal label so low-volume data is not mistaken for a reliable trend.

### Schedule intelligence
- Scans 168 hourly windows over the next seven days for each active channel.
- Calculates scheduled airtime against each channel's configurable weekly target.
- Recommends gap filling or schedule balancing only when there are uncovered hourly slots.
- Does not silently move, delete, or replace any existing published program.
- Prime-time windows influence premiere recommendation ranking.

### Premiere promotion
- The engine suggests up to two upcoming premieres per channel within the next seven days.
- Network admins approve promotion from Mission Control.
- Approved promotions appear on the public CrowRules TV homepage and programming calendar while their publication window is active.
- Public users see only published promotion fields; recommendation evidence and internal audience insights remain admin-only.

### Rotation
- Channel-specific rotation is configured in Mission Control.
- Saving a channel strategy updates the existing `crtv_channels.playlist_rotation_mode` field, preserving the existing player/playlist architecture.
- A rotation review recommendation can be applied by a network admin; the engine does not silently change a channel's rotation.

### Database objects
- `crtv_channel_programming_strategy`
- `crtv_channel_programming_insights`
- `crtv_programming_recommendations`
- `crtv_premiere_promotions`
- `private.crtv_refresh_intelligent_programming()`
- `public.crtv_admin_refresh_intelligent_programming()`
- Cron job `crtv-intelligent-programming-6h`

All four new public tables have RLS enabled. Strategy, insights and recommendations are admin-only. Premiere promotions are public-readable only when published and inside their visibility window. The refresh function is private; the public admin RPC is security-invoker and checks the trusted app-metadata network role before invoking the guarded private worker.

### Initial live-data audit
At the initial refresh:
- Six active channels were analyzed.
- Twelve premiere-promotion recommendations and one rotation review were generated.
- No hourly schedule gaps were found in the next seven days; each active channel had 168 scheduled hours in that window.
- The strongest recorded-view signals were Back Deck Live and Tacoma Nights; lower-volume channels are explicitly labeled limited.
- Member channel-visit counts were sparse, so visit-derived trends should be treated cautiously.

### Boundaries
- This is a transparent rules-based recommendation engine, not a machine-learning model.
- Recommendations require a network admin's approval.
- Schedule balancing is advisory; existing published schedules are not automatically rewritten.
- Premiere promotions are in-app/web only; no email, SMS, or push delivery is configured.
- No live browser end-to-end test or GitHub Pages deployment verification has been completed.

### Entry points
- Homepage: https://crowrulesentertainment-oss.github.io/crowrulestv/
- Programming calendar: https://crowrulesentertainment-oss.github.io/crowrulestv/programming.html
- Mission Control: https://crowrulesentertainment-oss.github.io/crowrulestv/admin/
