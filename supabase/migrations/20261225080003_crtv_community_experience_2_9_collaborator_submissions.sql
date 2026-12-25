-- Accepted project collaborators may submit episodes and see submissions for their shared project.
drop policy if exists "Accepted collaborators submit episodes" on public.crtv_episode_submissions;
create policy "Accepted collaborators submit episodes" on public.crtv_episode_submissions for insert to authenticated with check (
 submitted_by=(select auth.uid()) and exists(select 1 from public.crtv_shared_episode_projects p where p.id=project_id and exists(select 1 from public.crtv_shared_episode_project_participants pp join public.crtv_creator_profiles cp on cp.id=pp.creator_profile_id where pp.project_id=p.id and pp.status='accepted' and cp.owner_user_id=(select auth.uid()))));
drop policy if exists "Accepted collaborators read project submissions" on public.crtv_episode_submissions;
create policy "Accepted collaborators read project submissions" on public.crtv_episode_submissions for select to authenticated using (
 exists(select 1 from public.crtv_shared_episode_project_participants pp join public.crtv_creator_profiles cp on cp.id=pp.creator_profile_id where pp.project_id=crtv_episode_submissions.project_id and pp.status='accepted' and cp.owner_user_id=(select auth.uid())));
