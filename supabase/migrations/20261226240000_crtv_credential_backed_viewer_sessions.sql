-- Credential-backed CrowRules TV channel viewer sessions.
-- Apply only after the new Edge Function and client are deployed together.
begin;

create schema if not exists private;
alter table public.crtv_viewer_sessions add column if not exists ended_at timestamptz;

create table if not exists private.crtv_viewer_session_credentials (
  session_id uuid primary key references public.crtv_viewer_sessions(session_id) on delete cascade,
  channel_id text not null references public.crtv_channels(id) on delete cascade,
  token_hash text not null check (token_hash ~ '^[0-9a-f]{64}$'),
  issued_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null,
  last_heartbeat_at timestamptz,
  revoked_at timestamptz
);
create index if not exists crtv_viewer_credentials_expiry_idx
  on private.crtv_viewer_session_credentials(expires_at);

alter table private.crtv_viewer_session_credentials enable row level security;
revoke all on schema private from public, anon, authenticated;
revoke all on private.crtv_viewer_session_credentials from public, anon, authenticated;
grant usage on schema private to service_role;
grant all on private.crtv_viewer_session_credentials to service_role;

create or replace function public.crtv_viewer_start_session(
  p_session_id uuid, p_channel_id text, p_token_hash text
) returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  if p_session_id is null or p_channel_id is null or p_token_hash is null
     or p_token_hash !~ '^[0-9a-f]{64}$' then return false; end if;
  if not exists (select 1 from public.crtv_channels c
                 where c.id = p_channel_id and c.is_active = true) then
    return false;
  end if;
  insert into public.crtv_viewer_sessions(session_id,channel_id,started_at,last_seen_at,ended_at)
  values (p_session_id,p_channel_id,pg_catalog.clock_timestamp(),pg_catalog.clock_timestamp(),null);
  insert into private.crtv_viewer_session_credentials
    (session_id,channel_id,token_hash,expires_at)
  values (p_session_id,p_channel_id,p_token_hash,pg_catalog.clock_timestamp()+interval '12 hours');
  return true;
exception when unique_violation then return false;
end;
$$;

create or replace function public.crtv_viewer_heartbeat(
  p_session_id uuid, p_channel_id text, p_token_hash text
) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  credential private.crtv_viewer_session_credentials%rowtype;
  now_at timestamptz := pg_catalog.clock_timestamp();
begin
  select * into credential
    from private.crtv_viewer_session_credentials
   where session_id=p_session_id and channel_id=p_channel_id
     and token_hash=p_token_hash
   for update;
  if not found or credential.revoked_at is not null
     or credential.expires_at <= now_at then return false; end if;
  if credential.last_heartbeat_at is not null
     and credential.last_heartbeat_at > now_at-interval '14 seconds' then
    return false;
  end if;
  update public.crtv_viewer_sessions
     set last_seen_at=now_at
   where session_id=p_session_id and channel_id=p_channel_id and ended_at is null;
  if not found then return false; end if;
  insert into public.crtv_viewer_heartbeats(session_id,channel_id,seen_at)
  values (p_session_id,p_channel_id,now_at);
  update private.crtv_viewer_session_credentials
     set last_heartbeat_at=now_at where session_id=p_session_id;
  return true;
end;
$$;

create or replace function public.crtv_viewer_close_session(
  p_session_id uuid, p_channel_id text, p_token_hash text
) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare changed integer;
begin
  update private.crtv_viewer_session_credentials
     set revoked_at=pg_catalog.clock_timestamp()
   where session_id=p_session_id and channel_id=p_channel_id
     and token_hash=p_token_hash and revoked_at is null
     and expires_at>pg_catalog.clock_timestamp();
  if not found then return false; end if;
  update public.crtv_viewer_sessions
     set ended_at=pg_catalog.clock_timestamp()
   where session_id=p_session_id and channel_id=p_channel_id and ended_at is null;
  get diagnostics changed = row_count;
  return changed=1;
end;
$$;

revoke all on function public.crtv_viewer_start_session(uuid,text,text) from public, anon, authenticated;
revoke all on function public.crtv_viewer_heartbeat(uuid,text,text) from public, anon, authenticated;
revoke all on function public.crtv_viewer_close_session(uuid,text,text) from public, anon, authenticated;
grant execute on function public.crtv_viewer_start_session(uuid,text,text) to service_role;
grant execute on function public.crtv_viewer_heartbeat(uuid,text,text) to service_role;
grant execute on function public.crtv_viewer_close_session(uuid,text,text) to service_role;

-- Cut off browser-supplied identities and direct mutation privileges.
drop policy if exists "Public can start and heartbeat viewer sessions" on public.crtv_viewer_sessions;
drop policy if exists "Public can record viewer heartbeats" on public.crtv_viewer_heartbeats;
revoke insert, update, delete, truncate on public.crtv_viewer_sessions from public, anon, authenticated;
revoke insert, update, delete, truncate on public.crtv_viewer_heartbeats from public, anon, authenticated;
do $revoke_legacy$ begin
  if pg_catalog.to_regprocedure('public.crtv_public_close_viewer_session(uuid,text)') is not null then
    execute 'revoke all on function public.crtv_public_close_viewer_session(uuid,text) from public, anon, authenticated';
  end if;
end $revoke_legacy$;

commit;
