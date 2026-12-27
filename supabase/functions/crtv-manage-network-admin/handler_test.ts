function assertEquals(actual: unknown, expected: unknown) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`Expected ${e}, received ${a}`);
}
import { createNetworkAdminHandler } from "./handler.ts";

const OWNER = "11111111-1111-4111-8111-111111111111";
const TARGET = "22222222-2222-4222-8222-222222222222";
const env = { get: (key: string) => ({
  SUPABASE_URL: "https://unit.test", SUPABASE_ANON_KEY: "anon", SUPABASE_SERVICE_ROLE_KEY: "service",
}[key]) };
function setup(opts: Record<string, unknown> = {}) {
  const caller = (opts.caller || { id: OWNER, app_metadata: { role: "network_owner" } }) as any;
  const target = (Object.hasOwn(opts, "target") ? opts.target : { id: TARGET, app_metadata: { display_name: "Test" } }) as any;
  const state: any = { caller, target, audit: [], updates: [], targetError: opts.targetError || null, updateError: opts.updateError || null, auditError: opts.auditError || null };
  const factory = (_url: string, key: string) => key === "anon"
    ? { auth: { getUser: async () => opts.authError ? { data: { user: null }, error: new Error("bad token") } : { data: { user: caller }, error: null } } }
    : {
      auth: { admin: {
        getUserById: async () => ({ data: { user: state.target }, error: state.targetError }),
        updateUserById: async (_id: string, patch: any) => {
          state.updates.push(patch);
          if (state.updateError) return { data: { user: null }, error: new Error("update failed") };
          state.target = { ...state.target, app_metadata: patch.app_metadata };
          return { data: { user: state.target }, error: null };
        },
      } },
      from: (table: string) => ({ insert: async (row: any) => {
        state.audit.push({ table, row });
        return { error: state.auditError ? new Error("audit failed") : null };
      } }),
    };
  return { handler: createNetworkAdminHandler(factory, env), state };
}
const request = (body: unknown, headers: Record<string,string> = {}) => new Request("https://unit.test", {
  method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body),
});
const payload = (action = "grant_admin", target_user_id = TARGET) => ({ action, target_user_id });

Deno.test("rejects requests without bearer authentication", async () => {
  const { handler } = setup();
  assertEquals((await handler(request(payload()))).status, 401);
});
Deno.test("rejects invalid or unverifiable sessions", async () => {
  const { handler } = setup({ authError: true });
  assertEquals((await handler(request(payload(), { Authorization: "Bearer bad" }))).status, 401);
});
Deno.test("denies admins, members, and user_metadata-only owner claims", async () => {
  for (const caller of [
    { id: OWNER, app_metadata: { role: "network_admin" } },
    { id: OWNER, app_metadata: {}, user_metadata: { role: "network_owner" } },
    { id: OWNER, app_metadata: {} },
  ]) {
    const { handler, state } = setup({ caller });
    assertEquals((await handler(request(payload(), { Authorization: "Bearer test" }))).status, 403);
    assertEquals(state.updates.length, 0);
  }
});
Deno.test("rejects malformed JSON shapes, actions, and UUIDs", async () => {
  const { handler } = setup();
  for (const body of [null, [], { action: "promote_owner", target_user_id: TARGET }, payload("grant_admin", "not-a-uuid")]) {
    assertEquals((await handler(request(body, { Authorization: "Bearer test" }))).status, 400);
  }
});
Deno.test("prevents owner self-targeting and changing another owner", async () => {
  const a = setup();
  assertEquals((await a.handler(request(payload("revoke_admin", OWNER), { Authorization: "Bearer test" }))).status, 400);
  const b = setup({ target: { id: TARGET, app_metadata: { role: "network_owner" } } });
  assertEquals((await b.handler(request(payload(), { Authorization: "Bearer test" }))).status, 409);
  assertEquals(b.state.updates.length, 0);
});
Deno.test("preserves unrelated CrowRules roles and refuses overwrite", async () => {
  const { handler, state } = setup({ target: { id: TARGET, app_metadata: { role: "podcasting_admin", keep: true } } });
  assertEquals((await handler(request(payload(), { Authorization: "Bearer test" }))).status, 409);
  assertEquals(state.updates.length, 0);
  assertEquals(state.audit[0].row.outcome, "denied");
});
Deno.test("grants and revokes admin while preserving other metadata", async () => {
  const grant = setup();
  const granted = await grant.handler(request(payload(), { Authorization: "Bearer test" }));
  assertEquals(granted.status, 200);
  assertEquals(grant.state.target.app_metadata, { display_name: "Test", role: "network_admin" });
  assertEquals(grant.state.audit[0].row.outcome, "success");

  const revoke = setup({ target: { id: TARGET, app_metadata: { role: "network_admin", keep: "yes" } } });
  const revoked = await revoke.handler(request(payload("revoke_admin"), { Authorization: "Bearer test" }));
  assertEquals(revoked.status, 200);
  assertEquals(revoke.state.target.app_metadata, { role: null, keep: "yes" });
});
Deno.test("records missing targets and Auth Admin failures", async () => {
  const missing = setup({ target: null, targetError: new Error("not found") });
  assertEquals((await missing.handler(request(payload(), { Authorization: "Bearer test" }))).status, 404);
  assertEquals(missing.state.audit[0].row.outcome, "failed");
  const failed = setup({ updateError: true });
  assertEquals((await failed.handler(request(payload(), { Authorization: "Bearer test" }))).status, 500);
  assertEquals(failed.state.audit[0].row.details.reason, "auth_admin_update_failed");
});
Deno.test("fails closed when the success audit write fails after Auth update", async () => {
  const { handler, state } = setup({ auditError: true });
  assertEquals((await handler(request(payload(), { Authorization: "Bearer test" }))).status, 500);
  assertEquals(state.target.app_metadata.role, "network_admin");
});
Deno.test("handles preflight and unsupported methods", async () => {
  const { handler } = setup();
  assertEquals((await handler(new Request("https://unit.test", { method: "OPTIONS" }))).status, 200);
  assertEquals((await handler(new Request("https://unit.test", { method: "GET" }))).status, 405);
});
