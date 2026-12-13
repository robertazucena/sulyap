// The photo an outlet put on its own article (its og:image share picture), credited "Photo: <outlet>" and linked to
// that article. Used by the newsroom (newsroom/photos.ts, the earliest report first) and by the editor's desk
// (desk/index.ts, "Try another outlet's photo": every outlet's photo for one story). Editor's decision, 2026-12-13.
// Shown from the outlet's address (not copied to Sulyap), so taking it down is one click on the desk.
// Wire and agency photos are skipped: AFP, Reuters, AP, Getty and the like license them per use and enforce it
// with automated claims, so an outlet's credit does not cover Sulyap. A logo or the outlet's default share card is skipped too.
// No Deno-only code: `node --experimental-strip-types` can test it.

export type Article = { url: string; title: string; published_at?: string | null; outlet: string };
export type OutletPhoto = {
  url: string; src: string; page: string; by: string; site: string; license: string; licenseUrl: string;
  title: string; tier: "source"; credit: string; commercial: false; retrieved: string;
};

const UA = "SulyapBot/1.0 (Philippine news index; story photo credits)";
const WIRE = /\b(AFP|Reuters|Associated Press|AP Photo|AP\/|Getty|EPA(-EFE)?|Xinhua|Kyodo|Bloomberg|Shutterstock|Pool photo|Agence France)\b/i;
// agency file names carried over by outlets: Reuters (RTRMADP, RC2…), Getty (GettyImages-…), AFP (AFP_…), AP (AP2…)
const WIRE_FILE = /RTRMADP|RTRSEO|RTRPIX|[_-]RC[0-9A-Z]{10,}|GettyImages|[_-]AFP[_-]|^AFP|\bAP\d{2}\d+|reuters|xinhua|epa[_-]efe/i;
const NOT_A_PHOTO = /(?:^|[\/_-])maps?(?:[_.-]|$)|locator|logo|default|placeholder|fallback|og-?image|share-?(image|card)|favicon|icon|blank|no-?image|\.svg(\?|$)|\.gif(\?|$)/i;
const strip = (h: unknown) => String(h ?? "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
const meta = (html: string, key: string) => {
  const k = key.replace(/:/g, "\\:");
  const a = html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${k}["'][^>]*content=["']([^"']+)["']`, "i"));
  const b = html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["']${k}["']`, "i"));
  return (a?.[1] || b?.[1] || "").replace(/&amp;/g, "&").trim();
};

async function articleHead(url: string): Promise<string> {
  const r = await fetch(url, { headers: { "User-Agent": UA, Accept: "text/html" }, redirect: "follow", signal: AbortSignal.timeout(8000) });
  if (!r.ok || !/html/i.test(r.headers.get("content-type") || "")) { await r.body?.cancel(); return ""; }
  // the share picture is in <head>; the first caption (for a wire credit) is near the top of the article
  const reader = r.body!.getReader(), dec = new TextDecoder(); let html = "";
  while (html.length < 250_000) { const { done, value } = await reader.read(); if (done) break; html += dec.decode(value, { stream: true }); }
  await reader.cancel().catch(() => {});
  return html;
}

// one article's photo, or null (page blocked, no photo, a logo, too small, or a wire photo)
export async function outletPhoto(a: Article): Promise<OutletPhoto | null> {
  let html = "";
  try { html = await articleHead(a.url); } catch { return null; }
  if (!html) return null;
  const img = meta(html, "og:image:secure_url") || meta(html, "og:image") || meta(html, "twitter:image");
  if (!/^https:\/\//.test(img) || NOT_A_PHOTO.test(img)) return null;
  const alt = meta(html, "og:image:alt") || meta(html, "twitter:image:alt");
  const caption = strip((html.match(/<figcaption[^>]*>([\s\S]{0,600}?)<\/figcaption>/i) || [])[1]);
  if (WIRE.test(img) || WIRE.test(alt) || WIRE.test(caption) || WIRE_FILE.test(img.split("/").pop() || "")) return null;
  const w = +meta(html, "og:image:width"); if (w && w < 400) return null; // a thumbnail or icon, too small for a story
  return { url: img, src: img, page: a.url, by: a.outlet, site: a.outlet, license: `© ${a.outlet}`, licenseUrl: "",
    title: alt || a.title, tier: "source", credit: `Photo: ${a.outlet}`, commercial: false, retrieved: new Date().toISOString().slice(0, 10) };
}

// how close the photo's upload date (from its address: /2026/12/, 2026-12-12, /2026/12/13/) is to the story's day;
// an outlet's old file photo (a 2016 picture of a building) is the last choice, an unknown date sits in between
const DATED = /(?:^|[\/_-])(20\d\d)[\/_-](0[1-9]|1[0-2])(?:[\/_-](0[1-9]|[12]\d|3[01]))?(?=[\/_.-])/;
export function freshness(url: string, storyDay: number): number {
  const m = url.match(DATED); if (!m) return 1;
  const t = Date.UTC(+m[1], +m[2] - 1, m[3] ? +m[3] : 15);
  const days = Math.abs(storyDay - t) / 86_400_000;
  return days <= 10 ? 0 : days <= 120 ? 2 : 3;
}

// the newsroom's pick: every outlet's photo (up to 6 outlets), the freshest first, then the outlet that reported first
export async function sourcePhoto(articles: Article[], storyDate?: string | null): Promise<OutletPhoto | null> {
  const list = await outletPhotos(articles);
  const day = Date.parse(storyDate || articles[0]?.published_at || "") || Date.now();
  return list.map((p, i) => ({ p, k: freshness(p.url, day) * 100 + i })).sort((a, b) => a.k - b.k)[0]?.p ?? null;
}

// the desk's choices: one photo per outlet (their earliest report), all outlets at once, duplicates dropped
export async function outletPhotos(articles: Article[]): Promise<OutletPhoto[]> {
  const first = new Map<string, Article>();
  for (const a of [...articles].sort((a, b) => Date.parse(a.published_at || "") - Date.parse(b.published_at || "")))
    if (a.outlet && !first.has(a.outlet)) first.set(a.outlet, a);
  const got = await Promise.all([...first.values()].slice(0, 6).map(outletPhoto));
  const seen = new Set<string>();
  return got.filter((p): p is OutletPhoto => !!p && !seen.has(p.url) && !!seen.add(p.url));
}
