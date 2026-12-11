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

  // Sports stories try four kinds of photo, in this order, and keep the first that is free to use:
  //   1 player   the person the story is about (Wikipedia says player, athlete, coach...)
  //   2 game     a Commons photo of the two teams in the headline playing each other
  //   3 moment   a Commons photo of the league or event the story names (NBA Cup, Champions League...)
  //   4 team     the team's Wikipedia article, or a Commons photo of the team
  // When none fits, photos.js has already given the story a photo of its own sport's court or field.
  // A game or moment photo is from another day: its Commons title (with its date) goes in the credit.
  const PLAYER = /\b(player|athlete|boxer|fighter|golfer|cyclist|swimmer|gymnast|sprinter|runner|footballer|coach|wrestler|pitcher|skater|archer|grandmaster|racing driver|jockey|olympian|tennis|pickleballer|weightlifter|pole vaulter|martial artist)\b/i;
  const TEAMISH = /\b(team|club|franchise|league|association|federation|tournament|competition|championship|season|stadium|arena|venue|company|organization|brand)\b/i;
  const TEAM = /\b(team|club|franchise|squad)\b/i;
  // a person who is not an athlete: "Filipino businessman (born 1968)", "American sports executive"
  const PERSON = /\(born \d{4}\)|\(\d{4}[–-]\d{4}\)|\b(born|businessman|businesswoman|businessperson|entrepreneur|executive|politician|commissioner|official|owner|team owner|actor|actress|singer|broadcaster|commentator|journalist|referee|umpire|manager)\b/i;
  const EVENT = /\b(cup|league|championships?|games|open|finals?|tour|season|series|classic|grand prix|olympics|tournament|conference)\b/i;
  const NATION = /^(philippines|pilipinas|gilas|vietnam|thailand|indonesia|malaysia|singapore|japan|korea|south korea|china|chinese taipei|taiwan|hong kong|australia|new zealand|usa|united states|cambodia|myanmar|laos|india|iran|qatar|saudi arabia|jordan|lebanon|guam|mongolia)$/i;
  const SPORT_WORD = { sp_basketball: "basketball", sp_football: "football", sp_tennis: "tennis", sp_volleyball: "volleyball",
    sp_baseball: "baseball", sp_golf: "golf", sp_boxing: "boxing", sp_swimming: "swimming", sp_athletics: "athletics",
    sp_pickleball: "pickleball", sp_billiards: "billiards", sp_chess: "chess", sp_cycling: "cycling", sp_motorsport: "racing",
    sp_esports: "esports", sp_martial: "martial arts" };
  const LEAGUES = /\b(NBA|PBA|WNBA|FIBA|UAAP|NCAA|PVL|MPVA|EASL|MPBL|UFC|PGA|LPGA|ATP|WTA|FIFA|UEFA|AFC|MLB|NFL|NHL|F1|SEA Games|Asian Games)\b/g;
  // "Spurs beat Grizzlies 109-91 ..." -> ["Spurs", "Grizzlies"]; "TNT beats Barangay Ginebra 82-74" -> ["TNT", "Barangay Ginebra"]
  const VERSUS = /^(?:[A-Z][\w.'-]*\s+){0,1}?((?:[A-Z0-9][\w.'&-]*\s?){1,4}?)\s+(?:beats?|tops?|downs?|edges?|routs?|sweeps?|stuns?|blanks?|outlasts?|crushes|clobbers?|thrashes|whips?|survives?|holds off|dispatches|eliminates?|ousts?|defeats?|over|vs\.?|versus|and)\s+((?:[A-Z0-9][\w.'&-]*\s?){1,4})/;
  function teamsOf(title) {
    const m = VERSUS.exec(strip(title).replace(/[‘’]/g, "'"));
    if (!m) return null;
    const clean = (x) => x.trim().replace(/'s?$/, "").split(/\s+/).filter((w) => !/^\d/.test(w)).join(" ");
    const t = [clean(m[1]), clean(m[2])];
    return t.every((x) => x && !LEAD.has(x.toLowerCase())) ? t : null;
  }
  const has = (title, words) => { const t = fold(title); return fold(words).split(/\s+/).every((w) => t.includes(w)); };
  // Commons file search: the first freely named photo (not a logo or map) whose title carries every `must` word group
  async function commonsFile(query, must) {
    const d = await api("commons.wikimedia.org", { action: "query", list: "search", srsearch: `${query} filetype:bitmap`, srnamespace: "6", srlimit: "12" });
    const hit = (d.query?.search || []).map((r) => r.title).find((t) => /\.jpe?g$/i.test(t) && !SKIP.test(t) && must.every((m) => has(t, m)));
    return hit ? hit.replace(/^File:/, "") : null;
  }
  // a few stories at a time, so a visitor never sends Wikimedia a burst of requests
  async function tryAll(jobs, width = 4) {
    const q = [...jobs];
    await Promise.all(Array.from({ length: width }, async () => { while (q.length) await q.shift()().catch(() => null); }));
  }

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

    // 2-4 for sports stories: game, moment, team (searched together, kept in that order)
    const sport = want.filter((w) => w.sports);
    await tryAll(sport.map((w) => async () => {
      const word = SPORT_WORD[photos?.[w.id]?.sport] || "";
      const text = [w.s.title, w.s.dek, (w.s.brief || [])[0]].join(" ");
      const leagues = [...new Set(text.match(LEAGUES) || [])];
      const teams = teamsOf(w.s.title);
      const events = w.names.filter((n) => EVENT.test(n));
      const [game, moment, team] = await Promise.all([
        // both teams in the file's title; national teams also need the sport ("Philippines Vietnam" alone is anything)
        teams ? commonsFile(`${teams.join(" ")} ${leagues[0] || word}`.trim(),
          teams.some((t) => NATION.test(t)) && word ? [...teams, word] : teams).catch(() => null) : null,
        events.length ? commonsFile(events[0], [events[0]]).catch(() => null) : null,
        teams ? commonsFile(`${teams[0]} ${leagues[0] || word}`.trim(), NATION.test(teams[0]) && word ? [teams[0], word] : [teams[0]]).catch(() => null) : null,
      ]);
      if (game) add(w.id, { file: game, title: game.replace(/\.\w+$/, ""), tier: "game" });
      if (moment) add(w.id, { file: moment, title: moment.replace(/\.\w+$/, ""), tier: "moment" });
      // the team's own article first (a photo, never its logo), else the Commons photo found above
      if (teams) {
        const t = await bySearch([`${teams[0]}`]).catch(() => new Map());
        const p = t.get(teams[0]);
        if (p && TEAM.test(p.desc)) add(w.id, { ...p, tier: "team" });
      }
      if (team) add(w.id, { file: team, title: team.replace(/\.\w+$/, ""), tier: "team" });
    }));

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
    const sig = "v4|" + stories.filter(needs(photos)).map((s) => s.id + ":" + s.title).join("|");
    if (!stories.some(needs(photos))) return {};
    try { const c = JSON.parse(localStorage.getItem(CACHE) || "null"); if (c && c.sig === sig && Date.now() - c.t < DAY) return c.v; } catch {}
    // a slow answer still finishes and is saved, so the next page load has it
    const job = lookup(stories, photos).then((v) => { try { localStorage.setItem(CACHE, JSON.stringify({ t: Date.now(), sig, v })); } catch {} return v; });
    try { return await Promise.race([job, new Promise((_, no) => setTimeout(() => no(new Error("timeout")), TIMEOUT))]); }
    catch (e) { console.warn("Wikipedia photos skipped:", e.message); return {}; }
  };
  window.SULYAP_WIKI_NAMES = storyNames; // for checks
})();
