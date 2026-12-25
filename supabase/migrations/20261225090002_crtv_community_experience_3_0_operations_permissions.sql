-- Explicit admin writes for contribution records and release-pipeline updates.
grant insert,update,delete on public.crtv_creator_contribution_ledger to authenticated;
drop policy if exists "Network admins manage creator contribution ledger" on public.crtv_creator_contribution_ledger;
create policy "Network admins manage creator contribution ledger" on public.crtv_creator_contribution_ledger for all to authenticated using (coalesce(auth.jwt()->'app_metadata'->>'role','') in ('network_admin','network_owner')) with check (coalesce(auth.jwt()->'app_metadata'->>'role','') in ('network_admin','network_owner'));
grant insert,update,delete on public.crtv_network_release_pipeline to authenticated;
