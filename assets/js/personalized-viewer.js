/* CrowRules TV — Personalized Viewer Dashboard 1.0 */
(function(){
"use strict";
if(document.body.dataset.page!=="home")return;
const root=document.getElementById("app");
if(!root)return;
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const safeUrl=v=>{try{const u=new URL(String(v||""),location.href);return ["https:","http:"].includes(u.protocol)?u.href:"";}catch(e){return "";}};
const client=window.crtvGetSupabaseClient?window.crtvGetSupabaseClient():null;
let busy=false,observer=null;
const catalog=()=>window.CR_TV?.channels||[];
function channelById(id){return catalog().find(c=>String(c.id)===String(id));}
function card(c,label,button){
const art=safeUrl(c.art||c.artwork_url);
return '<article class="pvd-card"><a class="pvd-art" href="channel.html?id='+encodeURIComponent(c.id)+'"'+(art?' style="--pvd-art:url(&quot;'+esc(art)+'&quot;)"':'')+'><span>'+esc(label)+'</span><b>↗</b></a><div class="pvd-card-copy"><strong>'+esc(c.name)+'</strong><small>'+esc(c.genre||"CrowRules TV")+'</small><div class="pvd-card-actions"><a href="channel.html?id='+encodeURIComponent(c.id)+'">WATCH CHANNEL</a>'+button+'</div></div></article>';
}
function mount(){
let el=root.querySelector("#crtv-personal-viewer");
if(!el){el=document.createElement("section");el.id="crtv-personal-viewer";el.className="pvd-shell";const hero=root.querySelector(".neo-hero, .pluto-hero");if(!hero)return;hero.insertAdjacentElement("afterend",el);}
return el;
}
function signedOut(el){
el.innerHTML='<div class="pvd-heading"><div><span class="pvd-kicker">YOUR CROWRULES TV</span><h2>Your viewing, <em>your way.</em></h2><p>Sign in to build a personal watchlist, save favorite channels, revisit recent viewing and discover more of what you enjoy.</p></div><a class="pvd-signin" href="membership.html">SIGN IN / JOIN FREE ↗</a></div><div class="pvd-guest-note"><span>✦</span><div><b>Make CrowRules TV yours.</b><small>Your saved channels and viewing activity stay connected to your free CROW membership.</small></div></div>';
}
function render(el,user,favorites,history){
const channels=catalog(),favMap=new Map();
(favorites||[]).forEach(f=>{const c=channelById(f.item_key);if(c)favMap.set(c.id,{...f,channel:c});});
const fav=[...favMap.values()];
const recent=[],seen=new Set();
(history||[]).forEach(h=>{if(h.content_type!=="channel"||!h.content_key||seen.has(h.content_key))return;const c=channelById(h.content_key);if(c){seen.add(h.content_key);recent.push({channel:c,when:h.last_watched_at});}});
const genreScore=new Map();
recent.forEach(x=>{const g=x.channel.genre||"Other";genreScore.set(g,(genreScore.get(g)||0)+1);});
const preferred=[...genreScore.entries()].sort((a,b)=>b[1]-a[1]).map(x=>x[0]);
const excluded=new Set([...fav.map(x=>x.channel.id),...recent.map(x=>x.channel.id)]);
let recommendations=channels.filter(c=>!excluded.has(c.id));
recommendations.sort((a,b)=>{
const ai=preferred.indexOf(a.genre||"Other"),bi=preferred.indexOf(b.genre||"Other");
const as=ai<0?999:ai,bs=bi<0?999:bi;
return as-bs||String(a.name).localeCompare(String(b.name));
});
if(!recommendations.length)recommendations=channels.filter(c=>!favMap.has(c.id));
const favCards=fav.map(x=>card(x.channel,"SAVED CHANNEL",'<button type="button" data-pvd-remove="'+esc(x.id)+'">REMOVE</button>')).join("");
const recentCards=recent.slice(0,4).map(x=>card(x.channel,"RECENTLY WATCHED","")).join("");
const recCards=recommendations.slice(0,4).map(c=>card(c,preferred.includes(c.genre)?"BASED ON YOUR INTERESTS":"DISCOVER",'<button type="button" data-pvd-add="'+esc(c.id)+'">＋ MY LIST</button>')).join("");
el.innerHTML='<div class="pvd-heading"><div><span class="pvd-kicker">CROWRULES TV · PERSONALIZED</span><h2>Welcome to your <em>watch space.</em></h2><p>Your channels, recent viewing and recommendations in one place.</p></div><a class="pvd-account" href="membership.html">MEMBER DASHBOARD ↗</a></div><div class="pvd-columns"><section class="pvd-panel"><div class="pvd-section-head"><div><span>YOUR COLLECTION</span><h3>My Watchlist</h3></div><small>'+fav.length+' SAVED</small></div><div class="pvd-grid">'+(favCards||'<p class="pvd-empty">Your list is ready. Add channels from recommendations below.</p>')+'</div></section><section class="pvd-panel"><div class="pvd-section-head"><div><span>PICK UP WHERE YOU LEFT OFF</span><h3>Recently Watched</h3></div><small>YOUR HISTORY</small></div><div class="pvd-grid">'+(recentCards||'<p class="pvd-empty">Your recent channels will appear here after you watch while signed in.</p>')+'</div></section></div><section class="pvd-panel pvd-recommendations"><div class="pvd-section-head"><div><span>CURATED FOR YOUR INTERESTS</span><h3>Recommended for You</h3><p>'+(preferred.length?'Based on your recent channel genres: '+esc(preferred.slice(0,3).join(", "))+'.':'Start watching channels and we will tune these suggestions to your interests.')+'</p></div></div><div class="pvd-grid">'+(recCards||'<p class="pvd-empty">You have explored the full current channel lineup. Check back as new channels arrive.</p>')+'</div></section><div class="pvd-footnote">Your watchlist and viewing history are private to your signed-in account.</div>';
el.querySelectorAll("[data-pvd-add]").forEach(btn=>btn.addEventListener("click",async()=>{
const c=channelById(btn.dataset.pvdAdd);if(!c||btn.disabled)return;btn.disabled=true;
const result=await client.from("membership_favorites").insert({user_id:user.id,item_type:"show",item_key:c.id,title:c.name});
if(result.error&&result.error.code!=="23505"){btn.disabled=false;alert("Couldn't save this channel: "+result.error.message);return;}
await load();
}));
el.querySelectorAll("[data-pvd-remove]").forEach(btn=>btn.addEventListener("click",async()=>{
btn.disabled=true;const result=await client.from("membership_favorites").delete().eq("id",btn.dataset.pvdRemove).eq("user_id",user.id);
if(result.error){btn.disabled=false;alert("Couldn't remove this channel: "+result.error.message);return;}await load();
}));
}
async function load(){
if(busy||!client)return;const el=mount();if(!el)return;busy=true;
try{
const {data:{user},error:authError}=await client.auth.getUser();if(authError)throw authError;
if(!user){signedOut(el);return;}
const [f,h]=await Promise.all([
client.from("membership_favorites").select("id,item_type,item_key,title,created_at").eq("user_id",user.id).eq("item_type","show").order("created_at",{ascending:false}),
client.from("membership_watch_history").select("content_type,content_key,title,last_watched_at,watched_seconds").eq("user_id",user.id).order("last_watched_at",{ascending:false}).limit(30)
]);
if(f.error)throw f.error;if(h.error)throw h.error;
render(el,user,f.data||[],h.data||[]);
}catch(err){console.warn("[CrowRules TV] Personalized dashboard:",err);el.innerHTML='<div class="pvd-error">Your personalized dashboard is temporarily unavailable. Your membership data has not been changed.</div>';}
finally{busy=false;}
}
function boot(){load();if(client?.auth?.onAuthStateChange)client.auth.onAuthStateChange(()=>load());}
observer=new MutationObserver(()=>{if(root.querySelector(".neo-hero, .pluto-hero")&&!root.querySelector("#crtv-personal-viewer"))load();});
observer.observe(root,{childList:true,subtree:true});
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",boot,{once:true});else boot();
window.addEventListener("focus",load);
})();
