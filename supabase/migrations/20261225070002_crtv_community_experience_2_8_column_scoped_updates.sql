-- Limit collaboration response updates to the response fields only.
revoke update on public.crtv_creator_collaboration_requests from authenticated;
grant update(status,response_note,responded_at) on public.crtv_creator_collaboration_requests to authenticated;
-- Invitees may only change their response, not rewrite project or creator ownership.
revoke update on public.crtv_shared_episode_project_participants from authenticated;
grant update(status,responded_at) on public.crtv_shared_episode_project_participants to authenticated;
