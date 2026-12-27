# CrowRules TV viewer telemetry hardening plan

Status: design checkpoint only. No production changes have been made.

## Why this is separate

The hosted shared Supabase project currently allows public clients to insert viewer-session and heartbeat rows. The browser-generated session UUID is an identifier, not proof that a viewer owns the session. The public close-session RPC also accepts a session UUID and channel ID without an ownership credential.

This is a telemetry-integrity issue: fabricated session/heartbeat pairs can affect public aggregate viewer counts, and a caller who learns another session UUID can attempt to close it. The review found no evidence of actual exploitation.

Keep this work separate from the Owner/Admin governance migration. The shared project serves multiple CrowRules divisions, so changes must be narrowly scoped to CrowRules TV objects and routines.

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

Before changing client code, finish the call-site audit across every CrowRules TV page and script. Identify all direct writes to `crtv_viewer_sessions`, `crtv_viewer_heartbeats`, and calls to `crtv_public_close_viewer_session`; do not assume the channel page is the only caller.

Then use a compatibility rollout:

1. Add the Edge Function and private credential schema while legacy writes still work.
2. Update every client call-site to use `start`, `heartbeat`, and `close`; keep the credential in session-scoped browser storage and never log it.
3. Verify counts, pagehide close behavior, channel switching, reloads, and anonymous viewers in a disposable local Supabase stack.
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
- The full browser call-site audit is still outstanding. No client implementation or migration should be authored until that audit identifies every writer and the current channel/session lifecycle.

## References

- [Supabase Edge Functions](https://supabase.com/docs/guides/functions)
- [Securing Edge Functions](https://supabase.com/docs/guides/functions/auth)
- [Securing your data](https://supabase.com/docs/guides/database/secure-data)
- [Supabase testing and linting](https://supabase.com/docs/guides/local-development/cli/testing-and-linting)
