// Shared by functions/regions and functions/place: the normal site page, with a list of the place's stories,
// its title, summary and links already in it, so search engines can read a region or place page.
// For readers, script.js then draws the full page over it, the same way as on /story/ pages.
import "../site/places.js";
import { ORIGIN, esc, get, storyUrl } from "./_shared.js";

export const PLACES = globalThis.SULYAP_PLACES;
export const regionPath = (r) => `/regions/${r.toLowerCase()}`;
export const placePath = (p) => `/place/${p.slug}`;
export const FIELDS = "id,title,dek,place,region,topic,published_at,updated_at";

// stories whose place mentions one of this page's names; PLACES.of() then makes the exact call
export async function placeStories(p, limit = 300) {
  const or = PLACES.patterns(p).map((n) => `place.ilike."*${n}*"`).join(",");
  const rows = await get(`public_stories?select=${FIELDS}&or=(${encodeURIComponent(or)})&order=published_at.desc&limit=${limit}`);
  return rows.filter((s) => PLACES.of(s.place).includes(p));
}

// the place pages these stories reach, with how many stories each has: [[place, count], ...], biggest first
export function placeCounts(stories, keep = () => true) {
  const n = new Map();
  for (const s of stories) for (const p of PLACES.of(s.place)) if (keep(p)) n.set(p, (n.get(p) || 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1] || a[0].name.localeCompare(b[0].name));
}

const day = (iso) => (iso ? new Date(iso).toLocaleDateString("en-PH", { timeZone: "Asia/Manila", month: "short", day: "numeric", year: "numeric" }) : "");

// page: { path, title, about, h1, crumbs: [[name, path]], stories, links: [[label, path, count]], linksTitle, index, status }
export async function hubPage({ request, env }, page) {
  const res = await env.ASSETS.fetch(new URL("/", request.url));
  const url = ORIGIN + page.path;
  const headers = { "content-type": "text/html; charset=utf-8", "cache-control": page.status === 200 ? "public, max-age=60" : "no-store" };

  let out = new HTMLRewriter().on("head", { element: (e) => { e.prepend('<base href="/">', { html: true }); } });
  if (page.status !== 200) {
    out = out.on("head", { element: (e) => { e.append('<meta name="robots" content="noindex">', { html: true }); } })
      .on('link[rel="canonical"]', { element: (e) => { e.remove(); } });
    return out.transform(new Response(res.body, { status: page.status, headers }));
  }

  const crumbs = [["Home", "/"], ...page.crumbs];
  const data = [
    { "@context": "https://schema.org", "@type": "CollectionPage", name: page.title, description: page.about, url,
      isPartOf: { "@type": "WebSite", name: "Sulyap", url: ORIGIN + "/" },
      mainEntity: { "@type": "ItemList", itemListElement: page.stories.slice(0, 30).map((s, i) => ({ "@type": "ListItem", position: i + 1, url: storyUrl(s), name: s.title })) } },
    { "@context": "https://schema.org", "@type": "BreadcrumbList",
      itemListElement: [...crumbs, [page.h1, page.path]].map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, item: ORIGIN + path })) },
  ];
  const text = `<div class="wrap"><nav class="crumbs">${crumbs.map(([n, p]) => `<a href="${esc(p)}">${esc(n)}</a>`).join(" / ")}</nav>
<h1>${esc(page.h1)}</h1><p>${esc(page.about)}</p>
${page.links?.length ? `<h2>${esc(page.linksTitle)}</h2><ul>${page.links.map(([n, p, c]) => `<li><a href="${esc(p)}">${esc(n)}</a> (${c})</li>`).join("")}</ul>` : ""}
<h2>Latest stories</h2>
${page.stories.length ? `<ul>${page.stories.map((s) => `<li><a href="${esc(storyUrl(s))}">${esc(s.title)}</a>${s.dek ? ` <span>${esc(s.dek)}</span>` : ""} <small>${esc([s.place, day(s.published_at)].filter(Boolean).join(", "))}</small></li>`).join("\n")}</ul>` : "<p>No stories here yet.</p>"}</div>`;

  const set = (sel, value, attr = "content") => { out = out.on(sel, { element: (e) => { e.setAttribute(attr, value); } }); };
  const title = `${page.title} | Sulyap`;
  set('meta[name="description"]', page.about);
  set('link[rel="canonical"]', url, "href");
  set('meta[property="og:title"]', title);
  set('meta[property="og:description"]', page.about);
  set('meta[property="og:url"]', url);
  if (!page.index) out = out.on("head", { element: (e) => { e.append('<meta name="robots" content="noindex, follow">', { html: true }); } });
  return out
    .on("title", { element: (e) => { e.setInnerContent(title); } })
    .on("head", { element: (e) => { e.append(`<script type="application/ld+json">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`, { html: true }); } })
    .on("main#view", { element: (e) => { e.setInnerContent(text, { html: true }); } })
    .transform(new Response(res.body, { status: 200, headers }));
}

// run a page, answering 503 (search engines try again later) when the database does not answer
export async function guarded(ctx, build) {
  try { return await hubPage(ctx, await build()); }
  catch (e) { console.error(e); return hubPage(ctx, { status: 503 }); }
}
