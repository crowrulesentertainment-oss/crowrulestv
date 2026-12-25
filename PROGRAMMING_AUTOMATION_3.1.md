# CrowRules TV — Community Experience 3.1

## Creator Broadcast & Programming Automation

Community Experience 3.1 connects approved creator episode submissions to CrowRules TV's existing program guide.

### Capabilities

- **Programming queue:** Network admins can queue approved, published, QC-passed submissions against active channels with a start time and runtime.
- **Existing TV Guide:** The scheduler publishes approved queue items into `crtv_programs`, the existing EPG source. It does not create a parallel guide or duplicate playout queue.
- **Recurring series:** Admins can define a weekly series slot with channel, local time, IANA timezone, runtime and episode rotation mode.
- **Episode rotation:** Sequential ordering uses oldest eligible submission first; shuffle randomizes selection; round-robin avoids choosing the same submitting creator twice in succession when other creators have eligible episodes.
- **Conflict protection:** Past-due queue entries and overlapping published programs are marked `conflict` for manual review; no overlapping program is silently published.
- **Broadcast notifications:** Creators receive in-app notifications when an episode is scheduled and again within 24 hours of airtime. The existing member notification center displays these notices.
- **Public programming calendar:** `programming.html` reads the curated `crtv_public_programming_calendar` view and filters by active channel.

### Database objects

- `crtv_programming_queue`
- `crtv_series_schedules`
- `crtv_public_programming_calendar` (curated view)
- `private.crtv_process_programming_queue()`
- Cron job `crtv-programming-queue-15m`

### Security and operations

- RLS is enabled on both new tables.
- Network admin/owner roles manage queue and recurring schedules.
- Public consumers use the curated invoker view; the underlying queue grants anonymous users only non-identifying schedule columns, and RLS limits rows to scheduled/aired items.
- Authenticated queue readers receive only the columns needed by the admin workspace; the creator/admin user ID field is not exposed through that grant.
- The private scheduler function is not executable by anon or authenticated users; the database cron job runs it.
- Existing channel playlist rotation settings and the existing channel playlist playback order remain the playlist-level rotation mechanism. This milestone adds episode-level rotation for recurring series.

### Important boundaries

- Automatic recurring schedules consume episodes that are already approved and have passed QC; they do not approve content.
- The scheduling worker creates YouTube-backed EPG entries in `crtv_programs`; it does not ingest direct media or replace the private playout worker.
- Notifications are in-app only. No external email or SMS delivery is configured.
- Queue conflicts require a network admin to adjust the time/channel and re-queue the episode.
- No real submissions or series schedules were available during verification, so the worker's dry run returned zero generated slots, scheduled episodes and conflicts.

### Public and admin entry points

- Public calendar: https://crowrulesentertainment-oss.github.io/crowrulestv/programming.html
- Channel guide: https://crowrulesentertainment-oss.github.io/crowrulestv/guide.html
- Membership dashboard: https://crowrulesentertainment-oss.github.io/crowrulestv/membership.html
- Mission Control: https://crowrulesentertainment-oss.github.io/crowrulestv/admin/
