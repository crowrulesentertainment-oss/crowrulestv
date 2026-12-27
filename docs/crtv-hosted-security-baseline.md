# Hosted Supabase security baseline — read-only snapshot

**Project:** `cevylpnoexugwgygvtgu` (`crowrulesentertainment`, shared CrowRules Supabase project)
**Review date:** 2026-12-26 UTC
**Method:** Supabase Security Issues / advisor read, plus migration-history read. No database writes.

## Result

The hosted security checks completed successfully, but this is a **pre-migration production baseline**, not a post-migration verification.

The following branch migrations are not present in hosted migration history:
- `20261226210000` — Owner/Admin governance boundary
- `20261226220000` — Admin RPC authorization hardening
- `20261226230000` — Aggregate-only public award results

Therefore, the branch changes have not been applied to the hosted project, and the advisor finding for the current award-results view is expected to remain until an isolated Supabase deployment applies the migration.

## Security advisor findings

| Check | Severity | Affected objects |
|---|---|---:|
| Security Definer View | Critical | 21 |
| Public can execute SECURITY DEFINER function | Warning | 75 |
| Signed-in users can execute SECURITY DEFINER function | Warning | 158 |
| RLS enabled with no policy | Info | 94 |

The critical Security Definer View finding includes `public.crtv_public_award_results`, the CrowRules TV view addressed by the aggregate-only migration. The other findings span the shared database and multiple CrowRules divisions. They are not automatically CrowRules TV defects, and this PR must not change unrelated divisions' objects or grants.

Documentation links:
- [Security Definer View](https://supabase.com/docs/guides/database/database-linter?lint=0010_security_definer_view)
- [Public SECURITY DEFINER function execution](https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable)
- [Authenticated SECURITY DEFINER function execution](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable)
- [RLS enabled with no policy](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy)

## Release interpretation

- Do not describe the critical view finding as resolved in hosted Supabase.
- Do not bulk-revoke the 75 anonymous or 158 authenticated function grants; each function requires owner/division-specific review.
- Do not infer that the 94 no-policy RLS tables are exposed; absent policies can intentionally deny all access.
- The SQL and browser tests already passed in disposable local environments, but they do not replace hosted Supabase Auth/Edge Function integration.
- A post-migration advisor review requires an isolated Supabase environment with the exact branch migrations and Edge Function deployed. No paid Supabase branch or production migration was created as part of this review.

PR #1 remains draft and unmerged.
