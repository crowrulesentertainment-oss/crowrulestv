# CrowRules TV Network Owner / Administrator Boundary

**Status:** Design only — no SQL applied and no user roles changed.  
**Repository:** `crowrulesentertainment-oss/crowrulestv`  
**Target:** A future additive migration plus matching Mission Control UI.

## Objective

Separate ultimate network authority from day-to-day network operations without breaking existing `network_admin` accounts or changing public viewer access.

- `network_owner`: all ordinary network-administrator capabilities plus explicitly owner-only governance capabilities.
- `network_admin`: retain existing channel, programming, broadcast, creator, community, analytics, and TV-member operational access; cannot grant/revoke owner authority or change protected governance settings.
- Production collaborators: retain project-scoped permissions; no implicit network-wide access.
- Public viewers: retain existing public read policies and free viewing.

## Important current-state finding

The current repository commonly authorizes both roles in the same RLS expression, for example:

```sql
(auth.jwt() -> 'app_metadata' ->> 'role') in ('network_admin', 'network_owner')
```

This appears in the network foundation, channel/program/playlist policies, creator operations, release pipeline, production-team overrides, and QC verification. Mission Control's `allowed()` check also treats the two roles identically. Merely adding an owner-only button would therefore not create a security boundary.

PostgreSQL permissive policies combine with OR. A restrictive owner policy cannot negate an existing permissive admin policy. Every policy being split must have its old combined policy explicitly dropped/replaced, and every SECURITY DEFINER function or RPC with a combined role check must be audited and updated separately.

## Proposed database authorization primitives

Add narrowly scoped, SECURITY INVOKER helper functions in the private schema:

- `private.crtv_is_network_owner()`: true only when the trusted JWT `app_metadata.role` is exactly `network_owner`.
- `private.crtv_is_network_admin()`: true only for `network_admin` or `network_owner`, preserving all current operational access.
- Optionally `private.crtv_is_network_operator()` as an alias only if the codebase needs a distinct name; avoid unnecessary overlapping helpers.

Use a fixed/empty search path and fully qualified object names. Grant execute only to the roles that need policy evaluation. Never read `user_metadata` for authorization.

## Owner-only capabilities

The first owner-only scope should be intentionally small and explicit:

1. Network authority and governance settings (protected keys in `crtv_network_settings`, not ordinary editorial settings).
2. Network administrator appointment/removal workflow.
3. Ownership transfer and recovery controls.
4. Security-sensitive network-wide configuration and governance audit history.

Ordinary network operations remain available to both roles. In particular, channel edits, program schedules, playlist sources, creator approvals, normal moderation, analytics, and operational incident handling must continue working for existing administrators unless a separate documented policy decision says otherwise.

## Role assignment must not be a browser-side database write

The browser must never update its own `app_metadata`, and ordinary authenticated clients must not be granted direct write access to Auth user records.

If Mission Control eventually offers administrator management, implement it through a server-side Edge Function or other trusted backend using the Supabase Auth Admin API. It must:

- Verify the caller's current JWT and require `network_owner` server-side.
- Validate target user, requested role, and allowed transition.
- Prevent an administrator from granting owner status.
- Require explicit confirmation for owner transfer/removal.
- Protect against accidental removal of the final active owner.
- Write an immutable audit event with actor, target, action, timestamp, and outcome.
- Never expose the service-role key to GitHub Pages or browser JavaScript.

Until that backend exists, owner assignments remain a controlled Supabase Dashboard operation; Mission Control should display the role but not pretend it can safely change it.

## Migration implementation plan

Create a new timestamped migration, separate from existing migrations. It should be additive and transactional where supported.

1. Define the helper functions.
2. Inventory every policy and function containing `network_admin` / `network_owner` in the full migration history and current schema.
3. For every operational policy, replace the combined inline predicate with `private.crtv_is_network_admin()`. This preserves both roles' current operational access.
4. For governance-only tables/keys, create explicit owner-only policies using `private.crtv_is_network_owner()`. Drop any previous combined policy on the same table/action first; do not rely on a permissive-policy OR arrangement.
5. Audit SECURITY DEFINER functions, RPCs, triggers, and Edge Functions independently; RLS helper changes do not secure those code paths automatically.
6. Keep public SELECT policies unchanged. Do not accidentally convert published-content reads into owner-only reads.
7. Add a governance audit table with owner-only read access and server-only insert access; clients must not be able to forge audit rows.
8. Add comments documenting each protected capability and why it is owner-only.

Avoid broad dynamic SQL that silently assumes every table has the same policy set. Prefer explicit, reviewable policy replacements or a generated migration whose discovered policy inventory is checked into the PR.

## Mission Control changes

- Show the signed-in role as **Network Owner** or **Network Administrator**.
- Keep all existing operational dashboard sections visible and functional for both roles.
- Render a separate **Network Governance** section only for owners: administrator roster, authority settings, ownership transfer, and audit history.
- Hiding the section is UX only; every read/write must still be protected by RLS or the trusted server endpoint.
- For administrators, show a clear read-only notice that governance is owner-controlled; do not expose editable controls.
- Do not add role editing to the existing channel/member administration screens.
- Handle stale sessions/role changes by refreshing the authenticated user/session and failing closed when the role cannot be verified.

## Required validation before production

Run against an isolated Supabase branch or equivalent disposable project. No production application until all checks pass.

### Positive tests
- `network_admin` can still perform every previously authorized operational action.
- `network_owner` can perform all administrator actions plus owner-only governance actions.
- Public anonymous and signed-in viewers retain published content access.
- Project collaborators retain only their assigned project permissions.

### Negative tests
- `network_admin` cannot read or mutate owner-only governance records.
- `network_admin` cannot appoint, revoke, or promote network administrators/owners through direct API or RPC calls.
- A user with `user_metadata.role = network_owner` but no trusted `app_metadata` role is denied.
- A normal member cannot self-promote by editing profile metadata.
- Existing owner-only controls cannot be bypassed by an alternate permissive policy, SECURITY DEFINER RPC, trigger, or Edge Function.
- A failed/partial owner transfer cannot leave the network without a recoverable owner.

### Release gates
- Policy inventory and before/after authorization matrix attached to the PR.
- SQL assertions for helper behavior and RLS policy presence.
- Browser tests for both roles.
- Supabase security advisors checked.
- No production migration until explicit approval after isolated validation.

## Non-goals

- No change to CrowRules Podcasting, Tacoma Nights, Back Deck Live, Memorials, or other divisions.
- No Render dependency.
- No change to current owner/admin assignments.
- No service-role key in frontend code.
- No production database writes as part of this design.

## Implementation checkpoint — 2026-12-26

The implementation branch now contains a **foundation**, not a completed production permission split:

- `supabase/migrations/20261226210000_crtv_owner_admin_governance_boundary.sql` adds trusted `app_metadata`-only owner/admin helper functions, an owner-only governance settings table, and an owner-readable audit table with no browser insert path.
- `admin/index.html` and `assets/js/admin.js` display distinct Network Owner / Network Administrator identities. Owners see the protected governance records; administrators see the owner-controlled notice. No client-side role editing or ownership transfer is exposed.
- `supabase/tests/crtv_owner_admin_boundary_test.sql` adds pgTAP assertions for trusted claims, owner-only reads/writes, and rejection of user-metadata role spoofing.

**Still required before this is a complete boundary:** replace every existing combined `network_admin` / `network_owner` operational policy with the shared admin helper where appropriate; inventory and review all SECURITY DEFINER functions, RPCs, triggers, Edge Functions and alternate permissive policies; implement a trusted server-side administrator appointment / ownership transfer endpoint; and test the full matrix against an isolated database.

The current migration deliberately does **not** rewrite existing operational policies. The existing shared operational access therefore remains as it was. The new governance table is separately owner-only, but this checkpoint does not yet prove that every existing governance capability is owner-only.

No Supabase database has been modified. The pgTAP suite has been committed but has not been executed because no isolated database has been provisioned. Production remains untouched.

## Repository security audit and implementation — 2026-12-26

### RLS policy inventory

The repository scan found role-gated policies across these operational areas. The existing operational contract is intentionally retained: both `network_admin` and `network_owner` can perform ordinary network operations, while only the owner can manage network governance and administrator appointments.

- Core broadcast configuration: channels, programs, playout schedules, channel playlists, originating YouTube accounts, hero banners and hero-asset Storage objects, channel fallbacks, broadcast events, incidents, output readiness, health samples, and viewer analytics.
- Network/editorial foundation: network settings, editorial shelves/items, creator profiles, network events, community polls/options, CrowPass achievements and member-award administration.
- CrowPass/community: challenges, rewards/redemptions, Hall of Fame, creator supporter clubs, creator updates, discussions/comments, and award seasons/categories/nominees.
- Creator/production operations: creator applications, collaboration requests, shared projects/participants, production tasks/documents, guest sessions, episode submissions, contribution ledger, release pipeline, QC checks/verifications, programming queue/series schedules, programming recommendations and premiere promotions.
- Member-scoped policies remain separate: own membership/profile, votes, referrals, collectibles, follows, club membership, creator engagement, and project collaborator access.

Public read policies and collaborator/member-specific policies are not replaced by the owner boundary. Operational policies that combine the two trusted roles remain operational by design; they are not intended to provide governance authority.

### Privileged routines reviewed

The static review identified the following classes:

- Administrator-facing routines: `crtv_admin_review_creator_application`, `crtv_admin_schedule_approved_episode`, `private.crtv_award_hall_of_fame_entry`, `private.crtv_capture_creator_performance`, and `public.crtv_admin_refresh_intelligent_programming`. The new RPC-hardening migration reasserts the trusted-role checks on these entry points using `private.crtv_is_network_admin()` where the full routine is replaced. Both trusted network roles retain the intended operational review, scheduling, Hall of Fame, and performance actions.
- Scheduled/service routines: `private.crtv_process_programming_queue` and `public.crtv_scan_broadcast_incidents` are revoked from browser roles and granted to the trusted service/cron execution path. They are not browser-callable administrator controls.
- Trigger-only SECURITY DEFINER routines for QC, notifications, CrowPass, challenges, activity/referrals, and creator appreciation are intended to run through their database triggers. The reviewed migrations revoke direct execution from browser roles on these trigger functions.
- User-scoped SECURITY DEFINER workflows (free membership enrollment, reward redemption, certificate issuance, creator appreciation, referrals, creator engagement) derive the acting user from `auth.uid()` and enforce self/member/creator ownership checks rather than granting network-admin authority. The new hardening migration also revokes anonymous/public execution of free membership enrollment and grants it only to authenticated users.
- Public presence RPCs `crtv_site_live_visitor_heartbeat` and `crtv_site_live_visitor_snapshot` are intentionally callable by anonymous viewers for the live-visitor feature. They are not role-management functions. The heartbeat accepts a caller-supplied anonymous visitor UUID and page path, so it should be treated as public telemetry, not identity-verified attendance.
- Broadcast health capture is a trigger function without SECURITY DEFINER; worker writes are service-role operations.

### Owner-only role management

Added `supabase/functions/crtv-manage-network-admin/index.ts`:

- Verifies the caller through Supabase Auth and requires trusted `app_metadata.role = network_owner`.
- Uses the service-role key only inside the Edge Function environment, never in browser code.
- Supports grant/revoke of `network_admin` for an existing Auth user ID.
- Refuses to overwrite a different trusted `app_metadata.role`, avoiding accidental changes to another CrowRules division's role.
- Rejects owner-account changes, self-removal, and ownership transfer through this endpoint.
- Writes successful and failed role-change outcomes to the owner-readable governance audit table.
- Ownership transfer/recovery is intentionally not included; it requires a separate last-owner-safe workflow.

Mission Control now exposes administrator appointment controls only in the owner governance panel. The form accepts an existing Supabase Auth user UUID and invokes the Edge Function. Ordinary network administrators retain the normal operational dashboard and see an owner-controlled governance notice.

### Changes committed in this implementation checkpoint

- `20261226210000_crtv_owner_admin_governance_boundary.sql`: trusted helper functions, owner-only governance settings/audit storage, browser audit-write denial, trusted service-role audit grants, and a protected trigger that records setting insert/update/delete events without copying setting values.
- `20261226220000_crtv_admin_rpc_authorization_hardening.sql`: reasserts trusted role authorization in administrator-facing RPCs, including creator application review, approved-episode scheduling, Hall of Fame awards, creator performance capture, and intelligent-programming refresh.
- `supabase/functions/crtv-manage-network-admin/index.ts`: owner-only Auth Admin workflow for network administrator appointments.
- `admin/index.html` and `assets/js/admin.js`: role distinction, owner governance view, administrator appointment form, and audit display.
- `.github/workflows/crowrules-tv-validation.yml`: PR validation now includes Deno type-checking for Supabase Edge Functions and triggers on function-source changes.
- `supabase/tests/crtv_owner_admin_boundary_test.sql`: 19 planned pgTAP assertions for private-schema isolation, trusted app-metadata roles, owner-only governance access, automatic setting audit, admin RPC authorization, and rejection of user-metadata spoofing.

### Validation gates still open

1. Run the migrations and pgTAP suite in an isolated Supabase environment. The suite is committed but has not been executed.
2. Deploy the Edge Function to an isolated project and test owner grant/revoke, administrator denial, unknown user, owner-target rejection, self-removal rejection, audit-write failure, and Auth Admin API failure.
3. Compare the live `pg_policies`, function ACLs, triggers, and scheduled jobs against the repository migration inventory. The repository cannot prove that the linked database has no manual or historical policy drift.
4. Test both roles in Mission Control and confirm public/member/collaborator paths remain unchanged.
5. Run Supabase security advisors and inspect all grants, including default privileges, before production approval.
6. Design and separately test ownership transfer/recovery, including the last-owner invariant.

**Status:** This is still an implementation checkpoint, not production-ready authorization. No migration has been applied, no Edge Function deployed, no Auth user role changed, and no production database touched. The PR must remain draft and unmerged until all isolated validation gates pass.

## Read-only live Supabase comparison — 2026-12-26

The browser configuration points CrowRules TV at the shared CrowRules Supabase project `cevylpnoexugwgygvtgu`. A read-only catalog/advisor comparison was performed against that live project. No database writes, migrations, role changes, or Edge Function deployments were made.

- Live catalog currently contains **88 role-bearing policies across 60 public tables**, plus **3 Storage object policies** matching the `network_admin` / `network_owner` claims. These include core CrowRules TV broadcast, editorial, creator, CrowPass, awards, production, QC, viewer analytics and Storage paths. The same project also hosts Podcasting, Tacoma Nights and other divisions, so changes to shared schemas, global helper grants, or unrelated policy families are deliberately excluded.
- Live catalog contains **42 `crtv_*` SECURITY DEFINER routines**. Seven are executable by `anon`, nineteen by `authenticated`, and fifteen by `service_role` (these grant counts overlap). The seven anonymous entry points are public-facing creator rankings, channel view counters/counts, viewer-session close, current-viewer aggregate, and site visitor heartbeat/snapshot. These are intentionally public features except for the trigger-only `crtv_increment_channel_view_total()`, which had inherited browser execution. The hardening migration now revokes `PUBLIC`, `anon`, and `authenticated` execution from that trigger-only counter; the database trigger remains installed.
- The live role-checking administrator entry points are `crtv_admin_review_creator_application`, `crtv_admin_schedule_approved_episode`, `crtv_award_hall_of_fame_entry`, `crtv_capture_creator_performance`, `crtv_refresh_intelligent_programming`, and `crtv_admin_refresh_intelligent_programming`. They currently check the trusted `app_metadata.role` claim. The branch reasserts these checks through the shared `private.crtv_is_network_admin()` helper where each routine is replaced.
- `crtv_process_programming_queue()` and trigger-only CrowPass/QC/notification routines have no browser execution grants in the live catalog. Public aggregate/telemetry functions remain separate from owner governance.
- Supabase's live security advisor flags **one CrowRules TV SECURITY DEFINER view**, `public.crtv_public_award_results`, as critical. Its live definition exposes only aggregate vote counts for seasons already in `voting_closed` or `archived`, and anon/authenticated can select it. The view is not present in the current repository migration set. It needs a separate safe-public-results design (without exposing individual votes) and source-of-truth migration before this PR is release-ready.
- The live project contains Edge Functions for several CrowRules divisions but none named for CrowRules TV. The new `crtv-manage-network-admin` function exists only in this branch and has not been deployed.

This live comparison confirms that source-only assumptions were insufficient: the shared project contains additional objects and policies beyond the CrowRules TV repository. The branch intentionally avoids modifying other divisions' `private` schema grants, membership policies, or functions.

