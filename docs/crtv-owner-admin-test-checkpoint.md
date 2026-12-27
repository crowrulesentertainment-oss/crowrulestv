# CrowRules TV Owner/Admin isolated test checkpoint

**Status:** Edge Function test harness added to the draft branch; execution and full browser/Supabase integration remain release gates. No production deployment or database write was performed.

## Edge Function unit tests

The network-admin Edge Function is split into an injectable handler (`handler.ts`) and a Supabase/Deno entrypoint (`index.ts`). This keeps the production request path unchanged while allowing deterministic tests with fake Auth and database clients.

Run:

```sh
deno test --allow-env supabase/functions/crtv-manage-network-admin/handler_test.ts
deno check supabase/functions/crtv-manage-network-admin/index.ts
```

The test file covers missing bearer token and unverifiable sessions; admin/member/user_metadata-only owner denial; invalid JSON/action/UUID; owner self-target and owner-target protection; preservation of unrelated CrowRules roles; successful grant/revoke; missing targets and Auth Admin failures; audit-write failure after Auth update; and OPTIONS/unsupported methods.

These tests use mocks. They validate handler decision logic, not Supabase Auth JWT verification, hosted database RLS, network behavior, or actual Auth Admin API behavior.

## Database pgTAP suite

`supabase/tests/crtv_owner_admin_boundary_test.sql` remains a 20-assertion suite. It requires the complete CrowRules TV schema, helper functions, governance tables, and RPC definitions from the PR migrations. It is not included in the award-only schema fixture, so do not run it against that partial fixture and treat a failure as a product defect. A separate schema-complete disposable harness or isolated Supabase project is still required.

## Browser authorization matrix

The browser integration matrix remains unexecuted and requires seeded test identities and a Supabase-compatible isolated app environment:

| Identity | Operational dashboard | Governance read | Admin appointment |
|---|---|---|---|
| Network Owner | Allow | Allow | Allow |
| Network Administrator | Allow | Deny | Deny |
| Member | Existing member-only access | Deny | Deny |
| Collaborator | Assigned project scope only | Deny | Deny |
| Public / anonymous | Public viewing only | Deny | Deny |

Hiding owner controls in the UI is not authorization. Each result must be verified through the actual browser session and underlying API/RLS response.

## CI wiring

The repository validation workflow now runs the isolated Edge Function unit tests and type-checks Supabase functions. It also watches Edge Function and SQL test paths for pull-request changes.

## Remaining release gates

1. Obtain a successful GitHub Actions run for the new Deno unit tests and function type-check.
2. Build a schema-complete disposable PostgreSQL/Supabase-compatible harness and execute all 20 owner/admin pgTAP assertions.
3. Run authenticated browser/API permission tests for Owner, Admin, Member, Collaborator, and Public.
4. Exercise the Edge Function against an isolated Supabase Auth + database environment, including real audit persistence and failure behavior.
5. Run hosted security advisors against that isolated deployment.

PR #1 remains draft and unmerged. No production migrations, role changes, Edge Function deployments, or hosted writes have occurred.
