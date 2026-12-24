/* CrowRules TV public counters — deliberately independent of app hydration/rendering. */
(() => {
  "use strict";
  const cfg = window.CR_SUPABASE_CONFIG || {};
  const page = document.body?.dataset?.page || "";
  const enabled = ["home","live","channel","guide","ondemand"].includes(page);
  if (!enabled) return;
  const fmt = value => Math.max(0, Number(value) || 0).toLocaleString("en-US");
  const paint = (selector, value, state="live") => {
    document.querySelectorAll(selector).forEach(el => {
      const target = el.matches("b") ? el : el.querySelector("b");
      if (target) target.textContent = value;
      el.dataset.counterState = state;
    });
  };
  const paintRows = (selector, map, field, label) => {
    document.querySelectorAll(selector).forEach(el => {
      const id = el.dataset.viewerCount || el.dataset.channelViewCount;
      const value = map.get(id) ?? 0;
      const target = el.querySelector("b");
      if (target) target.textContent = fmt(value);
      el.dataset.counterState = "live";
      el.setAttribute("aria-label", fmt(value) + " " + label);
      if (selector === "[data-viewer-count]") el.classList.toggle("has-viewers", value > 0);
    });
  };
  let client = null, busy = false, timer = null;
  function getClient(){
    if (client) return client;
    if (typeof window.crtvGetSupabaseClient === "function") client = window.crtvGetSupabaseClient();
    if (!client && window.supabase?.createClient && cfg.url && cfg.anonKey) {
      client = window.supabase.createClient(cfg.url, cfg.anonKey);
    }
    return client;
  }
  async function readRpc(name){
    const sb = getClient();
    if (!sb) throw new Error("Supabase browser client is unavailable");
    const {data,error} = await sb.rpc(name);
    if (error) throw error;
    if (!Array.isArray(data)) throw new Error(name + " returned an unexpected response");
    return data;
  }
  async function refresh(){
    if (busy || document.visibilityState === "prerender") return;
    busy = true;
    const jobs = await Promise.allSettled([
      readRpc("crtv_public_current_viewers"),
      readRpc("crtv_public_channel_view_counts")
    ]);
    if (jobs[0].status === "fulfilled") {
      const map = new Map(jobs[0].value.map(row => [String(row.channel_id), Number(row.viewer_count) || 0]));
      const total = [...map.values()].reduce((a,b)=>a+b,0);
      paint("[data-total-current-viewers]", fmt(total));
      paintRows("[data-viewer-count]", map, "viewer_count", "current viewers");
      window.dispatchEvent(new CustomEvent("crtv:counters-updated",{detail:{currentViewers:total}}));
    } else {
      console.error("[CrowRules TV] Current-viewer counter failed:", jobs[0].reason);
      paint("[data-total-current-viewers]", "Unavailable", "error");
    }
    if (jobs[1].status === "fulfilled") {
      const map = new Map(jobs[1].value.map(row => [String(row.channel_id), Number(row.total_views) || 0]));
      const total = [...map.values()].reduce((a,b)=>a+b,0);
      paint("[data-total-channel-views]", fmt(total));
      paintRows("[data-channel-view-count]", map, "total_views", "total channel views");
      window.dispatchEvent(new CustomEvent("crtv:counters-updated",{detail:{totalChannelViews:total}}));
    } else {
      console.error("[CrowRules TV] Total-channel-views counter failed:", jobs[1].reason);
      paint("[data-total-channel-views]", "Unavailable", "error");
    }
    busy = false;
  }
  function start(){
    if (timer) clearInterval(timer);
    refresh();
    timer = setInterval(refresh, 12000);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, {once:true});
  else start();
  window.addEventListener("focus", refresh);
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)refresh();});
  window.CrowRulesTVCounters = {refresh};
})();