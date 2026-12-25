-- Allow a creator or accepted collaborator to clear their own QC completion flag.
drop policy if exists "Project participants complete QC checks" on public.crtv_episode_qc_checks;
create policy "Project participants complete QC checks" on public.crtv_episode_qc_checks for update to authenticated using (
 exists(select 1 from public.crtv_episode_submissions s join public.crtv_shared_episode_projects p on p.id=s.project_id where s.id=submission_id and
 (s.submitted_by=(select auth.uid()) or p.owner_user_id=(select auth.uid()) or exists(select 1 from public.crtv_shared_episode_project_participants pp join public.crtv_creator_profiles cp on cp.id=pp.creator_profile_id where pp.project_id=p.id and pp.status='accepted' and cp.owner_user_id=(select auth.uid()))))
 or coalesce(auth.jwt()->'app_metadata'->>'role','') in ('network_admin','network_owner'))
 with check (completed_by is null or completed_by=(select auth.uid()) or coalesce(auth.jwt()->'app_metadata'->>'role','') in ('network_admin','network_owner'));
