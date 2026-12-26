# CrowRules TV public award results — security remediation

**Status:** Design and live-schema review only. No SQL has been applied, no database objects have been changed, and no production data has been written.

## Finding

The live shared Supabase project `cevylpnoexugwgygvtgu` contains `public.crtv_public_award_results`, owned by `postgres`, with no `security_invoker` option. It groups votes by season, category, and nominee and returns only `vote_count` for seasons in `voting_closed` or `archived`. The live security advisor flags it because the default view execution context bypasses the underlying row-level security.

The underlying `public.crtv_award_votes` table has RLS enabled. Its current SELECT policy is limited to `user_id = auth.uid()`; it has no anonymous SELECT grant and no public read policy. Therefore, simply recreating the view with `WITH (security_invoker = true)` would not preserve public aggregate results. It would either return no rows or fail due to missing underlying privileges, depending on the caller and API path.

The vote table contains voter UUIDs and is not suitable for granting public SELECT. The existing closed-season aggregate does not expose voter identities, and preserving that public-results behavior is a product requirement.

## Recommended remediation

Replace the SECURITY DEFINER view with a deliberately non-identifying aggregate table:

- `public.crtv_award_result_totals`: only `season_id`, `category_id`, `nominee_id`, and integer `vote_count`; no vote ID, user ID, timestamp, or other ballot-level field.
- Unique key on `(season_id, category_id, nominee_id)`; enforce nonnegative counts.
- Enable RLS. Public SELECT is permitted only when the referenced season status is `voting_closed` or `archived`. No anon/authenticated INSERT, UPDATE, or DELETE policy or grant.
- A narrowly scoped SECURITY DEFINER trigger function with an empty search path maintains counts for vote INSERT, DELETE, and UPDATE. It must use fully qualified object names, be owned by a trusted migration role, and have EXECUTE revoked from PUBLIC, anon, and authenticated. The function is invoked only by the table trigger.
- Backfill counts for existing votes before removing the old view. Keep the operation transactional so the public endpoint does not enter a partial state.
- Drop `public.crtv_public_award_results` only after the aggregate table is populated and the client read path is updated to use the aggregate-only table.
- Keep the existing vote-table RLS and member self-read behavior unchanged.

This design intentionally exposes only a count aggregate, not ballots. It also avoids making a SECURITY INVOKER view depend on public SELECT access to the private ballot table.

## Required validation before any production rollout

1. Apply the migration only to an isolated disposable database or approved isolated branch.
2. Verify anonymous and authenticated users see no totals for draft, nomination, published, or voting-open seasons.
3. Verify anonymous and authenticated users see the correct totals for closed and archived seasons.
4. Verify a member still sees only their own vote rows in `crtv_award_votes`; another member's ballot remains inaccessible.
5. Verify direct INSERT/UPDATE/DELETE against the totals table is denied to anon and authenticated.
6. Verify vote INSERT, DELETE, and UPDATE correctly maintain totals, including concurrent inserts and moves between nominees/categories/seasons.
7. Verify negative counts are impossible and deleting the last vote removes or zeroes the corresponding total consistently.
8. Verify the trigger function cannot be called directly by browser roles.
9. Run Supabase security advisors and confirm the SECURITY DEFINER view finding is gone.
10. Compare the final migration with the live catalog before asking for production approval.

## Scope and release status

This is a CrowRules TV awards-path remediation in a shared Supabase project. Do not modify Podcasting, Tacoma Nights, or unrelated policies/grants. Do not make broad schema grants or change global default privileges. No Render dependency.

The current CrowRules TV owner/admin PR remains draft and unmerged. This design note is not evidence of an applied migration or a completed isolated test. Production remains untouched.
