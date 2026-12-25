-- Keep member account UUIDs out of public creator discussion reads.
revoke select on table public.crtv_creator_discussions,public.crtv_creator_discussion_comments from anon,authenticated;
grant select (id,creator_profile_id,title,body,is_pinned,is_locked,is_hidden,created_at,updated_at) on public.crtv_creator_discussions to anon,authenticated;
grant select (id,discussion_id,body,is_hidden,created_at) on public.crtv_creator_discussion_comments to anon,authenticated;
