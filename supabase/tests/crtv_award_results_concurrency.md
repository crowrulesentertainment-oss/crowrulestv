# CrowRules TV award aggregate concurrency test

Run this only against a disposable isolated Supabase database after applying the aggregate-results migration and seeding a dedicated closed test season.

The pgTAP suite checks insert/update/delete accounting and RLS. This load test checks concurrent row-level counter contention and verifies the materialized aggregate equals the source ballots after all workers finish.

## Fixture requirements

Create one closed test season, one category, two published nominees, and at least 32 test votes from distinct test users in that category. Record the season, category, and nominee UUIDs. Ensure the test data is disposable.

## pgbench script

Save the following as `supabase/tests/crtv_award_results_concurrency.sql` and replace the three UUID placeholders with the isolated fixture IDs:

```sql
\set season_id '00000000-0000-4000-8000-000000000001'
\set category_id '00000000-0000-4000-8000-000000000002'
\set nominee_a '00000000-0000-4000-8000-000000000003'
\set nominee_b '00000000-0000-4000-8000-000000000004'

UPDATE public.crtv_award_votes
SET nominee_id = CASE
  WHEN nominee_id = :'nominee_a'::uuid THEN :'nominee_b'::uuid
  ELSE :'nominee_a'::uuid
END
WHERE id = (
  SELECT id
  FROM public.crtv_award_votes
  WHERE season_id = :'season_id'::uuid
    AND category_id = :'category_id'::uuid
  ORDER BY random()
  LIMIT 1
);
```

Run from a trusted connection to the isolated database:

```sh
pgbench -n -c 16 -j 4 -T 30 \
  -D season_id=YOUR_SEASON_UUID \
  -D category_id=YOUR_CATEGORY_UUID \
  -D nominee_a=YOUR_NOMINEE_A_UUID \
  -D nominee_b=YOUR_NOMINEE_B_UUID \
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
