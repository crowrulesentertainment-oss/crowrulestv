import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { chromium } from "playwright";

const API = process.env.PGRST_URL || "http://127.0.0.1:3000";
const SECRET = process.env.PGRST_JWT_SECRET;
if (!SECRET) throw new Error("PGRST_JWT_SECRET is required");

function token(sub, appRole, userRole) {
  const b64 = value => Buffer.from(JSON.stringify(value)).toString("base64url");
  const header = b64({ alg: "HS256", typ: "JWT" });
  const now = Math.floor(Date.now() / 1000);
  const claims = {
    role: "authenticated", sub, aud: "authenticated", iat: now, exp: now + 300,
    app_metadata: appRole ? { role: appRole } : {},
    user_metadata: userRole ? { role: userRole } : {},
  };
  const payload = b64(claims);
  const unsigned = header + "." + payload;
  return unsigned + "." + createHmac("sha256", SECRET).update(unsigned).digest("base64url");
}

const ids = {
  owner: "11111111-1111-4111-8111-111111111111",
  admin: "22222222-2222-4222-8222-222222222222",
  member: "33333333-3333-4333-8333-333333333333",
  collaborator: "44444444-4444-4444-8444-444444444444",
  spoof: "55555555-5555-4555-8555-555555555555",
};
const tokens = {
  owner: token(ids.owner, "network_owner"),
  admin: token(ids.admin, "network_admin"),
  member: token(ids.member),
  collaborator: token(ids.collaborator, "collaborator"),
  spoof: token(ids.spoof, undefined, "network_owner"),
};

const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  await page.goto("http://127.0.0.1:4173/");
  const call = (auth, path, method = "GET", body) => page.evaluate(async args => {
    const headers = { Prefer: "return=representation" };
    if (args.token) headers.Authorization = "Bearer " + args.token;
    if (args.body !== undefined) headers["Content-Type"] = "application/json";
    const response = await fetch(args.api + args.path, {
      method: args.method, headers,
      body: args.body === undefined ? undefined : JSON.stringify(args.body),
    });
    return { status: response.status, text: await response.text() };
  }, { api: API, token: auth, path, method, body });

  // Public: no browser session must not read owner governance data or invoke admin RPCs.
  const publicRead = await call(undefined, "/crtv_network_governance?select=setting_key");
  assert.ok(publicRead.status < 200 || publicRead.status >= 300, "Public must not read governance settings");
  const publicRpc = await call(undefined, "/rpc/crtv_admin_review_creator_application", "POST", {
    p_application_id: ids.member, p_decision: "not-a-decision", p_admin_notes: null,
  });
  assert.ok(publicRpc.status < 200 || publicRpc.status >= 300, "Public must not execute admin RPC");

  // Owner: can read/write governance; trigger-generated audit entry is visible.
  const ownerInsert = await call(tokens.owner, "/crtv_network_governance", "POST", {
    setting_key: "browser_permission_owner", setting_value: { enabled: true }, description: "isolated browser test",
  });
  assert.ok(ownerInsert.status >= 200 && ownerInsert.status < 300, "Owner must create governance setting: " + ownerInsert.text);
  const ownerRead = await call(tokens.owner, "/crtv_network_governance?setting_key=eq.browser_permission_owner&select=setting_key");
  assert.equal(ownerRead.status, 200);
  assert.match(ownerRead.text, /browser_permission_owner/);
  const ownerAudit = await call(tokens.owner, "/crtv_network_governance_audit?select=action,outcome&action=eq.setting_insert");
  assert.equal(ownerAudit.status, 200);
  assert.match(ownerAudit.text, /setting_insert/);
  const ownerRpc = await call(tokens.owner, "/rpc/crtv_admin_review_creator_application", "POST", {
    p_application_id: ids.member, p_decision: "not-a-decision", p_admin_notes: null,
  });
  assert.equal(ownerRpc.status, 400, "Owner should pass the admin gate and reach input validation");

  // Administrator: operational RPC authorization remains; owner governance stays hidden and immutable.
  const adminRead = await call(tokens.admin, "/crtv_network_governance?select=setting_key");
  assert.equal(adminRead.status, 200);
  assert.equal(adminRead.text, "[]", "Admin must not see owner-only governance rows");
  const adminInsert = await call(tokens.admin, "/crtv_network_governance", "POST", {
    setting_key: "browser_permission_admin", setting_value: {}, description: "must be rejected",
  });
  assert.ok(adminInsert.status < 200 || adminInsert.status >= 300, "Admin must not write owner governance settings");
  const adminAudit = await call(tokens.admin, "/crtv_network_governance_audit?select=id");
  assert.equal(adminAudit.status, 200);
  assert.equal(adminAudit.text, "[]", "Admin must not see owner audit rows");
  const adminRpc = await call(tokens.admin, "/rpc/crtv_admin_review_creator_application", "POST", {
    p_application_id: ids.member, p_decision: "not-a-decision", p_admin_notes: null,
  });
  assert.equal(adminRpc.status, 400, "Admin should pass operational admin gate and reach input validation");

  // Member, collaborator and user_metadata spoof: no owner/admin authorization.
  for (const [label, jwt] of [["Member", tokens.member], ["Collaborator", tokens.collaborator], ["user_metadata spoof", tokens.spoof]]) {
    const read = await call(jwt, "/crtv_network_governance?select=setting_key");
    assert.equal(read.status, 200, label + " should receive an RLS-filtered empty result");
    assert.equal(read.text, "[]", label + " must not read owner governance rows");
    const write = await call(jwt, "/crtv_network_governance", "POST", {
      setting_key: "browser_permission_" + label.replaceAll(" ", "_"), setting_value: {}, description: "must be rejected",
    });
    assert.ok(write.status < 200 || write.status >= 300, label + " must not write governance settings");
    const rpc = await call(jwt, "/rpc/crtv_admin_review_creator_application", "POST", {
      p_application_id: ids.member, p_decision: "not-a-decision", p_admin_notes: null,
    });
    assert.ok(rpc.status < 200 || rpc.status >= 300, label + " must not pass operational admin RPC gate");
  }

  console.log("Browser permission matrix passed: Public, Owner, Admin, Member, Collaborator, user_metadata spoof.");
} finally {
  await browser.close();
}
