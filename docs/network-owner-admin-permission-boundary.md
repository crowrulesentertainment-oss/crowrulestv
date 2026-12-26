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
