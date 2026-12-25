(()=>{"use strict";
const db=window.crtvGetSupabaseClient?.();if(!db)return;
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fmt=n=>Number(n||0).toLocaleString();
async function init(){
 const root=document.getElementById("dashboard");if(!root||root.querySelector("#crtv-intelligent-programming"))return;
 const {data:{user}}=await db.auth.getUser();if(!user||!["network_admin","network_owner"].includes(user.app_metadata?.role))return;
 const panel=document.createElement("section");panel.id="crtv-intelligent-programming";panel.className="panel crtv-intel-panel";
 panel.innerHTML='<div class="eyebrow">COMMUNITY EXPERIENCE 3.2</div><h2>Intelligent Network Programming</h2><p class="muted">Audience signals, channel strategies, schedule gap detection, premiere promotion and programming balance.</p><div class="toolbar"><button class="btn primary" id="crtv-intel-refresh">Refresh intelligence</button><span id="crtv-intel-status" class="muted" aria-live="polite"></span></div><div id="crtv-intel-kpis" class="crtv-intel-kpis"></div><h3>Channel Strategy &amp; Rotation</h3><div id="crtv-intel-channels" class="crtv-intel-channels">Loading…</div><h3>Programming Recommendations</h3><div id="crtv-intel-recommendations">Loading…</div>';
 const anchor=root.querySelector("#crtv-programming-admin")||root.lastElementChild;anchor?.insertAdjacentElement("afterend",panel);
 const $=id=>panel.querySelector("#"+id);let data={};
 async function load(){
  $("crtv-intel-status").textContent="Refreshing network intelligence…";
  const [ins,ch,st,rec,pro]=await Promise.all([
   db.from("crtv_channel_programming_insights").select("*").order("audience_score",{ascending:false}),
   db.from("crtv_channels").select("id,name,channel_number,genre,playlist_rotation_mode,artwork_url,is_active").eq("is_active",true).order("channel_number"),
   db.from("crtv_channel_programming_strategy").select("*"),
   db.from("crtv_programming_recommendations").select("*").eq("status","pending").order("score",{ascending:false}).limit(60),
   db.from("crtv_programs").select("id,title,description,starts_at,ends_at,is_featured,video_id,channel_id").gte("starts_at",new Date().toISOString()).order("starts_at").limit(300)
  ]);
  const err=[ins,ch,st,rec,pro].find(x=>x.error);if(err){$("crtv-intel-status").textContent=err.error.message;return;}
  data={ins:ins.data||[],channels:ch.data||[],strategies:st.data||[],recommendations:rec.data||[],programs:pro.data||[]};
  const totalViews=data.ins.reduce((n,x)=>n+Number(x.total_views||0),0),live=data.ins.reduce((n,x)=>n+Number(x.live_viewers||0),0),gaps=data.ins.reduce((n,x)=>n+Number(x.open_hour_slots_7d||0),0),premieres=data.recommendations.filter(x=>x.recommendation_type==="promote_premiere").length;
  $("crtv-intel-kpis").innerHTML=[["CHANNELS ANALYZED",data.ins.length],["RECORDED VIEWS",fmt(totalViews)],["LIVE VIEWERS",fmt(live)],["OPEN HOURLY SLOTS",fmt(gaps)],["PREMIERE SUGGESTIONS",premieres]].map(x=>'<article><small>'+x[0]+'</small><b>'+x[1]+'</b></article>').join("");
  $("crtv-intel-channels").innerHTML=data.channels.map(c=>{
   const i=data.ins.find(x=>x.channel_id===c.id)||{},s=data.strategies.find(x=>x.channel_id===c.id)||{};
   return '<article class="crtv-intel-channel" data-intel-channel="'+esc(c.id)+'"><div class="crtv-intel-channel-head"><div><small>CH '+esc(c.channel_number)+' · '+esc(c.genre||"NETWORK")+'</small><b>'+esc(c.name)+'</b></div><span class="crtv-intel-signal">'+esc((i.signal_strength||"pending").toUpperCase())+' SIGNAL</span></div><div class="crtv-intel-metrics"><span><b>'+fmt(i.total_views)+'</b> views</span><span><b>'+fmt(i.visits_30d)+'</b> visits / 30d</span><span><b>'+fmt(i.live_viewers)+'</b> live</span><span><b>'+fmt(i.open_hour_slots_7d)+'</b> open hours</span><span><b>'+Number(i.scheduled_hours_7d||0).toFixed(1)+'</b> scheduled hrs / 7d</span><span><b>'+Number(i.audience_score||0).toFixed(1)+'</b> audience score</span></div><div class="crtv-intel-form"><label>WEEKLY TARGET HOURS<input data-target type="number" min="1" max="168" step=".5" value="'+Number(s.target_weekly_hours||120)+'"></label><label>PRIME TIME START<input data-prime-start type="time" value="'+String(s.prime_time_start||"18:00").slice(0,5)+'"></label><label>PRIME TIME END<input data-prime-end type="time" value="'+String(s.prime_time_end||"23:00").slice(0,5)+'"></label><label>EPISODE / PLAYLIST ROTATION<select data-rotation><option value="round_robin" '+((s.rotation_mode||c.playlist_rotation_mode)==="round_robin"?"selected":"")+'>Round-robin</option><option value="sequential" '+((s.rotation_mode||c.playlist_rotation_mode)==="sequential"?"selected":"")+'>Sequential</option><option value="shuffle" '+((s.rotation_mode||c.playlist_rotation_mode)==="shuffle"?"selected":"")+'>Shuffle</option></select></label><label class="crtv-intel-check"><input data-promo type="checkbox" '+(s.promotion_enabled!==false?"checked":"")+'> Enable premiere promotion recommendations</label><button class="btn" data-save-strategy>Save channel strategy</button></div><small class="muted">Audience data: '+esc(i.signal_strength||"not calculated")+' · Updated '+(i.calculated_at?esc(new Date(i.calculated_at).toLocaleString()):"pending")+' · Suggested weekly target '+Number(i.recommended_weekly_hours||s.target_weekly_hours||120).toFixed(1)+' hours</small></article>';
  }).join("");
  panel.querySelectorAll("[data-save-strategy]").forEach(b=>b.onclick=async()=>{
   const card=b.closest("[data-intel-channel]"),id=card.dataset.intelChannel,rotation=card.querySelector("[data-rotation]").value;
   const payload={channel_id:id,target_weekly_hours:Number(card.querySelector("[data-target]").value),prime_time_start:card.querySelector("[data-prime-start]").value,prime_time_end:card.querySelector("[data-prime-end]").value,rotation_mode:rotation,promotion_enabled:card.querySelector("[data-promo]").checked,updated_by:user.id,updated_at:new Date().toISOString()};
   if(!payload.target_weekly_hours||!payload.prime_time_start||!payload.prime_time_end){alert("Enter a valid weekly target and prime-time window.");return;}
   b.disabled=true;const a=await db.from("crtv_channel_programming_strategy").upsert(payload,{onConflict:"channel_id"});
   const z=a.error?null:await db.from("crtv_channels").update({playlist_rotation_mode:rotation,updated_at:new Date().toISOString()}).eq("id",id);
   b.disabled=false;if(a.error||z?.error){$("crtv-intel-status").textContent=(a.error||z.error).message;return;}
   $("crtv-intel-status").textContent="Channel strategy and rotation saved.";await load();
  });
  $("crtv-intel-recommendations").innerHTML=data.recommendations.map(r=>{
   const c=data.channels.find(x=>x.id===r.channel_id),p=data.programs.find(x=>x.id===r.program_id),type=r.recommendation_type.replaceAll("_"," ");
   return '<article class="crtv-intel-rec" data-rec="'+r.id+'"><div><small>'+esc(type.toUpperCase())+' · '+esc(c?.name||"CHANNEL")+' · SCORE '+Number(r.score||0).toFixed(1)+'</small><b>'+esc(r.title)+'</b><p>'+esc(r.rationale)+'</p>'+(r.suggested_start?'<small>'+esc(new Date(r.suggested_start).toLocaleString())+'</small>':"")+(r.evidence?.signal_strength?'<small>Audience signal: '+esc(r.evidence.signal_strength)+'</small>':"")+'</div><div class="crtv-intel-rec-actions">'+(r.recommendation_type==="promote_premiere"&&p?'<button class="btn primary" data-publish-promo>Publish premiere</button>':r.recommendation_type==="rotation_review"?'<button class="btn primary" data-apply-rotation>Apply rotation</button>':"")+'<button class="btn" data-dismiss>Dismiss</button></div></article>';
  }).join("")||'<p class="muted">No pending recommendations. The engine will refresh automatically.</p>';
  panel.querySelectorAll("[data-publish-promo]").forEach(b=>b.onclick=async()=>{
   const card=b.closest("[data-rec]"),r=data.recommendations.find(x=>x.id===card.dataset.rec),p=data.programs.find(x=>x.id===r.program_id),c=data.channels.find(x=>x.id===r.channel_id);if(!p||!c)return;
   b.disabled=true;const starts=new Date(Math.max(Date.now(),new Date(p.starts_at).getTime()-7*86400000)).toISOString(),ends=new Date(new Date(p.starts_at).getTime()+6*3600000).toISOString();
   const save=await db.from("crtv_premiere_promotions").upsert({program_id:p.id,channel_id:c.id,headline:p.title,message:p.description||"Coming up on CrowRules TV.",image_url:c.artwork_url||null,is_published:true,starts_at:starts,ends_at:ends,created_by:user.id,updated_at:new Date().toISOString()},{onConflict:"program_id"});
   if(save.error){b.disabled=false;$("crtv-intel-status").textContent=save.error.message;return;}
   await db.from("crtv_programming_recommendations").update({status:"accepted",reviewed_at:new Date().toISOString(),reviewed_by:user.id}).eq("id",r.id);$("crtv-intel-status").textContent="Premiere promotion published to the public network.";await load();
  });
  panel.querySelectorAll("[data-apply-rotation]").forEach(b=>b.onclick=async()=>{
   const card=b.closest("[data-rec]"),r=data.recommendations.find(x=>x.id===card.dataset.rec),mode=r.evidence?.recommended_rotation;if(!["round_robin","sequential","shuffle"].includes(mode))return;
   b.disabled=true;const a=await db.from("crtv_channels").update({playlist_rotation_mode:mode,updated_at:new Date().toISOString()}).eq("id",r.channel_id);
   if(!a.error)await db.from("crtv_channel_programming_strategy").update({rotation_mode:mode,updated_at:new Date().toISOString()}).eq("channel_id",r.channel_id);
   if(a.error){$("crtv-intel-status").textContent=a.error.message;return;}
   await db.from("crtv_programming_recommendations").update({status:"accepted",reviewed_at:new Date().toISOString(),reviewed_by:user.id}).eq("id",r.id);$("crtv-intel-status").textContent="Recommended channel rotation applied.";await load();
  });
  panel.querySelectorAll("[data-dismiss]").forEach(b=>b.onclick=async()=>{
   const card=b.closest("[data-rec]"),r=await db.from("crtv_programming_recommendations").update({status:"dismissed",reviewed_at:new Date().toISOString(),reviewed_by:user.id}).eq("id",card.dataset.rec);
   if(r.error){$("crtv-intel-status").textContent=r.error.message;return;}await load();
  });
  $("crtv-intel-status").textContent="Intelligence refreshed · "+new Date().toLocaleTimeString();
 }
 $("crtv-intel-refresh").onclick=async()=>{const r=await db.rpc("crtv_admin_refresh_intelligent_programming");if(r.error){$("crtv-intel-status").textContent=r.error.message;return;}await load();};
 await load();
}
function boot(){const root=document.getElementById("dashboard");if(!root)return;const observer=new MutationObserver(()=>init().catch(console.warn));observer.observe(root,{childList:true,subtree:true});init().catch(console.warn);}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",boot,{once:true});else boot();
})();