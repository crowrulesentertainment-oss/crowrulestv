(()=>{"use strict";
const cfg=window.CR_SUPABASE_CONFIG||{},db=window.crtvGetSupabaseClient?.();
if(!db||!cfg.url)return;
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const themes={raven:"Raven Black",crimson:"Crimson",gold:"Gold",pnw:"Pacific Northwest"};
const cardArt=(c)=>c.artwork_url?'<img src="'+esc(c.artwork_url)+'" alt="" loading="lazy">':'<span class="crtv-social-card-mark">♜</span>';
async function memberPanel(){
 const host=document.getElementById("membership-app"),dash=host?.querySelector(".member-dashboard");
 if(!dash||dash.querySelector("#crtv-social-identity"))return;
 const {data:{user}}=await db.auth.getUser();if(!user)return;
 const [identity,catalog,owned,clubs,joined,awards]=await Promise.all([
  db.from("crtv_member_social_identity").select("*").eq("user_id",user.id).maybeSingle(),
  db.from("crtv_crowpass_card_catalog").select("id,card_code,title,description,card_type,artwork_url,rarity").eq("is_published",true).order("sort_order"),
  db.from("crtv_member_collectible_cards").select("id,card_id,earned_at,earned_reason").eq("user_id",user.id).order("earned_at",{ascending:false}),
  db.from("crtv_creator_supporter_clubs").select("id,club_name,description,creator_profile_id").eq("is_published",true).order("club_name"),
  db.from("crtv_creator_club_members").select("club_id").eq("user_id",user.id),
  db.from("crtv_member_achievements").select("achievement_id,awarded_at,crtv_crowpass_achievements(id,name,icon)").eq("user_id",user.id)
 ]);
 const me=identity.data||{theme_key:"raven",headline:"",showcase_opt_in:true};
 const earned=(awards.data||[]).map(x=>({id:x.achievement_id,name:x.crtv_crowpass_achievements?.name||"CrowPass badge",icon:x.crtv_crowpass_achievements?.icon||"🪶"}));
 const ownMap=new Map((owned.data||[]).map(x=>[x.card_id,x]));
 const clubSet=new Set((joined.data||[]).map(x=>x.club_id));
 const section=document.createElement("section");section.id="crtv-social-identity";section.className="crtv-social-panel";
 section.innerHTML='<div class="crtv-social-kicker">COMMUNITY EXPERIENCE 2.5</div><h2>CrowPass Social Identity</h2><p>Make your member identity yours. Your showcase follows your public-profile privacy setting.</p>'+
 '<form id="crtv-social-form" class="crtv-social-form"><label>Profile headline<input name="headline" maxlength="120" value="'+esc(me.headline||'')+'" placeholder="A little about what brings you to CrowRules TV"></label><label>Identity theme<select name="theme_key">'+Object.entries(themes).map(([k,v])=>'<option value="'+k+'" '+(me.theme_key===k?'selected':'')+'>'+v+'</option>').join('')+'</select></label><label class="crtv-social-check"><input type="checkbox" name="showcase_opt_in" '+(me.showcase_opt_in!==false?'checked':'')+'> Include my CrowPass identity in the public member showcase</label><button class="crtv-community-cta" type="submit">SAVE MY SOCIAL IDENTITY</button><span id="crtv-social-status" aria-live="polite"></span></form>'+
 '<div class="crtv-social-subhead">FEATURE A BADGE YOU HAVE EARNED</div><div class="crtv-social-feature-row"><select id="crtv-feature-badge"><option value="">No featured badge</option>'+earned.map(x=>'<option value="'+x.id+'" '+(me.featured_achievement_id===x.id?'selected':'')+'>'+esc(x.icon)+' '+esc(x.name)+'</option>').join('')+'</select><button type="button" id="crtv-save-featured-badge">FEATURE BADGE</button></div>'+
 '<div class="crtv-social-subhead">MY COLLECTIBLE DIGITAL CARDS · '+ownMap.size+'</div><div class="crtv-social-card-grid">'+(catalog.data||[]).map(c=>{const ownedCard=ownMap.get(c.id);return '<article class="crtv-social-card rarity-'+esc(c.rarity)+'">'+cardArt(c)+'<b>'+esc(c.title)+'</b><small>'+esc(c.description)+'</small><span>'+esc(c.rarity.toUpperCase())+'</span>'+(ownedCard?'<em>COLLECTED</em>':'<em class="locked">LOCKED</em>')+'</article>';}).join('')+'</div>'+
 '<div class="crtv-social-subhead">CREATOR SUPPORTER CLUBS</div><p>Join a creator’s free club to show your support and find fellow viewers.</p><div class="crtv-social-clubs">'+(clubs.data||[]).map(c=>'<article><div><b>'+esc(c.club_name)+'</b><small>'+esc(c.description)+'</small></div><button type="button" data-join-club="'+c.id+'" '+(clubSet.has(c.id)?'disabled':'')+'>'+(clubSet.has(c.id)?'✓ JOINED':'JOIN FREE')+'</button></article>').join('')+'</div><div id="crtv-club-status" aria-live="polite"></div>';
 const target=dash.querySelector(".member-columns");if(target)target.insertAdjacentElement("beforebegin",section);else dash.appendChild(section);
 section.querySelector("#crtv-social-form").addEventListener("submit",async e=>{e.preventDefault();const form=e.currentTarget,button=form.querySelector("button"),status=section.querySelector("#crtv-social-status");button.disabled=true;const result=await db.from("crtv_member_social_identity").upsert({user_id:user.id,headline:form.headline.value.trim(),theme_key:form.theme_key.value,showcase_opt_in:form.showcase_opt_in.checked,updated_at:new Date().toISOString()},{onConflict:"user_id"});status.textContent=result.error?result.error.message:"Your CrowPass social identity has been saved.";button.disabled=false;});
 section.querySelector("#crtv-save-featured-badge").addEventListener("click",async e=>{const b=e.currentTarget;b.disabled=true;const id=section.querySelector("#crtv-feature-badge").value;let r;if(id)r=await db.rpc("crtv_set_featured_social_badge",{p_achievement_id:id});else r=await db.from("crtv_member_social_identity").upsert({user_id:user.id,featured_achievement_id:null,theme_key:me.theme_key||"raven",headline:me.headline||"",showcase_opt_in:me.showcase_opt_in!==false},{onConflict:"user_id"});section.querySelector("#crtv-social-status").textContent=r.error?r.error.message:"Featured badge updated.";b.disabled=false;});
 section.querySelectorAll("[data-join-club]").forEach(b=>b.addEventListener("click",async()=>{b.disabled=true;const r=await db.rpc("crtv_join_creator_supporter_club",{p_club_id:b.dataset.joinClub});section.querySelector("#crtv-club-status").textContent=r.error?r.error.message:"You joined the supporter club.";if(!r.error)b.textContent="✓ JOINED";else b.disabled=false;}));
}
async function showcase(){
 if(document.body.dataset.page!=="home"||document.getElementById("crtv-member-showcase"))return;
 const root=document.getElementById("app"),hero=root?.querySelector(".neo-hero, .pluto-hero");if(!hero)return;
 const [ids,leaders]=await Promise.all([db.from("crtv_member_social_identity").select("user_id,headline,theme_key,featured_achievement_id").eq("showcase_opt_in",true).limit(30),db.from("crtv_crowpass_public_leaderboard").select("username,display_name,points,level_name,badges")]);
 if(ids.error||leaders.error)return;const byUser=new Map((ids.data||[]).map(x=>[x.user_id,x]));const {data:profiles}=await db.from("tv_public_member_profiles").select("id,username").in("id",(ids.data||[]).map(x=>x.user_id));const usernames=new Map((profiles||[]).map(x=>[x.id,x.username]));
 const rows=(leaders.data||[]).filter(x=>Array.from(usernames.values()).includes(x.username)).slice(0,12);if(!rows.length)return;
 const mount=document.createElement("section");mount.id="crtv-member-showcase";mount.className="crtv-social-panel crtv-social-showcase";
 mount.innerHTML='<div class="crtv-social-kicker">CROWRULES TV · COMMUNITY</div><h2>Member Showcase</h2><p>Meet members who have chosen to share their CrowPass identity with the network.</p><div class="crtv-social-showcase-grid">'+rows.map(x=>{const id=(ids.data||[]).find(i=>usernames.get(i.user_id)===x.username);return '<a class="crtv-social-showcase-card theme-'+esc(id?.theme_key||"raven")+'" href="profile.html?username='+encodeURIComponent(x.username)+'"><span class="crtv-showcase-avatar">♜</span><b>'+esc(x.display_name)+'</b><small>@'+esc(x.username)+'</small>'+(id?.headline?'<p>'+esc(id.headline)+'</p>':'')+'<strong>'+Number(x.points)+' PTS · '+esc(x.level_name)+'</strong></a>';}).join('')+'</div><a class="crtv-community-cta" href="members.html">EXPLORE THE MEMBER DIRECTORY</a>';
 (document.getElementById("crtv-creator-appreciation")||document.getElementById("crtv-hall-of-fame")||hero).insertAdjacentElement("afterend",mount);
}
async function publicProfile(){
 if(document.body.dataset.page!=="profile"||document.getElementById("crtv-public-social-identity"))return;
 const host=document.getElementById("public-profiles-app"),card=host?.querySelector(".facebook-profile");if(!card)return;
 const username=new URLSearchParams(location.search).get("username");if(!username)return;
 const {data:p}=await db.from("tv_public_member_profiles").select("id,username").eq("username",username).maybeSingle();if(!p)return;
 const [identity,cards,clubs,badges]=await Promise.all([
  db.from("crtv_member_social_identity").select("headline,theme_key,featured_achievement_id").eq("user_id",p.id).eq("showcase_opt_in",true).maybeSingle(),
  db.from("crtv_member_collectible_cards").select("card_id,earned_at,crtv_crowpass_card_catalog(title,rarity,artwork_url)").eq("user_id",p.id).order("earned_at",{ascending:false}),
  db.from("crtv_creator_club_members").select("club_id,crtv_creator_supporter_clubs(club_name)").eq("user_id",p.id),
  db.from("crtv_crowpass_achievements").select("id,name,icon").eq("is_active",true)
 ]);
 if(!identity.data)return;
 const featured=(badges.data||[]).find(x=>x.id===identity.data.featured_achievement_id);
 const section=document.createElement("section");section.id="crtv-public-social-identity";section.className="profile-info-panel crtv-public-social";
 section.innerHTML='<h2>CROWPASS SOCIAL IDENTITY</h2><span class="crtv-social-theme theme-'+esc(identity.data.theme_key)+'">'+esc(themes[identity.data.theme_key]||"Raven Black")+'</span>'+(identity.data.headline?'<p>'+esc(identity.data.headline)+'</p>':'')+(featured?'<div class="crtv-social-featured-badge">FEATURED BADGE · '+esc(featured.icon||'🪶')+' '+esc(featured.name)+'</div>':'')+'<div class="crtv-social-subhead">COLLECTIBLE CARDS · '+(cards.data||[]).length+'</div><div class="crtv-social-card-grid">'+(cards.data||[]).map(x=>'<article class="crtv-social-card rarity-'+esc(x.crtv_crowpass_card_catalog?.rarity||"common")+'">'+(x.crtv_crowpass_card_catalog?.artwork_url?'<img src="'+esc(x.crtv_crowpass_card_catalog.artwork_url)+'" alt="">':'<span class="crtv-social-card-mark">♜</span>')+'<b>'+esc(x.crtv_crowpass_card_catalog?.title||"CrowPass collectible")+'</b><em>COLLECTED</em></article>').join('')+'</div><div class="crtv-social-subhead">SUPPORTER CLUBS · '+(clubs.data||[]).length+'</div><div class="crtv-social-club-tags">'+(clubs.data||[]).map(x=>'<span>'+esc(x.crtv_creator_supporter_clubs?.club_name||"Creator club")+'</span>').join('')+'</div>';
 const about=card.querySelector("#profile-community");if(about)about.insertAdjacentElement("afterend",section);
}
function boot(){const page=document.body.dataset.page;if(page==="membership"){const host=document.getElementById("membership-app");if(host){const obs=new MutationObserver(()=>memberPanel().catch(console.warn));obs.observe(host,{childList:true,subtree:true});memberPanel().catch(console.warn);}}if(page==="home"){const root=document.getElementById("app");if(root){const obs=new MutationObserver(()=>showcase().catch(console.warn));obs.observe(root,{childList:true,subtree:true});showcase().catch(console.warn);}}if(page==="profile"){const host=document.getElementById("public-profiles-app");if(host){const obs=new MutationObserver(()=>publicProfile().catch(console.warn));obs.observe(host,{childList:true,subtree:true});publicProfile().catch(console.warn);}}}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",boot,{once:true});else boot();
})();