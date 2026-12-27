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

## Real Supabase Auth + Edge Function integration — passed

Workflow: https://github.com/crowrulesentertainment-oss/crowrulestv/actions/runs/52061637650  
Integration test: `supabase/tests/integration/network-admin-auth.mjs`

The workflow started a fresh local Supabase stack in GitHub Actions, applied the exact Owner/Admin governance migration, ran the actual Edge Function runtime, and used real local GoTrue Auth Admin endpoints and password-issued access tokens. All checks passed:

- A real Owner granted `network_admin` to a real Auth user.
- The Auth Admin API reflected the trusted `app_metadata.role` change while preserving unrelated user metadata.
- A real Network Admin was denied the Owner-only appointment action.
- The Owner revoked the role; the trusted role was removed and unrelated metadata remained intact.
- Both successful actions were persisted in the real PostgreSQL governance audit table.
- Temporary test users were deleted and the local Supabase stack was stopped.

The integration used only GitHub-hosted runner resources and a local disposable Supabase stack. It did not require a Supabase account, paid branch, hosted project credentials, or production connection.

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

## Mission Control real Auth browser login — Owner/Admin/Member passed

Workflow: https://github.com/crowrulesentertainment-oss/crowrules-tv/actions/runs/52061975216

- The actual checked-out `admin/index.html` and Mission Control JavaScript were served locally and exercised in headless Chromium.
- Separate real local GoTrue users signed in through the page's email/password form.
- Owner saw the dashboard, Owner role label, governance section, and recent governance audit.
- Admin saw the dashboard and Admin role label, the Admin governance explanation, and not the Owner-only governance section.
- Member authenticated but was denied dashboard access and returned to the login panel.
- The real Auth grant/revoke integration and both persisted audit records also passed in the same disposable Supabase run.
- Disposable Auth users and the local Supabase stack were cleaned up.

The browser test was subsequently extended to include a Collaborator account and an unauthenticated Public visitor. Those two additional cases are queued in the next CI run and are not yet claimed as passed.

## Isolated Supabase security-advisor review — queued

The validation workflow now runs `supabase db advisors --type security --level info` against the disposable local Supabase stack after the Mission Control browser tests. Supabase CLI documents that `db advisors` inspects the local database by default; this job does not link a hosted project or pass a remote target. The output will be reviewed as a focused check of the governance migration/test fixture, not as a substitute for the separate hosted shared-project baseline review.

## Remaining release gates

1. Complete Collaborator and Public Mission Control browser denial tests.
2. Review the isolated local security-advisor findings and classify each as branch-introduced, fixture-related, or pre-existing platform behavior.
3. Review public viewer-session close behavior and last-owner-safe ownership transfer/recovery.
4. Compare the final migration with the live catalog before production approval.

PR #1 remains draft and unmerged. No production SQL migration, view replacement, Auth role change, Edge Function deployment, or hosted write has occurred.
