(()=>{"use strict";
const db=window.crtvGetSupabaseClient?.();if(!db)return;
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const roles=["network_admin","network_owner"];
const fmt=v=>v?new Date(v).toLocaleString():"Not recorded";
const validHttps=v=>{try{return new URL(v).protocol==="https:";}catch{return false;}};
async function init(){
 const root=document.getElementById("dashboard");if(!root||root.querySelector("#crtv-autonomous-ops"))return;
 const {data:{user}}=await db.auth.getUser();if(!user||!roles.includes(user.app_metadata?.role))return;
 const panel=document.createElement("section");panel.id="crtv-autonomous-ops";panel.className="panel crtv-autonomous-ops";
 panel.innerHTML='<div class="eyebrow">COMMUNITY EXPERIENCE 3.3</div><h2>Autonomous Broadcast Continuity &amp; Network Operations</h2><p class="muted">Live channel health, fallback-source configuration, interruption incidents and schedule-conflict visibility. This console monitors the existing broadcast worker; it does not pretend a browser check can verify an upstream stream.</p><div class="toolbar"><button class="btn primary" id="crtv-ops33-refresh">Refresh network status</button><span class="muted" id="crtv-ops33-status" aria-live="polite">Connecting…</span></div><div id="crtv-ops33-kpis" class="crtv-ops33-kpis"></div><h3>Channel Health Monitor</h3><div id="crtv-ops33-health">Loading…</div><h3>Automatic Fallback Sources</h3><p class="muted">Configure an authorized HTTPS fallback source for each channel. The playout worker must support the selected source type for it to take over during an interruption.</p><div id="crtv-ops33-fallbacks">Loading…</div><h3>Open Broadcast Incidents</h3><div id="crtv-ops33-incidents">Loading…</div><h3>Schedule Conflict Detection</h3><div id="crtv-ops33-conflicts">Loading…</div>';
 const anchor=root.querySelector("#crtv-intelligent-programming")||root.lastElementChild;anchor?.insertAdjacentElement("afterend",panel);
 const $=id=>panel.querySelector("#"+id);let channels=[];
 async function load(){
  $("crtv-ops33-status").textContent="Checking channel heartbeats and network records…";
  const results=await Promise.all([
   db.from("crtv_channels").select("id,name,channel_number,is_active,fallback_enabled").order("channel_number"),
   db.from("crtv_broadcast_state").select("channel_id,status,current_title,worker_id,worker_version,heartbeat_at,stream_checked_at,stream_ok,last_error,updated_at"),
   db.from("crtv_broadcast_health_samples").select("channel_id,sampled_at,status,heartbeat_at,stream_ok,last_error").order("sampled_at",{ascending:false}).limit(240),
   db.from("crtv_channel_fallbacks").select("channel_id,source_type,source_url,enabled,updated_at"),
   db.from("crtv_incidents").select("id,channel_id,title,description,severity,status,opened_at,updated_at,resolution_notes").neq("status","resolved").order("opened_at",{ascending:false}).limit(100),
   db.from("crtv_playout_schedule").select("id,channel_id,title,source_type,source_id,starts_at,ends_at,priority,enabled").eq("enabled",true).gte("ends_at",new Date().toISOString()).order("starts_at").limit(1000)
  ]);
  const bad=results.find(x=>x.error);if(bad){$("crtv-ops33-status").textContent=bad.error.message;return;}
  channels=results[0].data||[];const state=new Map((results[1].data||[]).map(x=>[x.channel_id,x]));
  const samples=results[2].data||[],fallbacks=new Map((results[3].data||[]).map(x=>[x.channel_id,x]));
  const incidents=results[4].data||[],playout=results[5].data||[],now=Date.now();
  const health=channels.filter(c=>c.is_active).map(c=>{
   const s=state.get(c.id)||{},age=s.heartbeat_at?Math.max(0,(now-new Date(s.heartbeat_at).getTime())/1000):null;
   const fresh=age!==null&&age<=90,online=fresh&&s.stream_ok===true&&["on_air","fallback"].includes(s.status);
   const status=!c.is_active?"inactive":online?(s.status==="fallback"?"fallback":"healthy"):s.status==="offline"?"offline":s.status==="starting"?"starting":(s.status==="degraded"||s.status==="error"||age===null||age>90)?"attention":"unknown";
   return {channel:c,state:s,age,online,status,samples:samples.filter(x=>x.channel_id===c.id).slice(0,12)};
  });
  const healthy=health.filter(x=>x.status==="healthy").length,usingFallback=health.filter(x=>x.status==="fallback").length,attention=health.filter(x=>x.status==="attention").length,offline=health.filter(x=>x.status==="offline").length;
  $("crtv-ops33-kpis").innerHTML=[["ACTIVE CHANNELS",health.length],["HEALTHY / ON AIR",healthy],["ON FALLBACK",usingFallback],["NEEDS ATTENTION",attention],["OFFLINE",offline],["OPEN INCIDENTS",incidents.length]].map(x=>'<article><small>'+x[0]+'</small><b>'+x[1]+'</b></article>').join("");
  $("crtv-ops33-health").innerHTML=health.map(x=>{
   const s=x.state,cls=x.status==="healthy"?"good":x.status==="fallback"?"warn":x.status==="offline"?"offline":"bad";
   return '<article class="crtv-ops33-row"><div class="crtv-ops33-row-head"><div><small>CH '+esc(x.channel.channel_number)+' · '+esc(x.channel.name)+'</small><b>'+esc(s.current_title||"No current program reported")+'</b></div><span class="crtv-ops33-state '+cls+'">'+esc(x.status.toUpperCase())+'</span></div><div class="crtv-ops33-meta"><span>Worker: '+esc(s.worker_id||"Not connected")+'</span><span>Version: '+esc(s.worker_version||"Unknown")+'</span><span>Heartbeat: '+esc(fmt(s.heartbeat_at))+'</span><span>Age: '+(x.age===null?"—":Math.round(x.age)+" sec")+'</span><span>Stream check: '+(s.stream_ok===true?"PASS":s.stream_ok===false?"FAIL":"UNKNOWN")+'</span></div>'+(s.last_error?'<p class="crtv-ops33-error">'+esc(s.last_error)+'</p>':"")+'</article>';
  }).join("")||'<p class="muted">No active channels are configured.</p>';
  $("crtv-ops33-fallbacks").innerHTML=channels.map(c=>{
   const f=fallbacks.get(c.id)||{};
   return '<form class="crtv-ops33-fallback" data-fallback="'+esc(c.id)+'"><div><b>CH '+esc(c.channel_number)+' · '+esc(c.name)+'</b><small>Fallback: '+(f.enabled?"ENABLED":"DISABLED")+'</small></div><label>Source type<select data-type><option value="direct_media" '+((f.source_type||"direct_media")==="direct_media"?"selected":"")+'>Authorized media stream</option><option value="live_input" '+(f.source_type==="live_input"?"selected":"")+'>Live contribution input</option></select></label><label>HTTPS fallback URL<input data-url type="url" maxlength="1000" placeholder="https://…" value="'+esc(f.source_url||"")+'"></label><label class="crtv-ops33-toggle"><input data-enabled type="checkbox" '+(f.enabled?"checked":"")+'> Enable fallback</label><button class="btn" type="submit">Save fallback</button></form>';
  }).join("");
  $("crtv-ops33-fallbacks").querySelectorAll("[data-fallback]").forEach(form=>form.onsubmit=async ev=>{
   ev.preventDefault();const url=form.querySelector("[data-url]").value.trim(),enabled=form.querySelector("[data-enabled]").checked;
   if(enabled&&!validHttps(url)){alert("Enter a valid HTTPS fallback URL before enabling this source.");return;}
   const payload={channel_id:form.dataset.fallback,source_type:form.querySelector("[data-type]").value,source_url:url||null,enabled:enabled,updated_at:new Date().toISOString()};
   const b=form.querySelector("button");b.disabled=true;const r=await db.from("crtv_channel_fallbacks").upsert(payload,{onConflict:"channel_id"});b.disabled=false;
   if(r.error){$("crtv-ops33-status").textContent=r.error.message;return;}
   $("crtv-ops33-status").textContent="Fallback configuration saved. Worker pickup depends on the configured playout worker.";
   await load();
  });
  $("crtv-ops33-incidents").innerHTML=incidents.map(i=>{
   const c=channels.find(x=>x.id===i.channel_id),severity=String(i.severity||"warning");
   return '<article class="crtv-ops33-row"><div class="crtv-ops33-row-head"><div><small>'+esc(severity.toUpperCase())+' · '+esc(c?"CH "+c.channel_number+" · "+c.name:"NETWORK-WIDE")+'</small><b>'+esc(i.title)+'</b></div><span class="crtv-ops33-state '+(severity==="critical"||severity==="error"?"bad":"warn")+'">'+esc(i.status.toUpperCase())+'</span></div><p>'+esc(i.description)+'</p><small class="muted">Opened '+esc(fmt(i.opened_at))+'</small><div class="crtv-ops33-actions"><select data-status><option value="investigating" '+(i.status==="investigating"?"selected":"")+'>Investigating</option><option value="monitoring" '+(i.status==="monitoring"?"selected":"")+'>Monitoring</option><option value="resolved">Resolved</option></select><input data-note maxlength="1000" placeholder="Resolution / operator note"><button class="btn" data-save-incident="'+esc(i.id)+'">Update incident</button></div></article>';
  }).join("")||'<p class="muted">No open broadcast incidents.</p>';
  $("crtv-ops33-incidents").querySelectorAll("[data-save-incident]").forEach(b=>b.onclick=async()=>{
   const row=b.closest(".crtv-ops33-row"),status=row.querySelector("[data-status]").value,note=row.querySelector("[data-note]").value.trim(),payload={status,updated_at:new Date().toISOString()};
   if(status==="resolved"){payload.resolved_at=new Date().toISOString();if(note)payload.resolution_notes=note;}
   else if(note)payload.resolution_notes=note;
   b.disabled=true;const r=await db.from("crtv_incidents").update(payload).eq("id",b.dataset.saveIncident);b.disabled=false;
   if(r.error){$("crtv-ops33-status").textContent=r.error.message;return;}await load();
  });
  const conflicts=[];
  const byChannel=new Map();playout.forEach(p=>{if(!byChannel.has(p.channel_id))byChannel.set(p.channel_id,[]);byChannel.get(p.channel_id).push(p);});
  byChannel.forEach((items,id)=>{
   items.sort((a,b)=>new Date(a.starts_at)-new Date(b.starts_at));
   for(let i=0;i<items.length;i++)for(let j=i+1;j<items.length;j++){
    if(new Date(items[j].starts_at)>=new Date(items[i].ends_at))break;
    if(new Date(items[j].starts_at)<new Date(items[i].ends_at)&&new Date(items[j].ends_at)>new Date(items[i].starts_at))conflicts.push({channelId:id,a:items[i],b:items[j]});
   }
  });
  $("crtv-ops33-conflicts").innerHTML=conflicts.map(x=>{
   const c=channels.find(y=>y.id===x.channelId);
   return '<article class="crtv-ops33-row conflict"><small>CH '+esc(c?.channel_number||"")+' · '+esc(c?.name||"Channel")+'</small><b>'+esc(x.a.title)+' ↔ '+esc(x.b.title)+'</b><p>'+esc(fmt(x.a.starts_at))+' – '+esc(fmt(x.a.ends_at))+' overlaps '+esc(fmt(x.b.starts_at))+' – '+esc(fmt(x.b.ends_at))+'</p><small>Priority '+esc(x.a.priority)+' vs '+esc(x.b.priority)+' · review the existing playout queue to resolve.</small></article>';
  }).join("")||'<p class="muted">No overlapping enabled playout entries detected in the upcoming queue.</p>';
  $("crtv-ops33-status").textContent="Updated "+new Date().toLocaleTimeString()+" · "+(results[2].data||[]).length+" health samples reviewed.";
 }
 $("crtv-ops33-refresh").onclick=()=>load().catch(e=>{$("crtv-ops33-status").textContent=e.message;});
 await load();
 setInterval(()=>{if(!document.hidden)load().catch(e=>console.warn("Broadcast continuity refresh failed",e));},60000);
}
function boot(){const root=document.getElementById("dashboard");if(!root)return;const observer=new MutationObserver(()=>init().catch(console.warn));observer.observe(root,{childList:true,subtree:true});init().catch(console.warn);}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",boot,{once:true});else boot();
})();