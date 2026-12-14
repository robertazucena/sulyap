// /sitemap.xml: the front page, the region pages, every place page with enough stories, and every
// published story, newest first.
import { PLACES, placeCounts, placePath, regionPath } from "./_hub.js";
import { ORIGIN, esc, get, storyUrl, xml } from "./_shared.js";

const PAGE = 1000, MAX = 20000; // the database returns at most 1,000 rows a call

export async function onRequestGet() {
  const stories = [];
  while (stories.length < MAX) {
    const rows = await get(`public_stories?select=id,title,place,updated_at,published_at&order=id.desc&limit=${PAGE}&offset=${stories.length}`);
    stories.push(...rows);
    if (rows.length < PAGE) break;
  }
  // a place page's last change is its newest story
  const newest = new Map();
  for (const s of stories) for (const p of PLACES.of(s.place)) {
    const t = s.published_at || "";
    if (t > (newest.get(p) || "")) newest.set(p, t);
  }
  const places = placeCounts(stories).filter(([, n]) => n >= PLACES.MIN).map(([p]) => p);
  const url = (loc, mod) => `<url><loc>${esc(loc)}</loc>${mod ? `<lastmod>${esc(mod)}</lastmod>` : ""}</url>`;
  return xml(`<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
<url><loc>${ORIGIN}/</loc></url>
${PLACES.REGIONS.map((r) => url(ORIGIN + regionPath(r))).join("\n")}
${places.map((p) => url(ORIGIN + placePath(p), newest.get(p))).join("\n")}
${stories.map((s) => url(storyUrl(s), s.updated_at)).join("\n")}
</urlset>`);
}
