# CrowRules TV Owner/Admin isolated test checkpoint

**Status:** The Owner/Admin SQL suite, mocked Edge Function unit tests, and Chromium browser/API permission matrix have each passed in disposable CI environments. No production deployment or database write was performed.

## Owner/Admin database tests — passed

Workflow: https://github.com/crowrulesentertainment-oss/crowrulestv/actions/runs/52040395161

- Built a schema-complete disposable PostgreSQL 16 baseline for the legacy relation/function dependencies touched by the branch migrations.
- Applied the Owner/Admin governance migration and administrator RPC authorization migration.
- All **20 of 20 pgTAP assertions passed**.
- Covered anonymous denial, trusted app_metadata role recognition, owner governance read/write, audit trigger, admin operational RPC access, admin governance denial, and user_metadata spoof denial.
- Disposable database destroyed after test.

The fixture is intentionally a purpose-built schema baseline for the migrated functions and tested policy surface, not a copy of the entire shared production schema.

## Real Supabase Auth + Edge Function integration — workflow added; run pending

Workflow: `.github/workflows/crowrules-tv-auth-edge-integration.yml`
Integration test: `supabase/tests/integration/network-admin-auth.mjs`

This workflow starts a fresh local Supabase stack in GitHub Actions, applies the exact Owner/Admin governance migration, runs the actual Edge Function runtime, and uses real local GoTrue Auth Admin endpoints and password-issued access tokens. It verifies:
- A real Owner can grant `network_admin` to a real Auth user.
- The Auth Admin API reflects the trusted `app_metadata.role` change while preserving unrelated user metadata.
- A real Network Admin cannot perform the Owner-only appointment action.
- The Owner can revoke the role and the unrelated metadata remains intact.
- Both successful actions are persisted in the real PostgreSQL governance audit table.
- Temporary test users are deleted and the local Supabase stack is stopped in an always-run cleanup step.

The integration workflow uses only GitHub-hosted runner resources and a local disposable Supabase stack. It does not require a Supabase account, paid branch, hosted project credentials, or production connection. Its result must be green before this release gate is considered passed.

## Edge Function unit tests — passed

Workflow: https://github.com/crowrulesentertainment-oss/crowrulestv/actions/runs/52040395159

- **10 passed, 0 failed**.
- Function type-check passed.
- Tests cover bearer authentication, unverifiable sessions, owner-only authorization, malformed input, self/owner protection, preservation of other CrowRules roles, successful grant/revoke, missing targets, Auth Admin failures, and audit-write failures.

These are deterministic mocked-client tests. They validate handler decisions but do not replace a real Supabase Auth Admin integration test.

## Chromium browser/API permission matrix — passed

Workflow: https://github.com/crowrulesentertainment-oss/crowrulestv/actions/runs/52040285056

Real headless Chromium sent HTTP requests to an isolated PostgREST API backed by disposable PostgreSQL 16 with the branch migrations applied. The browser matrix passed for:
- Public / anonymous
- Network Owner
- Network Administrator
- Member
- Collaborator
- Member attempting to spoof network_owner in user_metadata

Verified owner governance read/write and audit visibility, admin operational RPC authorization with owner-governance denial, and non-admin denial for Member, Collaborator, and user_metadata spoof identities. Both disposable services were destroyed after the test.

**Scope limitation:** This is a real browser-to-API/RLS test using locally signed test JWTs and PostgREST. It is not a hosted Supabase Auth session, and it does not automate the complete visual Mission Control login/dashboard workflow. A separate isolated Supabase Auth/Edge Function integration test and full dashboard UI test remain release gates.

## Award-results regression — passed

Workflow: https://github.com/crowrulesentertainment-oss/crowrulestv/actions/runs/52040284973

- The aggregate-only migration and 21-assertion pgTAP suite passed.
- The 16-client / 4-thread / 10-second pgbench run processed **23,240 transactions with zero failures**. Reconciliation reported **zero differences**, 32 source ballots and aggregate sum 32, and zero negative aggregate rows.
- The database is disposable and destroyed after the run.

## Remaining release gates

1. Exercise the Edge Function against an isolated Supabase Auth + database environment, including real Auth Admin updates and audit persistence.
2. Automate the complete Mission Control browser login/dashboard workflow using separate seeded Owner, Admin, Member, Collaborator, and Public sessions.
3. Run Supabase security advisors after an approved isolated Supabase deployment.
4. Review public viewer-session close behavior and last-owner-safe ownership transfer/recovery.
5. Compare the final migration with the live catalog before production approval.

PR #1 remains draft and unmerged. No production SQL migration, view replacement, Auth role change, Edge Function deployment, or hosted write has occurred.
