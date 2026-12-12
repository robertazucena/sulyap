// Top nav: show the sections that fit, the rest in a "More" menu. No cut-off links, no sideways scrolling.
// script.js builds the links (NAV) and draws the sliding pill (navInk); this file wraps navInk so that every
// time the pill is drawn (each page, each resize) the links are fitted first, and the pill sits on "More" when
// the page you're on is one of the tucked-away sections.
(() => {
  const nav = document.getElementById("nav");
  const header = document.querySelector("header.top");
  if (!nav || !header) return;
  const CHEV = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
  let more = null, pop = null, busy = false;

  function parts() {
    if (!more || !nav.contains(more)) {
      more = document.createElement("button");
      more.type = "button";
      more.className = "nav-more";
      more.setAttribute("aria-haspopup", "true");
      more.setAttribute("aria-expanded", "false");
      more.setAttribute("aria-controls", "navpop");
      more.innerHTML = `<span>More</span>${CHEV}`;
      nav.append(more);
    }
    if (!pop) {
      pop = document.createElement("div");
      pop.className = "nav-pop";
      pop.id = "navpop";
      pop.hidden = true;
      header.append(pop);
    }
  }

  // fit: show every link, then tuck links away from the end until the row fits
  function fit() {
    busy = true;
    parts();
    const links = [...nav.querySelectorAll(":scope > a")];
    // measured from the last visible item, not scrollWidth: the sliding pill would count as content
    const over = () => { const last = more.hidden ? links.filter((a) => !a.hidden).pop() : more; return last.offsetLeft + last.offsetWidth > nav.clientWidth + 1; };
    links.forEach((a) => (a.hidden = false));
    more.hidden = true;
    if (over()) {
      more.hidden = false;
      for (let i = links.length - 1; i > 0 && over(); i--) links[i].hidden = true;
    }
    const tucked = links.filter((a) => a.hidden);
    more.classList.toggle("cur", tucked.some((a) => a.getAttribute("aria-current") === "page"));
    pop.innerHTML = tucked.map((a) => `<a href="${a.getAttribute("href")}"${a.getAttribute("aria-current") === "page" ? ' aria-current="page"' : ""}>${a.textContent}</a>`).join("");
    if (!tucked.length) close(false);
    busy = false;
  }

  // the pill: on "More" when the current page is tucked away (or while hovering More)
  function inkTo(el) {
    const ink = nav.querySelector(".nav-ink"); if (!ink || !el) return;
    nav.querySelectorAll("a").forEach((a) => a.classList.remove("lit"));
    more.classList.add("lit");
    ink.style.opacity = 1; ink.style.left = el.offsetLeft + "px"; ink.style.width = el.offsetWidth + "px";
  }
  function afterInk() {
    more.classList.remove("lit");
    if (!more.hidden && more.classList.contains("cur")) inkTo(more);
    const leave = nav.onmouseleave;
    if (leave && !leave.wrapped) { nav.onmouseleave = () => { leave(); afterInk(); }; nav.onmouseleave.wrapped = true; }
  }

  function wrapInk() {
    if (typeof window.navInk !== "function" || window.navInk.fitted) return false;
    const draw = window.navInk;
    window.navInk = function () { fit(); draw(); afterInk(); };
    window.navInk.fitted = true;
    return true;
  }

  // ---------- the menu ----------
  function open() {
    if (more.hidden) return;
    const h = header.getBoundingClientRect(), b = more.getBoundingClientRect();
    pop.hidden = false;
    pop.style.top = b.bottom - h.top + 8 + "px";
    pop.style.left = Math.max(8, Math.min(b.right - h.left - pop.offsetWidth, h.width - pop.offsetWidth - 8)) + "px";
    more.setAttribute("aria-expanded", "true");
    requestAnimationFrame(() => pop.classList.add("open"));
  }
  function close(focusBack) {
    if (!pop || pop.hidden) return;
    pop.classList.remove("open");
    more.setAttribute("aria-expanded", "false");
    setTimeout(() => { if (!pop.classList.contains("open")) pop.hidden = true; }, 180);
    if (focusBack) more.focus();
  }
  document.addEventListener("click", (e) => {
    if (more && e.target.closest(".nav-more")) { pop.hidden ? open() : close(false); return; }
    if (pop && !pop.hidden && (!e.target.closest(".nav-pop") || e.target.closest("a"))) close(false);
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && pop && !pop.hidden) close(true); });
  addEventListener("hashchange", () => close(false));
  addEventListener("resize", () => close(false));
  nav.addEventListener("mouseover", (e) => { if (e.target.closest(".nav-more")) inkTo(more); else if (e.target.closest("a")) more?.classList.remove("lit"); });

  // script.js fills the nav after the news loads: wrap navInk then, and redraw
  new MutationObserver(() => {
    if (busy || !nav.querySelector(":scope > a")) return;
    if (wrapInk() || !nav.contains(more)) window.navInk();
  }).observe(nav, { childList: true });
  // re-fit whenever the row's width really changes (layout settling, fonts arriving, rotating a phone)
  let width = 0;
  new ResizeObserver(() => {
    if (Math.abs(nav.clientWidth - width) < 1 || !window.navInk?.fitted) return;
    width = nav.clientWidth; window.navInk();
  }).observe(nav);
  document.fonts?.ready.then(() => window.navInk?.fitted && window.navInk());
  addEventListener("load", () => window.navInk?.fitted && window.navInk());
})();
