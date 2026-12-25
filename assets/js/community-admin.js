/* Mission Control community tools. Uses the existing signed-in admin session and trusted app_metadata role. */
(function(){
"use strict";
var db=null,ready=false,esc=function(v){return String(v==null?"":v).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];});};
function notice(msg,error){var n=document.getElementById("notice");if(n){n.textContent=msg;n.className="message "+(error?"error":"ok");n.classList.remove("hidden");}}
function panel(){
 var dash=document.getElementById("dashboard");if(!dash||document.getElementById("crtv-community-admin"))return;
 var section=document.createElement("section");section.className="panel";section.id="crtv-community-admin";
 section.innerHTML='<div class="toolbar"><div><div class="eyebrow">CROWRULES TV · COMMUNITY EXPERIENCE 2.0</div><h2>Community & CrowPass Manager</h2><p class="muted">Publish viewer polls, control voting windows, manage free achievements and recognize members.</p></div><button class="btn" id="crtv-community-refresh" type="button">Refresh community</button></div><div class="form-grid"><form id="crtv-poll-form" class="channel-editor"><h3>Create a community poll</h3><div class="field"><label>QUESTION</label><input id="crtv-poll-question" maxlength="300" required placeholder="What should the network feature next?"></div><div class="field"><label>DESCRIPTION</label><textarea id="crtv-poll-description" maxlength="1000" placeholder="Add context for members…"></textarea></div><div class="field"><label>ANSWER OPTIONS · ONE PER LINE</label><textarea id="crtv-poll-options" required rows="5" placeholder="Option one&#10;Option two&#10;Option three"></textarea></div><div class="form-grid"><div class="field"><label>STARTS</label><input id="crtv-poll-start" type="datetime-local" required></div><div class="field"><label>ENDS</label><input id="crtv-poll-end" type="datetime-local" required></div></div><label class="field"><span><input id="crtv-poll-results" type="checkbox" checked> Show live results before poll closes</span></label><button class="btn primary" type="submit">Create & publish poll</button></form><div class="channel-editor"><h3>CrowPass recognition</h3><p class="muted">Grant an achievement to a member using their Supabase Auth user ID. Members see awards in their free Membership dashboard.</p><div class="field"><label>MEMBER USER ID</label><input id="crtv-award-user" placeholder="Supabase Auth UUID"></div><div class="field"><label>ACHIEVEMENT</label><select id="crtv-award-achievement"></select></div><div class="field"><label>RECOGNITION NOTE (OPTIONAL)</label><textarea id="crtv-award-note" maxlength="500" placeholder="Why this member is being recognized…"></textarea></div><button class="btn primary" id="crtv-award-submit" type="button">Grant CrowPass achievement</button><div id="crtv-award-status" class="muted"></div></div></div><div id="crtv-poll-list"><p class="muted">Loading community polls…</p></div><div id="crtv-achievement-list"><p class="muted">Loading CrowPass achievements…</p></div>';
 var before=dash.querySelector(".toolbar[style]");if(before)dash.insertBefore(section,before);else dash.appendChild(section);
 document.getElementById("crtv-poll-start").value=new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,16);
 document.getElementById("crtv-poll-end").value=new Date(Date.now()+7*86400000-new Date().getTimezoneOffset()*60000).toISOString().slice(0,16);
 document.getElementById("crtv-poll-form").addEventListener("submit",createPoll);
 document.getElementById("crtv-award-submit").addEventListener("click",grantAward);
 document.getElementById("crtv-community-refresh").addEventListener("click",refresh);
}
async function refresh(){
 if(!db)return;var list=document.getElementById("crtv-poll-list"),ach=document.getElementById("crtv-achievement-list");if(!list)return;
 var [polls,awards]=await Promise.all([
  db.from("crtv_community_polls").select("id,question,status,is_published,starts_at,ends_at").order("created_at",{ascending:false}).limit(50),
  db.from("crtv_crowpass_achievements").select("id,code,name,description,icon,points,is_active").order("points")
 ]);
 if(polls.error||awards.error){list.innerHTML='<p class="message error">'+esc((polls.error||awards.error).message)+'</p>';return;}
 list.innerHTML='<h3>Polls & voting windows</h3>'+((polls.data||[]).map(function(p){return '<article class="nh-row"><div class="nh-row-main"><b>'+esc(p.question)+'</b><small>'+esc(p.status.toUpperCase())+' · '+(p.is_published?"PUBLISHED":"HIDDEN")+' · '+new Date(p.starts_at).toLocaleString()+' – '+new Date(p.ends_at).toLocaleString()+'</small></div><div class="nh-row-actions">'+(p.status!=="open"?'<button class="btn" data-poll-action="open" data-id="'+p.id+'">Open voting</button>':'<button class="btn" data-poll-action="close" data-id="'+p.id+'">Close poll</button>')+'<button class="btn" data-poll-action="delete" data-id="'+p.id+'">Delete</button></div></article>';}).join("")||'<p class="muted">No polls created yet.</p>');
 list.querySelectorAll("[data-poll-action]").forEach(function(b){b.addEventListener("click",async function(){var action=b.dataset.pollAction,id=b.dataset.id;if(action==="delete"&&!confirm("Delete this poll and its votes?"))return;var patch=action==="open"?{status:"open",is_published:true}:action==="close"?{status:"closed",is_published:true}:null;var r=patch?await db.from("crtv_community_polls").update(patch).eq("id",id):await db.from("crtv_community_polls").delete().eq("id",id);if(r.error)notice(r.error.message,true);else{notice(action==="delete"?"Poll deleted.":"Poll status updated.");refresh();}});});
 ach.innerHTML='<h3 style="margin-top:20px">Free CrowPass achievement catalogue</h3>'+((awards.data||[]).map(function(a){return '<article class="nh-row"><div class="nh-row-main"><b>'+esc(a.icon||"🪶")+' '+esc(a.name)+' · '+a.points+' pts</b><small>'+esc(a.description||a.code)+' · '+(a.is_active?"ACTIVE":"INACTIVE")+'</small></div></article>';}).join("")||'<p class="muted">No achievements are configured.</p>');
 var select=document.getElementById("crtv-award-achievement");select.innerHTML=(awards.data||[]).filter(function(a){return a.is_active;}).map(function(a){return '<option value="'+a.id+'">'+esc(a.name)+' · '+a.points+' pts</option>';}).join("");
}
async function createPoll(e){
 e.preventDefault();var question=document.getElementById("crtv-poll-question").value.trim(),description=document.getElementById("crtv-poll-description").value.trim(),options=Array.from(new Set(document.getElementById("crtv-poll-options").value.split(/\r?\n/).map(function(x){return x.trim();}).filter(Boolean))),start=new Date(document.getElementById("crtv-poll-start").value),end=new Date(document.getElementById("crtv-poll-end").value);
 if(options.length<2||options.length>12){notice("Enter between 2 and 12 unique answer options, one per line.",true);return;}
 if(!(end>start)){notice("The poll end time must be later than its start time.",true);return;}
 var slug=question.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,88)+"-"+Date.now().toString(36);
 var created=await db.from("crtv_community_polls").insert({slug:slug,question:question,description:description||null,starts_at:start.toISOString(),ends_at:end.toISOString(),status:start<=new Date()?"open":"scheduled",is_published:true,allow_multiple:false,show_results_before_close:document.getElementById("crtv-poll-results").checked}).select("id").single();
 if(created.error){notice(created.error.message,true);return;}
 var inserted=await db.from("crtv_community_poll_options").insert(options.map(function(label,i){return {poll_id:created.data.id,label:label,display_order:i+1};}));
 if(inserted.error){await db.from("crtv_community_polls").delete().eq("id",created.data.id);notice("Poll options could not be saved: "+inserted.error.message,true);return;}
 document.getElementById("crtv-poll-form").reset();notice("Poll created and published to the public network.");refresh();
}
async function grantAward(){
 var user=document.getElementById("crtv-award-user").value.trim(),achievement=document.getElementById("crtv-award-achievement").value,note=document.getElementById("crtv-award-note").value.trim(),status=document.getElementById("crtv-award-status");
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(user)){status.textContent="Enter a valid Supabase Auth UUID.";return;}
 if(!achievement){status.textContent="No active achievements are available.";return;}
 var result=await db.from("crtv_member_achievements").insert({user_id:user,achievement_id:achievement,note:note||null});
 if(result.error&&result.error.code!=="23505"){status.textContent=result.error.message;return;}
 status.textContent=result.error?"This member already has that achievement.":"Achievement granted successfully.";
 document.getElementById("crtv-award-note").value="";
}
async function init(){
 db=window.crtvGetSupabaseClient&&window.crtvGetSupabaseClient();if(!db)return;
 var auth=await db.auth.getUser(),user=auth.data&&auth.data.user;
 if(!user||!["network_admin","network_owner"].includes(user.app_metadata&&user.app_metadata.role))return;
 panel();refresh();ready=true;
}
function boot(){
 var db0=window.crtvGetSupabaseClient&&window.crtvGetSupabaseClient();if(!db0)return;
 db0.auth.getSession().then(init);
 db0.auth.onAuthStateChange(function(event,session){if(session)setTimeout(init,0);});
 var observer=new MutationObserver(function(){if(document.getElementById("dashboard")&&!document.getElementById("crtv-community-admin")&&document.getElementById("logout-btn"))init();});
 var target=document.getElementById("dashboard");if(target)observer.observe(target,{childList:true,subtree:true});
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",boot,{once:true});else boot();
})();