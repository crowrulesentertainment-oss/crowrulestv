-- Community Experience 2.3
-- Streaks, referrals and annual ceremony metadata. Additive and rerunnable.
create table if not exists public.crtv_member_streaks (
 user_id uuid primary key references auth.users(id) on delete cascade,
 current_streak integer not null default 0 check(current_streak>=0),
 longest_streak integer not null default 0 check(longest_streak>=0),
 last_activity_date date,
 updated_at timestamptz not null default now()
);
alter table public.crtv_member_streaks enable row level security;
revoke all on public.crtv_member_streaks from anon,authenticated;
grant select on public.crtv_member_streaks to authenticated;
drop policy if exists "Members read own streak" on public.crtv_member_streaks;
create policy "Members read own streak" on public.crtv_member_streaks for select to authenticated using ((select auth.uid())=user_id);

create table if not exists public.crtv_member_referral_codes (
 user_id uuid primary key references auth.users(id) on delete cascade,
 referral_code text not null unique check(referral_code ~ '^[A-Z0-9]{8}$'),
 created_at timestamptz not null default now()
);
alter table public.crtv_member_referral_codes enable row level security;
revoke all on public.crtv_member_referral_codes from anon,authenticated;
grant select,insert on public.crtv_member_referral_codes to authenticated;
drop policy if exists "Members read own referral code" on public.crtv_member_referral_codes;
create policy "Members read own referral code" on public.crtv_member_referral_codes for select to authenticated using ((select auth.uid())=user_id);
drop policy if exists "Members create own referral code" on public.crtv_member_referral_codes;
create policy "Members create own referral code" on public.crtv_member_referral_codes for insert to authenticated with check ((select auth.uid())=user_id);

create table if not exists public.crtv_member_referrals (
 id uuid primary key default gen_random_uuid(),
 referrer_id uuid not null references auth.users(id) on delete cascade,
 referred_user_id uuid not null unique references auth.users(id) on delete cascade,
 referral_code text not null,
 status text not null default 'qualified' check(status='qualified'),
 created_at timestamptz not null default now(),
 qualified_at timestamptz not null default now(),
 check(referrer_id<>referred_user_id)
);
alter table public.crtv_member_referrals enable row level security;
revoke all on public.crtv_member_referrals from anon,authenticated;

alter table public.crtv_award_seasons
 add column if not exists ceremony_at timestamptz,
 add column if not exists ceremony_timezone text not null default 'America/Los_Angeles',
 add column if not exists ceremony_location text,
 add column if not exists ceremony_stream_url text,
 add column if not exists ceremony_notes text,
 add column if not exists ceremony_is_published boolean not null default false;

create or replace function public.crtv_record_member_activity_streak()
returns trigger language plpgsql security definer set search_path=''
as $$
declare v_user uuid; v_day date; v_current integer; v_badge text; v_name text; v_desc text; v_points integer;
begin
 v_user:=new.user_id;
 if tg_table_name='crtv_member_channel_visits' then v_day:=(new.visited_at at time zone 'UTC')::date;
 else v_day:=(new.created_at at time zone 'UTC')::date; end if;
 insert into public.crtv_member_streaks(user_id,current_streak,longest_streak,last_activity_date)
 values(v_user,1,1,v_day)
 on conflict(user_id) do update set
 current_streak=case when public.crtv_member_streaks.last_activity_date=v_day then public.crtv_member_streaks.current_streak when public.crtv_member_streaks.last_activity_date=v_day-1 then public.crtv_member_streaks.current_streak+1 else 1 end,
 longest_streak=greatest(public.crtv_member_streaks.longest_streak,case when public.crtv_member_streaks.last_activity_date=v_day then public.crtv_member_streaks.current_streak when public.crtv_member_streaks.last_activity_date=v_day-1 then public.crtv_member_streaks.current_streak+1 else 1 end),
 last_activity_date=greatest(public.crtv_member_streaks.last_activity_date,v_day),updated_at=now();
 select current_streak into v_current from public.crtv_member_streaks where user_id=v_user;
 if v_current>=30 then v_badge:='streak-30';v_name:='CrowPass 30-Day Streak';v_desc:='Showed up for the CrowRules TV community across 30 consecutive days.';v_points:=250;
 elsif v_current>=7 then v_badge:='streak-7';v_name:='CrowPass 7-Day Streak';v_desc:='Showed up for the CrowRules TV community across 7 consecutive days.';v_points:=100;
 elsif v_current>=3 then v_badge:='streak-3';v_name:='CrowPass 3-Day Streak';v_desc:='Showed up for the CrowRules TV community across 3 consecutive days.';v_points:=40;
 else return new; end if;
 insert into public.crtv_crowpass_achievements(code,name,description,icon,points,criteria,is_active) values(v_badge,v_name,v_desc,'🔥',v_points,jsonb_build_object('streak_days',case when v_badge='streak-30' then 30 when v_badge='streak-7' then 7 else 3 end),true) on conflict(code) do nothing;
 insert into public.crtv_member_achievements(user_id,achievement_id,note) select v_user,a.id,'Automatically awarded for a consecutive-day CrowPass streak.' from public.crtv_crowpass_achievements a where a.code=v_badge on conflict(user_id,achievement_id) do nothing;
 return new;
end $$;
revoke all on function public.crtv_record_member_activity_streak() from public,anon,authenticated;
drop trigger if exists crtv_streak_on_channel_visit on public.crtv_member_channel_visits;
create trigger crtv_streak_on_channel_visit after insert on public.crtv_member_channel_visits for each row execute function public.crtv_record_member_activity_streak();
drop trigger if exists crtv_streak_on_poll_vote on public.crtv_community_poll_votes;
create trigger crtv_streak_on_poll_vote after insert on public.crtv_community_poll_votes for each row execute function public.crtv_record_member_activity_streak();

create or replace function public.crtv_claim_member_referral(p_code text)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_user uuid:=auth.uid(); v_referrer uuid; v_code text:=upper(trim(p_code)); v_active boolean; v_achievement uuid;
begin
 if v_user is null then raise exception 'Sign in to claim a referral.'; end if;
 if v_code !~ '^[A-Z0-9]{8}$' then raise exception 'Enter a valid 8-character referral code.'; end if;
 select exists(select 1 from public.membership_subscriptions s where s.user_id=v_user and s.site_key='tv' and s.status in ('active','trialing')) into v_active;
 if not v_active then raise exception 'An active free CrowRules TV membership is required to claim a referral.'; end if;
 select user_id into v_referrer from public.crtv_member_referral_codes where referral_code=v_code;
 if v_referrer is null then raise exception 'That referral code was not found.'; end if;
 if v_referrer=v_user then raise exception 'You cannot use your own referral code.'; end if;
 if exists(select 1 from public.crtv_member_referrals where referred_user_id=v_user) then raise exception 'A referral code has already been claimed for this account.'; end if;
 insert into public.crtv_member_referrals(referrer_id,referred_user_id,referral_code) values(v_referrer,v_user,v_code);
 insert into public.crtv_crowpass_achievements(code,name,description,icon,points,criteria,is_active)
 values('community-referral','Community Builder','Helped welcome a new active member to CrowRules TV.','🤝',100,'{"referral":"qualified"}'::jsonb,true)
 on conflict(code) do nothing;
 select id into v_achievement from public.crtv_crowpass_achievements where code='community-referral';
 insert into public.crtv_member_achievements(user_id,achievement_id,note) values(v_referrer,v_achievement,'Qualified community referral.') on conflict(user_id,achievement_id) do nothing;
 return jsonb_build_object('success',true,'message','Referral accepted. The inviting member has been recognized.');
end $$;
revoke all on function public.crtv_claim_member_referral(text) from public,anon;
grant execute on function public.crtv_claim_member_referral(text) to authenticated;

create or replace function public.crtv_get_my_referral_stats()
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_user uuid:=auth.uid(); v_code text; v_count integer;
begin
 if v_user is null then raise exception 'Sign in required.'; end if;
 insert into public.crtv_member_referral_codes(user_id,referral_code)
 values(v_user,upper(substr(encode(gen_random_bytes(8),'hex'),1,8)))
 on conflict(user_id) do nothing;
 select referral_code into v_code from public.crtv_member_referral_codes where user_id=v_user;
 select count(*) into v_count from public.crtv_member_referrals where referrer_id=v_user;
 return jsonb_build_object('code',v_code,'qualified_referrals',v_count,'share_url','https://crowrulesentertainment-oss.github.io/crowrulestv/membership.html?ref='||v_code);
end $$;
revoke all on function public.crtv_get_my_referral_stats() from public,anon;
grant execute on function public.crtv_get_my_referral_stats() to authenticated;

-- Harden privileged routines: keep SECURITY DEFINER code in the non-exposed private schema.
grant usage on schema private to authenticated;
create or replace function private.crtv_record_member_activity_streak()
returns trigger language plpgsql security definer set search_path=''
as $$
declare v_user uuid; v_day date; v_current integer; v_badge text; v_name text; v_desc text; v_points integer;
begin
 v_user:=new.user_id;
 if tg_table_name='crtv_member_channel_visits' then v_day:=(new.visited_at at time zone 'UTC')::date;
 else v_day:=(new.created_at at time zone 'UTC')::date; end if;
 insert into public.crtv_member_streaks(user_id,current_streak,longest_streak,last_activity_date) values(v_user,1,1,v_day)
 on conflict(user_id) do update set
 current_streak=case when public.crtv_member_streaks.last_activity_date=v_day then public.crtv_member_streaks.current_streak when public.crtv_member_streaks.last_activity_date=v_day-1 then public.crtv_member_streaks.current_streak+1 else 1 end,
 longest_streak=greatest(public.crtv_member_streaks.longest_streak,case when public.crtv_member_streaks.last_activity_date=v_day then public.crtv_member_streaks.current_streak when public.crtv_member_streaks.last_activity_date=v_day-1 then public.crtv_member_streaks.current_streak+1 else 1 end),
 last_activity_date=greatest(public.crtv_member_streaks.last_activity_date,v_day),updated_at=now();
 select current_streak into v_current from public.crtv_member_streaks where user_id=v_user;
 if v_current>=30 then v_badge:='streak-30';v_name:='CrowPass 30-Day Streak';v_desc:='Showed up for the CrowRules TV community across 30 consecutive days.';v_points:=250;
 elsif v_current>=7 then v_badge:='streak-7';v_name:='CrowPass 7-Day Streak';v_desc:='Showed up for the CrowRules TV community across 7 consecutive days.';v_points:=100;
 elsif v_current>=3 then v_badge:='streak-3';v_name:='CrowPass 3-Day Streak';v_desc:='Showed up for the CrowRules TV community across 3 consecutive days.';v_points:=40;
 else return new; end if;
 insert into public.crtv_crowpass_achievements(code,name,description,icon,points,criteria,is_active) values(v_badge,v_name,v_desc,'🔥',v_points,jsonb_build_object('streak_days',case when v_badge='streak-30' then 30 when v_badge='streak-7' then 7 else 3 end),true) on conflict(code) do nothing;
 insert into public.crtv_member_achievements(user_id,achievement_id,note) select v_user,a.id,'Automatically awarded for a consecutive-day CrowPass streak.' from public.crtv_crowpass_achievements a where a.code=v_badge on conflict(user_id,achievement_id) do nothing;
 return new;
end $$;
revoke all on function private.crtv_record_member_activity_streak() from public,anon,authenticated;
drop trigger if exists crtv_streak_on_channel_visit on public.crtv_member_channel_visits;
create trigger crtv_streak_on_channel_visit after insert on public.crtv_member_channel_visits for each row execute function private.crtv_record_member_activity_streak();
drop trigger if exists crtv_streak_on_poll_vote on public.crtv_community_poll_votes;
create trigger crtv_streak_on_poll_vote after insert on public.crtv_community_poll_votes for each row execute function private.crtv_record_member_activity_streak();

create or replace function private.crtv_claim_member_referral_impl(p_code text)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_user uuid:=auth.uid(); v_referrer uuid; v_code text:=upper(trim(p_code)); v_active boolean; v_achievement uuid;
begin
 if v_user is null then raise exception 'Sign in to claim a referral.'; end if;
 if v_code !~ '^[A-Z0-9]{8}$' then raise exception 'Enter a valid 8-character referral code.'; end if;
 select exists(select 1 from public.membership_subscriptions s where s.user_id=v_user and s.site_key='tv' and s.status in ('active','trialing')) into v_active;
 if not v_active then raise exception 'An active free CrowRules TV membership is required to claim a referral.'; end if;
 select user_id into v_referrer from public.crtv_member_referral_codes where referral_code=v_code;
 if v_referrer is null then raise exception 'That referral code was not found.'; end if;
 if v_referrer=v_user then raise exception 'You cannot use your own referral code.'; end if;
 if exists(select 1 from public.crtv_member_referrals where referred_user_id=v_user) then raise exception 'A referral code has already been claimed for this account.'; end if;
 insert into public.crtv_member_referrals(referrer_id,referred_user_id,referral_code) values(v_referrer,v_user,v_code);
 insert into public.crtv_crowpass_achievements(code,name,description,icon,points,criteria,is_active) values('community-referral','Community Builder','Helped welcome a new active member to CrowRules TV.','🤝',100,'{"referral":"qualified"}'::jsonb,true) on conflict(code) do nothing;
 select id into v_achievement from public.crtv_crowpass_achievements where code='community-referral';
 insert into public.crtv_member_achievements(user_id,achievement_id,note) values(v_referrer,v_achievement,'Qualified community referral.') on conflict(user_id,achievement_id) do nothing;
 return jsonb_build_object('success',true,'message','Referral accepted. The inviting member has been recognized.');
end $$;
revoke all on function private.crtv_claim_member_referral_impl(text) from public,anon;
grant execute on function private.crtv_claim_member_referral_impl(text) to authenticated;
create or replace function public.crtv_claim_member_referral(p_code text) returns jsonb language sql security invoker set search_path='' as $$ select private.crtv_claim_member_referral_impl(p_code); $$;
revoke all on function public.crtv_claim_member_referral(text) from public,anon;
grant execute on function public.crtv_claim_member_referral(text) to authenticated;

create or replace function private.crtv_get_my_referral_stats_impl()
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_user uuid:=auth.uid(); v_code text; v_count integer;
begin
 if v_user is null then raise exception 'Sign in required.'; end if;
 insert into public.crtv_member_referral_codes(user_id,referral_code) values(v_user,upper(substr(md5(random()::text||clock_timestamp()::text),1,8))) on conflict(user_id) do nothing;
 select referral_code into v_code from public.crtv_member_referral_codes where user_id=v_user;
 select count(*) into v_count from public.crtv_member_referrals where referrer_id=v_user;
 return jsonb_build_object('code',v_code,'qualified_referrals',v_count,'share_url','https://crowrulesentertainment-oss.github.io/crowrulestv/membership.html?ref='||v_code);
end $$;
revoke all on function private.crtv_get_my_referral_stats_impl() from public,anon;
grant execute on function private.crtv_get_my_referral_stats_impl() to authenticated;
create or replace function public.crtv_get_my_referral_stats() returns jsonb language sql security invoker set search_path='' as $$ select private.crtv_get_my_referral_stats_impl(); $$;
revoke all on function public.crtv_get_my_referral_stats() from public,anon;
grant execute on function public.crtv_get_my_referral_stats() to authenticated;

-- Remove the replaced public trigger function after its triggers point at private.
drop function if exists public.crtv_record_member_activity_streak();

create table if not exists public.crtv_member_streak_checkins (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 checkin_date date not null default (now() at time zone 'UTC')::date,
 created_at timestamptz not null default now(),
 unique(user_id,checkin_date)
);
alter table public.crtv_member_streak_checkins enable row level security;
revoke all on public.crtv_member_streak_checkins from anon,authenticated;
grant select on public.crtv_member_streak_checkins to authenticated;
drop policy if exists "Members read own checkins" on public.crtv_member_streak_checkins;
create policy "Members read own checkins" on public.crtv_member_streak_checkins for select to authenticated using ((select auth.uid())=user_id);
drop trigger if exists crtv_streak_on_daily_checkin on public.crtv_member_streak_checkins;
create trigger crtv_streak_on_daily_checkin after insert on public.crtv_member_streak_checkins for each row execute function private.crtv_record_member_activity_streak();

create or replace function private.crtv_daily_checkin_impl()
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_user uuid:=auth.uid(); v_active boolean; v_inserted integer; v_streak integer;
begin
 if v_user is null then raise exception 'Sign in to check in.'; end if;
 select exists(select 1 from public.membership_subscriptions s where s.user_id=v_user and s.site_key='tv' and s.status in ('active','trialing')) into v_active;
 if not v_active then raise exception 'An active free CrowRules TV membership is required.'; end if;
 insert into public.crtv_member_streak_checkins(user_id,checkin_date) values(v_user,(now() at time zone 'UTC')::date) on conflict(user_id,checkin_date) do nothing;
 get diagnostics v_inserted=row_count;
 select current_streak into v_streak from public.crtv_member_streaks where user_id=v_user;
 return jsonb_build_object('success',v_inserted=1,'already_checked_in',v_inserted=0,'current_streak',coalesce(v_streak,0),'message',case when v_inserted=1 then 'Daily check-in recorded. Keep your streak going!' else 'You have already checked in today. Come back tomorrow!' end);
end $$;
revoke all on function private.crtv_daily_checkin_impl() from public,anon;
grant execute on function private.crtv_daily_checkin_impl() to authenticated;
create or replace function public.crtv_daily_checkin() returns jsonb language sql security invoker set search_path='' as $$ select private.crtv_daily_checkin_impl(); $$;
revoke all on function public.crtv_daily_checkin() from public,anon;
grant execute on function public.crtv_daily_checkin() to authenticated;

-- Referral codes are minted only by the private RPC; members cannot choose or overwrite their own codes.
revoke insert on public.crtv_member_referral_codes from authenticated;
drop policy if exists "Members create own referral code" on public.crtv_member_referral_codes;
drop policy if exists "No direct member referral access" on public.crtv_member_referrals;
create policy "No direct member referral access" on public.crtv_member_referrals for select to authenticated using (false);
