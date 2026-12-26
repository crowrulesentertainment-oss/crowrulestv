-- pgbench custom script: one transaction per client iteration.
-- Variables are supplied by pgbench -D; run only against disposable test DB.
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
