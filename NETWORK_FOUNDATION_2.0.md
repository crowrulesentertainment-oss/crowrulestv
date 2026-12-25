# CrowRules TV Network Foundation 2.0

This repository's Network Foundation is an additive data layer for the next generation of CrowRules TV. It keeps the current broadcast, channel, playlist, schedule, membership, viewer analytics and creator-request workflows intact.

## Apply the database foundation

1. Open the **CrowRules TV Supabase project** configured in `assets/js/supabase-config.js`.
2. Open **SQL Editor**.
3. Run `supabase/migrations/20261224_crtv_network_foundation_v2.sql`.
4. Confirm the migration completes before enabling any new public features.

The migration is additive and re-runnable. It does not drop or rename existing tables, does not alter existing channel or schedule rows, and does not require a service-role key in the browser.

## Shared network data model

- `crtv_network_settings`: network-wide settings and feature flags.
- `crtv_editorial_shelves` + `crtv_editorial_shelf_items`: homepage programming, ordered shelves, scheduled visibility and editorial overrides.
- `crtv_creator_profiles`: approved public creator identity and portfolio records. Creator requests continue to use the existing `crtv_playlist_submissions` workflow.
- `crtv_network_events`: premieres, special broadcasts, community events and awards events.
- `crtv_community_polls` + options + votes: community choice foundation.
- `crtv_crowpass_achievements` + `crtv_member_achievements`: free viewer recognition and achievement ledger.

## Security model

Public visitors can read only published content. Only authenticated users whose trusted `app_metadata.role` is `network_admin` or `network_owner` can manage network records. Individual members can submit and read their own poll votes and read their own CrowPass awards. Vote results are not exposed by a public policy. Do not assign administrative roles through editable `user_metadata`.

## Implementation sequence

1. Apply and verify this schema foundation.
2. Add the Network Foundation overview and editorial manager to Mission Control.
3. Connect creator request approvals to creator profiles.
4. Build public editorial shelves and creator pages.
5. Add trending, voting, CrowPass and event workflows on top of these shared records.

The schema is the foundation only: the migration does not claim that the future management screens or public experiences are already implemented.

## Public Network Experience Integration

The public homepage now reads published Network Headquarters content from the shared Supabase project:

- Published editorial shelves and their visible, currently scheduled items.
- Approved and published creator profiles, including creator subscribe links.
- Raven Spotlight entries, resolved against approved public creator profiles.
- Channel, program and event shelf items resolved to their public destinations.
- Live refresh through Supabase Realtime, with a 30-second polling fallback.

The five public editorial tables are enabled in the `supabase_realtime` publication. Public visibility continues to be controlled by the existing RLS policies; the browser uses only the publishable key.

Mission Control remains the publishing interface. Draft/unpublished shelves, hidden or out-of-window items, and unapproved/unpublished creators are not rendered publicly.

## Discovery Engine 2.0

The public homepage also includes live discovery modules:

- **Most Watched on CrowRules TV** ranks active channels by the existing public channel-view-count RPC. It is explicitly labelled all-time views rather than implying a recent trend window.
- **Watching Now** lists channels with active viewer sessions using the public current-viewers RPC.
- **Recently Visited Channels** uses the existing `crtv-recent` browser-local channel history.
- **Explore by Genre** builds filter tabs from the active channel catalog in Supabase.

The discovery engine reads active channel records and public aggregate RPCs using the browser's publishable key. It refreshes on focus, visibility changes, channel updates, and a 30-second polling interval. No schema changes were required.


## Community Experience 2.0

Implemented as an additive layer on the existing CROW free membership and Network Foundation community tables.

### Member-facing experience
- Homepage community poll module displays the current published/open poll and its answer options.
- Voting requires an authenticated free CROW member; signed-out visitors are directed to Membership.
- One vote per member per poll is enforced by a database unique index.
- Public poll results are served from `crtv_community_poll_totals`, an aggregate-only table. Individual vote rows and voter identities are not exposed to anonymous visitors.
- Live results can be hidden until a poll closes using `show_results_before_close`.
- Membership dashboard displays a member's earned CrowPass badges and points.
- New free membership profiles automatically receive First Look; the first successful poll vote automatically awards Community Voice.
- Members who opt into a public profile can display CrowPass points and earned badges on their public profile. Private profiles remain excluded from the public recognition view.
- CrowPass is a free recognition system, not a paid tier or purchasable points system.

### Mission Control
- Community & CrowPass Manager is available in the existing administrator dashboard.
- Create and publish polls with 2–12 unique options, start/end times, and optional live results. Scheduled polls become visible and voteable automatically when their start time arrives; the database enforces the active window.
- Open or close voting and delete polls.
- Grant any active CrowPass achievement to a member using their Supabase Auth user UUID.
- Achievement catalogue includes First Look, Channel Explorer, Community Voice, Founding CROW, Raven Regular and Network Neighbor.

### Security / database
- Existing poll, option, vote, achievement and member-award tables are reused.
- `crtv_community_poll_totals` stores only poll/option totals; RLS permits reads only for published open polls with live results enabled, or closed polls.
- Vote table is not readable by anonymous visitors. The one-vote unique index prevents repeat ballots.
- The totals and first-vote award triggers use narrowly-scoped SECURITY DEFINER functions with fixed empty search paths and revoked direct execution from public/client roles; callers cannot invoke these functions as RPCs.
- Public visitors can read only active achievement definitions. Member awards remain private to the member and network administrators.
- Admin writes continue to require trusted `app_metadata.role` values `network_admin` or `network_owner`.
- No service-role key is added to browser code.

### Files
- `assets/js/community-experience.js`
- `assets/js/community-admin.js`
- `assets/js/public-profiles.js` (public badge display)
- `supabase/migrations/20261224_crtv_community_experience_2_0.sql`

The migration was applied to the CrowRules TV Supabase project. Database checks confirmed the aggregate table, one-vote index, totals trigger and six active starter achievements. The public/member/admin browser flows have been committed but still require a signed-in browser walkthrough with a test member and network administrator.
