/* CrowRules TV — Channel Experience 5.1: Quick Access */
(()=>{"use strict";
if(document.body.dataset.page!=="home")return;
const mount=()=>{const hero=document.querySelector(".neo-hero");if(!hero||document.getElementById("crtv51-quickbar"))return;
const bar=document.createElement("section");bar.id="crtv51-quickbar";bar.className="crtv51-quickbar";bar.setAttribute("aria-label","Quick access to CrowRules TV");
bar.innerHTML='<a class="crtv51-quicklink" href="live.html"><span class="crtv51-icon">▶</span><span class="crtv51-quickcopy"><b><i class="crtv51-live-dot"></i>WATCH LIVE</b><small>Go straight to the network</small></span><span class="crtv51-arrow">↗</span></a><a class="crtv51-quicklink" href="guide.html"><span class="crtv51-icon">▦</span><span class="crtv51-quickcopy"><b>TV GUIDE</b><small>See what&#39;s on and coming up</small></span><span class="crtv51-arrow">↗</span></a><a class="crtv51-quicklink" href="#crtv-personal-viewer"><span class="crtv51-icon">✦</span><span class="crtv51-quickcopy"><b>TOP PICKS & TRENDING</b><small>Discover the network lineup</small></span><span class="crtv51-arrow">↗</span></a><a class="crtv51-quicklink" href="membership.html"><span class="crtv51-icon">＋</span><span class="crtv51-quickcopy"><b>MY TV</b><small>Save shows and track progress</small></span><span class="crtv51-arrow">↗</span></a>';
hero.insertAdjacentElement("afterend",bar);
};
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",mount,{once:true});else mount();
new MutationObserver(()=>{if(!document.getElementById("crtv51-quickbar"))mount()}).observe(document.body,{childList:true,subtree:true});
})();