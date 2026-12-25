-- Keep the public programming calendar security-invoker and expose only safe queue columns.
revoke select on public.crtv_programming_queue from anon;
grant select (id,channel_id,title,description,planned_start,scheduled_end,duration_seconds,rotation_mode,status,program_id)
on public.crtv_programming_queue to anon;
create or replace view public.crtv_public_programming_calendar with (security_invoker=true) as
select q.id,q.channel_id,c.channel_number,c.name as channel_name,q.title,q.description,
q.planned_start,q.scheduled_end,q.duration_seconds,q.rotation_mode,q.status,q.program_id
from public.crtv_programming_queue q join public.crtv_channels c on c.id=q.channel_id
where q.status in ('scheduled','aired') and c.is_active=true;
grant select on public.crtv_public_programming_calendar to anon,authenticated;