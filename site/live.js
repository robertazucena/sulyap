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
  };
  const TOPIC_LABEL = { nation: "Nation", business: "Business", regions: "Regions", weather: "Weather", sports: "Sports", ent: "Culture" };

  const minsAgo = (iso) => (iso ? Math.max(1, Math.round((Date.now() - Date.parse(iso)) / 60000)) : 0);

  function shape(rows, sources) {
    const outlets = {};
    for (const s of sources) {
      const [color, desc] = OUTLET_INFO[s.name] || ["#475569", "News outlet"];
      outlets[s.name] = [color, desc, s.region];
    }
    const stories = rows.map((r) => ({
      id: r.id,
      topic: r.topic,
      region: r.region,
      place: r.place || (r.region === "National" ? "Philippines" : r.region),
      scene: r.scene || "city",
      mins: minsAgo(r.published_at),
      title: r.title,
      dek: r.dek || "",
      brief: r.brief || [],
      facts: r.facts || [],
      updates: (r.updates || []).map((u) => [minsAgo(u.at), u.body]),
      // [outlet name, minutes since the outlet published, link to the outlet's own article]
      outlets: (r.outlets || []).map((o) => [o.outlet, minsAgo(o.at), o.url]),
    }));
    for (const st of stories) for (const [name] of st.outlets) if (!outlets[name]) outlets[name] = ["#475569", "News outlet", "National"];
    const now = [...stories]
      .sort((a, b) => b.outlets.length - a.outlets.length || a.mins - b.mins)
      .slice(0, 4)
      .map((s) => ({ k: TOPIC_LABEL[s.topic] || "Top story", v: s.title.length > 48 ? s.title.slice(0, 46) + "…" : s.title, to: `#/story/${s.id}` }));
    // one representative photo per story, credited (photos.js)
    const photos = window.SULYAP_PICK ? Object.fromEntries(stories.map((s) => [s.id, SULYAP_PICK(s)])) : {};
    return { stories, outlets, now, photos };
  }

  async function get(path) {
    const res = await fetch(`${API}/${path}`, { headers: { apikey: KEY } });
    if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
    return res.json();
  }

  function start() {
    const s = document.createElement("script");
    s.src = "script.js";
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
  const live = { wx: null, fx: null };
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
  const rowsWx = () => live.wx ? live.wx.map((w) => `<li><span>${w.city}</span><span>${Math.round(w.now.temperature_2m)}°C · ${WMO(w.now.weather_code)}</span></li>`).join("")
    : '<li><span>Loading weather…</span><span></span></li>';
  const rowsFx = () => live.fx ? FX.map(([c, n]) => { const per = 1 / live.fx.rates[c] * (c === "JPY" ? 100 : 1);
      return `<li><span>${n}</span><span>₱${per.toFixed(2)}</span></li>`; }).join("") : '<li><span>Loading rates…</span><span></span></li>';
  const rowsFc = () => live.wx ? live.wx.map((w) => `<li><span><b>${w.city}</b>&nbsp; ${WMO(w.daily.weather_code[1])} tomorrow</span><span style="font-weight:500;color:var(--muted)">${Math.round(w.daily.temperature_2m_min[1])}–${Math.round(w.daily.temperature_2m_max[1])}°C, rain ${w.daily.precipitation_probability_max[1] ?? 0}%</span></li>`).join("")
    : '<li><span>Loading forecast…</span><span></span></li>';
  const fxNote = () => live.fx ? `Reference rates for ${live.fx.date}, European Central Bank.` : "European Central Bank reference rates.";
  const OFFICIAL = '<ul class="rows"><li><span>Storm signals and rainfall warnings</span><span><a href="https://www.pagasa.dost.gov.ph" target="_blank" rel="noopener">PAGASA</a></span></li><li><span>Earthquakes and volcanoes</span><span><a href="https://www.phivolcs.dost.gov.ph" target="_blank" rel="noopener">PHIVOLCS</a></span></li><li><span>Disaster updates</span><span><a href="https://ndrrmc.gov.ph" target="_blank" rel="noopener">NDRRMC</a></span></li><li><span>National emergency hotline</span><span>911</span></li></ul>';

  function fill() {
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
    window.stormBand = () => location.hash.startsWith("#/weather")
      ? `<div class="panel"><h3>Storm signals</h3><p>Sulyap does not issue warnings. For tropical cyclone signals and rainfall advisories, follow PAGASA and your local government.</p>${OFFICIAL}</div>` : "";
    window.marketsPanel = () => `<div class="panel"><h3>The peso</h3><p data-live="fxnote">${fxNote()}</p><ul class="rows" data-live="fx">${rowsFx()}</ul></div>`;
    window.suspPanel = () => `<div class="panel"><h3>Tomorrow's weather</h3><p>Forecast from Open-Meteo.</p><ul class="rows" data-live="fc">${rowsFc()}</ul></div>`;
    window.quakePanel = () => "";
    window.scoresStrip = () => "";
    const css = document.createElement("style");
    css.textContent = "section.block:empty{display:none}";
    document.head.appendChild(css);
    new MutationObserver(fill).observe(document.getElementById("view"), { childList: true });
    loadWx().then((v) => { live.wx = v; fill(); }).catch((e) => console.warn("weather unavailable", e));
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
    get("sources?select=name,region&active=eq.true"),
  ])
    .then(([rows, sources]) => {
      window.SULYAP_LIVE = shape(rows, sources);
      if (!rows.length) return empty("No stories have been published yet. New briefs arrive through the day.");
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
