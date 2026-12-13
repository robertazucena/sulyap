// Sulyap Jobs (preview): remote jobs open to people in the Philippines, read from one job site's public feed.
// Like the news side, Sulyap shows only a short summary and sends readers to the job site to apply, credited by name.
// Feed: Jobicy (https://jobicy.com/api/v2/remote-jobs?geo=philippines). Its terms: credit Jobicy, link to the original post.
// The page lives at #/jobs (route() in script.js); #/jobs/<id> opens one job. Shown in the menu (NAV in script.js).
// "Post a job" sends the opening to the editor desk (submit_job in the database); once an editor approves it,
// it shows here next to the feed (public_job_posts), marked "Posted on Sulyap".
// Job alerts: a signed-in member saves the filters on screen (set_job_alert); the `briefing` function emails them
// once a day when new jobs match. One alert per member; "Turn off" here or the link in the email removes it.
(() => {
  const API = "https://awtbdzniyopcwolvrmuc.supabase.co/rest/v1";
  const KEY = "sb_publishable_UAGCHUEUOCW_uhdWoAvDUQ_qdUYzq_b"; // publishable: the database only lets it read approved posts and send new ones
  const FIELDS = ["Admin & Virtual Assistance", "Business Development", "Content & Editorial", "Creative & Design", "Customer Support & Success",
    "Data Science & Analytics", "Education & E-learning", "Finance & Accounting", "Healthcare & Medical", "HR & Recruiting", "Legal & Compliance",
    "Marketing & Sales", "Product & Operations", "Project & Program Management", "QA & Testing", "Sales", "Software Engineering",
    "Technical Support", "Web, UI & UX Design", "Other"];
  const TYPE_LABEL = { "Full time": "Full-Time", "Part time": "Part-Time", "Contract": "Contract", "Internship": "Internship" }; // the feed's labels
  // 25 jobs a page (each job carries its full description: about 185 KB a page, 724 KB for all 92 as of 12 Dec 2026).
  // The first page loads with the page; "Show more jobs" fetches the next one using the feed's cursor.
  const FEED = "https://jobicy.com/api/v2/remote-jobs?geo=philippines&count=25";
  const SOURCE = { name: "Jobicy", home: "https://jobicy.com" };
  const CACHE = "sulyap-jobs-cache-v3", CACHE_MIN = 30;
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const text = (html) => new DOMParser().parseFromString(String(html || ""), "text/html").body.textContent.replace(/\s+/g, " ").trim();
  const ICON = {
    pin: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>',
    peso: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 20V4h5a4.5 4.5 0 0 1 0 9H8M5 7.5h14M5 10.5h14"/></svg>',
    cal: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>',
    clock: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
    tag: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 12.5V4.5a1 1 0 0 1 1-1h8l8 8-9 9z"/><circle cx="8.5" cy="8.5" r="1.5"/></svg>',
    level: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19h4v-5H4zM10 19h4V9h-4zM16 19h4V4h-4z"/></svg>',
    shield: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 5 6v5.5c0 4.4 3 8 7 9.5 4-1.5 7-5.1 7-9.5V6z"/><path d="m9 12 2 2 4-4"/></svg>',
    tick: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
    down: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14m-6-6 6 6 6-6"/></svg>',
    search: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
    out: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>',
    x: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
    bell: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10 20a2 2 0 0 0 4 0"/></svg>',
    brief: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18"/></svg>',
    check: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  };

  let JOBS = null, loading = null, failed = false;
  let cursor = null, hasMore = false, fetching = false, moreFailed = false; // the next page of the feed
  const fresh = new Set(); // jobs just added by "Show more", drawn with the entrance
  const filt = { q: "", where: "all", type: "all", field: "all" };

  // ---------- data ----------
  const shape = (j) => ({
    id: String(j.id),
    url: j.url,
    title: text(j.jobTitle),
    company: text(j.companyName),
    logo: j.companyLogo || "",
    field: text([].concat(j.jobIndustry || [])[0] || "Other"),
    type: text([].concat(j.jobType || [])[0] || ""),
    level: /^any$/i.test(j.jobLevel || "") ? "" : text(j.jobLevel || ""),
    where: /philippin/i.test(j.jobGeo || "") ? "ph" : "any",
    geo: text(j.jobGeo || "Anywhere"),
    excerpt: text(j.jobExcerpt).slice(0, 420),
    posted: Date.parse(j.pubDate) || 0,
    expires: Date.parse(j.expiryDate) || 0,
  });
  // an opening an employer posted on Sulyap and an editor approved
  const shapePost = (p) => ({
    id: "s" + p.id, own: true,
    url: p.link, title: p.title, company: p.company, logo: "",
    field: p.field || "Other",
    type: TYPE_LABEL[p.type] || p.type || "",
    level: "", pay: p.pay || "",
    where: "ph", geo: p.place,
    excerpt: p.about || "",
    posted: Date.parse(p.created_at) || 0,
    expires: p.deadline ? Date.parse(p.deadline + "T23:59:59+08:00") : 0,
  });
  let POSTS = [];
  const loadPosts = () => fetch(`${API}/public_job_posts?select=*&order=created_at.desc&limit=100`, { headers: { apikey: KEY } })
    .then((r) => r.ok ? r.json() : Promise.reject(r.status))
    .then((rows) => { POSTS = rows.map(shapePost); })
    .catch((e) => { console.warn("job posts unavailable", e); POSTS = []; });
  const all = () => POSTS.concat(JOBS || []);
  const live = (j) => j.title && j.url && (!j.expires || j.expires > Date.now());
  const save = () => { try { localStorage.setItem(CACHE, JSON.stringify({ t: Date.now(), v: JOBS, cursor, hasMore })); } catch {} };
  const page = (after) => fetch(FEED + (after ? "&cursor=" + encodeURIComponent(after) : ""))
    .then((r) => r.ok ? r.json() : Promise.reject(r.status))
    .then((d) => { cursor = d.nextCursor || null; hasMore = !!(d.hasMore && cursor); return (d.jobs || []).map(shape).filter(live); });
  // the feed is cached on the device for half an hour; posts on Sulyap are not, so a new approval shows on the next visit
  function load() {
    if (loading) return loading;
    let feed = null;
    try {
      const c = JSON.parse(localStorage.getItem(CACHE) || "null");
      if (c && Date.now() - c.t < CACHE_MIN * 60000) { JOBS = c.v; cursor = c.cursor; hasMore = c.hasMore; feed = Promise.resolve(); }
    } catch {}
    feed ||= page(null).then((jobs) => { JOBS = jobs; failed = false; save(); }).catch(() => { failed = true; JOBS = []; });
    loading = Promise.all([feed, loadPosts()]).finally(() => { setTimeout(() => { loading = null; }, CACHE_MIN * 60000); });
    return loading;
  }
  // Scrolling near the end of the list loads the next 25 on its own; the button stays as a fallback (and for keyboards)
  let moreIO = null;
  function watchMore() {
    moreIO?.disconnect();
    const b = $(".jb-more");
    if (!b || fetching || moreFailed || !("IntersectionObserver" in window)) return; // after a failed load, only the button retries
    moreIO = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { moreIO.disconnect(); more(); } }, { threshold: 0.9 }); // only once the button is really on screen, so readers see it turn into "Loading more jobs…"
    moreIO.observe(b);
  }
  // "Show more jobs": the next 25, added below; the button says so while it works
  async function more() {
    if (fetching || !hasMore) return;
    fetching = true; paint();
    try {
      const have = new Set(JOBS.map((j) => j.id));
      // the loading state shows for at least half a second, so it reads as a step rather than a flicker
      const [got] = await Promise.all([page(cursor), new Promise((r) => setTimeout(r, 500))]);
      const add = got.filter((j) => !have.has(j.id));
      add.forEach((j) => fresh.add(j.id));
      JOBS = JOBS.concat(add); save(); moreFailed = false;
    } catch { moreFailed = true; /* keep what we have; the button stays so the reader can try again */ }
    fetching = false; paint(); fresh.clear();
  }

  // ---------- helpers ----------
  const DAY = 86400000;
  const ago = (t) => { const d = Math.floor((Date.now() - t) / DAY); return d <= 0 ? "Posted today" : d === 1 ? "Posted yesterday" : `Posted ${d} days ago`; };
  const closes = (t) => { if (!t) return ""; const d = Math.ceil((t - Date.now()) / DAY); return d <= 7 ? `<span class="jb-badge hot">Closes ${d <= 1 ? "tomorrow" : `in ${d} days`}</span>` : ""; };
  const initials = (n) => esc(n.split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase());
  const logo = (j, big) => `<span class="jb-logo${big ? " big" : ""}" data-i="${initials(j.company)}">${j.logo ? `<img src="${esc(j.logo)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : ""}</span>`;
  const whereTag = (j) => j.own ? "" : j.where === "ph" ? '<span class="jb-badge ph">For PH-based applicants</span>' : '<span class="jb-badge">Open worldwide</span>';
  const fields = () => [...new Set(all().map((j) => j.field))].sort();
  const types = () => [...new Set(all().map((j) => j.type).filter(Boolean))].sort();
  const match = (j, o = {}) => { const f = { ...filt, ...o };
    return (f.where === "all" || j.where === f.where) && (f.type === "all" || j.type === f.type) && (f.field === "all" || j.field === f.field)
      && (!f.q || `${j.title} ${j.company} ${j.field}`.toLowerCase().includes(f.q.toLowerCase())); };

  // hiring news from Sulyap's own stories (job fairs, mass hiring, overseas openings, exams)
  const HIRING = /\b(hiring|job fairs?|job openings?|jobs? for|new jobs|vacanc\w*|recruitment drive|teaching (?:posts?|positions?|items?)|plantilla|open(?:s|ed)? \d[\d,]* (?:posts?|positions?|slots?)|employment|unemployment|jobless|labor force|OFWs?|overseas Filipino workers|DOLE|TESDA|civil service exam|minimum wage|wage hike)\b/i;
  const NOT_HIRING = /\b(arrest\w*|dismiss\w*|kill\w*|scam|illegal recruit\w*|trafficking|charged)\b/i;
  const hiringNews = () => (window.SULYAP_LIVE?.stories || []).filter((s) => HIRING.test(s.title) && !NOT_HIRING.test(s.title)).sort((a, b) => a.mins - b.mins).slice(0, 5);

  // ---------- page ----------
  window.jobsPage = (id) => {
    if (id) setTimeout(() => openWhenReady(id), 0);
    return `<div class="wrap jb" id="jobspg" aria-busy="true">
      <header class="jb-head">
        <p class="jb-kicker"><span class="jb-dot"></span>Jobs · Preview</p>
        <h1>Work you can do<br>from the Philippines.</h1>
        <p class="jb-dek">Remote openings that accept applicants here, gathered from trusted job sites. Tap a job for the short version, then apply on the site that posted it.</p>
        <label class="jb-search">${ICON.search}<input id="jbq" type="search" placeholder="Search role, company or field" autocomplete="off" value="${esc(filt.q)}"></label>
      </header>
      <div class="jb-filters" id="jbfilters"></div>
      <div class="jb-grid">
        <section class="jb-list" aria-live="polite"><div id="jblist">${skeleton()}</div></section>
        <aside class="jb-side">
          <div class="jb-card-cta" id="jbalert">${ICON.bell}<div>${alertCard()}</div></div>
          <div class="jb-card-cta alt">${ICON.brief}<div><p class="jb-eyebrow">For employers</p><h3>Hiring? Post it here, free.</h3>
            <ul class="jb-ticks"><li>${ICON.tick}Seen across the Philippines</li><li>${ICON.tick}Shown on the front page</li><li>${ICON.tick}Editor-checked, no fees</li></ul>
            <button class="btn" data-jb="post">Post a job</button></div></div>
          <div class="jb-news"><h3>Hiring in the news</h3><div id="jbnews"></div></div>
        </aside>
      </div>
      <p class="jb-credit">Listings from <a href="${SOURCE.home}" target="_blank" rel="noopener">${SOURCE.name}</a>, plus openings employers post on Sulyap (marked “Posted on Sulyap”) once an editor checks them. Sulyap shows a short summary only; every application happens on the job site or the employer's page. Always check a job on the employer's own site, and never pay to apply.</p>
    </div>
    <div class="jb-sheet" id="jbsheet" hidden><div class="jb-sheet-bg" data-jb="close"></div><div class="jb-sheet-box" role="dialog" aria-modal="true" aria-labelledby="jbsheet-h" tabindex="-1"><button class="jb-x" data-jb="close" aria-label="Close">${ICON.x}</button><div id="jbsheet-in"></div></div></div>`;
  };
  const skeleton = () => Array.from({ length: 6 }, () => '<div class="jb-job sk"><span class="jb-logo"></span><div><i></i><i></i><i></i></div></div>').join("");

  function paint() {
    const pg = $("#jobspg"); if (!pg) return;
    pg.removeAttribute("aria-busy");
    // each choice shows how many jobs it would give with the other filters as they are
    const nWhere = (v) => all().filter((j) => match(j, { where: v })).length;
    const seg = (v, label) => `<button class="${filt.where === v ? "on" : ""}" data-f="where" data-v="${v}" aria-pressed="${filt.where === v}">${label}<span class="jb-n">${nWhere(v)}${hasMore ? "+" : ""}</span></button>`;
    const sel = (k, label, all, opts) => `<label class="jb-sel${filt[k] !== "all" ? " on" : ""}"><span>${label}</span><select data-sel="${k}" aria-label="${label}">
      <option value="all">${all}</option>${opts.map((o) => `<option value="${esc(o)}"${filt[k] === o ? " selected" : ""}>${esc(o)}</option>`).join("")}</select></label>`;
    const any = filt.where !== "all" || filt.type !== "all" || filt.field !== "all" || filt.q;
    const list = all().filter((j) => match(j));
    let n = 0;
    $("#jbfilters").innerHTML = `<div class="jb-seg" role="group" aria-label="Open to">${seg("all", "Everyone")}${seg("ph", "PH-based")}${seg("any", "Worldwide")}</div>
      ${sel("type", "Type", "Any type", types())}${sel("field", "Field", "All fields", fields())}
      <div class="jb-end">${any ? '<button class="jb-clear" data-jb="reset">Clear</button>' : ""}<p class="jb-total" aria-live="polite"><b>${list.length}${hasMore ? "+" : ""}</b> ${list.length === 1 && !hasMore ? "job" : "jobs"}${filt.q ? ` for “${esc(filt.q)}”` : ""}</p></div>`;
    $("#jblist").innerHTML = failed && !POSTS.length
      ? `<div class="jb-empty"><b>Jobs couldn't load right now.</b><p>Please try again in a few minutes.</p></div>`
      : (list.length
        ? list.map((j) => { const on = openId === j.id, nu = fresh.has(j.id) ? ++n : 0; return `<article class="jb-job${on ? " open" : ""}${nu ? " jb-new" : ""}" id="job-${esc(j.id)}"${nu ? ` style="--d:${Math.min(nu - 1, 9) * 60}ms"` : ""}>
            <button class="jb-job-top" data-job="${esc(j.id)}" aria-expanded="${on}" aria-controls="jobd-${esc(j.id)}">${logo(j)}<div class="jb-job-main"><small>${esc(j.company)}</small><h3>${esc(j.title)}</h3>
            <div class="jb-tags">${j.own ? '<span class="jb-badge own">Posted on Sulyap</span>' : ""}${whereTag(j)}${j.type ? `<span class="jb-badge">${esc(j.type)}</span>` : ""}${closes(j.expires)}</div></div>
            <div class="jb-job-meta"><span>${esc(j.field)}</span><span>${ago(j.posted)}</span></div><span class="jb-chev" aria-hidden="true"></span></button>
            <div class="jb-detail-wrap"${on ? "" : " inert"}><div>${details(j)}</div></div></article>`; }).join("")
        : `<div class="jb-empty"><b>No jobs match those filters${hasMore ? " yet" : ""}.</b><p>${hasMore ? "Load more jobs, or try" : "Try"} fewer filters or a different search.</p><button class="btn ghost" data-jb="reset">Clear filters</button></div>`)
      + (hasMore ? `<div class="jb-more-wrap"><button class="jb-more" data-jb="more"${fetching ? " disabled aria-busy=\"true\"" : ""}>${fetching ? '<span class="jb-spin" aria-hidden="true"></span>Loading more jobs…' : `Show more jobs ${ICON.down}`}</button>
          <p class="jb-more-note">Showing ${JOBS.length} jobs so far${moreFailed ? " · couldn't load more, tap to try again" : ""}</p></div>` : "");
    watchMore();
    if (ALERT === undefined) fetchAlert(); else paintAlert();
    const news = hiringNews();
    $("#jbnews").innerHTML = news.length
      ? news.map((s) => `<a href="${storyUrl(s)}"><span>${esc(s.title)}</span><small>${ago(Date.now() - s.mins * 60000).replace("Posted ", "")}</small></a>`).join("")
      : '<p class="jb-muted">No hiring stories today.</p>';
  }

  // ---------- sheet: one job, posting a job, alerts ----------
  let lastFocus = null;
  function sheet(html) {
    const s = $("#jbsheet"); if (!s) return;
    lastFocus = document.activeElement;
    $("#jbsheet-in").innerHTML = html;
    s.hidden = false; document.body.style.overflow = "hidden";
    requestAnimationFrame(() => { s.classList.add("open"); $(".jb-sheet-box", s).focus(); });
  }
  function closeSheet() {
    const s = $("#jbsheet"); if (!s || s.hidden) return;
    s.classList.remove("open"); document.body.style.overflow = "";
    setTimeout(() => { s.hidden = true; }, 260);
    lastFocus?.focus?.();
  }
  let openId = null;
  const fact = (ic, k, v) => `<div><span class="jb-fi">${ICON[ic]}</span><dt>${k}</dt><dd>${v}</dd></div>`;
  const details = (j) => `<div class="jb-detail" id="jobd-${esc(j.id)}">
      <dl class="jb-facts jb-chips">${fact("pin", "Where", `${j.own ? "" : "Remote · "}${esc(j.geo)}`)}
        ${j.pay ? fact("peso", "Pay", esc(j.pay)) : ""}${j.type ? fact("clock", "Type", esc(j.type)) : ""}${j.level ? fact("level", "Level", esc(j.level)) : ""}
        ${fact("tag", "Field", esc(j.field))}
        ${j.expires ? fact("cal", "Apply by", new Date(j.expires).toLocaleDateString("en-PH", { month: "long", day: "numeric", year: "numeric" })) : ""}</dl>
      <h4 class="jb-about">About the role</h4>
      <p class="jb-excerpt">${esc(j.excerpt) || (j.own ? "The employer's page has the full description." : "The job site has the full description.")}</p>
      <div class="jb-detail-acts">${j.own
        ? `<a class="btn jb-apply" href="${esc(j.url)}" target="_blank" rel="noopener nofollow">Apply ${ICON.out}</a>
      <p class="jb-fine">${ICON.shield}<span>Opens ${esc(host(j.url))}. ${esc(j.company)} posted this on Sulyap and an editor checked it. Never pay a fee to apply.</span></p>`
        : `<a class="btn jb-apply" href="${esc(j.url)}" target="_blank" rel="noopener">Apply on ${SOURCE.name} ${ICON.out}</a>
      <p class="jb-fine">${ICON.shield}<span>Opens ${SOURCE.name}, where ${esc(j.company)} posted this job. Never pay a fee to apply.</span></p>`}</div></div>`;
  const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return "the employer's page"; } };
  const RM = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  function setOpen(id, on) {
    const el = id && document.getElementById("job-" + id); if (!el) return null;
    el.classList.toggle("open", on);
    el.querySelector(".jb-job-top").setAttribute("aria-expanded", on);
    el.querySelector(".jb-detail-wrap").inert = !on;
    return el;
  }
  let settle = null;
  function openJob(id) {
    const next = openId === String(id) ? null : String(id);
    setOpen(openId, false);
    const el = setOpen(next, true);
    openId = next;
    clearTimeout(settle);
    // once the card has finished growing (and any other has folded), bring all of it into view
    if (el) settle = setTimeout(() => {
      const r = el.getBoundingClientRect(), room = innerHeight - 170; // below the header, above the phone tab bar
      const by = r.top < 80 || r.height > room ? r.top - 90 : r.bottom > innerHeight - 90 ? r.bottom - innerHeight + 90 : 0;
      if (by) scrollBy({ top: by, behavior: RM() ? "auto" : "smooth" });
    }, RM() ? 0 : 420);
  }
  // a link to one job (from a job alert email, say) may point past the first page of the feed: keep loading until it's in
  async function openWhenReady(id) {
    await load();
    for (let i = 0; i < 6 && hasMore && !all().some((j) => j.id === String(id)); i++) await more();
    openId = null; paint(); openJob(id);
  }

  // "Post a job": three short steps, then a review screen. "Send for review" saves it to the editor desk (submit_job).
  const post = { step: 0, d: {}, sending: false };
  const STEPS = [
    ["The role", [["title", "Job title", "e.g. Customer support associate"], ["company", "Company or organisation", "e.g. Kapuluan Foods Inc."],
      ["field", "Field", "", FIELDS], ["about", "What the job is (optional)", "Two or three lines: the work, who you're looking for", "area"]]],
    ["Where and how", [["place", "Where is the job?", "City or province, or 'Remote'"], ["type", "Type", "", ["Full time", "Part time", "Contract", "Internship"]], ["pay", "Pay (optional)", "e.g. ₱22,000 to ₱28,000 a month"]]],
    ["How to apply", [["link", "Link to the job post or application page", "https://"], ["email", "Your email, so an editor can confirm", "you@company.ph"], ["deadline", "Apply by (optional)", "", "date"]]],
  ];
  const STEP_DEK = ["Tell job seekers what the work is.", "Where the work happens, and what it pays.", "Where applicants go, and how we reach you.", "One last look before an editor checks it."];
  function postSheet() {
    const [name, fs] = STEPS[post.step] || [];
    const dots = `<ol class="jb-steps">${[...STEPS.map((s) => s[0]), "Review"].map((n, i) => `<li class="${i < post.step ? "done" : i === post.step ? "on" : ""}"><span class="jb-sn">${i < post.step ? ICON.tick : i + 1}</span><span class="jb-sl">${n}</span></li>`).join("")}</ol>`;
    const head = `<div class="jb-fhead"><span class="jb-fic">${ICON.brief}</span><div><h2 id="jbsheet-h">Post a job</h2><p>Free · Step ${post.step + 1} of 4 · ${STEP_DEK[post.step]}</p></div></div>`;
    if (!name) {
      const rows = STEPS.flatMap((s) => s[1]).map(([k, l]) => `<div><dt>${esc(l.replace(" (optional)", ""))}</dt><dd>${esc(post.d[k] || "—")}</dd></div>`).join("");
      return sheet(`${head}${dots}<dl class="jb-facts jb-review">${rows}</dl>
        <p class="jb-note">${ICON.shield}<span>An editor reviews every post before it appears on Sulyap, usually within a day. We never share your email.</span></p><p class="jb-err" id="jberr" hidden></p><div class="jb-form-acts"><button class="btn ghost" data-jb="back">Back</button><button class="btn" data-jb="submit">Send for review</button></div>`);
    }
    const lab = (l) => /optional/.test(l) ? `${esc(l.replace(" (optional)", ""))} <em>Optional</em>` : esc(l);
    const field = ([k, l, ph, opt]) => Array.isArray(opt)
      ? `<label class="jb-f-${k}"><span>${lab(l)}</span><select name="${k}"${k === "field" ? " required" : ""}>${k === "field" ? `<option value="">Choose a field</option>` : ""}${opt.map((o) => `<option${post.d[k] === o ? " selected" : ""}>${esc(o)}</option>`).join("")}</select></label>`
      : opt === "area" ? `<label class="jb-f-${k}"><span>${lab(l)}</span><textarea name="${k}" rows="3" maxlength="600" placeholder="${esc(ph)}">${esc(post.d[k] || "")}</textarea></label>`
      : `<label class="jb-f-${k}"><span>${lab(l)}</span><input name="${k}" type="${opt === "date" ? "date" : k === "email" ? "email" : k === "link" ? "url" : "text"}" placeholder="${esc(ph)}" value="${esc(post.d[k] || "")}"${k === "link" ? ' pattern="https?://.+" title="Start with https://"' : ""}${opt === "date" ? ` min="${today()}"` : ` maxlength="${k === "link" ? 500 : k === "email" ? 200 : 120}"`}${/optional/.test(l) ? "" : " required"}></label>`;
    sheet(`${head}${dots}<form class="jb-form jb-form-${post.step}" id="jbform">${fs.map(field).join("")}<input class="jb-hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
      <p class="jb-err" id="jberr" hidden></p><div class="jb-form-acts">${post.step ? '<button type="button" class="btn ghost" data-jb="back">Back</button>' : ""}<button class="btn">Next</button></div></form>`);
  }
  // ---------- job alerts ----------
  let ALERT; // undefined: not known yet, null: none, else the member's saved filters
  const describe = (f) => [f.field !== "all" && f.field, f.type !== "all" && f.type, f.where === "ph" ? "PH-based" : f.where === "any" ? "worldwide" : "", f.q && `“${f.q}”`].filter(Boolean).join(", ") || "all new jobs";
  const asFilt = (a) => ({ q: a.q || "", where: a.open_to || "all", type: a.type || "all", field: a.field || "all" });
  const sameAsScreen = () => ALERT && describe(asFilt(ALERT)) === describe(filt);
  function alertCard() {
    if (!ALERT) return `<p class="jb-eyebrow">Free with an account</p><h3>Job alerts</h3><p>One email a day when new jobs match your filters. No new jobs, no email.</p><button class="btn" data-jb="alert">Turn on alerts</button>`;
    return `<p class="jb-eyebrow"><span class="jb-live"></span>Active</p><h3>Job alerts are on</h3><p>A daily email for <b>${esc(describe(asFilt(ALERT)))}</b>.</p>
      <div class="jb-alert-acts">${sameAsScreen() ? "" : '<button class="btn" data-jb="alert">Use these filters</button>'}<button class="jb-clear" data-jb="alertoff">Turn off</button></div>`;
  }
  const paintAlert = () => { const c = $("#jbalert > div"); if (c) c.innerHTML = alertCard(); };
  let alertReq = null;
  function fetchAlert() { return (alertReq ||= readAlert().finally(() => { alertReq = null; })); }
  async function readAlert() {
    const M = window.SULYAP_MEMBER;
    if (!M?.member) { ALERT = null; return paintAlert(); }
    const { data } = await M.client.from("job_alerts").select("q,open_to,type,field").maybeSingle();
    ALERT = data || null; paintAlert();
  }
  async function alertSheet() {
    const M = window.SULYAP_MEMBER, desc = describe(filt);
    if (!M?.member) return sheet(`<h2 id="jbsheet-h">Job alerts</h2><p>Job alerts are free with a Sulyap account. Sign in and we'll email you once a day when new jobs match <b>${esc(desc)}</b>.</p>
      <p class="jb-muted">Want fewer jobs? Close this, set the filters first, then turn on alerts.</p>
      <div class="jb-form-acts"><button class="btn" data-jb="signin">Sign in or join</button></div>`);
    const { error } = await M.client.rpc("set_job_alert", { p_q: filt.q, p_open_to: filt.where, p_type: filt.type === "all" ? "" : filt.type, p_field: filt.field === "all" ? "" : filt.field });
    if (error) return sheet(`<h2 id="jbsheet-h">Job alerts</h2><p>${/confirm/i.test(error.message) ? "Confirm your email address first. We sent you a link when you joined." : "Couldn't turn on alerts. Check your connection and try again."}</p>
      <div class="jb-form-acts"><button class="btn" data-jb="close">OK</button></div>`);
    const was = ALERT;
    ALERT = { q: filt.q, open_to: filt.where, type: filt.type === "all" ? "" : filt.type, field: filt.field === "all" ? "" : filt.field };
    paintAlert();
    const { data: { user } } = await M.client.auth.getUser();
    sheet(`<div class="jb-done">${ICON.check}<h2 id="jbsheet-h">${was ? "Alert updated" : "Job alerts on"}</h2>
      <p>We'll email ${user?.email ? `<b>${esc(user.email)}</b>` : "you"} once a day when new jobs match <b>${esc(desc)}</b>.</p>
      <p class="jb-muted">No new jobs, no email. Turn it off here or from any alert email.</p><button class="btn" data-jb="close">Done</button></div>`);
  }
  async function alertOff() {
    const M = window.SULYAP_MEMBER; if (!M?.member) return;
    const { error } = await M.client.rpc("clear_job_alert");
    if (error) return sheet(`<h2 id="jbsheet-h">Job alerts</h2><p>Couldn't turn off alerts. Check your connection and try again.</p><div class="jb-form-acts"><button class="btn" data-jb="close">OK</button></div>`);
    ALERT = null; paintAlert();
  }

  const today = () => new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10); // Manila date
  async function submitPost(btn) {
    if (post.sending) return;
    const err = $("#jberr"), d = post.d;
    const fail = (m) => { post.sending = false; btn.disabled = false; btn.textContent = "Send for review"; err.textContent = m; err.hidden = false; };
    post.sending = true; btn.disabled = true; btn.textContent = "Sending…"; err.hidden = true;
    const done = () => { post.sending = false; sheet(`<div class="jb-done">${ICON.check}<h2 id="jbsheet-h">Sent for review</h2><p>Thanks. An editor will check <b>${esc(d.title)}</b> before it appears on the Jobs page.</p>
      <p class="jb-muted">If anything needs fixing, we'll write to ${esc(d.email)}.</p><button class="btn" data-jb="close">Done</button></div>`); };
    if (d.website) return done(); // a bot filled the hidden field: say thanks, send nothing
    try {
      const r = await fetch(`${API}/rpc/submit_job`, { method: "POST", headers: { apikey: KEY, "content-type": "application/json" },
        body: JSON.stringify({ p: { title: d.title, company: d.company, field: d.field, about: d.about, place: d.place, type: d.type, pay: d.pay, link: d.link, email: d.email, deadline: d.deadline } }) });
      if (r.ok) return done();
      const e = await r.json().catch(() => ({}));
      fail(e.code === "P0001" && e.message ? e.message : "Couldn't send the post. Check the details and try again.");
    } catch { fail("Couldn't reach Sulyap. Check your connection and try again."); }
  }

  // ---------- events ----------
  document.addEventListener("click", (e) => {
    if (!$("#jobspg")) return;
    const c = e.target.closest("[data-f]");
    if (c) { filt[c.dataset.f] = c.dataset.v; paint(); return; }
    const j = e.target.closest("[data-job]");
    if (j) { openJob(j.dataset.job); return; }
    const a = e.target.closest("[data-jb]"); if (!a) return;
    const k = a.dataset.jb;
    if (k === "close") closeSheet();
    else if (k === "reset") { Object.assign(filt, { q: "", where: "all", type: "all", field: "all" }); $("#jbq").value = ""; paint(); }
    else if (k === "post") { post.step = 0; post.d = {}; postSheet(); }
    else if (k === "back") { post.step = Math.max(0, post.step - 1); postSheet(); }
    else if (k === "submit") submitPost(a);
    else if (k === "more") more();
    else if (k === "alert") alertSheet();
    else if (k === "alertoff") alertOff();
    else if (k === "signin") { try { localStorage.setItem("sulyap-job-alert-want", "1"); } catch {} closeSheet(); window.SULYAP_MEMBER?.open("signin"); }
  });
  document.addEventListener("submit", (e) => {
    if (e.target.id !== "jbform") return;
    e.preventDefault();
    const f = e.target;
    if (!f.reportValidity()) return;
    Object.assign(post.d, Object.fromEntries(new FormData(f)));
    post.step++; postSheet();
  });
  document.addEventListener("change", (e) => { const k = e.target.dataset?.sel; if (!k || !$("#jobspg")) return; filt[k] = e.target.value; paint(); });
  let qt = null;
  document.addEventListener("input", (e) => { if (e.target.id !== "jbq") return; clearTimeout(qt); qt = setTimeout(() => { filt.q = e.target.value.trim(); paint(); }, 150); });
  // only while the job sheet is open: with no sheet on the page, `!$("#jbsheet")?.hidden` was true and swallowed every Escape (the search box couldn't close)
  document.addEventListener("keydown", (e) => { const sh = $("#jbsheet"); if (e.key === "Escape" && sh && !sh.hidden) { e.stopPropagation(); closeSheet(); } }, true);
  // signing in or out: read the member's alert; after signing in from the alert sheet, finish turning it on
  document.addEventListener("sulyap:member", async () => {
    if (!$("#jobspg")) { ALERT = undefined; return; }
    await fetchAlert();
    if (window.SULYAP_MEMBER?.member && localStorage.getItem("sulyap-job-alert-want")) { localStorage.removeItem("sulyap-job-alert-want"); if (!ALERT) alertSheet(); }
  });

  // ---------- job board on the front page ----------
  // home() in script.js leaves an empty #jobshome; it is filled here with the six newest openings (Sulyap posts first).
  // Each card opens the job on the Jobs page. If nothing loads, the section stays hidden.
  const HOME_N = 6;
  function paintHome() {
    const el = $("#jobshome"); if (!el || el.dataset.done) return;
    const jobs = all().filter(live), pick = jobs.filter((j) => j.own).concat(jobs.filter((j) => !j.own).sort((a, b) => b.posted - a.posted)).slice(0, HOME_N);
    if (!pick.length) return;
    el.dataset.done = 1;
    el.innerHTML = `<div class="sec-h"><h2>Jobs<span class="cnt">${jobs.length}${hasMore ? "+" : ""}</span></h2><div class="jb-home-acts"><span class="jb-home-hire">Hiring? <a href="#/jobs" data-home-post>Post a job</a>, free.</span><a class="btn jb-home-all" href="#/jobs">Browse all jobs</a></div></div>
      <p class="jb-home-dek">Remote work open to people in the Philippines, plus openings employers post on Sulyap.</p>
      <div class="jb-home-grid">${pick.map((j) => `<a class="jb-tile" href="#/jobs/${encodeURIComponent(j.id)}">${logo(j)}
        <span class="jb-tile-main"><small>${esc(j.company)}</small><b>${esc(j.title)}</b>
        <span class="jb-tile-meta">${[j.own ? "Posted on Sulyap" : j.where === "ph" ? "For PH-based applicants" : "Open worldwide", j.type, ago(j.posted)].filter(Boolean).map(esc).join(" · ")}</span></span></a>`).join("")}</div>`;
    el.hidden = false;
  }
  document.addEventListener("click", (e) => {
    if (!e.target.closest("[data-home-post]")) return;
    try { sessionStorage.setItem("sulyap-jobs-post", "1"); } catch {}
  });

  // the page is rebuilt on every route: fill it once the jobs are in
  const view = $("#view");
  const onView = () => {
    if ($("#jobspg")?.getAttribute("aria-busy")) load().then(() => {
      paint();
      // "Post a job" on the front page: open the form once the Jobs page is drawn
      let want = false; try { want = !!sessionStorage.getItem("sulyap-jobs-post"); sessionStorage.removeItem("sulyap-jobs-post"); } catch {}
      if (want) { post.step = 0; post.d = {}; postSheet(); }
    });
    if ($("#jobshome") && !$("#jobshome").dataset.done) load().then(paintHome);
  };
  if (view) { new MutationObserver(onView).observe(view, { childList: true }); onView(); }
})();
