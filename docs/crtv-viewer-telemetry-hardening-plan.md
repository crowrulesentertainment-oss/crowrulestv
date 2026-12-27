# CrowRules TV viewer telemetry hardening plan

Status: design checkpoint after browser call-site audit. No production changes have been made.

## Why this is separate

The hosted shared Supabase project currently allows public clients to insert viewer-session and heartbeat rows. The browser-generated session UUID is an identifier, not proof that a viewer owns the session. The public close-session RPC also accepts a session UUID and channel ID without an ownership credential.

This is a telemetry-integrity issue: fabricated session/heartbeat pairs can affect public aggregate viewer counts, and a caller who learns another session UUID can attempt to close it. The review found no evidence of actual exploitation.

Keep this work separate from the Owner/Admin governance migration. The shared project serves multiple CrowRules divisions, so changes must be narrowly scoped to CrowRules TV objects and routines.

## Completed browser call-site audit

The repository audit was run against the PR #1 source commit `f5aa9b9f6a8a585fa76ea4d2f6a6615b1c7ba315`.

### Channel viewer sessions

There is one channel-viewer session lifecycle implementation in `assets/js/app.js`, used by the shared channel page:

- `sendViewerHeartbeat()` creates a browser UUID with `crypto.randomUUID()`, stores it in `sessionStorage` under `crtv-viewer-session`, inserts into `crtv_viewer_sessions`, and appends to `crtv_viewer_heartbeats`.
- It runs immediately and every 15 seconds, and on focus/visibility restoration.
- `closeViewerSession()` directly calls `crtv_public_close_viewer_session` with the public anon key, the session UUID, and channel ID. It is triggered by `pagehide` and `beforeunload`.
- The shared `channel.html` loads `assets/js/app.js`; the other channel-experience scripts audited do not contain additional direct writes to these two tables or calls to the close RPC.
- The database table definitions and public insert policies originate in `supabase/migrations/20261222_crtv_viewer_analytics.sql`. The aggregate counter is aligned in `supabase/migrations/20261224_align_crtv_current_viewer_counts.sql`.
- The hosted close RPC implementation was not found in the checked-in migration files; its deployed definition must be treated as hosted-only until its exact SQL is recovered and added to version control.

This narrows the channel-session client migration to one shared implementation, but it does not remove the need to test every channel entry, reload, channel switch, multi-tab, and pagehide path.

## Adjacent finding: sitewide live visitor counter

The audit also found a separate, sitewide visitor-presence system. Do not mistake it for the channel-viewer session system and do not silently mix it into this PR.

- `assets/js/site-live-visitors.js` generates a UUID, stores it in localStorage under `crtv-site-live-visitor-id-v1`, and calls `crtv_site_live_visitor_heartbeat` every 20 seconds.
- `channel.html` loads this script, and it is intended to be included sitewide.
- `supabase/migrations/20261225140000_crtv_sitewide_live_visitors.sql` defines a SECURITY DEFINER RPC that accepts any caller-supplied UUID and upserts it into the visitor-presence table. The table itself has RLS enabled and direct browser table privileges revoked, but the RPC intentionally grants anon/authenticated execute.
- Therefore, the sitewide visitor count has a similar identity-forgery/inflation concern: a caller can choose arbitrary visitor UUIDs and submit heartbeats. The RPC also returns aggregate page counts.
- This is a separate cross-page counter with different browser storage semantics and a separate database routine. It needs its own scope decision, migration, tests, and rollout plan. The current PR #2 is limited to the channel viewer sessions and heartbeats.

## Target design

### 1. One narrowly scoped public Edge Function

Add a CrowRules TV viewer-session Edge Function with three operations:

- `start`: validate an active channel, generate a cryptographically random opaque bearer credential (at least 256 bits), create the session, and return the session ID plus the credential once.
- `heartbeat`: require the bearer credential, validate its hash against the private session record, and atomically update the matching active session and heartbeat.
- `close`: require the same bearer credential and close only the session associated with that credential.

The public session UUID remains a locator only. It must never authorize heartbeat or close operations.

The endpoint is intentionally callable by anonymous viewers, so the function must authenticate each operation itself. Keep the service-role key server-side only. Apply strict request-body limits, CORS allow-listing for the published CrowRules TV origins, method/content-type checks, and generic error responses that do not reveal whether a session ID exists.

### 2. Private credential records and database boundaries

Add a narrowly scoped private credential table keyed by session ID. Store only a cryptographic hash of the opaque credential, never the bearer credential itself. Include server-issued/expiry timestamps and enough state to enforce one active credential per session.

Use a transaction-safe database operation for heartbeat and close so credential validation, active-session checks, channel matching, expiry checks, and writes cannot race. Enforce a minimum heartbeat interval server-side (target: no more than one accepted heartbeat per 20 seconds per session) and expire stale sessions consistently with the existing 75-second public-current-viewer window.

Remove anonymous/authenticated direct INSERT privileges and public INSERT policies from the raw session and heartbeat tables only after the new client has been deployed and verified. Keep raw rows restricted to the existing trusted Mission Control roles. Keep public reads aggregate-only through the current viewer-count function; do not expose raw session IDs, credential hashes, or heartbeat rows.

### 3. Abuse controls

- Enforce per-session heartbeat cadence and session lifetime in the database transaction, not only in browser JavaScript.
- Add a server-side start-request rate limit using a privacy-preserving, keyed hash of a trusted gateway-provided client address where available. Do not persist raw IP addresses.
- Add a global emergency limit and observability for rejected starts/heartbeats/closes.
- Do not claim that a browser credential prevents a determined bot from creating many sessions. If testing shows public start abuse remains practical, evaluate a privacy-conscious challenge or stronger admission control as a separate product decision.
- Never use user-editable `user_metadata` as an authorization signal. Signed-in status may be useful for analytics but is not a substitute for the opaque session credential.

### 4. Safe client rollout

The channel-session call-site audit is complete. Use the single shared implementation in `assets/js/app.js` for the client cutover.

1. Add the Edge Function and private credential schema while legacy writes still work.
2. Update `sendViewerHeartbeat()` and `closeViewerSession()` to call `start`, `heartbeat`, and `close`; keep the credential in session-scoped browser storage and never log it.
3. Verify counts, pagehide close behavior, channel switching, reloads, multi-tab isolation, and anonymous viewers in a disposable local Supabase stack.
4. Only after all client paths are confirmed, revoke public table writes and public execution of the legacy close RPC.
5. Monitor aggregate counts and rejected-operation metrics before any hosted rollout.

Do not deploy the function or apply the migration to the shared hosted project as part of this branch.

## Required tests / release gates

### Edge Function tests
- Missing, malformed, short, expired, or incorrect credentials are rejected.
- A session UUID alone cannot heartbeat or close a session.
- A credential for channel A cannot affect channel B.
- A credential cannot be reused after close or expiry.
- The bearer credential is returned only by start and is never persisted or logged.
- Heartbeat requests inside the minimum interval are rejected without extending session freshness.
- Repeated close is idempotent and cannot affect another session.
- Oversized bodies, invalid methods, and disallowed origins are rejected.
- Rate limits are enforced under concurrent start and heartbeat requests.

### Database / integration tests
- Anonymous and authenticated browser roles cannot INSERT into raw session or heartbeat tables after cutover.
- Only the Edge Function's server-side database path can create/update telemetry.
- Concurrent heartbeat/close requests produce a consistent final state.
- Forged UUIDs and fabricated heartbeat rows cannot increase public counts.
- A closed, expired, missing, or channel-mismatched session never contributes to counts.
- The public aggregate function still returns counts only and no identifying data.
- Existing Mission Control admin reads and cleanup behavior remain intact.

### Browser tests
- Anonymous visitor start/heartbeat/close lifecycle.
- Multiple tabs use separate session credentials.
- Reload and channel-switch behavior does not create duplicate active sessions.
- Page close sends best-effort close while stale-session expiry remains the fallback.
- A second visitor cannot close the first visitor's session even when given its UUID.
- Public viewer counts remain aggregate-only and update correctly.

### Release controls
- Run migrations and all tests against a disposable local Supabase stack.
- Run the Supabase security advisor against that isolated stack.
- Review the hosted shared-project object inventory and exact migration diff before requesting deployment approval.
- Schedule client/function/schema rollout together; do not revoke legacy writes before all deployed clients use the new endpoint.
- No production write, migration, role change, or Edge Function deployment without explicit approval.

## Current source findings

- `crtv_viewer_sessions` and `crtv_viewer_heartbeats` currently grant public insert access with timestamp-window policies.
- `crtv_public_current_viewers()` returns aggregate channel counts based on recent heartbeats and open sessions.
- The hosted `crtv_public_close_viewer_session(uuid,text)` routine is SECURITY DEFINER and accepts a session UUID/channel pair without an ownership credential.
- The checked-in channel-viewer browser call-site audit is complete: one shared implementation in `assets/js/app.js`.
- The separate sitewide visitor heartbeat RPC accepts a caller-chosen UUID and should be tracked independently from this channel-session hardening work.

## References

- [Supabase Edge Functions](https://supabase.com/docs/guides/functions)
- [Securing Edge Functions](https://supabase.com/docs/guides/functions/auth)
- [Securing your data](https://supabase.com/docs/guides/database/secure-data)
- [Supabase testing and linting](https://supabase.com/docs/guides/local-development/cli/testing-and-linting)


## Additional hosted ACL observation (read-only)

A further read-only inspection of the live table ACLs found that both `crtv_viewer_sessions` and `crtv_viewer_heartbeats` have broad effective grants for `anon` and `authenticated`, beyond the narrow grants stated in the original migration:

- Both tables currently show effective `SELECT`, `INSERT`, `DELETE`, and `TRUNCATE` for `anon`.
- `crtv_viewer_heartbeats` also shows effective `UPDATE` for `anon`; `crtv_viewer_sessions` does not.
- The existing RLS policies do not provide anonymous SELECT/UPDATE/DELETE row access, but PostgreSQL RLS does not apply to `TRUNCATE`. The TRUNCATE privilege is therefore a separate least-privilege defect even though ordinary PostgREST clients do not expose arbitrary SQL statements.
- Authenticated roles also have broad table privileges; row policies currently restrict the intended row operations.

The eventual cutover migration must explicitly inspect and revoke unnecessary table-level privileges for `anon` and `authenticated`, then grant only the exact privileges needed by the replacement server-side path and trusted Mission Control readers. Do not assume that dropping an INSERT policy alone removes the underlying table privilege. Include ACL assertions in the isolated migration tests.

No hosted privileges were changed by this review.
