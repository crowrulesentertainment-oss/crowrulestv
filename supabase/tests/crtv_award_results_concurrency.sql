-- pgbench workload for the fixed disposable fixture in
-- fixtures/crtv_awards_concurrency_seed.sql. Never point this at production.
UPDATE public.crtv_award_votes
SET nominee_id = CASE
  WHEN nominee_id = 'b4000000-0000-4000-8000-000000000001'::uuid
    THEN 'b4000000-0000-4000-8000-000000000002'::uuid
  ELSE 'b4000000-0000-4000-8000-000000000001'::uuid
END
WHERE id = (
  SELECT id
  FROM public.crtv_award_votes
  WHERE season_id = 'b2000000-0000-4000-8000-000000000001'::uuid
    AND category_id = 'b3000000-0000-4000-8000-000000000001'::uuid
  ORDER BY random()
  LIMIT 1
);
