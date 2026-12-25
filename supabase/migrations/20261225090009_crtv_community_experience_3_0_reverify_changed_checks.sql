-- Any creator change to a completed QC state invalidates the previous network verification.
create or replace function private.crtv_refresh_episode_qc_status()
returns trigger language plpgsql security definer set search_path='' as $$
declare sid uuid; all_done boolean;
begin
 if tg_table_name='crtv_episode_qc_checks' then
  sid:=new.submission_id;
  if tg_op='UPDATE' and new.is_complete is distinct from old.is_complete then
   delete from public.crtv_episode_qc_verifications where check_id=new.id;
  end if;
 else
  select submission_id into sid from public.crtv_episode_qc_checks where id=case when tg_op='DELETE' then old.check_id else new.check_id end;
 end if;
 select coalesce(bool_and(q.is_complete and (not q.is_required or exists(select 1 from public.crtv_episode_qc_verifications v where v.check_id=q.id))),false)
 into all_done from public.crtv_episode_qc_checks q where q.submission_id=sid and q.is_required=true;
 update public.crtv_episode_submissions set qc_status=case when all_done then 'passed' else 'in_progress' end where id=sid;
 if tg_op='DELETE' then return old; else return new; end if;
end $$;
revoke all on function private.crtv_refresh_episode_qc_status() from public,anon,authenticated;
