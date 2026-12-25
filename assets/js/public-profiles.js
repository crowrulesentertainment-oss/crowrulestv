(() => {
  "use strict";
  const cfg=window.CR_SUPABASE_CONFIG||{};
  const host=document.querySelector("#public-profiles-app");
  if(!host||!window.supabase?.createClient||!cfg.url||!cfg.anonKey){if(host)host.innerHTML='<section class="member-panel"><h1>Profiles unavailable</h1><p>The member directory could not connect. Please try again later.</p></section>';return;}
  const client=window.crtvGetSupabaseClient?.();
  if(!client){host.innerHTML='<section class="member-panel"><h1>Profiles unavailable</h1><p>Supabase could not initialize. Please refresh and try again.</p></section>';return;}
  const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const safeUrl=value=>{try{const u=new URL(value);return ["https:","http:"].includes(u.protocol)?u.href:"";}catch{return "";}};
  const initials=p=>(p.display_name||p.username||"C").trim().split(/\\s+/).slice(0,2).map(x=>x.charAt(0).toUpperCase()).join("");
  const avatar=(p,large=false)=>p.avatar_url&&safeUrl(p.avatar_url)?'<img src="'+esc(safeUrl(p.avatar_url))+'" alt="'+esc(p.display_name||p.username)+'" loading="lazy">':'<span>'+esc(initials(p))+'</span>';
  const page=document.body.dataset.page;
  const setMeta=(name,content,property=false)=>{const selector=property?'meta[property="'+name+'"]':'meta[name="'+name+'"]';let el=document.head.querySelector(selector);if(!el){el=document.createElement("meta");el.setAttribute(property?"property":"name",name);document.head.appendChild(el);}el.setAttribute("content",content);};
  const card=p=>'<a class="public-member-card" href="profile.html?username='+encodeURIComponent(p.username)+'"><div class="public-member-avatar">'+avatar(p)+'</div><div class="public-member-copy"><span class="member-kicker">CROW RULES TV MEMBER</span><h2>'+esc(p.display_name||p.username)+'</h2><small>@'+esc(p.username)+'</small>'+(p.location?'<p class="directory-location">⌖ '+esc(p.location)+'</p>':'')+(p.favorite_show?'<span class="directory-show">▶ '+esc(p.favorite_show)+'</span>':'')+(p.bio?'<p>'+esc(p.bio)+'</p>':'')+'</div><span class="public-member-arrow">↗</span></a>';

  async function initMemberTimeline({client,profile,host,esc,safeUrl,avatar}){
    const fmt=date=>{const d=new Date(date);return Number.isNaN(d.getTime())?"":d.toLocaleString(undefined,{month:"short",day:"numeric",year:"numeric",hour:"numeric",minute:"2-digit"});};
    const {data:{user}}=await client.auth.getUser();
    let active=false;
    if(user){const {data:subs}=await client.from("membership_subscriptions").select("id").eq("user_id",user.id).eq("site_key","tv").in("status",["active","trialing"]).limit(1);active=!!subs?.length;}
    const composer=active?'<form class="timeline-composer" id="timeline-post-form"><div class="timeline-composer-top"><div class="timeline-self-avatar">'+avatar(profile)+'</div><label class="timeline-composer-input"><span>Share something with the CrowRules TV community…</span><textarea name="body" maxlength="3000" rows="3" placeholder="What’s on your mind?" aria-label="Write a post"></textarea></label></div><div class="timeline-composer-actions"><label class="timeline-photo-picker">＋ PHOTO<input type="file" name="photo" accept="image/jpeg,image/png,image/webp,image/gif"></label><span class="timeline-photo-name" id="timeline-photo-name">Images up to 8 MB</span><button type="submit" class="timeline-post-button">POST</button></div><p class="timeline-feedback" id="timeline-composer-feedback" aria-live="polite"></p></form>':user?'<div class="timeline-signin-note">An active CrowRules TV membership is required to post, comment, and like.</div>':'<div class="timeline-signin-note"><a href="membership.html">Sign in or join free</a> to post, comment, and like in the community.</div>';
    host.innerHTML='<div class="timeline-feed-intro">Posts shared by this member with the CrowRules TV community.</div>'+composer+'<div class="timeline-post-list" id="timeline-post-list"><div class="timeline-loading">Loading posts…</div></div>';
    const list=host.querySelector("#timeline-post-list");
    const feedback=host.querySelector("#timeline-composer-feedback");
    const render=async()=>{
      const {data:posts,error}=await client.from("tv_member_posts").select("id,user_id,body,image_url,created_at").eq("user_id",profile.id).order("created_at",{ascending:false}).limit(40);
      if(error){list.innerHTML='<p class="timeline-empty">The member timeline could not be loaded right now.</p>';return;}
      if(!posts?.length){list.innerHTML='<div class="timeline-empty"><strong>No posts yet.</strong><span>When this member shares an update, it will appear here.</span></div>';return;}
      const ids=posts.map(x=>x.id);
      const [{data:comments},{data:likes}]=await Promise.all([
        client.from("tv_member_comments").select("id,post_id,user_id,body,created_at").in("post_id",ids).order("created_at",{ascending:true}),
        client.from("tv_member_post_likes").select("id,post_id,user_id").in("post_id",ids)
      ]);
      const commentMap={},likeMap={};
      (comments||[]).forEach(c=>(commentMap[c.post_id]??=[]).push(c));
      (likes||[]).forEach(l=>(likeMap[l.post_id]??=[]).push(l));
      list.innerHTML=posts.map(post=>{
        const postComments=commentMap[post.id]||[],postLikes=likeMap[post.id]||[],liked=!!user&&postLikes.some(l=>l.user_id===user.id),image=safeUrl(post.image_url);
        return '<article class="timeline-post" data-post-id="'+esc(post.id)+'"><header class="timeline-post-head"><div class="timeline-post-avatar">'+avatar(profile)+'</div><div class="timeline-post-author"><strong>'+esc(profile.display_name||profile.username)+'</strong><span>@'+esc(profile.username)+' · '+esc(fmt(post.created_at))+'</span></div>'+(user&&post.user_id===user.id?'<button class="timeline-delete-post" type="button" data-delete-post="'+esc(post.id)+'" aria-label="Delete post">DELETE</button>':'')+'</header><div class="timeline-post-body">'+(post.body?'<p>'+esc(post.body).replace(/\n/g,"<br>")+'</p>':'')+(image?'<a class="timeline-post-image-link" href="'+esc(image)+'" target="_blank" rel="noopener"><img class="timeline-post-image" src="'+esc(image)+'" alt="Photo shared by '+esc(profile.display_name||profile.username)+'" loading="lazy"></a>':'')+'</div><div class="timeline-post-stats"><span>'+postLikes.length+' '+(postLikes.length===1?'like':'likes')+'</span><span>'+postComments.length+' '+(postComments.length===1?'comment':'comments')+'</span></div><div class="timeline-post-actions">'+(active?'<button type="button" data-like-post="'+esc(post.id)+'" class="'+(liked?'is-liked':'')+'">'+(liked?'♥ LIKED':'♡ LIKE')+'</button>':'<span>♡ '+postLikes.length+'</span>')+'<a href="#comment-'+esc(post.id)+'">COMMENT</a></div><div class="timeline-comments" id="comment-'+esc(post.id)+'">'+postComments.map(c=>'<div class="timeline-comment"><div class="timeline-comment-avatar">'+(user&&c.user_id===user.id?'YOU':'C')+'</div><div class="timeline-comment-content"><strong>'+(user&&c.user_id===user.id?'You':'CROW member')+'</strong><p>'+esc(c.body)+'</p><small>'+esc(fmt(c.created_at))+'</small></div>'+(user&&c.user_id===user.id?'<button type="button" data-delete-comment="'+esc(c.id)+'" aria-label="Delete comment">×</button>':'')+'</div>').join("")+'</div>'+(active?'<form class="timeline-comment-form" data-comment-form="'+esc(post.id)+'"><input name="comment" maxlength="1200" required placeholder="Write a comment…" aria-label="Write a comment"><button type="submit">SEND</button></form>':'')+'</article>';
      }).join("");
    };
    await render();
    host.querySelector("#timeline-post-form")?.addEventListener("submit",async e=>{
      e.preventDefault();const form=e.currentTarget,button=form.querySelector("button[type=submit]"),fd=new FormData(form),body=String(fd.get("body")||"").trim(),file=fd.get("photo");
      if(!body&&!file?.size){feedback.textContent="Write a post or choose a photo first.";return;}
      if(file?.size>8*1024*1024){feedback.textContent="Choose an image smaller than 8 MB.";return;}
      button.disabled=true;feedback.textContent="Publishing…";
      try{
        let image_url=null;
        if(file?.size){
          if(!["image/jpeg","image/png","image/webp","image/gif"].includes(file.type))throw new Error("Choose a JPG, PNG, WebP or GIF image.");
          const ext=({ "image/jpeg":"jpg","image/png":"png","image/webp":"webp","image/gif":"gif"})[file.type],path=user.id+"/"+crypto.randomUUID()+"."+ext;
          const {error:uploadError}=await client.storage.from("tv-member-posts").upload(path,file,{contentType:file.type,upsert:false});
          if(uploadError)throw uploadError;
          image_url=client.storage.from("tv-member-posts").getPublicUrl(path).data.publicUrl;
        }
        const {error}=await client.from("tv_member_posts").insert({user_id:user.id,body,image_url});
        if(error)throw error;
        form.reset();host.querySelector("#timeline-photo-name").textContent="Images up to 8 MB";feedback.textContent="Your post is live.";await render();
      }catch(err){feedback.textContent=err.message||"Your post could not be published.";}
      finally{button.disabled=false;}
    });
    host.querySelector("#timeline-post-form input[type=file]")?.addEventListener("change",e=>{host.querySelector("#timeline-photo-name").textContent=e.target.files?.[0]?.name||"Images up to 8 MB";});
    host.addEventListener("submit",async e=>{
      const form=e.target.closest("[data-comment-form]");if(!form)return;e.preventDefault();
      const button=form.querySelector("button"),body=String(new FormData(form).get("comment")||"").trim();if(!body)return;button.disabled=true;
      const {error}=await client.from("tv_member_comments").insert({post_id:form.dataset.commentForm,user_id:user.id,body});
      if(error){button.disabled=false;form.querySelector("input").placeholder=error.message;return;}await render();
    });
    host.addEventListener("click",async e=>{
      const like=e.target.closest("[data-like-post]");if(like){like.disabled=true;const post_id=like.dataset.likePost,existing=(await client.from("tv_member_post_likes").select("id").eq("post_id",post_id).eq("user_id",user.id).maybeSingle()).data;
        const result=existing?await client.from("tv_member_post_likes").delete().eq("id",existing.id):await client.from("tv_member_post_likes").insert({post_id,user_id:user.id});
        if(result.error)like.disabled=false;else await render();return;}
      const del=e.target.closest("[data-delete-post]");if(del&&confirm("Delete this post and its comments and likes?")){const {error}=await client.from("tv_member_posts").delete().eq("id",del.dataset.deletePost).eq("user_id",user.id);if(!error)await render();return;}
      const dc=e.target.closest("[data-delete-comment]");if(dc&&confirm("Delete your comment?")){const {error}=await client.from("tv_member_comments").delete().eq("id",dc.dataset.deleteComment).eq("user_id",user.id);if(!error)await render();}
    });
  }

  async function initMemberConnections({client,profile,host}){
    const {data:{user}}=await client.auth.getUser();
    if(!user){host.innerHTML="<p class=\"connection-self-note\"><a href=\"membership.html\">Sign in</a> to connect with members.</p>";return;}
    if(user.id===profile.id){
      const {data:requests,error}=await client.from("tv_member_friendships").select("id,requester_id,created_at").eq("recipient_id",user.id).eq("status","pending").order("created_at",{ascending:false});
      if(error){host.innerHTML="<p class=\"connection-self-note\">Friend requests could not be loaded.</p>";return;}
      const ids=(requests||[]).map(r=>r.requester_id);
      const {data:profiles}=ids.length?await client.from("tv_public_member_profiles").select("id,display_name,username,avatar_url").in("id",ids):{data:[]};
      const byId=Object.fromEntries((profiles||[]).map(p=>[p.id,p]));
      const requestRows=(requests||[]).map(r=>{
        const p=byId[r.requester_id];if(!p)return "";
        const photo=p.avatar_url&&safeUrl(p.avatar_url)?'<img src="'+esc(safeUrl(p.avatar_url))+'" alt="">':'<span class="connection-request-avatar">C</span>';
        return '<div class="connection-request-row"><a href="profile.html?username='+encodeURIComponent(p.username)+'">'+photo+'<span>'+esc(p.display_name||p.username)+' <small>@'+esc(p.username)+'</small></span></a><button type="button" data-incoming-action="accept" data-request-id="'+esc(r.id)+'">ACCEPT</button><button type="button" data-incoming-action="decline" data-request-id="'+esc(r.id)+'">DECLINE</button></div>';
      }).join("");
      host.innerHTML=requests?.length?'<div class="connection-request-list"><strong class="connection-request-title">FRIEND REQUESTS</strong>'+requestRows+'</div>':'<p class="connection-self-note">No pending friend requests. Your connections will appear here as members connect with you.</p>';
      host.addEventListener("click",async e=>{const button=e.target.closest("[data-incoming-action]");if(!button)return;button.disabled=true;const status=button.dataset.incomingAction==="accept"?"accepted":"declined";const {error:updateError}=await client.from("tv_member_friendships").update({status,updated_at:new Date().toISOString()}).eq("id",button.dataset.requestId).eq("recipient_id",user.id);if(updateError){button.disabled=false;return;}button.closest(".connection-request-row").remove();if(!host.querySelector(".connection-request-row"))host.innerHTML='<p class="connection-self-note">No pending friend requests. Your connections will appear here as members connect with you.</p>';});
      return;
    }
    const {data:subs}=await client.from("membership_subscriptions").select("id").eq("user_id",user.id).eq("site_key","tv").in("status",["active","trialing"]).limit(1);
    if(!subs?.length){host.innerHTML="<p class=\"connection-self-note\"><a href=\"membership.html\">Sign in with an active CrowRules TV membership</a> to add friends and follow members.</p>";return;}
    const [fr,fo,fc]=await Promise.all([
      client.from("tv_member_friendships").select("id,requester_id,recipient_id,status").or("and(requester_id.eq."+user.id+",recipient_id.eq."+profile.id+"),and(requester_id.eq."+profile.id+",recipient_id.eq."+user.id+")").limit(1).maybeSingle(),
      client.from("tv_member_follows").select("id").eq("follower_id",user.id).eq("followed_id",profile.id).maybeSingle(),
      client.from("tv_member_follows").select("id",{count:"exact",head:true}).eq("followed_id",profile.id)
    ]);
    if(fr.error||fo.error){host.innerHTML="<p class=\"connection-self-note\">Community connections are temporarily unavailable.</p>";return;}
    let friendship=fr.data||null,following=!!fo.data;
    const count=fc.count||0;
    const render=()=>{
      let friendHtml="<button type=\"button\" class=\"connection-button connection-primary\" data-friend-action=\"request\">＋ ADD FRIEND</button>";
      if(friendship?.status==="accepted")friendHtml="<button type=\"button\" class=\"connection-button connection-success\" disabled>✓ FRIENDS</button><button type=\"button\" class=\"connection-text-button\" data-friend-action=\"remove\">UNFRIEND</button>";
      else if(friendship?.status==="pending"&&friendship.requester_id===user.id)friendHtml="<button type=\"button\" class=\"connection-button\" disabled>REQUEST SENT</button><button type=\"button\" class=\"connection-text-button\" data-friend-action=\"remove\">CANCEL REQUEST</button>";
      else if(friendship?.status==="pending")friendHtml="<button type=\"button\" class=\"connection-button connection-primary\" data-friend-action=\"accept\">ACCEPT REQUEST</button><button type=\"button\" class=\"connection-text-button\" data-friend-action=\"decline\">DECLINE</button>";
      host.innerHTML="<div class=\"member-connection-actions\">"+friendHtml+"<button type=\"button\" class=\"connection-button "+(following?"connection-following":"connection-follow")+"\" data-follow-action>"+(following?"✓ FOLLOWING":"＋ FOLLOW")+"</button></div><div class=\"member-connection-stats\"><strong>"+count+"</strong> FOLLOWERS <span>·</span> <span>Connect with this member on CrowRules TV</span></div><p class=\"connection-feedback\" aria-live=\"polite\" id=\"connection-feedback\"></p>";
    };
    render();
    host.addEventListener("click",async e=>{
      const friend=e.target.closest("[data-friend-action]"),follow=e.target.closest("[data-follow-action]"),feedback=host.querySelector("#connection-feedback");
      if(friend){
        friend.disabled=true;const action=friend.dataset.friendAction;let result;
        if(action==="request")result=friendship?.status==="declined"?await client.from("tv_member_friendships").update({status:"pending",updated_at:new Date().toISOString()}).eq("id",friendship.id).eq("requester_id",user.id):await client.from("tv_member_friendships").insert({requester_id:user.id,recipient_id:profile.id,status:"pending"});
        if(action==="accept")result=await client.from("tv_member_friendships").update({status:"accepted",updated_at:new Date().toISOString()}).eq("id",friendship.id).eq("recipient_id",user.id);
        if(action==="decline")result=await client.from("tv_member_friendships").update({status:"declined",updated_at:new Date().toISOString()}).eq("id",friendship.id).eq("recipient_id",user.id);
        if(action==="remove")result=await client.from("tv_member_friendships").delete().eq("id",friendship.id);
        if(result?.error){feedback.textContent=result.error.message||"That action could not be completed.";friend.disabled=false;return;}
        const next=await client.from("tv_member_friendships").select("id,requester_id,recipient_id,status").or("and(requester_id.eq."+user.id+",recipient_id.eq."+profile.id+"),and(requester_id.eq."+profile.id+",recipient_id.eq."+user.id+")").limit(1).maybeSingle();
        friendship=next.data||null;render();host.querySelector("#connection-feedback").textContent=action==="request"?"Friend request sent.":action==="accept"?"You are now friends.":action==="decline"?"Friend request declined.":"Connection updated.";return;
      }
      if(follow){
        follow.disabled=true;
        const result=following?await client.from("tv_member_follows").delete().eq("follower_id",user.id).eq("followed_id",profile.id):await client.from("tv_member_follows").insert({follower_id:user.id,followed_id:profile.id});
        if(result.error){feedback.textContent=result.error.message||"Follow could not be updated.";follow.disabled=false;return;}
        following=!following;const n=await client.from("tv_member_follows").select("id",{count:"exact",head:true}).eq("followed_id",profile.id);
        host.querySelector(".member-connection-stats").innerHTML="<strong>"+(n.count||0)+"</strong> FOLLOWERS <span>·</span> <span>Connect with this member on CrowRules TV</span>";
        follow.textContent=following?"✓ FOLLOWING":"＋ FOLLOW";follow.classList.toggle("connection-following",following);follow.classList.toggle("connection-follow",!following);follow.disabled=false;
      }
    });
  }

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
    const [{data:crowpass},{data:levelInfo}]=await Promise.all([
      client.from("tv_public_member_crowpass").select("crowpass_points,badges").eq("username",username).maybeSingle(),
      client.from("crtv_crowpass_public_leaderboard").select("level_name").eq("username",username).maybeSingle()
    ]);
    const publicBadges=Array.isArray(crowpass?.badges)?crowpass.badges:[];
    const crowpassPanel='<section class="profile-info-panel"><h2>CROWPASS RECOGNITION</h2><div class="public-profile-links"><strong>'+Number(crowpass?.crowpass_points||0)+' POINTS · '+esc(levelInfo?.level_name||"Hatchling")+'</strong></div>'+(publicBadges.length?'<div class="public-profile-links">'+publicBadges.map(b=>'<span class="member-social-link">'+esc(b.icon||"🪶")+' '+esc(b.name)+'</span>').join("")+'</div>':'<p class="profile-muted">No CrowPass achievements displayed yet.</p>')+'</section>';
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
    host.innerHTML='<article class="public-profile-card facebook-profile"><div class="public-profile-cover"'+coverStyle+'><div class="profile-cover-grid"></div><span class="profile-cover-label">CROWRULES TV · MEMBER SPOTLIGHT</span></div><div class="facebook-profile-heading"><div class="profile-identity-row"><div class="public-profile-avatar">'+avatar(p,true)+'</div><div class="profile-identity-copy"><span class="profile-status"><i></i> PUBLIC MEMBER PROFILE</span><h1>'+esc(p.display_name||p.username)+'</h1><div class="public-profile-handle">@'+esc(p.username)+'</div></div></div><div class="profile-heading-actions"><a class="profile-edit-link" href="membership.html">EDIT PROFILE</a><button class="profile-share-button" id="copy-profile-link" type="button">↗ SHARE PROFILE</button></div></div><nav class="profile-tabs" aria-label="Profile sections"><a class="active" href="#profile-intro">TIMELINE</a><a href="#profile-about">ABOUT</a><a href="#profile-community">COMMUNITY</a></nav><div class="profile-facebook-layout"><aside class="profile-sidebar" id="profile-intro"><section class="profile-info-panel"><h2>INTRO</h2>'+(p.bio?'<p>'+esc(p.bio)+'</p>':'<p class="profile-muted">This member has not added an introduction yet.</p>')+(p.location?'<p class="profile-info-line">⌖ '+esc(p.location)+'</p>':'')+(website?'<p class="profile-info-line">↗ <a href="'+esc(website)+'" target="_blank" rel="noopener noreferrer">Website</a></p>':'')+(joined?'<p class="profile-info-line">◷ Joined '+esc(joined)+'</p>':'')+'</section><section class="profile-info-panel"><h2>FAVORITE SHOW</h2>'+(p.favorite_show?'<p>'+esc(p.favorite_show)+'</p>':'<p class="profile-muted">Not added yet.</p>')+'</section>'+crowpassPanel+(social?'<section class="profile-info-panel"><h2>ELSEWHERE</h2><div class="public-profile-links">'+social+'</div></section>':'')+'</aside><div class="profile-main-column"><section class="profile-info-panel profile-about-panel" id="profile-about"><h2>ABOUT</h2>'+(p.bio?'<p>'+esc(p.bio)+'</p>':'<p class="profile-muted">This member has not shared a bio yet.</p>')+(p.location?'<p><strong>Location:</strong> '+esc(p.location)+'</p>':'')+(joined?'<p><strong>Member since:</strong> '+esc(joined)+'</p>':'')+'</section><section class="profile-info-panel profile-community-panel" id="profile-community"><h2>CROWRULES TV COMMUNITY</h2>'+(p.favorite_show?'<div class="public-profile-feature"><span class="profile-feature-icon">▶</span><div><small>FAVORITE SHOW</small><h2>'+esc(p.favorite_show)+'</h2></div></div>':'<p class="profile-muted">A member of the CrowRules TV community.</p>')+'</section><section class="profile-info-panel member-connections-panel"><h2>MEMBER CONNECTIONS</h2><div id="member-connections"><div class="timeline-loading">Loading connections…</div></div></section><section class="profile-timeline-panel" id="member-timeline"><div class="profile-timeline-heading"><div><span class="profile-section-kicker">THE COMMUNITY</span><h2>MEMBER TIMELINE</h2></div><span class="timeline-live-label">CROWRULES TV</span></div><div class="timeline-loading">Loading member posts…</div></section><div class="public-profile-footer"><span>ONE COMPANY. ONE UNIVERSE.</span><a href="members.html">EXPLORE THE MEMBER DIRECTORY ↗</a></div><p class="profile-share-feedback" id="profile-share-feedback" aria-live="polite"></p></div></div></article>';
    const connections=document.getElementById("member-connections");
    if(connections) initMemberConnections({client,profile:p,host:connections}).catch(err=>{connections.innerHTML="<p class=\"connection-self-note\">Community connections are temporarily unavailable.</p>";console.warn("Member connections:",err);});
    const timeline=document.getElementById("member-timeline");
    if(timeline) initMemberTimeline({client,profile:p,host:timeline,esc,safeUrl,avatar}).catch(err=>{timeline.innerHTML='<p class="timeline-empty">The member timeline is temporarily unavailable.</p>';console.warn("Member timeline:",err);});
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