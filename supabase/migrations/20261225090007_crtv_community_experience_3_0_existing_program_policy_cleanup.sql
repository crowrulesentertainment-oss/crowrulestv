-- Reuse the existing public TV Guide and network-admin policies on crtv_programs.
drop policy if exists "Network admins manage TV programs" on public.crtv_programs;
drop policy if exists "Public read published TV programs" on public.crtv_programs;
