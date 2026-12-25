/* Mission Control community tools. Uses the existing signed-in admin session and trusted app_metadata role. */
(function(){
"use strict";
var db=null,ready=false,esc=function(v){return String(v==null?"":v).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];});};
function notice(msg,error){var n=document.getElementById("notice");if(n){n.textContent=msg;n.className="message "+(error?"error":"ok");n.classList.remove("hidden");}}
function panel(){
 var dash=document.getElementById("dashboard");if(!dash||document.getElementById("crtv-community-admin"))return;
 var section=document.createElement("section");section.className="panel";section.id="crtv-community-admin";
 section.innerHTML='<div class="toolbar"><div><div class="eyebrow">CROWRULES TV · COMMUNITY EXPERIENCE 2.0</div><h2>Community & CrowPass Manager</h2><p class="muted">Publish viewer polls, control voting windows, manage free achievements and recognize members.</p></div><button class="btn" id="crtv-community-refresh" type="button">Refresh community</button></div><div class="form-grid"><form id="crtv-poll-form" class="channel-editor"><h3>Create a community poll</h3><div class="field"><label>QUESTION</label><input id="crtv-poll-question" maxlength="300" required placeholder="What should the network feature next?"></div><div class="field"><label>DESCRIPTION</label><textarea id="crtv-poll-description" maxlength="1000" placeholder="Add context for members…"></textarea></div><div class="field"><label>ANSWER OPTIONS · ONE PER LINE</label><textarea id="crtv-poll-options" required rows="5" placeholder="Option one&#10;Option two&#10;Option three"></textarea></div><div class="form-grid"><div class="field"><label>STARTS</label><input id="crtv-poll-start" type="datetime-local" required></div><div class="field"><label>ENDS</label><input id="crtv-poll-end" type="datetime-local" required></div></div><label class="field"><span><input id="crtv-poll-results" type="checkbox" checked> Show live results before poll closes</span></label><button class="btn primary" type="submit">Create & publish poll</button></form><div class="channel-editor"><h3>CrowPass recognition</h3><p class="muted">Grant an achievement to a member using their Supabase Auth user ID. Members see awards in their free Membership dashboard.</p><div class="field"><label>MEMBER USER ID</label><input id="crtv-award-user" placeholder="Supabase Auth UUID"></div><div class="field"><label>ACHIEVEMENT</label><select id="crtv-award-achievement"></select></div><div class="field"><label>RECOGNITION NOTE (OPTIONAL)</label><textarea id="crtv-award-note" maxlength="500" placeholder="Why this member is being recognized…"></textarea></div><button class="btn primary" id="crtv-award-submit" type="button">Grant CrowPass achievement</button><div id="crtv-award-status" class="muted"></div></div></div><div id="crtv-poll-list"><p class="muted">Loading community polls…</p></div><div id="crtv-achievement-list"><p class="muted">Loading CrowPass achievements…</p></div>';
 section.insertAdjacentHTML("beforeend","<section class=\"channel-editor\" id=\"crtv-ce22-tools\" style=\"margin-top:22px\">\n <div class=\"eyebrow\">COMMUNITY EXPERIENCE 2.2</div><h3>CrowPass Challenges & Weekly Goals</h3>\n <form id=\"crtv-challenge-form\">\n  <div class=\"field\"><label>CHALLENGE TITLE</label><input id=\"crtv-ch-title\" maxlength=\"120\" required placeholder=\"Explore three channels this week\"></div>\n  <div class=\"field\"><label>DESCRIPTION</label><textarea id=\"crtv-ch-description\" maxlength=\"500\"></textarea></div>\n  <div class=\"form-grid\">\n   <div class=\"field\"><label>ACTIVITY</label><select id=\"crtv-ch-event\"><option value=\"channel_visit\">Explore a channel</option><option value=\"community_vote\">Vote in a community poll</option><option value=\"any_activity\">Any tracked activity</option></select></div>\n   <div class=\"field\"><label>GOAL COUNT</label><input id=\"crtv-ch-target\" type=\"number\" min=\"1\" max=\"10000\" value=\"3\" required></div>\n   <div class=\"field\"><label>GOAL TYPE</label><select id=\"crtv-ch-cadence\"><option value=\"weekly\">Weekly goal</option><option value=\"one_time\">One-time challenge</option><option value=\"seasonal\">Seasonal challenge</option></select></div>\n   <div class=\"field\"><label>SEASON KEY (OPTIONAL)</label><input id=\"crtv-ch-season\" maxlength=\"60\" placeholder=\"winter-2027\"></div>\n   <div class=\"field\"><label>STARTS</label><input id=\"crtv-ch-start\" type=\"datetime-local\" required></div>\n   <div class=\"field\"><label>ENDS</label><input id=\"crtv-ch-end\" type=\"datetime-local\" required></div>\n   <div class=\"field\"><label>COMPLETION BADGE (OPTIONAL)</label><select id=\"crtv-ch-reward\"><option value=\"\">No automatic badge</option></select></div>\n  </div>\n  <label class=\"field\"><span><input id=\"crtv-ch-publish\" type=\"checkbox\" checked> Publish challenge immediately</span></label>\n  <button class=\"btn primary\" type=\"submit\">Create CrowPass challenge</button>\n </form>\n <div id=\"crtv-challenge-list\"></div>\n <hr style=\"border-color:var(--line);margin:22px 0\">\n <form id=\"crtv-seasonal-badge-form\" style=\"margin-top:18px\">\n  <h3>Seasonal CrowPass Badge Catalogue</h3>\n  <div class=\"form-grid\">\n   <div class=\"field\"><label>BADGE NAME</label><input id=\"crtv-badge-name\" required maxlength=\"120\" placeholder=\"Winter Network Explorer\"></div>\n   <div class=\"field\"><label>BADGE CODE</label><input id=\"crtv-badge-code\" required maxlength=\"80\" placeholder=\"winter-network-explorer\"></div>\n   <div class=\"field\"><label>ICON / EMOJI</label><input id=\"crtv-badge-icon\" maxlength=\"12\" value=\"❄️\"></div>\n   <div class=\"field\"><label>POINTS</label><input id=\"crtv-badge-points\" type=\"number\" min=\"0\" max=\"10000\" value=\"75\"></div>\n   <div class=\"field\"><label>SEASON KEY</label><input id=\"crtv-badge-season\" required maxlength=\"60\" placeholder=\"winter-2027\"></div>\n   <div class=\"field\"><label>AVAILABLE FROM</label><input id=\"crtv-badge-from\" type=\"datetime-local\" required></div>\n   <div class=\"field\"><label>AVAILABLE UNTIL</label><input id=\"crtv-badge-until\" type=\"datetime-local\" required></div>\n  </div>\n  <div class=\"field\"><label>DESCRIPTION</label><textarea id=\"crtv-badge-description\" maxlength=\"500\" placeholder=\"How members earn this limited seasonal badge…\"></textarea></div>\n  <button class=\"btn\" type=\"submit\">Create seasonal badge</button>\n </form>\n <hr style=\"border-color:var(--line);margin:22px 0\">\n <h3>Community Voting Awards</h3>\n <form id=\"crtv-award-season-form\">\n  <div class=\"field\"><label>AWARD SEASON TITLE</label><input id=\"crtv-award-title\" required maxlength=\"140\" placeholder=\"CrowRules TV Community Awards 2027\"></div>\n  <div class=\"field\"><label>DESCRIPTION</label><textarea id=\"crtv-award-description\" maxlength=\"500\"></textarea></div>\n  <div class=\"form-grid\">\n   <div class=\"field\"><label>SEASON START</label><input id=\"crtv-award-start\" type=\"datetime-local\" required></div>\n   <div class=\"field\"><label>SEASON END</label><input id=\"crtv-award-end\" type=\"datetime-local\" required></div>\n   <div class=\"field\"><label>VOTING OPENS</label><input id=\"crtv-award-open\" type=\"datetime-local\" required></div>\n   <div class=\"field\"><label>VOTING CLOSES</label><input id=\"crtv-award-close\" type=\"datetime-local\" required></div>\n  </div>\n  <label class=\"field\"><span><input id=\"crtv-award-publish\" type=\"checkbox\"> Publish season (switch to Voting Open manually when ready)</span></label>\n  <button class=\"btn primary\" type=\"submit\">Create award season</button>\n </form>\n <form id=\"crtv-award-category-form\" style=\"margin-top:16px\">\n  <div class=\"field\"><label>AWARD SEASON</label><select id=\"crtv-award-season-select\" required></select></div>\n  <div class=\"field\"><label>CATEGORY NAME</label><input id=\"crtv-award-category-name\" required maxlength=\"120\" placeholder=\"Community Favorite Creator\"></div>\n  <div class=\"field\"><label>DESCRIPTION</label><input id=\"crtv-award-category-description\" maxlength=\"300\"></div>\n  <button class=\"btn\" type=\"submit\">Add award category</button>\n </form>\n <form id=\"crtv-award-nominee-form\" style=\"margin-top:16px\">\n  <div class=\"field\"><label>CATEGORY</label><select id=\"crtv-award-nominee-category\" required></select></div>\n  <div class=\"field\"><label>NOMINEE NAME</label><input id=\"crtv-award-nominee-name\" required maxlength=\"140\"></div>\n  <div class=\"field\"><label>DESCRIPTION / REASON FOR NOMINATION</label><textarea id=\"crtv-award-nominee-description\" maxlength=\"500\"></textarea></div>\n  <div class=\"field\"><label>WEBSITE / CREATOR LINK (OPTIONAL)</label><input id=\"crtv-award-nominee-url\" type=\"url\" maxlength=\"1000\" placeholder=\"https://\"></div>\n  <button class=\"btn\" type=\"submit\">Add nominee</button>\n </form>\n <div id=\"crtv-award-season-list\"></div>\n</section>");
 var before=dash.querySelector(".toolbar[style]");if(before)dash.insertBefore(section,before);else dash.appendChild(section);
 document.getElementById("crtv-poll-start").value=new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,16);
 document.getElementById("crtv-poll-end").value=new Date(Date.now()+7*86400000-new Date().getTimezoneOffset()*60000).toISOString().slice(0,16);
 document.getElementById("crtv-poll-form").addEventListener("submit",createPoll);
 document.getElementById("crtv-award-submit").addEventListener("click",grantAward);
 document.getElementById("crtv-community-refresh").addEventListener("click",refresh);
 document.getElementById("crtv-challenge-form").addEventListener("submit",createChallenge);
 document.getElementById("crtv-seasonal-badge-form").addEventListener("submit",createSeasonalBadge);
 document.getElementById("crtv-badge-from").value=new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,16);
 document.getElementById("crtv-badge-until").value=new Date(Date.now()+60*86400000-new Date().getTimezoneOffset()*60000).toISOString().slice(0,16);
 document.getElementById("crtv-award-season-form").addEventListener("submit",createAwardSeason);
 document.getElementById("crtv-award-category-form").addEventListener("submit",createAwardCategory);
 document.getElementById("crtv-award-nominee-form").addEventListener("submit",createAwardNominee);
 document.getElementById("crtv-ch-start").value=new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,16);
 document.getElementById("crtv-ch-end").value=new Date(Date.now()+7*86400000-new Date().getTimezoneOffset()*60000).toISOString().slice(0,16);
 document.getElementById("crtv-award-start").value=new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,16);
 document.getElementById("crtv-award-end").value=new Date(Date.now()+90*86400000-new Date().getTimezoneOffset()*60000).toISOString().slice(0,16);
 document.getElementById("crtv-award-open").value=new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,16);
 document.getElementById("crtv-award-close").value=new Date(Date.now()+30*86400000-new Date().getTimezoneOffset()*60000).toISOString().slice(0,16);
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

function localISO(id){var v=document.getElementById(id).value;return v?new Date(v).toISOString():null;}
function slugify(v){return v.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,75)+"-"+Date.now().toString(36);}
async function load22(){
 var [challenges,seasons,achievements]=await Promise.all([
  db.from("crtv_crowpass_challenges").select("id,title,event_type,target_count,cadence,starts_at,ends_at,is_published").order("created_at",{ascending:false}).limit(50),
  db.from("crtv_award_seasons").select("id,title,season_key,status,voting_opens_at,voting_closes_at").order("created_at",{ascending:false}).limit(50),
  db.from("crtv_crowpass_achievements").select("id,name,code,points").eq("is_active",true).order("points")
 ]);
 var list=document.getElementById("crtv-challenge-list");
 if(!challenges.error)list.innerHTML='<h4 style="margin-top:18px">Challenge schedule</h4>'+((challenges.data||[]).map(function(x){return '<article class="nh-row"><div class="nh-row-main"><b>'+esc(x.title)+'</b><small>'+esc(x.cadence)+' · '+esc(x.event_type)+' · '+x.target_count+' actions · '+(x.is_published?'PUBLISHED':'DRAFT')+' · '+new Date(x.starts_at).toLocaleDateString()+' – '+new Date(x.ends_at).toLocaleDateString()+'</small></div></article>';}).join("")||'<p class="muted">No challenges created yet.</p>');
 var reward=document.getElementById("crtv-ch-reward");reward.innerHTML='<option value="">No automatic badge</option>'+((achievements.data||[]).map(function(a){return '<option value="'+a.id+'">'+esc(a.name)+' · '+a.points+' pts</option>';}).join(""));
 var seasonSelect=document.getElementById("crtv-award-season-select");seasonSelect.innerHTML=(seasons.data||[]).map(function(s){return '<option value="'+s.id+'">'+esc(s.title)+' · '+esc(s.status)+'</option>';}).join("");
 var seasonList=document.getElementById("crtv-award-season-list");
 seasonList.innerHTML='<h4 style="margin-top:18px">Award seasons & voting controls</h4>'+((seasons.data||[]).map(function(s){return '<article class="nh-row"><div class="nh-row-main"><b>'+esc(s.title)+'</b><small>'+esc(s.status)+' · voting '+new Date(s.voting_opens_at).toLocaleString()+' – '+new Date(s.voting_closes_at).toLocaleString()+'</small></div><div class="nh-row-actions">'+(s.status==="voting_open"?'<button class="btn" data-award-season-action="voting_closed" data-id="'+s.id+'">Close voting</button>':s.status==="published"?'<button class="btn" data-award-season-action="voting_open" data-id="'+s.id+'">Open voting</button>':s.status==="voting_closed"?'<button class="btn" data-award-season-action="archived" data-id="'+s.id+'">Archive / publish results</button>':"")+'</div></article>';}).join("")||'<p class="muted">No award seasons yet.</p>');
 seasonList.querySelectorAll("[data-award-season-action]").forEach(function(b){b.addEventListener("click",async function(){var r=await db.from("crtv_award_seasons").update({status:b.dataset.awardSeasonAction}).eq("id",b.dataset.id);if(r.error)notice(r.error.message,true);else{notice("Award season status updated.");load22();}});});
 var categorySelect=document.getElementById("crtv-award-nominee-category");
 var categoryResult=await db.from("crtv_award_categories").select("id,name,season_id").order("display_order");
 categorySelect.innerHTML=(categoryResult.data||[]).map(function(x){return '<option value="'+x.id+'">'+esc(x.name)+'</option>';}).join("");
}

async function createSeasonalBadge(e){
 e.preventDefault();var name=document.getElementById("crtv-badge-name").value.trim(),code=document.getElementById("crtv-badge-code").value.trim().toLowerCase().replace(/[^a-z0-9-]+/g,"-"),from=localISO("crtv-badge-from"),until=localISO("crtv-badge-until");
 if(!/^[a-z0-9][a-z0-9-]{2,79}$/.test(code)){notice("Use a badge code with lowercase letters, numbers and hyphens.",true);return;}
 if(!from||!until||new Date(until)<=new Date(from)){notice("Badge availability end must be after its start.",true);return;}
 var r=await db.from("crtv_crowpass_achievements").insert({code:code,name:name,description:document.getElementById("crtv-badge-description").value.trim()||null,icon:document.getElementById("crtv-badge-icon").value.trim()||"🏅",points:Number(document.getElementById("crtv-badge-points").value)||0,season_key:document.getElementById("crtv-badge-season").value.trim(),available_from:from,available_until:until,is_active:true});
 if(r.error){notice(r.error.message,true);return;}notice("Seasonal CrowPass badge created. You can attach it as a challenge completion reward.");document.getElementById("crtv-seasonal-badge-form").reset();load22();
}

async function createChallenge(e){
 e.preventDefault();var title=document.getElementById("crtv-ch-title").value.trim(),start=localISO("crtv-ch-start"),end=localISO("crtv-ch-end");
 if(!start||!end||new Date(end)<=new Date(start)){notice("Challenge end must be after its start.",true);return;}
 var r=await db.from("crtv_crowpass_challenges").insert({slug:slugify(title),title:title,description:document.getElementById("crtv-ch-description").value.trim()||null,event_type:document.getElementById("crtv-ch-event").value,target_count:Number(document.getElementById("crtv-ch-target").value),cadence:document.getElementById("crtv-ch-cadence").value,season_key:document.getElementById("crtv-ch-season").value.trim()||null,starts_at:start,ends_at:end,reward_achievement_id:document.getElementById("crtv-ch-reward").value||null,is_published:document.getElementById("crtv-ch-publish").checked,created_by:(await db.auth.getUser()).data.user.id});
 if(r.error){notice(r.error.message,true);return;}notice("CrowPass challenge created.");document.getElementById("crtv-challenge-form").reset();load22();
}
async function createAwardSeason(e){
 e.preventDefault();var title=document.getElementById("crtv-award-title").value.trim(),start=localISO("crtv-award-start"),end=localISO("crtv-award-end"),open=localISO("crtv-award-open"),close=localISO("crtv-award-close");
 if(!start||!end||!open||!close||new Date(end)<=new Date(start)||new Date(close)<=new Date(open)){notice("Check the award season and voting date ranges.",true);return;}
 var r=await db.from("crtv_award_seasons").insert({season_key:slugify(title),title:title,description:document.getElementById("crtv-award-description").value.trim()||null,starts_at:start,ends_at:end,voting_opens_at:open,voting_closes_at:close,status:document.getElementById("crtv-award-publish").checked?"published":"draft",created_by:(await db.auth.getUser()).data.user.id});
 if(r.error){notice(r.error.message,true);return;}notice("Award season created. Add categories and nominees next.");document.getElementById("crtv-award-season-form").reset();load22();
}
async function createAwardCategory(e){
 e.preventDefault();var season=document.getElementById("crtv-award-season-select").value,name=document.getElementById("crtv-award-category-name").value.trim();if(!season){notice("Create an award season first.",true);return;}
 var r=await db.from("crtv_award_categories").insert({season_id:season,name:name,description:document.getElementById("crtv-award-category-description").value.trim()||null});
 if(r.error){notice(r.error.message,true);return;}notice("Award category added.");document.getElementById("crtv-award-category-form").reset();load22();
}
async function createAwardNominee(e){
 e.preventDefault();var category=document.getElementById("crtv-award-nominee-category").value,name=document.getElementById("crtv-award-nominee-name").value.trim();if(!category){notice("Create a category first.",true);return;}
 var categoryRow=await db.from("crtv_award_categories").select("season_id").eq("id",category).single();if(categoryRow.error){notice(categoryRow.error.message,true);return;}
 var url=document.getElementById("crtv-award-nominee-url").value.trim();var r=await db.from("crtv_award_nominees").insert({season_id:categoryRow.data.season_id,category_id:category,nominee_name:name,nominee_description:document.getElementById("crtv-award-nominee-description").value.trim()||null,nominee_url:url||null});
 if(r.error){notice(r.error.message,true);return;}notice("Nominee added.");document.getElementById("crtv-award-nominee-form").reset();load22();
}

async function init(){
 db=window.crtvGetSupabaseClient&&window.crtvGetSupabaseClient();if(!db)return;
 var auth=await db.auth.getUser(),user=auth.data&&auth.data.user;
 if(!user||!["network_admin","network_owner"].includes(user.app_metadata&&user.app_metadata.role))return;
 panel();refresh();load22();ready=true;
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