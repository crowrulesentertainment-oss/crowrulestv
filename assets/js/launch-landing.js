(() => {
  "use strict";
  const header = document.querySelector(".launch-header");
  const toggle = document.querySelector(".menu-toggle");
  const nav = document.querySelector("#launch-nav");
  const year = document.querySelector("#current-year");
  const countdownTarget = new Date("2027-06-01T00:00:00-07:00").getTime();
  const countdownNodes = { days: document.querySelector("#count-days"), hours: document.querySelector("#count-hours"), minutes: document.querySelector("#count-minutes"), seconds: document.querySelector("#count-seconds") };
  const updateCountdown = () => {
    const remaining = Math.max(0, countdownTarget - Date.now());
    const values = { days: Math.floor(remaining / 86400000), hours: Math.floor(remaining / 3600000) % 24, minutes: Math.floor(remaining / 60000) % 60, seconds: Math.floor(remaining / 1000) % 60 };
    Object.entries(countdownNodes).forEach(([key, node]) => { if (node) node.textContent = key === "days" ? String(values[key]) : String(values[key]).padStart(2, "0"); });
    if (remaining === 0) { const label = document.querySelector(".launch-pretitle"); if (label) label.textContent = "THE ESTIMATED LAUNCH DATE HAS ARRIVED"; }
  };
  updateCountdown();
  window.setInterval(updateCountdown, 1000);
  if (year) year.textContent = String(new Date().getFullYear());
  const syncHeader = () => header?.classList.toggle("scrolled", window.scrollY > 28);
  syncHeader();
  window.addEventListener("scroll", syncHeader, { passive: true });
  if (toggle && nav) {
    toggle.addEventListener("click", () => {
      const open = toggle.getAttribute("aria-expanded") !== "true";
      toggle.setAttribute("aria-expanded", String(open));
      toggle.setAttribute("aria-label", open ? "Close navigation" : "Open navigation");
      nav.classList.toggle("open", open);
    });
    nav.querySelectorAll("a").forEach(link => link.addEventListener("click", () => {
      nav.classList.remove("open");
      toggle.setAttribute("aria-expanded", "false");
      toggle.setAttribute("aria-label", "Open navigation");
    }));
    document.addEventListener("keydown", event => {
      if (event.key === "Escape") {
        nav.classList.remove("open");
        toggle.setAttribute("aria-expanded", "false");
        toggle.setAttribute("aria-label", "Open navigation");
      }
    });
  }
  const revealTargets = document.querySelectorAll(".intro-grid,.intro-stats,.section-heading,.channel-tile,.originals-content,.experience-grid>div,.launch-content");
  revealTargets.forEach(el => el.classList.add("js-reveal"));
  if ("IntersectionObserver" in window && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const observer = new IntersectionObserver(entries => entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add("is-visible");
        observer.unobserve(entry.target);
      }
    }), { threshold: 0.12 });
    revealTargets.forEach(el => observer.observe(el));
  } else {
    revealTargets.forEach(el => el.classList.add("is-visible"));
  }
})();