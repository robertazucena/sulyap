// /story/123-headline: the normal site page, with this story's title, summary, photo and text already in it.
// Search engines and share previews (Facebook, Viber, X) read that; for readers, script.js then draws the
// full story page over it. Only the number matters: an old or shortened headline in the address still works.
import { ORIGIN, esc, get, storyUrl } from "../_shared.js";

export async function onRequestGet({ request, env, params }) {
  const id = /^(\d{1,15})(-|$)/.exec(params.id)?.[1];
  const page = await env.ASSETS.fetch(new URL("/", request.url));

  let story = null, failed = false;
  if (id) try { [story] = await get(`public_stories?select=*&id=eq.${id}`); } catch (e) { failed = true; console.error(e); }

  const headers = { "content-type": "text/html; charset=utf-8", "cache-control": story ? "public, max-age=60" : "no-store" };
  // styles and scripts are linked from the top folder, so /story/ pages need this first
  let out = new HTMLRewriter().on("head", { element: (e) => { e.prepend('<base href="/">', { html: true }); } });

  if (!story) { // not published (404), or the database did not answer (503: search engines try again later)
    out = out.on("head", { element: (e) => { e.append('<meta name="robots" content="noindex">', { html: true }); } })
      .on('link[rel="canonical"]', { element: (e) => { e.remove(); } });
    return out.transform(new Response(page.body, { status: failed ? 503 : 404, headers }));
  }

  const url = storyUrl(story), about = story.dek || story.brief?.[0] || story.title;
  // official photos (photo.whole) are shown uncropped under the office's terms; share previews crop, so they get the Sulyap card
  const photo = /^https:\/\//.test(story.photo?.url || "") && !story.photo.whole ? story.photo.url : null;
  const image = photo || `${ORIGIN}/share.png`;
  const outlets = (story.outlets || []).filter((o) => /^https?:\/\//.test(o.url || ""));
  const org = { "@type": "Organization", name: "Sulyap", url: ORIGIN + "/", logo: `${ORIGIN}/apple-touch-icon.png` };
  const data = {
    "@context": "https://schema.org", "@type": "NewsArticle", headline: story.title, description: about, url,
    mainEntityOfPage: url, image: [image], datePublished: story.published_at, dateModified: story.updated_at || story.published_at,
    author: org, publisher: org, isBasedOn: outlets.map((o) => o.url),
  };
  const text = `<article class="wrap"><h1>${esc(story.title)}</h1>${story.dek ? `<p>${esc(story.dek)}</p>` : ""}
<p>${story.reviewed === false ? "Sulyap brief, published automatically and not yet reviewed by an editor" : "Sulyap brief, reviewed by an editor"}</p>
${(story.brief || []).map((p) => `<p>${esc(p)}</p>`).join("\n")}
${story.facts?.length ? `<h2>Key facts</h2><ul>${story.facts.map((f) => `<li>${esc(f)}</li>`).join("")}</ul>` : ""}
${outlets.length ? `<h2>How outlets covered it</h2><ul>${outlets.map((o) => `<li><a href="${esc(o.url)}">${esc(o.outlet)}</a></li>`).join("")}</ul>` : ""}</article>`;

  const set = (sel, value, attr = "content") => { out = out.on(sel, { element: (e) => { e.setAttribute(attr, value); } }); };
  set('meta[name="description"]', about);
  set('link[rel="canonical"]', url, "href");
  set('meta[property="og:type"]', "article");
  set('meta[property="og:title"]', story.title);
  set('meta[property="og:description"]', about);
  set('meta[property="og:url"]', url);
  set('meta[property="og:image"]', image);
  return out
    .on("title", { element: (e) => { e.setInnerContent(`${story.title} | Sulyap`); } })
    .on("head", { element: (e) => { e.append(`<script type="application/ld+json">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`, { html: true }); } })
    .on("main#view", { element: (e) => { e.setInnerContent(text, { html: true }); } })
    .transform(new Response(page.body, { status: 200, headers }));
}
