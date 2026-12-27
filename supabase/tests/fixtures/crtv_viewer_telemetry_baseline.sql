create table public.crtv_channels(id text primary key,is_active boolean not null default true);
create table public.crtv_viewer_sessions(
 session_id uuid primary key, channel_id text not null references public.crtv_channels(id),
 started_at timestamptz not null default now(), last_seen_at timestamptz not null default now(),
 ended_at timestamptz
);
create table public.crtv_viewer_heartbeats(
 id bigint generated always as identity primary key, session_id uuid not null,
 channel_id text not null references public.crtv_channels(id), seen_at timestamptz not null default now()
);
create function public.crtv_public_close_viewer_session(uuid,text) returns boolean
language sql as $$ select true $$;
