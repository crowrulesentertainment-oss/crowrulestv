(() => {
  "use strict";
  const cfg=window.CR_SUPABASE_CONFIG||{};
  const host=document.querySelector("#public-profiles-app");
  if(!host||!window.supabase?.createClient||!cfg.url||!cfg.anonKey){if(host)host.innerHTML='<section class="member-panel"><h1>Profiles unavailable</h1><p>The member directory could not connect. Please try again later.</p></section>';return;}
  const client=window.supabase.createClient(cfg.url,cfg.anonKey);
  const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const safeUrl=value=>{try{const u=new URL(value);return ["https:","http:"].includes(u.protocol)?u.href:"";}catch{return "";}};
  const initials=p=>(p.display_name||p.username||"C").trim().split(/\\s+/).slice(0,2).map(x=>x.charAt(0).toUpperCase()).join("");
  const avatar=(p,large=false)=>p.avatar_url&&safeUrl(p.avatar_url)?'<img src="'+esc(safeUrl(p.avatar_url))+'" alt="'+esc(p.display_name||p.username)+'" loading="lazy">':'<span>'+esc(initials(p))+'</span>';
  const page=document.body.dataset.page;
  const setMeta=(name,content,property=false)=>{const selector=property?'meta[property="'+name+'"]':'meta[name="'+name+'"]';let el=document.head.querySelector(selector);if(!el){el=document.createElement("meta");el.setAttribute(property?"property":"name",name);document.head.appendChild(el);}el.setAttribute("content",content);};
  const card=p=>'<a class="public-member-card" href="profile.html?username='+encodeURIComponent(p.username)+'"><div class="public-member-avatar">'+avatar(p)+'</div><div class="public-member-copy"><span class="member-kicker">CROW RULES TV MEMBER</span><h2>'+esc(p.display_name||p.username)+'</h2><small>@'+esc(p.username)+'</small>'+(p.location?'<p class="directory-location">⌖ '+esc(p.location)+'</p>':'')+(p.favorite_show?'<span class="directory-show">▶ '+esc(p.favorite_show)+'</span>':'')+(p.bio?'<p>'+esc(p.bio)+'</p>':'')+'</div><span class="public-member-arrow">↗</span></a>';
  async function start(){
    if(page==="members"){
      const {data,error}=await client.from("tv_public_member_profiles").select("id,display_name,username,bio,avatar_url,favorite_show,location").order("display_name",{ascending:true});
      if(error)throw error;
      const members=data||[];
      if(!members.length){host.innerHTML='<section class="member-panel"><h2>The member directory is getting started.</h2><p>No members have chosen to make their profiles public yet. Members can enable public visibility from their free membership dashboard.</p><a class="member-primary" href="membership.html">MANAGE YOUR PROFILE</a></section>';return;}
      host.innerHTML='<section class="directory-tools" aria-label="Member directory tools"><div class="directory-search-wrap"><label for="member-search">FIND A MEMBER</label><input id="member-search" type="search" placeholder="Search names, usernames, shows or locations…" autocomplete="off"></div><div class="directory-sort-wrap"><label for="member-sort">SORT BY</label><select id="member-sort"><option value="name">Name A–Z</option><option value="name-desc">Name Z–A</option><option value="username">Username</option></select></div><div class="directory-count" id="directory-count" aria-live="polite"></div></section><div class="public-member-grid" id="public-member-grid"></div><div class="directory-empty" id="directory-empty" hidden><h2>NO MATCHES FOUND</h2><p>Try another name, username, show or location.</p></div>';
      const search=document.getElementById("member-search"),sort=document.getElementById("member-sort"),grid=document.getElementById("public-member-grid"),count=document.getElementById("directory-count"),empty=document.getElementById("directory-empty");
      const render=()=>{
        const q=search.value.trim().toLowerCase();
        const filtered=members.filter(p=>[p.display_name,p.username,p.bio,p.favorite_show,p.location].some(v=>String(v||"").toLowerCase().includes(q)));
        filtered.sort((a,b)=>sort.value==="name-desc"?String(b.display_name||b.username).localeCompare(a.display_name||a.username):sort.value==="username"?String(a.username).localeCompare(b.username):String(a.display_name||a.username).localeCompare(b.display_name||b.username));
        grid.innerHTML=filtered.map(card).join("");
        count.textContent=filtered.length+" OF "+members.length+" PUBLIC "+(members.length===1?"MEMBER":"MEMBERS");
        empty.hidden=filtered.length!==0;
      };
      search.addEventListener("input",render);sort.addEventListener("change",render);render();
      return;
    }
    const username=new URLSearchParams(location.search).get("username")?.trim();
    if(!username){host.innerHTML='<section class="member-panel"><h1>Profile not found</h1><p>This profile link is missing a username.</p><a href="members.html">Browse the member directory</a></section>';return;}
    const {data:p,error}=await client.from("tv_public_member_profiles").select("id,display_name,username,bio,avatar_url,favorite_show,location,website,social_links,cover_url,created_at").eq("username",username).maybeSingle();
    if(error)throw error;
    if(!p){host.innerHTML='<section class="member-panel"><h1>Profile unavailable</h1><p>This member has not published a public profile, or the link may be incorrect.</p><a href="members.html">Browse public members</a></section>';return;}
    const website=safeUrl(p.website);
    const cover=safeUrl(p.cover_url);
    const joined=p.created_at?new Date(p.created_at).toLocaleDateString(undefined,{month:"long",year:"numeric"}):"";
    const social=p.social_links&&typeof p.social_links==="object"?Object.entries(p.social_links).filter(([k,v])=>safeUrl(v)).map(([k,v])=>'<a class="member-social-link" href="'+esc(safeUrl(v))+'" target="_blank" rel="noopener noreferrer">'+esc(k.replace(/[_-]/g," "))+' <span>↗</span></a>').join(""):"";
    const profileUrl=location.href;
    document.title=(p.display_name||p.username)+" · CrowRules TV Member";
    const description=(p.bio||("Meet "+(p.display_name||p.username)+", a member of the CrowRules TV community.")).replace(/\s+/g," ").slice(0,155);
    const shareImage=safeUrl(p.avatar_url);
    setMeta("description",description);setMeta("og:type","profile",true);setMeta("og:title",document.title,true);setMeta("og:description",description,true);setMeta("og:url",location.href,true);
    if(shareImage)setMeta("og:image",shareImage,true);
    setMeta("twitter:card","summary",false);setMeta("twitter:title",document.title,false);setMeta("twitter:description",description,false);if(shareImage)setMeta("twitter:image",shareImage,false);
    const coverStyle=cover?' style="background-image:linear-gradient(90deg,#080b10aa,#080b1033),url(\''+esc(cover)+'\')"':"";
    host.innerHTML='<article class="public-profile-card facebook-profile"><div class="public-profile-cover"'+coverStyle+'><div class="profile-cover-grid"></div><span class="profile-cover-label">CROWRULES TV · MEMBER SPOTLIGHT</span></div><div class="facebook-profile-heading"><div class="profile-identity-row"><div class="public-profile-avatar">'+avatar(p,true)+'</div><div class="profile-identity-copy"><span class="profile-status"><i></i> PUBLIC MEMBER PROFILE</span><h1>'+esc(p.display_name||p.username)+'</h1><div class="public-profile-handle">@'+esc(p.username)+'</div></div></div><div class="profile-heading-actions"><a class="profile-edit-link" href="membership.html">EDIT PROFILE</a><button class="profile-share-button" id="copy-profile-link" type="button">↗ SHARE PROFILE</button></div></div><nav class="profile-tabs" aria-label="Profile sections"><a class="active" href="#profile-intro">TIMELINE</a><a href="#profile-about">ABOUT</a><a href="#profile-community">COMMUNITY</a></nav><div class="profile-facebook-layout"><aside class="profile-sidebar" id="profile-intro"><section class="profile-info-panel"><h2>INTRO</h2>'+(p.bio?'<p>'+esc(p.bio)+'</p>':'<p class="profile-muted">This member has not added an introduction yet.</p>')+(p.location?'<p class="profile-info-line">⌖ '+esc(p.location)+'</p>':'')+(website?'<p class="profile-info-line">↗ <a href="'+esc(website)+'" target="_blank" rel="noopener noreferrer">Website</a></p>':'')+(joined?'<p class="profile-info-line">◷ Joined '+esc(joined)+'</p>':'')+'</section><section class="profile-info-panel"><h2>FAVORITE SHOW</h2>'+(p.favorite_show?'<p>'+esc(p.favorite_show)+'</p>':'<p class="profile-muted">Not added yet.</p>')+'</section>'+(social?'<section class="profile-info-panel"><h2>ELSEWHERE</h2><div class="public-profile-links">'+social+'</div></section>':'')+'</aside><div class="profile-main-column"><section class="profile-info-panel profile-about-panel" id="profile-about"><h2>ABOUT</h2>'+(p.bio?'<p>'+esc(p.bio)+'</p>':'<p class="profile-muted">This member has not shared a bio yet.</p>')+(p.location?'<p><strong>Location:</strong> '+esc(p.location)+'</p>':'')+(joined?'<p><strong>Member since:</strong> '+esc(joined)+'</p>':'')+'</section><section class="profile-info-panel profile-community-panel" id="profile-community"><h2>CROWRULES TV COMMUNITY</h2>'+(p.favorite_show?'<div class="public-profile-feature"><span class="profile-feature-icon">▶</span><div><small>FAVORITE SHOW</small><h2>'+esc(p.favorite_show)+'</h2></div></div>':'<p class="profile-muted">A member of the CrowRules TV community.</p>')+'</section><div class="public-profile-footer"><span>ONE COMPANY. ONE UNIVERSE.</span><a href="members.html">EXPLORE THE MEMBER DIRECTORY ↗</a></div><p class="profile-share-feedback" id="profile-share-feedback" aria-live="polite"></p></div></div></article>';
    document.getElementById("copy-profile-link")?.addEventListener("click",async()=>{
      const button=document.getElementById("copy-profile-link"),feedback=document.getElementById("profile-share-feedback");
      const shareData={title:document.title,text:description,url:profileUrl};
      try{
        if(navigator.share){await navigator.share(shareData);feedback.textContent="Thanks for sharing this member profile.";return;}
        if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(profileUrl);}
        else{const field=document.createElement("textarea");field.value=profileUrl;field.setAttribute("readonly","");field.style.position="fixed";field.style.opacity="0";document.body.appendChild(field);field.select();const copied=document.execCommand("copy");field.remove();if(!copied)throw new Error("Copy unavailable");}
        button.innerHTML="✓ LINK COPIED";feedback.textContent="Your public profile link is ready to share.";setTimeout(()=>button.innerHTML='<span>↗</span> SHARE PROFILE',2200);
      }catch(err){if(err.name!=="AbortError")feedback.textContent="Sharing was unavailable. Copy the address from your browser to share this profile.";}
    });
  }
  start().catch(err=>{host.innerHTML='<section class="member-panel"><h1>Profiles unavailable</h1><p>'+esc(err.message||"Please try again later.")+'</p></section>';});
})();