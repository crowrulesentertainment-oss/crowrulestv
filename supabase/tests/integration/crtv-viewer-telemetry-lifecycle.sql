insert into public.crtv_channels(id,is_active) values ('tacoma-nights',true);
set role service_role;
do $$
declare sid uuid := gen_random_uuid(); h text := repeat('a',64);
begin
  if public.crtv_viewer_start_session(sid,'tacoma-nights',h) is distinct from true then
    raise exception 'start should succeed for an active channel';
  end if;
  if public.crtv_viewer_heartbeat(sid,'tacoma-nights',h) is distinct from true then
    raise exception 'first heartbeat should succeed';
  end if;
  if public.crtv_viewer_heartbeat(sid,'tacoma-nights',h) is distinct from false then
    raise exception 'heartbeat cadence must reject an immediate duplicate';
  end if;
  if public.crtv_viewer_heartbeat(sid,'tacoma-nights',repeat('b',64)) is distinct from false then
    raise exception 'wrong credential must be rejected';
  end if;
  if public.crtv_viewer_close_session(sid,'tacoma-nights',h) is distinct from true then
    raise exception 'credential owner should close its session';
  end if;
  if public.crtv_viewer_heartbeat(sid,'tacoma-nights',h) is distinct from false then
    raise exception 'closed session must reject further heartbeats';
  end if;
end $$;
reset role;
do $$
begin
 if has_table_privilege('anon','public.crtv_viewer_sessions','INSERT') then raise exception 'anon must not insert sessions'; end if;
 if has_table_privilege('anon','public.crtv_viewer_sessions','TRUNCATE') then raise exception 'anon must not truncate sessions'; end if;
 if has_table_privilege('anon','public.crtv_viewer_heartbeats','INSERT') then raise exception 'anon must not insert heartbeats'; end if;
 if has_table_privilege('anon','public.crtv_viewer_heartbeats','TRUNCATE') then raise exception 'anon must not truncate heartbeats'; end if;
 if has_function_privilege('anon','public.crtv_viewer_start_session(uuid,text,text)','EXECUTE') then raise exception 'anon must not call start RPC'; end if;
 if has_function_privilege('authenticated','public.crtv_viewer_close_session(uuid,text,text)','EXECUTE') then raise exception 'authenticated must not call close RPC'; end if;
end $$;
