-- CrowRules TV: owner/admin governance boundary foundation.
-- This migration adds trusted role helpers and owner-only governance storage.
-- Existing operational policies are intentionally not rewritten here: the
-- complete live policy/function inventory must be validated before any split.
begin;

create schema if not exists private;
revoke usage on schema private from public, anon;
grant usage on schema private to authenticated, service_role;

create or replace function private.crtv_is_network_owner()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce((select auth.jwt() -> 'app_metadata' ->> 'role') = 'network_owner', false);
$$;

create or replace function private.crtv_is_network_admin()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce((select auth.jwt() -> 'app_metadata' ->> 'role') in ('network_admin', 'network_owner'), false);
$$;

revoke all on function private.crtv_is_network_owner() from public, anon;
revoke all on function private.crtv_is_network_admin() from public, anon;
grant execute on function private.crtv_is_network_owner() to authenticated;
grant execute on function private.crtv_is_network_admin() to authenticated;

comment on function private.crtv_is_network_owner() is
  'True only for trusted Supabase app_metadata.role = network_owner. Never reads user_metadata.';
comment on function private.crtv_is_network_admin() is
  'True for network_admin and network_owner, preserving shared operational access. Never reads user_metadata.';

create table if not exists public.crtv_network_governance (
  setting_key text primary key check (length(trim(setting_key)) between 1 and 100),
  setting_value jsonb not null default '{}'::jsonb,
  description text,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.crtv_network_governance enable row level security;
revoke all on public.crtv_network_governance from public, anon, authenticated;
grant select, insert, update, delete on public.crtv_network_governance to authenticated;

drop policy if exists "Network owners read governance settings" on public.crtv_network_governance;
create policy "Network owners read governance settings"
  on public.crtv_network_governance for select to authenticated
  using ((select private.crtv_is_network_owner()));

drop policy if exists "Network owners create governance settings" on public.crtv_network_governance;
create policy "Network owners create governance settings"
  on public.crtv_network_governance for insert to authenticated
  with check ((select private.crtv_is_network_owner()));

drop policy if exists "Network owners update governance settings" on public.crtv_network_governance;
create policy "Network owners update governance settings"
  on public.crtv_network_governance for update to authenticated
  using ((select private.crtv_is_network_owner()))
  with check ((select private.crtv_is_network_owner()));

drop policy if exists "Network owners delete governance settings" on public.crtv_network_governance;
create policy "Network owners delete governance settings"
  on public.crtv_network_governance for delete to authenticated
  using ((select private.crtv_is_network_owner()));

create table if not exists public.crtv_network_governance_audit (
  id bigint generated always as identity primary key,
  actor_user_id uuid references auth.users(id) on delete set null,
  target_user_id uuid references auth.users(id) on delete set null,
  action text not null check (length(trim(action)) between 1 and 100),
  outcome text not null check (outcome in ('success','denied','failed')),
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists crtv_network_governance_audit_created_idx
  on public.crtv_network_governance_audit(created_at desc);

alter table public.crtv_network_governance_audit enable row level security;
revoke all on public.crtv_network_governance_audit from public, anon, authenticated;
grant select on public.crtv_network_governance_audit to authenticated;
grant select, insert on public.crtv_network_governance_audit to service_role;
grant usage, select on sequence public.crtv_network_governance_audit_id_seq to service_role;

drop policy if exists "Network owners read governance audit" on public.crtv_network_governance_audit;
create policy "Network owners read governance audit"
  on public.crtv_network_governance_audit for select to authenticated
  using ((select private.crtv_is_network_owner()));

comment on table public.crtv_network_governance is
  'Owner-only governance settings. Separate from ordinary editorial/network settings.';
comment on table public.crtv_network_governance_audit is
  'Owner-readable audit history. No browser/client insert policy; trusted server code must write audit events.';

 
-- Record governance setting mutations without copying setting values into the audit log.
create or replace function private.crtv_audit_governance_setting_change()
returns trigger
language plpgsql
security definer
set search_path=''
as $
declare
  v_key text;
  v_action text;
  v_actor uuid;
begin
  select u.id into v_actor from auth.users u where u.id=auth.uid();
  if tg_op='DELETE' then
    v_key:=old.setting_key;
    v_action:='setting_delete';
  elsif tg_op='UPDATE' then
    v_key:=new.setting_key;
    v_action:='setting_update';
    new.updated_at:=now();
    new.updated_by:=v_actor;
  else
    v_key:=new.setting_key;
    v_action:='setting_insert';
    new.updated_at:=now();
    new.updated_by:=auth.uid();
  end if;
  insert into public.crtv_network_governance_audit(actor_user_id,action,outcome,details)
  values(v_actor,v_action,'success',jsonb_build_object('setting_key',v_key));
  if tg_op='DELETE' then return old; else return new; end if;
end $;
revoke all on function private.crtv_audit_governance_setting_change() from public,anon,authenticated;
drop trigger if exists crtv_network_governance_audit_trigger on public.crtv_network_governance;
create trigger crtv_network_governance_audit_trigger
  before insert or update or delete on public.crtv_network_governance
  for each row execute function private.crtv_audit_governance_setting_change();

commit;
