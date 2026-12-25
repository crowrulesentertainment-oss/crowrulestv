/* CROWRULES+ NETWORK IDENTITY 3.1
   Channel-specific cinematic openings, broadcast wipes and opt-in sonic signatures.
   Audio is always user-initiated; no sound is played automatically. */
(() => {
  "use strict";
  if (window.__CRTV_IDENTITY_31__) return;
  window.__CRTV_IDENTITY_31__ = true;
  const catalog = window.CR_TV?.channels || [];
  const $ = (s, root=document) => root.querySelector(s);
  const safe = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const tones = {
    "tacoma-nights":[196,293.66,392],
    "back-deck-live":[220,277.18,329.63],
    "crowrules-originals":[174.61,261.63,349.23],
    "sports-beyond":[246.94,369.99,493.88]
  };
  const soundKey="crtv-channel-sound-enabled";
  let audioContext=null;
  let soundEnabled=localStorage.getItem(soundKey)==="1";
  let soundButton=null;
  const currentId = () => new URLSearchParams(location.search).get("id") || "";
  const channelFor = id => catalog.find(c=>c.id===id);
  function playSignature(id) {
    if (!soundEnabled) return;
    const AudioCtx=window.AudioContext||window.webkitAudioContext;
    if(!AudioCtx) return;
    try {
      audioContext ||= new AudioCtx();
      if(audioContext.state==="suspended") audioContext.resume();
      const frequencies=tones[id]||[196,293.66,392];
      const now=audioContext.currentTime;
      frequencies.forEach((frequency,index)=>{
        const osc=audioContext.createOscillator();
        const gain=audioContext.createGain();
        osc.type=index===1?"triangle":"sine";
        osc.frequency.setValueAtTime(frequency,now+index*.105);
        gain.gain.setValueAtTime(.0001,now+index*.105);
        gain.gain.exponentialRampToValueAtTime(.055,now+index*.105+.035);
        gain.gain.exponentialRampToValueAtTime(.0001,now+index*.105+.42);
        osc.connect(gain);gain.connect(audioContext.destination);
        osc.start(now+index*.105);osc.stop(now+index*.105+.46);
      });
    } catch(error) { console.warn("CrowRules+ channel sound unavailable:",error); }
  }
  function addSoundControl(host) {
    if(soundButton || !host) return;
    soundButton=document.createElement("button");
    soundButton.type="button";
    soundButton.className="crtv-sonic-toggle";
    soundButton.setAttribute("aria-pressed",String(soundEnabled));
    soundButton.innerHTML=soundEnabled?"♪ CHANNEL SOUND ON":"♫ ENABLE CHANNEL SOUND";
    soundButton.addEventListener("click",()=>{
      soundEnabled=!soundEnabled;
      localStorage.setItem(soundKey,soundEnabled?"1":"0");
      soundButton.setAttribute("aria-pressed",String(soundEnabled));
      soundButton.innerHTML=soundEnabled?"♪ CHANNEL SOUND ON":"♫ ENABLE CHANNEL SOUND";
      if(soundEnabled) playSignature(currentId());
    });
    host.appendChild(soundButton);
  }
  function showOpening(channel, options={}) {
    if(!channel || document.querySelector(".crtv-channel-opening")) return;
    const overlay=document.createElement("section");
    overlay.className="crtv-channel-opening"+(options.transition?" is-transition":"");
    overlay.setAttribute("role","status");
    overlay.setAttribute("aria-label",channel.name+" channel opening");
    overlay.style.setProperty("--channel-accent",channel.accent||"#c52f4b");
    overlay.style.setProperty("--channel-art","url('"+String(channel.art||"").replace(/['()\\]/g,"")+"')");
    const logo=channel.logo_url||"assets/channel-art/crowrules-plus-mark.svg";
    overlay.innerHTML='<div class="crtv-opening-scan"></div><div class="crtv-opening-orbit"></div><div class="crtv-opening-content"><div class="crtv-opening-network">CROWRULES<span>+</span> ORIGINAL NETWORK <i></i> TACOMA / 253</div><div class="crtv-opening-logo"><img src="'+safe(logo)+'" alt=""></div><div class="crtv-opening-number">CHANNEL '+safe(channel.number||"—")+' <span>·</span> '+safe(channel.genre||"ORIGINAL PROGRAMMING").toUpperCase()+'</div><h1>'+safe(channel.name)+'</h1><p>'+safe(channel.description||"A distinct voice. A different frequency. The CrowRules+ network.")+'</p><div class="crtv-opening-rule"><i></i></div><small>NOW TUNING IN</small></div><button class="crtv-opening-skip" type="button">SKIP INTRO ↗</button>';
    document.body.appendChild(overlay);
    addSoundControl(overlay);
    if(options.transition) playSignature(channel.id);
    let finished=false;
    const finish=()=>{if(finished)return;finished=true;overlay.classList.add("is-closing");if(soundButton)document.body.appendChild(soundButton);window.setTimeout(()=>overlay.remove(),650);};
    overlay.querySelector(".crtv-opening-skip").addEventListener("click",finish);
    const reduced=window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    window.setTimeout(finish,reduced?900:3900);
  }
  // A full-screen signature wipe accompanies channel changes from any network page.
  document.addEventListener("click",event=>{
    const link=event.target.closest?.('a[href*="channel.html"]');
    if(!link || event.defaultPrevented || event.button!==0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    let target;
    try{target=new URL(link.href,location.href);}catch{return;}
    if(target.origin!==location.origin || !target.pathname.endsWith("/channel.html")) return;
    const id=target.searchParams.get("id")||"";
    const channel=channelFor(id);
    if(!channel || (location.pathname.endsWith("/channel.html") && id===currentId())) return;
    event.preventDefault();
    const wipe=document.createElement("div");
    wipe.className="crtv-broadcast-wipe";
    wipe.innerHTML='<div class="crtv-wipe-mark"><img src="assets/channel-art/crowrules-plus-mark.svg" alt=""><b>CROWRULES<span>+</span></b></div><small>SWITCHING THE SIGNAL</small>';
    document.body.appendChild(wipe);
    sessionStorage.setItem("crtv-next-channel",id);
    window.setTimeout(()=>{location.href=target.href;},480);
  },true);
  if(document.body.dataset.page==="channel"){
    const id=currentId();
    const channel=channelFor(id);
    if(channel){
      const arrived=sessionStorage.getItem("crtv-next-channel")===id;
      sessionStorage.removeItem("crtv-next-channel");
      // Let the player and channel shell mount first; the opening runs above them.
      window.setTimeout(()=>showOpening(channel,{transition:arrived}),160);
    }
  }
})();
