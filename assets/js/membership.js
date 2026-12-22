(() => {
  "use strict";
  const cfg=window.CR_SUPABASE_CONFIG||{};
  if(!window.supabase?.createClient||!cfg.url||!cfg.anonKey)return;
  const client=window.crtvMembershipClient||(window.crtvMembershipClient=window.supabase.createClient(cfg.url,cfg.anonKey));
  const $=s=>document.querySelector(s);
  const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const page=document.body.dataset.page||"";
  const channelId=new URLSearchParams(location.search).get("id");
  const catalog=window.CR_TV?.channels||[];
  const channelName=(catalog.find(c=>c.id===channelId)||{}).name||channelId||"CrowRules TV";
  async function trackChannel(){
    if(page!=="channel"||!channelId)return;
    const {data:{user}}=await client.auth.getUser();
    if(!user)return;
    const {error}=await client.from("membership_watch_history").insert({user_id:user.id,content_type:"channel",content_key:channelId,title:channelName,watched_seconds:0});
    if(error)console.warn("CrowRules TV watch history:",error.message);
  }
  trackChannel();
  const host=$("#membership-app");
  if(!host)return;
  let currentUser=null;
  const message=(text,kind="info")=>{const el=$("#member-message");if(el){el.textContent=text;el.dataset.kind=kind;el.hidden=!text;}};
  const setBusy=(busy)=>document.querySelectorAll("[data-member-submit]").forEach(b=>{b.disabled=busy;b.textContent=busy?"PLEASE WAIT…":b.dataset.label;});
  function shell(content){host.innerHTML=content;}
  function authView(mode="signup"){
    const signup=mode==="signup";
    shell(`<section class="member-panel member-auth"><div class="member-kicker">CROWRULES TV · FREE MEMBERSHIP</div><h1>${signup?"Join the CrowRules community.":"Welcome back."}</h1><p>${signup?"Create your free CROW account to save favorites, follow channels and keep your viewing history.":"Sign in to open your CrowRules TV member dashboard."}</p><div id="member-message" class="member-message" hidden></div><form id="member-auth-form"><label>Email address<input name="email" type="email" autocomplete="email" required placeholder="you@example.com"></label>${signup?'<label>Display name<input name="display_name" autocomplete="name" maxlength="60" placeholder="How should we address you?"></label>':""}<label>Password<input name="password" type="password" minlength="8" autocomplete="${signup?"new-password":"current-password"}" required placeholder="At least 8 characters"></label><button class="member-primary" type="submit" data-member-submit data-label="${signup?"CREATE FREE ACCOUNT":"SIGN IN"}">${signup?"CREATE FREE ACCOUNT":"SIGN IN"}</button></form><p class="member-switch">${signup?'Already a member? <button type="button" data-mode="signin">Sign in</button>':'New to CrowRules TV? <button type="button" data-mode="signup">Create a free account</button>'}</p><p class="member-note">CROW membership is free. No payment details required.</p></section>`);
    $("#member-auth-form").addEventListener("submit",async e=>{
      e.preventDefault();message("");setBusy(true);
      const fd=new FormData(e.currentTarget),email=String(fd.get("email")).trim(),password=String(fd.get("password"));
      try{
        if(signup){
          const display=String(fd.get("display_name")||"").trim();
          const {data,error}=await client.auth.signUp({email,password,options:{emailRedirectTo:new URL("membership.html",location.href).href,data:{display_name:display||email.split("@")[0],username:email.split("@")[0]}}});
          if(error)throw error;
          if(data.session){await ensureMembership();await dashboard();}
          else message("Account created. Check your email for the confirmation link, then return here and sign in.","success");
        }else{
          const {error}=await client.auth.signInWithPassword({email,password});if(error)throw error;
          await ensureMembership();await dashboard();
        }
      }catch(err){message(err.message||"We couldn't complete sign-in. Please try again.","error");}
      finally{setBusy(false);}
    });
    document.querySelectorAll("[data-mode]").forEach(b=>b.addEventListener("click",()=>authView(b.dataset.mode)));
  }
  async function ensureMembership(){
    const {data,error}=await client.rpc("crtv_join_free_membership");
    if(error)throw error;
    return data;
  }
  async function dashboard(){
    const {data:{user},error:authError}=await client.auth.getUser();if(authError)throw authError;
    if(!user){authView();return;}
    currentUser=user;
    const [{data:profile,error:profileError},{data:subs,error:subError},{data:favorites,error:favError},{data:history,error:histError}]=await Promise.all([
      client.from("membership_profiles").select("display_name,username,bio,location,favorite_show,avatar_url,cover_url,website,social_links,points,watch_hours,is_public").eq("id",user.id).maybeSingle(),
      client.from("membership_subscriptions").select("status,started_at,plan_id").eq("user_id",user.id).eq("site_key","tv").eq("status","active").order("created_at",{ascending:false}).limit(1),
      client.from("membership_favorites").select("id,item_type,item_key,title,created_at").eq("user_id",user.id).eq("item_type","show").order("created_at",{ascending:false}),
      client.from("membership_watch_history").select("id,content_type,content_key,title,last_watched_at,watched_seconds").eq("user_id",user.id).order("last_watched_at",{ascending:false}).limit(20)
    ]);
    if(profileError)throw profileError;if(subError)throw subError;if(favError)throw favError;if(histError)throw histError;
    const p=profile||{},f=favorites||[],h=history||[];const profileUrl=p.username?new URL("profile.html?username="+encodeURIComponent(p.username),location.href).href:"";
    shell(`<section class="member-dashboard"><div class="member-dashboard-head"><div><div class="member-kicker">YOUR CROWRULES TV ACCOUNT</div><h1>Welcome, ${esc(p.display_name||user.email?.split("@")[0]||"CROW member")}.</h1><p>${esc(user.email)}</p></div><button class="member-quiet" id="member-signout">SIGN OUT</button></div><div class="member-status-grid"><article><span>MEMBERSHIP</span><b> CROW · FREE</b><small>${subs?.length?"Active member":"Account ready"}</small></article><article><span>CROWPOINTS</span><b>${Number(p.points)||0}</b><small>Member points</small></article><article><span>WATCH HOURS</span><b>${Number(p.watch_hours)||0}</b><small>Across CrowRules TV</small></article></div><div id="member-message" class="member-message" hidden></div><div class="member-columns"><section class="member-card"><div class="member-section-title"><div><span>YOUR PROFILE</span><h2>Member details</h2></div></div><form id="member-profile-form"><label>Display name<input name="display_name" maxlength="60" value="${esc(p.display_name||"")}"></label><label>Username<input name="username" maxlength="35" value="${esc(p.username||"")}"></label><div class="member-profile-image-fields"><label>Profile photo URL<input name="avatar_url" type="url" maxlength="500" value="${esc(p.avatar_url||"")}" placeholder="https://…"></label><label>Cover photo URL<input name="cover_url" type="url" maxlength="500" value="${esc(p.cover_url||"")}" placeholder="https://…"></label></div><label>Location<input name="location" maxlength="100" value="${esc(p.location||"")}" placeholder="City or region (optional)"></label><label>About you<textarea name="bio" maxlength="500" rows="4" placeholder="Tell the community a little about yourself…">${esc(p.bio||"")}</textarea></label><label>Favorite CrowRules TV show<input name="favorite_show" maxlength="100" value="${esc(p.favorite_show||"")}"></label><label>Website<input name="website" type="url" maxlength="500" value="${esc(p.website||"")}" placeholder="https://yourwebsite.com"></label><div class="member-social-editor"><span>SOCIAL LINKS</span><label>Facebook<input name="social_facebook" type="url" value="${esc(p.social_links?.facebook||"")}" placeholder="https://facebook.com/…"></label><label>Instagram<input name="social_instagram" type="url" value="${esc(p.social_links?.instagram||"")}" placeholder="https://instagram.com/…"></label><label>YouTube<input name="social_youtube" type="url" value="${esc(p.social_links?.youtube||"")}" placeholder="https://youtube.com/…"></label><label>TikTok<input name="social_tiktok" type="url" value="${esc(p.social_links?.tiktok||"")}" placeholder="https://tiktok.com/@…"></label></div><label class="member-public-toggle"><input type="checkbox" name="is_public" ${p.is_public?"checked":""}> Make my profile visible in the public member directory</label><div class="member-public-share">${p.is_public&&profileUrl?`<a href="${esc(profileUrl)}" target="_blank" rel="noopener">VIEW YOUR PUBLIC PROFILE ↗</a><span>${esc(profileUrl)}</span>`:`<small>Your profile is private until you turn on public visibility.</small>`}</div><button class="member-primary" type="submit" data-member-submit data-label="SAVE PROFILE">SAVE PROFILE</button></form></section><section class="member-card"><div class="member-section-title"><div><span>YOUR COLLECTION</span><h2>My List</h2></div></div><div id="member-favorites" class="member-list">${f.length?f.map(item=>'<div class="member-list-item"><span>♡ '+esc(item.title||item.item_key)+'</span><button data-remove-favorite="'+esc(item.id)+'" aria-label="Remove favorite">REMOVE</button></div>').join(""):'<p class="member-empty">Your list is empty. Add channels and shows below.</p>'}</div><div class="member-add-favorites"><span>ADD A CHANNEL TO MY LIST</span><div class="member-add-row"><select id="member-add-channel">${catalog.map(c=>'<option value="'+esc(c.id)+'">'+esc(c.name)+'</option>').join("")}</select><button class="member-quiet" id="member-add-favorite">ADD</button></div></div></section></div><section class="member-card member-history"><div class="member-section-title"><div><span>RECENT ACTIVITY</span><h2>Watch history</h2></div></div>${h.length?'<div class="member-list">'+h.map(item=>'<a class="member-list-item" href="'+(item.content_type==="channel"?"channel.html?id="+encodeURIComponent(item.content_key||""):"on-demand.html")+'"><span>▶ '+esc(item.title||item.content_key||"Watched content")+'</span><small>'+new Date(item.last_watched_at).toLocaleString()+'</small></a>').join("")+'</div>':'<p class="member-empty">Your watch history will appear here when you watch channels while signed in.</p>'}</section><p class="member-note">Your CROW membership is free. Paid membership options are not currently offered on CrowRules TV.</p></section>`);
    $("#member-signout").addEventListener("click",async()=>{await client.auth.signOut();authView("signin");});
    $("#member-profile-form").addEventListener("submit",async e=>{
      e.preventDefault();const fd=new FormData(e.currentTarget);setBusy(true);
      const urlField=name=>{const value=String(fd.get(name)||"").trim();if(!value)return null;try{const u=new URL(value);return ["https:","http:"].includes(u.protocol)?u.href:null;}catch{return null;}};
      for(const name of ["avatar_url","cover_url","website","social_facebook","social_instagram","social_youtube","social_tiktok"]){if(String(fd.get(name)||"").trim()&&!urlField(name)){message("Please enter a valid http or https URL for "+name.replace("social_","")+" or leave it blank.","error");setBusy(false);return;}}
      const social_links={};for(const key of ["facebook","instagram","youtube","tiktok"]){const value=urlField("social_"+key);if(value)social_links[key]=value;}
      const patch={display_name:String(fd.get("display_name")||"").trim(),username:String(fd.get("username")||"").trim().toLowerCase(),location:String(fd.get("location")||"").trim(),bio:String(fd.get("bio")||"").trim(),favorite_show:String(fd.get("favorite_show")||"").trim(),avatar_url:urlField("avatar_url"),cover_url:urlField("cover_url"),website:urlField("website"),social_links,is_public:fd.get("is_public")==="on",updated_at:new Date().toISOString()};
      if(patch.is_public&&!/^[a-z0-9_-]{3,35}$/.test(patch.username)){message("Choose a username of 3–35 characters using letters, numbers, underscores or hyphens before publishing your profile.","error");setBusy(false);return;}
      const {error}=await client.from("membership_profiles").update(patch).eq("id",user.id);
      if(error){message(error.message,"error");setBusy(false);return;}await dashboard();
    });
    $("#member-add-favorite").addEventListener("click",async()=>{
      const id=$("#member-add-channel").value,c=catalog.find(x=>x.id===id);if(!c)return;
      const {error}=await client.from("membership_favorites").insert({user_id:user.id,item_type:"show",item_key:id,title:c.name});
      if(error&&error.code!=="23505")message(error.message,"error");else await dashboard();
    });
    document.querySelectorAll("[data-remove-favorite]").forEach(b=>b.addEventListener("click",async()=>{
      const {error}=await client.from("membership_favorites").delete().eq("id",b.dataset.removeFavorite).eq("user_id",user.id);
      if(error)message(error.message,"error");else await dashboard();
    }));
  }
  async function start(){
    try{
      const {data:{session},error:sessionError}=await client.auth.getSession();if(sessionError)throw sessionError;
      if(session){try{await ensureMembership();await dashboard();}catch(err){message(err.message,"error");}}
      else authView("signup");
      client.auth.onAuthStateChange((_event,session)=>{if(!session)authView("signin");});
    }catch(err){shell('<section class="member-panel"><h1>Membership is temporarily unavailable.</h1><p>'+esc(err.message)+'</p></section>');}
  }
  start();
})();