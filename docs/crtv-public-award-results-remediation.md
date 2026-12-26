# CrowRules TV public award results — security remediation

**Status:** Implemented as a draft-branch migration and test suite. Not applied to any database. Isolated execution and concurrency validation remain outstanding.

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
- Adds cleanup for season deletion.
- Replaces `public.crtv_public_award_results` with a SECURITY INVOKER compatibility view over the aggregate table, preserving the existing relation name and four output columns for existing clients.
- Does not change the ballot table's existing RLS or its member-only self-read policy.

Tests:
- `supabase/tests/crtv_public_award_results_test.sql` covers view mode, grants, ballot privacy, closed/archived visibility, hidden open/draft results, trigger increments/decrements/moves, and nonnegative totals.
- `supabase/tests/crtv_award_results_concurrency.md` documents a 16-worker pgbench exercise and a source-vote-to-aggregate reconciliation query.

## Isolated baseline fixture

The branch now includes `supabase/tests/fixtures/crtv_awards_schema_baseline.sql`. It reproduces the inspected legacy award-table columns, keys, foreign keys, RLS policies, and original aggregate view shape using schema only. It creates no ballot rows and copies no production data. The minimal `membership_subscriptions` table is a test-only dependency needed to compile the existing vote eligibility policy.

Recommended disposable-local sequence:

1. Check out the repository's `main` branch and run the normal local Supabase reset so the test starts from the checked-in base migrations, not the draft changes.
2. Apply `supabase/tests/fixtures/crtv_awards_schema_baseline.sql` to that disposable local database.
3. Apply only `supabase/migrations/20261226230000_crtv_public_award_results_aggregate.sql`.
4. Run `supabase/tests/crtv_public_award_results_test.sql` with the local database's PostgreSQL/pgTAP runner.
5. Run the 16-worker workload in `supabase/tests/crtv_award_results_concurrency.md`, then run its reconciliation query.

Do not run the fixture against production or a shared project. It is intentionally outside `supabase/migrations` and must never be included in a production migration sequence. The fixture is a test baseline, not a claim that the legacy schema has been reconstructed as a production migration.

## Validation still required

1. Build an isolated schema-only baseline containing the existing award tables first. These legacy award tables and their original policies are present in the live catalog but are not created by this repository's checked-in migrations, so a clean `supabase db reset` from this repo alone will fail the migration's fail-closed precondition. Do not copy production ballot data into the test database.
2. Apply the migration only to that isolated disposable database or approved isolated branch.
3. Run `supabase test db` and resolve any fixture or assertion failures. The suite also verifies that a season's pre-existing totals become visible when it later changes from voting_open to voting_closed, and that deleting the last ballot removes its aggregate row.
4. Run the documented pgbench workload and confirm the reconciliation query returns zero rows.
5. Confirm anon and authenticated users see only closed/archived totals, while a member can still read only their own vote rows.
6. Confirm the aggregate table rejects browser writes and the private trigger function cannot be called directly.
7. Run Supabase security advisors and verify the original SECURITY DEFINER view finding is gone.
8. Compare the final migration with the live catalog before any production approval.

## Scope and release status

The migration and tests are committed only to `design/crtv-owner-admin-boundary`. No SQL has been applied to the shared production project, no data has been written, and no production view has been replaced. The owner/admin PR remains draft and unmerged. Do not merge or deploy until isolated validation passes.

This project shares its Supabase database with other CrowRules divisions. The migration avoids unrelated policy families, broad schema grants, and global default-privilege changes. No Render dependency.
