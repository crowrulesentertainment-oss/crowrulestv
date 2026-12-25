(() => {
  "use strict";
  const header = document.querySelector(".launch-header");
  const toggle = document.querySelector(".menu-toggle");
  const nav = document.querySelector("#launch-nav");
  const year = document.querySelector("#current-year");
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