// Sliding highlight for switches, matching the top nav's moving pill (navInk in script.js).
// Works on any group below: the chosen button (aria-pressed or aria-selected = true) sits on a dark pill that
// slides to the next choice. Pages redraw these groups often (jobs.js, poll.js), so the pill remembers where it
// was for each group and slides on from there instead of jumping.
(() => {
  const GROUPS = ".jb-seg, .vt-tabs, .vt-seg";
  const ACTIVE = ':scope > [aria-pressed="true"], :scope > [aria-selected="true"]';
  const last = new Map(); // group name -> where its pill was
  const name = (g) => (g.getAttribute("aria-label") || "") + "|" + g.className.replace(/\s*has-ink/, "");

  function place(g, animate) {
    if (!g.offsetParent) return; // not on screen
    const on = g.querySelector(ACTIVE);
    let ink = g.querySelector(":scope > .seg-ink");
    if (!on) { if (ink) ink.style.opacity = 0; return; }
    const to = { x: on.offsetLeft, y: on.offsetTop, w: on.offsetWidth, h: on.offsetHeight };
    const k = name(g);
    if (!ink) {
      g.classList.add("has-ink");
      ink = document.createElement("span");
      ink.className = "seg-ink";
      ink.setAttribute("aria-hidden", "true");
      g.prepend(ink);
      const from = animate && last.get(k);
      set(ink, from || to, false);
      if (from) { void ink.offsetWidth; set(ink, to, true); }
    } else set(ink, to, animate);
    last.set(k, to);
  }
  function set(ink, r, animate) {
    ink.style.transition = animate ? "" : "none";
    ink.style.opacity = 1;
    ink.style.width = r.w + "px";
    ink.style.height = r.h + "px";
    ink.style.transform = `translate(${r.x}px, ${r.y}px)`;
    if (!animate) { void ink.offsetWidth; ink.style.transition = ""; }
  }

  let queued = false;
  const update = (animate = true) => {
    if (queued) return; queued = true;
    requestAnimationFrame(() => { queued = false; document.querySelectorAll(GROUPS).forEach((g) => place(g, animate)); });
  };
  new MutationObserver(() => update(true)).observe(document.body, {
    subtree: true, childList: true, attributes: true, attributeFilter: ["aria-pressed", "aria-selected"],
  });
  addEventListener("resize", () => update(false));
  document.fonts?.ready.then(() => update(false));
})();
