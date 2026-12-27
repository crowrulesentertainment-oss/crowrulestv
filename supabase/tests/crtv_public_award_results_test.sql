-- CrowRules TV aggregate award-results security and trigger tests.
-- Run only after the aggregate-results migration in an isolated Supabase database:
--   supabase test db
begin;
select plan(21);

-- Verify the replacement is a SECURITY INVOKER view over an aggregate-only table.
select ok(
  (select reloptions @> array['security_invoker=true'] from pg_class where oid='public.crtv_public_award_results'::regclass),
  'public compatibility view executes with caller privileges'
);
select ok(
  has_table_privilege('anon','public.crtv_award_result_totals','select'),
  'anonymous clients can read the aggregate table subject to RLS'
);
select ok(
  not has_table_privilege('anon','public.crtv_award_votes','select'),
  'anonymous clients cannot read individual ballots'
);
select ok(
  not has_table_privilege('anon','public.crtv_award_result_totals','insert')
  and not has_table_privilege('authenticated','public.crtv_award_result_totals','insert')
  and not has_table_privilege('authenticated','public.crtv_award_result_totals','update')
  and not has_table_privilege('authenticated','public.crtv_award_result_totals','delete'),
  'browser roles cannot write aggregate totals directly'
);
select ok(
  not has_function_privilege('anon','private.crtv_sync_award_result_totals()','execute')
  and not has_function_privilege('authenticated','private.crtv_sync_award_result_totals()','execute'),
  'browser roles cannot invoke the trigger function directly'
);

-- Fixtures are isolated to this transaction and rolled back at the end.
insert into auth.users (id, aud, role, email, raw_app_meta_data, raw_user_meta_data)
values
 ('a1000000-0000-4000-8000-000000000001','authenticated','authenticated','award-test-one@example.invalid','{}','{}'),
 ('a1000000-0000-4000-8000-000000000002','authenticated','authenticated','award-test-two@example.invalid','{}','{}'),
 ('a1000000-0000-4000-8000-000000000003','authenticated','authenticated','award-test-three@example.invalid','{}','{}');

insert into public.crtv_award_seasons
 (id,season_key,title,starts_at,ends_at,voting_opens_at,voting_closes_at,status)
values
 ('a2000000-0000-4000-8000-000000000001','aggregate-test-closed','Aggregate test closed',now()-interval '10 days',now()+interval '10 days',now()-interval '5 days',now()-interval '1 day','voting_closed'),
 ('a2000000-0000-4000-8000-000000000002','aggregate-test-archived','Aggregate test archived',now()-interval '20 days',now()-interval '10 days',now()-interval '15 days',now()-interval '11 days','archived'),
 ('a2000000-0000-4000-8000-000000000003','aggregate-test-open','Aggregate test open',now()-interval '1 day',now()+interval '10 days',now()-interval '1 hour',now()+interval '1 day','voting_open'),
 ('a2000000-0000-4000-8000-000000000004','aggregate-test-draft','Aggregate test draft',now(),now()+interval '10 days',now()+interval '1 day',now()+interval '2 days','draft');

insert into public.crtv_award_categories (id,season_id,name)
values
 ('a3000000-0000-4000-8000-000000000001','a2000000-0000-4000-8000-000000000001','Closed category'),
 ('a3000000-0000-4000-8000-000000000002','a2000000-0000-4000-8000-000000000002','Archived category'),
 ('a3000000-0000-4000-8000-000000000003','a2000000-0000-4000-8000-000000000003','Open category'),
 ('a3000000-0000-4000-8000-000000000004','a2000000-0000-4000-8000-000000000004','Draft category');

insert into public.crtv_award_nominees (id,season_id,category_id,nominee_name,is_published)
values
 ('a4000000-0000-4000-8000-000000000001','a2000000-0000-4000-8000-000000000001','a3000000-0000-4000-8000-000000000001','Closed nominee A',true),
 ('a4000000-0000-4000-8000-000000000002','a2000000-0000-4000-8000-000000000001','a3000000-0000-4000-8000-000000000001','Closed nominee B',true),
 ('a4000000-0000-4000-8000-000000000003','a2000000-0000-4000-8000-000000000002','a3000000-0000-4000-8000-000000000002','Archived nominee',true),
 ('a4000000-0000-4000-8000-000000000004','a2000000-0000-4000-8000-000000000003','a3000000-0000-4000-8000-000000000003','Open nominee',true),
 ('a4000000-0000-4000-8000-000000000005','a2000000-0000-4000-8000-000000000004','a3000000-0000-4000-8000-000000000004','Draft nominee',true);

-- Insert as the migration/test owner to exercise trigger maintenance without
-- depending on production membership records or the vote-casting policy.
insert into public.crtv_award_votes (id,season_id,category_id,nominee_id,user_id)
values
 ('a5000000-0000-4000-8000-000000000001','a2000000-0000-4000-8000-000000000001','a3000000-0000-4000-8000-000000000001','a4000000-0000-4000-8000-000000000001','a1000000-0000-4000-8000-000000000001'),
 ('a5000000-0000-4000-8000-000000000002','a2000000-0000-4000-8000-000000000001','a3000000-0000-4000-8000-000000000001','a4000000-0000-4000-8000-000000000001','a1000000-0000-4000-8000-000000000002'),
 ('a5000000-0000-4000-8000-000000000003','a2000000-0000-4000-8000-000000000002','a3000000-0000-4000-8000-000000000002','a4000000-0000-4000-8000-000000000003','a1000000-0000-4000-8000-000000000001'),
 ('a5000000-0000-4000-8000-000000000004','a2000000-0000-4000-8000-000000000003','a3000000-0000-4000-8000-000000000003','a4000000-0000-4000-8000-000000000004','a1000000-0000-4000-8000-000000000001'),
 ('a5000000-0000-4000-8000-000000000005','a2000000-0000-4000-8000-000000000004','a3000000-0000-4000-8000-000000000004','a4000000-0000-4000-8000-000000000005','a1000000-0000-4000-8000-000000000001');

set local role anon;
select is(
 (select count(*)::integer from public.crtv_public_award_results where season_id in ('a2000000-0000-4000-8000-000000000001','a2000000-0000-4000-8000-000000000002','a2000000-0000-4000-8000-000000000003','a2000000-0000-4000-8000-000000000004')),
 2,
 'public sees only closed and archived seasons'
);
select is(
 (select vote_count from public.crtv_public_award_results where season_id='a2000000-0000-4000-8000-000000000001'),
 2::bigint,
 'public sees the correct closed-season aggregate'
);
select is(
 (select vote_count from public.crtv_public_award_results where season_id='a2000000-0000-4000-8000-000000000002'),
 1::bigint,
 'public sees the correct archived-season aggregate'
);
select is_empty(
 $$select 1 from public.crtv_public_award_results where season_id in ('a2000000-0000-4000-8000-000000000003','a2000000-0000-4000-8000-000000000004')$$,
 'public cannot see voting-open or draft results'
);
reset role;

-- Votes from seasons that were open at migration time are still counted.
-- Closing the season later must reveal the already-maintained aggregate.
update public.crtv_award_seasons
set status='voting_closed'
where id='a2000000-0000-4000-8000-000000000003';
set local role anon;
select is(
 (select vote_count from public.crtv_public_award_results where season_id='a2000000-0000-4000-8000-000000000003'),
 1::bigint,
 'previously open season results become visible with the correct pre-existing total after closure'
);
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a1000000-0000-4000-8000-000000000001","role":"authenticated","app_metadata":{},"user_metadata":{}}';
select is(
 (select count(*)::integer from public.crtv_award_votes),
 4,
 'a member can still read only their own ballot rows'
);
select is_empty(
 $$select 1 from public.crtv_award_votes where user_id='a1000000-0000-4000-8000-000000000002'$$,
 'another member ballot remains private'
);
select is(
 (select count(*)::integer from public.crtv_public_award_results),
 3,
 'authenticated members can read only the closed, archived, and newly closed aggregates'
);
reset role;

-- Trigger correctness for insert, delete and nominee changes.
insert into public.crtv_award_votes (id,season_id,category_id,nominee_id,user_id)
values ('a5000000-0000-4000-8000-000000000006','a2000000-0000-4000-8000-000000000001','a3000000-0000-4000-8000-000000000001','a4000000-0000-4000-8000-000000000001','a1000000-0000-4000-8000-000000000003');
select is(
 (select vote_count from public.crtv_award_result_totals where season_id='a2000000-0000-4000-8000-000000000001' and nominee_id='a4000000-0000-4000-8000-000000000001'),
 3::bigint,
 'concurrent-safe upsert path increments totals on insert'
);
update public.crtv_award_votes
set nominee_id='a4000000-0000-4000-8000-000000000002'
where id='a5000000-0000-4000-8000-000000000002';
select is(
 (select vote_count from public.crtv_award_result_totals where season_id='a2000000-0000-4000-8000-000000000001' and nominee_id='a4000000-0000-4000-8000-000000000001'),
 2::bigint,
 'vote update decrements the previous nominee aggregate'
);
select is(
 (select vote_count from public.crtv_award_result_totals where season_id='a2000000-0000-4000-8000-000000000001' and nominee_id='a4000000-0000-4000-8000-000000000002'),
 1::bigint,
 'vote update increments the new nominee aggregate'
);
delete from public.crtv_award_votes where id='a5000000-0000-4000-8000-000000000006';
select is(
 (select vote_count from public.crtv_award_result_totals where season_id='a2000000-0000-4000-8000-000000000001' and nominee_id='a4000000-0000-4000-8000-000000000001'),
 1::bigint,
 'vote delete decrements aggregate totals'
);
select is(
 (select count(*)::integer from public.crtv_award_result_totals where season_id='a2000000-0000-4000-8000-000000000001' and nominee_id='a4000000-0000-4000-8000-000000000001'),
 1,
 'aggregate row remains while one vote exists'
);
select is(
 (select count(*)::integer from public.crtv_award_result_totals where vote_count < 0),
 0,
 'aggregate counts never become negative'
);
delete from public.crtv_award_votes where id='a5000000-0000-4000-8000-000000000001';
select is(
 (select count(*)::integer from public.crtv_award_result_totals where season_id='a2000000-0000-4000-8000-000000000001' and nominee_id='a4000000-0000-4000-8000-000000000001'),
 0,
 'aggregate row is removed when the final ballot is deleted'
);

delete from public.crtv_award_seasons
where id='a2000000-0000-4000-8000-000000000001';
select is(
 (select count(*)::integer from public.crtv_award_result_totals where season_id='a2000000-0000-4000-8000-000000000001'),
 0,
 'season cascade removes aggregates through cascaded ballot deletes'
);

select * from finish();
rollback;
