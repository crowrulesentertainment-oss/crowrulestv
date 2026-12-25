-- CrowRules TV Community Experience 2.9 — Creator Studio & Network Production Management
-- Applied to Supabase project cevylpnoexugwgygvtgu.
create table if not exists public.crtv_production_tasks (
 id uuid primary key default gen_random_uuid(), project_id uuid not null references public.crtv_shared_episode_projects(id) on delete cascade,
 assigned_creator_profile_id uuid references public.crtv_creator_profiles(id) on delete set null, created_by uuid not null references auth.users(id) on delete cascade,
 title text not null, description text, status text not null default 'todo' check(status in ('todo','in_progress','blocked','done')),
 priority text not null default 'normal' check(priority in ('low','normal','high','urgent')), due_at timestamptz, completed_at timestamptz,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 check(char_length(title) between 2 and 160), check(description is null or char_length(description)<=3000)
);
create table if not exists public.crtv_production_documents (
 id uuid primary key default gen_random_uuid(), project_id uuid not null references public.crtv_shared_episode_projects(id) on delete cascade,
 created_by uuid not null references auth.users(id) on delete cascade, title text not null,
 document_type text not null default 'notes' check(document_type in ('script','show_notes','research','call_sheet','release_notes','other')),
 content text not null default '', external_url text, version integer not null default 1, is_pinned boolean not null default false,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 check(char_length(title) between 2 and 180), check(char_length(content)<=50000), check(external_url is null or external_url ~* '^https?://')
);
create table if not exists public.crtv_guest_recording_sessions (
 id uuid primary key default gen_random_uuid(), project_id uuid not null references public.crtv_shared_episode_projects(id) on delete cascade,
 created_by uuid not null references auth.users(id) on delete cascade, guest_name text not null, guest_email text,
 guest_creator_profile_id uuid references public.crtv_creator_profiles(id) on delete set null, session_title text not null,
 starts_at timestamptz not null, ends_at timestamptz, meeting_url text,
 recording_status text not null default 'scheduled' check(recording_status in ('scheduled','confirmed','recorded','cancelled','reschedule_requested')),
 coordination_notes text, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 check(char_length(guest_name) between 2 and 120), check(char_length(session_title) between 2 and 180),
 check(guest_email is null or char_length(guest_email)<=254), check(meeting_url is null or meeting_url ~* '^https?://'),
 check(ends_at is null or ends_at>starts_at)
);
create table if not exists public.crtv_episode_submissions (
 id uuid primary key default gen_random_uuid(), project_id uuid not null references public.crtv_shared_episode_projects(id) on delete cascade,
 submitted_by uuid not null references auth.users(id) on delete cascade, submission_title text not null, episode_description text not null,
 video_url text, private_review_note text, status text not null default 'submitted'
 check(status in ('submitted','in_review','changes_requested','approved','rejected','published')),
 reviewed_by uuid references auth.users(id) on delete set null, reviewed_at timestamptz,
 submitted_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 check(char_length(submission_title) between 3 and 180), check(char_length(episode_description) between 20 and 5000),
 check(video_url is null or video_url ~* '^https?://')
);
create table if not exists public.crtv_creator_performance_history (
 id uuid primary key default gen_random_uuid(), creator_profile_id uuid not null references public.crtv_creator_profiles(id) on delete cascade,
 captured_at timestamptz not null default now(), followers_total integer not null default 0 check(followers_total>=0),
 profile_views_30d integer not null default 0 check(profile_views_30d>=0), episodes_30d integer not null default 0 check(episodes_30d>=0),
 community_posts_30d integer not null default 0 check(community_posts_30d>=0), ranking_score numeric(14,2) not null default 0 check(ranking_score>=0),
 unique(creator_profile_id,captured_at)
);
create index if not exists crtv_prod_tasks_project_due on public.crtv_production_tasks(project_id,due_at);
create index if not exists crtv_prod_docs_project_updated on public.crtv_production_documents(project_id,updated_at desc);
create index if not exists crtv_guest_sessions_calendar on public.crtv_guest_recording_sessions(starts_at);
create index if not exists crtv_episode_submissions_status on public.crtv_episode_submissions(status,submitted_at desc);
create index if not exists crtv_creator_performance_history_idx on public.crtv_creator_performance_history(creator_profile_id,captured_at desc);
create or replace function public.crtv_production_touch_updated_at()
returns trigger language plpgsql set search_path='' as $$ begin new.updated_at=now(); return new; end $$;
do $$ declare t text; begin foreach t in array array['crtv_production_tasks','crtv_production_documents','crtv_guest_recording_sessions','crtv_episode_submissions'] loop
 execute format('drop trigger if exists %I on public.%I',t||'_touch',t);
 execute format('create trigger %I before update on public.%I for each row execute function public.crtv_production_touch_updated_at()',t||'_touch',t);
end loop; end $$;
alter table public.crtv_production_tasks enable row level security;
alter table public.crtv_production_documents enable row level security;
alter table public.crtv_guest_recording_sessions enable row level security;
alter table public.crtv_episode_submissions enable row level security;
alter table public.crtv_creator_performance_history enable row level security;
revoke all on public.crtv_production_tasks,public.crtv_production_documents,public.crtv_guest_recording_sessions,public.crtv_episode_submissions,public.crtv_creator_performance_history from anon,authenticated;
grant select,insert,update,delete on public.crtv_production_tasks,public.crtv_production_documents,public.crtv_guest_recording_sessions to authenticated;
grant select,insert,update on public.crtv_episode_submissions to authenticated;
grant select on public.crtv_creator_performance_history to authenticated;
-- Row-level policies are installed below in the same production migration.
create policy "Production collaborators read tasks" on public.crtv_production_tasks for select to authenticated using (
 exists(select 1 from public.crtv_shared_episode_projects p where p.id=project_id and (p.owner_user_id=(select auth.uid()) or exists(select 1 from public.crtv_shared_episode_project_participants pp join public.crtv_creator_profiles cp on cp.id=pp.creator_profile_id where pp.project_id=p.id and pp.status='accepted' and cp.owner_user_id=(select auth.uid()))))
 or coalesce(auth.jwt()->'app_metadata'->>'role','') in ('network_admin','network_owner'));
create policy "Production collaborators create tasks" on public.crtv_production_tasks for insert to authenticated with check (
 created_by=(select auth.uid()) and exists(select 1 from public.crtv_shared_episode_projects p where p.id=project_id and (p.owner_user_id=(select auth.uid()) or exists(select 1 from public.crtv_shared_episode_project_participants pp join public.crtv_creator_profiles cp on cp.id=pp.creator_profile_id where pp.project_id=p.id and pp.status='accepted' and cp.owner_user_id=(select auth.uid())))));
create policy "Production collaborators update tasks" on public.crtv_production_tasks for update to authenticated using (
 exists(select 1 from public.crtv_shared_episode_projects p where p.id=project_id and (p.owner_user_id=(select auth.uid()) or exists(select 1 from public.crtv_shared_episode_project_participants pp join public.crtv_creator_profiles cp on cp.id=pp.creator_profile_id where pp.project_id=p.id and pp.status='accepted' and cp.owner_user_id=(select auth.uid()))))
 or coalesce(auth.jwt()->'app_metadata'->>'role','') in ('network_admin','network_owner'))
with check (exists(select 1 from public.crtv_shared_episode_projects p where p.id=project_id and (p.owner_user_id=(select auth.uid()) or exists(select 1 from public.crtv_shared_episode_project_participants pp join public.crtv_creator_profiles cp on cp.id=pp.creator_profile_id where pp.project_id=p.id and pp.status='accepted' and cp.owner_user_id=(select auth.uid())))) or coalesce(auth.jwt()->'app_metadata'->>'role','') in ('network_admin','network_owner'));
create policy "Production collaborators delete tasks" on public.crtv_production_tasks for delete to authenticated using (
 exists(select 1 from public.crtv_shared_episode_projects p where p.id=project_id and p.owner_user_id=(select auth.uid())) or coalesce(auth.jwt()->'app_metadata'->>'role','') in ('network_admin','network_owner'));
create policy "Production collaborators read documents" on public.crtv_production_documents for select to authenticated using (
 exists(select 1 from public.crtv_shared_episode_projects p where p.id=project_id and (p.owner_user_id=(select auth.uid()) or exists(select 1 from public.crtv_shared_episode_project_participants pp join public.crtv_creator_profiles cp on cp.id=pp.creator_profile_id where pp.project_id=p.id and pp.status='accepted' and cp.owner_user_id=(select auth.uid()))))
 or coalesce(auth.jwt()->'app_metadata'->>'role','') in ('network_admin','network_owner'));
create policy "Production collaborators create documents" on public.crtv_production_documents for insert to authenticated with check (
 created_by=(select auth.uid()) and exists(select 1 from public.crtv_shared_episode_projects p where p.id=project_id and (p.owner_user_id=(select auth.uid()) or exists(select 1 from public.crtv_shared_episode_project_participants pp join public.crtv_creator_profiles cp on cp.id=pp.creator_profile_id where pp.project_id=p.id and pp.status='accepted' and cp.owner_user_id=(select auth.uid())))));
create policy "Production collaborators update documents" on public.crtv_production_documents for update to authenticated using (
 exists(select 1 from public.crtv_shared_episode_projects p where p.id=project_id and (p.owner_user_id=(select auth.uid()) or exists(select 1 from public.crtv_shared_episode_project_participants pp join public.crtv_creator_profiles cp on cp.id=pp.creator_profile_id where pp.project_id=p.id and pp.status='accepted' and cp.owner_user_id=(select auth.uid()))))
 or coalesce(auth.jwt()->'app_metadata'->>'role','') in ('network_admin','network_owner'))
with check (exists(select 1 from public.crtv_shared_episode_projects p where p.id=project_id and (p.owner_user_id=(select auth.uid()) or exists(select 1 from public.crtv_shared_episode_project_participants pp join public.crtv_creator_profiles cp on cp.id=pp.creator_profile_id where pp.project_id=p.id and pp.status='accepted' and cp.owner_user_id=(select auth.uid())))) or coalesce(auth.jwt()->'app_metadata'->>'role','') in ('network_admin','network_owner'));
create policy "Production collaborators delete documents" on public.crtv_production_documents for delete to authenticated using (
 exists(select 1 from public.crtv_shared_episode_projects p where p.id=project_id and p.owner_user_id=(select auth.uid())) or coalesce(auth.jwt()->'app_metadata'->>'role','') in ('network_admin','network_owner'));
create policy "Project owners and collaborators read guest sessions" on public.crtv_guest_recording_sessions for select to authenticated using (
 exists(select 1 from public.crtv_shared_episode_projects p where p.id=project_id and (p.owner_user_id=(select auth.uid()) or exists(select 1 from public.crtv_shared_episode_project_participants pp join public.crtv_creator_profiles cp on cp.id=pp.creator_profile_id where pp.project_id=p.id and pp.status='accepted' and cp.owner_user_id=(select auth.uid()))))
 or coalesce(auth.jwt()->'app_metadata'->>'role','') in ('network_admin','network_owner'));
create policy "Project owners create guest sessions" on public.crtv_guest_recording_sessions for insert to authenticated with check (created_by=(select auth.uid()) and exists(select 1 from public.crtv_shared_episode_projects p where p.id=project_id and p.owner_user_id=(select auth.uid())));
create policy "Project owners update guest sessions" on public.crtv_guest_recording_sessions for update to authenticated using (exists(select 1 from public.crtv_shared_episode_projects p where p.id=project_id and p.owner_user_id=(select auth.uid())) or coalesce(auth.jwt()->'app_metadata'->>'role','') in ('network_admin','network_owner')) with check (exists(select 1 from public.crtv_shared_episode_projects p where p.id=project_id and p.owner_user_id=(select auth.uid())) or coalesce(auth.jwt()->'app_metadata'->>'role','') in ('network_admin','network_owner'));
create policy "Project owners delete guest sessions" on public.crtv_guest_recording_sessions for delete to authenticated using (exists(select 1 from public.crtv_shared_episode_projects p where p.id=project_id and p.owner_user_id=(select auth.uid())) or coalesce(auth.jwt()->'app_metadata'->>'role','') in ('network_admin','network_owner'));
create policy "Submitters and admins read episode submissions" on public.crtv_episode_submissions for select to authenticated using (submitted_by=(select auth.uid()) or exists(select 1 from public.crtv_shared_episode_projects p where p.id=project_id and p.owner_user_id=(select auth.uid())) or coalesce(auth.jwt()->'app_metadata'->>'role','') in ('network_admin','network_owner'));
create policy "Project owners submit episodes" on public.crtv_episode_submissions for insert to authenticated with check (submitted_by=(select auth.uid()) and exists(select 1 from public.crtv_shared_episode_projects p where p.id=project_id and p.owner_user_id=(select auth.uid())));
create policy "Network admins review episode submissions" on public.crtv_episode_submissions for update to authenticated using (coalesce(auth.jwt()->'app_metadata'->>'role','') in ('network_admin','network_owner')) with check (coalesce(auth.jwt()->'app_metadata'->>'role','') in ('network_admin','network_owner'));
create policy "Creators read own performance history" on public.crtv_creator_performance_history for select to authenticated using (exists(select 1 from public.crtv_creator_profiles cp where cp.id=creator_profile_id and cp.owner_user_id=(select auth.uid())) or coalesce(auth.jwt()->'app_metadata'->>'role','') in ('network_admin','network_owner'));
-- Follow-up migration adds accepted-collaborator read access to private projects and guest scheduling.
