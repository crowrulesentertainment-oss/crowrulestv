/* CrowRules TV public counters.
   Uses the public Supabase REST RPC endpoint directly so counter updates do not
   depend on app hydration, the shared JS client, or other page modules. */
(() => {
  "use strict";
  const allowedPages = new Set(["home", "live", "channel", "guide", "ondemand"]);
  if (!allowedPages.has(document.body?.dataset?.page || "")) return;

  const config = window.CR_SUPABASE_CONFIG || {};
  const endpoint = String(config.url || "").replace(/\/+$/, "");
  const publicKey = config.anonKey || "";
  const refreshMs = 10000;
  const timeoutMs = 9000;
  const state = {
    current: null,
    views: null,
    busy: false,
    timer: null,
    failures: 0,
    lastSuccess: 0
  };
  const format = value => Math.max(0, Number(value) || 0).toLocaleString("en-US");
  const normalizeRows = (data, valueField) => {
    if (!Array.isArray(data)) throw new Error("Counter RPC returned an unexpected response.");
    return new Map(data.map(row => [String(row.channel_id), Math.max(0, Number(row[valueField]) || 0)]));
  };

  function paint(selector, value, stateName) {
    document.querySelectorAll(selector).forEach(node => {
      const target = node.querySelector("b");
      if (target) target.textContent = value;
      node.dataset.counterState = stateName || "live";
      node.removeAttribute("title");
    });
  }
  function paintRows(selector, map, fieldLabel) {
    if (!map) return;
    document.querySelectorAll(selector).forEach(node => {
      const id = node.dataset.viewerCount || node.dataset.channelViewCount;
      if (!id) return;
      const value = map.get(id) || 0;
      const target = node.querySelector("b");
      if (target) target.textContent = format(value);
      node.dataset.counterState = "live";
      node.setAttribute("aria-label", format(value) + " " + fieldLabel);
      node.removeAttribute("title");
      if (selector === "[data-viewer-count]") node.classList.toggle("has-viewers", value > 0);
    });
  }
  function paintAll() {
    if (state.current) {
      const total = [...state.current.values()].reduce((sum, count) => sum + count, 0);
      paint("[data-total-current-viewers]", format(total));
      paintRows("[data-viewer-count]", state.current, "current viewers");
    }
    if (state.views) {
      const total = [...state.views.values()].reduce((sum, count) => sum + count, 0);
      paint("[data-total-channel-views]", format(total));
      paintRows("[data-channel-view-count]", state.views, "total channel views");
    }
  }
  async function callRpc(name, valueField) {
    if (!endpoint || !publicKey) throw new Error("Public Supabase configuration is missing.");
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(endpoint + "/rest/v1/rpc/" + name, {
        method: "POST",
        headers: {
          "apikey": publicKey,
          "Content-Type": "application/json",
          "Accept": "application/json"
        },
        body: "{}",
        cache: "no-store",
        credentials: "omit",
        referrerPolicy: "strict-origin-when-cross-origin",
        signal: controller.signal
      });
      if (!response.ok) {
        const detail = (await response.text()).slice(0, 240);
        throw new Error(name + " returned HTTP " + response.status + (detail ? ": " + detail : ""));
      }
      return normalizeRows(await response.json(), valueField);
    } finally {
      clearTimeout(timeout);
    }
  }
  async function refresh() {
    if (state.busy || document.visibilityState === "prerender" || document.hidden) return;
    state.busy = true;
    try {
      const results = await Promise.allSettled([
        callRpc("crtv_public_current_viewers", "viewer_count"),
        callRpc("crtv_public_channel_view_counts", "total_views")
      ]);
      let succeeded = false;
      if (results[0].status === "fulfilled") {
        state.current = results[0].value;
        succeeded = true;
      } else {
        console.warn("[CrowRules TV] Current-viewer refresh failed:", results[0].reason);
      }
      if (results[1].status === "fulfilled") {
        state.views = results[1].value;
        succeeded = true;
      } else {
        console.warn("[CrowRules TV] Channel-view refresh failed:", results[1].reason);
      }
      if (succeeded) {
        state.failures = 0;
        state.lastSuccess = Date.now();
        paintAll();
        window.dispatchEvent(new CustomEvent("crtv:counters-updated", {
          detail: {
            currentViewers: state.current ? [...state.current.values()].reduce((a, b) => a + b, 0) : null,
            totalChannelViews: state.views ? [...state.views.values()].reduce((a, b) => a + b, 0) : null,
            channelViews: Object.fromEntries(state.views || []),
            currentViewersByChannel: Object.fromEntries(state.current || []),
            updatedAt: state.lastSuccess
          }
        }));
      } else {
        state.failures = Math.min(state.failures + 1, 6);
      }
    } catch (error) {
      state.failures = Math.min(state.failures + 1, 6);
      console.warn("[CrowRules TV] Counter refresh failed:", error);
    } finally {
      state.busy = false;
    }
  }
  function schedule() {
    if (state.timer) clearInterval(state.timer);
    state.timer = setInterval(refresh, refreshMs);
  }

  // The app renders its cards asynchronously. Repaint the most recent successful
  // values whenever it replaces the counter elements.
  const appRoot = document.getElementById("app");
  if (appRoot && "MutationObserver" in window) {
    let paintQueued = false;
    new MutationObserver(() => {
      if (paintQueued) return;
      paintQueued = true;
      requestAnimationFrame(() => {
        paintQueued = false;
        paintAll();
      });
    }).observe(appRoot, { childList: true, subtree: true });
  }

  window.CrowRulesTVCounters = { refresh, paint: paintAll, snapshot: () => ({ channelViews: Object.fromEntries(state.views || []), currentViewersByChannel: Object.fromEntries(state.current || []) }) };
  refresh();
  schedule();
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) refresh();
  });
  window.addEventListener("focus", refresh);
  window.addEventListener("online", refresh);
})();
