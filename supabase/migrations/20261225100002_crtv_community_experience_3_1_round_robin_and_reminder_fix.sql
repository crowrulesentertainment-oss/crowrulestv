-- 3.1 production follow-up: round-robin cursor and reminder query alias correction.
alter table public.crtv_series_schedules add column if not exists last_submitter_id uuid;
do $$
declare v_definition text; v_start integer; v_end integer; v_block text;
begin
 select pg_get_functiondef('private.crtv_process_programming_queue()'::regprocedure) into v_definition;
 v_start:=position('insert into public.crtv_network_notifications(recipient_user_id,notification_type,title,message,href,dedupe_key)' in v_definition);
 v_start:=position('insert into public.crtv_network_notifications(recipient_user_id,notification_type,title,message,href,dedupe_key)' in substring(v_definition from v_start+1))+v_start;
 v_end:=position('return jsonb_build_object' in v_definition);
 v_block:=substring(v_definition from v_start for v_end-v_start);
 v_block:=replace(v_block,'from public.crtv_programming_queue q','from public.crtv_programming_queue pq2');
 v_block:=replace(v_block,'q.','pq2.');
 v_definition:=substring(v_definition from 1 for v_start-1)||v_block||substring(v_definition from v_end);
 execute v_definition;
end $$;