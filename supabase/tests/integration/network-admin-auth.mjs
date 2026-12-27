import assert from "node:assert/strict";

const api = process.env.API_URL || "http://127.0.0.1:54321";
const anon = process.env.ANON_KEY;
const service = process.env.SERVICE_ROLE_KEY;
assert.ok(anon && service, "API_URL, ANON_KEY, and SERVICE_ROLE_KEY are required");

async function request(path, { method = "GET", key = service, token, body } = {}) {
  const response = await fetch(`${api}${path}`, {
    method,
    headers: {
      apikey: key,
      Authorization: `Bearer ${token || key}`,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const raw = await response.text();
  let data;
  try { data = raw ? JSON.parse(raw) : null; } catch { data = raw; }
  return { status: response.status, data };
}
async function createUser(email, role, userMetadata = {}) {
  const r = await request("/auth/v1/admin/users", {
    method: "POST",
    body: {
      email,
      password: "Local-Only-Integration-Password-2026!",
      email_confirm: true,
      app_metadata: role ? { role } : {},
      user_metadata: userMetadata,
    },
  });
  assert.ok([200, 201].includes(r.status), `create user failed: ${r.status} ${JSON.stringify(r.data)}`);
  return r.data.user ?? r.data;
}
async function signIn(email) {
  const r = await request("/auth/v1/token?grant_type=password", {
    method: "POST",
    key: anon,
    body: { email, password: "Local-Only-Integration-Password-2026!" },
  });
  assert.equal(r.status, 200, `sign-in failed: ${r.status} ${JSON.stringify(r.data)}`);
  return r.data.access_token;
}
async function invoke(token, action, targetId) {
  return request("/functions/v1/crtv-manage-network-admin", {
    method: "POST",
    key: anon,
    token,
    body: { action, target_user_id: targetId },
  });
}
async function readUser(id) {
  const r = await request(`/auth/v1/admin/users/${id}`);
  assert.equal(r.status, 200, `read user failed: ${r.status} ${JSON.stringify(r.data)}`);
  return r.data.user ?? r.data;
}

const tag = `crtv-auth-test-${Date.now()}`;
const created = [];
try {
  const owner = await createUser(`${tag}-owner@example.test`, "network_owner");
  created.push(owner.id);
  const target = await createUser(`${tag}-target@example.test`, null, { test_identity: true });
  created.push(target.id);
  const admin = await createUser(`${tag}-admin@example.test`, "network_admin");
  created.push(admin.id);
  const ownerToken = await signIn(owner.email);
  const adminToken = await signIn(admin.email);

  const granted = await invoke(ownerToken, "grant_admin", target.id);
  assert.equal(granted.status, 200, `grant failed: ${granted.status} ${JSON.stringify(granted.data)}`);
  assert.equal(granted.data.role, "network_admin");
  const afterGrant = await readUser(target.id);
  assert.equal(afterGrant.app_metadata.role, "network_admin");
  assert.equal(afterGrant.user_metadata.test_identity, true);

  const denied = await invoke(adminToken, "revoke_admin", target.id);
  assert.equal(denied.status, 403, `non-owner should be denied: ${denied.status}`);
  const afterDenied = await readUser(target.id);
  assert.equal(afterDenied.app_metadata.role, "network_admin");

  const revoked = await invoke(ownerToken, "revoke_admin", target.id);
  assert.equal(revoked.status, 200, `revoke failed: ${revoked.status} ${JSON.stringify(revoked.data)}`);
  const afterRevoke = await readUser(target.id);
  assert.ok(
    !afterRevoke.app_metadata?.role,
    "revoke must remove the trusted network_admin role from Auth app_metadata",
  );
  assert.equal(afterRevoke.user_metadata.test_identity, true);

  const audit = await request(
    `/rest/v1/crtv_network_governance_audit?select=actor_user_id,target_user_id,action,outcome,details&actor_user_id=eq.${owner.id}&target_user_id=eq.${target.id}&order=id.asc`
  );
  assert.equal(audit.status, 200, `audit read failed: ${audit.status} ${JSON.stringify(audit.data)}`);
  assert.equal(audit.data.length, 2, "expected exactly two owner appointment audit records");
  assert.deepEqual(audit.data.map((row) => [row.action, row.outcome]), [
    ["grant_admin", "success"],
    ["revoke_admin", "success"],
  ]);

  console.log("PASS: local Supabase Auth created real users and issued real access tokens.");
  console.log("PASS: owner grant changed target app_metadata through Auth Admin API.");
  console.log("PASS: non-owner administrator was denied and could not change the target.");
  console.log("PASS: owner revoke removed only the network_admin role and preserved user_metadata.");
  console.log("PASS: both successful actions persisted in the real Postgres governance audit table.");
} finally {
  for (const id of created) {
    const r = await request(`/auth/v1/admin/users/${id}`, { method: "DELETE" });
    if (![200, 204].includes(r.status)) {
      console.error(`Cleanup warning for test user ${id}: ${r.status} ${JSON.stringify(r.data)}`);
    }
  }
}
