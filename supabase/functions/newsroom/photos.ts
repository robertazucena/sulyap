// Story photos, found once by the newsroom and saved on the story (stories.photo), so every reader gets
// the right picture at once. Readers' browsers used to ask Wikipedia themselves, and Wikimedia refuses
// bursts from one address (phone networks share addresses), which left sports stories with venue shots.
//
// Order for a sports story; the first that is freely licensed wins:
//   1 player   anyone the story features (player, coach, owner, official): their Wikipedia lead photo,
//              exact article first, then a Wikipedia search; when the article has no free photo, a photo
//              titled with their full name on Commons, then Openverse (Flickr and others)
//   2 game     a Commons photo whose title names both teams in the headline
//   3 moment   a Commons photo of the league or event the story names (NBA Cup, Champions League...)
//   4 team     the team's Wikipedia article (a photo, never its logo), else a Commons photo of the team
// Entertainment stories use step 1 only (the person or group). Nothing found: photo stays null and the
// site shows a photo of the story's own sport (site/photos.js).
// A game or moment photo is from another day: its Commons title (usually dated) is part of the credit.
// Only freely licensed files (CC0, public domain, CC BY, CC BY-SA), each stored with its source page,
// photographer, licence, credit line, commercial-use permission and the date it was retrieved.
// This file has no Deno-only code, so `node photos.ts` can test it.

export type Story = { id: number; topic: string; title: string; dek?: string | null; brief?: string[] | null };
export type Photo = {
  url: string; src: string; page: string; by: string; site: string; license: string; licenseUrl: string;
  title: string; tier: "player" | "subject" | "game" | "moment" | "team"; credit: string; commercial: true; retrieved: string;
};

const UA = "SulyapBot/1.0 (Philippine news index; story photo credits)";
const GAP_MS = 250; // between requests: one at a time, never a burst
// whole words only: Cooper Flagg is a player, not a flag
const SKIP = /(?:^|[^a-z])(?:flags?|logos?|seals?|coat[ _]of[ _]arms|emblem|maps?|locator|location|orthographic|wordmark|insignia|icons?|participation|diagram|chart)(?![a-z])|\.svg$/i;
const LICENSE = /^(CC0|CC BY(-SA)? \d\.\d.*|Public domain|PD.*)$/i;
const SMALL = new Set(["of", "the", "de", "del", "dela", "la", "and", "&", "ng", "sa", "y", "van", "von"]);
const LEAD = new Set(["the", "a", "an", "on", "in", "at", "for", "this", "that", "these", "after", "before", "when", "while", "as", "but",
  "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday", "january", "february", "march", "april", "may", "june",
  "july", "august", "september", "october", "november", "december", "officials", "residents", "authorities", "police", "former"]);
const PLAYER = /\b(player|athlete|boxer|fighter|golfer|cyclist|swimmer|gymnast|sprinter|runner|footballer|coach|wrestler|pitcher|skater|archer|grandmaster|racing driver|jockey|olympian|tennis|pickleballer|weightlifter|pole vaulter|martial artist)\b/i;
const PERSON = /\(born \d{4}\)|\(\d{4}[–-]\d{4}\)|\b(born|businessman|businesswoman|businessperson|entrepreneur|executive|politician|commissioner|official|owner|actor|actress|singer|broadcaster|commentator|journalist|referee|umpire|manager)\b/i;
const TEAMISH = /\b(team|club|franchise|league|association|federation|tournament|competition|championship|season|stadium|arena|venue|company|organization|brand)\b/i;
const TEAM = /\b(team|club|franchise|squad)\b/i;
const NATION = /^(philippines|pilipinas|gilas pilipinas|gilas|vietnam|thailand|indonesia|malaysia|singapore|japan|korea|south korea|china|chinese taipei|taiwan|hong kong|australia|new zealand|usa|united states|cambodia|myanmar|laos|india|iran|qatar|saudi arabia|jordan|lebanon|guam|mongolia)$/i;
const LEAGUES = /\b(NBA|PBA|WNBA|FIBA|UAAP|NCAA|PVL|MPVA|EASL|MPBL|UFC|PGA|LPGA|ATP|WTA|FIFA|UEFA|AFC|MLB|NFL|NHL|F1|SEA Games|Asian Games)\b/g;
const VERSUS = /^(?:[A-Z][\w.'-]*\s+){0,1}?((?:[A-Z0-9][\w.'&-]*\s?){1,4}?)\s+(?:(?:rally|rallies|rallied|hold on|holds on|fight back) to\s+)?(?:beats?|tops?|downs?|edges?|routs?|sweeps?|stuns?|blanks?|outlasts?|crushes|clobbers?|thrashes|whips?|survives?|holds off|dispatches|eliminates?|ousts?|defeats?|over|vs\.?|versus)\s+((?:[A-Z0-9][\w.'&-]*\s?){1,4})/;

// the story's sport, for "Philippines Vietnam" style headlines (same list as site/photos.js)
const SPORT_OF: [string, RegExp][] = [
  ["pickleball", /pickleball/], ["esports", /e-?sports|\bmlbb\b|mobile legends|valorant|dota/], ["chess", /\bchess\b|grandmaster/],
  ["billiards", /billiard|snooker|nine-ball|9-ball/], ["golf", /\bgolf|\bpga\b|\blpga\b/],
  ["tennis", /tennis|\beala\b|\batp\b|\bwta\b|grand slam|wimbledon|australian open|us open/],
  ["volleyball", /volleyball|\bpvl\b|\bmpva\b|spikers/], ["baseball", /baseball|softball|\bmlb\b|hataw/],
  ["football", /football|soccer|futsal|\bfifa\b|filipinas|azkals|champions league|premier league|\buefa\b/],
  ["boxing", /boxing|boxer|\bwbc\b|\bwba\b|\bibf\b|\bwbo\b/], ["swimming", /swim|aquatic/],
  ["basketball", /basketball|gilas|fiba|\bnba\b|\bpba\b|uaap|ncaa|\beasl\b|\bmpbl\b|cager/],
];

const strip = (h: unknown) => String(h ?? "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
// every word, as a whole word ("Spurs" is not "Spursfan")
const tokens = (t: string) => new Set(fold(t).replace(/'s?\b/g, "").split(/[^a-z0-9]+/).filter(Boolean));
const has = (title: string, words: string) => { const t = tokens(title); return [...tokens(words)].every((w) => t.has(w)); };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// capitalised runs, in order: "Sexbomb Girls join GMA's 'Unang Hirit'" -> Sexbomb Girls, GMA, Unang Hirit (two words or more)
export function names(text: string): string[] {
  const words = String(text || "").replace(/[‘’]/g, "'").replace(/[“”"]/g, " ").split(/\s+/);
  const out: string[] = []; let run: string[] = [];
  const flush = () => {
    while (run.length && LEAD.has(run[0].toLowerCase())) run.shift();
    while (run.length && SMALL.has(run[run.length - 1].toLowerCase())) run.pop();
    if (run.length) {
      // "Carlos Yulo and Asian Games" is two names: keep each side first (a joined name is rarely an article)
      const sides = run.join(" ").split(/\s+(?:and|&)\s+/);
      out.push(...(sides.length > 1 ? sides : []), run.join(" "));
    }
    run = [];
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
  return [...new Set(out)].filter((n) => n.split(" ").filter((w) => !/^\d/.test(w)).length >= 2);
}
export const storyNames = (s: Story) => [...new Set([...names(s.title), ...names(s.dek || ""), ...names((s.brief || [])[0] || "")])].slice(0, 6);
export function teamsOf(title: string): [string, string] | null {
  const m = VERSUS.exec(strip(title).replace(/[‘’]/g, "'"));
  if (!m) return null;
  const clean = (x: string) => x.trim().replace(/'s?$/, "").split(/\s+/).filter((w) => !/^\d/.test(w)).join(" ");
  const t: [string, string] = [clean(m[1]), clean(m[2])];
  return t.every((x) => x && !LEAD.has(x.toLowerCase())) ? t : null;
}
const proper = (t: string) => !/[()]/.test(t) && t.split(/\s+/).every((w) => SMALL.has(w.toLowerCase()) || /^[^a-z]/.test(w));

// deno-lint-ignore no-explicit-any
async function api(host: string, params: Record<string, string>): Promise<any> {
  const q = new URLSearchParams({ format: "json", formatversion: "2", ...params });
  for (let tries = 0; ; tries++) {
    await sleep(GAP_MS);
    const r = await fetch(`https://${host}/w/api.php?${q}`, { headers: { "User-Agent": UA, "Api-User-Agent": UA } });
    if (r.status === 429 && tries < 3) { await sleep(2000 * (tries + 1)); continue; }
    if (!r.ok) throw new Error(`${host} ${r.status}`);
    return r.json();
  }
}

type Page = { title: string; file: string; thumb: string; desc: string };
// exact Wikipedia titles (redirects followed) -> pages with a free lead photo, keyed by the name asked for
async function byTitle(list: string[]): Promise<Map<string, Page>> {
  const found = new Map<string, Page>();
  if (!list.length) return found;
  const d = await api("en.wikipedia.org", { action: "query", titles: list.join("|"), redirects: "1",
    prop: "pageimages|pageprops", piprop: "thumbnail|name", pithumbsize: "960", pilicense: "free", ppprop: "disambiguation|wikibase-shortdesc" });
  const q = d.query || {}, back = new Map<string, string[]>();
  for (const x of [...(q.normalized || []), ...(q.redirects || [])]) back.set(x.to, [...(back.get(x.to) || []), x.from]);
  const origins = (t: string) => { const seen = new Set([t]), todo = [t]; while (todo.length) for (const f of back.get(todo.pop()!) || []) if (!seen.has(f)) { seen.add(f); todo.push(f); } return seen; };
  for (const p of q.pages || []) {
    if (p.missing || p.pageprops?.disambiguation !== undefined || !p.thumbnail || !p.pageimage || SKIP.test(p.pageimage) || !proper(p.title)) continue;
    for (const n of origins(p.title)) found.set(n, { title: p.title, thumb: p.thumbnail.source, file: p.pageimage, desc: p.pageprops?.["wikibase-shortdesc"] || "" });
  }
  return found;
}
// the top Wikipedia article for a name, kept only if its title carries every word of the name and adds at most one
async function bySearch(name: string): Promise<Page | null> {
  const d = await api("en.wikipedia.org", { action: "query", list: "search", srsearch: name, srlimit: "1", srnamespace: "0" });
  const t: string | undefined = d.query?.search?.[0]?.title;
  if (!t) return null;
  const nw = fold(name).split(/\s+/), tw = fold(t).split(/\s+/);
  if (!nw.every((w) => tw.includes(w)) || tw.length - nw.length > 1) return null;
  return (await byTitle([t])).get(t) || null;
}
// People the story names who have a Wikipedia article but no free photo there. A name alone is not proof ("Freddy
// Gonzalez" is also a US Marine), so the article must say person, and the photo must also mention the sport.
async function namedPhoto(ns: string[], sport: string, league: string): Promise<Photo | null> {
  if (!ns.length || !sport) return null;
  const d = await api("en.wikipedia.org", { action: "query", titles: ns.join("|"), redirects: "1", prop: "pageprops", ppprop: "disambiguation|wikibase-shortdesc" });
  // deno-lint-ignore no-explicit-any
  const people = (d.query?.pages || []).filter((p: any) => { const x = p.pageprops?.["wikibase-shortdesc"] || "";
    return !p.missing && p.pageprops?.disambiguation === undefined && (PLAYER.test(x) || PERSON.test(x)) && !TEAMISH.test(x); })
    .map((p: any) => strip(p.title).replace(/ \(.*\)$/, "")).slice(0, 2);
  for (const n of people) {
    const c = await fromFile(await commonsFile(`intitle:"${n}" ${sport}`, [n]), "player");
    if (c) return { ...c, title: n };
    const o = await openverse(n, [sport, league]).catch(() => null); // often slow or down: never holds up the rest
    if (o) return o;
  }
  return null;
}
async function openverse(name: string, context: string[]): Promise<Photo | null> {
  const q = new URLSearchParams({ q: `"${name}"`, license: "by,by-sa,cc0,pdm", page_size: "20" });
  const r = await fetch(`https://api.openverse.org/v1/images/?${q}`, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) return null;
  const about = context.filter(Boolean).map(fold);
  // deno-lint-ignore no-explicit-any
  for (const x of ((await r.json()).results || []) as any[]) {
    // deno-lint-ignore no-explicit-any
    const words = fold([x.title, ...(x.tags || []).map((t: any) => t.name)].join(" "));
    if (!has(String(x.title || ""), name) || !about.some((w) => words.includes(w)) || SKIP.test(x.title) || (x.width || 0) < 200 || !x.url || !x.foreign_landing_url) continue;
    const site = x.source === "flickr" ? "Flickr" : x.source === "wikimedia" ? "Wikimedia Commons" : String(x.source), by = strip(x.creator).slice(0, 60) || "Unknown";
    const license = x.license === "cc0" ? "CC0" : x.license === "pdm" ? "Public domain" : `CC ${String(x.license).toUpperCase()} ${x.license_version || ""}`.trim();
    return { url: x.url, src: x.url, page: x.foreign_landing_url, by, site, license, licenseUrl: x.license_url || "", title: name, tier: "player",
      credit: `${by} / ${site}`, commercial: true, retrieved: new Date().toISOString().slice(0, 10) };
  }
  return null;
}
// the first Commons photo (not a logo or map) whose title carries every `must` group of words
async function commonsFile(query: string, must: string[], s?: Story): Promise<string | null> {
  const d = await api("commons.wikimedia.org", { action: "query", list: "search", srsearch: `${query} filetype:bitmap`, srnamespace: "6", srlimit: "12" });
  // deno-lint-ignore no-explicit-any
  const hit = (d.query?.search || []).map((r: any) => r.title as string).find((t: string) => /\.jpe?g$/i.test(t) /* maps and charts are PNG */ && !SKIP.test(t) && must.every((m) => has(t, m)) && !(s && stranger(t.replace(/^File:/, ""), s)));
  return hit ? hit.replace(/^File:/, "") : null;
}
// licence, photographer, size and a thumbnail from Commons; null unless free to use and big enough
async function licensed(file: string, title: string, tier: Photo["tier"], thumb?: string): Promise<Photo | null> {
  const d = await api("commons.wikimedia.org", { action: "query", titles: "File:" + file, prop: "imageinfo", iiprop: "extmetadata|url|size", iiurlwidth: "960" });
  const ii = d.query?.pages?.[0]?.imageinfo?.[0];
  if (!ii) return null;
  const md = ii.extmetadata || {}, lic = strip(md.LicenseShortName?.value), by = strip(md.Artist?.value).slice(0, 60) || "Unknown";
  // a person's photo is often a small crop (Wikipedia's Curry, Eala); a scene must be big enough for a wide card
  const minWidth = tier === "player" || tier === "subject" ? 200 : 640; // Yulo's is 274px
  if (!LICENSE.test(lic) || (ii.width || 0) < minWidth) return null;
  const url = thumb || ii.thumburl;
  if (!url) return null;
  const dated = tier === "game" || tier === "moment";
  return { url, src: url, page: ii.descriptionurl, by, site: "Wikimedia Commons", license: lic, licenseUrl: strip(md.LicenseUrl?.value),
    title, tier, credit: dated ? `${title} · ${by} / Wikimedia Commons` : `${by} / Wikimedia Commons`,
    commercial: true, retrieved: new Date().toISOString().slice(0, 10) };
}
const fromPage = (p: Page | null | undefined, tier: Photo["tier"]) => (p ? licensed(p.file, p.title, tier, p.thumb) : null);
const fromFile = (f: string | null, tier: Photo["tier"]) => (f ? licensed(f, f.replace(/\.\w+$/, ""), tier) : null);

// "PBA Governors' Cup Finals", "East Asia Baseball Cup", "NBA Cup": a named event, from the headline then the summary.
// It must have a word of its own: "Cup Finals" alone names nothing (it found an Austrian handball final).
const EVENT_NAME = /((?:[A-Z0-9][\w'.&-]*\s+){1,4}(?:Cup|League|Championships?|Games|Open|Finals?|Tour|Series|Classic|Grand Prix|Olympics|Tournament))\b/g;
const EVENT_WORD = /^(cup|league|championships?|games|open|finals?|tour|series|classic|grand|prix|olympics|tournament|semifinals?|season|men|women|\d.*)$/i;
function eventsOf(s: Story): { name: string; own: string }[] {
  const out: { name: string; own: string }[] = [];
  for (const t of [s.title, s.dek || ""]) for (const m of t.replace(/[‘’]/g, "'").matchAll(EVENT_NAME)) {
    const words = m[1].split(/\s+/);
    while (words.length && LEAD.has(words[0].toLowerCase())) words.shift();
    const own = words.map((w) => w.replace(/'s?$/, "")).filter((w) => !EVENT_WORD.test(w) && !SMALL.has(w.toLowerCase()));
    if (own.length) out.push({ name: words.join(" "), own: own.join(" ") });
  }
  return out;
}
// A game or moment photo must not show someone else: a name in the file title the story never mentions in full
// ("Serena Williams at the 2008 WTA Tour Championships" on an Eala story; "Ajay Mitchell ... at the NBA Cup" on a
// Celtics story whose brief names another Mitchell) rules the photo out. A team ending in a headline team's name
// ("Boston Celtics" on a "Celtics beat Hawks" story) is fine.
function stranger(file: string, s: Story): boolean {
  const story = fold([s.title, s.dek, ...(s.brief || [])].join(" "));
  const teamWords = new Set((teamsOf(s.title) || []).flatMap((t) => fold(t).split(/\s+/)));
  return names(file.replace(/\.\w+$/, "").replace(/[_-]+/g, " ")).some((n) => {
    // the first two plain words of the run: "Jordan Clarkson NY Knicks 2025 NBA Cup" -> "Jordan Clarkson"
    const ws = n.split(" ").filter((w) => !/\d/.test(w) && !EVENT_WORD.test(w) && w !== w.toUpperCase() && !SMALL.has(w.toLowerCase())).slice(0, 2);
    if (ws.length < 2) return false; // an event, a code, an acronym
    if (story.includes(fold(ws.join(" "))) || ws.some((w) => teamWords.has(fold(w)))) return false;
    return true;
  });
}

// National teams by nickname or by "Philippine(s) ... team": their English Wikipedia article title
const NICK: [RegExp, string, string][] = [
  [/\bfilipinas\b/i, "football", "women's "], [/\bazkals\b/i, "football", ""], [/\bgilas\b/i, "basketball", "men's "],
  [/\balas pilipinas\b/i, "volleyball", ""], [/\bhataw\b/i, "baseball", ""], [/\bstrong group\b/i, "basketball", "men's "],
];
function nationalTitles(text: string, sport: string, headline: string): string[] {
  for (const [r, sp, g] of NICK) if (r.test(text)) return g === "men's " ? [`Philippines men's national ${sp} team`, `Philippines national ${sp} team`]
    : g ? [`Philippines ${g}national ${sp} team`] : [`Philippines national ${sp} team`, `Philippines men's national ${sp} team`];
  if (!sport || !/\b(philippines?|pilipinas)\b/i.test(headline) || !/\b(team|squad|national|routs?|beats?|tops?|edges?|vs\.?)\b/i.test(headline)) return [];
  if (/\b(women'?s?|girls|ladies)\b/i.test(headline)) return [`Philippines women's national ${sport} team`];
  return [`Philippines national ${sport} team`, `Philippines men's national ${sport} team`];
}
// A team's photo from its own Wikipedia article: the lead photo unless it is a logo, else a photo in the article
// that names the team (its name, nickname or "team") and shows no one the story leaves out.
// deno-lint-ignore no-explicit-any
async function teamArticle(titles: string[], s: Story, keys: string[]): Promise<Photo | null> {
  if (!titles.length) return null;
  const d = await api("en.wikipedia.org", { action: "query", titles: titles.join("|"), redirects: "1",
    prop: "pageprops|pageimages|images", piprop: "name", imlimit: "80", ppprop: "disambiguation|wikibase-shortdesc" });
  // deno-lint-ignore no-explicit-any
  const page = (d.query?.pages || []).find((p: any) => !p.missing && p.pageprops?.disambiguation === undefined);
  if (!page || !TEAM.test(page.pageprops?.["wikibase-shortdesc"] || page.title)) return null;
  const want = [...keys, page.title, "team", "squad", "filipinas", "azkals", "gilas", "alas pilipinas", "hataw", "championship", "champions", "winner", "cup", "games", "lineup"].map(fold).flatMap((k) => k.split(/\s+/)).filter((w) => w.length > 3 && !/^(national|philippines?|men's|women's)$/.test(w));
  const lead = page.pageimage && !SKIP.test(page.pageimage) ? [page.pageimage] : [];
  // deno-lint-ignore no-explicit-any
  const inArticle = (page.images || []).map((i: any) => String(i.title).replace(/^File:/, ""))
    .filter((f: string) => /\.jpe?g$/i.test(f) && !SKIP.test(f) && !stranger(f, s) && want.some((w) => fold(f).includes(w)));
  for (const f of [...lead, ...inArticle].slice(0, 3)) { const p = await licensed(f.replace(/ /g, "_"), page.title, "team"); if (p) return p; }
  return null;
}
// a club's article: the top search result for its name and sport, kept if its title carries the name
async function clubTitle(name: string, sport: string): Promise<string | null> {
  const d = await api("en.wikipedia.org", { action: "query", list: "search", srsearch: `${name} ${sport}`.trim(), srlimit: "3", srnamespace: "0" });
  // deno-lint-ignore no-explicit-any
  const t = (d.query?.search || []).map((r: any) => r.title as string).find((t: string) => has(t, name) && !/\(|season|draft|list of/i.test(t));
  return t || null;
}

export async function findPhoto(s: Story): Promise<Photo | null> {
  const sports = s.topic === "sports";
  const text = [s.title, s.dek, (s.brief || [])[0]].join(" ");
  const ns = storyNames(s);
  const fits = (p?: Page | null) => !!p && (!sports || ((PLAYER.test(p.desc) || PERSON.test(p.desc)) && !TEAMISH.test(p.desc)));
  const first = <T>(xs: T[], f: (x: T) => boolean) => xs.find(f);

  // 1 the person (sports) or the person/group (entertainment): exact article, then a search for the first two names
  const pages = await byTitle(ns);
  let hit = first(ns.map((n) => pages.get(n)), fits);
  for (const n of hit ? [] : ns.slice(0, 2)) { const p = await bySearch(n); if (fits(p)) { hit = p!; break; } }
  const person = await fromPage(hit, sports ? "player" : "subject");
  if (person || !sports) return person;

  const sport = (SPORT_OF.find(([, r]) => r.test(text.toLowerCase())) || [""])[0];
  const league = [...new Set(text.match(LEAGUES) || [])][0] || sport;
  const named = await namedPhoto(ns, sport, league);
  if (named) return named;
  const teams = teamsOf(s.title);
  const needSport = (t: string[]) => (t.some((x) => NATION.test(x)) && sport ? [...t, sport] : t);
  // 2 game: both teams in the file's title (national teams also need the sport: "Philippines Vietnam" alone is anything)
  if (teams) { const g = await fromFile(await commonsFile(`${teams.join(" ")} ${league}`.trim(), needSport(teams), s), "game"); if (g) return g; }
  // 3 moment: the named event, its own words in the file's title ("Governors' Cup", "East Asia Baseball Cup")
  for (const e of eventsOf(s).slice(0, 2)) {
    // the sport too, unless the event has its league and a word of its own ("East Asia Cup" found cricket, "PBA" an aircraft)
    const must = [e.own, ...(/\bcup\b/i.test(e.name) ? ["cup"] : []), ...(sport && (e.own.split(/\s+/).length < 2 || !new RegExp(LEAGUES.source).test(e.own)) ? [sport] : [])];
    const m = await fromFile(await commonsFile(e.name, must, s), "moment");
    if (m) return m;
  }
  // 4 team: a national team's article ("Philippine women's football team" -> Philippines women's national football
  // team), else the headline team's article, else a Commons photo of the team
  const nat = await teamArticle(nationalTitles(text, sport, s.title), s, teams || []);
  if (nat) return nat;
  if (teams && !NATION.test(teams[0])) {
    const club = await clubTitle(teams[0], sport);
    const t = club ? await teamArticle([club], s, [teams[0]]) : null;
    if (t) return t;
    return await fromFile(await commonsFile(`${teams[0]} ${league}`.trim(), needSport([teams[0]]), s), "team");
  }
  return null;
}
