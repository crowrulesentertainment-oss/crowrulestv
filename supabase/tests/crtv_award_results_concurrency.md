# CrowRules TV award aggregate concurrency test

Run this only against a disposable isolated Supabase database after applying the aggregate-results migration and seeding a dedicated closed test season.

The pgTAP suite checks insert/update/delete accounting and RLS. This load test checks concurrent row-level counter contention and verifies the materialized aggregate equals the source ballots after all workers finish.

## Fixture requirements

Run `supabase/tests/fixtures/crtv_awards_concurrency_seed.sql` after the pgTAP suite. It creates one closed test season, one category, two nominees, and 32 test votes with fixed disposable UUIDs. Do not reuse these IDs in any shared database.

## pgbench workload

The fixed test IDs are embedded in `supabase/tests/crtv_award_results_concurrency.sql`. Run from a trusted connection to the disposable database:

```sh
pgbench -n -c 16 -j 4 -T 10 \
  -f supabase/tests/crtv_award_results_concurrency.sql \
  "$DATABASE_URL"
```


After the run, compare the aggregate against the source votes. This query must return zero rows:

```sql
WITH expected AS (
  SELECT season_id, category_id, nominee_id, count(*)::bigint AS vote_count
  FROM public.crtv_award_votes
  WHERE season_id = 'YOUR_SEASON_UUID'::uuid
  GROUP BY season_id, category_id, nominee_id
), actual AS (
  SELECT season_id, category_id, nominee_id, vote_count
  FROM public.crtv_award_result_totals
  WHERE season_id = 'YOUR_SEASON_UUID'::uuid
)
(SELECT * FROM expected EXCEPT SELECT * FROM actual)
UNION ALL
(SELECT * FROM actual EXCEPT SELECT * FROM expected);
```

Also confirm no negative totals and that the sum of totals equals the number of ballots in the test season. Record the pgbench command, worker count, duration, transaction count, and final reconciliation result with the validation evidence. Do not run this against the shared production project.
