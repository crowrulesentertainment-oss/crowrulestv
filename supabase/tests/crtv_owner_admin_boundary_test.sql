-- CrowRules TV owner/admin governance boundary tests.
-- Run with: supabase test db
begin;
select plan(20);

select ok(not has_function_privilege('anon','private.crtv_is_network_owner()','execute'), 'anonymous clients cannot execute the owner authorization helper');
select ok(not has_function_privilege('anon','public.crtv_increment_channel_view_total()','execute'), 'anonymous clients cannot invoke the trigger-only channel view counter');
select ok(not has_table_privilege('anon','public.crtv_network_governance','select'),
  'anonymous clients cannot read governance settings');
select ok(has_table_privilege('authenticated','public.crtv_network_governance','select'),
  'authenticated clients have a grant; RLS decides which owners can read');
select ok(not has_table_privilege('authenticated','public.crtv_network_governance_audit','insert'),
  'browser clients cannot forge governance audit rows');

set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-4111-8111-111111111111","app_metadata":{"role":"network_owner"},"user_metadata":{}}';
select ok(private.crtv_is_network_owner(), 'trusted network_owner claim is recognized');
select ok(private.crtv_is_network_admin(), 'network_owner retains operational administrator access');
select throws_ok($q$select public.crtv_admin_review_creator_application('11111111-1111-4111-8111-111111111111','not-a-decision',null)$q$,'22023',null,'network_owner retains administrator RPC access');
select throws_ok($q$select private.crtv_award_hall_of_fame_entry('','','',null,2026,null,null,false)$q$,'P0001',null,'network_owner passes the Hall of Fame administrator authorization gate');
select lives_ok(
  $$insert into public.crtv_network_governance(setting_key,setting_value,description)
    values ('boundary_test', '{"enabled":true}'::jsonb, 'temporary pgTAP row')$$,
  'network owner can create governance settings');
select is((select count(*)::integer from public.crtv_network_governance_audit where actor_user_id is null and action='setting_insert' and details->>'setting_key'='boundary_test'),1,'governance setting writes are automatically audited');
select results_eq(
  $$select setting_value::text from public.crtv_network_governance where setting_key='boundary_test'$$,
  array['{"enabled": true}'],
  'network owner can read governance settings');

set local request.jwt.claims = '{"sub":"22222222-2222-4222-8222-222222222222","app_metadata":{"role":"network_admin"},"user_metadata":{}}';
select ok(not private.crtv_is_network_owner(), 'network_admin is not a network owner');
select ok(private.crtv_is_network_admin(), 'network_admin retains operational administrator access');
select throws_ok($q$select public.crtv_admin_review_creator_application('11111111-1111-4111-8111-111111111111','not-a-decision',null)$q$,'22023',null,'network_admin passes the trusted authorization gate for creator application review');
select throws_ok($q$select public.crtv_admin_schedule_approved_episode('11111111-1111-4111-8111-111111111111','channel',null,1,false)$q$,'P0001',null,'network_admin passes the trusted authorization gate for episode scheduling');
select is_empty(
  $$select setting_key from public.crtv_network_governance where setting_key='boundary_test'$$,
  'network_admin cannot read owner-only governance settings');
select throws_ok(
  $$insert into public.crtv_network_governance(setting_key,setting_value)
    values ('admin_must_be_denied', '{}'::jsonb)$$,
  '42501', null,
  'network_admin cannot create governance settings');

set local request.jwt.claims = '{"sub":"33333333-3333-4333-8333-333333333333","app_metadata":{},"user_metadata":{"role":"network_owner"}}';
select ok(not private.crtv_is_network_owner(), 'user_metadata role spoofing does not grant owner authority');
select throws_ok($q$select public.crtv_admin_review_creator_application('11111111-1111-4111-8111-111111111111','not-a-decision',null)$q$,'42501',null,'user_metadata spoofing cannot pass an administrator RPC authorization gate');

select * from finish();
rollback;
