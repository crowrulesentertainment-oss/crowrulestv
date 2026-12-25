(() => {
  "use strict";
  const data = window.CR_TV || {channels:[],programs:[]};
  // Shared Mission Control sync state. These must be declared before hydration/realtime starts.
  let missionClient = null;
  let missionRealtimeChannel = null;
  let missionRealtimeStatus = "DISCONNECTED";
  let missionRefreshTimer = null;
  let missionRefreshRunning = false;
  let missionPollTimer = null;
  const page = document.body.dataset.page || "home";
  // Branded identity loader: short, non-blocking reveal while the network UI initializes.
  document.body.classList.add("crtv-identity-enter");
  const networkLoader=document.createElement("div");
  networkLoader.className="crtv-network-loader";
  networkLoader.setAttribute("role","status");
  networkLoader.setAttribute("aria-label","Loading CrowRules Plus");
  networkLoader.innerHTML='<div class="crtv-loader-mark"><img src="assets/channel-art/crowrules-plus-mark.svg" alt=""></div><div class="crtv-loader-word">CROWRULES<span>+</span></div><div class="crtv-loader-track"><i></i></div><small>CONNECTING TO THE NETWORK · TACOMA / 253</small>';
  document.body.appendChild(networkLoader);
  let networkLoaderDismissed=false;
  const dismissNetworkLoader=()=>{if(networkLoaderDismissed)return;networkLoaderDismissed=true;networkLoader.classList.add("is-leaving");document.body.classList.remove("crtv-identity-enter");window.setTimeout(()=>networkLoader.remove(),420);};
  const networkLoaderFailsafe=window.setTimeout(dismissNetworkLoader,1500);
  const localDateKey = date => {const d=new Date(date.getTime()-date.getTimezoneOffset()*60000);return d.toISOString().slice(0,10);};
  let epgSelectedDate=localDateKey(new Date());
  let guideClockTimer=null;
  let epgViewMode="hourly";
  let epgFilterMode="all";
  let epgSearchTerm="";
  let epgGenreFilter="all";
  let epgFavorites=[];
  let homeHeroTimer=null;
  let homeHeroIndex=0;
  const $ = (s,root=document) => root.querySelector(s);
  const esc = v => String(v ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const safeYoutubeChannelUrl = value => {try{const u=new URL(String(value||""));return u.protocol==="https:"&&(u.hostname.toLowerCase()==="youtube.com"||u.hostname.toLowerCase().endsWith(".youtube.com"))?u.href:"";}catch{return "";}};
  const youtubeSubscribeUrl = value => {const safe=safeYoutubeChannelUrl(value);if(!safe)return "";try{const u=new URL(safe);u.searchParams.set("sub_confirmation","1");return u.href;}catch{return safe;}};
  const channel = id => data.channels.find(c=>c.id===id) || data.channels[0];
  const channelUrl = id => `channel.html?id=${encodeURIComponent(id)}`;
  const nav = () => `<header class="topbar"><a class="brand" href="home.html"><span class="brand-mark"><img class="crtv-brand-emblem" src="assets/channel-art/crowrules-plus-mark.svg" alt=""></span><span class="brand-word">CROWRULES+</span></a><nav class="main-nav" id="main-nav"><a class="${page==="home"?"active":""}" href="home.html">Home</a><a class="${page==="live"?"active":""}" href="live.html">Live TV</a><a class="${page==="guide"?"active":""}" href="guide.html">Channel Guide</a><a class="${page==="ondemand"?"active":""}" href="on-demand.html">On Demand</a><a href="programming.html">Programming</a><a class="${page==="members"?"active":""}" href="members.html">Members</a><a class="${page==="membership"?"active":""}" href="membership.html">Membership</a><a class="${page==="contact"?"active":""}" href="contact.html">Submit Your Playlist</a></nav><div class="nav-actions"><a class="nav-btn" href="guide.html">TV Guide</a><a class="nav-btn nav-mission-link" href="admin/index.html" aria-label="Open Network Mission Control">MISSION CONTROL ↗</a><button class="menu-toggle" id="menu-toggle" aria-label="Toggle navigation">☰</button></div></header>`;
  const footer = () => `<footer class="footer"><div><a class="brand" href="home.html"><span class="brand-mark"><img class="crtv-brand-emblem" src="assets/channel-art/crowrules-plus-mark.svg" alt=""></span><span class="brand-word">CROWRULES+</span></a><p>One company. One universe.</p><small>Tacoma · 253 · South Sound · Pacific Northwest</small></div><div class="footer-links"><a href="live.html">Live TV</a><a href="guide.html">Channel Guide</a><a href="on-demand.html">On Demand</a><a href="members.html">Member Directory</a><a href="membership.html">Free Membership</a><a href="contact.html">Submit Your Playlist</a><a href="admin/index.html">Network Mission Control</a></div><small class="disclaimer">Channel availability and programming depend on configured broadcast sources and published schedules. Not every channel is necessarily transmitting at all times.</small></footer>`;
  const viewerCountMarkup = c => `<span class="channel-viewers" data-viewer-count="${esc(c.id)}" title="Active CrowRules+ viewing sessions"><i></i><b>—</b> WATCHING NOW</span><span class="channel-total-views" data-channel-view-count="${esc(c.id)}" title="Lifetime recorded views for this channel"><b>—</b> ALL-TIME VIEWS</span>`;
  const card = c => `<a class="channel-card" href="${channelUrl(c.id)}" style="--art:url('${esc(c.art)}')"><div class="channel-card-inner"><div>${c.logo_url?`<img class="channel-logo" src="${esc(c.logo_url)}" alt="${esc(c.name)} logo" loading="lazy">`:""}<span class="channel-number">CHANNEL ${esc(c.number)}</span><h3>${esc(c.name)}</h3><p>${esc(c.genre)} · ${esc(c.status)}</p>${viewerCountMarkup(c)}</div><span class="channel-arrow">↗</span></div></a>`;
  const player = c => {
    const hlsReady=c.isLiveOutput===true&&!!c.streamUrl;
    const liveVideo=!hlsReady&&c.broadcastStatus==="on_air"&&c.heartbeatFresh&&c.videoId?c.videoId:"";
    const params=new URLSearchParams(location.search);
    const requestedVideo=String(params.get("video")||"").trim();
    const directVideo=/^[A-Za-z0-9_-]{11}$/.test(requestedVideo)?requestedVideo:"";
    const requestedTitle=String(params.get("title")||"").slice(0,180);
    const directMedia=params.get("media")==="movie"?"movie":"episode";
    const scheduledVideo=directVideo?"":(c.currentProgram?.video_id||"");
    const playlistChoices=(c.playlists||[]).filter(p=>p.id);
    if(!playlistChoices.length&&c.playlistId)playlistChoices.push({title:c.name+" — Main Playlist",id:c.playlistId});
    const requestedPlaylist=params.get("playlist");
    const chosenPlaylist=(requestedPlaylist?playlistChoices.find(p=>p.id===requestedPlaylist):null)||(playlistChoices.length?playlistChoices[0]:null);
    c.selectedPlaylist=chosenPlaylist;
    const sourceId=directVideo?"":(chosenPlaylist?.id||"");
    const scheduleStart=c.currentProgram?.starts_at?Math.max(0,Math.floor((Date.now()-new Date(c.currentProgram.starts_at).getTime())/1000)):0;
    const liveSrc=liveVideo?`https://www.youtube.com/embed/${encodeURIComponent(liveVideo)}?autoplay=1&enablejsapi=1&rel=0&modestbranding=1&playsinline=1&origin=${encodeURIComponent(location.origin)}`:"";
    const directSrc=directVideo?`https://www.youtube.com/embed/${encodeURIComponent(directVideo)}?autoplay=1&enablejsapi=1&origin=${encodeURIComponent(location.origin)}&rel=0&modestbranding=1&playsinline=1`:"";
    const playlistSrc=scheduledVideo?`https://www.youtube.com/embed/${encodeURIComponent(scheduledVideo)}?autoplay=1&start=${scheduleStart}&enablejsapi=1&rel=0&modestbranding=1&playsinline=1&origin=${encodeURIComponent(location.origin)}`:sourceId?`https://www.youtube.com/embed/videoseries?list=${encodeURIComponent(sourceId)}&autoplay=1&enablejsapi=1&origin=${encodeURIComponent(location.origin)}&rel=0&modestbranding=1&playsinline=1`:c.videoId?`https://www.youtube.com/embed/${encodeURIComponent(c.videoId)}?autoplay=1&enablejsapi=1&origin=${encodeURIComponent(location.origin)}&rel=0&modestbranding=1&playsinline=1`:"";
    if(hlsReady&&!directVideo)return `<video id="crtv-stream-player" data-channel="${esc(c.id)}" src="${esc(c.streamUrl)}" controls autoplay muted playsinline preload="auto" poster="${esc(c.art||"")}" aria-label="${esc(c.name)} live stream"></video>`;
    const src=directSrc||liveSrc||playlistSrc;
    return src?`<iframe id="crtv-channel-iframe" data-channel="${esc(c.id)}" data-video="${esc(directVideo)}" data-media-type="${esc(directMedia)}" data-episode-title="${esc(requestedTitle)}" data-direct-video="${directVideo?"true":"false"}" data-live-youtube="${!directVideo&&liveSrc?"true":"false"}" data-scheduled-video="${scheduledVideo?"true":"false"}" data-playlist-order="${directVideo?"none":esc(chosenPlaylist?.playback_order||"oldest_first")}" data-playlist-id="${esc(sourceId)}" data-playlist-rotation="${directVideo?"direct":esc(c.playlistRotationMode||"sequential")}" src="${src}" title="${esc(directVideo?requestedTitle||c.name:c.name)} on CrowRules+" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" loading="eager" referrerpolicy="strict-origin-when-cross-origin"></iframe>`:
      `<div class="player-placeholder"><div class="signal">◉</div><span class="eyebrow">CHANNEL ${esc(c.number)} · ${esc(c.genre)}</span><h2>${esc(c.name)}</h2><p>No YouTube Live broadcast or YouTube playlist is configured for this channel. Add the active YouTube Live video ID in Featured Video ID and connect a playlist in Mission Control.</p><a class="btn-secondary" href="admin/index.html">Configure YouTube sources ↗</a></div>`;
  };
  const home = () => {
    const hero=channel("tacoma-nights"), recent=readStore("crtv-recent",[]).map(id=>channel(id)).filter(Boolean);
    const today=new Date(), christmasVisible=today.getMonth()===11&&today.getDate()>=1&&today.getDate()<=27;
    const christmasGreeting=christmasVisible?'<section class="crtv-christmas-greeting" aria-label="CrowRules+ Christmas greeting"><div class="crtv-snowfall" aria-hidden="true">'+Array.from({length:24},(_,i)=>'<i style="--flake-left:'+((i*37)%100)+'%;--flake-delay:-'+((i*7)%19)+'s;--flake-duration:'+(9+(i%8))+'s;--flake-size:'+(3+(i%5))+'px"></i>').join("")+'</div><div class="crtv-christmas-copy"><span class="crtv-christmas-eyebrow">✦ A HOLIDAY MESSAGE FROM CROWRULES+ ✦</span><h2>Merry <em>Christmas!</em></h2><p>From our CrowRules family to yours, wishing you a joyful Christmas filled with peace, laughter, and moments worth sharing. Thank you for being part of our community. Here’s to more stories, creators, and memories together.</p><span class="crtv-christmas-signoff">ONE COMPANY. ONE UNIVERSE. · TACOMA, WASHINGTON</span></div><div class="crtv-christmas-ornament" aria-hidden="true">✦</div></section>':'';
    const channels=data.channels||[], episodes=(data.schedule||[]).filter(p=>p.video_id&&p.is_published!==false).sort((a,b)=>new Date(b.starts_at)-new Date(a.starts_at)).slice(0,8);
    const originals=[{id:"tacoma-nights",title:"Tacoma Nights",tag:"THE CITY · THE STORIES · THE PEOPLE",art:"assets/channel-art/tacoma-nights.svg",number:"01"},{id:"back-deck-live",title:"Back Deck Live",tag:"REAL PEOPLE · REAL TALK · LIVE",art:"assets/channel-art/back-deck-live.svg",number:"02"},{id:"crowrules-originals",title:"D&J Show",tag:"TWO VOICES · ONE CONVERSATION",art:"assets/channel-art/dj-show.svg",number:"03"},{id:"sports-beyond",title:"Gaming",tag:"PLAY · CONNECT · LEVEL UP",art:"assets/channel-art/gaming.svg",number:"04"}];
    const nextFor=c=>(data.schedule||[]).filter(item=>item.channel_id===c.id&&new Date(item.starts_at).getTime()>Date.now()).sort((a,b)=>new Date(a.starts_at)-new Date(b.starts_at))[0];
    const time=value=>value?new Date(value).toLocaleTimeString([],{hour:"numeric",minute:"2-digit"}):"";
    return `${nav()}<main class="crp-home page-wrap">
      <section class="crp-masthead">
        <div class="crp-masthead-copy"><span class="crp-overline"><i class="live-dot"></i> INDEPENDENT STREAMING · TACOMA, WASHINGTON</span><h1>Not just another<br><em>streaming service.</em></h1><p>A home for original shows, independent creators, community voices and the next generation of Pacific Northwest entertainment.</p><div class="crp-actions actions"><a class="crp-button crp-button-hot" href="live.html">ENTER THE NETWORK <b>↗</b></a><a class="crp-button crp-button-quiet" href="contact.html">BRING YOUR CHANNEL <b>＋</b></a></div><div class="crp-proof"><span>01 <b>FREE TO WATCH</b></span><span>02 <b>CREATOR-POWERED</b></span><span>03 <b>ROOTED IN THE 253</b></span></div></div>
        <div class="crp-masthead-art" aria-hidden="true"><div class="crp-art-image" style="background-image:url('${esc(hero.art)}')"></div><div class="crp-art-shade"></div><div class="crp-art-stamp"><b>CR<span>+</span></b><small>THE SIGNAL<br>IS YOURS</small></div><div class="crp-art-caption"><span>THE CROWRULES+ NETWORK</span><b>ONE COMPANY.<br>ONE UNIVERSE.</b></div></div>
        <div class="crp-masthead-bottom"><span>253 / SOUTH SOUND / PACIFIC NORTHWEST</span><span>INDEPENDENT STORIES. SHARED CULTURE.</span></div>
      </section>
      ${christmasGreeting}
      <section class="crp-pulse" aria-label="Network activity"><div class="crp-pulse-label"><i class="live-dot"></i><span>NETWORK PULSE</span></div><div><b data-total-current-viewers>—</b><small>WATCHING NOW</small></div><div><b data-total-channel-views>—</b><small>ALL-TIME VIEWS</small></div><a href="guide.html">WHAT'S ON THE NETWORK <span>↗</span></a></section>
      <section class="crp-feature" data-home-hero data-hero-index="0">
        <div class="crp-feature-art" data-home-hero-art style="background-image:url('${esc(hero.art)}')"></div><div class="crp-feature-shade"></div>
        <div class="crp-feature-content" data-home-hero-copy><span class="crp-overline" data-home-hero-label>FEATURED ON CROWRULES+</span><h2 data-home-hero-title>TACOMA NIGHTS</h2><p data-home-hero-description>The city. The stories. The people. Discover the voices and moments that make the South Sound one of a kind.</p><div class="crp-actions actions"><a class="crp-button crp-button-hot" data-home-hero-watch href="${channelUrl(hero.id)}">WATCH THE FEATURE <b>▶</b></a><a class="crp-button crp-button-quiet" href="programming.html">EXPLORE ORIGINALS</a></div><div class="crp-feature-pager" data-home-hero-pager aria-label="Featured channel selector"></div></div>
        <div class="crp-feature-index"><span>THE FEATURED SIGNAL</span><b>CR+ <i>SELECTS</i></b><small>TACOMA · 253</small></div>
      </section>
      <section class="crp-section crp-discover" id="crp-discover"><div class="crp-section-heading"><div><span class="crp-overline">TUNE INTO SOMETHING</span><h2>Find your <em>frequency.</em></h2><p>Every channel opens a different door. Find the one that speaks to you.</p></div><label class="crp-search"><span>⌕</span><input id="neo-channel-search" type="search" placeholder="Search shows, channels or genres…" autocomplete="off" aria-label="Search CrowRules+"></label></div>
        <div class="crp-filters" id="neo-genre-filters"><button class="active" type="button" data-neo-genre="all">ALL SIGNALS</button>${[...new Set(channels.map(c=>c.genre).filter(Boolean))].map(g=>'<button type="button" data-neo-genre="'+esc(g)+'">'+esc(g.toUpperCase())+'</button>').join("")}</div>
        <div class="crp-channel-results neo-results" id="neo-channel-results"></div><div class="crp-results-foot"><span id="neo-results-count">${channels.length} CHANNELS IN THE LINEUP</span><a href="live.html">VIEW EVERY CHANNEL ↗</a></div>
      </section>
      <section class="crp-originals"><div class="crp-originals-intro"><span class="crp-overline">MADE OF DIFFERENT PERSPECTIVES</span><h2>Originals with<br><em>a point of view.</em></h2><p>Distinct shows, unmistakable voices and stories that belong to this network.</p><a href="programming.html">THE ORIGINALS COLLECTION ↗</a></div><div class="crp-poster-wall">${originals.map(item=>'<a class="crp-poster" href="'+channelUrl(item.id)+'" style="--poster-art:url(\''+item.art+'\')" aria-label="Explore '+esc(item.title)+'"><span>'+item.number+' / CROWRULES+ ORIGINAL</span><b>'+esc(item.title)+'</b><small>'+esc(item.tag)+'</small><i>DISCOVER ↗</i></a>').join("")}</div></section>
      <section class="crp-schedule"><div class="crp-schedule-intro"><span class="crp-overline">THE NETWORK NEVER STANDS STILL</span><h2>Now playing.<br><em>Coming up next.</em></h2><p>Follow the live schedule and find your next watch across the network.</p><a href="guide.html">OPEN THE FULL CHANNEL GUIDE ↗</a></div><div class="crp-schedule-list">${channels.map(c=>{const p=c.currentProgram,n=nextFor(c);if(!p&&!n)return "";return '<a class="crp-schedule-row" href="'+channelUrl(c.id)+'"><span class="crp-channel-no">'+esc(c.number)+'</span><span class="crp-schedule-name"><b>'+esc(c.name)+'</b>'+(p?'<small class="is-now"><i></i> ON NOW · '+esc(p.title)+'</small>':'')+(n?'<small>UP NEXT · '+esc(time(n.starts_at))+' · '+esc(n.title)+'</small>':'')+'</span><i>WATCH ↗</i></a>';}).filter(Boolean).slice(0,7).join("")||'<p class="crp-empty">The next wave of programming is being added to the schedule.</p>'}</div></section>
      ${episodes.length?'<section class="crp-episodes"><div class="crp-section-heading"><div><span class="crp-overline">FROM THE PROGRAMMING DESK</span><h2>Fresh from <em>the network.</em></h2><p>Recently scheduled episodes and featured programming.</p></div><a href="guide.html">SEE THE SCHEDULE ↗</a></div><div class="crp-episode-grid">'+episodes.map((p,i)=>{const c=channel(p.channel_id);return '<a class="crp-episode" href="https://www.youtube.com/watch?v='+encodeURIComponent(p.video_id)+'" target="_blank" rel="noopener noreferrer"><div style="background-image:url(\'https://i.ytimg.com/vi/'+encodeURIComponent(p.video_id)+'/hqdefault.jpg\')"><span>FEATURED '+String(i+1).padStart(2,"0")+'</span><b>▶</b></div><strong>'+esc(p.title)+'</strong><small>'+esc(c?.name||"CROWRULES+")+'</small></a>';}).join("")+'</div></section>':''}
      ${recent.length?'<section class="crp-recent"><div><span class="crp-overline">PICK UP WHERE YOU LEFT OFF</span><h2>Your recent <em>channels.</em></h2></div><div class="crp-recent-list">'+recent.map(c=>'<a href="'+channelUrl(c.id)+'"><span>CH '+esc(c.number)+'</span><b>'+esc(c.name)+'</b><i>CONTINUE ↗</i></a>').join("")+'</div></section>':''}
      <section class="crp-invite"><div><span class="crp-overline">THIS NETWORK IS OPEN</span><h2>Don't just watch<br><em>the culture. Help create it.</em></h2><p>CrowRules+ is built to make room for independent creators, community programming and new perspectives. Bring your YouTube playlist and apply to join the network.</p><div class="crp-actions"><a class="crp-button crp-button-hot" href="contact.html">APPLY TO JOIN THE NETWORK <b>↗</b></a><a class="crp-button crp-button-quiet" href="membership.html">BECOME A MEMBER</a></div></div><div class="crp-invite-mark"><b>CR<span>+</span></b><small>YOUR VOICE.<br>YOUR CHANNEL.<br>OUR NETWORK.</small></div></section>
      <section class="crp-bottom-nav"><a href="live.html"><b>LIVE TV</b><small>Explore the channels</small><i>↗</i></a><a href="guide.html"><b>CHANNEL GUIDE</b><small>See what's on</small><i>↗</i></a><a href="on-demand.html"><b>ON DEMAND</b><small>Find something to watch</small><i>↗</i></a><a href="contact.html"><b>JOIN THE NETWORK</b><small>Submit your playlist</small><i>↗</i></a></section>
    </main>${footer()}`;
  };
  const live = () => `${nav()}<main class="page-wrap"><section class="rail-section live-directory"><div class="rail-heading"><div><h2>All Channels</h2><p>Six free channels. One universe of programming.</p></div><span class="pluto-kicker">CROWRULES+</span></div><div class="live-tools"><input id="channel-search" type="search" placeholder="Search channels, shows or genres…" aria-label="Search channels"><select id="genre-filter" aria-label="Filter channels by genre"><option value="all">All genres</option>${[...new Set(data.channels.map(c=>c.genre))].map(g=>`<option value="${esc(g)}">${esc(g)}</option>`).join("")}</select><button class="filter-chip active" id="favorites-filter" type="button">♡ Favorites</button></div><div class="channel-grid" id="live-channel-grid">${data.channels.map(card).join("")}</div><p class="live-count" id="live-count">Showing ${data.channels.length} channels</p></section></main>${footer()}`;
  function openProgramDetails(p,ch){
    const old=$("#epg-interaction-modal");if(old)old.remove();
    const start=new Date(p.starts_at),end=new Date(p.ends_at),minutes=Math.max(1,Math.round((end-start)/60000));
    const duration=minutes>=60?Math.floor(minutes/60)+"h"+(minutes%60?" "+minutes%60+"m":""):minutes+" min";
    const modal=document.createElement("div");modal.id="epg-interaction-modal";modal.className="epg-modal-backdrop";modal.innerHTML='<section class="epg-modal" role="dialog" aria-modal="true" aria-label="Program details"><button type="button" class="epg-modal-close" aria-label="Close">×</button><span class="eyebrow">PROGRAM DETAILS · '+esc(ch.name)+'</span><h2>'+esc(p.title)+'</h2><div class="epg-modal-meta">'+start.toLocaleString([],{weekday:"long",month:"long",day:"numeric",hour:"numeric",minute:"2-digit"})+' – '+end.toLocaleTimeString([],{hour:"numeric",minute:"2-digit"})+' · '+duration+'</div><p>'+esc(p.description||"A scheduled program on CrowRules+.")+'</p><div class="epg-modal-actions"><button type="button" data-epg-preview-channel="'+esc(ch.id)+'">PREVIEW CHANNEL</button><a href="'+channelUrl(ch.id)+'">WATCH CHANNEL ↗</a>'+(p.video_id?'<a href="https://www.youtube.com/watch?v='+encodeURIComponent(p.video_id)+'" target="_blank" rel="noopener noreferrer">OPEN EPISODE ↗</a>':"")+'</div></section>';
    document.body.appendChild(modal);modal.querySelector(".epg-modal-close").focus();modal.addEventListener("click",e=>{if(e.target===modal||e.target.closest(".epg-modal-close"))modal.remove();});
  }
  function openGuidePreview(ch){
    const old=$("#epg-interaction-modal");if(old)old.remove();
    const p=ch.currentProgram||null,video=p?.video_id||ch.videoId||"";
    const source=video?"https://www.youtube.com/embed/"+encodeURIComponent(video)+"?autoplay=1&mute=1&rel=0":(ch.playlistId||ch.playlists?.[0]?.id)?"https://www.youtube.com/embed/videoseries?list="+encodeURIComponent(ch.playlistId||ch.playlists[0].id)+"&autoplay=1&mute=1&rel=0":"";
    const modal=document.createElement("div");modal.id="epg-interaction-modal";modal.className="epg-modal-backdrop";modal.innerHTML='<section class="epg-modal epg-preview-modal" role="dialog" aria-modal="true" aria-label="Channel preview"><button type="button" class="epg-modal-close" aria-label="Close">×</button><span class="eyebrow">CHANNEL PREVIEW · CH '+esc(ch.number)+'</span><h2>'+esc(ch.name)+'</h2>'+(source?'<div class="epg-preview-frame"><iframe src="'+source+'" title="'+esc(ch.name)+' preview" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen loading="lazy"></iframe></div>':'<p>This channel does not have a previewable YouTube source configured yet.</p>')+'<div class="epg-modal-actions"><a href="'+channelUrl(ch.id)+'">OPEN FULL CHANNEL ↗</a></div></section>';
    document.body.appendChild(modal);modal.querySelector(".epg-modal-close").focus();modal.addEventListener("click",e=>{if(e.target===modal||e.target.closest(".epg-modal-close")){const frame=modal.querySelector("iframe");if(frame)frame.src="about:blank";modal.remove();}});
  }
  const guide = () => {
    const now=Date.now();
    const allPublished=(Array.isArray(data.schedule)?data.schedule:[]).filter(p=>p.is_published!==false&&Number.isFinite(new Date(p.starts_at).getTime())&&Number.isFinite(new Date(p.ends_at).getTime())&&new Date(p.ends_at)>new Date(p.starts_at)).sort((a,b)=>new Date(a.starts_at)-new Date(b.starts_at));
    const published=allPublished.filter(p=>new Date(p.ends_at).getTime()>now);
    const fmt=value=>{const d=new Date(value);return Number.isNaN(d.getTime())?"Time TBA":d.toLocaleTimeString([],{hour:"numeric",minute:"2-digit"});};
    const countdown=(target,label)=>'<span class="epg-countdown" data-countdown="'+new Date(target).getTime()+'" data-countdown-label="'+esc(label)+'">'+label+' '+formatCountdown(target)+'</span>';
    const formatCountdown=target=>{const ms=Math.max(0,new Date(target).getTime()-Date.now()),total=Math.floor(ms/1000),h=Math.floor(total/3600),m=Math.floor(total%3600/60),s=total%60;return h?String(h).padStart(2,"0")+":"+String(m).padStart(2,"0")+":"+String(s).padStart(2,"0"):String(m).padStart(2,"0")+":"+String(s).padStart(2,"0");};
    const channelRows=data.channels.map(c=>{
      const entries=published.filter(p=>p.channel_id===c.id);
      const current=entries.find(p=>new Date(p.starts_at).getTime()<=now&&new Date(p.ends_at).getTime()>now);
      const next=entries.filter(p=>new Date(p.starts_at).getTime()>now).slice(0,5);
      const status=current?"ON NOW":next.length?"UP NEXT":"NO SCHEDULE";
      const currentBlock=current?'<article class="epg-program epg-current"><div class="epg-program-top"><span class="epg-state"><i></i> ON NOW</span><span>'+fmt(current.starts_at)+' – '+fmt(current.ends_at)+'</span></div><h3>'+esc(current.title)+'</h3><p>'+(current.description?esc(current.description):"Scheduled on "+esc(c.name))+'</p>'+countdown(current.ends_at,"ENDS IN")+(current.video_id?'<a class="text-link" href="https://www.youtube.com/watch?v='+encodeURIComponent(current.video_id)+'" target="_blank" rel="noopener">Watch episode ↗</a>':"")+'</article>':'<article class="epg-program epg-empty"><div class="epg-state">NO PROGRAM ON AIR</div><h3>No current listing</h3><p>Only published schedule entries appear as scheduled programming.</p></article>';
      const nextBlock=next.length?'<div class="epg-upnext"><div class="epg-upnext-heading">UP NEXT <span>'+next.length+' UPCOMING</span></div>'+next.map((p,i)=>'<article class="epg-next-item"><div class="epg-next-time">'+fmt(p.starts_at)+'</div><div class="epg-next-copy"><b>'+esc(p.title)+'</b><small>'+fmt(p.starts_at)+' – '+fmt(p.ends_at)+'</small></div><div class="epg-next-count">'+(i===0?countdown(p.starts_at,"STARTS IN"):"")+'</div>'+(p.video_id?'<a class="text-link" href="https://www.youtube.com/watch?v='+encodeURIComponent(p.video_id)+'" target="_blank" rel="noopener">Episode ↗</a>':"")+'</article>').join("")+'</div>':'<div class="epg-upnext epg-no-upnext">No upcoming programs published for this channel.</div>';
      return '<section class="epg-channel" data-epg-channel="'+esc(c.id)+'" data-epg-name="'+esc(c.name.toLowerCase())+'" data-epg-genre="'+esc((c.genre||"").toLowerCase())+'" data-epg-on-now="'+(current?"true":"false")+'" data-epg-upcoming="'+(next.length?"true":"false")+'" id="epg-'+esc(c.id)+'"><a class="epg-channel-brand" href="'+channelUrl(c.id)+'" style="--art:url(\''+esc(c.art)+'\')"><span>CHANNEL '+esc(c.number)+'</span><b>'+esc(c.name)+'</b><small>'+esc(c.genre)+'</small>'+viewerCountMarkup(c)+'<em>WATCH CHANNEL ↗</em></a><div class="epg-channel-schedule"><div class="epg-channel-heading"><div><span class="eyebrow">'+status+'</span><h2>'+esc(c.name)+'</h2></div><div class="epg-channel-actions"><button type="button" data-epg-preview-channel="'+esc(c.id)+'">PREVIEW</button><button type="button" data-epg-favorite="'+esc(c.id)+'" class="epg-favorite-toggle">'+(epgFavorites.includes(c.id)?"♥":"♡")+'</button><span class="epg-local-time">'+(current?"CURRENT PROGRAM":next.length?"NEXT PROGRAM":"GUIDE STATUS")+'</span></div></div><div class="epg-current-grid">'+currentBlock+nextBlock+'</div></div></section>';
    }).join("");
    const dayStart=new Date(epgSelectedDate+"T00:00:00");
    const dayEnd=new Date(dayStart.getTime()+86400000);
    const dayTitle=dayStart.toLocaleDateString([],{weekday:"long",month:"long",day:"numeric",year:"numeric"});
    const dayPrograms=allPublished.filter(p=>new Date(p.starts_at)<dayEnd&&new Date(p.ends_at)>dayStart);
    const firstProgram=dayPrograms.slice().sort((a,b)=>new Date(a.starts_at)-new Date(b.starts_at))[0];
    const viewingToday=epgSelectedDate===localDateKey(new Date());
    const timelineStart=viewingToday?new Date(now-3*3600000):(firstProgram?new Date(firstProgram.starts_at):new Date(dayStart));
    timelineStart.setMinutes(0,0,0);
    const timelineEnd=new Date(timelineStart.getTime()+12*3600000);
    const timelineDuration=timelineEnd.getTime()-timelineStart.getTime();
    const timelinePrograms=allPublished.filter(p=>new Date(p.starts_at)<timelineEnd&&new Date(p.ends_at)>timelineStart);
    const showNowLine=viewingToday&&now>=timelineStart.getTime()&&now<timelineEnd.getTime();
    const nowPosition=Math.max(0,Math.min(100,((now-timelineStart.getTime())/timelineDuration)*100));
    const initialScrollRatio=showNowLine?nowPosition/100:(firstProgram?Math.max(0,Math.min(1,(new Date(firstProgram.starts_at).getTime()-timelineStart.getTime())/timelineDuration)):0);
    const hourLabel=hour=>hour===0?"12 AM":hour<12?hour+" AM":hour===12?"12 PM":(hour-12)+" PM";
    const scheduleStartLabel=timelineStart.toLocaleTimeString([],{hour:"numeric",minute:"2-digit"});
    const scheduleEndLabel=timelineEnd.toLocaleTimeString([],{hour:"numeric",minute:"2-digit"});
    const hourHeaders=Array.from({length:12},(_,h)=>{const hour=(timelineStart.getHours()+h)%24;return '<div class="epg-hour-label" style="left:'+((h/12)*100)+'%">'+hourLabel(hour)+'</div>';}).join("");
    try{epgFavorites=JSON.parse(localStorage.getItem("crtv-epg-favorites")||"[]");if(!Array.isArray(epgFavorites))epgFavorites=[];}catch{epgFavorites=[];}
    const genreHue=value=>{let h=0;for(const ch of String(value||"Other"))h=(h*31+ch.charCodeAt(0))%360;return h;};
    const timelineRows=data.channels.map(c=>{
      const blocks=timelinePrograms.filter(p=>p.channel_id===c.id).map(p=>{
        const start=Math.max(new Date(p.starts_at).getTime(),timelineStart.getTime());
        const end=Math.min(new Date(p.ends_at).getTime(),timelineEnd.getTime());
        const left=((start-timelineStart.getTime())/timelineDuration)*100;
        const width=Math.max(((end-start)/timelineDuration)*100,.15);
        const timeRange=new Date(p.starts_at).toLocaleTimeString([],{hour:"numeric",minute:"2-digit"})+" – "+new Date(p.ends_at).toLocaleTimeString([],{hour:"numeric",minute:"2-digit"});
        const minutes=Math.max(1,Math.round((new Date(p.ends_at)-new Date(p.starts_at))/60000));
        const duration=minutes>=60?Math.floor(minutes/60)+"h"+(minutes%60?" "+minutes%60+"m":""):minutes+" min";
        const isNow=start<=now&&end>now;
        const hue=genreHue(p.genre||c.genre);
        return '<button type="button" class="epg-timeline-program '+(isNow?"is-now":"")+'" data-epg-program="'+esc(p.id||"")+'" data-epg-channel-id="'+esc(c.id)+'" data-genre-hue="'+hue+'" style="--epg-hue:'+hue+';left:'+left+'%;width:'+width+'%" title="'+esc(p.title)+' · '+esc(timeRange)+' · '+duration+'"><b>'+esc(p.title)+'</b><small>'+esc(timeRange)+' · '+duration+'</small></button>';
      }).join("");
      return '<div class="epg-timeline-row" data-epg-channel="'+esc(c.id)+'" data-epg-name="'+esc(c.name.toLowerCase())+'" data-epg-genre="'+esc((c.genre||"").toLowerCase())+'"><div class="epg-timeline-channel-tools"><a class="epg-timeline-channel" href="'+channelUrl(c.id)+'" title="Watch '+esc(c.name)+'"><span class="epg-channel-logo" style="background-image:url(\''+esc(c.art||"")+'\')"><b>'+esc(c.number)+'</b></span><span class="epg-channel-label">'+esc(c.name)+'</span><small class="epg-channel-tune">TUNE ↗</small></a><div class="epg-timeline-actions"><button class="epg-mini-action" type="button" data-epg-preview-channel="'+esc(c.id)+'">PREVIEW</button><button class="epg-favorite-toggle '+(epgFavorites.includes(c.id)?"is-favorite":"")+'" type="button" data-epg-favorite="'+esc(c.id)+'" aria-label="Toggle favorite channel">'+(epgFavorites.includes(c.id)?"♥":"♡")+'</button></div></div><div class="epg-timeline-track">'+(showNowLine?'<span class="epg-now-line" style="left:'+nowPosition+'%" aria-label="Current time"></span>':"")+blocks+'</div></div>';
    }).join("");
    const timelineMarkup='<section class="epg-timeline-section"><div class="epg-timeline-heading"><div><span class="eyebrow">12 HOURLY SLOTS · 12 HOURS</span><h2>12-HOUR CHANNEL SCHEDULE</h2><p>'+scheduleStartLabel+' – '+scheduleEndLabel+' · Starts with the first scheduled video; all channels stay aligned.</p></div><div class="epg-day-controls"><button type="button" id="epg-guide-fullscreen" aria-label="Open full-screen channel guide">⛶ FULL SCREEN</button><button type="button" id="epg-day-prev" aria-label="Previous day">←</button><input type="date" id="epg-day-picker" value="'+esc(epgSelectedDate)+'" aria-label="Choose guide date"><button type="button" id="epg-day-next" aria-label="Next day">→</button></div></div><div class="epg-timeline-date">'+esc(dayTitle)+' <span id="epg-live-time">'+(viewingToday?'LOCAL TIME · '+new Date(now).toLocaleTimeString([],{hour:"numeric",minute:"2-digit",second:"2-digit"}):'HISTORICAL SCHEDULE')+'</span><span>'+timelinePrograms.length+' scheduled entries</span></div><div class="epg-timeline-scroll" data-initial-scroll-ratio="'+initialScrollRatio+'"><div class="epg-timeline-canvas"><div class="epg-timeline-axis"><div class="epg-timeline-axis-channel">CHANNEL</div><div class="epg-timeline-axis-track">'+hourHeaders+'</div></div>'+(timelineRows||'<div class="empty">No active channels available.</div>')+'</div></div><div class="epg-timeline-legend"><span><i class="epg-legend-now"></i> Currently scheduled</span><span><i class="epg-legend-program"></i> Published program</span><span>Empty space = no published schedule</span></div></section>';
    const dailyMarkup='<section class="epg-period-view"><div class="epg-period-heading"><div><span class="eyebrow">DAILY PROGRAMMING</span><h2>'+esc(dayStart.toLocaleDateString([],{weekday:"long",month:"long",day:"numeric",year:"numeric"}))+'</h2><p>Published programs for the selected date, grouped by channel.</p></div><div class="epg-day-controls"><button type="button" id="epg-day-prev" aria-label="Previous day">←</button><input type="date" id="epg-day-picker" value="'+esc(epgSelectedDate)+'" aria-label="Choose daily guide date"><button type="button" id="epg-day-next" aria-label="Next day">→</button></div></div>'+data.channels.map(c=>{const items=dayPrograms.filter(p=>p.channel_id===c.id).sort((a,b)=>new Date(a.starts_at)-new Date(b.starts_at));return '<article class="epg-period-channel"><h3>'+esc(c.number)+' · '+esc(c.name)+'</h3>'+(items.length?items.map(p=>'<a class="epg-period-program" href="'+channelUrl(c.id)+'"><time>'+new Date(p.starts_at).toLocaleTimeString([],{hour:"numeric",minute:"2-digit"})+' – '+new Date(p.ends_at).toLocaleTimeString([],{hour:"numeric",minute:"2-digit"})+'</time><b>'+esc(p.title)+'</b></a>').join(""):'<p class="muted">No published programs this day.</p>')+'</article>';}).join("")+'</section>';
    const monthStart=new Date(dayStart.getFullYear(),dayStart.getMonth(),1);
    const monthEnd=new Date(dayStart.getFullYear(),dayStart.getMonth()+1,1);
    const monthDays=Array.from({length:Math.ceil((monthEnd-monthStart)/86400000)+new Date(monthStart).getDay()},(_,i)=>{const d=new Date(monthStart);d.setDate(i-new Date(monthStart).getDay()+1);const inMonth=d.getMonth()===monthStart.getMonth();const key=localDateKey(d);const items=allPublished.filter(p=>localDateKey(new Date(p.starts_at))===key);return '<button type="button" class="epg-month-day '+(inMonth?"":"outside-month")+(key===epgSelectedDate?" selected":"")+'" data-epg-date="'+key+'"><span>'+d.getDate()+'</span><b>'+items.length+'</b><small>'+ (items.length===1?"program":"programs")+'</small></button>';}).join("");
    const monthlyMarkup='<section class="epg-period-view"><div class="epg-period-heading"><div><span class="eyebrow">MONTHLY PROGRAMMING</span><h2>'+esc(monthStart.toLocaleDateString([],{month:"long",year:"numeric"}))+'</h2><p>Select a date to open its daily listings.</p></div></div><div class="epg-month-grid">'+["SUN","MON","TUE","WED","THU","FRI","SAT"].map(d=>'<b class="epg-month-weekday">'+d+'</b>').join("")+monthDays+'</div></section>';
    const scheduledCount=published.length;
    const nowLabel=new Date().toLocaleString([],{weekday:"long",month:"long",day:"numeric",hour:"numeric",minute:"2-digit",second:"2-digit"});
    return `${nav()}<main class="page-wrap epg-page"><section class="epg-hero"><div class="epg-hero-copy"><span class="eyebrow">CROWRULES+ · PACIFIC NORTHWEST BROADCAST NETWORK</span><span class="epg-hero-overline"><i></i> NETWORK PROGRAMMING · LOCAL TIME</span><h1>THE <em>LIVE</em> TV GUIDE</h1><p>Explore what's on now, discover what's next, and navigate every channel across the CrowRules+ network.</p><div class="epg-hero-links"><a href="live.html">WATCH LIVE TV ↗</a><a href="channel.html">EXPLORE CHANNELS ↗</a></div></div><div class="epg-clock"><span>LOCAL NETWORK TIME</span><b id="epg-clock">${esc(nowLabel)}</b><small><i class="live-dot"></i> CLOCK UPDATES AUTOMATICALLY</small></div></section><section class="epg-summary"><div><b>${data.channels.length}</b><span>ACTIVE CHANNELS</span></div><div><b>${scheduledCount}</b><span>PUBLISHED SCHEDULE ITEMS</span></div><div><b>${data.channels.filter(c=>published.some(p=>p.channel_id===c.id&&new Date(p.starts_at)<=now&&new Date(p.ends_at)>now)).length}</b><span>PROGRAMS ON NOW</span></div><div><b id="epg-next-count">${published.filter(p=>new Date(p.starts_at)>now).length}</b><span>UPCOMING LISTINGS</span></div><a href="admin/index.html" class="btn-secondary">MISSION CONTROL ↗</a></section><div class="epg-live-sync"><span class="channel-realtime-indicator" id="realtime-connection">CONNECTING TO LIVE UPDATES</span><span>Schedule changes publish here automatically. Countdown clocks refresh every second.</span></div><section class="epg-discovery"><div class="epg-discovery-heading"><div><span class="eyebrow">FIND YOUR NEXT FAVORITE</span><h2>EXPLORE THE LINEUP</h2><p>Search the network or narrow the guide by programming status and genre.</p></div><span class="epg-discovery-count">${data.channels.length} CHANNELS</span></div><div class="epg-guide-tools"><label class="epg-search"><span>SEARCH</span><input id="epg-channel-search" type="search" placeholder="Channel, genre or show…" value="${esc(epgSearchTerm)}"></label><label class="epg-genre-select"><span>GENRE</span><select id="epg-genre-filter"><option value="all">All genres</option>${[...new Set(data.channels.map(c=>c.genre).filter(Boolean))].sort().map(g=>'<option value="'+esc(g.toLowerCase())+'" '+(epgGenreFilter===g.toLowerCase()?"selected":"")+'>'+esc(g)+'</option>').join("")}</select></label><div class="epg-filter-chips"><button type="button" data-epg-filter="all" class="${epgFilterMode==="all"?"active":""}">ALL CHANNELS</button><button type="button" data-epg-filter="now" class="${epgFilterMode==="now"?"active":""}">ON NOW</button><button type="button" data-epg-filter="upcoming" class="${epgFilterMode==="upcoming"?"active":""}">UP NEXT</button></div></div><div class="epg-filter-result" id="epg-filter-result">Showing all ${data.channels.length} channels</div><div class="epg-personal-tools"><button type="button" id="epg-favorites-toggle">♡ FAVORITE CHANNELS</button><span>Saved on this device · <b id="epg-favorite-count">${epgFavorites.length}</b></span></div><section class="epg-personal-schedule" id="epg-personal-schedule"><span class="eyebrow">YOUR NETWORK</span><h3>YOUR VIEWING SCHEDULE</h3><div id="epg-personal-items">${epgFavorites.length?"Loading your favorites…":"Favorite channels to build a personal schedule."}</div></section></section><div class="epg-view-switch" role="group" aria-label="TV guide view"><button type="button" data-epg-view="hourly" class="${epgViewMode==="hourly"?"active":""}">HOURLY</button><button type="button" data-epg-view="daily" class="${epgViewMode==="daily"?"active":""}">DAILY</button><button type="button" data-epg-view="monthly" class="${epgViewMode==="monthly"?"active":""}">MONTHLY</button></div>${epgViewMode==="hourly"?timelineMarkup:epgViewMode==="daily"?dailyMarkup:monthlyMarkup}<section class="epg-channel-list">${channelRows||'<div class="empty">No active channels are currently published.</div>'}</section><div class="notice">Program times use your device’s local time zone. The guide displays published schedules; a scheduled listing does not independently confirm that a live stream is transmitting.</div><section class="section guide-video-library-section"><div class="section-head"><div><h2>Episode Library</h2><p>Browse actual video titles from connected channel playlists.</p></div></div><div id="guide-video-library"><div class="guide-video-loading">Connecting to YouTube playlists…</div></div></section></main>${footer()}`;
  };
  const ondemand = () => `${nav()}<main class="page-wrap"><section class="section"><div class="section-head"><div><h2>On Demand</h2><p>Browse the network's channel destinations and featured series.</p></div></div><div class="catalog-grid">${data.programs.map(p=>{const c=channel(p.channelId);return `<article class="catalog-card"><a href="${channelUrl(c.id)}"><img src="${esc(p.image)}" alt="${esc(p.title)}" loading="lazy"><div class="catalog-copy"><span class="eyebrow">${esc(c.number)} · ${esc(c.name)}</span><h3>${esc(p.title)}</h3><p>${esc(p.description)}</p>${viewerCountMarkup(c)}<span class="text-link">Watch on CrowRules+ ↗</span></div></a>${p.playlistId?`<div class="catalog-copy"><a class="text-link" href="https://www.youtube.com/playlist?list=${encodeURIComponent(p.playlistId)}" target="_blank" rel="noopener">Open full YouTube playlist ↗</a></div>`:""}</article>`;}).join("")}</div></section></main>${footer()}`;
  const channelPage = () => {
    const id = new URLSearchParams(location.search).get("id");
    const c = data.channels.find(x=>x.id===id);
    if(!id){
      const cards=data.channels.map(ch=>`<a class="mission-channel-card" href="${channelUrl(ch.id)}"><div class="mission-channel-art" style="--art:url('${esc(ch.art)}')"><span>CHANNEL ${esc(ch.number)}</span><b class="mission-channel-state ${ch.broadcastStatus==="on_air"?"on-air":ch.broadcastStatus==="fallback"?"fallback":""}">${esc(ch.status||"AVAILABLE")}</b></div><div class="mission-channel-copy"><img class="channel-logo" src="${esc(ch.logo_url||"assets/channel-art/crowrules-plus-mark.svg")}" alt="" loading="lazy"><h3>${esc(ch.name)}</h3><p>${esc(ch.genre)} · ${esc(ch.description)}</p><small>${(ch.playlists||[]).length} connected playlist collection${(ch.playlists||[]).length===1?"":"s"} · ${ch.currentProgram?"Program scheduled now":"View channel schedule"}</small>${viewerCountMarkup(ch)}<span>OPEN CHANNEL ↗</span></div></a>`).join("");
      return `${nav()}<main class="page-wrap"><section class="channel-directory-hero"><span class="eyebrow">CROWRULES+ · NETWORK MISSION CONTROL</span><span class="channel-realtime-indicator" id="realtime-connection">CONNECTING TO LIVE UPDATES</span><h1>CHANNEL DIRECTORY</h1><p>Every active channel, playlist collection and published program is loaded from the network control room.</p><div class="channel-directory-stats"><div><b>${data.channels.length}</b><span>ACTIVE CHANNELS</span></div><div><b>${data.channels.reduce((n,ch)=>n+(ch.playlists||[]).length,0)}</b><span>PLAYLIST COLLECTIONS</span></div><div><b>${data.schedule?.length||0}</b><span>PUBLISHED PROGRAMS</span></div></div></section><section class="section"><div class="section-head"><div><h2>ALL CHANNELS</h2><p>Choose a channel to watch its current source, view its published schedule and browse its connected collections.</p></div><a class="btn-secondary" href="admin/index.html">Network Mission Control ↗</a></div><div class="mission-channel-grid">${cards||'<div class="empty">No active channels are currently published in Mission Control.</div>'}</div></section></main>${footer()}`;
    }
    if(!c){return `${nav()}<main class="section"><div class="empty">Channel not found. <a class="text-link" href="channel.html">Browse the channel directory ↗</a></div></main>${footer()}`;}
    const now=Date.now();
    const schedule=(data.schedule||[]).filter(p=>p.channel_id===c.id).sort((a,b)=>new Date(a.starts_at)-new Date(b.starts_at));
    const current=schedule.find(p=>new Date(p.starts_at).getTime()<=now&&new Date(p.ends_at).getTime()>now);
    const upcoming=schedule.filter(p=>new Date(p.starts_at).getTime()>now).slice(0,4);
    const rawState=c.broadcastStatus||"offline";
    const heartbeatFresh=!!c.heartbeat_at&&(Date.now()-new Date(c.heartbeat_at).getTime())<45000;
    const state=["on_air","fallback","degraded"].includes(rawState)&&!heartbeatFresh?"stale":rawState;
    const scheduledProgramActive=!!c.currentProgram;
    const stateLabel=scheduledProgramActive?(c.currentProgram.is_playout?"SCHEDULED PLAYOUT ACTIVE":"SCHEDULED PROGRAM AIRING"):state==="on_air"?"ON AIR":state==="fallback"?"FALLBACK ACTIVE":state==="degraded"?"SIGNAL ISSUE":state==="stale"?"STALE HEARTBEAT":"OFFLINE";
    const stateClass=scheduledProgramActive||state==="on_air"?"is-on-air":state==="fallback"?"is-fallback":"is-offline";
    const stamp=value=>value?new Date(value).toLocaleString([],{month:"short",day:"numeric",hour:"numeric",minute:"2-digit"}):"Not reported";
    const programMarkup=current?`<article class="channel-program current"><span class="channel-program-state">● ON NOW</span><b>${esc(current.title)}</b><small>${stamp(current.starts_at)} – ${stamp(current.ends_at)}</small>${current.video_id?'<span class="channel-program-note">Playing the scheduled episode</span>':""}${safeYoutubeChannelUrl(current.youtube_channel_url)?`<a class="text-link subscribe-origin-link" href="${esc(safeYoutubeChannelUrl(current.youtube_channel_url))}" target="_blank" rel="noopener noreferrer">Subscribe to originating YouTube channel ↗</a>`:""}</article>`:'<article class="channel-program"><span class="channel-program-state">NO CURRENT LISTING</span><b>No program is scheduled right now</b><small>Mission Control can publish a schedule entry for this channel.</small></article>';
    const nextMarkup=upcoming.length?upcoming.map(p=>`<article class="channel-program"><span class="channel-program-state">UP NEXT · ${stamp(p.starts_at)}</span><b>${esc(p.title)}</b><small>${stamp(p.starts_at)} – ${stamp(p.ends_at)}</small>${p.video_id?`<a class="text-link" href="https://www.youtube.com/watch?v=${encodeURIComponent(p.video_id)}" target="_blank" rel="noopener">Episode details ↗</a>`:""}${safeYoutubeChannelUrl(p.youtube_channel_url)?`<a class="text-link subscribe-origin-link" href="${esc(safeYoutubeChannelUrl(p.youtube_channel_url))}" target="_blank" rel="noopener noreferrer">Subscribe to originating channel ↗</a>`:""}</article>`).join(""):'<p class="channel-program-empty">No upcoming published entries. New schedule items will appear here automatically after publication in Mission Control.</p>';
    const collections=c.playlists?.length?c.playlists:[...(c.playlistId?[{title:c.name+" — Main Playlist",id:c.playlistId,youtube_channel_url:c.youtubeChannelUrl||""}]:[])];
    const creatorSources=[
      {name:c.name,url:c.youtubeChannelUrl},
      ...collections.map(item=>({name:item.title||"Playlist creator",url:item.youtube_channel_url})),
      ...schedule.map(item=>({name:item.title||"Scheduled creator",url:item.youtube_channel_url}))
    ];
    const creatorSubscriptions=[...new Map(creatorSources.map(item=>({name:item.name,url:youtubeSubscribeUrl(item.url)})).filter(item=>item.url).map(item=>[item.url,item])).values()];
    const creatorSubscribePanel=creatorSubscriptions.length?'<section class="channel-creator-subscriptions"><div class="channel-mission-head"><div><span class="eyebrow">SUPPORT THE ORIGINAL CREATORS</span><h2>Subscribe to the originating YouTube channels</h2><p>Each link opens the YouTube account that supplied programming to this CrowRules+ channel.</p></div></div><div class="channel-creator-subscription-list">'+creatorSubscriptions.map(item=>'<a class="btn-secondary subscribe-origin-link" href="'+esc(item.url)+'" target="_blank" rel="noopener noreferrer">Subscribe · '+esc(item.name)+' ↗</a>').join("")+'</div></section>':"";

    const hubSchedule=schedule.filter(p=>p.is_published!==false);
    const hubCurrent=hubSchedule.find(p=>new Date(p.starts_at).getTime()<=now&&new Date(p.ends_at).getTime()>now);
    const hubUpcoming=hubSchedule.filter(p=>new Date(p.starts_at).getTime()>now).slice(0,8);
    const hubToday=hubSchedule.filter(p=>{const d=new Date(p.starts_at);const n=new Date(now);return d.getFullYear()===n.getFullYear()&&d.getMonth()===n.getMonth()&&d.getDate()===n.getDate();});
    const hubClock=value=>value?new Date(value).toLocaleTimeString([],{hour:"numeric",minute:"2-digit"}):"";
    const hubProgress=hubCurrent?Math.max(0,Math.min(100,(now-new Date(hubCurrent.starts_at).getTime())/(new Date(hubCurrent.ends_at).getTime()-new Date(hubCurrent.starts_at).getTime())*100)):0;
    const broadcastHub=`<section class="crtv50-hub" aria-label="24/7 channel broadcast schedule">
      <div class="crtv50-hub-top"><div><span class="crtv50-kicker"><i></i> 24/7 NETWORK BROADCAST</span><h2>THE SCHEDULE <em>IS LIVE.</em></h2><p>Follow this channel's published programming, from what's airing now to what's coming next.</p></div><a href="guide.html">FULL NETWORK GUIDE ↗</a></div>
      <div class="crtv50-now-grid"><div class="crtv50-current-card" data-crtv50-current ${hubCurrent? `data-start="${esc(hubCurrent.starts_at)}" data-end="${esc(hubCurrent.ends_at)}"`:""}>
        <div class="crtv50-current-art" style="--crtv50-art:url('https://i.ytimg.com/vi/${encodeURIComponent(hubCurrent?.video_id||"")}/hqdefault.jpg')"><span><i></i> ON THE SCHEDULE NOW</span><b>24/7</b></div>
        <div class="crtv50-current-copy"><span class="crtv50-label">NOW PLAYING</span><h3>${esc(hubCurrent?.title||"No program scheduled")}</h3><p>${hubCurrent?hubClock(hubCurrent.starts_at)+" – "+hubClock(hubCurrent.ends_at):"A new listing will appear when Mission Control publishes the next program."}</p>
          ${hubCurrent?'<div class="crtv50-progress"><i data-crtv50-progress style="width:'+hubProgress.toFixed(2)+'%"></i></div><div class="crtv50-progress-meta"><span data-crtv50-elapsed>Broadcast in progress</span><span data-crtv50-remaining>— remaining</span></div>':""}
        </div>
      </div>
      <div class="crtv50-up-next"><div class="crtv50-subhead"><span class="crtv50-label">COMING UP</span><b>${hubUpcoming.length} LISTINGS</b></div>
        ${hubUpcoming.length?hubUpcoming.slice(0,4).map((p,i)=>`<article class="crtv50-upcoming-item"><span class="crtv50-index">${String(i+1).padStart(2,"0")}</span><div><b>${esc(p.title||"Scheduled program")}</b><small>${hubClock(p.starts_at)} · ${hubClock(p.ends_at)}</small></div><span class="crtv50-up-next-tag">${i===0?"NEXT":"LATER"}</span></article>`).join(""):'<p class="crtv50-empty">No upcoming published programs. Check back after the next schedule update.</p>'}
      </div></div>
      <div class="crtv50-today"><div class="crtv50-subhead"><div><span class="crtv50-label">TODAY ON THIS CHANNEL</span><small>Published 24/7 lineup · local time</small></div><span class="crtv50-date">${new Date().toLocaleDateString([],{weekday:"short",month:"short",day:"numeric"})}</span></div>
        <div class="crtv50-timeline">${hubToday.length?hubToday.map(p=>{const active=hubCurrent&&p.video_id===hubCurrent.video_id&&p.starts_at===hubCurrent.starts_at;return `<article class="crtv50-timeline-item ${active?"is-current":""}"><span class="crtv50-timeline-time">${hubClock(p.starts_at)}</span><div><b>${esc(p.title||"Scheduled program")}</b><small>${hubClock(p.ends_at)}</small></div>${active?'<i>ON NOW</i>':""}</article>`;}).join(""):'<p class="crtv50-empty">No programs are listed for today yet.</p>'}</div>
      </div>
      <div class="crtv50-switcher"><div><span class="crtv50-label">KEEP WATCHING</span><b>SWITCH CHANNELS</b></div><div class="crtv50-switch-list">${data.channels.filter(x=>x.is_active!==false).map(x=>`<a class="${x.id===c.id?"is-selected":""}" href="${channelUrl(x.id)}"><span>CH ${esc(x.number)}</span><b>${esc(x.name)}</b><i>↗</i></a>`).join("")}</div></div>
    </section>`;
    const heartbeat=c.heartbeat_at?stamp(c.heartbeat_at):"Awaiting worker heartbeat";
    const statusDetail=scheduledProgramActive?(c.currentProgram.is_playout?"An enabled Mission Control playout item is active in its scheduled time window.":"A published Mission Control program is active in its scheduled time window."):state==="on_air"?"Broadcast worker reports an active output.":state==="fallback"?"The configured fallback source is active.":state==="degraded"?"Mission Control has reported a stream health issue.":state==="stale"?"The last worker heartbeat is older than 45 seconds. Transmission is not treated as live until a fresh heartbeat arrives.":"Mission Control reports no active broadcast heartbeat or scheduled program.";
    return `${nav()}<main class="page-wrap">${broadcastHub}<section class="player-layout"><div><div class="player-shell"><div class="player-frame">${player(c)}</div><div class="player-meta"><div class="channel-status-line"><span class="channel-status-pill ${stateClass}"><i></i>${stateLabel}</span><span class="eyebrow">CHANNEL ${esc(c.number)} · ${esc(c.genre)}</span></div><div class="crtv-channel-title"><img src="${esc(c.logo_url||"assets/channel-art/crowrules-plus-mark.svg")}" alt="" class="crtv-channel-emblem"><h1>${esc(c.name)}</h1></div><div class="channel-audience-summary">${viewerCountMarkup(c)}</div><p>${esc(c.description)}</p></div></div><div class="player-actions"><button class="btn-secondary" id="crtv-theater-toggle" type="button">⛶ THEATER MODE</button><label class="crtv-autoplay-control"><input id="crtv-autoplay-next" type="checkbox"> AUTOPLAY NEXT EPISODE</label><button class="btn-secondary" id="favorite-current" type="button">♡ Add to favorites</button><a class="btn-secondary" href="live.html">← All channels</a><a class="btn-secondary" href="guide.html">View channel guide</a><span class="player-shortcut">Tip: use channel surf to jump between network channels.</span>${(()=>{const origin=safeYoutubeChannelUrl(current?.youtube_channel_url)||safeYoutubeChannelUrl(c.youtubeChannelUrl)||safeYoutubeChannelUrl(c.selectedPlaylist?.youtube_channel_url)||safeYoutubeChannelUrl(collections[0]?.youtube_channel_url);return origin?`<a class="btn-secondary subscribe-origin-link" href="${esc(origin)}" target="_blank" rel="noopener noreferrer">Subscribe to originating YouTube channel ↗</a>`:"";})()}${collections.length?`<a class="btn-secondary" href="https://www.youtube.com/playlist?list=${encodeURIComponent(c.selectedPlaylist?.id||collections[0].id)}" target="_blank" rel="noopener">Open selected playlist ↗</a>`:""}</div>${creatorSubscribePanel}${(()=>{const related=data.channels.filter(x=>x.id!==c.id&&x.is_active!==false&&(x.genre===c.genre||x.category===c.category)).slice(0,6);return related.length?`<section class="crtv-channel-discovery"><div class="channel-mission-head"><div><span class="eyebrow">KEEP EXPLORING · ${esc(c.genre||"CROWRULES+")}</span><h2>More to discover</h2><p>Explore other channels with programming that may interest you.</p></div><a class="text-link" href="live.html">ALL CHANNELS ↗</a></div><div class="crtv-discovery-grid">${related.map(x=>`<a class="crtv-discovery-card" href="${channelUrl(x.id)}" style="--crtv-discovery-art:url(${esc(x.art||"")})"><span>CHANNEL ${esc(x.number)}</span><b>${esc(x.name)}</b><small>${esc(x.genre||"")}</small><em>EXPLORE CHANNEL ↗</em></a>`).join("")}</div></section>`:"";})()}<section class="channel-mission-panel"><div class="channel-mission-head"><div><span class="eyebrow">NETWORK MISSION CONTROL</span><span class="channel-realtime-indicator" id="realtime-connection">CONNECTING TO LIVE UPDATES</span><h2>Channel Status & Programming</h2><p>Live channel configuration, published schedule and broadcast telemetry.</p></div><a class="text-link" href="admin/index.html">OPEN MISSION CONTROL ↗</a></div><div class="channel-status-grid"><div><span>TRANSMISSION</span><b>${stateLabel}</b><small>${esc(statusDetail)}</small></div><div><span>LAST WORKER HEARTBEAT</span><b>${esc(heartbeat)}</b><small>${c.stream_checked_at?"Last stream check: "+esc(stamp(c.stream_checked_at)):"No stream check reported"}${c.last_error?" · "+esc(c.last_error):""}</small></div><div><span>PROGRAMMING</span><b>${current?"ON NOW":"SCHEDULED LINEUP"}</b><small>${current?"Current program is published in Mission Control.":"Showing published entries only."}</small></div></div><div class="channel-schedule-columns"><section><div class="channel-schedule-title"><h3>NOW PLAYING</h3><span>LIVE SCHEDULE</span></div>${programMarkup}</section><section><div class="channel-schedule-title"><h3>UP NEXT</h3><span>COMING UP</span></div><div class="channel-program-list">${nextMarkup}</div></section></div></section>${collections.length?`<section class="section channel-collections"><div class="section-head"><div><span class="eyebrow">PROGRAMMING FROM MISSION CONTROL</span><h2>Channel Collections</h2><p>Every playlist connected to this channel. Changes made in Mission Control appear here automatically.</p></div></div><div class="catalog-grid">${collections.map((list,i)=>`<article class="catalog-card"><div class="catalog-copy"><span class="eyebrow">CHANNEL ${esc(c.number)} · COLLECTION ${String(i+1).padStart(2,"0")}</span><h3>${esc(list.title)}</h3><p>Watch this complete playlist on YouTube.</p><a class="text-link" href="https://www.youtube.com/playlist?list=${encodeURIComponent(list.id)}" target="_blank" rel="noopener">Watch playlist ↗</a></div></article>`).join("")}</div></section>`:""}</div><aside class="side-panel"><h3>CHANNEL SURF</h3><div id="channel-surf-controls" class="channel-surf-controls"></div>${data.channels.filter(x=>x.id!==c.id).map(x=>`<a class="now-row" href="${channelUrl(x.id)}"><span style="color:${x.accent};font-weight:800">${esc(x.number)}</span><span class="now-row-copy"><b>${esc(x.name)}</b><small>${esc(x.genre)} · ${esc(x.status||"EXPLORE")}</small>${viewerCountMarkup(x)}</span></a>`).join("")}</aside></section></main>${footer()}`;
  };
  const startHomeHeroRotation = () => {
    const heroEl=$("[data-home-hero]");if(!heroEl)return;
    if(homeHeroTimer)clearInterval(homeHeroTimer);
    const managedBanners=(data.heroBanners||[]).filter(b=>b&&b.is_active!==false);const channelBannerIds=new Set(managedBanners.map(b=>b.channel_id).filter(Boolean));const slides=managedBanners.length?managedBanners.map(b=>({type:b.banner_type==="welcome"?"welcomeManaged":"banner",banner:b})).concat(data.channels.filter(c=>c.is_active!==false&&!channelBannerIds.has(c.id)).map(c=>({type:"channel",channel:c}))):[{type:"welcome"},...data.channels.filter(c=>c.is_active!==false&&!channelBannerIds.has(c.id)).map(c=>({type:"channel",channel:c}))];
    const dotsEl=heroEl.querySelector("[data-home-hero-pager]");
    if(dotsEl)dotsEl.innerHTML=slides.map((slide,i)=>"<button type=\u0022button\u0022 class=\u0022hero-slide-dot"+(i===0?" active":"")+"\u0022 data-home-hero-index=\u0022"+i+"\u0022 aria-label=\u0022"+(slide.type==="welcome"||slide.type==="welcomeManaged"?"Welcome to CrowRules+":slide.type==="banner"?"Featured banner: "+slide.banner.title:"Show channel "+String(slide.channel.number).padStart(3,"0")+": "+slide.channel.name)+"\u0022 aria-pressed=\u0022"+(i===0?"true":"false")+"\u0022></button>").join("");
    const dots=[...heroEl.querySelectorAll("[data-home-hero-index]")];
    const art=heroEl.querySelector("[data-home-hero-art]"),title=heroEl.querySelector("[data-home-hero-title]"),description=heroEl.querySelector("[data-home-hero-description]"),label=heroEl.querySelector("[data-home-hero-label]"),number=heroEl.querySelector("[data-home-hero-number]"),copy=heroEl.querySelector("[data-home-hero-copy]");
    const welcome="<div class=\u0022welcome-hero-ctas\u0022><a class=\u0022welcome-cta youtube\u0022 href=\u0022https://www.youtube.com/@CrowRules_TV\u0022 target=\u0022_blank\u0022 rel=\u0022noopener noreferrer\u0022><b>SUBSCRIBE</b><span>@CrowRules_TV</span><small>YouTube channel</small></a><a class=\u0022welcome-cta youtube\u0022 href=\u0022https://www.youtube.com/@CrowRulesEntertainment\u0022 target=\u0022_blank\u0022 rel=\u0022noopener noreferrer\u0022><b>SUBSCRIBE</b><span>@CrowRulesEntertainment</span><small>YouTube channel</small></a><a class=\u0022welcome-cta facebook\u0022 href=\u0022https://www.facebook.com/groups/2304999743320992\u0022 target=\u0022_blank\u0022 rel=\u0022noopener noreferrer\u0022><b>JOIN OUR GROUP</b><span>Facebook Community</span></a><a class=\u0022welcome-cta facebook\u0022 href=\u0022https://www.facebook.com/CrowRulesEntertainment\u0022 target=\u0022_blank\u0022 rel=\u0022noopener noreferrer\u0022><b>FOLLOW US</b><span>Facebook</span></a><a class=\u0022welcome-cta discord\u0022 href=\u0022https://discord.gg/TpkppurR8h\u0022 target=\u0022_blank\u0022 rel=\u0022noopener noreferrer\u0022><b>JOIN DISCORD</b><span>Meet the community</span></a></div>";
    const paint=index=>{
      homeHeroIndex=(index+slides.length)%slides.length;const slide=slides[homeHeroIndex];
      if(slide.type==="welcome"||slide.type==="welcomeManaged"){
        const b=slide.banner;const welcomeTitle=b?.title||"Welcome to CrowRules+";const welcomeDescription=b?.description||"Discover original shows, community conversations, gaming and stories from the Pacific Northwest. Watch free and become part of the CrowRules community.";
        if(art){let image=b?.image_url||data.channels[0]?.art||"";try{const parsed=new URL(image);if(b?.updated_at)parsed.searchParams.set("crtv_updated",String(new Date(b.updated_at).getTime()));image=parsed.href;}catch{}art.style.backgroundImage="url("+JSON.stringify(image)+")";}
        if(title)title.textContent=welcomeTitle;
        if(description)description.textContent=welcomeDescription;
        if(label)label.textContent=b?.eyebrow||"WELCOME TO YOUR FREE STREAMING NETWORK";if(number)number.textContent="WELCOME";
        if(copy&&!copy.querySelector(".welcome-hero-ctas")){copy.querySelector(".actions")?.remove();copy.insertAdjacentHTML("beforeend",welcome);}
      }else if(slide.type==="banner"){
        const b=slide.banner;if(copy){copy.querySelector(".welcome-hero-ctas")?.remove();copy.querySelector(".actions")?.remove();}
        if(art){let image=b.image_url||"";try{const parsed=new URL(image);if(b.updated_at)parsed.searchParams.set("crtv_updated",String(new Date(b.updated_at).getTime()));image=parsed.href;}catch{}art.style.backgroundImage="url("+JSON.stringify(image)+")";}
        if(title)title.textContent=b.title||"CrowRules+";if(description)description.textContent=b.description||"";
        if(label)label.textContent=b.eyebrow||"CROWRULES+ · FEATURED";if(number)number.textContent="FEATURED";
        if(copy){const group=document.createElement("div");group.className="welcome-hero-ctas";[[b.cta_label,b.cta_url],[b.secondary_cta_label,b.secondary_cta_url]].forEach((item,index)=>{if(!item[0]||!item[1])return;const link=document.createElement("a");link.className="welcome-cta";link.href=item[1];link.target="_blank";link.rel="noopener noreferrer";const kicker=document.createElement("b");kicker.textContent=index===0?"EXPLORE":"DISCOVER";const text=document.createElement("span");text.textContent=item[0];link.append(kicker,text);group.append(link);});if(group.children.length)copy.append(group);}
      }else{
        const c=slide.channel;if(copy)copy.querySelector(".welcome-hero-ctas")?.remove();if(art)art.style.backgroundImage="url("+JSON.stringify(c.art||"")+")";
        if(title)title.textContent=c.name;if(description)description.textContent=c.description||c.genre+" programming from CrowRules+.";
        if(label)label.textContent="THE NORTHWEST, ON YOUR SCREEN · CHANNEL "+String(c.number).padStart(3,"0")+" · "+c.genre;if(number)number.textContent=String(c.number).padStart(3,"0");
        if(copy&&!copy.querySelector(".actions"))copy.insertAdjacentHTML("beforeend","<div class=\u0022actions\u0022><a class=\u0022btn-primary\u0022 data-home-hero-watch>▶ WATCH CHANNEL</a><a class=\u0022btn-secondary\u0022 href=\u0022guide.html\u0022>▦ VIEW TV GUIDE</a></div>");
        const watch=copy?.querySelector("[data-home-hero-watch]");if(watch)watch.href=channelUrl(c.id);
      }
      dots.forEach((dot,i)=>{const active=i===homeHeroIndex;dot.classList.toggle("active",active);dot.setAttribute("aria-pressed",active?"true":"false");});
    };
    const restart=()=>{if(homeHeroTimer)clearInterval(homeHeroTimer);homeHeroTimer=setInterval(()=>paint(homeHeroIndex+1),7000);};
    dots.forEach(dot=>dot.addEventListener("click",()=>{paint(Number(dot.dataset.homeHeroIndex));restart();}));
    heroEl.addEventListener("mouseenter",()=>{if(homeHeroTimer){clearInterval(homeHeroTimer);homeHeroTimer=null;}});
    heroEl.addEventListener("mouseleave",()=>{if(!homeHeroTimer)restart();});
    paint(homeHeroIndex);restart();
  };
  let playlistIframeApiPromise=null;
  function loadPlaylistIframeApi(){
    if(window.YT?.Player)return Promise.resolve(window.YT);
    if(playlistIframeApiPromise)return playlistIframeApiPromise;
    playlistIframeApiPromise=new Promise((resolve,reject)=>{
      const previous=window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady=()=>{try{previous?.();}catch(error){console.warn("Previous YouTube API callback failed:",error);}resolve(window.YT);};
      if(!document.querySelector('script[data-crtv-youtube-api]')){
        const script=document.createElement("script");script.src="https://www.youtube.com/iframe_api";script.async=true;script.dataset.crtvYoutubeApi="1";script.onerror=()=>{playlistIframeApiPromise=null;reject(new Error("YouTube player API failed to load."));};document.head.append(script);
      }
    });
    return playlistIframeApiPromise;
  }
  async function initRoundRobinScheduledPlayback(){
    const frame=$("#crtv-channel-iframe");
    if(!frame||frame.dataset.playlistRotation!=="round_robin"||frame.dataset.scheduledVideo!=="true"||frame.dataset.roundRobinScheduledStarted)return;
    const channelId=new URLSearchParams(location.search).get("id");
    const currentChannel=data.channels.find(item=>item.id===channelId);
    const current=currentChannel?.currentProgram;
    if(!current?.video_id)return;
    const queue=(data.schedule||[]).filter(item=>item.channel_id===channelId&&item.video_id&&new Date(item.ends_at).getTime()>Date.now()).sort((a,b)=>new Date(a.starts_at)-new Date(b.starts_at));
    if(!queue.length)return;
    frame.dataset.roundRobinScheduledStarted="pending";
    try{
      await loadPlaylistIframeApi();
      if(!window.YT?.Player)throw new Error("YouTube player controls are unavailable.");
      let player=null,lastProgramId="",disposed=false,timer=null;
      const activeProgram=()=>queue.find(item=>new Date(item.starts_at).getTime()<=Date.now()&&new Date(item.ends_at).getTime()>Date.now())||null;
      const syncProgram=()=>{
        if(disposed||!player)return;
        const item=activeProgram();
        if(!item){timer=setTimeout(syncProgram,1000);return;}
        if(item.id!==lastProgramId){
          lastProgramId=item.id;
          const elapsed=Math.max(0,Math.floor((Date.now()-new Date(item.starts_at).getTime())/1000));
          player.loadVideoById({videoId:item.video_id,startSeconds:elapsed});
        }
        const untilEnd=new Date(item.ends_at).getTime()-Date.now();
        timer=setTimeout(syncProgram,Math.max(250,Math.min(1000,untilEnd)));
      };
      player=new YT.Player(frame,{events:{
        onReady:event=>{player=event.target;try{player.setShuffle(false);}catch{}syncProgram();frame.dataset.roundRobinScheduledStarted="ready";},
        onError:event=>{console.warn("CrowRules+ scheduled round-robin playback error:",event.data);lastProgramId="";timer=setTimeout(syncProgram,1500);}
      }});
      window.addEventListener("pagehide",()=>{disposed=true;if(timer)clearTimeout(timer);try{player?.destroy();}catch{}},{once:true});
    }catch(error){frame.dataset.roundRobinScheduledStarted="failed";console.warn("CrowRules+ could not start schedule-driven round-robin playback:",error);}
  }
  async function initRoundRobinPlaylistPlayback(){
    const frame=$("#crtv-channel-iframe");
    if(!frame||frame.dataset.playlistRotation!=="round_robin"||frame.dataset.liveYoutube==="true"||frame.dataset.scheduledVideo==="true"||frame.dataset.roundRobinStarted)return;
    const channelId=new URLSearchParams(location.search).get("id");
    const currentChannel=data.channels.find(item=>item.id===channelId);
    const playlists=(currentChannel?.playlists||[]).filter(item=>item.id);
    if(playlists.length<2)return;
    frame.dataset.roundRobinStarted="pending";
    try{
      await loadPlaylistIframeApi();
      if(!window.YT?.Player)throw new Error("YouTube playlist controls are unavailable.");
      const fetchPlaylistIds=playlist=>new Promise(resolve=>{
        const mount=document.createElement("div");mount.style.cssText="position:fixed;width:2px;height:2px;left:-10000px;top:-10000px;overflow:hidden";document.body.append(mount);
        let player=null,finished=false,attempts=0,timer=null;
        const finish=ids=>{if(finished)return;finished=true;if(timer)clearTimeout(timer);try{player?.destroy();}catch{}mount.remove();resolve(ids||[]);};
        timer=setTimeout(()=>finish([]),20000);
        try{player=new YT.Player(mount,{width:2,height:2,playerVars:{playsinline:1},events:{
          onReady:()=>{try{player.cuePlaylist({list:playlist.id,listType:"playlist",index:0});}catch(error){finish([]);return;}const poll=()=>{const ids=player?.getPlaylist?.()||[];if(ids.length){finish(ids);return;}if(++attempts>=35){finish([]);return;}setTimeout(poll,400);};poll();},
          onError:event=>{console.warn("CrowRules+ could not read playlist",playlist.title,event.data);finish([]);}
        }});}catch(error){finish([]);}
      });
      const episodeLists=[];
      for(const playlist of playlists){const ids=await fetchPlaylistIds(playlist);const ordered=playlist.playback_order==="oldest_first"?ids.slice().reverse():ids.slice();if(ordered.length)episodeLists.push({playlist,ids:ordered});}
      if(episodeLists.length<2)throw new Error("At least two configured playlists must contain playable videos for round-robin mode.");
      const sequence=[],longest=Math.max(...episodeLists.map(item=>item.ids.length));
      for(let episode=0;episode<longest;episode++){episodeLists.forEach(item=>{if(item.ids[episode])sequence.push({videoId:item.ids[episode],playlist:item.playlist.title,episode:episode+1});});}
      if(!sequence.length)throw new Error("No playable videos were found in the configured playlists.");
      let activeIndex=0,player=null,disposed=false;
      const playAt=index=>{if(disposed||!player||!sequence.length)return;activeIndex=(index+sequence.length)%sequence.length;player.loadVideoById({videoId:sequence[activeIndex].videoId});};
      player=new YT.Player(frame,{events:{
        onReady:event=>{player=event.target;try{player.setShuffle(false);}catch{}playAt(0);frame.dataset.roundRobinStarted="ready";},
        onStateChange:event=>{if(event.data===YT.PlayerState.ENDED)playAt(activeIndex+1);},
        onError:event=>{console.warn("CrowRules+ round-robin video error:",event.data);playAt(activeIndex+1);}
      }});
      window.addEventListener("pagehide",()=>{disposed=true;try{player?.destroy();}catch{}},{once:true});
      frame.dataset.roundRobinStarted="loading";
    }catch(error){frame.dataset.roundRobinStarted="failed";console.warn("CrowRules+ round-robin playback could not start; the first configured playlist remains available:",error);}
  }
  async function initChannelPlaylistOrder(){
    const frame=$("#crtv-channel-iframe");
    if(!frame||frame.dataset.liveYoutube==="true"||frame.dataset.scheduledVideo==="true"||frame.dataset.playlistRotation==="round_robin"||!frame.dataset.playlistId||frame.dataset.playlistOrder==="none"||frame.dataset.orderApplied)return;
    frame.dataset.orderApplied="pending";
    try{
      await loadPlaylistIframeApi();
      if(!window.YT?.Player)throw new Error("YouTube playlist controls are unavailable.");
      const player=new window.YT.Player(frame,{
        events:{
          onReady:event=>{
            let attempts=0;
            const applyOrder=()=>{
              const ids=event.target.getPlaylist?.()||[];
              if(!ids.length&&attempts++<30){setTimeout(applyOrder,400);return;}
              if(!ids.length){frame.dataset.orderApplied="failed";console.warn("CrowRules+ could not read the YouTube playlist sequence.");return;}
              try{
                event.target.setShuffle(false);
                if(frame.dataset.playlistOrder==="oldest_first"&&ids.length>1){
                  event.target.loadPlaylist(ids.slice().reverse(),0);
                  event.target.setShuffle(false);
                  frame.dataset.orderApplied="oldest_first";
                }else{
                  frame.dataset.orderApplied="youtube_order";
                }
              }catch(error){frame.dataset.orderApplied="failed";console.warn("CrowRules+ could not apply playlist order:",error);}
            };
            applyOrder();
          },
          onError:event=>{frame.dataset.orderApplied="failed";console.warn("CrowRules+ playlist ordering error:",event.data);}
        }
      });
      frame.dataset.orderPlayer="attached";
      window.addEventListener("pagehide",()=>{try{player.destroy();}catch{}},{once:true});
    }catch(error){frame.dataset.orderApplied="failed";console.warn("CrowRules+ playlist order could not be initialized:",error);}
  }
  function initChannelExperience(){
    const shell=$("#app .player-shell"),frame=$(".player-frame"),actions=$(".player-actions");
    if(!shell||!frame||!actions||shell.dataset.experienceReady==="true")return;
    shell.dataset.experienceReady="true";
    const theater=$("#crtv-theater-toggle");
    theater?.addEventListener("click",async()=>{try{if(!document.fullscreenElement){await frame.requestFullscreen?.();}else{await document.exitFullscreen?.();}}catch(error){document.body.classList.toggle("crtv-theater-mode");}});
    document.addEventListener("fullscreenchange",()=>{if(theater)theater.textContent=document.fullscreenElement?"× EXIT THEATER":"⛶ THEATER MODE";});
    const autoplay=$("#crtv-autoplay-next"),autoKey="crtv-autoplay-next";
    if(autoplay){autoplay.checked=localStorage.getItem(autoKey)==="true";autoplay.addEventListener("change",()=>localStorage.setItem(autoKey,autoplay.checked?"true":"false"));}
    const videoFrame=$("#crtv-channel-iframe");
    if(videoFrame?.dataset.directVideo==="true"){
      loadPlaylistIframeApi().then(YT=>{
        if(!videoFrame.isConnected||!YT?.Player)return;
        let player;
        player=new YT.Player(videoFrame,{events:{onStateChange:event=>{
          if(event.data!==YT.PlayerState.ENDED||localStorage.getItem(autoKey)!=="true")return;
          const channelId=videoFrame.dataset.channel,currentId=videoFrame.dataset.video;
          const queue=(data.schedule||[]).filter(item=>item.channel_id===channelId&&item.video_id&&item.video_id!==currentId&&new Date(item.ends_at).getTime()>Date.now()).sort((a,b)=>new Date(a.starts_at)-new Date(b.starts_at));
          const next=queue[0];if(next)location.href="channel.html?id="+encodeURIComponent(channelId)+"&video="+encodeURIComponent(next.video_id)+"&title="+encodeURIComponent(next.title||"Episode");
        }}});
        window.addEventListener("pagehide",()=>{try{player?.destroy();}catch{}},{once:true});
      }).catch(error=>console.warn("Autoplay controls could not initialize:",error));
    }
  }
  function initChannelStreamPlayer(){
    const video=$("#crtv-stream-player");if(!video)return;
    const channelId=video.dataset.channel;
    const fallback=()=>{const item=data.channels.find(c=>c.id===channelId);if(item){item.isLiveOutput=false;item.streamUrl="";render();}};
    video.addEventListener("error",fallback,{once:true});
    if(video.canPlayType("application/vnd.apple.mpegurl")){video.play().catch(()=>{});return;}
    if(window.Hls&&window.Hls.isSupported()){
      const hls=new window.Hls({enableWorker:true,lowLatencyMode:true});
      hls.loadSource(video.src);hls.attachMedia(video);
      hls.on(window.Hls.Events.MANIFEST_PARSED,()=>video.play().catch(()=>{}));
      hls.on(window.Hls.Events.ERROR,(_,data)=>{if(data.fatal){hls.destroy();fallback();}});
      window.addEventListener("pagehide",()=>hls.destroy(),{once:true});
    }else fallback();
  }
  const render = () => {
    const app=$("#app");
    app.innerHTML = page==="live"?live():page==="guide"?guide():page==="ondemand"?ondemand():page==="channel"?channelPage():home();
    $("#menu-toggle")?.addEventListener("click",()=>$("#main-nav")?.classList.toggle("open"));
    enhance();
    if(page==="home")document.querySelectorAll(".top-channels-section").forEach(section=>{const rail=section.querySelector(".top-channels-rail");section.querySelectorAll("[data-rail-direction]").forEach(button=>button.addEventListener("click",()=>{if(rail)rail.scrollBy({left:Number(button.dataset.railDirection)*Math.max(260,rail.clientWidth*.82),behavior:"smooth"});}));});
    if(page==="channel"){initChannelExperience();initChannelStreamPlayer();initRoundRobinScheduledPlayback();initRoundRobinPlaylistPlayback();initChannelPlaylistOrder();}
    if(page==="home") startHomeHeroRotation();
    if(page==="guide"){
      if(!guideClockTimer)guideClockTimer=setInterval(()=>{if(page==="guide"&&!document.hidden)render();},30000);
      $("#epg-day-picker")?.addEventListener("change",e=>{if(e.target.value){epgSelectedDate=e.target.value;render();}});
      $("#epg-day-prev")?.addEventListener("click",()=>{const d=new Date(epgSelectedDate+"T00:00:00");d.setDate(d.getDate()-1);const today=localDateKey(new Date());if(localDateKey(d)>=today){epgSelectedDate=localDateKey(d);render();}});
      $("#epg-day-next")?.addEventListener("click",()=>{const d=new Date(epgSelectedDate+"T00:00:00");d.setDate(d.getDate()+1);epgSelectedDate=localDateKey(d);render();});
      const applyGuideFilters=()=>{
        const term=epgSearchTerm.trim().toLowerCase();
        let visible=0;
        document.querySelectorAll("[data-epg-channel]").forEach(node=>{
          const id=node.dataset.epgChannel,channelData=data.channels.find(c=>c.id===id);
          const name=(node.dataset.epgName||"")+" "+(node.dataset.epgGenre||"");
          const matchesText=!term||name.includes(term)||(channelData?.description||"").toLowerCase().includes(term);
          const matchesGenre=epgGenreFilter==="all"||(node.dataset.epgGenre||"")===epgGenreFilter;
          const card=document.getElementById("epg-"+id);
          const matchesMode=epgFilterMode==="all"||(epgFilterMode==="favorites"?epgFavorites.includes(id):epgFilterMode==="now"?card?.dataset.epgOnNow==="true":card?.dataset.epgUpcoming==="true");
          const show=matchesText&&matchesGenre&&matchesMode;
          node.hidden=!show;
          if(node.classList.contains("epg-channel")&&show)visible++;
        });
        const result=$("#epg-filter-result");
        if(result)result.textContent="Showing "+visible+" of "+data.channels.length+" channels";
      };
      $("#epg-channel-search")?.addEventListener("input",e=>{epgSearchTerm=e.target.value;applyGuideFilters();});
      const personalItems=$("#epg-personal-items");
      if(personalItems){const items=(data.schedule||[]).filter(p=>epgFavorites.includes(p.channel_id)&&new Date(p.ends_at)>new Date()).sort((a,b)=>new Date(a.starts_at)-new Date(b.starts_at)).slice(0,16);personalItems.innerHTML=items.length?items.map(p=>{const ch=data.channels.find(x=>x.id===p.channel_id);return '<button type="button" class="epg-personal-item" data-epg-program="'+esc(p.id||"")+'" data-epg-channel-id="'+esc(p.channel_id)+'"><small>'+esc(ch?.name||"CHANNEL")+' · '+new Date(p.starts_at).toLocaleString([],{weekday:"short",hour:"numeric",minute:"2-digit"})+'</small><b>'+esc(p.title)+'</b></button>';}).join(""):epgFavorites.length?'<p>No upcoming listings are published for your favorite channels yet.</p>':'<p>Tap ♡ on a channel to build your personal schedule.</p>';}
      $("#epg-favorites-toggle")?.addEventListener("click",()=>{epgFilterMode=epgFilterMode==="favorites"?"all":"favorites";$("#epg-favorites-toggle")?.classList.toggle("active",epgFilterMode==="favorites");document.querySelectorAll("[data-epg-filter]").forEach(item=>item.classList.toggle("active",item.dataset.epgFilter===epgFilterMode));applyGuideFilters();});
      $("#epg-genre-filter")?.addEventListener("change",e=>{epgGenreFilter=e.target.value;applyGuideFilters();});
      document.querySelectorAll("[data-epg-filter]").forEach(button=>button.addEventListener("click",()=>{
        epgFilterMode=button.dataset.epgFilter;
        document.querySelectorAll("[data-epg-filter]").forEach(item=>item.classList.toggle("active",item===button));
        applyGuideFilters();
      }));
      applyGuideFilters();
      const guideScroller=$(".epg-timeline-scroll");
      if(guideScroller){const ratio=Math.max(0,Math.min(1,Number(guideScroller.dataset.initialScrollRatio)||0));guideScroller.scrollLeft=Math.max(0,guideScroller.scrollWidth*ratio-guideScroller.clientWidth*.3);}
      const fullscreenButton=$("#epg-guide-fullscreen"),timelineSection=$(".epg-timeline-section");
      fullscreenButton?.addEventListener("click",async()=>{try{if(!document.fullscreenElement){await timelineSection?.requestFullscreen?.();}else{await document.exitFullscreen?.();}}catch(error){timelineSection?.classList.toggle("epg-guide-expanded");console.warn("Fullscreen API unavailable; using expanded guide mode.",error);}});
      document.addEventListener("fullscreenchange",()=>{if(fullscreenButton)fullscreenButton.textContent=document.fullscreenElement?"× EXIT FULL SCREEN":"⛶ FULL SCREEN";});
      const nowLabel=$("#epg-live-time");if(nowLabel)nowLabel.textContent="LOCAL TIME · "+new Date().toLocaleTimeString([],{hour:"numeric",minute:"2-digit",second:"2-digit"});
    }
    broadcastOps();
  };
  function updateEpgClocks(){
    const clock=$("#epg-clock");
    if(clock)clock.textContent=new Date().toLocaleString([],{weekday:"long",month:"long",day:"numeric",hour:"numeric",minute:"2-digit",second:"2-digit"});
    let boundaryCrossed=false;
    document.querySelectorAll("[data-countdown]").forEach(node=>{
      const target=Number(node.dataset.countdown),seconds=Math.max(0,Math.floor((target-Date.now())/1000)),h=Math.floor(seconds/3600),m=Math.floor(seconds%3600/60),sec=seconds%60;
      const value=h?String(h).padStart(2,"0")+":"+String(m).padStart(2,"0")+":"+String(sec).padStart(2,"0"):String(m).padStart(2,"0")+":"+String(sec).padStart(2,"0");
      node.textContent=(node.dataset.countdownLabel||"IN")+" "+value;
      if(seconds===0&&!node.dataset.expired){node.dataset.expired="1";boundaryCrossed=true;}
    });
    if(boundaryCrossed&&page==="guide")render();
  }
  setInterval(updateEpgClocks,1000);
  const readStore=(key,fallback=[])=>{try{return JSON.parse(localStorage.getItem(key)||"null")||fallback;}catch{return fallback;}};
  const writeStore=(key,value)=>{try{localStorage.setItem(key,JSON.stringify(value));}catch{}};
  async function loadGuideVideos(){
    const host=$("#guide-video-library");if(!host)return;
    const playlists=[];
    data.channels.forEach(c=>{
      if(Array.isArray(c.playlists)&&c.playlists.length)(c.playlists||[]).forEach(p=>playlists.push({channel:c,title:p.title,playlistId:p.id,playbackOrder:p.playback_order||"oldest_first"}));
      else if(c.playlistId)playlists.push({channel:c,title:c.name,playlistId:c.playlistId,playbackOrder:"oldest_first"});
    });
    const unique=[...new Map(playlists.map(p=>[p.playlistId,p])).values()];
    host.innerHTML=unique.map((p,i)=>`<section class="guide-video-group" data-guide-playlist="${esc(p.playlistId)}"><div class="guide-video-heading"><div><span class="eyebrow">CHANNEL ${esc(p.channel.number)} · ${esc(p.title)}</span><h3>${esc(p.title)}</h3></div><a class="text-link" href="https://www.youtube.com/playlist?list=${encodeURIComponent(p.playlistId)}" target="_blank" rel="noopener">Full playlist ↗</a></div><div class="guide-video-grid"><div class="guide-video-loading">Loading actual YouTube episode titles…</div></div></section>`).join("");
    const loadApi=()=>new Promise(resolve=>{
      if(window.YT?.Player){resolve();return;}
      const prior=window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady=()=>{if(typeof prior==="function")prior();resolve();};
      if(!document.querySelector('script[data-crtv-youtube-api]')){
        const script=document.createElement("script");script.src="https://www.youtube.com/iframe_api";script.async=true;script.dataset.crtvYoutubeApi="1";document.head.append(script);
      }
    });
    await loadApi();
    for(const item of unique){
      const section=host.querySelector('[data-guide-playlist="'+item.playlistId+'"]');
      const grid=section?.querySelector(".guide-video-grid");if(!grid)continue;
      const mount=document.createElement("div");mount.className="guide-video-api";
      mount.style.cssText="position:absolute;width:1px;height:1px;left:-10000px;top:0;overflow:hidden";
      document.body.append(mount);
      try{
        const ids=await new Promise((resolve,reject)=>{
          let player,tries=0,done=false;
          const finish=(value,error)=>{if(done)return;done=true;try{player?.destroy();}catch{}mount.remove();error?reject(error):resolve(value);};
          player=new YT.Player(mount,{width:1,height:1,videoId:"",playerVars:{listType:"playlist",list:item.playlistId,playsinline:1},events:{onReady:()=>{const poll=()=>{const list=player.getPlaylist?.()||[];if(list.length){finish(list);return;}if(++tries>24){finish([]);return;}setTimeout(poll,500);};poll();},onError:()=>finish([])}});
          setTimeout(()=>finish([]),15000);
        });
        if(!ids.length)throw new Error("Playlist videos are unavailable.");
        const orderedIds=item.playbackOrder==="oldest_first"?ids.slice().reverse():ids;
        const cards=orderedIds.map((id,index)=>({id,title:"Episode "+(index+1),index}));
        grid.innerHTML=cards.map(video=>`<article class="guide-video-card"><a href="channel.html?id=${encodeURIComponent(item.channel.id)}&video=${encodeURIComponent(video.id)}&title=${encodeURIComponent(video.title)}"><img src="https://i.ytimg.com/vi/${encodeURIComponent(video.id)}/mqdefault.jpg" alt="" loading="lazy"><span class="guide-video-number">EPISODE ${video.index+1}</span><strong>${esc(video.title)}</strong><small>Watch on CrowRules+ ↗</small></a><button type="button" data-crtv-save-episode data-video-id="${esc(video.id)}" data-channel-id="${esc(item.channel.id)}" data-title="${esc(video.title)}">＋ SAVE EPISODE</button></article>`).join("");
      }catch(error){
        mount.remove();
        grid.innerHTML=`<div class="guide-video-loading">Episode titles could not be loaded automatically. <a href="https://www.youtube.com/playlist?list=${encodeURIComponent(item.playlistId)}" target="_blank" rel="noopener">Open the playlist on YouTube ↗</a></div>`;
      }
    }
  }
  function setupHomepageDiscovery(){
    if(page!=="home")return;
    const input=$("#neo-channel-search"),filters=$("#neo-genre-filters"),grid=$("#neo-channel-results"),count=$("#neo-results-count");
    if(!grid||grid.dataset.ready==="true")return;
    grid.dataset.ready="true";
    let activeGenre="all";
    const paint=()=>{
      const q=(input?.value||"").trim().toLowerCase();
      const found=(data.channels||[]).filter(c=>(activeGenre==="all"||c.genre===activeGenre)&&(!q||[c.name,c.genre,c.description,c.number,c.currentProgram?.title].join(" ").toLowerCase().includes(q)));
      grid.innerHTML=found.map(c=>card(c)).join("")||'<div class="neo-empty">No channels found. Try another search or genre.</div>';
      if(count)count.textContent=found.length+" OF "+(data.channels||[]).length+" CHANNELS";
    };
    input?.addEventListener("input",paint);
    filters?.addEventListener("click",event=>{const button=event.target.closest("[data-neo-genre]");if(!button)return;activeGenre=button.dataset.neoGenre;filters.querySelectorAll("button").forEach(item=>item.classList.toggle("active",item===button));paint();});
    paint();
  }
  function enhance(){
    setupHomepageDiscovery();
    if(page==="guide")loadGuideVideos();
    const favorites=readStore("crtv-favorites",[]);
    const recent=readStore("crtv-recent",[]);
    const liveGrid=$("#live-channel-grid");
    const search=$("#channel-search");
    const genre=$("#genre-filter");
    const favFilter=$("#favorites-filter");
    let onlyFavorites=false;
    const paint=()=>{
      if(!liveGrid)return;
      const q=(search?.value||"").trim().toLowerCase(),g=genre?.value||"all";
      const filtered=data.channels.filter(c=>(g==="all"||c.genre===g)&&(!onlyFavorites||favorites.includes(c.id))&&(!q||[c.name,c.genre,c.description,c.number].join(" ").toLowerCase().includes(q)));
      liveGrid.innerHTML=filtered.map(c=>card(c).replace('class="channel-card"',`class="channel-card ${favorites.includes(c.id)?"is-favorite":""}"`)).join("")||'<div class="empty">No channels match. Try another search or genre.</div>';
      $("#live-count").textContent=`Showing ${filtered.length} of ${data.channels.length} channels`;
    };
    search?.addEventListener("input",paint);genre?.addEventListener("change",paint);
    favFilter?.addEventListener("click",()=>{onlyFavorites=!onlyFavorites;favFilter.classList.toggle("active",onlyFavorites);favFilter.textContent=onlyFavorites?"♥ Favorites only":"♡ Favorites";paint();});
    const id=new URLSearchParams(location.search).get("id"),current=data.channels.find(c=>c.id===id);
    const media=$("#crtv-stream-player");if(media){if(window.Hls&&window.Hls.isSupported()&&media.src){const hls=new window.Hls({enableWorker:true,lowLatencyMode:true});const liveSource=media.src;media.removeAttribute("src");hls.loadSource(liveSource);hls.attachMedia(media);hls.on(window.Hls.Events.ERROR,(_event,data)=>{if(data?.fatal)console.warn("CrowRules+ HLS playback error",data.type,data.details);});}const key="crtv-progress-"+media.dataset.channel;const saved=Number(localStorage.getItem(key)||0);if(saved>15){const resume=document.createElement("button");resume.className="btn-secondary";resume.textContent="Resume from "+Math.floor(saved/60)+"m "+Math.floor(saved%60)+"s";resume.addEventListener("click",()=>{media.currentTime=saved;media.play().catch(()=>{});resume.remove();});media.parentElement?.after(resume);}media.addEventListener("timeupdate",()=>{if(media.currentTime>5&&!media.ended)localStorage.setItem(key,String(Math.floor(media.currentTime)));});media.addEventListener("ended",()=>localStorage.removeItem(key));}
    if(current){
      startScheduledChannelPlayback(current);
      writeStore("crtv-recent",[id,...recent.filter(x=>x!==id)].slice(0,6));
      const button=$("#favorite-current");
      const sync=()=>{const active=readStore("crtv-favorites",[]).includes(id);if(button){button.textContent=active?"♥ Saved to favorites":"♡ Add to favorites";button.classList.toggle("is-saved",active);}};
      sync();
      button?.addEventListener("click",()=>{let list=readStore("crtv-favorites",[]);list=list.includes(id)?list.filter(x=>x!==id):[id,...list];writeStore("crtv-favorites",list);sync();});
    }
    const recentWrap=$("#recent-channels");
    if(recentWrap){
      const items=recent.map(x=>data.channels.find(c=>c.id===x)).filter(Boolean);
      recentWrap.innerHTML=items.length?items.map(card).join(""):'<p class="muted">Your recently watched channels will appear here.</p>';
    }
    if(current){
      const idx=data.channels.findIndex(c=>c.id===id);
      const prev=data.channels[(idx-1+data.channels.length)%data.channels.length],next=data.channels[(idx+1)%data.channels.length];
      const surf=$("#channel-surf-controls");
      if(surf)surf.innerHTML=`<a class="surf-button" href="${channelUrl(prev.id)}">‹ Previous <b>${esc(prev.name)}</b></a><a class="surf-button" href="${channelUrl(next.id)}">Next <b>${esc(next.name)} ›</b></a>`;
      document.addEventListener("keydown",e=>{if(["INPUT","TEXTAREA","SELECT"].includes(document.activeElement?.tagName))return;if(e.key==="ArrowRight")location.href=channelUrl(next.id);if(e.key==="ArrowLeft")location.href=channelUrl(prev.id);});
    }
  }
  function startScheduledChannelPlayback(currentChannel){
    const frame=$("#crtv-channel-iframe");if(!frame)return;
    let apiPlayer=null,apiReady=false;
    const loadApi=()=>new Promise(resolve=>{if(window.YT?.Player){resolve();return;}const previous=window.onYouTubeIframeAPIReady;window.onYouTubeIframeAPIReady=()=>{if(typeof previous==="function")previous();resolve();};if(!document.querySelector('script[data-crtv-youtube-api]')){const script=document.createElement("script");script.src="https://www.youtube.com/iframe_api";script.async=true;script.dataset.crtvYoutubeApi="1";document.head.append(script);}});
    if(frame.dataset.scheduledVideo!=="true")return;
    const items=(data.schedule||[]).filter(p=>p.channel_id===currentChannel.id&&p.video_id&&p.is_published!==false&&new Date(p.ends_at).getTime()>Date.now()).sort((a,b)=>new Date(a.starts_at)-new Date(b.starts_at));
    if(!items.length)return;let active=items.findIndex(p=>p.id===currentChannel.currentProgram?.id);
    if(active<0)active=items.findIndex(p=>p.video_id===currentChannel.currentProgram?.video_id&&p.starts_at===currentChannel.currentProgram?.starts_at);if(active<0)return;
    let transitionTimer=null,disposed=false;
    const playAt=index=>{
      if(disposed||!apiReady||index>=items.length)return;active=index;const program=items[index];if(transitionTimer)clearTimeout(transitionTimer);
      const startsAt=new Date(program.starts_at).getTime(),endsAt=new Date(program.ends_at).getTime(),delay=Math.max(0,startsAt-Date.now());
      const begin=()=>{if(disposed||!apiReady)return;if(Date.now()>=endsAt){playAt(index+1);return;}const startSeconds=Math.max(0,Math.floor((Date.now()-startsAt)/1000));const loadedVideo=apiPlayer.getVideoData?.().video_id||"";if(loadedVideo!==program.video_id){apiPlayer.loadVideoById({videoId:program.video_id,startSeconds});}else{const currentTime=apiPlayer.getCurrentTime?.()||0;if(Math.abs(currentTime-startSeconds)>8)apiPlayer.seekTo(startSeconds,true);apiPlayer.playVideo();}transitionTimer=setTimeout(()=>playAt(index+1),Math.max(0,endsAt-Date.now()));const nowPlaying=$(".channel-schedule-columns section .channel-program.current b");if(nowPlaying)nowPlaying.textContent=program.title;};
      if(delay)transitionTimer=setTimeout(begin,delay);else begin();
    };
    loadApi().then(()=>{if(disposed||!document.body.contains(frame))return;if(!apiPlayer){apiPlayer=new YT.Player(frame,{events:{onReady:()=>{apiReady=true;window.crtv42TrackScheduledPlayer?.(apiPlayer,currentChannel.id);playAt(active);},onStateChange:event=>{window.crtv42ScheduledPlayerState?.(event,apiPlayer,currentChannel.id);if(event.data===YT.PlayerState.ENDED&&active<items.length-1)playAt(active+1);},onError:event=>console.warn("CrowRules+ scheduled video could not play:",event.data)}});}else if(apiReady)playAt(active);}).catch(error=>console.warn("CrowRules+ scheduled playback could not initialize:",error));
    window.addEventListener("pagehide",()=>{disposed=true;if(transitionTimer)clearTimeout(transitionTimer);},{once:true});
  }
  function broadcastOps(){
    const app=$("#app"); if(!app)return;
    if(!$("#channel-number-open")){const actions=$(".nav-actions");if(actions){const b=document.createElement("button");b.id="channel-number-open";b.className="nav-btn";b.type="button";b.textContent="CH #";b.setAttribute("aria-label","Enter channel number");actions.prepend(b);b.addEventListener("click",()=>{let overlay=document.createElement("div");overlay.className="channel-keypad-backdrop";overlay.innerHTML="<section class=\"channel-keypad\" role=\"dialog\" aria-modal=\"true\" aria-label=\"Select a channel\"><button class=\"keypad-close\" aria-label=\"Close\">×</button><span class=\"eyebrow\">CROWRULES+ TUNER</span><h2>ENTER CHANNEL</h2><div class=\"keypad-display\">---</div><div class=\"keypad-grid\"></div><p class=\"muted\">Choose a channel number to tune in.</p></section>";document.body.append(overlay);let value="";const display=overlay.querySelector(".keypad-display");const grid=overlay.querySelector(".keypad-grid");const tune=n=>{const c=data.channels.find(x=>String(x.number).padStart(3,"0")===n||String(x.channel_number).padStart(3,"0")===n);if(c)location.href=channelUrl(c.id);else{display.textContent="NOT FOUND";value="";}};data.channels.forEach(c=>{const key=document.createElement("button");key.type="button";key.className="keypad-key";key.innerHTML="<b>"+esc(c.number)+"</b><span>"+esc(c.name)+"</span>";key.addEventListener("click",()=>tune(String(c.number).padStart(3,"0")));grid.append(key);});overlay.querySelector(".keypad-close").addEventListener("click",()=>overlay.remove());overlay.addEventListener("click",e=>{if(e.target===overlay)overlay.remove();});document.addEventListener("keydown",function close(e){if(e.key==="Escape"){overlay.remove();document.removeEventListener("keydown",close);}});});}}
    const frame=$(".player-frame"); if(frame&&!$("#fullscreen-player")){const b=document.createElement("button");b.id="fullscreen-player";b.className="btn-secondary";b.type="button";b.textContent="⛶ Full screen";b.style.margin="12px";b.addEventListener("click",async()=>{try{if(!document.fullscreenElement)await frame.requestFullscreen();else await document.exitFullscreen();}catch(e){alert("Full-screen mode is unavailable in this browser.");}});frame.parentElement?.after(b);}
    const guideWrap=$(".guide-wrap"); if(guideWrap){const now=new Date();const schedules=(data.schedule||[]).slice().sort((a,b)=>new Date(a.starts_at)-new Date(b.starts_at));const live=schedules.filter(p=>new Date(p.starts_at)<=now&&new Date(p.ends_at)>now);const next=schedules.filter(p=>new Date(p.starts_at)>now).slice(0,30);const fmt=d=>new Date(d).toLocaleTimeString([],{hour:"numeric",minute:"2-digit"});let section=document.createElement("section");section.className="section epg-live-panel";section.innerHTML="<div class=\"section-head\"><div><h2>NOW & NEXT</h2><p>Published schedule · displayed in your local time zone</p></div></div><div class=\"epg-program-grid\"></div>";const grid=section.querySelector(".epg-program-grid");const items=live.concat(next);if(items.length){grid.innerHTML=items.map(p=>{const c=channel(p.channel_id);return "<a class=\"epg-program\" href=\""+channelUrl(c.id)+"\"><span>"+fmt(p.starts_at)+" – "+fmt(p.ends_at)+"</span><b>"+esc(p.title)+"</b><small>"+esc(c.name)+" · "+(live.includes(p)?"ON NOW":"UP NEXT")+"</small></a>";}).join("");}else{grid.innerHTML="<p class=\"muted\">No published program is currently scheduled. Add real start and end times in Network Mission Control.</p>";}guideWrap.before(section);}
    if(page==="home" && Array.isArray(data.featuredPrograms) && data.featuredPrograms.length){const recent=$("#recent-section");if(recent){const spotlight=document.createElement("section");spotlight.className="section";spotlight.innerHTML="<div class=\"section-head\"><div><h2>FEATURED PROGRAMMING</h2><p>Selected by Network Mission Control</p></div></div><div class=\"catalog-grid\"></div>";spotlight.querySelector(".catalog-grid").innerHTML=data.featuredPrograms.map(p=>{const c=channel(p.channel_id);return "<a class=\"catalog-card\" href=\""+channelUrl(c.id)+"\"><div class=\"catalog-copy\"><span class=\"eyebrow\">"+esc(c.name)+"</span><h3>"+esc(p.title)+"</h3><p>"+esc(p.description||"Featured on CrowRules+")+"</p></div></a>";}).join("");recent.before(spotlight);}}
    if(page==="home"){const section=$("#recent-section");if(section){const featured=(data.channels||[]).filter(c=>c.is_featured);if(featured.length){const wrap=document.createElement("section");wrap.className="section";wrap.innerHTML="<div class=\"section-head\"><div><h2>NETWORK SPOTLIGHT</h2><p>Featured by CrowRules+ programming</p></div></div><div class=\"channel-grid\"></div>";wrap.querySelector(".channel-grid").innerHTML=featured.map(c=>card(c)).join("");section.before(wrap);}}}
  }
  function updateRealtimeIndicator(status,message){
    document.querySelectorAll("#realtime-connection").forEach(el=>{
      el.textContent=message;
      el.dataset.state=status;
    });
  }
  async function refreshHeroBanners(){
    if(page!=="home")return false;
    const cfg=window.CR_SUPABASE_CONFIG||{};
    if(!window.supabase?.createClient||!cfg.url||!cfg.anonKey)return false;
    const client=missionClient||(missionClient=window.crtvGetSupabaseClient?.());
    if(!client)return false;
    const now=new Date().toISOString();
    const {data:rows,error}=await client.from("crtv_hero_banners").select("*").eq("is_active",true)
      .or("starts_at.is.null,starts_at.lte."+now)
      .or("ends_at.is.null,ends_at.gt."+now)
      .order("display_order").order("created_at");
    if(error)throw error;
    const channelById=new Map((data.channels||[]).map(item=>[item.id,item]));
    const next=(rows||[]).filter(b=>!b.channel_id||channelById.has(b.channel_id)).map(b=>{
      const linked=b.channel_id?channelById.get(b.channel_id):null;
      return linked?{...b,title:b.title||linked.name,description:b.description||linked.description,image_url:b.image_url||linked.art,eyebrow:b.eyebrow||("CHANNEL "+linked.number+" · "+(linked.genre||"CROWRULES+"))}:b;
    });
    const changed=JSON.stringify(data.heroBanners||[])!==JSON.stringify(next);
    data.heroBanners=next;
    return changed;
  }
  function scheduleMissionRefresh(){
    if(missionRefreshTimer)clearTimeout(missionRefreshTimer);
    missionRefreshTimer=setTimeout(async()=>{
      if(missionRefreshRunning)return;
      missionRefreshRunning=true;
      try{
        const channelId=page==="channel"?new URLSearchParams(location.search).get("id"):"";
        const previousChannel=channelId?data.channels.find(item=>item.id===channelId):null;
        const previousLiveInput=previousChannel?.isLiveOutput===true;
        const previousHomeHeroSignature=page==="home"?JSON.stringify({banners:data.heroBanners||[],channels:data.channels||[]}):"";
        await hydrateFromSupabase();
        if(page==="home"){try{await refreshHeroBanners();}catch(heroError){console.warn("Homepage hero refresh failed:",heroError);}}
        // Preserve the active player during ordinary telemetry refreshes. Rebuild
        // only when a live contribution starts or ends, so the channel switches
        // back to its normal scheduled/playlist source without resetting playback.
        const nextChannel=channelId?data.channels.find(item=>item.id===channelId):null;
        const liveInputChanged=!!channelId&&previousLiveInput!==(nextChannel?.isLiveOutput===true);
        if(page==="home"){const nextHomeHeroSignature=JSON.stringify({banners:data.heroBanners||[],channels:data.channels||[]});if(previousHomeHeroSignature!==nextHomeHeroSignature){homeHeroIndex=0;render();}}
        else if(page!=="channel"||liveInputChanged)render();
        if(missionRealtimeStatus!=="SUBSCRIBED")updateRealtimeIndicator("polling","● AUTO-REFRESH ACTIVE · POLLING");
      }catch(error){console.warn("Mission Control refresh failed:",error);updateRealtimeIndicator("error","LIVE UPDATE · RETRYING");}
      finally{missionRefreshRunning=false;}
    },220);
  }
  // Counter updates are owned by public-counters.js, which uses a resilient REST
  // poller and survives app hydration/re-rendering.
  function startPublicViewerCounts(){
    window.CrowRulesTVCounters?.refresh();
  }
  function startMissionRealtime(){
    if(!missionClient||missionRealtimeChannel)return;
    const watchedTables=["crtv_channels","crtv_hero_banners","crtv_channel_playlists","crtv_channel_fallbacks","crtv_programs","crtv_playout_schedule","crtv_output_readiness","crtv_broadcast_state","crtv_broadcast_events","crtv_incidents","crtv_broadcast_health_samples","crtv_broadcast_health_daily","crtv_incident_notifications"];
    let channel=missionClient.channel("crtv-public-channel-live-updates");
    watchedTables.forEach(table=>{
      channel=channel.on("postgres_changes",{event:"*",schema:"public",table},payload=>{
        console.info("CrowRules+ live database update:",payload.table,payload.eventType);
        scheduleMissionRefresh();
      });
    });
    missionRealtimeChannel=channel.subscribe(status=>{
      missionRealtimeStatus=status;
      if(status==="SUBSCRIBED")updateRealtimeIndicator("connected","● LIVE UPDATES CONNECTED");
      else if(status==="CHANNEL_ERROR"||status==="TIMED_OUT"||status==="CLOSED")updateRealtimeIndicator("polling","● AUTO-REFRESH ACTIVE · POLLING FALLBACK");
    });
    if(!missionPollTimer)missionPollTimer=setInterval(()=>{if(!missionRefreshRunning)scheduleMissionRefresh();},15000);
  }
  let crtvViewerHeartbeatTimer=null,crtvViewerHeartbeatBusy=false,crtvViewerSession=null,crtvViewerLeaving=false;
  async function closeViewerSession(){
    const session=crtvViewerSession;
    if(!session||!session.sessionId||session.closed)return;
    session.closed=true;
    try{sessionStorage.setItem("crtv-viewer-session",JSON.stringify(session));}catch{}
    const cfg=window.CR_SUPABASE_CONFIG||{};
    if(!cfg.url||!cfg.anonKey)return;
    try{
      // keepalive lets the close request finish while the browser is navigating away.
      fetch(cfg.url.replace(/\/+$/, "")+"/rest/v1/rpc/crtv_public_close_viewer_session",{
        method:"POST",keepalive:true,
        headers:{"Content-Type":"application/json","apikey":cfg.anonKey,"Authorization":"Bearer "+cfg.anonKey},
        body:JSON.stringify({p_session_id:session.sessionId,p_channel_id:session.channelId})
      }).catch(error=>console.warn("CrowRules+ viewer session close could not be sent:",error));
    }catch(error){console.warn("CrowRules+ viewer session close failed:",error);}
  }
  async function sendViewerHeartbeat(){
    if(page!=="channel"||crtvViewerHeartbeatBusy||!missionClient||crtvViewerLeaving)return;
    const channelId=new URLSearchParams(location.search).get("id");
    if(!channelId)return;
    crtvViewerHeartbeatBusy=true;
    try{
      const now=new Date(),key="crtv-viewer-session";
      if(!crtvViewerSession){
        try{crtvViewerSession=JSON.parse(sessionStorage.getItem(key)||"null");}catch{}
      }
      if(!crtvViewerSession||crtvViewerSession.channelId!==channelId||!crtvViewerSession.sessionId||crtvViewerSession.closed){
        crtvViewerSession={sessionId:crypto.randomUUID(),channelId,startedAt:now.toISOString(),registered:false,closed:false};
        try{sessionStorage.setItem(key,JSON.stringify(crtvViewerSession));}catch{}
      }
      if(!crtvViewerSession.registered){
        const {error:sessionError}=await missionClient.from("crtv_viewer_sessions").insert({
          session_id:crtvViewerSession.sessionId,
          channel_id:channelId,
          started_at:crtvViewerSession.startedAt,
          last_seen_at:now.toISOString()
        });
        if(!sessionError){crtvViewerSession.registered=true;try{sessionStorage.setItem(key,JSON.stringify(crtvViewerSession));}catch{}}
        else if(sessionError.code!=="23505")console.warn("CrowRules+ viewer session was not registered:",sessionError.message);
        else{crtvViewerSession.registered=true;try{sessionStorage.setItem(key,JSON.stringify(crtvViewerSession));}catch{}}
      }
      const {error}=await missionClient.from("crtv_viewer_heartbeats").insert({
        session_id:crtvViewerSession.sessionId,
        channel_id:channelId,
        seen_at:now.toISOString()
      });
      if(error)console.warn("CrowRules+ viewer heartbeat was not recorded:",error.message);
    }catch(error){console.warn("CrowRules+ viewer heartbeat failed:",error);}
    finally{
      crtvViewerHeartbeatBusy=false;
      if(crtvViewerLeaving)closeViewerSession();
    }
  }
  function startViewerHeartbeat(){
    if(page!=="channel"||crtvViewerHeartbeatTimer)return;
    crtvViewerLeaving=false;
    sendViewerHeartbeat();
    crtvViewerHeartbeatTimer=setInterval(sendViewerHeartbeat,15000);
    document.addEventListener("visibilitychange",()=>{if(!document.hidden)sendViewerHeartbeat();});
    window.addEventListener("focus",sendViewerHeartbeat);
    window.addEventListener("pageshow",event=>{
      if(event.persisted){
        crtvViewerSession=null;
        try{sessionStorage.removeItem("crtv-viewer-session");}catch{}
        crtvViewerLeaving=false;
        sendViewerHeartbeat();
      }
    });
    window.addEventListener("pagehide",()=>{
      crtvViewerLeaving=true;
      if(!crtvViewerHeartbeatBusy)closeViewerSession();
    });
    window.addEventListener("beforeunload",()=>{
      crtvViewerLeaving=true;
      if(!crtvViewerHeartbeatBusy)closeViewerSession();
    });
  }
  async function hydrateFromSupabase(){
    const cfg=window.CR_SUPABASE_CONFIG||{};
    if(!window.supabase?.createClient||!cfg.url||!cfg.anonKey)return;
    try{
      const client=missionClient||(missionClient=window.crtvGetSupabaseClient?.());
      const {data:rows,error}=await client.from("crtv_channels").select("id,channel_number,name,genre,description,playlist_id,video_id,youtube_channel_url,stream_url,artwork_url,logo_url,is_featured,is_active,sort_order,playlist_rotation_mode").eq("is_active",true).order("sort_order").order("channel_number");
      if(error)throw error;
      const {data:heroRows,error:heroError}=await client.from("crtv_hero_banners").select("id,channel_id,banner_type,eyebrow,title,description,image_url,cta_label,cta_url,secondary_cta_label,secondary_cta_url,display_order,starts_at,ends_at,updated_at").eq("is_active",true).or("starts_at.is.null,starts_at.lte."+new Date().toISOString()).or("ends_at.is.null,ends_at.gt."+new Date().toISOString()).order("display_order").order("created_at");
      data.heroBanners=heroError?[]:(heroRows||[]).filter(b=>!b.channel_id||(rows||[]).some(channel=>channel.id===b.channel_id));if(heroError)console.warn("Homepage hero banners could not be loaded:",heroError.message);
      if(!rows?.length){console.warn("CrowRules+ Mission Control returned no active channels; keeping the built-in channel catalog available.");data.missionControlConnected=false;return;}
      const {data:playlistRows,error:playlistError}=await client.from("crtv_channel_playlists").select("channel_id,title,playlist_id,youtube_channel_url,sort_order,playback_order").order("sort_order").order("created_at");
      if(playlistError)console.warn("Channel playlists could not be loaded:",playlistError.message);
      const playlistMap=new Map();
      (playlistRows||[]).forEach(row=>{if(!playlistMap.has(row.channel_id))playlistMap.set(row.channel_id,[]);playlistMap.get(row.channel_id).push({title:row.title,id:row.playlist_id,youtube_channel_url:row.youtube_channel_url||"",playback_order:row.playback_order||"oldest_first"});});
      const {data:broadcastRows,error:broadcastError}=await client.from("crtv_broadcast_state").select("channel_id,status,stream_detail,heartbeat_at,stream_ok,stream_checked_at,last_error,updated_at");
      if(broadcastError)console.warn("Broadcast telemetry could not be loaded:",broadcastError.message);
      const broadcastMap=new Map((broadcastRows||[]).map(row=>[row.channel_id,row]));
      data.channels=rows.map(row=>{
        const fallback=channel(row.id)||{};
        const state=broadcastMap.get(row.id)||{};
        let liveUrl="",detail={};
        try{detail=typeof state.stream_detail==="string"?JSON.parse(state.stream_detail||"{}"):(state.stream_detail||{});liveUrl=detail.hls_url||detail.playback_url||"";}catch{}
        const stateName=state.status||"offline";
        const heartbeatFresh=!!state.heartbeat_at&&(Date.now()-new Date(state.heartbeat_at).getTime())<45000;
        const isYoutubeLive=stateName==="on_air"&&heartbeatFresh&&!!row.video_id;
        const streamHealthy=!!liveUrl&&heartbeatFresh&&["on_air","fallback"].includes(stateName)&&state.stream_ok===true;
        const configuredPlaylists=playlistMap.get(row.id)||fallback.playlists||[];
        if(row.playlist_id&&!configuredPlaylists.some(p=>p.id===row.playlist_id))configuredPlaylists.unshift({title:(row.name||"Channel")+" — Main Playlist",id:row.playlist_id});
        return {id:row.id,number:String(row.channel_number).padStart(3,"0"),name:row.name,genre:row.genre||"Programming",description:row.description||"",playlistId:row.playlist_id||fallback.playlistId||"",videoId:row.video_id||"",youtubeChannelUrl:row.youtube_channel_url||"",streamUrl:streamHealthy?liveUrl:"",isLiveOutput:streamHealthy,isYoutubeLive,heartbeatFresh,art:row.artwork_url||fallback.art||"",accent:fallback.accent||"#a83a45",status:streamHealthy?"WEBSITE HLS LIVE":isYoutubeLive?"YOUTUBE LIVE":stateName==="on_air"?"ON AIR":stateName==="fallback"?"NETWORK FALLBACK":row.playlist_id?"PLAYLIST CONNECTED":"SOURCE NOT SET",is_featured:!!row.is_featured,logo_url:row.logo_url||fallback.logo_url||"",playlists:configuredPlaylists,playlistRotationMode:row.playlist_rotation_mode||"sequential",broadcastStatus:stateName,heartbeat_at:state.heartbeat_at||null,stream_checked_at:state.stream_checked_at||null,stream_ok:state.stream_ok,last_error:state.last_error||""};
      });
      // Channel-linked hero slides follow the current Channel Management record.
      const channelById=new Map(data.channels.map(item=>[item.id,item]));
      data.heroBanners=(data.heroBanners||[]).map(banner=>{const linked=banner.channel_id?channelById.get(banner.channel_id):null;return linked?{...banner,title:banner.title||linked.name,description:banner.description||linked.description,image_url:banner.image_url||linked.art,eyebrow:banner.eyebrow||("CHANNEL "+linked.number+" · "+(linked.genre||"CROWRULES+"))}:banner;});
      const nowIso=new Date().toISOString();
      // Mission Control can hold an entire season (tens of thousands of rows).
      // Never request the oldest 1,000 records: that silently hides the current
      // broadcast. Load a bounded live guide window, including programs already
      // in progress, plus the next 30 days for daily/weekly navigation.
      const scheduleWindowStart=new Date(Date.now()-3*60*60*1000).toISOString();
      const scheduleWindowEnd=new Date(Date.now()+30*24*60*60*1000).toISOString();
      const [programResult,playoutResult]=await Promise.all([
        client.from("crtv_programs").select("id,title,description,starts_at,ends_at,channel_id,is_featured,is_published,video_id,youtube_channel_url,duration_seconds").eq("is_published",true).gte("ends_at",scheduleWindowStart).lte("starts_at",scheduleWindowEnd).order("starts_at").limit(5000),
        client.from("crtv_playout_schedule").select("id,title,source_type,source_id,starts_at,ends_at,priority,enabled,channel_id").eq("enabled",true).gte("ends_at",nowIso).lte("starts_at",scheduleWindowEnd).order("starts_at").limit(5000)
      ]);
      if(programResult.error)console.warn("Published programming could not be loaded:",programResult.error.message);
      if(playoutResult.error)console.warn("Mission Control playout queue could not be loaded:",playoutResult.error.message);
      const programs=programResult.data||[],playout=playoutResult.data||[];
      const playoutPrograms=playout.map(item=>{
        let videoId="";
        const source=String(item.source_id||"");
        const match=source.match(/(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?v=|embed\/|live\/|shorts\/))([A-Za-z0-9_-]{11})/i);
        if(match)videoId=match[1];
        return {...item,video_id:videoId,is_published:true,is_playout:true,description:"Mission Control playout · "+String(item.source_type||"").replaceAll("_"," ")};
      });
      data.schedule=[...programs,...playoutPrograms].sort((a,b)=>new Date(a.starts_at)-new Date(b.starts_at));
      const now=Date.now();
      data.channels=data.channels.map(c=>{
        const channelSchedule=data.schedule.filter(p=>p.channel_id===c.id);
        const current=channelSchedule.filter(p=>new Date(p.starts_at).getTime()<=now&&new Date(p.ends_at).getTime()>now).sort((a,b)=>(a.priority??100)-(b.priority??100))[0]||null;
        return {...c,currentProgram:current};
      });
      data.featuredPrograms=programs.filter(p=>p.is_featured);
      data.missionControlConnected=true;
    }catch(error){console.warn("CrowRules+ is using its local channel catalog:",error);}
  }
  if(!window.__crtvGuideViewEvents){
    window.__crtvGuideViewEvents=true;
    document.addEventListener("click",event=>{
      const favorite=event.target.closest("[data-epg-favorite]");
      if(favorite){event.preventDefault();const id=favorite.dataset.epgFavorite;epgFavorites=epgFavorites.includes(id)?epgFavorites.filter(x=>x!==id):[...epgFavorites,id];try{localStorage.setItem("crtv-epg-favorites",JSON.stringify(epgFavorites));}catch{}render();return;}
      const preview=event.target.closest("[data-epg-preview-channel]");
      if(preview){event.preventDefault();const ch=data.channels.find(x=>x.id===preview.dataset.epgPreviewChannel);if(ch)openGuidePreview(ch);return;}
      const programButton=event.target.closest("[data-epg-program]");
      if(programButton){event.preventDefault();const p=data.schedule.find(x=>String(x.id||"")===programButton.dataset.epgProgram&&x.channel_id===programButton.dataset.epgChannelId);const ch=data.channels.find(x=>x.id===programButton.dataset.epgChannelId);if(p&&ch)openProgramDetails(p,ch);return;}
      const view=event.target.closest("[data-epg-view]");
      if(view){epgViewMode=view.dataset.epgView;render();return;}
      const day=event.target.closest("[data-epg-date]");
      if(day){epgSelectedDate=day.dataset.epgDate;epgViewMode="daily";render();return;}
      const prev=event.target.closest("#epg-day-prev"),next=event.target.closest("#epg-day-next");
      if(prev||next){const d=new Date(epgSelectedDate+"T12:00:00");d.setDate(d.getDate()+(prev?-1:1));epgSelectedDate=localDateKey(d);render();}
    });
    document.addEventListener("change",event=>{if(event.target?.id==="epg-day-picker"){epgSelectedDate=event.target.value||localDateKey(new Date());render();}});
  }
  // Paint the built-in catalog immediately. The network UI stays usable even if
  // Supabase is slow, temporarily unavailable, or blocked by a browser extension.
  render();
  hydrateFromSupabase().then(async()=>{if(page==="home"){try{await refreshHeroBanners();}catch(heroError){console.warn("Initial homepage hero refresh failed:",heroError);}}}).finally(()=>{window.clearTimeout(networkLoaderFailsafe);dismissNetworkLoader();render();startMissionRealtime();startPublicViewerCounts();if(page==="channel")startViewerHeartbeat();});
  window.addEventListener("focus",()=>{if(page==="home")scheduleMissionRefresh();});
  document.addEventListener("visibilitychange",()=>{if(page==="home"&&!document.hidden)scheduleMissionRefresh();});
})();