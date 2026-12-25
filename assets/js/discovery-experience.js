/* CrowRules TV — Public Network Experience Integration. Mission Control is the source of truth. */
(function(){
"use strict";
if(document.body.dataset.page!=="home")return;
var root=document.getElementById("app");if(!root)return;
var esc=function(v){return String(v==null?"":v).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];});};
var safe=function(v){try{var u=new URL(String(v||""),location.href);return u.protocol==="https:"||u.protocol==="http:"?u.href:"";}catch(e){return "";}};
var image=function(v){var u=safe(v);return u?'background-image:linear-gradient(0deg,#08090df2,transparent 78%),url("'+esc(u)+'")':"background-image:linear-gradient(135deg,#34232b,#10141c)";};
var subscribe=function(v){var u=safe(v);if(!u)return "";try{var x=new URL(u);if(!/(^|\.)youtube\.com$/i.test(x.hostname)&&x.hostname!=="youtu.be")return "";x.searchParams.set("sub_confirmation","1");return x.href;}catch(e){return "";}};
var client=null,realtime=null,busy=false,timer=null,lastSignature="";
function makeCard(item,label){
var href=safe(item.href)||"live.html",external=/^https?:\/\//i.test(href),sub=subscribe(item.youtube_channel_url);
return '<article class="discovery-card network-live-card" style="'+image(item.image_url)+'"><span class="discovery-tag">'+esc(label)+'</span><b>'+esc(item.title||"CrowRules TV")+'</b><small>'+esc(item.description||item.genre||"Discover programming across the network.")+'</small><span class="network-card-actions"><a href="'+esc(href)+'" '+(external?'target="_blank" rel="noopener noreferrer"':"")+'>'+esc(item.cta||"EXPLORE")+' ↗</a>'+(sub?'<a class="network-subscribe" href="'+esc(sub)+'" target="_blank" rel="noopener noreferrer">SUBSCRIBE TO CREATOR ↗</a>':"")+'</span></article>';
}
function resolveItem(row,m){
var key=String(row.item_key||""),found=null,override=row.title_override||"",img=safe(row.image_url);
if(row.item_type==="channel"){found=m.channels.get(key);if(!found)return null;return {title:override||found.name,description:row.description_override||found.description,image_url:img||found.artwork_url,href:"channel.html?id="+encodeURIComponent(found.id),label:"CHANNEL"};}
if(row.item_type==="program"){found=m.programs.get(key);if(!found)return null;return {title:override||found.title,description:row.description_override||found.description,image_url:img,video_id:found.video_id,href:found.video_id?"https://www.youtube.com/watch?v="+encodeURIComponent(found.video_id):"on-demand.html",label:"FEATURED PROGRAM"};}
if(row.item_type==="creator"){found=m.creatorsById.get(key)||m.creatorsBySlug.get(key);if(!found||found.approval_status!=="approved"||!found.is_published)return null;return {title:override||found.display_name,description:row.description_override||found.bio,image_url:img||found.cover_url||found.avatar_url,youtube_channel_url:found.youtube_channel_url,href:found.youtube_channel_url||found.website_url||"contact.html",label:"APPROVED CREATOR"};}
if(row.item_type==="event"){found=m.events.get(key);if(!found)return null;return {title:override||found.title,description:row.description_override||found.description,image_url:img||found.image_url,href:found.destination_url||"guide.html",label:"NETWORK EVENT",cta:"VIEW EVENT"};}
if(row.item_type==="external"){var url=safe(key);if(!url)return null;return {title:override||key,description:row.description_override||"",image_url:img,href:url,label:"NETWORK PICK"};}
return null;
}
function render(shelves,items,m){
var markup=shelves.map(function(s){
var rows=(items.get(s.id)||[]).map(function(i){return resolveItem(i,m);}).filter(Boolean);
if(!rows.length)return "";
var cards=rows.map(function(i){return makeCard(i,s.shelf_type==="spotlight"?"RAVEN SPOTLIGHT":(i.label||s.title));}).join("");
return '<section class="network-editorial-shelf" data-network-shelf="'+esc(s.slug)+'"><div class="discovery-intro"><div><span class="discovery-kicker">'+(s.shelf_type==="spotlight"?"RAVEN SPOTLIGHT":"CROWRULES TV · EDITORIAL")+'</span><h2>'+esc(s.title)+'</h2>'+(s.subtitle?'<p>'+esc(s.subtitle)+'</p>':"")+'</div></div><div class="discovery-grid">'+cards+'</div></section>';
}).join("");
var creators=(m.creators||[]).filter(function(c){return c.is_published&&c.approval_status==="approved";});
var hasSpotlight=shelves.some(function(s){return s.slug==="raven-spotlight"&&(items.get(s.id)||[]).some(function(i){return i.item_type==="creator";});});
if(creators.length&&!hasSpotlight){
markup+='<section class="network-editorial-shelf" data-network-creators><div class="discovery-intro"><div><span class="discovery-kicker">THE PEOPLE BEHIND THE PROGRAMMING</span><h2>Meet the Creators</h2><p>Discover the independent creators and channels that make up CrowRules TV.</p></div></div><div class="discovery-grid">'+creators.slice(0,12).map(function(c){return makeCard({title:c.display_name,description:c.bio||"An approved CrowRules TV creator.",image_url:c.cover_url||c.avatar_url,href:c.youtube_channel_url||c.website_url||"contact.html",youtube_channel_url:c.youtube_channel_url,cta:"VISIT CREATOR"},"APPROVED CREATOR");}).join("")+'</div></section>';
}
return markup;
}
async function load(){
if(busy)return;var cfg=window.CR_SUPABASE_CONFIG||{};if(!window.supabase||!cfg.url||!cfg.anonKey)return;
client=client||(window.crtvGetSupabaseClient&&window.crtvGetSupabaseClient());if(!client)return;busy=true;
try{
var stamp=new Date().toISOString();
var results=await Promise.all([
client.from("crtv_editorial_shelves").select("id,slug,title,subtitle,shelf_type,display_order,starts_at,ends_at").eq("is_published",true).or("starts_at.is.null,starts_at.lte."+stamp).or("ends_at.is.null,ends_at.gt."+stamp).order("display_order").order("created_at"),
client.from("crtv_creator_profiles").select("id,slug,display_name,bio,avatar_url,cover_url,website_url,youtube_channel_url,approval_status,is_published").eq("approval_status","approved").eq("is_published",true).order("display_name").limit(100),
client.from("crtv_network_events").select("id,title,description,image_url,destination_url,status,starts_at").eq("is_published",true).in("status",["scheduled","live"]).gte("starts_at",stamp).order("starts_at").limit(100)
]);
results.forEach(function(r){if(r.error)throw r.error;});
var shelves=results[0].data||[],creators=results[1].data||[],events=results[2].data||[],shelfIds=shelves.map(function(s){return s.id;});
var itemResult=shelfIds.length?await client.from("crtv_editorial_shelf_items").select("id,shelf_id,item_type,item_key,title_override,description_override,image_url,display_order,is_visible,starts_at,ends_at").in("shelf_id",shelfIds).eq("is_visible",true).or("starts_at.is.null,starts_at.lte."+stamp).or("ends_at.is.null,ends_at.gt."+stamp).order("display_order"):{data:[],error:null};
if(itemResult.error)throw itemResult.error;
var rows=itemResult.data||[],items=new Map();rows.forEach(function(i){if(!items.has(i.shelf_id))items.set(i.shelf_id,[]);items.get(i.shelf_id).push(i);});
var ids=function(type){return Array.from(new Set(rows.filter(function(i){return i.item_type===type;}).map(function(i){return i.item_key;})));};
var channelIds=ids("channel"),programIds=ids("program"),eventIds=ids("event");
var lookups=await Promise.all([
channelIds.length?client.from("crtv_channels").select("id,name,genre,description,artwork_url").in("id",channelIds):{data:[],error:null},
programIds.length?client.from("crtv_programs").select("id,title,description,video_id,channel_id").in("id",programIds).eq("is_published",true):{data:[],error:null},
eventIds.length?client.from("crtv_network_events").select("id,title,description,image_url,destination_url,status,is_published").in("id",eventIds).eq("is_published",true):{data:[],error:null}
]);
lookups.forEach(function(r){if(r.error)throw r.error;});
var map=function(list){return new Map((list||[]).map(function(x){return [x.id,x];}));};
var creatorsById=map(creators),creatorsBySlug=new Map(creators.map(function(x){return [x.slug,x];}));
var html=render(shelves,items,{channels:map(lookups[0].data),programs:map(lookups[1].data),events:map((events||[]).concat(lookups[2].data||[])),creators:creators,creatorsById:creatorsById,creatorsBySlug:creatorsBySlug});
if(html!==lastSignature){lastSignature=html;var hero=root.querySelector(".neo-hero, .pluto-hero");if(hero){var mount=root.querySelector("#crtv-mission-control-shelves");if(!mount){mount=document.createElement("div");mount.id="crtv-mission-control-shelves";hero.insertAdjacentElement("afterend",mount);}mount.innerHTML=html;mount.setAttribute("aria-live","polite");}}
}catch(e){console.warn("CrowRules TV public editorial content could not be refreshed:",e);}finally{busy=false;}
}
function schedule(){clearTimeout(timer);timer=setTimeout(load,250);}
function connect(){
if(!client||realtime)return;var ch=client.channel("crtv-public-network-editorial");
["crtv_editorial_shelves","crtv_editorial_shelf_items","crtv_creator_profiles","crtv_network_events","crtv_network_settings"].forEach(function(table){ch=ch.on("postgres_changes",{event:"*",schema:"public",table:table},schedule);});
realtime=ch.subscribe(function(status){if(status==="SUBSCRIBED")console.info("CrowRules TV editorial live updates connected.");});
}
var observer=new MutationObserver(function(){if(root.querySelector(".neo-hero, .pluto-hero")&&!root.querySelector("#crtv-mission-control-shelves")){lastSignature="";schedule();}});
observer.observe(root,{childList:true,subtree:true});
function boot(){client=window.crtvGetSupabaseClient?window.crtvGetSupabaseClient():null;load().finally(connect);setInterval(function(){if(!document.hidden)load();},30000);}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",boot,{once:true});else boot();
window.addEventListener("focus",schedule);document.addEventListener("visibilitychange",function(){if(!document.hidden)schedule();});
})();