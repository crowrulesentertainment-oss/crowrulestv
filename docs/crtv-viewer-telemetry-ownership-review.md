# CrowRules TV viewer telemetry and ownership recovery review

**Review date:** 2026-12-27 UTC  
**Scope:** Read-only review of the shared Supabase project's live viewer-session objects and the CrowRules TV Owner/Admin branch. No production writes were performed.

## Isolated validation results

Workflow: https://github.com/crowrulesentertainment-oss/crowrulestv/actions/runs/52062294426

- Real local GoTrue grant/revoke integration passed; both successful actions persisted in the governance audit table.
- Full Mission Control browser login matrix passed for Owner, Admin, Member, Collaborator, and Public.
- `supabase db advisors --type security --level info` ran against the disposable local Supabase database and returned **No issues found**.
- Disposable Auth users and local Supabase services were cleaned up.

This is a clean result for the branch's isolated fixture. It does not clear the separate hosted shared-project findings or certify objects that are not represented in the fixture.

## Hosted viewer telemetry — follow-up required

The following were inspected read-only in shared project `cevylpnoexugwgygvtgu`.

### Current public close RPC

Signature: `public.crtv_public_close_viewer_session(uuid,text)`

- It is `SECURITY DEFINER` and has `search_path = public`.
- It is executable by `anon` and `authenticated`.
- It updates `crtv_viewer_sessions` where the supplied `session_id` and `channel_id` match an open row.
- It does not require a signed session token, per-session secret, authenticated owner, or other proof that the caller owns the session.

The browser currently sends the session UUID and channel ID with the public anon key. The UUID is generated with `crypto.randomUUID()` and stored in `sessionStorage`. This makes blind guessing difficult, but it is not an authorization check; anyone who obtains a session UUID can attempt to close that session.

### Anonymous session and heartbeat writes

Both `crtv_viewer_sessions` and `crtv_viewer_heartbeats` have RLS enabled. Their public insert policies constrain client timestamps to a short window, but do not establish that a session was issued by a trusted server or that a heartbeat belongs to the caller's session.

The current client can insert a session row with a client-generated UUID and append heartbeats for it. The public current-viewer aggregate joins heartbeat rows to open session rows, so a client can create fabricated session/heartbeat pairs and potentially inflate public viewer counts. This is an abuse-resistance and telemetry-integrity issue; no evidence of actual exploitation was established by this review.

### Recommended remediation before relying on viewer counts

1. Move session creation, heartbeat acceptance, and close operations behind a narrowly scoped server-side endpoint (for example, a Supabase Edge Function) that issues and validates an opaque per-session credential.
2. Store only a hash of the session credential; require proof on heartbeat and close. Do not treat possession of a public session UUID as authorization.
3. Enforce server-side rate limits and reasonable per-session/channel heartbeat cadence. Reject heartbeat events for missing, ended, expired, or mismatched sessions.
4. Add isolated integration tests proving that anonymous clients cannot forge sessions, inflate counts without a valid issued credential, or close another viewer's session.
5. Preserve aggregate-only public reads; do not expose raw session or heartbeat rows.

Do not patch this shared-project behavior as part of the Owner/Admin governance migration. It needs its own reviewed migration and client/server rollout so existing viewers are not silently dropped.

## Owner continuity and recovery

A read-only aggregate query of `auth.users.raw_app_meta_data` found **one** account with trusted `network_owner` role and no additional `network_admin` accounts at the time of review. No user identifiers are included here.

The current Owner-only Edge Function intentionally:
- rejects self-targeting;
- rejects attempts to change an account already marked `network_owner`;
- supports only grant/revoke of `network_admin`, not Owner transfer.

This protects the sole Owner from accidental removal through this endpoint. However, there is no in-application Owner transfer or recovery workflow in this branch. Loss of access to the sole Owner account would require an out-of-band recovery by a Supabase project/organization authority.

### Required continuity gate

Before release, document and test a recovery procedure with the authorized Supabase organization/project owner. Any future Owner transfer feature must be separate from admin appointment and should:
- require recent reauthentication and explicit confirmation;
- establish and verify the successor Owner before the incumbent Owner is removed;
- preserve at least one trusted Owner throughout the process;
- serialize concurrent transfer attempts and persist immutable audit events;
- include a tested rollback/recovery path if Auth metadata changes partially fail.

Do not add a public or Admin-accessible Owner-promotion RPC. Do not change live Auth roles during this review.

## Release disposition

- Isolated security advisor: passed for the disposable test fixture.
- Mission Control role visibility: passed for all five tested states.
- Viewer telemetry ownership/rate limiting: follow-up required; do not treat public live viewer counts as abuse-resistant.
- Owner continuity: sole Owner is protected by the current appointment endpoint, but documented out-of-band recovery is still required.
- Hosted project: read-only inspection only. No migration, grant change, Edge Function deployment, or production write occurred.
- PR #1 remains draft and unmerged.
