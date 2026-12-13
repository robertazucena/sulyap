// Photos from Wikipedia when a story has no photo of its own subject. Rule: before a story is shown
// with a generic picture, read its details (headline, summary line, first paragraph), find the person,
// group, team or place it is about, and use the lead photo of their English Wikipedia article; when no
// article has that exact name, search Wikipedia and accept the top result only if its title carries the
// name. Entertainment and sports stories always try this first; sports stories then look for a game,
// moment or team photo (see lookup). Only freely licensed files are used
// (Wikipedia's "free" filter, then the licence checked on Commons), each credited like the other photos;
// logos, flags, maps and seals are skipped. When nothing fits, the story keeps its photo from photos.js.
// Results are cached for a day, and a slow answer is saved for the next visit.
(() => {
  const ALWAYS = new Set(["ent", "sports"]);
  const NEVER = new Set(["weather"]); // storm names are reused every few years: an article is usually an older storm
  const CACHE = "sulyap-wiki-photos-v3", DAY = 864e5, TIMEOUT = 3000, MAX_SEARCH = 16;
  const SKIP = /(?:^|[^a-z])(?:flags?|logos?|seals?|coat[ _]of[ _]arms|emblem|maps?|locator|location|orthographic|wordmark|insignia|icons?|participation|diagram|chart)(?![a-z])|\.svg$/i;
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

  // At most two requests open at a time, and a "too many requests" answer is retried after a pause:
  // Wikipedia refuses a burst, and one refusal used to drop every photo on the page.
  let open = 0; const waiting = [];
  const slot = () => (open < 2 ? (open++, Promise.resolve()) : new Promise((go) => waiting.push(go)));
  const free = () => { const next = waiting.shift(); next ? next() : open--; };
  const api = async (host, params) => {
    const q = new URLSearchParams({ format: "json", formatversion: "2", origin: "*", ...params });
    for (let tries = 0; ; tries++) {
      await slot();
      let r;
      try { r = await fetch(`https://${host}/w/api.php?${q}`); } finally { free(); }
      if (r.status === 429 && tries < 2) { await new Promise((go) => setTimeout(go, 800 * (tries + 1))); continue; }
      if (!r.ok) throw new Error(`${host} ${r.status}`);
      return r.json();
    }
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

  // Sports stories: only the person the story is about (Wikipedia says player, athlete, coach, owner...).
  // When there is none, photos.js has already given the story a photo of its own sport's court or field.
  const PLAYER = /\b(player|athlete|boxer|fighter|golfer|cyclist|swimmer|gymnast|sprinter|runner|footballer|coach|wrestler|pitcher|skater|archer|grandmaster|racing driver|jockey|olympian|tennis|pickleballer|weightlifter|pole vaulter|martial artist)\b/i;
  const TEAMISH = /\b(team|club|franchise|league|association|federation|tournament|competition|championship|season|stadium|arena|venue|company|organization|brand)\b/i;
  // a person who is not an athlete: "Filipino businessman (born 1968)", "American sports executive"
  const PERSON = /\(born \d{4}\)|\(\d{4}[–-]\d{4}\)|\b(born|businessman|businesswoman|businessperson|entrepreneur|executive|politician|commissioner|official|owner|team owner|actor|actress|singer|broadcaster|commentator|journalist|referee|umpire|manager)\b/i;




  // stories the newsroom has already checked are settled (live.js applied its photo, or none fitted)
  const needs = (photos) => (s) => !s.photoChecked && !NEVER.has(s.topic) && (ALWAYS.has(s.topic) || !photos?.[s.id]?.onTopic);
  async function lookup(stories, photos) {
    const want = stories.filter(needs(photos))
      .map((s) => ({ id: s.id, s, sports: s.topic === "sports", names: storyNames(s) }));
    const options = new Map(want.map((w) => [w.id, []])); // story id -> candidates, best first
    const add = (id, c) => c && options.get(id).push(c);

    // 1 player (sports) / the named person or thing (everything else): exact Wikipedia titles, then search
    const named = want.filter((w) => w.names.length);
    // sports: anyone the story features (a player, coach, owner, official), never a team, league or venue
    const fitsFor = (w) => (p) => p && (!w.sports || ((PLAYER.test(p.desc) || PERSON.test(p.desc)) && !TEAMISH.test(p.desc)));
    const pages = await byTitle([...new Set(named.flatMap((w) => w.names))]);
    const done = new Set();
    for (const w of named) { const n = w.names.find((x) => fitsFor(w)(pages.get(x))); if (n) { add(w.id, { ...pages.get(n), tier: w.sports ? "player" : "subject" }); done.add(w.id); } }
    const left = named.filter((w) => !done.has(w.id));
    const ask = [...new Set(left.flatMap((w) => w.names.slice(0, 2)))].slice(0, MAX_SEARCH);
    if (ask.length) {
      const found = await bySearch(ask);
      for (const w of left) { const n = w.names.find((x) => fitsFor(w)(found.get(x))); if (n) add(w.id, { ...found.get(n), tier: w.sports ? "player" : "subject" }); }
    }

    // no game, event or team photos (2026-12-13): keyword matches on Commons kept finding old or foreign teams
    // (a 1953 Indiana team for an NCAA Finals story); a sports story without its person keeps its sport's photo

    // licence, credit, size and a thumbnail for every candidate, from Commons
    const files = [...new Set([...options.values()].flat().map((c) => c.file))], info = new Map();
    for (let i = 0; i < files.length; i += 50) {
      const d = await api("commons.wikimedia.org", { action: "query", titles: files.slice(i, i + 50).map((f) => "File:" + f).join("|"),
        prop: "imageinfo", iiprop: "extmetadata|url|size", iiurlwidth: "960" });
      const norm = new Map((d.query?.normalized || []).map((x) => [x.to, x.from]));
      for (const p of d.query?.pages || []) {
        const ii = p.imageinfo?.[0]; if (!ii) continue;
        const md = ii.extmetadata || {}, lic = strip(md.LicenseShortName?.value), by = strip(md.Artist?.value).slice(0, 60);
        if (!LICENSE.test(lic) || (ii.width || 0) < 640) continue;
        info.set((norm.get(p.title) || p.title).replace(/^File:/, "").replace(/ /g, "_"),
          { lic, by: by || "Unknown", page: ii.descriptionurl, licUrl: strip(md.LicenseUrl?.value), thumb: ii.thumburl });
      }
    }
    const today = new Date().toISOString().slice(0, 10), out = {};
    for (const [id, list] of options) {
      for (const c of list) {
        const i = info.get(c.file.replace(/ /g, "_")); if (!i) continue;
        const url = c.thumb || i.thumb; if (!url) continue;
        out[id] = { url, src: url, srcset: "", by: i.by, site: "Wikimedia Commons", page: i.page, license: i.lic, licenseUrl: i.licUrl,
          title: c.title, tier: c.tier, commercial: true, retrieved: today,
          credit: c.tier === "game" || c.tier === "moment" ? `${c.title} · ${i.by} / Wikimedia Commons` : `${i.by} / Wikimedia Commons`,
          wiki: true, onTopic: true };
        break;
      }
    }
    return out;
  }

  window.SULYAP_WIKI = async (stories, photos) => {
    const sig = "v5|" + stories.filter(needs(photos)).map((s) => s.id + ":" + s.title).join("|");
    if (!stories.some(needs(photos))) return {};
    try { const c = JSON.parse(localStorage.getItem(CACHE) || "null"); if (c && c.sig === sig && Date.now() - c.t < DAY) return c.v; } catch {}
    // a slow answer still finishes and is saved, so the next page load has it
    const job = lookup(stories, photos).then((v) => { try { localStorage.setItem(CACHE, JSON.stringify({ t: Date.now(), sig, v })); } catch {} return v; });
    try { return await Promise.race([job, new Promise((_, no) => setTimeout(() => no(new Error("timeout")), TIMEOUT))]); }
    catch (e) { console.warn("Wikipedia photos skipped:", e.message); return {}; }
  };
  window.SULYAP_WIKI_NAMES = storyNames; // for checks
})();
