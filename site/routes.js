// Story addresses. Each story has a real address, /story/123-headline, that search engines and share
// previews can read (functions/story/[id].js fills in its title, summary and text). Every other page is
// still a # address on the front page (/#/weather), and old /#/story/123 links still work.
// The rest of the site keeps listening for "hashchange"; this file sends that event whenever a story opens
// or closes, so nothing else has to know about the two kinds of address.
(() => {
  const web = location.protocol.startsWith("http"); // a local file:// preview keeps # addresses
  const HOME_TITLE = "Sulyap — Philippine news in one place";
  const STORY = /^\/story\/(\d+)/;

  // same rule as slug() in functions/_shared.js
  const slug = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").slice(0, 70).replace(/^-+|-+$/g, "");

  // the link for a story: storyUrl(story)
  window.storyUrl = (s) => web ? `/story/${s.id}${slug(s.title) ? "-" + slug(s.title) : ""}` : `#/story/${s.id}`;

  // where the reader is, always in # form: "#/story/123", "#/weather", "" for the front page
  const here = window.SULYAP_HERE = () => {
    if (location.hash.startsWith("#/")) return location.hash;
    const m = STORY.exec(location.pathname);
    return m ? `#/story/${m[1]}` : location.hash;
  };

  let path = location.pathname, hash = location.hash;
  const mark = () => { path = location.pathname; hash = location.hash; };
  const tell = () => { mark(); dispatchEvent(new HashChangeEvent("hashchange")); };

  // open a link inside the site without reloading: SULYAP_GO("/story/123-x") or SULYAP_GO("#/weather")
  window.SULYAP_GO = (href) => {
    if (href.startsWith("#") && (!web || !STORY.test(location.pathname))) { location.hash = href; return; }
    const to = href.startsWith("#") ? "/" + href : href;
    if (to === location.pathname + location.hash) return;
    history.pushState(null, "", to);
    tell();
  };

  // called by route() in script.js each time a page is drawn: tidy the address, set the tab title
  window.SULYAP_PAGE = (story) => {
    if (story && web) {
      const want = storyUrl(story);
      if (location.pathname + location.hash !== want) history.replaceState(history.state, "", storyUrl(story) + location.search);
    }
    document.title = story ? `${story.title} | Sulyap` : HOME_TITLE;
    const c = document.querySelector('link[rel="canonical"]');
    if (c) c.href = "https://sulyap.co" + (story && web ? storyUrl(story) : "/");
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
    if (!STORY.test(href) && !(href.startsWith("#/") && STORY.test(location.pathname))) return;
    e.preventDefault();
    SULYAP_GO(href);
  });
})();
