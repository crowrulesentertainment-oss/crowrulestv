-- Disposable-only concurrent workload fixture. Run after the pgTAP suite
-- (which rolls back its own fixtures) and after the aggregate migration.
insert into auth.users (id,aud,role,email,raw_app_meta_data,raw_user_meta_data)
select md5('crtv-award-concurrency-user-'||g)::uuid,
       'authenticated','authenticated',
       'concurrency-'||g||'@example.invalid','{}','{}'
from generate_series(1,32) g;

insert into public.crtv_award_seasons
 (id,season_key,title,starts_at,ends_at,voting_opens_at,voting_closes_at,status)
values
 ('b2000000-0000-4000-8000-000000000001','concurrency-test','Concurrency test',
  now()-interval '2 days',now()+interval '2 days',
  now()-interval '1 day',now()-interval '1 hour','voting_closed');

insert into public.crtv_award_categories (id,season_id,name)
values ('b3000000-0000-4000-8000-000000000001',
        'b2000000-0000-4000-8000-000000000001','Concurrency category');

insert into public.crtv_award_nominees (id,season_id,category_id,nominee_name)
values
 ('b4000000-0000-4000-8000-000000000001','b2000000-0000-4000-8000-000000000001','b3000000-0000-4000-8000-000000000001','Nominee A'),
 ('b4000000-0000-4000-8000-000000000002','b2000000-0000-4000-8000-000000000001','b3000000-0000-4000-8000-000000000001','Nominee B');

insert into public.crtv_award_votes (id,season_id,category_id,nominee_id,user_id)
select md5('crtv-award-concurrency-vote-'||g)::uuid,
       'b2000000-0000-4000-8000-000000000001',
       'b3000000-0000-4000-8000-000000000001',
       case when g%2=0 then 'b4000000-0000-4000-8000-000000000001'::uuid
            else 'b4000000-0000-4000-8000-000000000002'::uuid end,
       md5('crtv-award-concurrency-user-'||g)::uuid
from generate_series(1,32) g;
