/* CrowRules TV Discovery Engine 2.0 — live channel popularity, genre discovery and local history. */
(function(){
"use strict";
if(document.body.dataset.page!=="home")return;
var root=document.getElementById("app");if(!root)return;
var client=null,channelRows=[],viewRows=[],viewerRows=[],busy=false,realtime=null,timer=null,lastMarkup="";
var esc=function(v){return String(v==null?"":v).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];});};
var safe=function(v){try{var u=new URL(String(v||""),location.href);return u.protocol==="https:"||u.protocol==="http:"?u.href:"";}catch(e){return "";}};
var format=function(n){return Math.max(0,Number(n)||0).toLocaleString("en-US");};
var mapBy=function(rows,key,value){var m=new Map();(rows||[]).forEach(function(r){m.set(String(r[key]),Number(r[value])||0);});return m;};
function recentIds(){try{var a=JSON.parse(localStorage.getItem("crtv-recent")||"[]");return Array.isArray(a)?a.map(String).slice(0,6):[];}catch(e){return [];}}
function card(c,tag,metric){
var art=safe(c.artwork_url),style=art?' style="background-image:linear-gradient(0deg,#08090df2,transparent 76%),url(&quot;'+esc(art)+'&quot;)"':"";
return '<a class="de-card" href="channel.html?id='+encodeURIComponent(c.id)+'"'+style+'><span class="de-tag">'+esc(tag)+'</span><b>'+esc(c.name)+'</b><small>'+esc(c.genre||"CrowRules TV")+'</small><span class="de-metric">'+esc(metric||"WATCH CHANNEL")+' ↗</span></a>';
}
function render(){
var active=channelRows.filter(function(c){return c.is_active;});
var watched=active.slice().sort(function(a,b){return (viewRows.get(b.id)||0)-(viewRows.get(a.id)||0);});
var live=active.slice().sort(function(a,b){return (viewerRows.get(b.id)||0)-(viewerRows.get(a.id)||0);}).filter(function(c){return (viewerRows.get(c.id)||0)>0;});
var recent=recentIds().map(function(id){return active.find(function(c){return c.id===id;});}).filter(Boolean);
var genres=Array.from(new Set(active.map(function(c){return String(c.genre||"Other").trim();}).filter(Boolean))).sort(function(a,b){return a.localeCompare(b);});
var html='';
if(watched.length)html+='<section class="de-section"><div class="de-heading"><div><span>LIVE NETWORK DATA</span><h2>Most Watched on CrowRules TV</h2><p>Ranked by recorded channel views across the network.</p></div><small>ALL-TIME VIEWS</small></div><div class="de-rail">'+watched.slice(0,8).map(function(c,i){return card(c,"#"+(i+1)+" · MOST WATCHED",format(viewRows.get(c.id)||0)+" VIEWS");}).join("")+'</div></section>';
if(live.length)html+='<section class="de-section"><div class="de-heading"><div><span>LIVE AUDIENCE</span><h2>Watching Now</h2><p>Channels with active CrowRules TV viewers right now.</p></div><small>LIVE COUNTS</small></div><div class="de-rail">'+live.slice(0,8).map(function(c){return card(c,"LIVE AUDIENCE",format(viewerRows.get(c.id)||0)+" WATCHING");}).join("")+'</div></section>';
if(recent.length)html+='<section class="de-section"><div class="de-heading"><div><span>ON THIS DEVICE</span><h2>Recently Visited Channels</h2><p>Quick access to channels you opened on this device.</p></div></div><div class="de-rail">'+recent.map(function(c){return card(c,"RECENTLY VISITED","RETURN TO CHANNEL");}).join("")+'</div></section>';
if(genres.length)html+='<section class="de-section de-genres"><div class="de-heading"><div><span>FIND YOUR NEXT FAVORITE</span><h2>Explore by Genre</h2><p>Browse the active network lineup by category.</p></div></div><div class="de-genre-tabs" role="group" aria-label="Filter channels by genre"><button type="button" class="active" data-genre="all">ALL CHANNELS</button>'+genres.map(function(g){return '<button type="button" data-genre="'+esc(g)+'">'+esc(g.toUpperCase())+'</button>';}).join("")+'</div><div class="de-genre-results" aria-live="polite">'+active.map(function(c){return card(c,c.genre||"CHANNEL","EXPLORE CHANNEL");}).join("")+'</div></section>';
var mount=root.querySelector("#crtv-discovery-engine");
if(!mount){mount=document.createElement("div");mount.id="crtv-discovery-engine";var hero=root.querySelector(".neo-hero, .pluto-hero");if(hero)hero.insertAdjacentElement("afterend",mount);}
if(mount&&html!==lastMarkup){lastMarkup=html;mount.innerHTML=html;bindGenreFilter(active);}
}
function bindGenreFilter(active){
var mount=root.querySelector("#crtv-discovery-engine");if(!mount)return;
var buttons=mount.querySelectorAll("[data-genre]"),results=mount.querySelector(".de-genre-results");
buttons.forEach(function(button){button.addEventListener("click",function(){
buttons.forEach(function(b){b.classList.toggle("active",b===button);});
var genre=button.dataset.genre,filtered=genre==="all"?active:active.filter(function(c){return String(c.genre||"Other").trim()===genre;});
results.innerHTML=filtered.map(function(c){return card(c,c.genre||"CHANNEL","EXPLORE CHANNEL");}).join("")||'<p class="de-empty">No active channels in this category yet.</p>';
});});
}
async function load(){
if(busy||document.hidden)return;client=client||(window.crtvGetSupabaseClient&&window.crtvGetSupabaseClient());if(!client)return;busy=true;
try{
var result=await client.from("crtv_channels").select("id,channel_number,name,genre,description,artwork_url,is_active,is_featured,sort_order").eq("is_active",true).order("sort_order").order("channel_number");
if(result.error)throw result.error;
channelRows=result.data||[];
var snapshot=window.CrowRulesTVCounters&&window.CrowRulesTVCounters.snapshot?window.CrowRulesTVCounters.snapshot():{};
viewRows=new Map(Object.entries(snapshot.channelViews||{}).map(function(x){return [x[0],Number(x[1])||0];}));
viewerRows=new Map(Object.entries(snapshot.currentViewersByChannel||{}).map(function(x){return [x[0],Number(x[1])||0];}));
render();
}catch(e){console.warn("[CrowRules TV] Discovery Engine refresh failed:",e);}finally{busy=false;}
}
function schedule(){clearTimeout(timer);timer=setTimeout(load,300);}
function connect(){
if(!client||realtime)return;
realtime=client.channel("crtv-discovery-engine").on("postgres_changes",{event:"*",schema:"public",table:"crtv_channels"},schedule).subscribe();
}
function boot(){client=window.crtvGetSupabaseClient?window.crtvGetSupabaseClient():null;load().finally(connect);setInterval(load,30000);}
var observer=new MutationObserver(function(){if(root.querySelector(".neo-hero, .pluto-hero")&&!root.querySelector("#crtv-discovery-engine")){lastMarkup="";schedule();}});
observer.observe(root,{childList:true,subtree:true});
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",boot,{once:true});else boot();
window.addEventListener("focus",schedule);document.addEventListener("visibilitychange",function(){if(!document.hidden)schedule();});
window.addEventListener("crtv:counters-updated",function(event){var detail=event.detail||{};viewRows=new Map(Object.entries(detail.channelViews||{}).map(function(x){return [x[0],Number(x[1])||0];}));viewerRows=new Map(Object.entries(detail.currentViewersByChannel||{}).map(function(x){return [x[0],Number(x[1])||0];}));render();});
})();