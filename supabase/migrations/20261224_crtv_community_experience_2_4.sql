-- Community Experience 2.4: free CrowPass rewards, creator appreciation, certificates and Hall of Fame.
create table if not exists public.crtv_crowpass_rewards (
 id uuid primary key default gen_random_uuid(), code text not null unique, title text not null, description text,
 icon text default '🎁', point_cost integer not null check(point_cost>=0), reward_type text not null default 'digital',
 fulfillment_note text, max_per_member integer not null default 1 check(max_per_member between 1 and 100),
 is_published boolean not null default false, sort_order integer not null default 100,
 created_at timestamptz not null default now(), created_by uuid references auth.users(id)
);
alter table public.crtv_crowpass_rewards enable row level security;
revoke all on public.crtv_crowpass_rewards from anon,authenticated;
grant select on public.crtv_crowpass_rewards to anon,authenticated;
grant insert,update,delete on public.crtv_crowpass_rewards to authenticated;
create policy "Public reads published CrowPass rewards" on public.crtv_crowpass_rewards for select to anon,authenticated using (is_published=true);
create policy "Network admins manage CrowPass rewards" on public.crtv_crowpass_rewards for all to authenticated using ((select auth.jwt()->'app_metadata'->>'role') in ('network_admin','network_owner')) with check ((select auth.jwt()->'app_metadata'->>'role') in ('network_admin','network_owner'));

create table if not exists public.crtv_crowpass_ledger (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
 points_delta integer not null check(points_delta<>0), entry_type text not null check(entry_type in ('achievement_earned','reward_redeemed','admin_adjustment')),
 source_key text not null unique, description text, created_at timestamptz not null default now()
);
alter table public.crtv_crowpass_ledger enable row level security;
revoke all on public.crtv_crowpass_ledger from anon,authenticated;
grant select on public.crtv_crowpass_ledger to authenticated;
create policy "Members read own CrowPass ledger" on public.crtv_crowpass_ledger for select to authenticated using ((select auth.uid())=user_id);

create table if not exists public.crtv_crowpass_redemptions (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
 reward_id uuid not null references public.crtv_crowpass_rewards(id), points_spent integer not null check(points_spent>=0),
 status text not null default 'pending' check(status in ('pending','approved','fulfilled','declined')),
 member_note text, admin_note text, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
alter table public.crtv_crowpass_redemptions enable row level security;
revoke all on public.crtv_crowpass_redemptions from anon,authenticated;
grant select,update on public.crtv_crowpass_redemptions to authenticated;
create policy "Members read own reward redemptions" on public.crtv_crowpass_redemptions for select to authenticated using ((select auth.uid())=user_id);
create policy "Network admins manage reward redemptions" on public.crtv_crowpass_redemptions for all to authenticated using ((select auth.jwt()->'app_metadata'->>'role') in ('network_admin','network_owner')) with check ((select auth.jwt()->'app_metadata'->>'role') in ('network_admin','network_owner'));

create table if not exists public.crtv_member_certificates (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
 achievement_id uuid not null references public.crtv_crowpass_achievements(id), certificate_code text not null unique,
 display_name_snapshot text not null, achievement_name_snapshot text not null, issued_at timestamptz not null default now(),
 unique(user_id,achievement_id)
);
alter table public.crtv_member_certificates enable row level security;
revoke all on public.crtv_member_certificates from anon,authenticated;
grant select on public.crtv_member_certificates to authenticated;
create policy "Members read own certificates" on public.crtv_member_certificates for select to authenticated using ((select auth.uid())=user_id);
create policy "Public certificate verification" on public.crtv_member_certificates for select to anon using (true);
grant select(certificate_code,display_name_snapshot,achievement_name_snapshot,issued_at) on public.crtv_member_certificates to anon;
create view public.crtv_public_certificate_verifications with (security_invoker=true) as
select certificate_code,display_name_snapshot,achievement_name_snapshot,issued_at from public.crtv_member_certificates;
revoke all on public.crtv_public_certificate_verifications from public;
grant select on public.crtv_public_certificate_verifications to anon,authenticated;

create table if not exists public.crtv_creator_appreciations (
 id uuid primary key default gen_random_uuid(), creator_profile_id uuid not null references public.crtv_creator_profiles(id) on delete cascade,
 member_user_id uuid not null references auth.users(id) on delete cascade, appreciation_points integer not null default 5 check(appreciation_points=5),
 created_at timestamptz not null default now()
);
create unique index if not exists crtv_creator_appreciation_daily_unique on public.crtv_creator_appreciations(creator_profile_id,member_user_id,((created_at at time zone 'UTC')::date));
alter table public.crtv_creator_appreciations enable row level security;
revoke all on public.crtv_creator_appreciations from anon,authenticated;

create table if not exists public.crtv_creator_appreciation_totals (
 creator_profile_id uuid primary key references public.crtv_creator_profiles(id) on delete cascade,
 appreciation_points bigint not null default 0, appreciation_count bigint not null default 0, updated_at timestamptz not null default now()
);
alter table public.crtv_creator_appreciation_totals enable row level security;
revoke all on public.crtv_creator_appreciation_totals from anon,authenticated;
grant select on public.crtv_creator_appreciation_totals to anon,authenticated;
create policy "Public reads creator appreciation totals" on public.crtv_creator_appreciation_totals for select to anon,authenticated using (exists(select 1 from public.crtv_creator_profiles p where p.id=creator_profile_id and p.is_published=true and p.approval_status='approved'));

create table if not exists public.crtv_hall_of_fame (
 id uuid primary key default gen_random_uuid(), display_name text not null, member_username text, honor_title text not null,
 citation text, award_year integer not null check(award_year between 2000 and 2200), image_url text, profile_url text,
 is_published boolean not null default false, display_order integer not null default 100, created_at timestamptz not null default now(),
 created_by uuid references auth.users(id)
);
alter table public.crtv_hall_of_fame enable row level security;
revoke all on public.crtv_hall_of_fame from anon,authenticated;
grant select,insert,update,delete on public.crtv_hall_of_fame to authenticated;
create policy "Public reads published Hall of Fame" on public.crtv_hall_of_fame for select to anon,authenticated using (is_published=true);
create policy "Network admins manage Hall of Fame" on public.crtv_hall_of_fame for all to authenticated using ((select auth.jwt()->'app_metadata'->>'role') in ('network_admin','network_owner')) with check ((select auth.jwt()->'app_metadata'->>'role') in ('network_admin','network_owner'));

create or replace function private.crtv_award_crowpass_points()
returns trigger language plpgsql security definer set search_path=''
as $$
declare v_points integer; v_name text;
begin
 select points,name into v_points,v_name from public.crtv_crowpass_achievements where id=new.achievement_id;
 if coalesce(v_points,0)>0 then
  insert into public.crtv_crowpass_ledger(user_id,points_delta,entry_type,source_key,description)
  values(new.user_id,v_points,'achievement_earned','achievement:'||new.id::text,'Earned: '||coalesce(v_name,'CrowPass achievement')) on conflict(source_key) do nothing;
 end if;
 return new;
end $$;
revoke all on function private.crtv_award_crowpass_points() from public,anon,authenticated;
create trigger crtv_award_points_after_achievement after insert on public.crtv_member_achievements for each row execute function private.crtv_award_crowpass_points();
insert into public.crtv_crowpass_ledger(user_id,points_delta,entry_type,source_key,description)
select ma.user_id,a.points,'achievement_earned','achievement:'||ma.id::text,'Backfilled: '||a.name from public.crtv_member_achievements ma join public.crtv_crowpass_achievements a on a.id=ma.achievement_id where a.points>0 on conflict(source_key) do nothing;

create or replace function private.crtv_redeem_crowpass_reward_impl(p_reward_id uuid,p_note text default null)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_user uuid:=auth.uid(); v_active boolean; v_reward public.crtv_crowpass_rewards%rowtype; v_balance integer; v_used integer; v_redemption uuid;
begin
 if v_user is null then raise exception 'Sign in to redeem a CrowPass reward.'; end if;
 select exists(select 1 from public.membership_subscriptions s where s.user_id=v_user and s.site_key='tv' and s.status in ('active','trialing')) into v_active;
 if not v_active then raise exception 'An active free CrowRules TV membership is required.'; end if;
 select * into v_reward from public.crtv_crowpass_rewards where id=p_reward_id and is_published=true for update;
 if not found then raise exception 'This reward is not currently available.'; end if;
 perform pg_advisory_xact_lock(hashtextextended(v_user::text,0));
 select coalesce(sum(points_delta),0)::integer into v_balance from public.crtv_crowpass_ledger where user_id=v_user;
 select count(*) into v_used from public.crtv_crowpass_redemptions where user_id=v_user and reward_id=p_reward_id and status<>'declined';
 if v_used>=v_reward.max_per_member then raise exception 'You have already reached the redemption limit for this reward.'; end if;
 if v_balance<v_reward.point_cost then raise exception 'You do not have enough CrowPass points for this reward.'; end if;
 insert into public.crtv_crowpass_redemptions(user_id,reward_id,points_spent,member_note) values(v_user,p_reward_id,v_reward.point_cost,left(nullif(trim(p_note),''),500)) returning id into v_redemption;
 if v_reward.point_cost>0 then insert into public.crtv_crowpass_ledger(user_id,points_delta,entry_type,source_key,description) values(v_user,-v_reward.point_cost,'reward_redeemed','redemption:'||v_redemption::text,'Redeemed: '||v_reward.title); end if;
 return jsonb_build_object('success',true,'redemption_id',v_redemption,'points_spent',v_reward.point_cost,'balance',v_balance-v_reward.point_cost,'message','Reward request submitted. Check My CrowPass for its status.');
end $$;
revoke all on function private.crtv_redeem_crowpass_reward_impl(uuid,text) from public,anon;
grant execute on function private.crtv_redeem_crowpass_reward_impl(uuid,text) to authenticated;
create or replace function public.crtv_redeem_crowpass_reward(p_reward_id uuid,p_note text default null)
returns jsonb language sql security invoker set search_path='' as $$ select private.crtv_redeem_crowpass_reward_impl(p_reward_id,p_note); $$;
revoke all on function public.crtv_redeem_crowpass_reward(uuid,text) from public,anon;
grant execute on function public.crtv_redeem_crowpass_reward(uuid,text) to authenticated;

create or replace function private.crtv_issue_my_crowpass_certificates_impl()
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_user uuid:=auth.uid(); v_name text; v_count integer;
begin
 if v_user is null then raise exception 'Sign in required.'; end if;
 select coalesce(nullif(display_name,''),nullif(username,''),'CrowRules TV Member') into v_name from public.membership_profiles where id=v_user;
 insert into public.crtv_member_certificates(user_id,achievement_id,certificate_code,display_name_snapshot,achievement_name_snapshot)
 select ma.user_id,ma.achievement_id,upper(substr(encode(gen_random_bytes(16),'hex'),1,16)),coalesce(v_name,'CrowRules TV Member'),a.name
 from public.crtv_member_achievements ma join public.crtv_crowpass_achievements a on a.id=ma.achievement_id where ma.user_id=v_user on conflict(user_id,achievement_id) do nothing;
 get diagnostics v_count=row_count;
 return jsonb_build_object('success',true,'issued_count',v_count);
end $$;
revoke all on function private.crtv_issue_my_crowpass_certificates_impl() from public,anon;
grant execute on function private.crtv_issue_my_crowpass_certificates_impl() to authenticated;
create or replace function public.crtv_issue_my_crowpass_certificates()
returns jsonb language sql security invoker set search_path='' as $$ select private.crtv_issue_my_crowpass_certificates_impl(); $$;
revoke all on function public.crtv_issue_my_crowpass_certificates() from public,anon;
grant execute on function public.crtv_issue_my_crowpass_certificates() to authenticated;

create or replace function private.crtv_appreciate_creator_impl(p_creator_id uuid)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_user uuid:=auth.uid(); v_active boolean; v_inserted uuid;
begin
 if v_user is null then raise exception 'Sign in to appreciate a creator.'; end if;
 select exists(select 1 from public.membership_subscriptions s where s.user_id=v_user and s.site_key='tv' and s.status in ('active','trialing')) into v_active;
 if not v_active then raise exception 'An active free CrowRules TV membership is required.'; end if;
 if not exists(select 1 from public.crtv_creator_profiles p where p.id=p_creator_id and p.is_published=true and p.approval_status='approved') then raise exception 'Creator profile is not available.'; end if;
 insert into public.crtv_creator_appreciations(creator_profile_id,member_user_id) values(p_creator_id,v_user) on conflict do nothing returning id into v_inserted;
 if v_inserted is null then raise exception 'You already appreciated this creator today. You can appreciate them again tomorrow.'; end if;
 return jsonb_build_object('success',true,'message','Creator appreciation recorded. Thanks for supporting the people behind the programming.');
end $$;
revoke all on function private.crtv_appreciate_creator_impl(uuid) from public,anon;
grant execute on function private.crtv_appreciate_creator_impl(uuid) to authenticated;
create or replace function public.crtv_appreciate_creator(p_creator_id uuid)
returns jsonb language sql security invoker set search_path='' as $$ select private.crtv_appreciate_creator_impl(p_creator_id); $$;
revoke all on function public.crtv_appreciate_creator(uuid) from public,anon;
grant execute on function public.crtv_appreciate_creator(uuid) to authenticated;

create or replace function private.crtv_record_creator_appreciation_total()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
 insert into public.crtv_creator_appreciation_totals(creator_profile_id,appreciation_points,appreciation_count,updated_at)
 values(new.creator_profile_id,new.appreciation_points,1,now())
 on conflict(creator_profile_id) do update set appreciation_points=public.crtv_creator_appreciation_totals.appreciation_points+new.appreciation_points,appreciation_count=public.crtv_creator_appreciation_totals.appreciation_count+1,updated_at=now();
 return new;
end $$;
revoke all on function private.crtv_record_creator_appreciation_total() from public,anon,authenticated;
create trigger crtv_creator_appreciation_total_insert after insert on public.crtv_creator_appreciations for each row execute function private.crtv_record_creator_appreciation_total();
insert into public.crtv_creator_appreciation_totals(creator_profile_id,appreciation_points,appreciation_count)
select creator_profile_id,sum(appreciation_points),count(*) from public.crtv_creator_appreciations group by creator_profile_id
on conflict(creator_profile_id) do update set appreciation_points=excluded.appreciation_points,appreciation_count=excluded.appreciation_count,updated_at=now();

create or replace function private.crtv_award_hall_of_fame_entry(p_display_name text,p_username text,p_title text,p_citation text,p_year integer,p_image text,p_profile text,p_publish boolean)
returns uuid language plpgsql security definer set search_path=''
as $$
declare v_role text:=auth.jwt()->'app_metadata'->>'role'; v_id uuid;
begin
 if v_role not in ('network_admin','network_owner') then raise exception 'Network administrator access required.'; end if;
 if nullif(trim(p_display_name),'') is null or nullif(trim(p_title),'') is null then raise exception 'Name and honor title are required.'; end if;
 insert into public.crtv_hall_of_fame(display_name,member_username,honor_title,citation,award_year,image_url,profile_url,is_published,created_by)
 values(left(trim(p_display_name),120),nullif(left(trim(p_username),80),''),left(trim(p_title),160),nullif(left(trim(p_citation),1000),''),p_year,nullif(left(trim(p_image),1000),''),nullif(left(trim(p_profile),1000),''),coalesce(p_publish,false),auth.uid()) returning id into v_id;
 return v_id;
end $$;
revoke all on function private.crtv_award_hall_of_fame_entry(text,text,text,text,integer,text,text,boolean) from public,anon,authenticated;
grant execute on function private.crtv_award_hall_of_fame_entry(text,text,text,text,integer,text,text,boolean) to authenticated;
create or replace function public.crtv_award_hall_of_fame_entry(p_display_name text,p_username text,p_title text,p_citation text,p_year integer,p_image text default null,p_profile text default null,p_publish boolean default false)
returns uuid language sql security invoker set search_path='' as $$ select private.crtv_award_hall_of_fame_entry(p_display_name,p_username,p_title,p_citation,p_year,p_image,p_profile,p_publish); $$;
revoke all on function public.crtv_award_hall_of_fame_entry(text,text,text,text,integer,text,text,boolean) from public,anon;
grant execute on function public.crtv_award_hall_of_fame_entry(text,text,text,text,integer,text,text,boolean) to authenticated;
grant usage on schema private to authenticated;

insert into public.crtv_crowpass_rewards(code,title,description,icon,point_cost,reward_type,fulfillment_note,max_per_member,is_published,sort_order)
values
 ('digital-wallpaper','CrowRules TV Digital Wallpaper Pack','Network-themed wallpapers for desktop and mobile.','🖥️',25,'digital','Download details provided after approval.',5,true,10),
 ('crowpass-profile-frame','CrowPass Profile Frame','A special recognition frame for your public member profile.','🪶',50,'profile','Mission Control will apply the frame to your member profile.',1,true,20),
 ('creator-shoutout','Creator Appreciation Spotlight Entry','Submit a creator appreciation note for possible network spotlight consideration.','🎬',75,'recognition','Editorial review required; placement is not guaranteed.',2,true,30),
 ('community-certificate','Digital Recognition Certificate','Request a printable certificate for a community contribution.','🏅',100,'certificate','Certificate issued after review.',3,true,40)
on conflict(code) do nothing;

-- Explicitly deny direct API access to raw appreciation events; public totals are exposed separately.
create policy "No direct creator appreciation access" on public.crtv_creator_appreciations for all to anon,authenticated using (false) with check (false);

-- Refund points automatically when an administrator declines a reward request.
create or replace function private.crtv_refund_declined_crowpass_redemption()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
 if new.status='declined' and old.status is distinct from 'declined' and new.points_spent>0 then
  insert into public.crtv_crowpass_ledger(user_id,points_delta,entry_type,source_key,description)
  values(new.user_id,new.points_spent,'admin_adjustment','refund:'||new.id::text,'Refund for declined CrowPass reward request')
  on conflict(source_key) do nothing;
 end if;
 return new;
end $$;
revoke all on function private.crtv_refund_declined_crowpass_redemption() from public,anon,authenticated;
create trigger crtv_refund_declined_redemption after update of status on public.crtv_crowpass_redemptions for each row execute function private.crtv_refund_declined_crowpass_redemption();
