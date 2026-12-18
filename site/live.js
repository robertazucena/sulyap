// Sulyap live data loader.
// Reads published stories from Supabase, reshapes them into the prototype's story format,
// then starts the site (script.js). Works from file:// as well as from a web host.
// The key below is Supabase's PUBLISHABLE key: safe in the browser; the database only
// lets it read published stories and send sign-ups/tips (row level security).
(() => {
  const API = "https://awtbdzniyopcwolvrmuc.supabase.co/rest/v1";
  const KEY = "sb_publishable_UAGCHUEUOCW_uhdWoAvDUQ_qdUYzq_b";

  // Colour + one-line description per outlet (shown in "Who covered it").
  const OUTLET_INFO = {
    "Philippine Daily Inquirer": ["#1b3a6b", "National daily"],
    "Rappler": ["#c2410c", "Digital newsroom"],
    "GMA News": ["#1d4ed8", "Broadcast network"],
    "Philstar": ["#b91c1c", "National daily"],
    "Manila Bulletin": ["#0f5132", "National daily"],
    "The Manila Times": ["#3f3f46", "National daily"],
    "BusinessWorld": ["#7c2d12", "Business daily"],
    "SunStar": ["#a16207", "Regional network"],
    "Cebu Daily News": ["#0e7490", "Cebu daily"],
    "Panay News": ["#6d28d9", "Western Visayas daily"],
    "MindaNews": ["#15803d", "Mindanao news service"],
    "Punto Central Luzon": ["#9f1239", "Central Luzon news"],
    "iOrbit News": ["#0369a1", "Pampanga news"],
    "Bicol Mail": ["#4d7c0f", "Bicol weekly"],
    "Zigzag Weekly": ["#166534", "Baguio weekly"],
    "The Freeman": ["#991b1b", "Cebu daily"],
    "Digicast Negros": ["#be185d", "Negros digital newsroom"],
    "Visayan Daily Star": ["#1e40af", "Negros daily"],
    "Mindanao Times": ["#92400e", "Davao daily"],
    "Newsline Philippines": ["#115e59", "Davao digital newsroom"],
    "Davao Today": ["#5b21b6", "Davao digital newsroom"],
  };
  const TOPIC_LABEL = { nation: "Nation", business: "Business", regions: "Regions", weather: "Weather", sports: "Sports", ent: "Culture", tech: "Tech" };

  const minsAgo = (iso) => (iso ? Math.max(1, Math.round((Date.now() - Date.parse(iso)) / 60000)) : 0);

  // how "hot" a story is: every outlet report counts, weighted by its own age (hours), so a story
  // that many newsrooms cover right now beats one that piled up reports days ago. Mirrors hot() in script.js.
  const hot = (s) => s.outlets.reduce((t, o) => t + Math.pow(o[1] / 60 + 2, -1.5), 0) || Math.pow(s.mins / 60 + 2, -1.5);

  function shape(rows, sources) {
    // outlets we still follow; ones we stopped reading stay known so their older stories keep colour and region
    const outlets = {}, former = {};
    for (const s of sources) {
      const [color, desc] = OUTLET_INFO[s.name] || ["#475569", "News outlet"];
      (s.active === false ? former : outlets)[s.name] = [color, desc, s.region];
    }
    const stories = rows.map((r) => ({
      id: r.id,
      topic: r.topic,
      region: r.region,
      place: r.place || (r.region === "National" ? "Philippines" : r.region),
      scene: r.scene || "city",
      mins: minsAgo(r.published_at),
      reviewed: r.reviewed !== false, // every brief is approved by an editor now; the "not yet reviewed" label is only a safety net
      title: r.title,
      dek: r.dek || "",
      brief: r.brief || [],
      facts: r.facts || [],
      updates: (r.updates || []).map((u) => [minsAgo(u.at), u.body]),
      // [outlet name, minutes since the outlet published, link to the outlet's own article]
      // a time in the future is a feed timezone error: fall back to when the story was published
      outlets: (r.outlets || []).map((o) => [o.outlet, minsAgo(Date.parse(o.at) > Date.now() + 300000 ? r.published_at : o.at), o.url]),
      photoChecked: !!r.photo_checked, // the newsroom has looked for this story's photo (stories.photo)
    }));
    for (const st of stories) for (const [name] of st.outlets) if (!outlets[name]) outlets[name] = former[name] || ["#475569", "News outlet", "National"];
    const now = [...stories]
      // same order as the front page: coverage weighted by freshness, so older stories give way to new ones
      .sort((a, b) => hot(b) - hot(a) || a.mins - b.mins)
      .slice(0, 4)
      .map((s) => ({ k: TOPIC_LABEL[s.topic] || "Top story", v: s.title.length > 48 ? s.title.slice(0, 46) + "…" : s.title, to: storyUrl(s) }));
    // one unique representative photo per story (photos.js); credits on #/credits
    // stories with their own photo (below) don't take one from the library, so the library lasts longer without repeats
    const own = new Set(rows.filter((r) => r.photo?.url).map((r) => r.id));
    const photos = window.SULYAP_ASSIGN ? SULYAP_ASSIGN(stories.filter((s) => !own.has(s.id))) : {};
    // the newsroom's own find comes first: player, game, moment or team for sports; the person for entertainment
    for (const r of rows) if (r.photo?.url) photos[r.id] = { ...photos[r.id], ...r.photo, srcset: "", wiki: true, onTopic: true };
    const following = Object.keys(outlets).filter((n) => !former[n]).length; // for "We follow N newsrooms"
    return { stories, outlets, following, now, photos };
  }

  async function get(path) {
    const res = await fetch(`${API}/${path}`, { headers: { apikey: KEY } });
    if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
    return res.json();
  }

  function start() {
    const s = document.createElement("script");
    s.src = "script.js?v=20261218a"; // bump the version with every deploy that changes script.js
    document.body.appendChild(s);
  }

  function note(text) {
    const el = document.getElementById("edition-note");
    if (el) el.textContent = text;
  }

  // ------------------------------------------------------------ real data in place of sample panels
  // Weather: Open-Meteo (free, no key; check its licence for commercial use at launch).
  // Peso: Frankfurter (European Central Bank reference rates, updated each working day).
  const CITIES = [["Manila", 14.5995, 120.9842], ["Baguio", 16.4023, 120.596], ["Cebu", 10.3157, 123.8854],
    ["Iloilo", 10.7202, 122.5621], ["Davao", 7.1907, 125.4553], ["Zamboanga", 6.9214, 122.079]];
  const WMO = (c) => c === 0 ? "Clear" : c <= 2 ? "Partly cloudy" : c === 3 ? "Cloudy" : c <= 48 ? "Fog" : c <= 57 ? "Drizzle"
    : c <= 67 ? "Rain" : c <= 77 ? "Snow" : c <= 82 ? "Rain showers" : c <= 86 ? "Snow showers" : "Thunderstorms";
  const FX = [["USD", "US dollar"], ["EUR", "Euro"], ["JPY", "Japanese yen (100)"], ["SGD", "Singapore dollar"], ["HKD", "Hong Kong dollar"]];
  const live = { wx: null, fx: null, qk: null };
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const cached = async (key, mins, fn) => {
    try { const c = JSON.parse(localStorage.getItem(key) || "null"); if (c && Date.now() - c.t < mins * 60000) return c.v; } catch {}
    const v = await fn(); try { localStorage.setItem(key, JSON.stringify({ t: Date.now(), v })); } catch {} return v;
  };
  const loadWx = () => cached("sulyap-wx", 30, async () => {
    const q = new URLSearchParams({ latitude: CITIES.map((c) => c[1]).join(","), longitude: CITIES.map((c) => c[2]).join(","),
      current: "temperature_2m,weather_code,precipitation", daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max",
      timezone: "Asia/Manila", forecast_days: "3" });
    const r = await fetch("https://api.open-meteo.com/v1/forecast?" + q); if (!r.ok) throw new Error("weather " + r.status);
    return (await r.json()).map((d, i) => ({ city: CITIES[i][0], now: d.current, daily: d.daily }));
  });
  const loadFx = () => cached("sulyap-fx", 360, async () => {
    const r = await fetch("https://api.frankfurter.dev/v1/latest?base=PHP&symbols=" + FX.map((f) => f[0]).join(","));
    if (!r.ok) throw new Error("fx " + r.status); return r.json();
  });
  const loadQk = () => cached("sulyap-quakes-30d", 10, async () => {
    const since = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
    const q = new URLSearchParams({ format: "geojson", starttime: since, minlatitude: "4", maxlatitude: "21.5", minlongitude: "116",
      maxlongitude: "127.5", minmagnitude: "2.5", orderby: "time", limit: "8" });
    const r = await fetch("https://earthquake.usgs.gov/fdsnws/event/1/query?" + q); if (!r.ok) throw new Error("quakes " + r.status);
    return (await r.json()).features.map((f) => ({ mag: f.properties.mag, place: f.properties.place, t: f.properties.time, url: f.properties.url }));
  });
  const agoT = (t) => { const m = Math.max(1, Math.round((Date.now() - t) / 6e4)); return m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} hr ago` : `${Math.round(m / 1440)} d ago`; };
  // weather page: one tile per city, now + today
  const tilesWx = () => live.wx ? live.wx.map((w) => `<li class="wx-tile"><span class="wx-city">${w.city}</span>
      <span class="wx-now"><b>${Math.round(w.now.temperature_2m)}°</b></span>
      <span class="wx-cond">${WMO(w.now.weather_code)}</span>
      <span class="wx-day">${Math.round(w.daily.temperature_2m_min[0])}–${Math.round(w.daily.temperature_2m_max[0])}°C · rain ${w.daily.precipitation_probability_max[0] ?? 0}%</span></li>`).join("")
    : live.wxErr ? '<li class="wx-msg">The forecast could not load. Try again in a few minutes, or see PAGASA.</li>'
    : CITIES.map((c) => `<li class="wx-tile is-loading"><span class="wx-city">${c[0]}</span><span class="wx-now"><b>–°</b></span><span class="wx-cond">Loading…</span></li>`).join("");
  const rowsQk = () => live.qk ? (live.qk.length ? live.qk.map((q) => `<li><span><b class="qk-mag${q.mag >= 5 ? " big" : q.mag >= 4 ? " mid" : ""}">M${q.mag.toFixed(1)}</b>
      <a href="${q.url}" target="_blank" rel="noopener">${esc(q.place || "Philippine area")}</a></span><span class="qk-t">${agoT(q.t)}</span></li>`).join("")
      : "<li><span>No magnitude 2.5+ earthquakes recorded near the Philippines in the past 30 days.</span></li>")
    : live.qkErr ? "<li><span>Earthquake data could not load. See PHIVOLCS.</span></li>" : "<li><span>Loading earthquakes…</span></li>";
  // storm watch: Sulyap's own latest storm stories (Sulyap does not issue warnings)
  const STORMY = /typhoon|tropical (storm|depression)|super typhoon|\bsignal no|wind signal|\bpar\b|low pressure|\blpa\b|bagyo|storm surge|habagat|amihan|monsoon/i;
  const stormNews = () => (window.SULYAP_LIVE?.stories || []).filter((s) => ["weather", "nation", "regions"].includes(s.topic) && STORMY.test(s.title + " " + s.dek) && s.mins < 100 * 1440)
    .sort((a, b) => a.mins - b.mins).slice(0, 4);
  const agoM = (m) => m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} hr ago` : `${Math.round(m / 1440)} d ago`;
  const rowsWx = () => live.wx ? live.wx.map((w) => `<li><span>${w.city}</span><span>${Math.round(w.now.temperature_2m)}°C · ${WMO(w.now.weather_code)}</span></li>`).join("")
    : '<li><span>Loading weather…</span><span></span></li>';
  const rowsFx = () => live.fx ? FX.map(([c, n]) => { const per = 1 / live.fx.rates[c] * (c === "JPY" ? 100 : 1);
      return `<li><span>${n}</span><span>₱${per.toFixed(2)}</span></li>`; }).join("") : '<li><span>Loading rates…</span><span></span></li>';
  const rowsFc = () => live.wx ? live.wx.map((w) => `<li><span><b>${w.city}</b>&nbsp; ${WMO(w.daily.weather_code[1])} tomorrow</span><span style="font-weight:500;color:var(--muted)">${Math.round(w.daily.temperature_2m_min[1])}–${Math.round(w.daily.temperature_2m_max[1])}°C, rain ${w.daily.precipitation_probability_max[1] ?? 0}%</span></li>`).join("")
    : '<li><span>Loading forecast…</span><span></span></li>';
  const fxNote = () => live.fx ? `Reference rates for ${live.fx.date}, European Central Bank.` : "European Central Bank reference rates.";
  const OFFICIAL = '<ul class="rows"><li><span>Storm signals and rainfall warnings</span><span><a href="https://www.pagasa.dost.gov.ph" target="_blank" rel="noopener">PAGASA</a></span></li><li><span>Earthquakes and volcanoes</span><span><a href="https://www.phivolcs.dost.gov.ph" target="_blank" rel="noopener">PHIVOLCS</a></span></li><li><span>Disaster updates</span><span><a href="https://ndrrmc.gov.ph" target="_blank" rel="noopener">NDRRMC</a></span></li><li><span>National emergency hotline</span><span>911</span></li></ul>';

  function fill() {
    document.querySelectorAll("[data-live=wxt]").forEach((el) => (el.innerHTML = tilesWx()));
    document.querySelectorAll("[data-live=qk]").forEach((el) => (el.innerHTML = rowsQk()));
    document.querySelectorAll("[data-live=wx]").forEach((el) => (el.innerHTML = rowsWx()));
    document.querySelectorAll("[data-live=fc]").forEach((el) => (el.innerHTML = rowsFc()));
    document.querySelectorAll("[data-live=fx]").forEach((el) => (el.innerHTML = rowsFx()));
    document.querySelectorAll("[data-live=fxnote]").forEach((el) => (el.textContent = fxNote()));
  }

  window.SULYAP_PATCH = () => {
    // Sample-only figures never appear on the live site.
    [SIGNALS, QUAKES, SUSP, GAMES, MARKETS].forEach((a) => (a.length = 0));
    window.numbersBand = () => `<section class="inst"><div class="wrap"><div class="inst-head"><div><h2>Today's numbers</h2><p>Weather from Open-Meteo, peso rates from the European Central Bank.</p></div><a class="more" style="color:#fff" href="#/weather">Forecast</a></div>
      <div class="inst-grid"><div class="inst-col"><h3>Weather now</h3><ul class="rows" data-live="wx">${rowsWx()}</ul></div>
      <div class="inst-col"><h3>The peso</h3><ul class="rows" data-live="fx">${rowsFx()}</ul><small style="opacity:.6" data-live="fxnote">${fxNote()}</small></div>
      <div class="inst-col"><h3>Official warnings</h3>${OFFICIAL}</div></div></div></section>`;
    window.stormBand = () => {
      if (!location.hash.startsWith("#/weather")) return "";
      const news = stormNews();
      return `<div class="wxd">
        <section class="wxd-now" aria-labelledby="wxd-now-h"><div class="wxd-h"><h2 id="wxd-now-h">Weather now</h2><p>Six cities, from Open-Meteo. Updated every 30 minutes.</p></div>
          <ul class="wx-tiles" data-live="wxt">${tilesWx()}</ul></section>
        <section class="panel wxd-storm" aria-labelledby="wxd-storm-h"><h3 id="wxd-storm-h">Storm watch</h3>
          <p>Sulyap does not issue warnings. Signals and rainfall advisories come from <a href="https://www.pagasa.dost.gov.ph" target="_blank" rel="noopener">PAGASA</a> and your local government.</p>
          <ul class="rows">${news.length ? news.map((s) => `<li><span><a href="${storyUrl(s)}">${esc(s.title)}</a></span><span class="qk-t">${agoM(s.mins)}</span></li>`).join("")
            : '<li><span>No storm stories on Sulyap in the past 100 days.</span></li>'}</ul>
          <h4 class="sig-h">Wind signals at a glance</h4>
          <ul class="sig-key">${[["1", "39–61 km/h", "Strong winds"], ["2", "62–88 km/h", "Gale-force winds"], ["3", "89–117 km/h", "Storm-force winds"],
            ["4", "118–184 km/h", "Typhoon-force winds"], ["5", "185 km/h or more", "Typhoon-force winds"]]
            .map(([n, w, d]) => `<li><b class="sig-n s${n}">${n}</b><span>${d}</span><span class="qk-t">${w}</span></li>`).join("")}</ul>
          <small class="sig-src">Tropical Cyclone Wind Signals, from PAGASA.</small></section>
        <section class="panel wxd-quake" aria-labelledby="wxd-quake-h"><h3 id="wxd-quake-h">Recent earthquakes</h3>
          <p>Magnitude 2.5 and up near the Philippines, past 30 days, from the US Geological Survey. Official reports: <a href="https://www.phivolcs.dost.gov.ph" target="_blank" rel="noopener">PHIVOLCS</a>.</p>
          <ul class="rows" data-live="qk">${rowsQk()}</ul></section>
      </div>`;
    };
    window.hotlinesPanel = () => `<div class="panel"><h3>Emergency numbers</h3><p>Save these before you need them.</p><ul class="rows">
      <li><span>National emergency hotline</span><span><a href="tel:911">911</a></span></li>
      <li><span>Philippine Red Cross</span><span><a href="tel:143">143</a></span></li>
      <li><span>Your city or municipal disaster office</span><span>Check your LGU page</span></li></ul>
      <h3 style="margin-top:18px">Official sources</h3>${OFFICIAL.replace(/<li><span>National emergency hotline.*?<\/li>/, "")}</div>`;
    window.marketsPanel = () => `<div class="panel"><h3>The peso</h3><p data-live="fxnote">${fxNote()}</p><ul class="rows" data-live="fx">${rowsFx()}</ul></div>`;
    window.suspPanel = () => `<div class="panel"><h3>Tomorrow's weather</h3><p>Forecast from Open-Meteo.</p><ul class="rows" data-live="fc">${rowsFc()}</ul></div>`;
    window.quakePanel = () => "";
    window.scoresStrip = () => "";
    const css = document.createElement("style");
    css.textContent = "section.block:empty{display:none}";
    document.head.appendChild(css);
    new MutationObserver(fill).observe(document.getElementById("view"), { childList: true });
    loadWx().then((v) => { live.wx = v; fill(); }).catch((e) => { live.wxErr = true; fill(); console.warn("weather unavailable", e); });
    loadQk().then((v) => { live.qk = v; fill(); }).catch((e) => { live.qkErr = true; fill(); console.warn("earthquakes unavailable", e); });
    loadFx().then((v) => { live.fx = v; fill(); }).catch((e) => console.warn("rates unavailable", e));
  };

  // ------------------------------------------------------------ forms go to the editors (database)
  const okEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
  const post = (table, row) => fetch(`${API}/${table}`, {
    method: "POST", headers: { apikey: KEY, "content-type": "application/json", prefer: "return=minimal" }, body: JSON.stringify(row),
  }).then((r) => { if (!r.ok && r.status !== 409) console.error(`${table} insert failed`, r.status); });
  document.addEventListener("submit", (e) => {
    const f = e.target, a = Object.fromEntries(new FormData(f));
    if (f.id === "subform") {
      const email = (a.e || "").trim().toLowerCase();
      if (okEmail(email)) post("subscribers", { email }); // 409 = already subscribed, fine
    } else if (f.id === "contactform") {
      const m = (a.m || "").trim(), email = (a.e || "").trim();
      if (!m || (email && !okEmail(email))) return; // script.js shows the error
      const liveIds = new Set((window.SULYAP_LIVE?.stories || []).map((s) => s.id));
      post("messages", { kind: a.k || "tip", body: m.slice(0, 5000), email: email || null,
        story_id: liveIds.has(+a.s) ? +a.s : null });
    }
  }, true);

  Promise.all([
    get("public_stories?select=*&order=published_at.desc&limit=300"),
    get("sources?select=name,region,active"),
  ])
    .then(async ([rows, sources]) => {
      // a link to an older story (from a search engine, say) that is no longer among the newest 300
      const want = +(/^#\/story\/(\d+)/.exec(SULYAP_HERE()) || [])[1];
      if (want && !rows.some((r) => r.id === want)) rows.push(...await get(`public_stories?select=*&id=eq.${want}`).catch(() => []));
      window.SULYAP_LIVE = shape(rows, sources);
      if (!rows.length) return empty("No stories have been published yet. New briefs arrive through the day.");
      // no photo of the story's own subject? the person, group or place it is about, from Wikipedia (wiki-photos.js)
      if (window.SULYAP_WIKI) Object.assign(SULYAP_LIVE.photos, await SULYAP_WIKI(SULYAP_LIVE.stories, SULYAP_LIVE.photos));
      start();
    })
    .catch((e) => {
      console.error("Sulyap live data failed to load", e);
      empty("Sulyap could not load the latest stories. Please try again in a few minutes.");
    });

  // Sample stories are a design aid: they show only in a local preview (file://), never on the web,
  // so readers can never see made-up news.
  function empty(msg) {
    if (location.protocol === "file:") { note(msg + " This local preview is showing sample stories."); window.SULYAP_LIVE = null; return start(); }
    document.getElementById("view").innerHTML = `<div class="wrap"><div class="ptitle"><h1>Sulyap</h1><p>${msg}</p></div></div>`;
  }
})();
