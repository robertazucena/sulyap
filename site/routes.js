// Real addresses. Each story has one, /story/123-headline, that search engines and share previews can read
// (functions/story/[id].js fills in its title, summary and text). So do the region pages, /regions/luzon, and
// the place pages, /place/cebu-city (functions/regions, functions/place). Every other page is still a
// # address on the front page (/#/weather), and old /#/story/123 and /#/regions/Luzon links still work.
// The rest of the site keeps listening for "hashchange"; this file sends that event whenever a story opens
// or closes, so nothing else has to know about the two kinds of address.
(() => {
  const web = location.protocol.startsWith("http"); // a local file:// preview keeps # addresses
  const HOME_TITLE = "Sulyap — Philippine news in one place";
  const PAGE = /^\/(story|regions|place)\/([^/?#]+)/; // every page with a real address

  // same rule as slug() in functions/_shared.js
  const slug = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").slice(0, 70).replace(/^-+|-+$/g, "");

  // the link for a story: storyUrl(story)
  window.storyUrl = (s) => web ? `/story/${s.id}${slug(s.title) ? "-" + slug(s.title) : ""}` : `#/story/${s.id}`;

  // the link for a region page, regionUrl("Luzon"), and a place page, placeUrl(place) (places.js)
  window.regionUrl = (r) => web ? `/regions/${r.toLowerCase()}` : `#/regions/${r}`;
  window.placeUrl = (p) => web ? `/place/${p.slug}` : `#/place/${p.slug}`;

  // where the reader is, always in # form: "#/story/123", "#/regions/Luzon", "#/place/cebu-city", "#/weather",
  // "" for the front page
  const here = window.SULYAP_HERE = () => {
    if (location.hash.startsWith("#/")) return location.hash;
    const m = PAGE.exec(location.pathname);
    if (!m) return location.hash;
    if (m[1] === "story") return `#/story/${parseInt(m[2], 10)}`;
    if (m[1] === "regions") return `#/regions/${SULYAP_PLACES.region(m[2]) || "Luzon"}`;
    return `#/place/${m[2].toLowerCase()}`;
  };

  let path = location.pathname, hash = location.hash;
  const mark = () => { path = location.pathname; hash = location.hash; };
  const tell = () => { mark(); dispatchEvent(new HashChangeEvent("hashchange")); };

  // open a link inside the site without reloading: SULYAP_GO("/story/123-x") or SULYAP_GO("#/weather")
  window.SULYAP_GO = (href) => {
    if (href.startsWith("#") && (!web || !PAGE.test(location.pathname))) { location.hash = href; return; }
    const to = href.startsWith("#") ? "/" + href : href;
    if (to === location.pathname + location.hash) return;
    history.pushState(null, "", to);
    tell();
  };

  // called by route() in script.js each time a page is drawn: tidy the address, set the tab title.
  // page is { url, title } for a region or place page (its url from regionUrl or placeUrl)
  window.SULYAP_PAGE = (story, page) => {
    const want = story ? storyUrl(story) : page ? page.url : null;
    if (want && web && location.pathname + location.hash !== want) history.replaceState(history.state, "", want + location.search);
    document.title = story ? `${story.title} | Sulyap` : page ? `${page.title} | Sulyap` : HOME_TITLE;
    const c = document.querySelector('link[rel="canonical"]');
    if (c) c.href = "https://sulyap.co" + (want && web ? want : "/");
    mark();
  };

  if (!web) return;
  // back and forward: browsers send hashchange themselves when only the # part differs. When the path differs
  // (a story on one side) some send it and some do not, so send it here and drop the browser's own copy.
  let sent = false;
  addEventListener("popstate", () => {
    if (location.pathname === path) return;
    tell(); sent = true; setTimeout(() => { sent = false; }, 0);
  });
  addEventListener("hashchange", (e) => {
    if (sent && e.isTrusted) { sent = false; e.stopImmediatePropagation(); return; }
    mark();
  });
  document.addEventListener("click", (e) => {
    if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest("a[href]"); if (!a || a.target === "_blank") return;
    const href = a.getAttribute("href");
    if (!PAGE.test(href) && !(href.startsWith("#/") && PAGE.test(location.pathname))) return;
    e.preventDefault();
    SULYAP_GO(href);
  });
})();
