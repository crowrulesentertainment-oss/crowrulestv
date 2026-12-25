/* CrowRules TV — Personalized Experience 2.0 */
(function(){
"use strict";
const page=document.body.dataset.page||"";
const root=document.getElementById("app");
const client=window.crtvGetSupabaseClient?window.crtvGetSupabaseClient():null;
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const safeUrl=v=>{try{const u=new URL(String(v||""),location.href);return ["https:","http:"].includes(u.protocol)?u.href:"";}catch(e){return "";}};
const channels=()=>window.CR_TV?.channels||[];
const channelById=id=>channels().find(c=>String(c.id)===String(id));
const parseKey=key=>{const a=String(key||"").split("|");return {video:(a[0]||"").replace(/^movie:/,""),channel:a[1]||channels()[0]?.id||"tacoma-nights"};};
const watchUrl=(type,key,title)=>{const raw=String(key||"");if(type==="movie"&&raw.startsWith("movie:url:"))return safeUrl(decodeURIComponent(raw.slice(10)))||"#";const p=parseKey(type==="movie"?raw.replace(/^movie:/,""):raw);if(!/^[A-Za-z0-9_-]{11}$/.test(p.video))return "#";const params=new URLSearchParams({id:p.channel,video:p.video,title:title||"Saved video"});if(type==="movie")params.set("media","movie");return "channel.html?"+params.toString();};
let busy=false,activeTrackerStop=null;
async function userNow(){if(!client)return null;const r=await client.auth.getUser();if(r.error)throw r.error;return r.data.user||null;}
async function saveFavorite(type,key,title){
 const user=await userNow();if(!user)throw new Error("Sign in to save items to your list.");
 const existing=await client.from("membership_favorites").select("id").eq("user_id",user.id).eq("item_type",type).eq("item_key",key).limit(1).maybeSingle();
 if(existing.error)throw existing.error;
 if(existing.data)return true;
 const result=await client.from("membership_favorites").insert({user_id:user.id,item_type:type,item_key:key,title:title});
 if(result.error&&result.error.code!=="23505")throw result.error;
 return true;
}
async function persistProgress(user,type,key,title,seconds,duration){
 if(!user||!key||!Number.isFinite(seconds)||seconds<1)return;
 const patch={watched_seconds:Math.max(0,Math.floor(seconds)),duration_seconds:Number.isFinite(duration)&&duration>0?Math.floor(duration):null,last_watched_at:new Date().toISOString(),updated_at:new Date().toISOString(),title:title||"Video"};
 const found=await client.from("membership_watch_history").select("id").eq("user_id",user.id).eq("content_type",type).eq("content_key",key).order("last_watched_at",{ascending:false}).limit(1).maybeSingle();
 if(found.error)throw found.error;
 if(found.data){const r=await client.from("membership_watch_history").update(patch).eq("id",found.data.id).eq("user_id",user.id);if(r.error)throw r.error;}
 else{const r=await client.from("membership_watch_history").insert({...patch,user_id:user.id,content_type:type,content_key:key});if(r.error)throw r.error;}
}
function mount(){
 if(page!=="home"||!root)return null;
 let el=root.querySelector("#crtv-personal-viewer");
 if(!el){el=document.createElement("section");el.id="crtv-personal-viewer";el.className="pvd-shell";const hero=root.querySelector(".neo-hero, .pluto-hero");if(!hero)return null;hero.insertAdjacentElement("afterend",el);}
 return el;
}
function guest(el){
 el.innerHTML='<div class="pvd-heading"><div><span class="pvd-kicker">CROWRULES TV · NETWORK DISCOVERY</span><h2>Find your <em>next favorite.</em></h2><p>Explore the network’s top picks, what’s trending, new episodes and more. Sign in to unlock your personal watchlist and viewing history.</p></div><a class="pvd-signin" href="membership.html">SIGN IN / JOIN FREE ↗</a></div>';
}
function itemCard(item,kind){
 const resumeType=kind==="recent"?(item.content_type||"episode"):kind;
 const isVideo=kind==="episode"||kind==="movie"||(kind==="recent"&&["episode","movie"].includes(resumeType));
 const href=isVideo?watchUrl(resumeType,kind==="recent"?item.content_key:item.item_key,item.title):(kind==="channel"?"channel.html?id="+encodeURIComponent(item.channel?.id||item.item_key):safeUrl(item.url)||"#");
 const videoId=isVideo?parseKey(kind==="recent"?item.content_key:item.item_key).video:"";const art=isVideo&&/^[A-Za-z0-9_-]{11}$/.test(videoId)?"https://i.ytimg.com/vi/"+encodeURIComponent(videoId)+"/mqdefault.jpg":(item.channel?.art||"");
 const title=item.title||item.channel?.name||"Saved item";
 const percent=item.percent?'<div class="pvd-progress"><i style="width:'+Math.min(100,item.percent)+'%"></i></div><small>'+Math.round(item.percent)+'% watched</small>':"";
 return '<article class="pvd-card"><a class="pvd-art" href="'+esc(href)+'"'+(art?' style="--pvd-art:url(&quot;'+esc(art)+'&quot;)"':'')+'><span>'+esc(kind==="movie"?"SAVED MOVIE":kind==="episode"?"SAVED EPISODE":kind==="recent"?"CONTINUE WATCHING":"SAVED CHANNEL")+'</span><b>▶</b></a><div class="pvd-card-copy"><strong>'+esc(title)+'</strong><small>'+esc(item.channel?.name||item.subtitle||"CrowRules TV")+'</small>'+percent+'<div class="pvd-card-actions"><a href="'+esc(href)+'">'+(kind==="recent"?"RESUME":"OPEN")+' ↗</a>'+(item.favoriteId?'<button type="button" data-pvd-remove="'+esc(item.favoriteId)+'">REMOVE</button>':"")+'</div></div></article>';
}
function networkCard(item,index,kind){
 const channel=item.channel||channelById(item.channel_id||item.channelId||item.id);
 const video=item.video_id||"";
 const playlist=item.playlistId||item.playlist_id||"";
 const href=video&&channel?"channel.html?id="+encodeURIComponent(channel.id)+"&video="+encodeURIComponent(video)+"&title="+encodeURIComponent(item.title||"Episode"):channel?(playlist?"channel.html?id="+encodeURIComponent(channel.id)+"&playlist="+encodeURIComponent(playlist):"channel.html?id="+encodeURIComponent(channel.id)):"#";
 const art=video?"https://i.ytimg.com/vi/"+encodeURIComponent(video)+"/hqdefault.jpg":safeUrl(item.image||item.art||channel?.art);
 const label=kind==="top"?"TOP PICK #"+(index+1):kind==="showTop"?"TOP SHOW #"+(index+1):kind==="channelTop"?"TOP CHANNEL #"+(index+1):kind==="trending"?"TRENDING NOW":kind==="new"?"NEW & NOTEWORTHY":kind==="live"?"ON THE AIR":kind==="most"?"MOST WATCHED":"EXPLORE";
 const sub=item.genre||channel?.genre||item.type||"CrowRules TV";
 return '<article class="pvd-feature-card"><a class="pvd-feature-art" href="'+esc(href)+'"'+(art?' style="--pvd-art:url(&quot;'+esc(art)+'&quot;)"':'')+'><span>'+esc(label)+'</span><b>▶</b></a><div class="pvd-feature-copy"><strong>'+esc(item.title||item.name||channel?.name||"CrowRules TV")+'</strong><small>'+esc(channel?.name&&item.title?channel.name:sub)+'</small><a href="'+esc(href)+'">WATCH NOW ↗</a>'+(video?'<button type="button" data-crtv-save-episode data-video-id="'+esc(video)+'" data-channel-id="'+esc(channel?.id||"tacoma-nights")+'" data-title="'+esc(item.title||"Episode")+'">＋ SAVE EPISODE</button>':'<button type="button" data-pvd-save-channel="'+esc(channel?.id||item.id||"")+'">＋ MY LIST</button>')+'</div></article>';
}
function renderRail(title,eyebrow,description,items,kind,empty){
 if(!items.length)return '<section class="pvd-rail"><header class="pvd-rail-head"><div><span>'+esc(eyebrow)+'</span><h3>'+esc(title)+'</h3><p>'+esc(description)+'</p></div></header><p class="pvd-empty">'+esc(empty||"More programming is coming soon.")+'</p></section>';
 return '<section class="pvd-rail"><header class="pvd-rail-head"><div><span>'+esc(eyebrow)+'</span><h3>'+esc(title)+'</h3><p>'+esc(description)+'</p></div><span class="pvd-rail-count">'+items.length+' PICKS</span></header><div class="pvd-horizontal">'+items.map((x,i)=>networkCard(x,i,kind)).join("")+'</div></section>';
}
async function load(){
 if(page!=="home"||busy||!client)return;
 const el=mount();if(!el)return;busy=true;
 try{
  let user=null,favorites=[],history=[];
  try{user=await userNow();}catch(e){console.warn("CROW membership session unavailable:",e.message);}
  if(user){
   const [f,h]=await Promise.all([
    client.from("membership_favorites").select("id,item_type,item_key,title,created_at").eq("user_id",user.id).in("item_type",["show","episode","movie"]).order("created_at",{ascending:false}).limit(100),
    client.from("membership_watch_history").select("id,content_type,content_key,title,last_watched_at,watched_seconds,duration_seconds").eq("user_id",user.id).in("content_type",["channel","episode","movie"]).order("last_watched_at",{ascending:false}).limit(100)
   ]);
   if(f.error)throw f.error;if(h.error)throw h.error;
   favorites=f.data||[];history=h.data||[];
  }
  const catalog=channels(),programs=window.CR_TV?.programs||[],schedule=(window.CR_TV?.schedule||[]).filter(p=>p.video_id&&p.is_published!==false);
  const now=Date.now();
  const favoriteShows=favorites.filter(x=>x.item_type==="show").map(x=>({...x,channel:channelById(x.item_key),favoriteId:x.id})).filter(x=>x.channel);
  const episodes=favorites.filter(x=>x.item_type==="episode").map(x=>({...x,favoriteId:x.id}));
  const movies=favorites.filter(x=>x.item_type==="movie").map(x=>({...x,favoriteId:x.id}));
  const resume=history.filter(x=>["episode","movie"].includes(x.content_type)&&x.watched_seconds>0&&(!x.duration_seconds||x.watched_seconds/x.duration_seconds<.92)).slice(0,8).map(x=>({...x,percent:x.duration_seconds?Math.min(99,x.watched_seconds/x.duration_seconds*100):0,subtitle:x.content_type==="movie"?"Movie":"Episode"}));
  const recentChannels=[],seen=new Set();
  history.filter(x=>x.content_type==="channel").forEach(x=>{if(!seen.has(x.content_key)){const c=channelById(x.content_key);if(c){seen.add(x.content_key);recentChannels.push({...x,channel:c});}}});
  const counts={};history.forEach(x=>{const id=x.content_type==="channel"?x.content_key:parseKey(x.content_key).channel;counts[id]=(counts[id]||0)+1;});
  const genreScores={};history.forEach(x=>{const c=x.content_type==="channel"?channelById(x.content_key):channelById(parseKey(x.content_key).channel);if(c?.genre)genreScores[c.genre]=(genreScores[c.genre]||0)+1;});
  const genres=Object.keys(genreScores).sort((a,b)=>genreScores[b]-genreScores[a]);
  const topPrograms=programs.map(p=>({...p,channel:channelById(p.channelId),image:p.image||channelById(p.channelId)?.art})).filter(p=>p.channel&&p.playlistId);
  const topCandidates=[...topPrograms,...catalog.map(c=>({...c,channel:c}))];
  const topTen=topCandidates.slice(0,10);
  const trendingLive=catalog.filter(c=>c.isYoutubeLive||c.isLiveOutput||c.currentProgram).map(c=>({...c,title:c.currentProgram?.title||c.name,channel:c}));
  const recentSchedule=schedule.slice().sort((a,b)=>new Date(b.starts_at||0)-new Date(a.starts_at||0)).map(p=>({...p,channel:channelById(p.channel_id)})).filter(p=>p.channel);
  const trending=[...trendingLive,...recentSchedule.filter(p=>!trendingLive.some(x=>x.video_id===p.video_id))].slice(0,8);
  const newItems=recentSchedule.slice(0,8);
  const mostWatched=catalog.slice().sort((a,b)=>(counts[b.id]||0)-(counts[a.id]||0)).filter(c=>(counts[c.id]||0)>0).slice(0,6);
  const exclude=new Set([...favoriteShows.map(x=>x.channel.id),...recentChannels.map(x=>x.channel.id)]);
  const recs=catalog.filter(c=>!exclude.has(c.id)).sort((a,b)=>{const ai=genres.indexOf(a.genre),bi=genres.indexOf(b.genre);return (ai<0?999:ai)-(bi<0?999:bi);}).slice(0,6);
  const showHtml=favoriteShows.map(x=>itemCard(x,"channel")).join("");
  const episodeHtml=episodes.map(x=>itemCard(x,"episode")).join("");
  const movieHtml=movies.map(x=>itemCard(x,"movie")).join("");
  const resumeHtml=resume.map(x=>itemCard(x,"recent")).join("");
  const recentHtml=recentChannels.slice(0,4).map(x=>itemCard(x,"channel")).join("");
  const recHtml=recs.map(c=>networkCard(c,0,"recommended")).join("");
  el.innerHTML='<div class="pvd-heading"><div><span class="pvd-kicker">CROWRULES TV · DISCOVER MORE</span><h2>Your network.<em> Your lineup.</em></h2><p>Top picks, trending programming, new releases and your own personalized TV library — all in one place.</p></div>'+(user?'<a class="pvd-account" href="membership.html">MEMBER DASHBOARD ↗</a>':'<a class="pvd-signin" href="membership.html">SIGN IN / JOIN FREE ↗</a>')+'</div><nav class="pvd-jump-nav" aria-label="Browse homepage lists"><a href="#pvd-top10">TOP 10</a><a href="#pvd-shows">TOP SHOWS</a><a href="#pvd-channels">TOP CHANNELS</a><a href="#pvd-trending">TRENDING</a><a href="#pvd-new">NEW</a><a href="#pvd-most">MOST WATCHED</a><a href="#pvd-personal">MY LIST</a></nav><div id="pvd-top10">'+renderRail("Top 10 Network Picks","THE CROWRULES COUNTDOWN","A curated starting lineup from across the CrowRules TV network.",topTen,"top","Network picks are being updated.")+'</div><div id="pvd-shows">'+renderRail("Top Shows & Series","SERIES TO START WITH","Featured series and season collections across the network.",topPrograms.slice(0,10),"showTop","Series collections are being added.")+'</div><div id="pvd-channels">'+renderRail("Top Channels","THE NETWORK LINEUP","Explore the channels that make up the CrowRules TV universe.",catalog,"channelTop","Channels are being added.")+'</div><div id="pvd-trending">'+renderRail("Trending Now","WHAT'S MOVING","Live channels and the latest published episodes. This list reflects current network programming, not invented viewer rankings.",trending,"trending","Trending programming will appear when channels go live or new episodes are published.")+'</div><div id="pvd-new">'+renderRail("New & Noteworthy","FRESH FROM THE NETWORK","Recently published individual episodes from CrowRules TV channels.",newItems,"new","New episodes will appear here as they are published in Mission Control.")+'</div><div id="pvd-most">'+renderRail("Most Watched by You","YOUR VIEWING HABITS","Your most frequently watched channels, based on your own viewing history.",mostWatched.map(c=>({...c,channel:c})),"most",user?"Watch a few channels while signed in to build your personal ranking.":"Sign in and watch channels to create your own most-watched list.")+'</div><section class="pvd-personal" id="pvd-personal"><div class="pvd-personal-head"><div><span class="pvd-kicker">YOUR CROWRULES MEMBERSHIP</span><h3>Your Personal TV</h3><p>'+(user?"Your saved programs and viewing progress, kept private to your membership.":"Sign in to save movies and episodes, resume where you left off, and build your own watchlist.")+'</p></div>'+(user?'':'<a class="pvd-signin" href="membership.html">UNLOCK MY LIST ↗</a>')+'</div>'+(user?'<section class="pvd-panel"><div class="pvd-section-head"><div><span>PICK UP WHERE YOU LEFT OFF</span><h3>Continue Watching</h3></div><small>'+resume.length+' IN PROGRESS</small></div><div class="pvd-grid">'+(resumeHtml||'<p class="pvd-empty">Your episode and movie progress will appear here as you watch while signed in.</p>')+'</div></section><div class="pvd-columns"><section class="pvd-panel"><div class="pvd-section-head"><div><span>YOUR COLLECTION</span><h3>Saved Episodes</h3></div><small>'+episodes.length+' SAVED</small></div><div class="pvd-grid">'+(episodeHtml||'<p class="pvd-empty">Save episodes from the channel pages and TV Guide.</p>')+'</div></section><section class="pvd-panel"><div class="pvd-section-head"><div><span>YOUR COLLECTION</span><h3>Saved Movies</h3></div><small>'+movies.length+' SAVED</small></div><div class="pvd-grid">'+(movieHtml||'<p class="pvd-empty">Add a movie title and optional link below.</p>')+'</div><form class="pvd-save-movie" id="pvd-save-movie"><label>Movie title<input name="title" maxlength="140" required placeholder="Enter a movie title"></label><label>Movie link (optional)<input name="url" type="url" maxlength="500" placeholder="https://…"></label><button type="submit">＋ SAVE MOVIE</button></form></section></div><div class="pvd-columns"><section class="pvd-panel"><div class="pvd-section-head"><div><span>YOUR COLLECTION</span><h3>My Channels</h3></div><small>'+favoriteShows.length+' SAVED</small></div><div class="pvd-grid">'+(showHtml||'<p class="pvd-empty">Save channels you want to revisit.</p>')+'</div></section><section class="pvd-panel"><div class="pvd-section-head"><div><span>YOUR NETWORK ACTIVITY</span><h3>Recently Watched</h3></div><small>'+recentChannels.length+' CHANNELS</small></div><div class="pvd-grid">'+(recentHtml||'<p class="pvd-empty">Your recent channel history appears here.</p>')+'</div></section></div><section class="pvd-panel pvd-recommendations"><div class="pvd-section-head"><div><span>NETWORK-WIDE DISCOVERY</span><h3>Recommended for You</h3><p>'+(genres.length?"Ranked around your recent genres: "+esc(genres.slice(0,4).join(", "))+".":"Recommendations adapt as you watch across the network.")+'</p></div></div><div class="pvd-grid">'+(recHtml||'<p class="pvd-empty">Explore more channels as the network grows.</p>')+'</div></section>':'<div class="pvd-locked"><span>✦</span><div><b>Your own streaming dashboard is waiting.</b><small>Free membership unlocks Continue Watching, Saved Episodes, Saved Movies, My Channels and personal recommendations.</small></div></div>')+'</section><div class="pvd-footnote">CrowRules TV is free to watch. Personal watchlists and viewing history are visible only to the signed-in member.</div>';
  el.querySelectorAll("[data-pvd-remove]").forEach(btn=>btn.addEventListener("click",async()=>{btn.disabled=true;const r=await client.from("membership_favorites").delete().eq("id",btn.dataset.pvdRemove).eq("user_id",user.id);if(r.error){btn.disabled=false;alert(r.error.message);return;}load();}));
  el.querySelectorAll("[data-pvd-save-channel]").forEach(btn=>btn.addEventListener("click",async()=>{const c=channelById(btn.dataset.pvdSaveChannel);if(!c)return;btn.disabled=true;try{await saveFavorite("show",c.id,c.name);btn.textContent="✓ SAVED";}catch(e){btn.disabled=false;alert(e.message);}}));
  el.querySelector("#pvd-save-movie")?.addEventListener("submit",async e=>{e.preventDefault();const fd=new FormData(e.currentTarget),title=String(fd.get("title")||"").trim(),url=String(fd.get("url")||"").trim();if(!title)return;let key="movie:"+title.toLowerCase().replace(/[^a-z0-9]+/g,"-");if(url){const safe=safeUrl(url);if(!safe){alert("Please enter a valid http or https movie link.");return;}const match=safe.match(/(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?v=|embed\/|shorts\/))([A-Za-z0-9_-]{11})/i);key=match?"movie:"+match[1]+"|"+(channels()[0]?.id||"tacoma-nights"):"movie:url:"+encodeURIComponent(safe);}try{await saveFavorite("movie",key,title);load();}catch(err){alert(err.message);}});
 }catch(err){console.warn("[CrowRules TV] Personalized dashboard:",err);el.innerHTML='<div class="pvd-error">The dashboard is temporarily unavailable. Public network discovery remains available on the homepage.</div>';}
 finally{busy=false;}
}
function attachSaveButtons(){
 document.addEventListener("click",async event=>{
  const btn=event.target.closest("[data-crtv-save-episode]");if(!btn||btn.disabled)return;
  btn.disabled=true;
  try{const key=btn.dataset.videoId+"|"+(btn.dataset.channelId||channels()[0]?.id||"tacoma-nights");await saveFavorite("episode",key,btn.dataset.title||"Episode");btn.textContent="✓ SAVED";btn.classList.add("is-saved");}
  catch(err){btn.disabled=false;alert(err.message);}
 });
}
function loadYT(){
 return new Promise((resolve,reject)=>{
  if(window.YT?.Player){resolve(window.YT);return;}
  const prev=window.onYouTubeIframeAPIReady;
  window.onYouTubeIframeAPIReady=()=>{try{prev?.();}catch(e){}resolve(window.YT);};
  if(!document.querySelector('script[data-crtv-youtube-api]')){const s=document.createElement("script");s.src="https://www.youtube.com/iframe_api";s.async=true;s.dataset.crtvYoutubeApi="1";s.onerror=()=>reject(new Error("YouTube player API failed to load"));document.head.append(s);}
 });
}
async function trackDirectEpisode(){
 if(page!=="channel"||!client)return;
 const frame=document.querySelector("#crtv-channel-iframe[data-direct-video='true']");
 if(!frame){if(activeTrackerStop){activeTrackerStop();activeTrackerStop=null;}return;}
 if(frame.dataset.progressTracking==="1")return;
 if(activeTrackerStop){activeTrackerStop();activeTrackerStop=null;}
 frame.dataset.progressTracking="1";
 try{
  const user=await userNow();if(!user)return;
  await loadYT();
  if(!document.body.contains(frame))return;
  let player=null,timer=null,lastSaved=0,disposed=false;
  const type=frame.dataset.mediaType==="movie"?"movie":"episode";
  const video=frame.dataset.video,channel=frame.dataset.channel||channels()[0]?.id||"tacoma-nights";
  const key=video+"|"+channel,title=frame.dataset.episodeTitle||"CrowRules TV video";
  const save=async()=>{if(!player||disposed)return;const current=Number(player.getCurrentTime?.()||0),duration=Number(player.getDuration?.()||0);if(current<1||current-lastSaved<8)return;lastSaved=current;try{await persistProgress(user,type,key,title,current,duration);}catch(e){console.warn("CrowRules TV playback progress:",e.message);}};
  const poll=async()=>{if(disposed)return;await save();timer=setTimeout(poll,12000);};
  player=new YT.Player(frame,{events:{onReady:()=>{poll();},onStateChange:e=>{if(e.data===YT.PlayerState.PAUSED||e.data===YT.PlayerState.ENDED)save();}}});
  const close=()=>{if(timer)clearTimeout(timer);save();disposed=true;if(activeTrackerStop===close)activeTrackerStop=null;};
  activeTrackerStop=close;
  window.addEventListener("pagehide",close,{once:true});
 }catch(err){console.warn("[CrowRules TV] Episode progress tracking unavailable:",err);}
}
function boot(){
 attachSaveButtons();
 if(page==="home"){load();const mo=new MutationObserver(()=>{if(root.querySelector(".neo-hero, .pluto-hero")&&!root.querySelector("#crtv-personal-viewer"))load();});mo.observe(root,{childList:true,subtree:true});window.addEventListener("focus",load);if(client?.auth?.onAuthStateChange)client.auth.onAuthStateChange(()=>load());}
 if(page==="channel"){trackDirectEpisode();const mo=new MutationObserver(()=>trackDirectEpisode());if(root)mo.observe(root,{childList:true,subtree:true});if(client?.auth?.onAuthStateChange)client.auth.onAuthStateChange(()=>{if(activeTrackerStop){activeTrackerStop();activeTrackerStop=null;}const frame=document.querySelector("#crtv-channel-iframe[data-direct-video='true']");if(frame)delete frame.dataset.progressTracking;trackDirectEpisode();});}
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",boot,{once:true});else boot();
})();