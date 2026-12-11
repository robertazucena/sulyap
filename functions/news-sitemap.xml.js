// /news-sitemap.xml: stories from the past two days, in the form Google News reads.
import { esc, get, storyUrl, xml } from "./_shared.js";

export async function onRequestGet() {
  // rounded to the hour so the edge cache can reuse the answer
  const since = new Date(Math.floor(Date.now() / 36e5) * 36e5 - 48 * 36e5).toISOString();
  const stories = await get(`public_stories?select=id,title,published_at&published_at=gte.${since}&order=published_at.desc&limit=1000`);
  return xml(`<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">
${stories.map((s) => `<url><loc>${esc(storyUrl(s))}</loc><news:news><news:publication><news:name>Sulyap</news:name><news:language>en</news:language></news:publication><news:publication_date>${esc(s.published_at)}</news:publication_date><news:title>${esc(s.title)}</news:title></news:news></url>`).join("\n")}
</urlset>`);
}
