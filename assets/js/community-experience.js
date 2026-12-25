/* CrowRules TV Community Experience 2.0 — free member voting and CrowPass. */
(function(){
"use strict";
var client=null,crowpassBusy=false,esc=function(v){return String(v==null?"":v).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];});};
var safeClient=function(){return client||(client=window.crtvGetSupabaseClient&&window.crtvGetSupabaseClient());};
var homeBusy=false,homeTimer=null,pulseBusy=false;
function style(){
 if(document.getElementById("crtv-community-style"))return;
 var s=document.createElement("style");s.id="crtv-community-style";s.textContent=`
.crtv-community{max-width:1200px;margin:26px auto;padding:0 4%}.crtv-community-card{background:linear-gradient(145deg,#151e28,#0b1118);border:1px solid #ffffff20;border-radius:14px;padding:22px;margin:18px 0;color:#f4f5f6}.crtv-community-kicker{font-size:9px;letter-spacing:2px;color:#d4b77c;font-weight:800}.crtv-community-card h2{font:800 clamp(25px,4vw,34px)/1.05 "Barlow Condensed",sans-serif;margin:8px 0}.crtv-community-card p{color:#b6c0c8;font-size:12px;line-height:1.7}.crtv-poll-options{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:9px;margin:16px 0}.crtv-poll-option{border:1px solid #ffffff25;border-radius:8px;background:#0a1119;color:#fff;padding:13px;text-align:left;cursor:pointer;position:relative;overflow:hidden}.crtv-poll-option:disabled{cursor:default;opacity:1}.crtv-poll-option.selected{border-color:#d4b77c}.crtv-poll-option .crtv-poll-bar{position:absolute;inset:0 auto 0 0;background:#a82e3b44;pointer-events:none}.crtv-poll-option b,.crtv-poll-option small{position:relative;z-index:1;display:block}.crtv-poll-option small{font-size:10px;color:#d6dce0;margin-top:5px}.crtv-community-cta{display:inline-block;padding:11px 15px;border-radius:7px;background:#b72b3a;color:white;font-weight:800;font-size:10px;letter-spacing:.8px;text-decoration:none;border:0;cursor:pointer}.crtv-crowpass-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:9px;margin-top:15px}.crtv-crowpass-badge{border:1px solid #ffffff20;border-radius:9px;background:#0b121a;padding:13px}.crtv-crowpass-badge .icon{font-size:24px}.crtv-crowpass-badge b{display:block;margin:6px 0 3px}.crtv-crowpass-badge small{display:block;color:#aab5bf;font-size:10px;line-height:1.6}.crtv-crowpass-badge.earned{border-color:#9a754b;background:linear-gradient(145deg,#241e18,#0b121a)}.crtv-crowpass-points{font:800 32px "Barlow Condensed",sans-serif;color:#e2c98e}.crtv-community-status{font-size:11px;color:#d4b77c;min-height:18px}.crtv-community-card a{color:#e7d4a6}.crtv-community-error{color:#ffb9c0}
.crtv-community-pulse-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:14px;margin:18px 0}
.crtv-pulse-card{background:linear-gradient(145deg,#151e28,#0b1118);border:1px solid #ffffff20;border-radius:14px;padding:20px;color:#f4f5f6}
.crtv-pulse-card h3{font:800 25px "Barlow Condensed",sans-serif;margin:7px 0 14px}
.crtv-leaderboard-row,.crtv-activity-row{display:flex;align-items:center;gap:10px;padding:10px 0;border-top:1px solid #ffffff14}
.crtv-rank{font:800 20px "Barlow Condensed",sans-serif;color:#d4b77c;min-width:26px}
.crtv-leaderboard-row b,.crtv-activity-row b{display:block;font-size:12px}
.crtv-leaderboard-row small,.crtv-activity-row small{display:block;color:#9eabb7;font-size:10px;margin-top:3px}
.crtv-level-track,.crtv-progress-track{height:7px;background:#ffffff18;border-radius:20px;overflow:hidden;margin:9px 0}
.crtv-level-fill,.crtv-progress-track i{display:block;height:100%;background:linear-gradient(90deg,#9d2533,#d7b777);border-radius:20px}
.crtv-level-meta{display:flex;justify-content:space-between;color:#b9c3cb;font-size:10px}
.crtv-achievement-progress{margin-top:8px;color:#b8c2ca;font-size:9px;letter-spacing:.5px}
.crtv-pulse-empty{color:#aeb8c1;font-size:11px;line-height:1.6;padding:12px 0}
.crtv-member-activity{margin-top:18px;border-top:1px solid #ffffff20;padding-top:14px}
@media(max-width:650px){.crtv-community{padding:0 3%}.crtv-community-card{padding:16px}}
`;document.head.appendChild(s);
}
async function loadHomePoll(){
 if(homeBusy||document.body.dataset.page!=="home")return;
 var root=document.getElementById("app"),hero=root&&root.querySelector(".neo-hero, .pluto-hero"),db=safeClient();if(!hero||!db)return;homeBusy=true;
 try{
  var now=new Date().toISOString();
  var result=await db.from("crtv_community_polls").select("id,question,description,starts_at,ends_at,status,show_results_before_close").eq("is_published",true).in("status",["scheduled","open"]).lte("starts_at",now).gt("ends_at",now).order("created_at",{ascending:false}).limit(1).maybeSingle();
  if(result.error)throw result.error;
  var mount=document.getElementById("crtv-community-poll");
  if(!mount){mount=document.createElement("section");mount.id="crtv-community-poll";mount.className="crtv-community";hero.insertAdjacentElement("afterend",mount);}
  if(!result.data){mount.innerHTML="";return;}
  var poll=result.data;
  var [opts,auth]=await Promise.all([db.from("crtv_community_poll_options").select("id,label,display_order").eq("poll_id",poll.id).order("display_order"),db.auth.getUser()]);
  if(opts.error)throw opts.error;
  var user=auth.data&&auth.data.user,own=null;
  if(user){var ownResult=await db.from("crtv_community_poll_votes").select("option_id").eq("poll_id",poll.id).eq("user_id",user.id).maybeSingle();if(!ownResult.error)own=ownResult.data;}
  var canShow=!!poll.show_results_before_close,totals=[];
  if(canShow){var tr=await db.from("crtv_community_poll_totals").select("option_id,vote_count").eq("poll_id",poll.id);if(!tr.error)totals=tr.data||[];}
  var total=totals.reduce(function(n,x){return n+Number(x.vote_count||0);},0),counts=new Map(totals.map(function(x){return [x.option_id,Number(x.vote_count)||0];}));
  mount.innerHTML='<article class="crtv-community-card"><div class="crtv-community-kicker">THE NETWORK IS YOURS · COMMUNITY VOTE</div><h2>'+esc(poll.question)+'</h2>'+(poll.description?'<p>'+esc(poll.description)+'</p>':"")+'<div class="crtv-poll-options">'+(opts.data||[]).map(function(o){var n=counts.get(o.id)||0,pct=total?Math.round(n/total*100):0;return '<button type="button" class="crtv-poll-option '+(own&&own.option_id===o.id?"selected":"")+'" data-poll-option="'+esc(o.id)+'" '+(own||!user?"disabled":"")+'><span class="crtv-poll-bar" style="width:'+(canShow?pct:0)+'%"></span><b>'+esc(o.label)+'</b>'+(canShow?'<small>'+pct+'% · '+n+' vote'+(n===1?"":"s")+'</small>':"")+'</button>';}).join("")+'</div><div class="crtv-community-status" id="crtv-poll-status">'+(own?"Your vote is recorded.":user?"Choose one answer to cast your vote.":"Sign in with your free CROW membership to vote.")+'</div>'+(user?'<button type="button" class="crtv-community-cta" id="crtv-poll-submit" '+(own?"disabled":"")+'>SUBMIT MY VOTE</button>':'<a class="crtv-community-cta" href="membership.html">SIGN IN / JOIN FREE</a>')+'</article>';
  var selected=null,submit=mount.querySelector("#crtv-poll-submit");
  mount.querySelectorAll("[data-poll-option]").forEach(function(b){b.addEventListener("click",function(){if(own)return;selected=b.dataset.pollOption;mount.querySelectorAll("[data-poll-option]").forEach(function(x){x.classList.toggle("selected",x===b);});});});
  if(submit)submit.addEventListener("click",async function(){
   if(!selected)return;submit.disabled=true;var status=mount.querySelector("#crtv-poll-status");status.textContent="Submitting your vote…";
   var current=await db.auth.getUser();if(!current.data.user){status.textContent="Please sign in again to vote.";submit.disabled=false;return;}
   var saved=await db.from("crtv_community_poll_votes").insert({poll_id:poll.id,option_id:selected,user_id:current.data.user.id});
   if(saved.error){status.textContent=saved.error.code==="23505"?"Your vote has already been recorded.":saved.error.message;status.classList.add("crtv-community-error");submit.disabled=false;return;}
   status.textContent="Vote recorded. Your Community Voice CrowPass achievement has been added.";loadHomePoll();
  });
 }catch(e){console.warn("[CrowRules TV] Community poll unavailable:",e);}finally{homeBusy=false;}
}
function levelFor(points){
 var levels=[{name:"Hatchling",min:0,next:100,order:1},{name:"Scout",min:100,next:250,order:2},{name:"Pathfinder",min:250,next:500,order:3},{name:"Sentinel",min:500,next:1000,order:4},{name:"Legend",min:1000,next:1000,order:5}];
 var current=levels.filter(function(x){return points>=x.min;}).pop()||levels[0];
 return {name:current.name,order:current.order,next:current.next,progress:current.order===5?100:Math.max(0,Math.min(100,Math.round((points-current.min)/(current.next-current.min)*100)))};
}
async function loadCommunityPulse(){
 if(document.body.dataset.page!=="home"||pulseBusy)return;
 var db=safeClient(),root=document.getElementById("app"),hero=root&&root.querySelector(".neo-hero, .pluto-hero");if(!db||!hero)return;pulseBusy=true;
 try{
 var mount=document.getElementById("crtv-community-pulse");
 if(!mount){mount=document.createElement("section");mount.id="crtv-community-pulse";mount.className="crtv-community";var poll=document.getElementById("crtv-community-poll");(poll||hero).insertAdjacentElement("afterend",mount);}
 var results=await Promise.all([
  db.from("crtv_crowpass_public_leaderboard").select("username,display_name,points,level_name,level_order,level_progress").order("points",{ascending:false}).order("username").limit(10),
  db.from("crtv_member_activity").select("member_username,display_name,event_type,event_label,created_at").order("created_at",{ascending:false}).limit(12)
 ]);
 if(results[0].error||results[1].error){mount.innerHTML='<article class="crtv-pulse-card"><div class="crtv-community-kicker">CROW COMMUNITY</div><p class="crtv-pulse-empty">Community updates are temporarily unavailable.</p></article>';return;}
 var leaders=results[0].data||[],activity=results[1].data||[];
 mount.innerHTML='<div class="crtv-community-pulse-grid"><section class="crtv-pulse-card"><div class="crtv-community-kicker">CROWPASS · PUBLIC OPT-IN</div><h3>Community Leaderboard</h3>'+(leaders.length?leaders.map(function(m,i){return '<div class="crtv-leaderboard-row"><span class="crtv-rank">'+String(i+1).padStart(2,"0")+'</span><div style="flex:1"><b><a href="profile.html?username='+encodeURIComponent(m.username)+'">'+esc(m.display_name||m.username)+'</a></b><small>@'+esc(m.username)+' · '+esc(m.level_name)+'</small></div><strong>'+Number(m.points||0)+' pts</strong></div>';}).join(""):'<p class="crtv-pulse-empty">The leaderboard is waiting for members who choose to make their profiles public.</p>')+'<a class="crtv-community-cta" href="members.html">MEET THE MEMBERS</a></section><section class="crtv-pulse-card"><div class="crtv-community-kicker">LIVE COMMUNITY MOMENTS</div><h3>Member Activity</h3>'+(activity.length?activity.map(function(a){return '<div class="crtv-activity-row"><span>'+(a.event_type==="achievement"?"🏅":a.event_type==="channel_visit"?"📺":"🗳️")+'</span><div><b><a href="profile.html?username='+encodeURIComponent(a.member_username)+'">'+esc(a.display_name)+'</a> · '+esc(a.event_label)+'</b><small>'+new Date(a.created_at).toLocaleString()+'</small></div></div>';}).join(""):'<p class="crtv-pulse-empty">When public members earn achievements, explore channels and vote, their community moments will appear here.</p>')+'</section></div>';
 }catch(e){console.warn('[CrowRules TV] Community feed could not refresh:',e);}
 finally{pulseBusy=false;}
}
async function recordChannelVisit(){
 if(document.body.dataset.page!=="channel")return;
 var db=safeClient(),channelId=new URLSearchParams(location.search).get("id");if(!db||!channelId)return;
 try{var auth=await db.auth.getUser(),user=auth.data&&auth.data.user;if(!user)return;
  var result=await db.from("crtv_member_channel_visits").insert({user_id:user.id,channel_id:channelId});
  if(result.error&&result.error.code!=="23505")console.warn("[CrowRules TV] Channel exploration could not be recorded:",result.error.message);
 }catch(e){console.warn("[CrowRules TV] Channel exploration tracking unavailable:",e);}
}
function renderCrowPass(){
 var host=document.getElementById("membership-app"),dashboard=host&&host.querySelector(".member-dashboard"),db=safeClient();if(!dashboard||!db||crowpassBusy||dashboard.querySelector("#crtv-crowpass"))return;
 crowpassBusy=true;
 db.auth.getUser().then(async function(auth){
  var user=auth.data&&auth.data.user;if(!user){crowpassBusy=false;return;}
  var [catalog,awards,visits,votes]=await Promise.all([
   db.from("crtv_crowpass_achievements").select("id,code,name,description,icon,points").eq("is_active",true).order("points"),
   db.from("crtv_member_achievements").select("id,achievement_id,awarded_at,note").eq("user_id",user.id).order("awarded_at",{ascending:false}),
   db.from("crtv_member_channel_visits").select("channel_id,visited_at").eq("user_id",user.id),
   db.from("crtv_community_poll_votes").select("id,created_at").eq("user_id",user.id)
  ]);
  if(catalog.error||awards.error){console.warn("[CrowRules TV] CrowPass could not load:",catalog.error||awards.error);crowpassBusy=false;return;}
  var visitCount=visits.error?0:(visits.data||[]).length,voteCount=votes.error?0:(votes.data||[]).length;
  var earned=new Map((awards.data||[]).map(function(a){return [a.achievement_id,a];})),total=(catalog.data||[]).reduce(function(n,a){return n+(earned.has(a.id)?Number(a.points)||0:0);},0),level=levelFor(total);
  var challengeMarkup=await renderCrowPassChallenges(dashboard,db,user);
  var personalActivity=(awards.data||[]).map(function(a){var item=(catalog.data||[]).find(function(x){return x.id===a.achievement_id;});return {label:"Earned "+(item?item.name:"a CrowPass achievement"),at:a.awarded_at,icon:"🏅"};}).concat((votes.data||[]).map(function(v){return {label:"Voted in a community poll",at:v.created_at,icon:"🗳️"};})).concat((visits.data||[]).map(function(v){return {label:"Explored a CrowRules TV channel",at:v.visited_at,icon:"📺"};})).sort(function(a,b){return new Date(b.at)-new Date(a.at);}).slice(0,8);
  var section=document.createElement("section");section.id="crtv-crowpass";section.className="crtv-community-card";section.innerHTML='<div class="crtv-community-kicker">FREE MEMBER RECOGNITION</div><h2>My CrowPass</h2><p>Your participation and community contributions earn recognition. CrowPass is free and is not a paid membership tier.</p><div class="crtv-crowpass-points">'+total+' <span style="font:600 11px DM Sans,sans-serif;color:#b6c0c8">CROWPASS POINTS</span></div><div class="crtv-level-meta"><b>LEVEL '+level.order+' · '+level.name+'</b><span>'+(level.order===5?"MAX LEVEL":total+" / "+level.next+" POINTS")+'</span></div><div class="crtv-level-track"><i class="crtv-level-fill" style="width:'+level.progress+'%"></i></div><p>'+(level.order===5?"You have reached the highest CrowPass level.":(level.next-total)+" points to "+(["","Scout","Pathfinder","Sentinel","Legend"][level.order])+".")+'</p><div class="crtv-crowpass-grid">'+(catalog.data||[]).map(function(a){var got=earned.get(a.id),progress=got?100:a.code==="channel-explorer"?Math.min(100,Math.round(visitCount/3*100)):a.code==="community-voice"?Math.min(100,voteCount?100:0):0,progressText=got?"COMPLETED":a.code==="channel-explorer"?(Math.min(visitCount,3)+"/3 CHANNELS EXPLORED"):a.code==="community-voice"?(voteCount?"1/1 VOTE":"0/1 VOTES"):a.code==="first-look"?"MEMBERSHIP MILESTONE":"NETWORK RECOGNITION";return '<article class="crtv-crowpass-badge '+(got?"earned":"")+'"><div class="icon">'+esc(a.icon||"🪶")+'</div><b>'+esc(a.name)+'</b><small>'+esc(a.description||"CrowRules TV community achievement.")+'</small><div class="crtv-progress-track"><i style="width:'+progress+'%"></i></div><div class="crtv-achievement-progress">'+progressText+'</div><small style="margin-top:7px">'+(got?"EARNED · "+new Date(got.awarded_at).toLocaleDateString():Number(a.points||0)+" POINTS")+'</small></article>';}).join("")+'</div>'+challengeMarkup+'<div class="crtv-member-activity"><div class="crtv-community-kicker">YOUR PARTICIPATION</div><b>Recent Activity</b>'+(personalActivity.length?personalActivity.map(function(x){return '<div class="crtv-activity-row"><span>'+x.icon+'</span><div><b>'+esc(x.label)+'</b><small>'+new Date(x.at).toLocaleString()+'</small></div></div>';}).join(""):'<p class="crtv-pulse-empty">Your achievements and community votes will appear here as you participate.</p>')+'</div>';

  var streakQ=await db.from("crtv_member_streaks").select("current_streak,longest_streak").eq("user_id",user.id).maybeSingle();
  var todayUTC=new Date().toISOString().slice(0,10),checkinQ=await db.from("crtv_member_streak_checkins").select("id").eq("user_id",user.id).eq("checkin_date",todayUTC).maybeSingle();
  var referralQ=await db.rpc("crtv_get_my_referral_stats"),streak=streakQ.data||{current_streak:0,longest_streak:0},ref=referralQ.data;
  section.insertAdjacentHTML("beforeend",'<div class="crtv-member-activity"><div class="crtv-community-kicker">CONSISTENCY COUNTS</div><h3>CrowPass Streak</h3><div class="crtv-crowpass-points">'+Number(streak.current_streak||0)+' <small>DAY STREAK</small></div><p>Longest streak: '+Number(streak.longest_streak||0)+' days. Milestone badges unlock at 3, 7 and 30 consecutive days.</p></div>');
  if(ref) section.insertAdjacentHTML("beforeend",'<div class="crtv-member-activity"><div class="crtv-community-kicker">GROW THE COMMUNITY</div><h3>Invite a Friend</h3><p>Share your personal invite link. When a new active CrowRules TV member claims your code, you earn Community Builder recognition.</p><input id="crtv-referral-link" readonly value="'+esc(ref.share_url)+'"><button type="button" class="crtv-community-cta" id="crtv-referral-copy">COPY INVITE LINK</button><p>Qualified referrals: '+Number(ref.qualified_referrals||0)+'</p><form id="crtv-referral-claim"><input id="crtv-referral-code-input" maxlength="8" placeholder="8-character invite code"><button class="crtv-community-cta" type="submit">CLAIM INVITE</button></form><div class="crtv-community-status" id="crtv-referral-status"></div></div>');

  var checkinPanel=document.createElement("div");checkinPanel.className="crtv-member-activity";
  var checkinButton=document.createElement("button");checkinButton.type="button";checkinButton.className="crtv-community-cta";checkinButton.id="crtv-daily-checkin";checkinButton.textContent=checkinQ.data?"CHECKED IN TODAY":"DAILY CHECK-IN";checkinButton.disabled=!!checkinQ.data;
  var checkinStatus=document.createElement("div");checkinStatus.className="crtv-community-status";checkinStatus.id="crtv-checkin-status";checkinStatus.textContent=checkinQ.data?"Your check-in is recorded for today.":"Check in once each day to build your streak.";
  checkinPanel.appendChild(checkinButton);checkinPanel.appendChild(checkinStatus);section.appendChild(checkinPanel);
  checkinButton.addEventListener("click",async function(){checkinButton.disabled=true;var result=await db.rpc("crtv_daily_checkin");if(result.error){checkinStatus.textContent=result.error.message;checkinButton.disabled=false;return;}checkinStatus.textContent=result.data.message;checkinButton.textContent="CHECK-IN RECORDED";});
  var copyBtn=section.querySelector("#crtv-referral-copy");if(copyBtn)copyBtn.addEventListener("click",function(){var input=section.querySelector("#crtv-referral-link");input.select();if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(input.value).then(function(){copyBtn.textContent="LINK COPIED";}).catch(function(){copyBtn.textContent="SELECT & COPY";});else copyBtn.textContent="SELECT & COPY";});
  var claimForm=section.querySelector("#crtv-referral-claim");var incomingRef=new URLSearchParams(location.search).get("ref");if(incomingRef&&section.querySelector("#crtv-referral-code-input"))section.querySelector("#crtv-referral-code-input").value=incomingRef.toUpperCase();if(claimForm)claimForm.addEventListener("submit",async function(e){e.preventDefault();var code=section.querySelector("#crtv-referral-code-input").value.trim().toUpperCase(),status=section.querySelector("#crtv-referral-status");if(!/^[A-Z0-9]{8}$/.test(code)){status.textContent="Enter a valid 8-character code.";return;}var result=await db.rpc("crtv_claim_member_referral",{p_code:code});status.textContent=result.error?result.error.message:(result.data&&result.data.message||"Referral accepted.");if(!result.error)claimForm.reset();});

  var [ledgerQ,rewardQ,redemptionQ,certificateQ]=await Promise.all([
   db.from("crtv_crowpass_ledger").select("points_delta,entry_type,description,created_at").eq("user_id",user.id).order("created_at",{ascending:false}).limit(100),
   db.from("crtv_crowpass_rewards").select("id,code,title,description,icon,point_cost,reward_type,fulfillment_note,max_per_member").eq("is_published",true).order("sort_order"),
   db.from("crtv_crowpass_redemptions").select("id,reward_id,points_spent,status,created_at,admin_note").eq("user_id",user.id).order("created_at",{ascending:false}).limit(20),
   db.from("crtv_member_certificates").select("certificate_code,achievement_name_snapshot,issued_at").eq("user_id",user.id).order("issued_at",{ascending:false})
  ]);
  var spendable=(ledgerQ.data||[]).reduce(function(n,x){return n+Number(x.points_delta||0);},0),rewardMap=new Map((rewardQ.data||[]).map(function(x){return [x.id,x];}));
  var marketplace=document.createElement("div");marketplace.className="crtv-member-activity";marketplace.id="crtv-rewards-marketplace";
  marketplace.innerHTML='<div class="crtv-community-kicker">FREE MEMBER REWARDS</div><h3>CrowPass Rewards Marketplace</h3><div class="crtv-crowpass-points">'+spendable+' <small>AVAILABLE POINTS</small></div><p>Every reward is free to request using earned CrowPass points. No cash purchases or paid upgrades.</p><div class="crtv-crowpass-grid">'+(rewardQ.data||[]).map(function(r){return '<article class="crtv-crowpass-badge"><div class="icon">'+esc(r.icon||"🎁")+'</div><b>'+esc(r.title)+'</b><small>'+esc(r.description||"A CrowRules TV member reward.")+'</small><strong>'+Number(r.point_cost)+' POINTS</strong><button type="button" class="crtv-community-cta" data-redeem-reward="'+r.id+'" '+(spendable<Number(r.point_cost)?"disabled":"")+'>REQUEST REWARD</button></article>';}).join("")+'</div><div class="crtv-community-status" id="crtv-reward-status"></div><h4>Your reward requests</h4>'+((redemptionQ.data||[]).map(function(x){var r=rewardMap.get(x.reward_id);return '<div class="crtv-activity-row"><span>🎁</span><div><b>'+esc(r?r.title:"CrowPass reward")+'</b><small>'+esc(x.status.toUpperCase())+' · '+Number(x.points_spent)+' points · '+new Date(x.created_at).toLocaleDateString()+(x.admin_note?" · "+esc(x.admin_note):"")+'</small></div></div>';}).join("")||'<p class="crtv-pulse-empty">No reward requests yet.</p>');
  marketplace.querySelectorAll("[data-redeem-reward]").forEach(function(btn){btn.addEventListener("click",async function(){if(!confirm("Submit this free CrowPass reward request? The listed points will be deducted from your available balance."))return;btn.disabled=true;var result=await db.rpc("crtv_redeem_crowpass_reward",{p_reward_id:btn.dataset.redeemReward,p_note:null}),status=marketplace.querySelector("#crtv-reward-status");if(result.error){status.textContent=result.error.message;btn.disabled=false;}else{status.textContent=result.data.message+" New balance: "+result.data.balance+" points.";btn.textContent="REQUEST SUBMITTED";}});});
  section.appendChild(marketplace);
  var certPanel=document.createElement("div");certPanel.className="crtv-member-activity";certPanel.innerHTML='<div class="crtv-community-kicker">PROOF OF PARTICIPATION</div><h3>Recognition Certificates</h3><p>Create printable certificates for your CrowPass achievements and share a verification link.</p><button type="button" class="crtv-community-cta" id="crtv-issue-certificates">ISSUE MY CERTIFICATES</button><div class="crtv-community-status" id="crtv-certificate-status"></div><div id="crtv-certificate-list">'+((certificateQ.data||[]).map(function(c){return '<div class="crtv-activity-row"><span>📜</span><div><b>'+esc(c.achievement_name_snapshot)+'</b><small>'+esc(c.certificate_code)+' · '+new Date(c.issued_at).toLocaleDateString()+'</small><a href="certificate.html?code='+encodeURIComponent(c.certificate_code)+'" target="_blank" rel="noopener">VIEW / PRINT CERTIFICATE</a></div></div>';}).join("")||'<p class="crtv-pulse-empty">No certificates issued yet.</p>')+'</div>';
  section.appendChild(certPanel);
  certPanel.querySelector("#crtv-issue-certificates").addEventListener("click",async function(){var btn=this,status=certPanel.querySelector("#crtv-certificate-status");btn.disabled=true;var result=await db.rpc("crtv_issue_my_crowpass_certificates");if(result.error){status.textContent=result.error.message;btn.disabled=false;return;}status.textContent=result.data.issued_count+" new certificate(s) issued. Refresh the page to view them.";});

  var target=dashboard.querySelector(".member-columns");if(target)target.insertAdjacentElement("beforebegin",section);else dashboard.appendChild(section);
  crowpassBusy=false;
 }).catch(function(e){crowpassBusy=false;console.warn("[CrowRules TV] CrowPass render failed:",e);});
}


async function loadAwardResults(){
 if(document.body.dataset.page!=="home"||document.getElementById("crtv-award-results"))return;
 var db=safeClient(),root=document.getElementById("app"),hero=root&&root.querySelector(".neo-hero, .pluto-hero");if(!db||!hero)return;
 var seasons=await db.from("crtv_award_seasons").select("id,title,description,status").in("status",["voting_closed","archived"]).order("created_at",{ascending:false}).limit(1);
 if(seasons.error||!seasons.data||!seasons.data.length)return;
 var season=seasons.data[0],[cats,nominees,results]=await Promise.all([
  db.from("crtv_award_categories").select("id,name,display_order").eq("season_id",season.id).order("display_order"),
  db.from("crtv_award_nominees").select("id,category_id,nominee_name").eq("season_id",season.id).eq("is_published",true),
  db.from("crtv_public_award_results").select("category_id,nominee_id,vote_count").eq("season_id",season.id)
 ]);
 if(cats.error||nominees.error||results.error)return;
 var mount=document.createElement("section");mount.id="crtv-award-results";mount.className="crtv-community";
 var after=document.getElementById("crtv-award-voting")||document.getElementById("crtv-community-pulse")||hero;after.insertAdjacentElement("afterend",mount);
 mount.innerHTML='<article class="crtv-community-card"><div class="crtv-community-kicker">COMMUNITY AWARDS · RESULTS</div><h2>'+esc(season.title)+'</h2><p>Thank you to everyone who took part. These results show category vote totals after voting closed.</p><div class="crtv-crowpass-grid">'+cats.data.map(function(cat){var rows=results.data.filter(function(r){return r.category_id===cat.id;}).sort(function(a,b){return Number(b.vote_count)-Number(a.vote_count);}),top=rows.length?Number(rows[0].vote_count):0,winners=rows.filter(function(r){return Number(r.vote_count)===top&&top>0;});return '<article class="crtv-crowpass-badge"><b>🏆 '+esc(cat.name)+'</b>'+(winners.length?winners.map(function(w){var n=nominees.data.find(function(x){return x.id===w.nominee_id;});return '<small>'+esc(n?n.nominee_name:"Nominee")+' · '+Number(w.vote_count)+' votes</small>';}).join(""):'<small>No votes recorded for this category.</small>')+'</article>';}).join("")+'</div></article>';
}

async function loadAwardVoting(){
 if(document.body.dataset.page!=="home"||document.getElementById("crtv-award-voting"))return;
 var db=safeClient(),root=document.getElementById("app"),hero=root&&root.querySelector(".neo-hero, .pluto-hero");if(!db||!hero)return;
 var seasonResult=await db.from("crtv_award_seasons").select("id,title,description,voting_opens_at,voting_closes_at,status").eq("status","voting_open").lte("voting_opens_at",new Date().toISOString()).gt("voting_closes_at",new Date().toISOString()).order("voting_closes_at").limit(1).maybeSingle();
 if(seasonResult.error||!seasonResult.data)return;
 var season=seasonResult.data;
 var [cats,auth]=await Promise.all([db.from("crtv_award_categories").select("id,name,description,display_order").eq("season_id",season.id).order("display_order"),db.auth.getUser()]);
 if(cats.error||!cats.data.length)return;
 var user=auth.data&&auth.data.user;
 var mount=document.createElement("section");mount.id="crtv-award-voting";mount.className="crtv-community";
 var existing=document.getElementById("crtv-community-pulse")||document.getElementById("crtv-community-poll")||hero;
 existing.insertAdjacentElement("afterend",mount);
 var [nominees,votes]=await Promise.all([db.from("crtv_award_nominees").select("id,category_id,nominee_name,nominee_description,nominee_url,image_url").eq("season_id",season.id).eq("is_published",true).order("display_order"),user?db.from("crtv_award_votes").select("category_id,nominee_id").eq("season_id",season.id).eq("user_id",user.id):Promise.resolve({data:[]})]);
 if(nominees.error){mount.remove();return;}
 var voted=new Map((votes.data||[]).map(function(v){return [v.category_id,v.nominee_id];}));
 mount.innerHTML='<article class="crtv-community-card"><div class="crtv-community-kicker">CROWRULES TV · COMMUNITY VOTING</div><h2>'+esc(season.title)+'</h2><p>'+esc(season.description||"Cast your vote in the CrowRules TV Community Awards. One vote per category with a free active TV membership.")+'</p><div class="crtv-crowpass-grid">'+cats.data.map(function(cat){var list=nominees.data.filter(function(n){return n.category_id===cat.id;});return '<div class="crtv-crowpass-badge"><b>'+esc(cat.name)+'</b>'+(cat.description?'<small>'+esc(cat.description)+'</small>':"")+'<select data-award-category="'+cat.id+'" '+(!user||voted.has(cat.id)?"disabled":"")+'><option value="">Choose a nominee</option>'+list.map(function(n){return '<option value="'+n.id+'">'+esc(n.nominee_name)+'</option>';}).join("")+'</select>'+(voted.has(cat.id)?'<small>✓ Your vote is recorded</small>':user?'<button class="crtv-community-cta" type="button" data-award-submit="'+cat.id+'">CAST VOTE</button>':"")+'</div>';}).join("")+'</div><div class="crtv-community-status" id="crtv-award-status">'+(user?"Your vote is final for each category.":"Sign in with your free CrowRules TV membership to vote.")+'</div>'+(user?"":'<a class="crtv-community-cta" href="membership.html">JOIN FREE / SIGN IN</a>')+'</article>';
 mount.querySelectorAll("[data-award-submit]").forEach(function(btn){btn.addEventListener("click",async function(){var category=btn.dataset.awardSubmit,select=mount.querySelector('[data-award-category="'+category+'"]'),nominee=select&&select.value,status=mount.querySelector("#crtv-award-status");if(!nominee){status.textContent="Choose a nominee first.";return;}btn.disabled=true;var result=await db.from("crtv_award_votes").insert({season_id:season.id,category_id:category,nominee_id:nominee,user_id:user.id});if(result.error){status.textContent=result.error.code==="23505"?"You already voted in this category.":result.error.message;btn.disabled=false;}else{status.textContent="Your vote has been recorded. Thank you for taking part.";select.disabled=true;btn.textContent="VOTE RECORDED";}});});
}
async function renderCrowPassChallenges(dashboard,db,user){
 var now=new Date().toISOString();
 var [challenges,progress]=await Promise.all([
  db.from("crtv_crowpass_challenges").select("id,title,description,event_type,target_count,starts_at,ends_at,cadence,season_key,reward_achievement_id").eq("is_published",true).lte("starts_at",now).gt("ends_at",now).order("ends_at"),
  db.from("crtv_member_challenge_progress").select("challenge_id,progress_count,completed_at").eq("user_id",user.id)
 ]);
 if(challenges.error||!challenges.data||!challenges.data.length)return "";
 var map=new Map((progress.data||[]).map(function(p){return [p.challenge_id,p];}));
 return '<div class="crtv-member-activity"><div class="crtv-community-kicker">TAKE PART · EARN RECOGNITION</div><h3 style="margin:8px 0">Active CrowPass Challenges</h3><div class="crtv-crowpass-grid">'+challenges.data.map(function(ch){var p=map.get(ch.id),count=p?Number(p.progress_count)||0:0,done=!!(p&&p.completed_at),pct=Math.min(100,Math.round(count/Number(ch.target_count)*100));return '<article class="crtv-crowpass-badge '+(done?"earned":"")+'"><div class="icon">🎯</div><b>'+esc(ch.title)+'</b><small>'+esc(ch.description||"Join in and help build the CrowRules TV community.")+'</small><div class="crtv-progress-track"><i style="width:'+pct+'%"></i></div><div class="crtv-achievement-progress">'+(done?"COMPLETED":count+" / "+ch.target_count+" · "+(ch.cadence==="weekly"?"WEEKLY":ch.cadence==="seasonal"?"SEASONAL":"CHALLENGE"))+'</div><small style="margin-top:7px">Ends '+new Date(ch.ends_at).toLocaleDateString()+'</small></article>';}).join("")+'</div></div>';
}


async function loadAnnualCeremony(){
 if(document.body.dataset.page!=="home"||document.getElementById("crtv-annual-ceremony"))return;
 var db=safeClient(),root=document.getElementById("app"),hero=root&&root.querySelector(".neo-hero, .pluto-hero");if(!db||!hero)return;
 var r=await db.from("crtv_award_seasons").select("title,description,ceremony_at,ceremony_timezone,ceremony_location,ceremony_stream_url,ceremony_notes").eq("ceremony_is_published",true).not("ceremony_at","is",null).order("ceremony_at",{ascending:false}).limit(1).maybeSingle();
 if(r.error||!r.data)return;var s=r.data,d=new Date(s.ceremony_at),mount=document.createElement("section");mount.id="crtv-annual-ceremony";mount.className="crtv-community";
 mount.innerHTML='<article class="crtv-community-card"><div class="crtv-community-kicker">AN ANNUAL CELEBRATION OF OUR COMMUNITY</div><h2>'+esc(s.title)+'</h2><p>'+esc(s.description||"Celebrating the creators, programs and members who make CrowRules TV a community-powered network.")+'</p><div class="crtv-crowpass-points" style="font-size:22px">'+d.toLocaleString(undefined,{dateStyle:"full",timeStyle:"short",timeZone:s.ceremony_timezone||"America/Los_Angeles"})+'</div>'+(s.ceremony_location?'<p>'+esc(s.ceremony_location)+'</p>':"")+(s.ceremony_notes?'<p>'+esc(s.ceremony_notes)+'</p>':"")+(s.ceremony_stream_url?'<a class="crtv-community-cta" href="'+esc(s.ceremony_stream_url)+'" target="_blank" rel="noopener">WATCH THE CEREMONY</a>':"")+'</article>';
 (document.getElementById("crtv-award-voting")||document.getElementById("crtv-community-pulse")||hero).insertAdjacentElement("afterend",mount);
}


async function loadHallOfFame(){
 if(document.body.dataset.page!=="home"||document.getElementById("crtv-hall-of-fame"))return;
 var db=safeClient(),root=document.getElementById("app"),hero=root&&root.querySelector(".neo-hero, .pluto-hero");if(!db||!hero)return;
 var r=await db.from("crtv_hall_of_fame").select("display_name,member_username,honor_title,citation,award_year,image_url,profile_url").eq("is_published",true).order("award_year",{ascending:false}).order("display_order").limit(12);
 if(r.error||!r.data||!r.data.length)return;
 var mount=document.createElement("section");mount.id="crtv-hall-of-fame";mount.className="crtv-community";
 mount.innerHTML='<article class="crtv-community-card"><div class="crtv-community-kicker">CROWRULES TV · LEGACY OF COMMUNITY</div><h2>Hall of Fame</h2><p>Honoring the members whose creativity, generosity and participation help make this network a community.</p><div class="crtv-crowpass-grid">'+r.data.map(function(x){return '<div class="crtv-crowpass-badge earned">'+(x.image_url?'<img src="'+esc(x.image_url)+'" alt="" loading="lazy">':'<div class="icon">🏆</div>')+'<b>'+esc(x.display_name)+'</b><strong>'+esc(x.honor_title)+'</strong><small>'+Number(x.award_year)+'</small><small>'+esc(x.citation||"Recognized for outstanding community contributions.")+'</small>'+(x.profile_url?'<a href="'+esc(x.profile_url)+'">VIEW PROFILE</a>':"")+'</div>';}).join("")+'</div><p style="text-align:center;margin-top:18px"><a class="crtv-community-cta" href="hall-of-fame.html">VIEW THE FULL HALL OF FAME</a></p></article>';
 (document.getElementById("crtv-annual-ceremony")||document.getElementById("crtv-award-results")||hero).insertAdjacentElement("afterend",mount);
}
async function loadCreatorAppreciation(){
 if(document.body.dataset.page!=="home"||document.getElementById("crtv-creator-appreciation"))return;
 var db=safeClient(),root=document.getElementById("app"),hero=root&&root.querySelector(".neo-hero, .pluto-hero");if(!db||!hero)return;
 var r=await db.from("crtv_creator_profiles").select("id,display_name,bio,avatar_url,cover_url,youtube_channel_url,website_url").eq("approval_status","approved").eq("is_published",true).order("display_name").limit(30);
 if(r.error||!r.data||!r.data.length)return;
 var totals=await db.from("crtv_creator_appreciation_totals").select("creator_profile_id,appreciation_points,appreciation_count");
 var map=new Map((totals.data||[]).map(function(x){return [x.creator_profile_id,x];})),auth=await db.auth.getUser(),user=auth.data&&auth.data.user;
 var mount=document.createElement("section");mount.id="crtv-creator-appreciation";mount.className="crtv-community";
 mount.innerHTML='<article class="crtv-community-card"><div class="crtv-community-kicker">SUPPORT THE PEOPLE BEHIND THE PROGRAMMING</div><h2>Creator Appreciation</h2><p>Send a free appreciation point boost to the creators you enjoy. Active members can appreciate each creator once per day.</p><div class="crtv-crowpass-grid">'+r.data.map(function(c){var t=map.get(c.id)||{appreciation_points:0,appreciation_count:0};return '<div class="crtv-crowpass-badge">'+(c.avatar_url||c.cover_url?'<img src="'+esc(c.avatar_url||c.cover_url)+'" alt="" loading="lazy">':'<div class="icon">🎬</div>')+'<b>'+esc(c.display_name)+'</b><small>'+esc(c.bio||"CrowRules TV creator")+'</small><strong>'+Number(t.appreciation_points)+' APPRECIATION POINTS</strong><small>'+Number(t.appreciation_count)+' member appreciations</small>'+(user?'<button class="crtv-community-cta" type="button" data-appreciate-creator="'+c.id+'">GIVE 5 POINTS</button>':'<a class="crtv-community-cta" href="membership.html">JOIN FREE TO APPRECIATE</a>')+'</div>';}).join("")+'</div><div class="crtv-community-status" id="crtv-appreciation-status"></div></article>';
 (document.getElementById("crtv-hall-of-fame")||document.getElementById("crtv-annual-ceremony")||hero).insertAdjacentElement("afterend",mount);
 mount.querySelectorAll("[data-appreciate-creator]").forEach(function(btn){btn.addEventListener("click",async function(){btn.disabled=true;var result=await db.rpc("crtv_appreciate_creator",{p_creator_id:btn.dataset.appreciateCreator}),status=mount.querySelector("#crtv-appreciation-status");if(result.error){status.textContent=result.error.message;btn.disabled=false;}else{status.textContent=result.data.message;btn.textContent="APPRECIATION SENT";}});});
}

function boot(){
 style();
 if(document.body.dataset.page==="home"){loadHomePoll();loadCommunityPulse();loadAwardVoting();loadAwardResults();loadAnnualCeremony();loadHallOfFame();loadCreatorAppreciation();homeTimer=setInterval(function(){loadHomePoll();loadCommunityPulse();loadAwardVoting();loadAwardResults();loadAnnualCeremony();loadHallOfFame();loadCreatorAppreciation();},30000);var homeRoot=document.getElementById("app");if(homeRoot){var homeObserver=new MutationObserver(function(){if(homeRoot.querySelector(".neo-hero, .pluto-hero")){if(!document.getElementById("crtv-community-poll"))loadHomePoll();if(!document.getElementById("crtv-community-pulse"))loadCommunityPulse();if(!document.getElementById("crtv-award-voting"))loadAwardVoting();if(!document.getElementById("crtv-award-results"))loadAwardResults();if(!document.getElementById("crtv-annual-ceremony"))loadAnnualCeremony();if(!document.getElementById("crtv-hall-of-fame"))loadHallOfFame();if(!document.getElementById("crtv-creator-appreciation"))loadCreatorAppreciation();}});homeObserver.observe(homeRoot,{childList:true,subtree:true});}}
 if(document.body.dataset.page==="channel")recordChannelVisit();
 if(document.body.dataset.page==="membership"){
  var observer=new MutationObserver(function(){renderCrowPass();});
  var host=document.getElementById("membership-app");if(host){observer.observe(host,{childList:true,subtree:true});renderCrowPass();}
 }
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",boot,{once:true});else boot();
window.addEventListener("focus",loadHomePoll);
})();