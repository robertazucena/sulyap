// Sulyap motion: the page-turn preloader (fades out when ready) and the left-to-right fade-in of components on every route.
(() => {
  const RM = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const view = document.getElementById("view");
  const pl = document.getElementById("preloader");
  const t0 = performance.now();

  // Components that appear one by one. Nested matches are skipped so nothing animates twice.
  const SEL = [
    ".crumbs", ".ptitle", ".head", ".sec-h", ".gl-head", ".inst-head", ".edition",
    ".slide-body", ".stage-count", ".chap", ".chapters > h2", ".also", ".gl",
    ".brief", ".lede > *", ".lede-facts", ".lede-cov", ".lede-more > h2", ".lede-more > a",
    ".box", ".tile", ".card", ".sc", ".rg", ".inst-col", ".pq", ".how > *", ".storm2",
    ".panel", ".tabs", ".outlets", ".src", ".credits > *", ".grid3 > *", ".split > *",
    ".paper > *", ".feature", ".keyf", ".notes", ".score", ".rail-ctl", ".empty",
  ].map((s) => `#view ${s}`).join(",");

  const io = "IntersectionObserver" in window && !RM ? new IntersectionObserver((entries) => {
    // one batch = what just scrolled in: order it in reading order, row by row, left to right
    const els = entries.filter((e) => e.isIntersecting).map((e) => e.target);
    els.forEach((el) => io.unobserve(el));
    const pos = els.map((el) => [el, el.getBoundingClientRect()]);
    pos.sort((a, b) => Math.round(a[1].top / 48) - Math.round(b[1].top / 48) || a[1].left - b[1].left);
    pos.forEach(([el], i) => {
      el.style.setProperty("--d", `${Math.min(i, 9) * 70}ms`);
      requestAnimationFrame(() => el.classList.add("mx-in"));
    });
  }, { rootMargin: "0px 0px -4% 0px" }) : null;

  // once revealed, hand the element back to its own hover transitions
  document.addEventListener("transitionend", (e) => {
    const el = e.target;
    if (e.propertyName === "transform" && el.classList && el.classList.contains("mx-in")) {
      el.classList.remove("mx", "mx-in"); el.style.removeProperty("--d");
    }
  });

  let held = !!pl; // components wait behind the preloader, then start when it turns away
  const scan = () => {
    if (!io || !view) return;
    const all = [...view.querySelectorAll(SEL)];
    const set = new Set(all);
    for (const el of all) {
      if (el.dataset.mx) continue;
      let p = el.parentElement, nested = false;
      while (p && p !== view) { if (set.has(p)) { nested = true; break; } p = p.parentElement; }
      if (nested) continue;
      el.dataset.mx = 1; el.classList.add("mx");
      if (!held) io.observe(el);
    }
  };
  const release = () => { held = false; view.querySelectorAll(".mx:not(.mx-in)").forEach((el) => io && io.observe(el)); };

  if (view) new MutationObserver(scan).observe(view, { childList: true });
  scan();

  // window.SULYAP_SHOWN resolves once the preloader has gone and the page is on screen (right away if
  // there is no preloader); poll.js waits for it so its welcome popup opens over the content, not the preloader
  let shown; window.SULYAP_SHOWN = new Promise((r) => (shown = r));
  if (!pl) shown();

  // Preloader: at least one full page turn, until the front page has rendered (6 s at most)
  if (pl) {
    document.documentElement.classList.add("pl-on");
    let gone = false;
    const leave = () => {
      if (gone) return; gone = true;
      setTimeout(() => {
        pl.classList.add("out");
        document.documentElement.classList.remove("pl-on");
        setTimeout(release, RM ? 0 : 450); // the screen fades out first, then the components come in
        setTimeout(() => { pl.remove(); shown(); }, 600);
      }, Math.max(0, (RM ? 300 : 1500) - (performance.now() - t0)));
    };
    const ready = () => view && view.children.length && (!window.SULYAP_LIVE || window.SULYAP_LIVE.stories);
    const wait = () => (ready() ? (document.fonts ? document.fonts.ready.then(leave) : leave()) : setTimeout(wait, 80));
    wait(); setTimeout(leave, 6000);
  }
})();
