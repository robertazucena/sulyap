// News maps. On a story: the place in the byline is a button that opens a small map of where it happened
// (a card under the byline; a sheet from the bottom on phones), and wide screens also show a small
// "Where it happened" map under Key facts (a still of the same street map). On a region page: a List | Map switch, the map showing a circle
// per province with news, sized by its stories.
// The outline is ph-map.js, each place's coordinates are in places.js. script.js calls window.placeMap.
(() => {
  const P = window.SULYAP_PLACES, M = window.SULYAP_MAP;
  if (!P || !M) return;
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const PIN = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>';
  const X = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
  const VIEW = "sulyap-region-view";

  const at = (p) => M.xy(p.ll[0], p.ll[1]);
  // the place a story's pin goes on: its city if we know it, else its province
  const placeOf = (s) => P.of(s.place).find((p) => p.ll) || null;
  // the province (or Metro Manila) a story counts toward on a region map
  const areaOf = (s) => P.of(s.place).find((p) => p.kind !== "city" && p.ll) || null;

  // a box of the map around a point, kept inside the country's outline
  const around = ([x, y], w = 72, h = 50) => [Math.min(Math.max(x - w / 2, 0), M.w - w), Math.min(Math.max(y - h / 2, 0), M.h - h), w, h];
  // the smallest box holding these points, with room around them
  const fit = (pts, pad = 14) => {
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    let x0 = Math.min(...xs) - pad, x1 = Math.max(...xs) + pad, y0 = Math.min(...ys) - pad, y1 = Math.max(...ys) + pad;
    if (x1 - x0 < 90) { const c = (x0 + x1) / 2; x0 = c - 45; x1 = c + 45; }
    if (y1 - y0 < 64) { const c = (y0 + y1) / 2; y0 = c - 32; y1 = c + 32; }
    return [x0, y0, x1 - x0, y1 - y0];
  };
  // every province of a region, so its map always shows the whole region
  const regionBox = {};
  for (const r of P.REGIONS) regionBox[r] = fit(P.list.filter((p) => p.group === r && p.kind === "province").map(at), 10);

  // a piece of the map, drawn in 3D: raised land with a shadow on the sea, tilted back (the .mplane layer).
  // Marks are HTML placed on the plane in %, standing up (styles.css), so they keep their size on any screen.
  // px: about how wide it is drawn, to keep the land's edge and shadow the same few pixels at any zoom.
  let uid = 0;
  const stage = (box, marks, cls = "", maxH = 0, px = 380) => {
    const [x, y, w, h] = box, pct = (v, o, n) => ((v - o) / n * 100).toFixed(2) + "%";
    const id = "pm" + (++uid), u = w / px, f = (n) => (n * u).toFixed(3);
    const edge = [4, 3, 2, 1].map((k) => `<use href="#${id}p" y="${f(k)}" fill="${k > 2 ? "#aab5a6" : "#c3ccbe"}"/>`).join("");
    const svg = `<svg viewBox="${x.toFixed(1)} ${y.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)}" preserveAspectRatio="xMidYMid slice" aria-hidden="true">`
      + `<defs><path id="${id}p" d="${M.d}"/>`
      + `<linearGradient id="${id}t" gradientUnits="userSpaceOnUse" x1="0" y1="${y.toFixed(1)}" x2="0" y2="${(y + h).toFixed(1)}"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#eef0e8"/></linearGradient>`
      + `<filter id="${id}s" x="-10%" y="-10%" width="120%" height="130%"><feDropShadow dx="0" dy="${f(5)}" stdDeviation="${f(4)}" flood-color="#1f4f6b" flood-opacity=".2"/></filter></defs>`
      + `<g filter="url(#${id}s)">${edge}<use href="#${id}p" fill="url(#${id}t)" stroke="#b4bdb0" stroke-width="${f(0.7)}" stroke-linejoin="round"/></g></svg>`;
    return `<div class="mstage ${cls}" style="aspect-ratio:${w.toFixed(1)}/${h.toFixed(1)}${maxH ? `;max-width:${Math.round(maxH * w / h)}px` : ""}"><div class="mplane">${svg}`
      + marks.map((m) => m.html.replace("@", `style="left:${pct(m.at[0], x, w)};top:${pct(m.at[1], y, h)};${m.style || ""}"`)).join("") + "</div></div>";
  };
  // the whole country, small, with the shown box marked
  const inset = ([x, y, w, h]) => `<svg class="minset" viewBox="0 0 ${M.w} ${M.h}" aria-hidden="true"><path d="${M.d}"/><rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}"/></svg>`;

  const placeHome = (s) => P.of(s.place)[0] || null; // the page "More news from" links to

  // how close the street map starts: closer for a town or city than for a province
  const zoomOf = (s, p) => (placeHome(s) !== p ? 12.5 : p.kind === "city" ? 11.5 : p.kind === "metro" ? 10.5 : 8.5);

  // the byline button; plain text when the place is not on the map
  function chip(s) {
    const p = placeOf(s);
    if (!p) { const h = placeHome(s); return h ? `<a href="${placeUrl(h)}">${esc(s.place)}</a>` : esc(s.place); }
    return `<button type="button" class="pchip" data-pmap-open aria-expanded="false" aria-controls="pmap-pop">${PIN}<span class="pchip-n">${esc(s.place)}</span><span class="pchip-m">Map</span></button>`;
  }

  // the map that chip opens; all: every story, to count the place's others
  function pop(s, all) {
    const p = placeOf(s);
    if (!p) return "";
    const home = placeHome(s), box = around(at(p)), n = all.filter((o) => P.of(o.place).includes(home)).length;
    const region = all.filter((o) => o.region === p.group).length;
    const map = stage(box, [{ at: at(p), html: '<span class="mpt on" @></span>' }, { at: at(p), style: "--d:14px", html: `<span class="mlab on" @>${esc(p.name)}</span>` }], "mstage-pop");
    lib.story = { s, p, all, zoom: zoomOf(s, p), row: window.mrow || ((x) => "") };
    return `<div class="pmap-back" data-pmap-close hidden></div>
  <div class="pmap-pop" id="pmap-pop" role="dialog" aria-label="Where this happened" hidden>
    <div class="pmap-h"><div><b>Where this happened</b><small>${esc(P.full(p))} · ${p.group}</small></div><button type="button" class="pmap-x" data-pmap-close aria-label="Close the map">${X}</button></div>
    <div class="pmap-m">${map}${inset(box)}</div>
    <div class="pmap-links"><a href="${placeUrl(home)}">More news from ${esc(home.name)}<span>${n} ${n === 1 ? "story" : "stories"}</span></a>${P.REGIONS.includes(p.group) ? `<a href="${regionUrl(p.group)}" data-rview="map">Map of ${p.group === "Visayas" ? "the Visayas" : p.group}<span>${region} ${region === 1 ? "story" : "stories"}</span></a>` : ""}</div>
  </div>`;
  }

  // wide screens: a small map under Key facts that opens the same card. Our drawn map shows first; a still of the
  // street map fades in over it (sideMap). Still empty when that cannot load, so the drawn map stays.
  function side(s) {
    const p = placeOf(s);
    if (!p) return "";
    const box = around(at(p), 60, 44);
    const zoom = zoomOf(s, p) - 1.5, key = p.slug + zoom;
    lib.side = { p, zoom, key };
    requestAnimationFrame(sideMap);
    return `<button type="button" class="pside" data-pmap-open aria-controls="pmap-pop" aria-label="Open the map: ${esc(s.place)}"><span class="pside-h">Where it happened</span><span class="pside-m">${stage(box, [{ at: at(p), html: '<span class="mpt on" @></span>' }], "", 0, 260)}<span class="pside-l" aria-hidden="true">${stills.has(key) ? still(stills.get(key)) : ""}</span></span><span class="pside-f">${PIN}<span>${esc(P.full(p))}</span><small>Open map</small></span></button>`;
  }

  // ---- region pages ----
  const view = () => { try { return localStorage.getItem(VIEW) === "map" ? "map" : "list"; } catch { return "list"; } };
  const setView = (v) => { try { localStorage.setItem(VIEW, v); } catch {} };
  const toggle = () => { const v = view(); return `<div class="rview" role="group" aria-label="Show as"><button type="button" data-rview="list" aria-pressed="${v === "list"}"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg>List</button><button type="button" data-rview="map" aria-pressed="${v === "map"}">${PIN}Map</button></div>`; };

  let last = null, picked = {};
  // stories: the region's, newest first; row(story) draws one line of the side list
  function region(stories, r, row) {
    last = { stories, r, row };
    const by = new Map();
    for (const s of stories) { const a = areaOf(s); if (a) (by.get(a) || by.set(a, []).get(a)).push(s); }
    const areas = [...by].sort((a, b) => b[1].length - a[1].length || a[0].name.localeCompare(b[0].name));
    if (!areas.length) return `<div class="rmap"><p class="empty">No stories with a place on the map yet.</p></div>`;
    const sel = areas.find(([a]) => a.slug === picked[r]) || areas[0], [a, list] = sel;
    const side = sideHtml(a, list, row);
    if (!lib.failed) return lregion(stories, r, row, areas);
    const rb = regionBox[r]; // the whole region, widened to any pin outside it
    const box = fit([...areas.map(([p]) => at(p)), ...rb ? [[rb[0] + 10, rb[1] + 10], [rb[0] + rb[2] - 10, rb[1] + rb[3] - 10]] : []], 20); // extra room: the tilt crops the edges
    // a circle per province (bigger with more stories) and its name beside it, on the left near the east edge
    // about how many screen pixels one map unit gets: the map column is beside the list on wide screens
    const vw = innerWidth, px = (vw > 900 ? Math.min(760, vw - 416) : vw - 32) / box[2];
    // is another place within a name's width on that side (1 right, -1 left)?
    const near = (p, side) => { const [x, y] = at(p); return areas.some(([q]) => { const [qx, qy] = at(q), dx = (qx - x) * side; return q !== p && dx > 0 && dx * px < 120 && Math.abs(qy - y) * px < 24; }); };
    const marks = areas.flatMap(([p, l]) => {
      const d = 18 + 4 * Math.min(l.length, 8), on = p === a, sz = `--d:${d}px`;
      // the name goes right, or left when something is in the way or the east edge is close;
      // with both sides taken it is left out, except for the selected place, whose name goes above
      const x = (at(p)[0] - box[0]) / box[2], busyR = near(p, 1), busyL = near(p, -1);
      const left = x > 0.82 || (busyR && !busyL) || (x > 0.72 && !busyL), top = on && busyR && busyL && x <= 0.82, hide = !on && busyR && busyL;
      return [
        { at: at(p), style: sz, html: `<button type="button" class="mpin${on ? " on" : ""}" data-mpick="${p.slug}" aria-pressed="${on}" aria-label="${esc(p.name)}, ${l.length} ${l.length === 1 ? "story" : "stories"}" @>${l.length}</button>` },
        { at: at(p), style: sz, html: hide || on ? "" : `<span class="mlab${top ? " top" : left ? " left" : ""}" aria-hidden="true" @>${esc(p.name)}</span>` },
      ];
    });
    // the selected place's newest story, on the map: a card above the circle (below it near the top edge),
    // kept inside the map near the sides
    {
      const [px0, py0] = at(a), fx = (px0 - box[0]) / box[2], fy = (py0 - box[1]) / box[3];
      const d = 18 + 4 * Math.min(list.length, 8), more = list.length - 1;
      const cls = `${fy < 0.42 ? " below" : ""}${fx < 0.28 ? " lft" : fx > 0.72 ? " rgt" : ""}`;
      marks.push({ at: at(a), style: `--d:${d}px`, html: newsCard(a, list, row, cls, "@") });
    }
    const map = stage(box, marks, "mstage-region", 640, Math.min(760, Math.max(320, (innerWidth > 900 ? innerWidth - 416 : innerWidth - 32))));
    return `<div class="rmap"><div class="rmap-map">${map}<p class="rmap-key"><span></span>Circle size: stories from that province</p></div>${side}</div>`;
  }
  // the list beside a region map: the selected place's newest stories
  const sideHtml = (a, list, row) => `<div class="rmap-side" aria-live="polite"><small class="rmap-lbl">Selected place</small><div class="rmap-h"><h2>${esc(a.name)}</h2><span>${list.length} ${list.length === 1 ? "story" : "stories"}</span></div>
  <div class="rmap-list">${list.slice(0, 4).map(row).join("")}</div><a class="btn rmap-all" href="${placeUrl(a)}">All news from ${esc(a.name)} →</a></div>`;
  // the card on the map with the selected place's newest story; cls places it (above, below, nudged in)
  const newsCard = (a, list, row, cls, attr) => `<div class="mnews${cls}" ${attr}><div class="mnews-h"><b>${esc(a.name)}</b><span>${list.length === 1 ? "1 story" : `${list.length} stories`}</span></div>${row(list[0])}</div>`;

  // ---- region maps: a street map with news pinned on it, like shops on a map ----
  // MapLibre (open source) draws OpenFreeMap's free street map; no key, no usage limits. Both load only when a
  // reader switches a region page to Map. Each pin is a place with news: the newest story's photo, the number
  // of stories there, and its headline beside it when zoomed in. A pin opens a card with that place's news.
  // If either fails to load, the page goes back to our own drawn map.
  const RNAME = (r) => (r === "Visayas" ? "the Visayas" : r);
  const LIB = "https://cdn.jsdelivr.net/npm/maplibre-gl@5.6.0/dist/maplibre-gl";
  const STYLE = "https://tiles.openfreemap.org/styles/liberty";
  const lib = { failed: false, loading: null, map: null, state: null, pop: null };
  const loadLib = () => lib.loading || (lib.loading = new Promise((ok, bad) => {
    if (window.maplibregl) return ok();
    const css = document.createElement("link"); css.rel = "stylesheet"; css.href = LIB + ".css"; document.head.appendChild(css);
    const t = document.createElement("script"); t.src = LIB + ".js"; t.async = true; t.onload = ok; t.onerror = bad; document.head.appendChild(t);
  }));
  const fallBack = () => {
    lib.failed = true;
    if (document.querySelector(".rmap-l") && last) document.querySelector(".rmap-l").outerHTML = region(last.stories, last.r, last.row);
  };
  const thumb = (row, s) => { const t = document.createElement("div"); t.innerHTML = row(s); return t.querySelector(".ill")?.outerHTML || ""; };
  const short = (t, n = 34) => (t.length > n ? t.slice(0, n - 1).replace(/\s+\S*$/, "") + "…" : t);
  const chipsHtml = (r, areas, all, one) => {
    const chip = (slug, name, n, on) => `<button type="button" class="rchip${on ? " on" : ""}" data-mpick="${slug}" aria-pressed="${on}">${esc(name)}<span>${n}</span></button>`;
    return `<div class="rchips" role="group" aria-label="Places with news">${chip("*", `All of ${RNAME(r)}`, all.length, !one)}${areas.map(([p, l]) => chip(p.slug, p.name, l.length, one && one[0] === p)).join("")}</div>`;
  };
  const lside = (r, one, all, row) => {
    const list = one ? one[1] : all, name = one ? one[0].name : RNAME(r).replace(/^the /, "The ");
    const more = one ? `<a class="btn rmap-all" href="${placeUrl(one[0])}">All news from ${esc(one[0].name)} →</a>` : `<a class="btn rmap-all" href="${regionUrl(r)}" data-rview="list">All ${esc(RNAME(r))} news as a list →</a>`;
    return `<div class="rmap-side" aria-live="polite"><small class="rmap-lbl">${one ? "Selected place" : "Newest in the region"}</small><div class="rmap-h"><h2>${esc(name)}</h2><span>${list.length} ${list.length === 1 ? "story" : "stories"}</span></div>
  <div class="rmap-list">${list.slice(0, 4).map(row).join("")}</div>${more}</div>`;
  };
  function lregion(stories, r, row, areas) {
    const one = areas.find(([p]) => p.slug === picked[r]) || null;
    const all = stories.filter((s) => placeOf(s)); // newest first, as given
    lib.state = { r, row, areas, all, one };
    requestAnimationFrame(lmap);
    return `<div class="rmap rmap-l">${chipsHtml(r, areas, all, one)}<div class="rmap-map"><div class="lmap" role="region" aria-label="Map of news in ${esc(RNAME(r))}"></div></div>${lside(r, one, all, row)}</div>`;
  }
  // where the map looks: the picked province, else every pin of the region
  const frame = (map, st, fly) => {
    const g = window.maplibregl, pad = { top: 60, bottom: 40, left: 40, right: 40 };
    if (st.one) { const p = st.one[0]; return map[fly ? "flyTo" : "jumpTo"]({ center: [p.ll[1], p.ll[0]], zoom: p.kind === "metro" ? 10.5 : 8.6 }); }
    const b = new g.LngLatBounds();
    for (const s of st.all) { const p = placeOf(s); b.extend([p.ll[1], p.ll[0]]); }
    map.fitBounds(b, { padding: pad, maxZoom: 9, animate: !!fly, duration: fly ? 900 : 0 });
  };
  // a pin per place with news (its newest story's photo, a count, the headline beside it when zoomed in);
  // a pin opens a card above it with that place's news. here: the place to mark as this story's
  function pins(map, el, stories, row, { cards = 3, here = null, first = null } = {}) {
    const g = window.maplibregl, by = new Map();
    for (const s of stories) { const p = placeOf(s); if (p) (by.get(p) || by.set(p, []).get(p)).push(s); }
    if (here && first) { // this story first in its own pin
      const l = (by.get(here) || by.set(here, []).get(here)).filter((s) => s !== first);
      by.set(here, [first, ...l]);
    }
    const zoomed = () => el.classList.toggle("lz", map.getZoom() >= 8);
    map.on("zoom", zoomed); zoomed();
    for (const [p, l] of by) {
      const m = document.createElement("div"), on = p === here;
      m.className = "npin-w" + (on ? " on" : "");
      m.innerHTML = `<button type="button" class="npin" aria-label="${esc(p.name)}: ${l.length} ${l.length === 1 ? "story" : "stories"}">${thumb(row, l[0])}${l.length > 1 ? `<span class="npin-n">${l.length}</span>` : ""}</button><span class="npin-t" aria-hidden="true"><b>${esc(short(on ? "This story" : l[0].title))}</b><small>${esc(on && first ? first.place : p.name)}</small></span>`;
      m.querySelector(".npin").addEventListener("click", (e) => {
        e.stopPropagation();
        lib.pop?.remove();
        const home = P.bySlug[p.slug] || p;
        const card = `<div class="npop"><div class="mnews-h"><b>${esc(p.name)}</b><span>${l.length === 1 ? "1 story" : `${l.length} stories`}</span></div>${l.slice(0, cards).map(row).join("")}<a class="npop-all" href="${placeUrl(home)}">All news from ${esc(p.name)} →</a></div>`;
        // the card opens above the pin; the map slides so both fit
        lib.pop = new g.Popup({ anchor: "bottom", offset: 62, maxWidth: "300px", closeButton: true, focusAfterOpen: false }).setLngLat([p.ll[1], p.ll[0]]).setHTML(card).addTo(map);
        map.easeTo({ center: [p.ll[1], p.ll[0]], offset: [0, Math.min(170, el.clientHeight / 2 - 40)], duration: 500 });
      });
      new g.Marker({ element: m, anchor: "bottom" }).setLngLat([p.ll[1], p.ll[0]]).addTo(map);
    }
  }
  function lmap() {
    const el = document.querySelector(".rmap-l .lmap");
    if (!el || el.dataset.on) return;
    el.dataset.on = "1";
    loadLib().then(() => {
      if (!el.isConnected) return;
      const g = window.maplibregl, st = lib.state;
      const map = new g.Map({ container: el, style: STYLE, attributionControl: { compact: true }, cooperativeGestures: true, maxBounds: [[112, 3], [130, 22.5]], dragRotate: false, pitchWithRotate: false });
      map.addControl(new g.NavigationControl({ showCompass: false }), "bottom-right");
      map.on("error", (e) => { if (!map.loaded() && /style|Failed to fetch/i.test(String(e.error?.message))) { map.remove(); fallBack(); } });
      lib.map = map;
      frame(map, st);
      pins(map, el, st.all, st.row, { cards: 3 });
    }).catch(fallBack);
  }
  // a place button: move the map there and show its news beside it, without redrawing the map
  const lpick = (slug) => {
    const st = lib.state, map = lib.map;
    if (!st || !map || !document.querySelector(".rmap-l")) return false;
    st.one = st.areas.find(([p]) => p.slug === slug) || null;
    lib.pop?.remove();
    frame(map, st, true);
    const box = document.querySelector(".rmap-l");
    box.querySelector(".rchips").outerHTML = chipsHtml(st.r, st.areas, st.all, st.one);
    box.querySelector(".rmap-side").outerHTML = lside(st.r, st.one, st.all, st.row);
    box.querySelector(`.rchip[data-mpick="${CSS.escape(slug)}"]`)?.focus();
    return true;
  };

  // ---- the small map beside a story ----
  // The street map is drawn once, when the small map is about to be seen, and kept as a picture: no live map stays
  // running beside the story, and the page can redraw without loading it again. stills: place and zoom -> picture
  const stills = new Map();
  const still = (src) => `<img src="${src}" alt=""><span class="mpt on"></span><small>© OpenFreeMap © OpenMapTiles © OpenStreetMap</small>`;
  let sideSeen = null;
  function sideMap() {
    const el = document.querySelector(".pside-l"), st = lib.side;
    sideSeen?.disconnect();
    if (!el || !st || el.firstChild || lib.failed || navigator.connection?.saveData) return;
    // never fires while the small map is hidden (phones), so phones load nothing
    sideSeen = new IntersectionObserver((es) => {
      if (!es.some((e) => e.isIntersecting)) return;
      sideSeen.disconnect();
      loadLib().then(() => {
        if (!el.isConnected) return;
        const box = document.createElement("div");
        box.style.cssText = "position:absolute;inset:0;visibility:hidden";
        el.parentElement.appendChild(box);
        const map = new window.maplibregl.Map({ container: box, style: STYLE, center: [st.p.ll[1], st.p.ll[0]], zoom: st.zoom, interactive: false, attributionControl: false, fadeDuration: 0, canvasContextAttributes: { preserveDrawingBuffer: true } });
        const done = () => { map.remove(); box.remove(); };
        map.on("error", (e) => { if (!map.loaded() && /style|Failed to fetch/i.test(String(e.error?.message))) done(); });
        map.once("idle", () => {
          const src = map.getCanvas().toDataURL("image/webp", 0.9);
          done();
          stills.set(st.key, src);
          el.innerHTML = still(src);
          el.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 350, easing: "ease" });
        });
      }).catch(() => {}); // the drawn map stays
    }, { rootMargin: "100px" });
    sideSeen.observe(el.parentElement);
  }

  // ---- opening and closing the story map ----
  // the street map with news pins, centred on this story's place, put in the card the first time it opens.
  // If it cannot load, the card keeps our own 3D map, already drawn there.
  const smap = (pop) => {
    const box = pop.querySelector(".pmap-m"), st = lib.story;
    if (!box || !st || box.dataset.on || lib.failed) return;
    box.dataset.on = "1";
    const ours = [...box.childNodes];
    const keepOurs = () => { lib.failed = true; if (box.isConnected) box.replaceChildren(...ours); };
    loadLib().then(() => {
      if (!box.isConnected) return;
      const g = window.maplibregl, el = document.createElement("div");
      el.className = "lmap lmap-s";
      box.replaceChildren(el);
      const map = new g.Map({ container: el, style: STYLE, center: [st.p.ll[1], st.p.ll[0]], zoom: st.zoom, attributionControl: { compact: true }, cooperativeGestures: true, dragRotate: false, pitchWithRotate: false });
      map.addControl(new g.NavigationControl({ showCompass: false }), "bottom-right");
      map.on("error", (e) => { if (!map.loaded() && /style|Failed to fetch/i.test(String(e.error?.message))) { map.remove(); keepOurs(); } });
      pins(map, el, st.all, st.row, { cards: 2, here: st.p, first: st.s });
    }).catch(keepOurs);
  };
  const parts = () => [document.getElementById("pmap-pop"), document.querySelector(".pmap-back")];
  const close = (focus) => {
    const [pop, back] = parts();
    if (!pop || pop.hidden) return;
    pop.hidden = true; if (back) back.hidden = true;
    document.querySelectorAll("[data-pmap-open]").forEach((b) => b.setAttribute("aria-expanded", "false"));
    if (focus) document.querySelector(".pchip")?.focus();
  };
  const open = (from) => {
    const [pop, back] = parts();
    if (!pop) return;
    const chip = document.querySelector(".pchip"), byl = chip?.closest(".byl");
    if (byl && pop.parentElement !== byl) byl.appendChild(pop);
    if (chip && byl) pop.style.setProperty("--px", Math.max(0, Math.min(chip.offsetLeft, byl.clientWidth - 380)) + "px");
    smap(pop);
    pop.hidden = false; if (back) back.hidden = false;
    chip?.setAttribute("aria-expanded", "true");
    if (from !== chip) chip?.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    pop.querySelector(".pmap-x")?.focus({ preventScroll: true });
  };
  document.addEventListener("click", (e) => {
    const o = e.target.closest("[data-pmap-open]");
    if (o) { const pop = parts()[0]; pop && !pop.hidden && o.classList.contains("pchip") ? close() : open(o); return; }
    if (e.target.closest("[data-pmap-close]")) { close(true); return; }
    const pop = parts()[0];
    if (pop && !pop.hidden && !e.target.closest(".pmap-pop")) close();
    const v = e.target.closest("[data-rview]");
    if (v) setView(v.dataset.rview); // the region page redraws itself (script.js); a link just remembers the choice
    const m = e.target.closest("[data-mpick]");
    if (m && last) {
      picked[last.r] = m.dataset.mpick;
      if (lpick(m.dataset.mpick)) return;
      const box = document.querySelector(".rmap");
      if (box) { box.outerHTML = region(last.stories, last.r, last.row); document.querySelector(`[data-mpick="${CSS.escape(m.dataset.mpick)}"]`)?.focus(); }
    }
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") close(true); });

  window.placeMap = { chip, pop, side, region, toggle, view, placeOf };
})();
