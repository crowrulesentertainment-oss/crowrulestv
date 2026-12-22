(() => {
  "use strict";
  const cfg=window.CR_SUPABASE_CONFIG||{};
  const host=document.querySelector("#public-profiles-app");
  if(!host||!window.supabase?.createClient||!cfg.url||!cfg.anonKey){if(host)host.innerHTML='<section class="member-panel"><h1>Profiles unavailable</h1><p>The member directory could not connect. Please try again later.</p></section>';return;}
  const client=window.supabase.createClient(cfg.url,cfg.anonKey);
  const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const safeUrl=value=>{try{const u=new URL(value);return ["https:","http:"].includes(u.protocol)?u.href:"";}catch{return "";}};
  const page=document.body.dataset.page;
  const card=p=>'<a class="public-member-card" href="profile.html?username='+encodeURIComponent(p.username)+'"><div class="public-member-avatar">'+(p.avatar_url?'<img src="'+esc(safeUrl(p.avatar_url))+'" alt="">':'<span>'+esc((p.display_name||p.username||"C").trim().charAt(0).toUpperCase())+'</span>')+'</div><div class="public-member-copy"><span class="member-kicker">CROW MEMBER</span><h2>'+esc(p.display_name||p.username)+'</h2><small>@'+esc(p.username)+'</small>'+(p.location?'<p>'+esc(p.location)+'</p>':'')+(p.bio?'<p>'+esc(p.bio)+'</p>':'')+'</div><span class="public-member-arrow">↗</span></a>';
  async function start(){
    if(page==="members"){
      const {data,error}=await client.from("tv_public_member_profiles").select("id,display_name,username,bio,avatar_url,favorite_show,location").order("display_name",{ascending:true});
      if(error)throw error;
      host.innerHTML=data?.length?'<div class="public-member-grid">'+data.map(card).join("")+'</div>':'<section class="member-panel"><h2>The member directory is getting started.</h2><p>No members have chosen to make their profiles public yet. Members can enable public visibility from their free membership dashboard.</p><a class="member-primary" href="membership.html">MANAGE YOUR PROFILE</a></section>';
      return;
    }
    const username=new URLSearchParams(location.search).get("username")?.trim();
    if(!username){host.innerHTML='<section class="member-panel"><h1>Profile not found</h1><p>This profile link is missing a username.</p><a href="members.html">Browse the member directory</a></section>';return;}
    const {data:p,error}=await client.from("tv_public_member_profiles").select("id,display_name,username,bio,avatar_url,favorite_show,location,website,social_links").eq("username",username).maybeSingle();
    if(error)throw error;
    if(!p){host.innerHTML='<section class="member-panel"><h1>Profile unavailable</h1><p>This member has not published a public profile, or the link may be incorrect.</p><a href="members.html">Browse public members</a></section>';return;}
    const website=safeUrl(p.website);
    const social=p.social_links&&typeof p.social_links==="object"?Object.entries(p.social_links).filter(([k,v])=>safeUrl(v)).map(([k,v])=>'<a class="member-social-link" href="'+esc(safeUrl(v))+'" target="_blank" rel="noopener">'+esc(k.replace(/[_-]/g," "))+' ↗</a>').join(""):"";
    document.title=(p.display_name||p.username)+" · CrowRules TV Member";
    host.innerHTML='<article class="public-profile-card"><div class="public-profile-cover"></div><div class="public-profile-main"><div class="public-profile-avatar">'+(p.avatar_url&&safeUrl(p.avatar_url)?'<img src="'+esc(safeUrl(p.avatar_url))+'" alt="'+esc(p.display_name||p.username)+'">':'<span>'+esc((p.display_name||p.username).trim().charAt(0).toUpperCase())+'</span>')+'</div><span class="member-kicker">CROWRULES TV · CROW MEMBER</span><h1>'+esc(p.display_name||p.username)+'</h1><div class="public-profile-handle">@'+esc(p.username)+'</div>'+(p.location?'<p class="public-profile-location">'+esc(p.location)+'</p>':'')+(p.bio?'<section class="public-profile-bio"><h2>ABOUT</h2><p>'+esc(p.bio)+'</p></section>':'')+(p.favorite_show?'<section class="public-profile-bio"><h2>FAVORITE CROWRULES TV SHOW</h2><p>'+esc(p.favorite_show)+'</p></section>':'')+((website||social)?'<div class="public-profile-links">'+(website?'<a class="member-social-link" href="'+esc(website)+'" target="_blank" rel="noopener">WEBSITE ↗</a>':"")+social+'</div>':'')+'<div class="public-profile-footer"><span>ONE COMPANY. ONE UNIVERSE.</span><a href="members.html">EXPLORE THE MEMBER DIRECTORY ↗</a></div></div></article>';
  }
  start().catch(err=>{host.innerHTML='<section class="member-panel"><h1>Profiles unavailable</h1><p>'+esc(err.message||"Please try again later.")+'</p></section>';});
})();