/* CrowRules TV — Channel Experience 5.2: Smart Streaming Intelligence */
(()=>{"use strict";
if(document.body.dataset.page!=="home")return;
const $=s=>document.querySelector(s),esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const db=()=>window.crtvGetSupabaseClient?.()||null, catalog=()=>window.CR_TV||{channels:[],programs:[],schedule:[]};
const channelOf=id=>catalog().channels.find(c=>String(c.id)===String(id));
const validVideo=id=>/^[A-Za-z0-9_-]{11}$/.test(String(id||""));
const watch=(p,c)=>p.video_id&&validVideo(p.video_id)&&c?"channel.html?id="+encodeURIComponent(c.id)+"&video="+encodeURIComponent(p.video_id)+"&title="+encodeURIComponent(p.title||"Episode"):(c?"channel.html?id="+encodeURIComponent(c.id):"live.html");
const art=(p,c)=>p.video_id&&validVideo(p.video_id)?"https://i.ytimg.com/vi/"+encodeURIComponent(p.video_id)+"/mqdefault.jpg":p.art||p.image||p.artwork_url||c?.art||"";
const card=(p,c,label)=>'<a class="crtv52-item" href="'+esc(watch(p,c))+'"><span class="crtv52-thumb">'+(art(p,c)?'<img loading="lazy" src="'+esc(art(p,c))+'" alt="">':'✦')+'</span><span class="crtv52-copy"><b>'+esc(p.title||p.name||c?.name||"CrowRules TV")+'</b><small>'+esc(label||c?.name||p.genre||"Network pick")+'</small></span><span class="crtv52-play">▶</span></a>';
const daySeed=()=>new Date().toISOString().slice(0,10);
function rankDaily(items,genreScores){const seed=daySeed().replace(/-/g,"");return items.map((p,i)=>{const c=channelOf(p.channel_id||p.channelId),g=p.genre||c?.genre||"";const score=(genreScores[g]||0)*5+(p.is_featured?3:0)+(p.video_id?2:0)+((i*17+Number(seed.slice(-2)))%11)/20;return {...p,_c:c,_score:score};}).filter(x=>x._c).sort((a,b)=>b._score-a._score);}
function render(host,user,history){
 const data=catalog(),channels=data.channels||[],schedule=(data.schedule||[]).filter(p=>p.video_id&&p.is_published!==false),programs=(data.programs||[]).filter(p=>p.video_id||p.playlistId||p.playlist_id);
 const genreScores={};history.forEach(x=>{let id=x.content_type==="channel"?x.content_key:String(x.content_key||"").split("|")[1];const g=channelOf(id)?.genre;if(g)genreScores[g]=(genreScores[g]||0)+1;});
 const pool=[...schedule.map(p=>({...p,channel_id:p.channel_id||p.channelId})),...programs.map(p=>({...p,channel_id:p.channel_id||p.channelId}))];
 const seen=new Set(),unique=pool.filter(p=>{const k=p.video_id||p.id||p.title;if(!k||seen.has(k))return false;seen.add(k);return true;});
 const mix=rankDaily(unique,genreScores).slice(0,5);
 const trending=[...channels.filter(c=>c.isYoutubeLive||c.isLiveOutput||c.broadcastStatus==="on_air"||c.currentProgram).map(c=>({title:c.currentProgram?.title||c.name,channel_id:c.id,_label:"LIVE CHANNEL"})),...schedule.slice().sort((a,b)=>new Date(b.starts_at||0)-new Date(a.starts_at||0)).map(p=>({...p,channel_id:p.channel_id||p.channelId,_label:"RECENTLY SCHEDULED"}))].filter((p,i,a)=>a.findIndex(x=>(x.video_id||x.channel_id)===(p.video_id||p.channel_id))===i).slice(0,5);
 const resume=history.filter(x=>["episode","movie"].includes(x.content_type)&&x.watched_seconds>0&&(!x.duration_seconds||x.watched_seconds/x.duration_seconds<.92)).slice(0,5);
 const resumeHtml=resume.map(x=>{const parts=String(x.content_key||"").split("|"),vid=parts[0].replace(/^movie:/,""),c=channelOf(parts[1]);const href=validVideo(vid)?"channel.html?id="+encodeURIComponent(c?.id||"tacoma-nights")+"&video="+encodeURIComponent(vid)+"&title="+encodeURIComponent(x.title||"Continue Watching"):"#pvd-personal";return '<a class="crtv52-item" href="'+esc(href)+'"><span class="crtv52-thumb">'+(validVideo(vid)?'<img loading="lazy" src="https://i.ytimg.com/vi/'+encodeURIComponent(vid)+'/mqdefault.jpg" alt="">':'▶')+'</span><span class="crtv52-copy"><b>'+esc(x.title||"Continue watching")+'</b><small>'+(x.duration_seconds?Math.round(x.watched_seconds/x.duration_seconds*100)+"% watched":"Resume your program")+'</small></span><span class="crtv52-play">▶</span></a>';}).join("");
 host.innerHTML='<div class="crtv52-head"><div><span class="crtv52-kicker">CROWRULES TV · INTELLIGENT DISCOVERY</span><h2>Your daily <em>viewing mix.</em></h2><p>A fresh lineup built from network programming and, when you are signed in, the genres and shows you watch. Trending reflects live channels and recent published programming — not made-up popularity scores.</p></div><span class="crtv52-status">✦ SMART STREAMING 5.2</span></div><div class="crtv52-grid"><section class="crtv52-panel"><div class="crtv52-panel-head"><b>MADE FOR YOUR DAY</b><small>DAILY MIX · '+daySeed()+'</small></div><div class="crtv52-list">'+(mix.map(p=>card(p,p._c,"Picked for your mix · "+(p.genre||p._c.genre||"Network"))).join("")||'<div class="crtv52-empty">Your daily mix will fill in as new episodes and channel programming are published.</div>')+'</div></section><section class="crtv52-panel"><div class="crtv52-panel-head"><b>TRENDING ON THE NETWORK</b><small>LIVE + RECENT</small></div><div class="crtv52-list">'+(trending.map(p=>card(p,channelOf(p.channel_id),p._label||"Recently scheduled")).join("")||'<div class="crtv52-empty">Live channels and newly scheduled episodes will appear here as programming becomes available.</div>')+'</div></section><section class="crtv52-panel"><div class="crtv52-panel-head"><b>CONTINUE WATCHING</b><small>'+ (user?"YOUR PRIVATE HISTORY":"MEMBERS ONLY")+'</small></div><div class="crtv52-list">'+(user?(resumeHtml||'<div class="crtv52-empty">Your in-progress episodes will appear here after you watch while signed in.</div>'):'<div class="crtv52-empty">Sign in with your free CrowRules TV membership to pick up where you left off on another visit.</div>')+'</div><a class="crtv52-continue" href="'+(user?'#pvd-personal':'membership.html')+'">'+(user?'OPEN MY PERSONAL TV':'SIGN IN / JOIN FREE')+' <span>↗</span></a></section></div>';
}
function dynamicFeature(){
 const hero=$(".neo-hero");if(!hero||hero.dataset.crtv52Bound)return;hero.dataset.crtv52Bound="1";
 const data=catalog(),featured=(data.channels||[]).filter(c=>c.is_featured||c.isYoutubeLive||c.isLiveOutput);
 const items=[...featured,...(data.channels||[])].filter((c,i,a)=>a.findIndex(x=>x.id===c.id)===i).slice(0,8);
 if(!items.length)return;let n=0;
 let panel=document.createElement("aside");panel.className="crtv52-hero-feature";panel.setAttribute("aria-live","polite");hero.append(panel);
 const show=()=>{const c=items[n%items.length];panel.innerHTML='<small>✦ FEATURED ON CROWRULES TV · '+String(n+1).padStart(2,"0")+'/'+String(items.length).padStart(2,"0")+'</small><b>'+esc(c.name)+'</b><a href="channel.html?id='+encodeURIComponent(c.id)+'">EXPLORE CHANNEL ↗</a>';const title=hero.querySelector("[data-home-hero-title]"),desc=hero.querySelector("[data-home-hero-description]"),label=hero.querySelector("[data-home-hero-label]");if(title)title.innerHTML='Now featuring<br><em>'+esc(c.name)+'</em>';if(desc)desc.textContent=c.description||"Discover "+c.name+" and more from the CrowRules TV network.";if(label)label.textContent="DYNAMIC NETWORK FEATURE";const artUrl=c.art||c.artwork_url;if(artUrl){const artNode=hero.querySelector("[data-home-hero-art]");if(artNode)artNode.style.backgroundImage="url('"+String(artUrl).replace(/['()\\]/g,"")+"')";}n++;};
 show();if(items.length>1&&!matchMedia("(prefers-reduced-motion: reduce)").matches)setInterval(show,12000);
}
async function init(){
 const hero=$(".neo-hero");if(!hero)return;
 dynamicFeature();
 let host=$("#crtv52-intelligence");if(!host){host=document.createElement("section");host.id="crtv52-intelligence";host.className="crtv52-shell";const quick=$("#crtv51-quickbar");(quick||hero).insertAdjacentElement("afterend",host);}
 let user=null,history=[];
 try{const client=db();if(client){const auth=await client.auth.getUser();user=auth.data?.user||null;if(user){const r=await client.from("membership_watch_history").select("content_type,content_key,title,last_watched_at,watched_seconds,duration_seconds").eq("user_id",user.id).in("content_type",["channel","episode","movie"]).order("last_watched_at",{ascending:false}).limit(100);if(!r.error)history=r.data||[];}}}catch(e){console.warn("[CrowRules TV 5.2] Personalization unavailable:",e.message);}
 render(host,user,history);
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",()=>setTimeout(init,0),{once:true});else setTimeout(init,0);
})();
