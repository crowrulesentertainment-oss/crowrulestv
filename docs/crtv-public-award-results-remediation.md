# CrowRules TV public award results — security remediation

**Status:** Implemented and validated in a disposable PostgreSQL 16 test database through GitHub Actions. The migration, all 21 pgTAP assertions, 16-worker concurrency workload, and source-vote reconciliation passed. Not applied to any shared or production database.

## Live finding

The live shared Supabase project `cevylpnoexugwgygvtgu` contains `public.crtv_public_award_results`, a default SECURITY DEFINER view. It groups votes by season, category, and nominee and returns only `vote_count` for `voting_closed` or `archived` seasons. The underlying `public.crtv_award_votes` table has RLS allowing authenticated members to read only their own ballots; anonymous users cannot read ballots.

A SECURITY INVOKER view directly over the vote table would not preserve public aggregates. The repository now replaces the old view with a SECURITY INVOKER compatibility view over a separate aggregate-only table.

## Branch implementation

Migration: `supabase/migrations/20261226230000_crtv_public_award_results_aggregate.sql`

- Creates `public.crtv_award_result_totals` with only `season_id`, `category_id`, `nominee_id`, and `vote_count`. It stores no ballot ID, voter ID, or timestamp.
- Enables RLS and grants browser roles SELECT only. No browser INSERT, UPDATE, or DELETE privilege or policy is added.
- Makes aggregates visible only when the season is `voting_closed` or `archived`. Adds a narrow public read policy for archived season metadata because the existing season policy did not expose archived seasons.
- Locks the source vote table while backfilling the aggregate and installing triggers, preventing a write gap. Backfills all seasons so votes cast before migration are counted if an open season closes later; RLS alone controls when totals become visible.
- Adds a private, trigger-only SECURITY DEFINER function with an empty search path. It uses atomic UPSERT increments and row-locked decrements for vote INSERT, UPDATE, and DELETE. When a vote moves between nominees, existing aggregate keys are locked in deterministic key order to reduce opposite-direction update deadlocks.
- Relies on the existing season-to-votes `ON DELETE CASCADE`; each cascaded vote DELETE updates the aggregate through the vote trigger. This avoids a competing season-level cleanup trigger.
- Replaces `public.crtv_public_award_results` with a SECURITY INVOKER compatibility view over the aggregate table, preserving the existing relation name and four output columns for existing clients.
- Does not change the ballot table's existing RLS or its member-only self-read policy.

Tests:
- `supabase/tests/crtv_public_award_results_test.sql` contains 21 pgTAP assertions covering view mode, grants, ballot privacy, closed/archived visibility, hidden open/draft results, season transitions, trigger increments/decrements/moves, final-ballot deletion, and season cascades.
- `supabase/tests/crtv_award_results_concurrency.sql` is the executable pgbench workload; `supabase/tests/crtv_award_results_concurrency.md` documents the workload and reconciliation.
- `.github/workflows/crowrules-tv-award-db-tests.yml` builds a disposable PostgreSQL 16 image with pgTAP and pgbench, applies the schema-only baseline and migration, fails on any pgTAP `not ok`, runs the 16-worker workload, and reconciles the aggregate against source ballots.

## Isolated baseline fixture

The branch now includes `supabase/tests/fixtures/crtv_awards_schema_baseline.sql`. It reproduces the inspected legacy award-table columns, keys, foreign keys, RLS policies, and original aggregate view shape using schema only. It creates no ballot rows and copies no production data. The minimal `membership_subscriptions` table is a test-only dependency needed to compile the existing vote eligibility policy.

The automated validation workflow runs the fixture and migration in a fresh disposable PostgreSQL 16 container with a minimal Supabase-compatible `auth` schema and roles. The container is destroyed after the job. The fixture remains outside `supabase/migrations` and is never part of a production migration sequence.


Do not run the fixture against production or a shared project. It is intentionally outside `supabase/migrations` and must never be included in a production migration sequence. The fixture is a test baseline, not a claim that the legacy schema has been reconstructed as a production migration.

## Validation completed and remaining release gates

Completed on the draft branch head:

- Disposable PostgreSQL 16 baseline installation: passed.
- Aggregate-only migration application: passed.
- pgTAP: all 21 of 21 assertions passed, including anon access, ballot privacy, closed/archived visibility, trigger accounting, and cascade deletion.
- Concurrent update workload: 16 clients, 4 threads, 10 seconds; 19,162 transactions processed, zero failed transactions.
- Reconciliation: zero differences between source ballots and aggregate rows; 32 ballots and aggregate sum 32; zero negative aggregate rows.
- GitHub Actions repository validation: passed.
- GitHub Actions isolated award database validation: passed.

Remaining before any production approval:

1. Run Supabase security advisors against the target project after an approved isolated deployment, and confirm the original SECURITY DEFINER view finding is gone.
2. Compare the final migration and policies with the current live catalog immediately before production approval.
3. Review the migration and release plan with the owner. No production application is authorized by these test results.

The automated PostgreSQL test uses a minimal Supabase-compatible auth shim; it is strong SQL/RLS regression evidence, but it is not a full Supabase hosted-branch test and does not replace the post-deployment advisor review.


## Scope and release status

The migration and tests are committed only to `design/crtv-owner-admin-boundary`. The disposable test container was destroyed after validation. No SQL has been applied to the shared production project, no production data has been written, and no production view has been replaced. The owner/admin PR remains draft and unmerged. Keep it draft pending the remaining release gates and explicit approval.

This project shares its Supabase database with other CrowRules divisions. The migration avoids unrelated policy families, broad schema grants, and global default-privilege changes. No Render dependency.
