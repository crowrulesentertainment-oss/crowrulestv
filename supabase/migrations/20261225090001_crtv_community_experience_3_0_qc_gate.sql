-- QC status tracks required checklist completion and blocks broadcast handoff until passed.
create or replace function private.crtv_refresh_episode_qc_status()
returns trigger language plpgsql security definer set search_path='' as $$
declare sid uuid; all_done boolean;
begin
 sid:=coalesce(new.submission_id,old.submission_id);
 select coalesce(bool_and(is_complete),false) into all_done from public.crtv_episode_qc_checks where submission_id=sid and is_required=true;
 update public.crtv_episode_submissions set qc_status=case when all_done then 'passed' else 'in_progress' end where id=sid;
 return coalesce(new,old);
end $$;
revoke all on function private.crtv_refresh_episode_qc_status() from public,anon,authenticated;
drop trigger if exists crtv_episode_qc_refresh_status on public.crtv_episode_qc_checks;
create trigger crtv_episode_qc_refresh_status after insert or update of is_complete on public.crtv_episode_qc_checks for each row execute function private.crtv_refresh_episode_qc_status();
