-- CrowRules TV free CROW membership integration.
-- Existing shared membership plans for other CrowRules divisions are untouched.
create unique index if not exists membership_favorites_user_type_key_uidx
on public.membership_favorites(user_id,item_type,item_key)
where item_key is not null;

create or replace function public.crtv_join_free_membership()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_plan uuid;
  v_subscription uuid;
begin
  if v_user is null then raise exception 'You must sign in first.'; end if;
  select id into v_plan from public.membership_plans
  where plan_key='tv_crow' and site_key='tv' and is_active=true and price_cents=0 limit 1;
  if v_plan is null then raise exception 'The free CrowRules TV membership is not configured.'; end if;
  insert into public.membership_profiles(id,display_name)
  select v_user,coalesce(nullif(auth.jwt()->'user_metadata'->>'display_name',''),nullif(auth.jwt()->'user_metadata'->>'full_name',''),split_part(coalesce(auth.jwt()->>'email',''),'@',1))
  on conflict (id) do nothing;
  select id into v_subscription from public.membership_subscriptions
  where user_id=v_user and site_key='tv' and status='active' order by created_at desc limit 1;
  if v_subscription is null then
    insert into public.membership_subscriptions(user_id,plan_id,status,started_at,site_key,current_period_start)
    values(v_user,v_plan,'active',now(),'tv',now()) returning id into v_subscription;
  end if;
  return jsonb_build_object('subscription_id',v_subscription,'plan_id',v_plan,'site_key','tv','status','active');
end;
$$;
revoke all on function public.crtv_join_free_membership() from public,anon;
grant execute on function public.crtv_join_free_membership() to authenticated;

drop policy if exists "TV members read own membership profile" on public.membership_profiles;
create policy "TV members read own membership profile" on public.membership_profiles for select to authenticated using (id=auth.uid());
drop policy if exists "TV members insert own membership profile" on public.membership_profiles;
create policy "TV members insert own membership profile" on public.membership_profiles for insert to authenticated with check (id=auth.uid());
drop policy if exists "TV members update own membership profile" on public.membership_profiles;
create policy "TV members update own membership profile" on public.membership_profiles for update to authenticated using (id=auth.uid()) with check (id=auth.uid());
drop policy if exists "TV members read own subscriptions" on public.membership_subscriptions;
create policy "TV members read own subscriptions" on public.membership_subscriptions for select to authenticated using (user_id=auth.uid() and site_key='tv');
drop policy if exists "TV members manage own favorites" on public.membership_favorites;
create policy "TV members manage own favorites" on public.membership_favorites for all to authenticated using (user_id=auth.uid()) with check (user_id=auth.uid());
drop policy if exists "TV members manage own watch history" on public.membership_watch_history;
create policy "TV members manage own watch history" on public.membership_watch_history for all to authenticated using (user_id=auth.uid()) with check (user_id=auth.uid());

grant select,insert,update on public.membership_profiles to authenticated;
grant select on public.membership_subscriptions to authenticated;
grant select,insert,update,delete on public.membership_favorites to authenticated;
grant select,insert,update,delete on public.membership_watch_history to authenticated;
