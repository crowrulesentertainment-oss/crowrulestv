/* CrowRules TV — original discovery shelves. Built from the active public catalog. */
(() => {
  "use strict";
  const root = document.getElementById("app");
  if (!root || document.body.dataset.page !== "home") return;
  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const cardData = () => [...document.querySelectorAll(".channel-rail .rail-card")].map((el, i) => {
    const title = el.querySelector(".rail-copy>b")?.textContent?.trim() || "CrowRules TV";
    const genre = el.querySelector(".rail-copy small")?.textContent?.trim() || "Programming";
    const art = el.querySelector(".rail-art")?.style.backgroundImage || el.style.getPropertyValue("--art");
    return {title, genre, href:el.getAttribute("href") || "live.html", art, number:String(i+1).padStart(2,"0"), text:el.querySelector(".rail-copy")?.textContent?.trim() || ""};
  });
  const makeCard = (item, label, featured=false) => {
    const style = item.art ? `style="--card-art:${esc(item.art)}"` : "";
    return `<a class="discovery-card ${featured?"featured":""}" href="${esc(item.href)}" ${style}><span class="discovery-number">${esc(item.number||"")}</span><span class="discovery-tag">${esc(label)}</span><b>${esc(item.title)}</b><small>${esc(item.genre||"Explore original programming")}</small><span class="discovery-cta">EXPLORE THE CHANNEL ↗</span></a>`;
  };
  function install(){
    if (document.querySelector("[data-crtv-discovery]")) return;
    const channels = cardData();
    if (!channels.length) return;
    const hero = document.querySelector(".pluto-hero");
    if (!hero) return;
    const byGenre = (test) => channels.filter(c => test((c.genre+" "+c.title).toLowerCase()));
    const local = byGenre(s => /local|tacoma|community|253|pnw|regional/.test(s));
    const talk = byGenre(s => /talk|podcast|conversation|show/.test(s));
    const gaming = byGenre(s => /gaming|game|esport/.test(s));
    const chosen = [...channels].sort((a,b) => {
      const av = Number((a.text.match(/([\d,]+)\s*TOTAL VIEWS/i)||[])[1]?.replace(/,/g,"")||0);
      const bv = Number((b.text.match(/([\d,]+)\s*TOTAL VIEWS/i)||[])[1]?.replace(/,/g,"")||0);
      return bv-av;
    });
    const shelves = [
      {k:"CR ORIGINALS",title:"The CrowRules Collection",desc:"Original shows, familiar voices and stories that belong to this network.",items:channels.slice(0,4)},
      {k:"253 SPOTLIGHT",title:"From Tacoma & the Northwest",desc:"Community-first programming rooted in the 253 and the Pacific Northwest.",items:local.length?local:channels.slice(0,3)},
      {k:"FAN FAVORITES",title:"Most Watched Across the Network",desc:"A discovery shelf ranked from the channel view totals currently shown on the network.",items:chosen.slice(0,4)}
    ];
    const section = document.createElement("section");
    section.className = "discovery-shelf";
    section.dataset.crtvDiscovery = "true";
    section.innerHTML = shelves.map((s,i)=>`<div class="discovery-intro"><div><span class="discovery-kicker">${esc(s.k)}</span><h2>${esc(s.title)}</h2><p>${esc(s.desc)}</p></div></div><div class="discovery-grid">${s.items.map((item,j)=>makeCard(item,s.k,i===0&&j===0)).join("")}</div>`).join("") +
      `<div class="discovery-intro"><div><span class="discovery-kicker">THE NETWORK LAB</span><h2>New channels. New voices.</h2><p>These are the next channel concepts CrowRules TV can grow into as creators and playlists join the network.</p></div></div><div class="discovery-grid">
      ${[
        ["CR TRUE STORIES","Documentaries, real-life stories and human experiences.","#27333a"],
        ["253 SPORTS & PLAY","Local sports, fan culture, highlights and gaming competitions.","#253b34"],
        ["NORTHWEST OUTDOORS","Washington scenery, road trips, parks and outdoor adventures.","#233b46"],
        ["THE MIX / RANDOM","Unexpected finds, variety clips, experiments and anything-goes programming.","#3a2b3b"]
      ].map((x,i)=>`<a class="discovery-card" href="contact.html" style="--card-art:linear-gradient(135deg,${x[2]},#11141c)"><span class="discovery-number">0${i+1}</span><span class="discovery-tag">CHANNEL IDEA · IN DEVELOPMENT</span><b>${x[0]}</b><small>${x[1]}</small><span class="discovery-cta">SUGGEST A CREATOR OR PLAYLIST ↗</span></a>`).join("")}
      </div><div class="discovery-note"><strong>THE CROWRULES DIFFERENCE:</strong> a creator-first network. Independent YouTube creators keep their original channel, audience and YouTube view attribution. CrowRules TV is an additional discovery and viewing destination — not a replacement for the creator's home channel.</div>`;
    hero.insertAdjacentElement("afterend", section);
  }
  const observer = new MutationObserver(() => { if (document.body.dataset.page==="home") install(); });
  observer.observe(root,{childList:true,subtree:true});
  install();
  window.addEventListener("load",install,{once:true});
})();
