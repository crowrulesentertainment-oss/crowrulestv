(()=>{"use strict";
const $=(s,r=document)=>r.querySelector(s);
const pad=n=>String(n).padStart(2,"0");
function tick(){
 const card=$("[data-crtv50-current]");
 if(card&&card.dataset.start&&card.dataset.end){
  const start=new Date(card.dataset.start).getTime(),end=new Date(card.dataset.end).getTime(),now=Date.now(),total=Math.max(1,end-start),elapsed=Math.max(0,Math.min(total,now-start)),left=Math.max(0,end-now);
  const bar=$("[data-crtv50-progress]",card);if(bar)bar.style.width=(elapsed/total*100).toFixed(2)+"%";
  const elapsedNode=$("[data-crtv50-elapsed]",card);if(elapsedNode){const s=Math.floor(elapsed/1000);elapsedNode.textContent="ON AIR · "+Math.floor(s/3600)+"h "+pad(Math.floor(s%3600/60))+"m";}
  const remain=$("[data-crtv50-remaining]",card);if(remain){const s=Math.floor(left/1000);remain.textContent=left>0?Math.floor(s/3600)+"h "+pad(Math.floor(s%3600/60))+"m left":"Program window ended";}
 }
}
function init(){if(!document.querySelector(".crtv50-hub"))return;tick();if(window.crtv50Timer)clearInterval(window.crtv50Timer);window.crtv50Timer=setInterval(tick,1000);}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init,{once:true});else init();
if("MutationObserver"in window){let timer;new MutationObserver(()=>{clearTimeout(timer);timer=setTimeout(init,80);}).observe(document.getElementById("app")||document.body,{childList:true,subtree:true});}
})();