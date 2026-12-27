import assert from "node:assert/strict";
import { chromium } from "playwright";

const api = process.env.API_URL || "http://127.0.0.1:54321";
const anon = process.env.ANON_KEY;
const base = process.env.MISSION_CONTROL_URL || "http://127.0.0.1:4173/admin/index.html";
assert.ok(anon, "ANON_KEY is required");

const password = "Local-Only-Mission-Control-Password-2026!";
async function authRequest(path, { method = "GET", body } = {}) {
  const response = await fetch(api + path, {
    method,
    headers: {
      apikey: process.env.SERVICE_ROLE_KEY,
      Authorization: "Bearer " + process.env.SERVICE_ROLE_KEY,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const raw = await response.text();
  let data;
  try { data = raw ? JSON.parse(raw) : null; } catch { data = raw; }
  return { status: response.status, data };
}
async function createUser(email, role) {
  const r = await authRequest("/auth/v1/admin/users", {
    method: "POST",
    body: {
      email,
      password,
      email_confirm: true,
      app_metadata: role ? { role } : {},
      user_metadata: { mission_control_browser_test: true },
    },
  });
  assert.ok([200, 201].includes(r.status), "create user failed: " + JSON.stringify(r.data));
  return r.data.user ?? r.data;
}
async function removeUser(id) {
  const r = await authRequest("/auth/v1/admin/users/" + id, { method: "DELETE" });
  assert.ok([200, 204].includes(r.status), "test user cleanup failed: " + r.status);
}
async function loginAs(browser, email, role) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.route("**/assets/js/supabase-config.js*", route => route.fulfill({
    status: 200,
    contentType: "application/javascript",
    body: "window.CR_SUPABASE_CONFIG = " + JSON.stringify({ url: api, anonKey: anon }) + ";"
      + "window.crtvGetSupabaseClient = function(){ if(window.crtvSupabaseClient)return window.crtvSupabaseClient;"
      + "window.crtvSupabaseClient=window.supabase.createClient(window.CR_SUPABASE_CONFIG.url,window.CR_SUPABASE_CONFIG.anonKey);"
      + "return window.crtvSupabaseClient; };",
  }));
  await page.goto(base, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.querySelector("#config-note")?.textContent.includes("Project configured"));
  await page.locator("#email").fill(email);
  await page.locator("#password").fill(password);
  await page.locator("#login-btn").click();

  if (role === "member" || role === "collaborator") {
    await page.waitForFunction(() => {
      const login = document.querySelector("#login-panel");
      const notice = document.querySelector("#notice");
      return login && !login.classList.contains("hidden") && notice?.textContent.includes("Access denied");
    });
    assert.equal(await page.locator("#dashboard").evaluate(el => !el.classList.contains("hidden")), false,
      role + " must not enter the Mission Control dashboard");
    await context.close();
    console.log("PASS: " + role + " can authenticate but is denied Mission Control dashboard access.");
    return;
  }

  await page.waitForFunction(() => {
    const dashboard = document.querySelector("#dashboard");
    return dashboard && !dashboard.classList.contains("hidden");
  });
  const expected = role === "network_owner" ? "NETWORK OWNER" : "NETWORK ADMINISTRATOR";
  await page.waitForFunction(text => document.querySelector("#crtv-role-name")?.textContent === text, expected);
  const governanceVisible = await page.locator("#crtv-governance-section").evaluate(el => !el.classList.contains("hidden"));
  const adminNoteVisible = await page.locator("#crtv-admin-governance-note").evaluate(el => !el.classList.contains("hidden"));
  assert.equal(governanceVisible, role === "network_owner",
    role + " governance panel visibility must match the trusted app_metadata role");
  assert.equal(adminNoteVisible, role === "network_admin",
    role + " governance explanation visibility must match the trusted app_metadata role");
  if (role === "network_owner") {
    await page.getByRole("heading", { name: "Recent governance audit" }).waitFor({ timeout: 10000 });
  }
  await context.close();
  console.log("PASS: " + expected + " sees the correct Mission Control dashboard and governance controls.");
}


async function verifyPublicDenial(browser) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.route("**/assets/js/supabase-config.js*", route => route.fulfill({
    status: 200,
    contentType: "application/javascript",
    body: "window.CR_SUPABASE_CONFIG = " + JSON.stringify({ url: api, anonKey: anon }) + ";"
      + "window.crtvGetSupabaseClient = function(){ if(window.crtvSupabaseClient)return window.crtvSupabaseClient;"
      + "window.crtvSupabaseClient=window.supabase.createClient(window.CR_SUPABASE_CONFIG.url,window.CR_SUPABASE_CONFIG.anonKey);"
      + "return window.crtvSupabaseClient; };",
  }));
  await page.goto(base, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.querySelector("#config-note")?.textContent.includes("Project configured"));
  await page.waitForFunction(() => {
    const login = document.querySelector("#login-panel");
    return login && !login.classList.contains("hidden");
  });
  assert.equal(await page.locator("#dashboard").evaluate(el => !el.classList.contains("hidden")), false,
    "Public visitor must not see the Mission Control dashboard");
  assert.equal(await page.locator("#login-panel").evaluate(el => !el.classList.contains("hidden")), true,
    "Public visitor must remain at the login panel");
  await context.close();
  console.log("PASS: Public visitor remains unauthenticated and is denied dashboard access.");
}

const tag = "crtv-mc-browser-" + Date.now();
const users = [];
const browser = await chromium.launch({ headless: true });
try {
  const owner = await createUser(tag + "-owner@example.test", "network_owner");
  users.push(owner.id);
  const admin = await createUser(tag + "-admin@example.test", "network_admin");
  users.push(admin.id);
  const member = await createUser(tag + "-member@example.test", null);
  users.push(member.id);
  const collaborator = await createUser(tag + "-collaborator@example.test", "collaborator");
  users.push(collaborator.id);

  await loginAs(browser, owner.email, "network_owner");
  await loginAs(browser, admin.email, "network_admin");
  await loginAs(browser, member.email, "member");
  await loginAs(browser, collaborator.email, "collaborator");
  await verifyPublicDenial(browser);
  console.log("Mission Control browser login matrix passed: Owner, Admin, Member, Collaborator, Public.");
} finally {
  await browser.close();
  for (const id of users) {
    try { await removeUser(id); }
    catch (error) { console.error("Cleanup warning for test user " + id + ": " + error.message); }
  }
}
