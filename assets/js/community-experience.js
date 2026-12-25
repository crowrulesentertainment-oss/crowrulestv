/* CrowRules TV Community Experience 2.0 — free member voting and CrowPass. */
(function(){
"use strict";
var client=null,crowpassBusy=false,esc=function(v){return String(v==null?"":v).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];});};
var safeClient=function(){return client||(client=window.crtvGetSupabaseClient&&window.crtvGetSupabaseClient());};
var homeBusy=false,homeTimer=null;
function style(){
 if(document.getElementById("crtv-community-style"))return;
 var s=document.createElement("style");s.id="crtv-community-style";s.textContent=`
.crtv-community{max-width:1200px;margin:26px auto;padding:0 4%}.crtv-community-card{background:linear-gradient(145deg,#151e28,#0b1118);border:1px solid #ffffff20;border-radius:14px;padding:22px;margin:18px 0;color:#f4f5f6}.crtv-community-kicker{font-size:9px;letter-spacing:2px;color:#d4b77c;font-weight:800}.crtv-community-card h2{font:800 clamp(25px,4vw,34px)/1.05 "Barlow Condensed",sans-serif;margin:8px 0}.crtv-community-card p{color:#b6c0c8;font-size:12px;line-height:1.7}.crtv-poll-options{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:9px;margin:16px 0}.crtv-poll-option{border:1px solid #ffffff25;border-radius:8px;background:#0a1119;color:#fff;padding:13px;text-align:left;cursor:pointer;position:relative;overflow:hidden}.crtv-poll-option:disabled{cursor:default;opacity:1}.crtv-poll-option.selected{border-color:#d4b77c}.crtv-poll-option .crtv-poll-bar{position:absolute;inset:0 auto 0 0;background:#a82e3b44;pointer-events:none}.crtv-poll-option b,.crtv-poll-option small{position:relative;z-index:1;display:block}.crtv-poll-option small{font-size:10px;color:#d6dce0;margin-top:5px}.crtv-community-cta{display:inline-block;padding:11px 15px;border-radius:7px;background:#b72b3a;color:white;font-weight:800;font-size:10px;letter-spacing:.8px;text-decoration:none;border:0;cursor:pointer}.crtv-crowpass-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:9px;margin-top:15px}.crtv-crowpass-badge{border:1px solid #ffffff20;border-radius:9px;background:#0b121a;padding:13px}.crtv-crowpass-badge .icon{font-size:24px}.crtv-crowpass-badge b{display:block;margin:6px 0 3px}.crtv-crowpass-badge small{display:block;color:#aab5bf;font-size:10px;line-height:1.6}.crtv-crowpass-badge.earned{border-color:#9a754b;background:linear-gradient(145deg,#241e18,#0b121a)}.crtv-crowpass-points{font:800 32px "Barlow Condensed",sans-serif;color:#e2c98e}.crtv-community-status{font-size:11px;color:#d4b77c;min-height:18px}.crtv-community-card a{color:#e7d4a6}.crtv-community-error{color:#ffb9c0}
@media(max-width:650px){.crtv-community{padding:0 3%}.crtv-community-card{padding:16px}}
`;document.head.appendChild(s);
}
async function loadHomePoll(){
 if(homeBusy||document.body.dataset.page!=="home")return;
 var root=document.getElementById("app"),hero=root&&root.querySelector(".pluto-hero"),db=safeClient();if(!hero||!db)return;homeBusy=true;
 try{
  var now=new Date().toISOString();
  var result=await db.from("crtv_community_polls").select("id,question,description,starts_at,ends_at,status,show_results_before_close").eq("is_published",true).in("status",["scheduled","open"]).lte("starts_at",now).gt("ends_at",now).order("created_at",{ascending:false}).limit(1).maybeSingle();
  if(result.error)throw result.error;
  var mount=document.getElementById("crtv-community-poll");
  if(!mount){mount=document.createElement("section");mount.id="crtv-community-poll";mount.className="crtv-community";hero.insertAdjacentElement("afterend",mount);}
  if(!result.data){mount.innerHTML="";return;}
  var poll=result.data;
  var [opts,auth]=await Promise.all([db.from("crtv_community_poll_options").select("id,label,display_order").eq("poll_id",poll.id).order("display_order"),db.auth.getUser()]);
  if(opts.error)throw opts.error;
  var user=auth.data&&auth.data.user,own=null;
  if(user){var ownResult=await db.from("crtv_community_poll_votes").select("option_id").eq("poll_id",poll.id).eq("user_id",user.id).maybeSingle();if(!ownResult.error)own=ownResult.data;}
  var canShow=!!poll.show_results_before_close,totals=[];
  if(canShow){var tr=await db.from("crtv_community_poll_totals").select("option_id,vote_count").eq("poll_id",poll.id);if(!tr.error)totals=tr.data||[];}
  var total=totals.reduce(function(n,x){return n+Number(x.vote_count||0);},0),counts=new Map(totals.map(function(x){return [x.option_id,Number(x.vote_count)||0];}));
  mount.innerHTML='<article class="crtv-community-card"><div class="crtv-community-kicker">THE NETWORK IS YOURS · COMMUNITY VOTE</div><h2>'+esc(poll.question)+'</h2>'+(poll.description?'<p>'+esc(poll.description)+'</p>':"")+'<div class="crtv-poll-options">'+(opts.data||[]).map(function(o){var n=counts.get(o.id)||0,pct=total?Math.round(n/total*100):0;return '<button type="button" class="crtv-poll-option '+(own&&own.option_id===o.id?"selected":"")+'" data-poll-option="'+esc(o.id)+'" '+(own||!user?"disabled":"")+'><span class="crtv-poll-bar" style="width:'+(canShow?pct:0)+'%"></span><b>'+esc(o.label)+'</b>'+(canShow?'<small>'+pct+'% · '+n+' vote'+(n===1?"":"s")+'</small>':"")+'</button>';}).join("")+'</div><div class="crtv-community-status" id="crtv-poll-status">'+(own?"Your vote is recorded.":user?"Choose one answer to cast your vote.":"Sign in with your free CROW membership to vote.")+'</div>'+(user?'<button type="button" class="crtv-community-cta" id="crtv-poll-submit" '+(own?"disabled":"")+'>SUBMIT MY VOTE</button>':'<a class="crtv-community-cta" href="membership.html">SIGN IN / JOIN FREE</a>')+'</article>';
  var selected=null,submit=mount.querySelector("#crtv-poll-submit");
  mount.querySelectorAll("[data-poll-option]").forEach(function(b){b.addEventListener("click",function(){if(own)return;selected=b.dataset.pollOption;mount.querySelectorAll("[data-poll-option]").forEach(function(x){x.classList.toggle("selected",x===b);});});});
  if(submit)submit.addEventListener("click",async function(){
   if(!selected)return;submit.disabled=true;var status=mount.querySelector("#crtv-poll-status");status.textContent="Submitting your vote…";
   var current=await db.auth.getUser();if(!current.data.user){status.textContent="Please sign in again to vote.";submit.disabled=false;return;}
   var saved=await db.from("crtv_community_poll_votes").insert({poll_id:poll.id,option_id:selected,user_id:current.data.user.id});
   if(saved.error){status.textContent=saved.error.code==="23505"?"Your vote has already been recorded.":saved.error.message;status.classList.add("crtv-community-error");submit.disabled=false;return;}
   status.textContent="Vote recorded. Your Community Voice CrowPass achievement has been added.";loadHomePoll();
  });
 }catch(e){console.warn("[CrowRules TV] Community poll unavailable:",e);}finally{homeBusy=false;}
}
function renderCrowPass(){
 var host=document.getElementById("membership-app"),dashboard=host&&host.querySelector(".member-dashboard"),db=safeClient();if(!dashboard||!db||crowpassBusy||dashboard.querySelector("#crtv-crowpass"))return;
 crowpassBusy=true;
 db.auth.getUser().then(async function(auth){
  var user=auth.data&&auth.data.user;if(!user){crowpassBusy=false;return;}
  var [catalog,awards]=await Promise.all([
   db.from("crtv_crowpass_achievements").select("id,code,name,description,icon,points").eq("is_active",true).order("points"),
   db.from("crtv_member_achievements").select("id,achievement_id,awarded_at,note").eq("user_id",user.id).order("awarded_at",{ascending:false})
  ]);
  if(catalog.error||awards.error){console.warn("[CrowRules TV] CrowPass could not load:",catalog.error||awards.error);crowpassBusy=false;return;}
  var earned=new Map((awards.data||[]).map(function(a){return [a.achievement_id,a];})),total=(catalog.data||[]).reduce(function(n,a){return n+(earned.has(a.id)?Number(a.points)||0:0);},0);
  var section=document.createElement("section");section.id="crtv-crowpass";section.className="crtv-community-card";section.innerHTML='<div class="crtv-community-kicker">FREE MEMBER RECOGNITION</div><h2>My CrowPass</h2><p>Your participation and community contributions earn recognition. CrowPass is free and is not a paid membership tier.</p><div class="crtv-crowpass-points">'+total+' <span style="font:600 11px DM Sans,sans-serif;color:#b6c0c8">CROWPASS POINTS</span></div><div class="crtv-crowpass-grid">'+(catalog.data||[]).map(function(a){var got=earned.get(a.id);return '<article class="crtv-crowpass-badge '+(got?"earned":"")+'"><div class="icon">'+esc(a.icon||"🪶")+'</div><b>'+esc(a.name)+'</b><small>'+esc(a.description||"CrowRules TV community achievement.")+'</small><small style="margin-top:7px">'+(got?"EARNED · "+new Date(got.awarded_at).toLocaleDateString():Number(a.points||0)+" POINTS · NOT YET EARNED")+'</small></article>';}).join("")+'</div>';
  var target=dashboard.querySelector(".member-columns");if(target)target.insertAdjacentElement("beforebegin",section);else dashboard.appendChild(section);
  crowpassBusy=false;
 }).catch(function(e){crowpassBusy=false;console.warn("[CrowRules TV] CrowPass render failed:",e);});
}
function boot(){
 style();
 if(document.body.dataset.page==="home"){loadHomePoll();homeTimer=setInterval(loadHomePoll,30000);var homeRoot=document.getElementById("app");if(homeRoot){var homeObserver=new MutationObserver(function(){if(homeRoot.querySelector(".pluto-hero"))loadHomePoll();});homeObserver.observe(homeRoot,{childList:true,subtree:true});}}
 if(document.body.dataset.page==="membership"){
  var observer=new MutationObserver(function(){renderCrowPass();});
  var host=document.getElementById("membership-app");if(host){observer.observe(host,{childList:true,subtree:true});renderCrowPass();}
 }
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",boot,{once:true});else boot();
window.addEventListener("focus",loadHomePoll);
})();