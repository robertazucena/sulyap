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

// Phones: the sections sit in a "Sections" dropdown beside the search bar, in one row. Scrolling down tucks the logo
// row away and keeps only that row stuck at the top (styles.css uses --hide-y). On every screen, scrolling back up far from
// the top shows only the categories + search row (nav-compact); near the top the full header comes back (script.js onScroll).
(() => {
  const header = document.querySelector("header.top"), btn = document.getElementById("secBtn"), pop = document.getElementById("secPop");
  const nav = document.getElementById("nav"), name = document.getElementById("secName");
  if (!header || !btn || !pop || !nav) return;
  const close = () => { pop.hidden = true; btn.setAttribute("aria-expanded", "false"); };
  // each section has its colour (the --t-* story-tag colours; Top stories, Poll and Jobs get their own) and an icon
  const ic = (d) => `<i class="sec-ic" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg></i>`;
  const SEC = {
    "": ["var(--mango)", '<path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.4 6.7 19.4l1.2-6L3.4 9.3l6-.7z"/>'],
    nation: ["var(--t-nation)", '<path d="M5 21V4"/><path d="M5 4h12l-2 4 2 4H5"/>'],
    regions: ["var(--t-regions)", '<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>'],
    business: ["var(--t-business)", '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>'],
    weather: ["var(--t-weather)", '<path d="M7 18h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.5 1.5A3.3 3.3 0 0 0 7 18z"/>'],
    sports: ["var(--t-sports)", '<circle cx="12" cy="12" r="9"/><path d="M3.5 9.5c5 1.5 12 1.5 17 0M3.5 14.5c5-1.5 12-1.5 17 0M12 3c-3 5-3 13 0 18"/>'],
    ent: ["var(--t-ent)", '<rect x="3" y="7" width="18" height="13" rx="1.5"/><path d="M3 7l3-4h0M8.5 7l3-4M14 7l3-4M19.5 7l1.5-2"/>'],
    tech: ["var(--t-tech)", '<rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/><path d="M9 1v3M15 1v3M9 20v3M15 20v3M20 9h3M20 14h3M1 9h3M1 14h3"/>'],
    poll: ["#0e7490", '<path d="M4 13h16v8H4z"/><path d="M8 13V5h8v8"/><path d="m10 9 1.5 1.5L14 8"/>'],
    jobs: ["#7c4a1e", '<rect x="3" y="7" width="18" height="13" rx="1.5"/><path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M3 13h18"/>'],
  };
  const look = (k) => SEC[k] || SEC[""];
  const badge = document.createElement("i"); badge.className = "sec-ic"; btn.prepend(badge);
  // the links and the current section come from the main nav (script.js builds it on every page change)
  const sync = () => {
    const links = [...nav.querySelectorAll(":scope > a")];
    pop.innerHTML = links.map((a) => { const [c, d] = look(a.dataset.k);
      return `<a href="${a.getAttribute("href")}" style="--c:${c}"${a.dataset.k === "" ? ' class="sec-top"' : ""}${a.getAttribute("aria-current") === "page" ? ' aria-current="page"' : ""}>${ic(d)}<span>${a.textContent}</span></a>`; }).join("");
    const cur = links.find((a) => a.getAttribute("aria-current") === "page");
    name.textContent = cur ? cur.textContent : "Sections";
    const [c, d] = look(cur ? cur.dataset.k : "");
    btn.style.setProperty("--c", c); btn.classList.toggle("sec-top", !cur || cur.dataset.k === "");
    badge.innerHTML = $svg(d);
  };
  const $svg = (d) => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  // how far the header moves up when tucked: down to the top of the sections row
  // (phones: the Sections button row; wider screens: the categories row under the logo)
  const measure = () => { const row = btn.offsetParent ? btn : nav, gap = btn.offsetParent ? 8 : 12;
    header.style.setProperty("--hide-y", Math.max(0, row.getBoundingClientRect().top - header.getBoundingClientRect().top - gap) + "px"); };
  new MutationObserver(sync).observe(nav, { subtree: true, childList: true, attributes: true, attributeFilter: ["aria-current"] });
  btn.addEventListener("click", (e) => { e.stopPropagation(); const open = pop.hidden; sync(); pop.hidden = !open; btn.setAttribute("aria-expanded", String(open)); });
  pop.addEventListener("click", (e) => { if (e.target.closest("a")) close(); });
  document.addEventListener("click", (e) => { if (!pop.hidden && !pop.contains(e.target)) close(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !pop.hidden) { close(); btn.focus(); } });
  addEventListener("scroll", () => { if (!pop.hidden && header.classList.contains("nav-hide")) close(); }, { passive: true });
  addEventListener("resize", measure); addEventListener("load", measure);
  sync(); measure();
})();

// ---------- Christmas season (Dec 1 to Jan 6, Manila time) ----------
// A parol takes the place after the logo, a string of lights hangs under the header, and a greeting counts down to Christmas.
// ?xmas=1 previews it any day; readers can switch it off (the × on the greeting), remembered on this device.
(() => {
  const q = new URLSearchParams(location.search).get("xmas");
  let off = false; try { if (q === "0") localStorage.setItem("sulyap-xmas-off", "1"); if (q === "1") localStorage.removeItem("sulyap-xmas-off"); off = !!localStorage.getItem("sulyap-xmas-off"); } catch {}
  const m = new Date(Date.now() + 8 * 3600000), mo = m.getUTCMonth(), d = m.getUTCDate();
  const season = (mo === 11) || (mo === 0 && d <= 6);
  if (off || !(season || q === "1")) return;
  const root = document.documentElement; root.dataset.season = "xmas";
  const bar = document.querySelector("header.top .bar"), logo = document.querySelector("header.top .logo");
  if (!bar || !logo) return;
  // the parol: a five-point star in a ring, with two tails that sway
  logo.insertAdjacentHTML("beforeend", `<svg class="xm-parol" viewBox="0 0 40 56" aria-hidden="true">
    <path class="xm-tail" d="M15 33 C13 41 16 47 12 55 M25 33 C27 41 24 47 28 55" fill="none" stroke-width="2.2" stroke-linecap="round"/>
    <circle cx="20" cy="18" r="16" fill="none" stroke-width="2"/>
    <path class="xm-star" d="M20 4 L23.8 13.6 L34 14.2 L26.1 20.8 L28.7 30.8 L20 25.2 L11.3 30.8 L13.9 20.8 L6 14.2 L16.2 13.6 Z"/>
    <circle class="xm-core" cx="20" cy="18.5" r="3.2"/></svg>`);
  // the lights: bulbs on a gently drooping wire, twinkling out of step
  const N = 36;
  bar.insertAdjacentHTML("beforeend", `<div class="xm-lights" aria-hidden="true">${Array.from({ length: N }, (_, i) =>
    `<i style="--x:${((i + .5) / N * 100).toFixed(2)}%;--y:${(Math.sin((i % 6 + .5) / 6 * Math.PI) * 5).toFixed(1)}px;--d:${((i * 7) % 11) * .23}s"></i>`).join("")}</div>`);
  // the greeting, on the right of the logo row, just before the theme / saved / account buttons (wide screens)
  const xmas = Date.UTC(mo === 0 ? m.getUTCFullYear() - 1 : m.getUTCFullYear(), 11, 25), today = Date.UTC(m.getUTCFullYear(), mo, d);
  const days = Math.round((xmas - today) / 86400000);
  // Dec 16 to 23: the Simbang Gabi nights (Dec 24 is the ninth, and Noche Buena)
  const line = mo === 11 && d >= 16 && d <= 23 ? `Simbang Gabi · night ${d - 15} of 9`
    : days > 1 ? `${days} days to Christmas` : days === 1 ? "Noche Buena tonight" : days === 0 ? "Merry Christmas!" : "Manigong Bagong Taon!";
  document.querySelector("header.top .tools")?.insertAdjacentHTML("afterbegin",
    `<span class="xm-greet"><b>Maligayang Pasko</b><span>${line}</span><button type="button" aria-label="Turn off the Christmas look">×</button></span>`);
  // the footer: parols hanging from the top edge
  const foot = document.querySelector("footer"), parol = (c) => `<svg viewBox="0 0 40 56" class="${c}"><path class="xm-tail" d="M15 33 C13 41 16 47 12 55 M25 33 C27 41 24 47 28 55" fill="none" stroke-width="2.2" stroke-linecap="round"/><circle cx="20" cy="18" r="16" fill="none" stroke-width="2"/><path class="xm-star" d="M20 4 L23.8 13.6 L34 14.2 L26.1 20.8 L28.7 30.8 L20 25.2 L11.3 30.8 L13.9 20.8 L6 14.2 L16.2 13.6 Z"/><circle class="xm-core" cx="20" cy="18.5" r="3.2"/></svg>`;
  if (foot) foot.insertAdjacentHTML("afterbegin", `<div class="xm-foot" aria-hidden="true">${[58, 66, 75, 83, 91, 97].map((x, i) =>
    `<span style="--x:${x}%;--h:${[22, 46, 30, 34, 50, 24][i]}px;--s:${[.9, 1.25, .8, 1, 1.3, .85][i]};--d:${-i * .7}s">${parol("xm-hang")}</span>`).join("")}</div>`);
  const turnOff = () => {
    try { localStorage.setItem("sulyap-xmas-off", "1"); } catch {}
    delete root.dataset.season; document.querySelectorAll(".xm-parol,.xm-lights,.xm-greet,.xm-foot,.xm-fgreet").forEach((e) => e.remove());
  };
  document.querySelector(".xm-greet button")?.addEventListener("click", turnOff);
})();

// Back to top: a round button that appears once the reader is well down the page (script.js onScroll toggles .on)
(() => {
  const b = document.getElementById("toTop"); if (!b) return;
  b.addEventListener("click", () => { scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); b.blur(); });
})();
