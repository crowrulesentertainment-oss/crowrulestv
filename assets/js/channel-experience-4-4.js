/* Channel Experience 4.4 — personalized discovery and genre preferences */
(()=>{"use strict";
const PAGE=document.body.dataset.page, PREF="crtv-viewer-genres-v44", $=s=>document.querySelector(s);
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const read=(k)=>{try{return JSON.parse(localStorage.getItem(k)||"[]")||[]}catch{return[]}};
let client=null,user=null,channels=[],programs=[],visits=[],progress=[],library=[],genres=[],loading=false,renderTimer=0;
const catalog=()=>window.CR_TV||{channels:[],programs:[]};
const norm=s=>String(s||"").trim().toLowerCase();
const channelById=id=>channels.find(c=>c.id===id)||catalog().channels.find(c=>c.id===id)||null;
const channelName=c=>c?.name||c?.id||"CrowRules TV";
const genreOf=c=>c?.genre||"Entertainment";
const genreOptions=()=>[...new Set(channels.map(genreOf).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
function loadLocal(){library=read("crtv-viewer-library-v43");progress=read("crtv-watch-progress-v42");}
async function initData(){
 client=window.crtvGetSupabaseClient?.()||null;
 if(client){try{user=(await client.auth.getUser()).data?.user||null}catch{}}
 const base=catalog();
 channels=(base.channels||[]).map(c=>({...c,id:c.id,art:c.art||c.artwork_url||"",genre:c.genre||"Entertainment"}));
 programs=(base.programs||[]).map(p=>({...p,channel_id:p.channel_id||p.channelId,video_id:p.video_id||p.videoId,created_at:p.created_at||null,art:p.image||p.art||""}));
 if(client){
  const [c,p]=await Promise.all([
   client.from("crtv_channels").select("id,name,genre,description,video_id,artwork_url,is_active,is_featured,sort_order").eq("is_active",true).order("sort_order"),
   client.from("crtv_programs").select("id,channel_id,title,description,starts_at,ends_at,is_published,is_featured,video_id,duration_seconds,created_at").eq("is_published",true).order("created_at",{ascending:false}).limit(80)
  ]);
  if(!c.error&&c.data?.length){channels=c.data.map(x=>({...x,art:x.artwork_url||""}));}
  if(!p.error&&p.data?.length){programs=p.data.map(x=>({...x,art:""}));}
  if(user){
   const [pref,v,w,l]=await Promise.all([
    client.from("crtv_viewer_preferences").select("preferred_genres").eq("user_id",user.id).maybeSingle(),
    client.from("crtv_member_channel_visits").select("channel_id,visited_at").order("visited_at",{ascending:false}).limit(100),
    client.from("crtv_watch_progress").select("video_id,channel_id,episode_title,position_seconds,duration_seconds,completed,updated_at").order("updated_at",{ascending:false}).limit(50),
    client.from("crtv_viewer_library").select("item_type,item_id,channel_id,title,thumbnail_url,saved_at").order("saved_at",{ascending:false}).limit(100)
   ]);
   if(!pref.error&&pref.data?.preferred_genres)genres=pref.data.preferred_genres;
   if(!v.error)visits=v.data||[];
   if(!w.error)progress=w.data||[];
   if(!l.error)library=l.data||[];
  }
 }
 if(!genres.length){genres=read(PREF);}
 loadLocal();
 if(user&&client&&library.length===0)library=read("crtv-viewer-library-v43");
}
function uniquePrograms(list){const seen=new Set();return list.filter(p=>{const id=p.video_id||p.id||p.title;if(!id||seen.has(id))return false;seen.add(id);return true;});}
function card(p,label){
 const c=channelById(p.channel_id||p.channelId),video=p.video_id||p.videoId;
 const href=video?"channel.html?id="+encodeURIComponent(c?.id||p.channel_id||"")+"&video="+encodeURIComponent(video)+"&title="+encodeURIComponent(p.title||"Episode"):"channel.html?id="+encodeURIComponent(c?.id||p.channel_id||"");
 const image=p.art||p.artwork_url||(video?"https://i.ytimg.com/vi/"+encodeURIComponent(video)+"/mqdefault.jpg":c?.art||"");
 return '<article class="crtv44-card"><a href="'+href+'"><div class="crtv44-art">'+(image?'<img src="'+esc(image)+'" alt="" loading="lazy">':'<span>CR</span>')+'<small>'+esc(label||c?.name||"CROWRULES TV")+'</small></div><div class="crtv44-card-copy"><b>'+esc(p.title||c?.name||"Explore")+'</b><span>'+esc(c?.name||p.type||"Network programming")+'</span><em>WATCH NOW ↗</em></div></a></article>';
}
function shelf(id,title,kicker,desc,list,tag){
 if(!list.length)return "";
 return '<section class="crtv44-shelf" id="'+id+'"><header><div><small>'+esc(kicker)+'</small><h2>'+title+'</h2><p>'+esc(desc)+'</p></div><span>'+esc(tag||"")+'</span></header><div class="crtv44-row">'+list.slice(0,8).map(p=>card(p)).join("")+'</div></section>';
}
function scoreChannels(){
 const scores=new Map();
 const add=(id,n)=>{if(id)scores.set(id,(scores.get(id)||0)+n);};
 visits.forEach(v=>add(v.channel_id,2));
 progress.forEach(p=>add(p.channel_id,Math.max(1,p.completed?4:Math.min(3,(p.position_seconds||0)>30?2:1))));
 library.forEach(x=>add(x.channel_id,2));
 read("crtv-favorites").forEach(id=>add(id,3));
 return [...scores.entries()].sort((a,b)=>b[1]-a[1]).map(([id])=>channelById(id)).filter(Boolean);
}
function recommendationPrograms(){
 const watched=new Set(progress.map(p=>p.video_id).filter(Boolean));
 const saved=new Set(library.filter(x=>x.item_type==="episode").map(x=>x.item_id));
 const preferred=new Set(genres.map(norm));
 const ranked=programs.map(p=>{const c=channelById(p.channel_id||p.channelId);let score=0;if(preferred.has(norm(genreOf(c))))score+=5;if(c?.is_featured||p.is_featured)score+=2;if((visits.some(v=>v.channel_id===c?.id)||progress.some(v=>v.channel_id===c?.id)))score+=1;return {...p,channel_id:c?.id||p.channel_id||p.channelId,_score:score};}).filter(p=>channelById(p.channel_id||p.channelId)&&!watched.has(p.video_id||p.videoId)&&!saved.has(p.video_id||p.videoId)).sort((a,b)=>b._score-a._score);
 return uniquePrograms(ranked);
}
function render(){
 if(PAGE!=="home")return;
 const status=$(".neo-status-strip");if(!status)return;
 let host=$("#crtv44-discovery");
 if(!host){host=document.createElement("section");host.id="crtv44-discovery";host.className="crtv44-discovery";const anchor=$("#crtv43-library")||$("#crtv42-continue")||status;anchor.after(host);}
 const allGenres=genreOptions(),top=scoreChannels(),rec=recommendationPrograms();
 const recent=uniquePrograms(programs.filter(p=>channelById(p.channel_id||p.channelId)&&p.created_at).sort((a,b)=>new Date(b.created_at)-new Date(a.created_at))).slice(0,8);
 const because=top.length?uniquePrograms(programs.filter(p=>{const c=channelById(p.channel_id||p.channelId);return c&&norm(genreOf(c))===norm(genreOf(top[0]))&&!top.some(t=>t.id===c.id); })): [];
 const trending=top.slice(0,8).map(c=>({channel_id:c.id,title:c.name,art:c.art||c.artwork_url,description:c.description}));
 const genreChips=allGenres.map(g=>'<button type="button" data-genre="'+esc(g)+'" class="'+(genres.some(x=>norm(x)===norm(g))?"active":"")+'" aria-pressed="'+genres.some(x=>norm(x)===norm(g))+'">'+esc(g)+'</button>').join("");
 host.innerHTML='<div class="crtv44-heading"><div><small>CHANNEL EXPERIENCE 4.4 · SMART DISCOVERY</small><h2>Your next <em>favorite.</em></h2><p>'+(user?"A living guide shaped by your viewing activity and interests.":"Explore the network and choose genres to shape your recommendations.")+'</p></div><span class="crtv44-member">'+(user?"PERSONALIZED MEMBER VIEW":"GUEST DISCOVERY")+'</span></div><section class="crtv44-preferences"><div><small>YOUR INTERESTS</small><b>Choose the genres you want to see more often</b><p>Pick as many as you like. Your selections guide recommendations.</p></div><div class="crtv44-chips">'+(genreChips||'<span>Genres will appear as channels are added.</span>')+'</div><button type="button" id="crtv44-clear">RESET</button></section>'+
 shelf("crtv44-because","Because you watched <em>"+esc(top[0]?channelName(top[0]):"CrowRules TV")+"</em>","PICKED FROM YOUR HISTORY","More programming connected to channels and genres you already enjoy.",because,"MATCHED FOR YOU")+
 shelf("crtv44-recommended","Recommended <em>for you.</em>","YOUR PERSONALIZED MIX","A blend of your preferred genres, featured programming and channels you explore.",rec,"SMART PICKS")+
 shelf("crtv44-trending","Trending <em>with you.</em>","YOUR VIEWING MOMENTUM","Channels gaining the most interest in your own recent viewing, saves and exploration.",trending,"YOUR ACTIVITY")+
 shelf("crtv44-recent","Recently added <em>programming.</em>","FRESH FROM THE NETWORK","The latest published programs added to the CrowRules TV guide.",recent,"NEWEST FIRST")+
 (top.length?"":'<div class="crtv44-empty">Your personalized trends will take shape as you watch, save and explore channels.</div>');
 host.querySelectorAll("[data-genre]").forEach(b=>b.addEventListener("click",()=>{const g=b.dataset.genre;genres=genres.some(x=>norm(x)===norm(g))?genres.filter(x=>norm(x)!==norm(g)):[...genres,g];persistGenres();render();}));
 $("#crtv44-clear")?.addEventListener("click",()=>{genres=[];persistGenres();render();});
}
async function persistGenres(){localStorage.setItem(PREF,JSON.stringify(genres));if(user&&client){const {error}=await client.from("crtv_viewer_preferences").upsert({user_id:user.id,preferred_genres:genres,updated_at:new Date().toISOString()},{onConflict:"user_id"});if(error)console.warn("[CrowRules TV] Genre preference sync:",error.message);}}
function scheduleRender(){clearTimeout(renderTimer);renderTimer=setTimeout(render,160);}
async function start(){if(loading)return;loading=true;await initData();render();loading=false;}
if(PAGE==="home"){if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",start,{once:true});else start();const app=$("#app");if(app&&"MutationObserver"in window)new MutationObserver(scheduleRender).observe(app,{childList:true,subtree:true});window.addEventListener("storage",e=>{if(["crtv-viewer-library-v43","crtv-watch-progress-v42","crtv-favorites",PREF].includes(e.key)){loadLocal();scheduleRender();}});}
})();