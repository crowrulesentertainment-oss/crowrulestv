/* CrowRules+ sitewide live visitor presence.
   One anonymous browser identity is shared across every page and tab.
   Heartbeats every 20s; visitors expire from the live count after 75s. */
(() => {
  "use strict";
  if (location.hostname === "localhost" || location.hostname === "127.0.0.1") return;

  const config = window.CR_SUPABASE_CONFIG || {};
  const endpoint = String(config.url || "").replace(/\/+$/, "");
  const publicKey = config.anonKey || "";
  if (!endpoint || !publicKey) {
    console.warn("[CrowRules+] Sitewide visitor counter is missing public Supabase configuration.");
    return;
  }

  const STORAGE_KEY = "crtv-site-live-visitor-id-v1";
  const HEARTBEAT_MS = 20000;
  const REFRESH_MS = 10000;
  const TIMEOUT_MS = 9000;
  let visitorId = "";
  let busy = false;
  let timer = null;

  function makeId() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") return window.crypto.randomUUID();
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c => {
      const r = Math.random() * 16 | 0;
      return (c === "x" ? r : (r & 3 | 8)).toString(16);
    });
  }

  try {
    visitorId = localStorage.getItem(STORAGE_KEY) || "";
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(visitorId)) {
      visitorId = makeId();
      localStorage.setItem(STORAGE_KEY, visitorId);
    }
  } catch (_) {
    visitorId = makeId();
  }

  const format = value => Math.max(0, Number(value) || 0).toLocaleString("en-US");
  const pathLabel = path => {
    if (path === "/crowrulestv/" || path === "/crowrulestv/index.html") return "Network landing page";
    if (path.startsWith("/crowrulestv/admin")) return "Mission Control";
    const last = path.split("/").filter(Boolean).pop() || "home";
    return last.replace(/\.html?$/i, "").replace(/[-_]+/g, " ").replace(/\b\w/g, c => c.toUpperCase());
  };

  function render(data) {
    if (!data || typeof data !== "object") return;
    const total = format(data.total);
    document.querySelectorAll("[data-crtv-site-live-total]").forEach(node => { node.textContent = total; });
    const list = document.querySelector("[data-crtv-site-live-pages]");
    if (list) {
      const pages = Array.isArray(data.pages) ? data.pages : [];
      list.innerHTML = pages.length
        ? pages.map(item => '<div class="crtv-live-page-row"><span>' +
            escapeHtml(pathLabel(String(item.path || ""))) +
            '</span><b>' + format(item.count) + '</b></div>').join("")
        : '<p class="muted">No active visitors yet.</p>';
    }
    document.querySelectorAll("[data-crtv-site-live-updated]").forEach(node => {
      node.textContent = "Updated " + new Date(data.updated_at || Date.now()).toLocaleTimeString();
    });
    document.querySelectorAll("[data-crtv-site-live-status]").forEach(node => {
      node.textContent = "LIVE";
      node.dataset.state = "connected";
    });
  }

  function escapeHtml(value) {
    return value.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  async function heartbeat() {
    if (busy || document.hidden || !navigator.onLine) return;
    busy = true;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const response = await fetch(endpoint + "/rest/v1/rpc/crtv_site_live_visitor_heartbeat", {
        method: "POST",
        headers: {
          "apikey": publicKey,
          "Content-Type": "application/json",
          "Accept": "application/json"
        },
        body: JSON.stringify({
          _visitor_id: visitorId,
          _page_path: location.pathname.slice(0, 300) || "/"
        }),
        cache: "no-store",
        credentials: "omit",
        referrerPolicy: "strict-origin-when-cross-origin",
        signal: controller.signal
      });
      if (!response.ok) throw new Error("HTTP " + response.status + " " + (await response.text()).slice(0, 180));
      render(await response.json());
    } catch (error) {
      document.querySelectorAll("[data-crtv-site-live-status]").forEach(node => {
        node.textContent = "RECONNECTING";
        node.dataset.state = "error";
      });
      console.warn("[CrowRules+] Sitewide live visitor update failed:", error);
    } finally {
      clearTimeout(timeout);
      busy = false;
    }
  }

  function start() {
    if (timer) clearInterval(timer);
    timer = setInterval(heartbeat, HEARTBEAT_MS);
  }

  heartbeat();
  start();
  document.addEventListener("visibilitychange", () => { if (!document.hidden) heartbeat(); });
  window.addEventListener("focus", heartbeat);
  window.addEventListener("online", heartbeat);
  window.addEventListener("pagehide", () => { if (timer) clearInterval(timer); });
})();
