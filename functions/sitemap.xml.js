// /sitemap.xml: the front page and every published story, newest first.
import { ORIGIN, esc, get, storyUrl, xml } from "./_shared.js";

const PAGE = 1000, MAX = 20000; // the database returns at most 1,000 rows a call

export async function onRequestGet() {
  const stories = [];
  while (stories.length < MAX) {
    const rows = await get(`public_stories?select=id,title,updated_at&order=id.desc&limit=${PAGE}&offset=${stories.length}`);
    stories.push(...rows);
    if (rows.length < PAGE) break;
  }
  return xml(`<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
<url><loc>${ORIGIN}/</loc></url>
${stories.map((s) => `<url><loc>${esc(storyUrl(s))}</loc>${s.updated_at ? `<lastmod>${esc(s.updated_at)}</lastmod>` : ""}</url>`).join("\n")}
</urlset>`);
}
