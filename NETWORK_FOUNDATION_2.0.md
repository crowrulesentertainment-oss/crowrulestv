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


## Community Experience 2.1 — Activity, Levels & Leaderboard

Community Experience 2.1 extends the free CrowPass system with automatic level calculations, measurable participation progress, a public activity feed and an opt-in leaderboard.

### CrowPass levels
- Hatchling: 0–99 points
- Scout: 100–249 points
- Pathfinder: 250–499 points
- Sentinel: 500–999 points
- Legend: 1,000+ points
- Level progress is calculated from active earned achievements and refreshed automatically when awards change.

### Achievement progress
- Channel Explorer tracks distinct channels visited while signed in; three unique channel visits automatically award the achievement.
- Community Voice tracks poll votes and is awarded on the first vote.
- First Look is awarded when the free membership profile is created.
- Other recognition awards remain network-admin granted.
- Membership dashboard shows points, current level, progress to the next level, badge completion and recent personal activity.

### Public community
- Homepage displays the top ten opt-in CrowPass members and the latest community activity.
- Public member profiles display CrowPass points, level and earned badges.
- The public leaderboard and activity feed contain only display name, username, level/points or a generic activity label; they do not expose Auth UUIDs, vote choices, private notes or private profile details.
- Public rows are maintained only for members whose profile is public and who have an active CrowRules TV membership.
- Setting a profile private or ending the TV membership removes its public leaderboard row and activity history.
- The member activity feed records achievement awards, poll participation and channel exploration.

### Security and data
- Added `crtv_crowpass_public_leaderboard`, `crtv_member_activity` and `crtv_member_channel_visits`.
- Public leaderboard/activity tables are read-only to public roles and contain only intentionally public fields.
- Channel visit records are readable only by the signed-in member who created them; client inserts must match `auth.uid()`.
- Internal member mapping and trigger functions live in the non-exposed `private` schema; direct execution is revoked from public/client roles.
- Existing profile privacy preference and active TV membership are checked before public rows are created or retained.
- No service-role key is used in browser code.

### Files
- `assets/js/community-experience.js` — homepage feed, member progress, levels and channel exploration.
- `assets/js/public-profiles.js` — public CrowPass level and badge display.
- `channel.html` — loads channel exploration tracking.
- `supabase/migrations/20261224_crtv_community_experience_2_1.sql`

The database objects and triggers were applied and verified. JavaScript syntax checks were performed. A signed-in browser test with multiple public/private test accounts is still required to validate the full user experience and privacy toggles end-to-end.

- The earlier public badge-summary view is retired from client access and switched to SECURITY INVOKER; public profile badges now come from the limited opt-in leaderboard table.
- Channel exploration inserts require the caller's own authenticated user ID, an active CrowRules TV membership, and an active channel record.


## Community Experience 2.2 — CrowPass Challenges & Community Awards

Implemented as an additive extension to Community Experience 2.1.

### Member experience
- Active CrowPass challenges appear in the signed-in member's CrowPass dashboard with progress, target count, completion state and end date.
- Challenge progress is generated server-side from eligible member channel visits and community poll votes. Only active/trialing CrowRules TV members accrue challenge progress.
- Challenge rewards can reference an existing CrowPass achievement; reaching the goal automatically grants that badge once.
- The homepage displays an open Community Awards voting season, nominee choices by category and the member's recorded vote state.
- Members can cast one vote per category per award season. A vote cannot be changed or withdrawn through the public client.
- After voting closes, the homepage can display aggregate winners and vote totals. Public results expose category totals only; raw award-vote rows and voter IDs are not publicly selectable.

### Mission Control
- Create/publish one-time, weekly or seasonal challenges; set event type, goal count, date window, season key and optional badge reward.
- Create limited seasonal CrowPass badges with points, icon, season key and availability window.
- Create award seasons, categories and nominees.
- Move award seasons from draft to published, voting open, voting closed and archived. Public voting is only accepted while status is voting_open and the configured voting window is active.

### Database and privacy
- New tables: crtv_crowpass_challenges, crtv_member_challenge_progress, crtv_award_seasons, crtv_award_categories, crtv_award_nominees, crtv_award_votes.
- Added seasonal metadata to crtv_crowpass_achievements.
- Challenge progress is readable only by its owning authenticated member; clients cannot write progress.
- Challenge progress and award votes are generated/validated by database triggers and RLS policies. Award voting requires an active CrowRules TV membership and enforces one vote per category.
- Admin writes require trusted app_metadata.role of network_admin or network_owner.
- Public award results use a narrow aggregate view that exposes only season/category/nominee identifiers and vote totals after voting closes.

### Initial challenge set
- Weekly Channel Explorer: explore three different channels before the end of the current week.
- Weekly Community Voice: cast one community poll vote before the end of the current week.
- Winter Network Explorer: explore five channels during the Winter 2027 window to earn the 75-point Winter Network Explorer badge.

### Verification notes
- Database objects, RLS, grants and launch challenge seed rows were checked after deployment.
- The raw award-vote table is not selectable by anon; member challenge progress is not selectable by anon and is owner-scoped for authenticated members.
- JavaScript syntax checks passed for both Community Experience scripts after the Mission Control repair.
- A full browser walkthrough with multiple member accounts has not been performed. GitHub commits and database changes are complete; GitHub Pages publication and live sign-in/voting flows still need browser verification.


## Community Experience 2.3

- Daily CrowPass streaks track distinct active member participation days from channel exploration and community poll voting. The database stores current and longest streaks; milestone awards unlock at 3, 7 and 30 consecutive days.
- Referral codes are minted only by a private database routine; members can read their own code but cannot choose or overwrite codes. Referral claims require an active CrowRules TV membership, reject self-referrals and duplicate claims, and award the inviting member the Community Builder achievement (100 points).
- The Membership dashboard displays streak status, a personal invite link, qualified referral count and a referral-code claim form. Invite URLs prefill the claim form.
- Annual Community Awards ceremony details are stored with each award season: date/time, time zone, location, optional stream URL, notes and a public visibility toggle. Mission Control can publish ceremony details; the homepage displays published ceremony details.
- Individual streak and referral rows are not publicly readable. Privileged routines are kept in the non-exposed private schema; public RPC wrappers run as invoker.
- Streak day boundaries are UTC. Ceremony display uses the season's configured time zone.

- Daily check-in is a once-per-UTC-day action available to active free TV members; the database rejects duplicate check-ins and the member dashboard reports the current streak.


## Community Experience 2.4

- CrowPass now has a free rewards catalogue and a points ledger. Achievement awards credit points; redemption requests deduct points at submission, and administrators can approve, decline or fulfill requests. Declined requests automatically receive a points refund.
- Members can issue printable recognition certificates for earned CrowPass achievements. Each certificate has a unique verification code; the public verification view exposes only the certificate code, member display-name snapshot, achievement name and issue date. Raw certificate records remain private.
- Active free TV members can give an approved, published creator five appreciation points once per creator per UTC day. Public totals show appreciation points and counts, not member identities.
- Mission Control can create and publish rewards, review redemptions, see the creator appreciation leaderboard, and add/publish Hall of Fame honorees.
- The public homepage displays the Hall of Fame and Creator Appreciation modules when published creators or honorees exist.
- Creator appreciation events, member reward ledger rows, redemptions and certificates have RLS enabled. Privileged RPC implementations live in the non-exposed private schema; public wrappers are security-invoker functions.


## Community Experience 2.5 — CrowPass Social Identity

Community Experience 2.5 adds member-controlled social identity, collectible digital cards, creator supporter clubs and an opt-in public member showcase.

### Member experience
- Members can add a 120-character profile headline, choose Raven Black / Crimson / Gold / Pacific Northwest identity themes, and opt into or out of the CrowPass showcase.
- Members can feature one CrowPass achievement they have actually earned. The database RPC validates ownership before saving the featured badge.
- Collectible digital cards are awarded automatically when matching CrowPass achievements are earned. Starter card designs include First Look, Channel Explorer, Community Voice, Founding Crow, Raven Regular and Network Neighbor. Unowned cards are displayed as locked in the member dashboard.
- Members with an active free CrowRules TV membership can join or leave published creator supporter clubs. Joining does not create a paid tier, payment, or creator subscription.
- Approved and published creator profiles receive a free supporter club automatically; new creator approvals seed a club through a database trigger.
- Public member profiles can show the member's identity theme, headline, collected cards and joined clubs, subject to public profile visibility and active TV membership.
- Homepage Member Showcase includes only members who have opted in to showcase and have a public profile and active CrowRules TV membership.

### Database and privacy
- Added `crtv_member_social_identity`, `crtv_crowpass_card_catalog`, `crtv_member_collectible_cards`, `crtv_creator_supporter_clubs`, and `crtv_creator_club_members`.
- RLS is enabled on all five tables. Client grants are limited to the operations required by the UI.
- Members can only edit their own identity, collect cards from the published catalogue, and join/leave clubs as themselves. Network admins manage club definitions using trusted `app_metadata.role` values.
- Public card and club membership visibility is limited to active members whose profile is public. Private identities remain visible only to their owner.
- Collectible-card awarding uses a narrowly scoped trigger with a fixed empty search path and revoked direct execution.
- No service-role key is used in browser code.

### Files
- `assets/js/social-identity.js`
- `assets/js/social-admin.js` (Mission Control supporter club manager)
- `assets/css/discovery-experience.css`
- `supabase/migrations/20261224_crtv_community_experience_2_5.sql`

The database objects and starter catalogue were applied and verified. Frontend JavaScript syntax and signed-in browser flows still require final validation with a test member and network administrator.


## Community Experience 2.6 — CrowPass Connections & Creator Updates

Community Experience 2.6 adds creator follows, a personalized update feed, creator-owned announcements and Mission Control moderation.

### Member features
- Active free CrowRules TV members can follow or unfollow approved, published creator profiles.
- The membership dashboard shows the member's followed creators and a personal feed of their published updates.
- Follow relationships are private to the member; no public follower graph or member-to-member contact details are exposed.
- Creator updates support a 120-character title, 2,000-character message, optional HTTPS/HTTP link, draft state and publish state.
- Homepage Creator Updates shows recent announcements from approved, published creators and links back to free membership for following.

### Creator publishing
- Only the owner of an approved, published creator profile can create and manage that profile's updates.
- Creators can save drafts or publish immediately from the membership dashboard.
- Network administrators and owners can moderate all updates in Mission Control: publish, pause or delete.

### Database and privacy
- Added `crtv_member_creator_follows` and `crtv_creator_updates`.
- RLS enabled on both tables; direct member follow writes are limited to the signed-in member and active TV membership.
- Public update reads are limited to published posts from approved, published creators.
- Creator draft and edit access is limited to the matching `owner_user_id`; network administration uses trusted `app_metadata.role`.
- Follows are not public. No email addresses, user IDs, or private membership data are displayed.
- Both tables are included in the Realtime publication.

### Files
- `assets/js/connections.js`
- `assets/js/connections-admin.js`
- `supabase/migrations/20261224_crtv_community_experience_2_6.sql`

The database migration has been applied. Frontend syntax checks and signed-in creator/member browser flows remain to be completed.


## Community Experience 2.7 — CrowRules Creator Community Hub

Community Experience 2.7 gives every approved, published creator a public hub with episodes, announcements, community discussions and private engagement analytics.

### Public creator experience
- `creators.html` is the published creator directory.
- `creator.html?slug=<creator-slug>` is the individual creator hub.
- Creator hubs display approved profile details, website and originating YouTube subscription links.
- Episode release cards include episode title/number, optional thumbnail, release time and video/audio URL.
- Creator announcements appear in a separate feed.
- Public page views are deduplicated per browser visitor key, creator and UTC day.

### Creator publishing
- The member dashboard's creator publishing form supports announcement and episode-release types.
- Episode metadata includes episode title, number, URL, thumbnail URL and scheduled/release timestamp.
- Creator owners can see their own engagement metrics in the member dashboard.

### Community discussions
- Active CrowRules TV members can start discussions and comment in open threads.
- Thread authors can delete their own threads/comments.
- Network admins and owners can pin, lock, hide, restore and delete discussions or comments in Mission Control.
- Public discussion cards intentionally display generic member labels rather than exposing account UUIDs or private member details.

### Engagement analytics
- Creator-only aggregate analytics include unique profile views in the last 30 days, total followers, announcements and episodes published in the last 30 days, discussions and comments in the last 30 days.
- Analytics are returned by `crtv_get_creator_engagement(uuid)`; the internal security-definer implementation lives in the non-exposed `private` schema and verifies that the signed-in user owns the requested creator profile.
- No individual follower identities are included in creator analytics.

### Database and security
- Added `crtv_creator_discussions`, `crtv_creator_discussion_comments` and `crtv_creator_page_views`.
- Extended `crtv_creator_updates` with episode metadata and an announcement/episode discriminator.
- RLS is enabled on all new tables. Only active TV members can create discussions/comments; public visitors can read visible discussions/comments and record one page view per browser key per day.
- Creator page view records are insert-only to client roles. Aggregate counts are available only to the owning creator through the checked RPC.
- Discussion moderation uses trusted `app_metadata.role` values `network_admin` and `network_owner`.
- Discussions and comments are included in Supabase Realtime.

### Files
- `creator.html`, `creators.html`
- `assets/js/creator-hub.js`, `assets/js/creators-directory.js`, `assets/js/creator-hub-admin.js`
- `assets/js/connections.js` (episode publishing and creator links)
- `supabase/migrations/20261225060048_crtv_community_experience_2_7_creator_hub.sql`
- `supabase/migrations/20261225060049_crtv_community_experience_2_7_admin_moderation_grants.sql`
- `supabase/migrations/20261225060050_crtv_community_experience_2_7_discussion_author_privacy.sql`

The schema migration was applied to the CrowRules TV Supabase project. JavaScript syntax checks passed. Live signed-in browser testing and GitHub Pages deployment verification remain outstanding.

 
## Community Experience 2.8 — Creator Growth & Collaboration Network

Community Experience 2.8 adds an end-to-end growth and collaboration workflow on top of the approved creator profiles and creator hubs.

### Creator applications
- Active CrowRules TV members can submit creator applications with channel name, channel URL, portfolio URL, bio and an optional introduction.
- Applicants can view only their own application status.
- Mission Control can move applications into review, approve them or decline them with an internal note.
- Approval uses the restricted `crtv_admin_review_creator_application(uuid,text,text)` RPC. It verifies trusted `app_metadata.role` claims, creates or updates the creator profile, and publishes the approved profile.

### Creator collaboration
- Members can request a creator collaboration or guest appearance with another approved creator.
- Requests are visible only to the requester, the owner of the target creator profile and network administrators.
- The target creator can accept or decline; requesters can cancel their pending requests.
- Response updates are restricted to status, response note and response timestamp columns.

### Shared episode projects
- Approved creator owners can create public shared episode projects with a description, episode number and target release date.
- Project owners can invite other approved creators and specify each collaborator's role.
- Invited creators can accept or decline invitations from their member dashboard.
- Public projects appear in the originating creator's public hub. Private project records remain available only to authorized owners and invitees.

### Recommendations and network rankings
- The public creator directory now includes the network-wide Creator Growth Rankings.
- Rankings combine follower totals, 30-day unique creator-profile views, 30-day episode releases and 30-day community activity into a transparent score: followers × 5 + views + episodes × 10 + community posts × 3.
- The ranking RPC returns published creator profile details and aggregate counts only; it does not return member identities or individual follow records.
- Ranking and recommendation results are based on the live data currently available, not fabricated starter scores.

### Database and security
- Added `crtv_creator_applications`, `crtv_creator_collaboration_requests`, `crtv_shared_episode_projects` and `crtv_shared_episode_project_participants`.
- RLS is enabled on all four tables; client grants are explicitly scoped.
- Active TV membership is required to submit applications and collaboration requests.
- Creator project creation and invitations require ownership of an approved, published creator profile.
- Participant response permissions are limited to response fields so invited creators cannot rewrite project or creator ownership.
- The application-review RPC is SECURITY DEFINER by design and checks network_admin/network_owner from trusted app_metadata before any change.
- The ranking RPC is SECURITY DEFINER by design because it returns only public creator profiles and aggregate counts while reading private follow relationships. It has no parameters and exposes no member identifiers.
- No service-role key was added to browser code.

### Files
- `assets/js/creator-growth.js`
- `assets/js/creator-growth-admin.js`
- `assets/js/creators-directory.js`
- `assets/js/creator-hub.js`
- `assets/css/discovery-experience.css`
- `supabase/migrations/20261225070000_crtv_community_experience_2_8_creator_growth_collaboration.sql`
- `supabase/migrations/20261225070001_crtv_community_experience_2_8_creator_application_review.sql`
- `supabase/migrations/20261225070002_crtv_community_experience_2_8_column_scoped_updates.sql`

The database changes were applied and verified. The four client JavaScript files pass syntax checks. The project currently has no creator applications, collaboration requests or shared episode projects, and the ranking RPC currently returns no creator rows because there are no approved, published creator profiles yet. Signed-in browser testing and GitHub Pages deployment verification remain outstanding.

## Community Experience 2.9 — Creator Studio & Network Production Management

Implemented 2026-12-25 for CrowRules TV.

### Database
- crtv_production_tasks: assigned creator tasks, priorities, statuses, deadlines and completion timestamps.
- crtv_production_documents: shared scripts, show notes, research, call sheets and release notes; supports document text and external document links.
- crtv_guest_recording_sessions: guest details, private coordination email/notes, meeting link, recording date and recording status.
- crtv_episode_submissions: episode submission, review status, reviewer, private review note and publication status.
- crtv_creator_performance_history: dated snapshots of creator followers, 30-day profile views, episode activity, community activity and ranking score.
- All five tables have RLS enabled. Project work is limited to project owners and accepted collaborators; administrator access uses trusted app_metadata roles. Guest email and coordination notes are never public.
- private.crtv_capture_creator_performance() checks network administrator/owner role before recording actual values from crtv_creator_growth_rankings(). Public invoker wrapper is restricted to authenticated callers.

### Creator Studio
- Membership dashboard workspace for production tasks, shared documents, guest recording coordination and episode submissions.
- Creator production calendar combines task deadlines, guest recordings and submission dates.
- Growth History shows recorded creator performance snapshots.

### Mission Control
- Network Production Control lists episode submissions for review, lets admins set review states and private notes, and displays the network-wide production calendar and guest recording schedule.
- Capture Creator Growth Snapshot button records current approved-creator ranking aggregates for future comparisons.

### Frontend files
- assets/js/creator-studio.js
- assets/js/creator-studio-admin.js
- assets/css/creator-studio.css
- membership.html
- admin/index.html

### Verification and limits
- Database tables and RLS policies verified; all five new tables report RLS enabled.
- Both new JavaScript files pass syntax checks.
- No live signed-in browser end-to-end test or GitHub Pages deployment verification has been performed.
- Performance history begins accumulating when a network administrator captures snapshots; it is not backfilled with invented historical values.

## Community Experience 3.0 — CrowRules TV Creator Network Operations

Implemented 2026-12-25.

### Production and broadcasting integration
- Approved YouTube episodes can be handed off by network administrators through the authenticated, SECURITY INVOKER RPC crtv_admin_schedule_approved_episode.
- The handoff validates approval, requires all required quality-control items to pass, validates an active channel, validates a YouTube video ID and actual runtime, checks schedule conflicts, and creates a published crtv_programs record.
- Published crtv_programs entries are the existing public TV Guide and channel schedule source; no duplicate playout queue item is created.
- Network release pipeline records link each approved submission to its scheduled channel/program and support scheduled/aired/cancelled tracking.

### Creator Network Operations
- Production team assignments with defined roles and explicit task/document/guest/submission capabilities.
- Standard episode QC checklist seeded automatically for each submission: rights, audio, video, branding, safety, captions, thumbnail and runtime.
- Required checks must all pass before broadcast handoff.
- Private creator contribution ledger records contribution type, units and allocation percentage. This is reporting/accounting groundwork only; it does not process payments or represent guaranteed revenue.
- Recipient-only in-app notifications for episode review status and production reminders.
- Supabase Cron job crtv-production-reminders-15m runs every 15 minutes and queues in-app reminders for production tasks and guest recording sessions due within 24 hours. No external email delivery is configured.

### Database
- crtv_production_team_assignments
- crtv_episode_qc_checks
- crtv_creator_contribution_ledger
- crtv_network_notifications
- crtv_network_release_pipeline
- Added qc_status and release_status to crtv_episode_submissions.
- All five new tables have RLS enabled and policies verified.
- Handoff RPC is SECURITY INVOKER; anon execution is revoked, authenticated execution is granted, and role checks require network_admin or network_owner.
- Cron job presence and active schedule verified.

### Frontend
- assets/js/creator-operations.js — member notifications, team roles, QC checklist, contribution reporting and assigned tasks.
- assets/js/creator-operations-admin.js — episode handoff, QC management, team assignments, contribution ledger and network release pipeline.
- assets/css/creator-operations.css
- membership.html and admin/index.html load the new modules.

### Verification and limits
- Both new JavaScript files pass syntax checks.
- RLS verified on all five new tables; no security-advisor findings reference the new 3.0 tables or handoff RPC.
- No live signed-in browser end-to-end test or GitHub Pages deployment verification has been performed.
- Revenue reporting contains contribution units and allocation percentages only; no payouts or monetary amounts are processed.

### 3.0 operational safeguards
- Production team capabilities are enforced in RLS, not merely displayed: task management, document editing, guest coordination and episode submission require the corresponding active team assignment permission. Project owners and network administrators retain their management access.
- Episode handoff rejects duplicate active/completed handoffs for the same submission and prevents overlapping published programs on the selected channel.
- Existing TV Guide RLS policies are reused rather than maintaining duplicate public/admin policies.

- Episode quality control is two-stage: creators complete checklist items, then network administrators independently verify required items. Any change to a creator-completed check clears its prior network verification. Broadcast handoff is blocked until every required item is both complete and verified.
- The 15-minute production Cron job also finalizes scheduled episodes as aired after their scheduled end and queues an in-app completion notification for the submitting creator.
- Added crtv_episode_qc_verifications for the network review record.
