// Photos from Wikipedia when a story has no photo of its own subject. Rule: before a story is shown
// with a generic picture, read its details (headline, summary line, first paragraph), find the person,
// group, team or place it is about, and use the lead photo of their English Wikipedia article; when no
// article has that exact name, search Wikipedia and accept the top result only if its title carries the
// name. Entertainment and sports stories always try this first. Only freely licensed files are used
// (Wikipedia's "free" filter, then the licence checked on Commons), each credited like the other photos;
// logos, flags, maps and seals are skipped. When nothing fits, the story keeps its photo from photos.js.
// Results are cached for a day, and a slow answer is saved for the next visit.
(() => {
  const ALWAYS = new Set(["ent", "sports"]);
  const NEVER = new Set(["weather"]); // storm names are reused every few years: an article is usually an older storm
  const SPORT = /player|athlete|coach|boxer|fighter|team|club|league|tournament|championship|olympi|sport|cyclist|swimmer|golfer|gymnast|referee|manager/i;
  const CACHE = "sulyap-wiki-photos-v2", DAY = 864e5, TIMEOUT = 3000, MAX_SEARCH = 16;
  const SKIP = /flag|logo|seal|coat[ _]of[ _]arms|emblem|map|locator|location|orthographic|wordmark|insignia|icon|\.svg$/i;
  const LICENSE = /^(CC0|CC BY(-SA)? \d\.\d.*|Public domain|PD.*)$/i;
  const SMALL = new Set(["of", "the", "de", "del", "dela", "la", "and", "&", "ng", "sa", "y", "van", "von"]);
  // capitalised only because they start a sentence, or too general to be what a story is about
  const LEAD = new Set(["the", "a", "an", "on", "in", "at", "for", "this", "that", "these", "after", "before", "when", "while", "as", "but",
    "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday", "january", "february", "march", "april", "may", "june",
    "july", "august", "september", "october", "november", "december", "officials", "residents", "authorities", "police"]);
  const strip = (h) => String(h || "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
  const fold = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

  // Capitalised runs, in order: "Sexbomb Girls join GMA's 'Unang Hirit'" -> Sexbomb Girls, GMA, Unang Hirit
  function names(text) {
    const words = String(text || "").replace(/[‘’]/g, "'").replace(/[“”"]/g, " ").split(/\s+/);
    const out = []; let run = [];
    const flush = () => {
      while (run.length && LEAD.has(run[0].toLowerCase())) run.shift();
      while (run.length && SMALL.has(run[run.length - 1].toLowerCase())) run.pop();
      if (run.length) out.push(run.join(" ")); run = [];
    };
    for (let w of words) {
      const end = /[.,:;!?)]$/.test(w), possessive = /'s?$/.test(w.replace(/[.,:;!?)]+$/, "")) && w.length > 3;
      w = w.replace(/^['(]+|[)'.,:;!?]+$/g, "").replace(/'s$/, "");
      if (!w) { flush(); continue; }
      if (/^[A-Z0-9][\w.\-']*$/.test(w) && !/^\d+(-\d+)?$/.test(w) && !/^\d+(st|nd|rd|th)$/i.test(w)) run.push(w);
      else if (run.length && SMALL.has(w.toLowerCase())) run.push(w);
      else flush();
      if (possessive || end) flush();
    }
    flush();
    // two words or more: a single word ("Grizzlies", "Spurs") too often leads to the wrong article
    return [...new Set(out)].filter((n) => n.split(" ").filter((w) => !/^\d/.test(w)).length >= 2);
  }
  // the story's details, headline first
  const storyNames = (s) => [...new Set([...names(s.title), ...names(s.dek), ...names((s.brief || [])[0])])].slice(0, 6);

  const api = async (host, params) => {
    const q = new URLSearchParams({ format: "json", formatversion: "2", origin: "*", ...params });
    const r = await fetch(`https://${host}/w/api.php?${q}`);
    if (!r.ok) throw new Error(`${host} ${r.status}`);
    return r.json();
  };

  // a named thing, not a general topic: no "(disambiguator)", and every main word capitalised
  // ("Supreme court", "World cup" and "Speaker (politics)" are articles about the idea, not the institution)
  const proper = (t) => !/[()]/.test(t) && t.split(/\s+/).every((w) => SMALL.has(w.toLowerCase()) || /^[^a-z]/.test(w));
  // exact titles (redirects followed) -> page with a free lead photo
  async function byTitle(list) {
    const found = new Map();
    for (let i = 0; i < list.length; i += 50) {
      const d = await api("en.wikipedia.org", { action: "query", titles: list.slice(i, i + 50).join("|"), redirects: "1",
        prop: "pageimages|pageprops", piprop: "thumbnail|name", pithumbsize: "960", pilicense: "free", ppprop: "disambiguation|wikibase-shortdesc" });
      const q = d.query || {}, back = new Map();
      for (const x of [...(q.normalized || []), ...(q.redirects || [])]) back.set(x.to, [...(back.get(x.to) || []), x.from]);
      const origins = (t) => { const seen = new Set([t]), todo = [t]; while (todo.length) for (const f of back.get(todo.pop()) || []) if (!seen.has(f)) { seen.add(f); todo.push(f); } return seen; };
      for (const p of q.pages || []) {
        if (p.missing || p.pageprops?.disambiguation !== undefined || !p.thumbnail || !p.pageimage || SKIP.test(p.pageimage) || !proper(p.title)) continue;
        for (const n of origins(p.title)) found.set(n, { title: p.title, thumb: p.thumbnail.source, file: p.pageimage, desc: p.pageprops?.["wikibase-shortdesc"] || "" });
      }
    }
    return found;
  }
  // search: the top article for a name, kept only if its title carries every word of the name
  async function bySearch(list) {
    const hits = await Promise.all(list.map((n) => api("en.wikipedia.org", { action: "query", list: "search", srsearch: n, srlimit: "1", srnamespace: "0" })
      .then((d) => [n, d.query?.search?.[0]?.title]).catch(() => [n, null])));
    // the result must carry every word of the name and add at most one ("Carmelle" -> "Carmelle Collado")
    const keep = hits.filter(([n, t]) => { if (!t) return false; const nw = fold(n).split(/\s+/), tw = fold(t).split(/\s+/);
      return nw.every((w) => tw.includes(w)) && tw.length - nw.length <= 1; });
    const pages = await byTitle([...new Set(keep.map(([, t]) => t))]);
    return new Map(keep.filter(([, t]) => pages.has(t)).map(([n, t]) => [n, pages.get(t)]));
  }

  async function lookup(stories, photos) {
    const want = stories.filter((s) => !NEVER.has(s.topic) && (ALWAYS.has(s.topic) || !photos?.[s.id]?.onTopic))
      .map((s) => ({ id: s.id, sports: s.topic === "sports", names: storyNames(s) })).filter((s) => s.names.length);
    const fits = (s, p) => p && (!s.sports || SPORT.test(p.desc)); // sports: a player, team or league, never the team's city
    const pages = await byTitle([...new Set(want.flatMap((s) => s.names))]);
    const chosen = new Map(); // story id -> page
    for (const s of want) { const n = s.names.find((x) => fits(s, pages.get(x))); if (n) chosen.set(s.id, pages.get(n)); }
    // still nothing: search Wikipedia for the story's first names (headline names come first)
    const left = want.filter((s) => !chosen.has(s.id));
    const ask = [...new Set(left.flatMap((s) => s.names.slice(0, 2)))].slice(0, MAX_SEARCH);
    if (ask.length) {
      const found = await bySearch(ask);
      for (const s of left) { const n = s.names.find((x) => fits(s, found.get(x))); if (n) chosen.set(s.id, found.get(n)); }
    }
    // credits and a second licence check from Commons
    const files = [...new Set([...chosen.values()].map((p) => p.file))], info = new Map();
    for (let i = 0; i < files.length; i += 50) {
      const d = await api("commons.wikimedia.org", { action: "query", titles: files.slice(i, i + 50).map((f) => "File:" + f).join("|"),
        prop: "imageinfo", iiprop: "extmetadata|url" });
      const norm = new Map((d.query?.normalized || []).map((x) => [x.to, x.from]));
      for (const p of d.query?.pages || []) {
        const ii = p.imageinfo?.[0]; if (!ii) continue;
        const md = ii.extmetadata || {}, lic = strip(md.LicenseShortName?.value), by = strip(md.Artist?.value).slice(0, 60);
        if (!LICENSE.test(lic)) continue;
        info.set((norm.get(p.title) || p.title).replace(/^File:/, "").replace(/ /g, "_"), { lic, by: by || "Unknown", page: ii.descriptionurl, licUrl: strip(md.LicenseUrl?.value) });
      }
    }
    const out = {};
    for (const [id, p] of chosen) {
      const c = info.get(p.file.replace(/ /g, "_")); if (!c) continue;
      out[id] = { url: p.thumb, src: p.thumb, srcset: "", by: c.by, site: "Wikimedia Commons", page: c.page, license: c.lic,
        licenseUrl: c.licUrl, title: p.title, credit: `${c.by} / Wikimedia Commons`, wiki: true, onTopic: true };
    }
    return out;
  }

  window.SULYAP_WIKI = async (stories, photos) => {
    const sig = "v3|" + stories.filter((s) => !NEVER.has(s.topic) && (ALWAYS.has(s.topic) || !photos?.[s.id]?.onTopic)).map((s) => s.id + ":" + s.title).join("|");
    try { const c = JSON.parse(localStorage.getItem(CACHE) || "null"); if (c && c.sig === sig && Date.now() - c.t < DAY) return c.v; } catch {}
    // a slow answer still finishes and is saved, so the next page load has it
    const job = lookup(stories, photos).then((v) => { try { localStorage.setItem(CACHE, JSON.stringify({ t: Date.now(), sig, v })); } catch {} return v; });
    try { return await Promise.race([job, new Promise((_, no) => setTimeout(() => no(new Error("timeout")), TIMEOUT))]); }
    catch (e) { console.warn("Wikipedia photos skipped:", e.message); return {}; }
  };
  window.SULYAP_WIKI_NAMES = storyNames; // for checks
})();
