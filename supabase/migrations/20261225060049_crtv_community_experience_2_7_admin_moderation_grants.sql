-- Allow authenticated network administrators to update moderation flags. RLS limits these updates to trusted network_admin/network_owner roles.
grant update on public.crtv_creator_discussions,public.crtv_creator_discussion_comments to authenticated;
