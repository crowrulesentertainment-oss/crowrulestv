-- Restrict direct queue reads to the columns required by the admin workspace.
-- Public calendar consumers use the curated security-definer view instead.
revoke select on public.crtv_programming_queue from authenticated;
grant select (id,submission_id,channel_id,title,description,planned_start,duration_seconds,rotation_mode,rotation_order,series_schedule_id,status,program_id,created_at,updated_at,scheduled_end)
on public.crtv_programming_queue to authenticated;