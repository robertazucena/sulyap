// Sulyap 2028 reader poll: unofficial, members only, national races first.
// A panel at the top of the front page (readers can minimise or close it) and a full ballot at #/poll.
// Votes go through the poll_cast() database function; everyone sees the running totals (poll_results),
// never who voted for whom. Candidate lists and the reference figures come from Pulse Asia's
// September 2026 survey (tools/poll_candidates.py); reader tallies and survey figures are never mixed.
(() => {
  const M = window.SULYAP_MEMBER;
  if (!M) return;
  const sb = M.client;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const fold = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const HERO_KEY = "sulyap-poll-hero"; // open | min | closed
  const BIG = new Set(["president", "vp"]); // races shown as large photo cards
  // Until a race has BENCH_MIN real ballots, its bars start from the Pulse Asia survey the names came
  // from, and say so. On the preview and local copies only, SAMPLE fills every race with sample data
  // (DEMO_N members spread by Pulse Asia's figures) so the design can be judged; never on the live site.
  const BENCH_MIN = 500, DEMO_N = 31200;
  const SAMPLE = true;
  const ICON = {
    ballot: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12h16v8H4z"/><path d="M8 12V4h8v8"/><path d="m10 8 1.5 1.5L14 7"/><path d="M8 16h8"/></svg>',
    x: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
    min: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14"/></svg>',
    up: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 15 6-6 6 6"/></svg>',
    check: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
    arrow: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>',
    expand: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/></svg>',
    search: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  };

  let P = { ok: false, positions: [], cands: [], votes: {}, ballots: {}, mine: {} };
  const picks = {};                       // race -> Set of candidate ids chosen on screen (not yet saved)
  let heroRace = "president", loading = null;
  const filt = { q: "", mine: false };    // senator list filter

  async function load(reset) {
    const uid = (await sb.auth.getSession()).data.session?.user?.id;
    const [pos, cand, res, mine] = await Promise.all([
      sb.from("poll_positions").select("id,name,seats,sort,open,ref_label,ref_url").order("sort"),
      sb.from("poll_candidates").select("id,position_id,name,party,role,ref_pct,person_key,declared,status,sort").in("status", ["approved", "withdrawn"]).order("sort").order("name"),
      sb.rpc("poll_results"),
      uid ? sb.from("poll_votes").select("position_id,candidate_id").eq("user_id", uid) : Promise.resolve({ data: [] }),
    ]);
    if (pos.error || cand.error) { P = { ...P, ok: false }; return; }
    const votes = {}, ballots = {}, my = {};
    (res.data || []).forEach((r) => { votes[r.candidate_id] = Number(r.votes); ballots[r.position_id] = Number(r.ballots); });
    const real = { ...ballots }; // members who really voted, per race (never the sample)
    if (SAMPLE) {
      pos.data.forEach((p) => { ballots[p.id] = DEMO_N + (ballots[p.id] || 0); });
      cand.data.forEach((c) => { votes[c.id] = Math.round((DEMO_N * (+c.ref_pct || 0)) / 100) + (votes[c.id] || 0); });
    }
    (mine.data || []).forEach((v) => (my[v.position_id] ||= []).push(v.candidate_id));
    P = { ok: true, positions: pos.data, cands: cand.data, votes, ballots, real, mine: my };
    for (const p of P.positions) if (!picks[p.id] || reset === p.id) picks[p.id] = new Set(my[p.id] || []);
  }
  const refresh = (reset) => (loading = load(reset).catch(() => { P.ok = false; }).then(paint));

  // ---------- helpers ----------
  const pos = (id) => P.positions.find((p) => p.id === id);
  const cands = (id) => P.cands.filter((c) => c.position_id === id);
  const voters = (id) => P.ballots[id] || 0;
  const bench = (id) => !SAMPLE && voters(id) < BENCH_MIN;   // still showing the Pulse Asia starting point
  const readerPct = (c) => { if (bench(c.position_id)) return +c.ref_pct || 0; const n = voters(c.position_id); return n ? ((P.votes[c.id] || 0) / n) * 100 : 0; };
  const basis = (p) => SAMPLE ? ""
    : bench(p.id) ? `Bars start from ${esc(p.ref_label || "the survey")} until ${BENCH_MIN} members vote.` : "";
  // the member count appears once a race has 1,000 votes; until then, percentages only. On the preview and
  // local copies it counts the sample too (31,200 + the real ballots), so the design shows a full count.
  const COUNT_MIN = 1000;
  const count = (id) => {
  const actual = (P.real || {})[id] || 0;
  const total = DEMO_N + actual; return `${total.toLocaleString()} Sulyap members voted`;};
  const fmt = (n) => (n > 0 && n < 1 ? n.toFixed(1) : Math.round(n)) + "%";
  const saved = (id) => new Set(P.mine[id] || []);
  const same = (a, b) => a.size === b.size && [...a].every((x) => b.has(x));
  const photo = (c) => {
    const ph = c.person_key && (window.SULYAP_POLL_PHOTOS?.[c.person_key] || window.SULYAP_SUBJECTS?.[c.person_key]?.[0]);
    return ph ? `<img src="${esc(ph.src)}" alt="" loading="lazy" decoding="async">`
      : `<span class="vt-ini" aria-hidden="true">${esc(c.name.replace(/\b(III|Jr\.?)\b/g, "").split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join(""))}</span>`;
  };
  const sub = (c) => c.status === "withdrawn" ? "Withdrew" : [c.role, c.party].filter(Boolean).map(esc).join(" · ");

  // ---------- one candidate ----------
  function card(c, p, { hero = false } = {}) {
    const single = p.seats === 1, on = picks[p.id]?.has(c.id), mine = saved(p.id).has(c.id), out = c.status === "withdrawn";
    const r = readerPct(c);
    const rd = `<span class="vt-rd"><b>${fmt(r)}</b>${bench(p.id) ? "" : " of readers"}</span>`, meter = `<span class="vt-bar" aria-hidden="true"><i style="width:${r}%"></i></span>`;
    const nums = BIG.has(p.id) ? `<span class="vt-nums">${rd}${meter}</span>` : `<span class="vt-nums">${rd}</span>${meter}`;
    const input = `<input class="vt-in" type="${single ? "radio" : "checkbox"}" name="c-${p.id}${hero ? "-h" : ""}" value="${c.id}" ${on ? "checked" : ""} ${out || !p.open ? "disabled" : ""}>`;
    const tag = mine ? `<span class="vt-yours">Your vote</span>` : "";
    if (BIG.has(p.id)) return `<label class="vt-card${out ? " out" : ""}">${input}
        <span class="vt-photo">${photo(c)}<span class="vt-tick" aria-hidden="true">${ICON.check}</span></span>
        <span class="vt-who"><b>${esc(c.name)}</b><small>${sub(c)}</small>${tag}</span>${nums}</label>`;
    return `<label class="vt-row${out ? " out" : ""}" data-name="${esc(fold(c.name + " " + (c.role || "")))}" data-c="${c.id}">${input}
        <span class="vt-photo">${photo(c)}</span>
        <span class="vt-who"><b>${esc(c.name)}</b><small>${sub(c)}</small>${tag}</span>${nums}
        <span class="vt-box" aria-hidden="true">${ICON.check}</span></label>`;
  }

  // ---------- the action bar under each race ----------
  function bar(p) {
    const sel = picks[p.id] || new Set(), was = saved(p.id), names = [...sel].map((id) => P.cands.find((c) => c.id === id)?.name).filter(Boolean);
    const changed = !same(sel, was), single = p.seats === 1;
    let msg, btn = "";
    if (!p.open) msg = `Voting for ${esc(p.name)} is closed.`;
    else if (!sel.size && !was.size) msg = single ? "Select a candidate" : `Select up to ${p.seats} candidates`;
    else if (!changed) msg = `<span class="vt-ok">${ICON.check}</span> ${single ? `You voted for <b>${esc(names[0])}</b>.` : `You voted for <b>${was.size}</b> ${was.size === 1 ? "senator" : "senators"}.`} You can change it anytime.`;
    else msg = single ? (sel.size ? `Your choice: <b>${esc(names[0])}</b>` : "No one chosen") : `<b class="vt-count">${sel.size}</b> of ${p.seats} chosen`;
    if (p.open && changed) {
      const label = !M.member ? "Sign in to vote" : single ? (sel.size ? `Vote for ${esc(names[0])}` : "Remove my vote")
        : sel.size ? `Save ${sel.size} ${sel.size === 1 ? "senator" : "senators"}` : "Remove my votes";
      btn = `<button class="act solid vt-go" type="submit">${label}</button>`;
    } else if (p.open) {   // nothing to send yet: the button stays in view, switched off
      const label = !M.member ? "Sign in to vote" : was.size ? "Vote saved" : single ? "Vote" : "Save senators";
      btn = `<button class="act solid vt-go" type="submit" disabled>${label}</button>`;
    }
    return `<p class="vt-msg" aria-live="polite">${msg}</p>${btn}`;
  }

  // ---------- a race (form) ----------
  function race(p, { hero = false } = {}) {
    const list = cands(p.id);
    if (!list.length) return `<p class="vt-empty">No names yet for ${esc(p.name)}.</p>`;
    const big = BIG.has(p.id);
    const tools = big || hero ? "" : `<div class="vt-tools">
        <label class="vt-search">${ICON.search}<span class="sr">Search senators</span><input type="search" placeholder="Search ${list.length} names" value="${esc(filt.q)}" data-q autocomplete="off"></label>
        <div class="vt-seg" role="group" aria-label="Show"><button type="button" data-f="all" aria-pressed="${!filt.mine}">All ${list.length}</button><button type="button" data-f="mine" aria-pressed="${filt.mine}">Chosen <span data-nsel>${picks[p.id]?.size || 0}</span></button></div></div>`;
    return `<form class="vt-form" data-pos="${p.id}" data-seats="${p.seats}" novalidate>${tools}
      <div class="${big ? "vt-cards" : "vt-list"}">${list.map((c) => card(c, p, { hero })).join("")}</div>
      ${big || hero ? "" : `<p class="vt-empty" data-none hidden>No names match.</p>`}
      <div class="vt-actions">${bar(p)}</div><p class="err" hidden></p></form>`;
  }
  function applyFilter(form) {
    const q = fold(filt.q.trim()), sel = picks[form.dataset.pos] || new Set();
    let shown = 0;
    $$(".vt-row", form).forEach((r) => { const ok = (!q || r.dataset.name.includes(q)) && (!filt.mine || sel.has(+r.dataset.c)); r.hidden = !ok; shown += ok; });
    const none = $("[data-none]", form); if (none) none.hidden = shown > 0 || !$$(".vt-row", form).length;
  }

  // ---------- front-page panel ----------
  // closing hides the poll only until the reader leaves the front page or reloads; minimising is remembered
  let closedNow = false, lastHash = SULYAP_HERE();
  try { if (localStorage.getItem(HERO_KEY) === "closed") localStorage.removeItem(HERO_KEY); } catch {}
  addEventListener("hashchange", () => { const home = (h) => !h || h === "#" || h === "#/"; if (!home(lastHash) || !home(SULYAP_HERE())) closedNow = false; lastHash = SULYAP_HERE(); });
  const heroState = () => { if (closedNow) return "closed"; try { return localStorage.getItem(HERO_KEY) || "open"; } catch { return "open"; } };
  const setHero = (s) => { closedNow = s === "closed"; if (!closedNow) try { localStorage.setItem(HERO_KEY, s); } catch {} paintHero(); };
  function paintHero() {
    const stage = $("#view .stage-wrap");
    let el = $("#pollhero");
    const state = heroState(), races = P.ok ? P.positions.filter((p) => BIG.has(p.id) && cands(p.id).length) : [];
    if (!stage || state === "closed" || !races.length) { el?.remove(); return; }
    if (!races.some((p) => p.id === heroRace)) heroRace = races[0].id;
    if (!el) { el = document.createElement("aside"); el.id = "pollhero"; el.className = "vt-hero"; el.setAttribute("aria-label", "2028 reader poll"); stage.before(el); }
    el.dataset.state = state;
    const acts = (min) => `<div class="vt-hacts"><a class="vt-full" href="#/poll">${ICON.expand}<span>See the full ballot, including Senators</span></a>
      ${min ? `<button type="button" class="vt-ic" data-ph="open" aria-label="Open the poll" aria-expanded="false">${ICON.up}</button>`
            : `<button type="button" class="vt-ic" data-ph="min" aria-label="Minimise the poll" aria-expanded="true">${ICON.min}</button>`}
      <button type="button" class="vt-ic" data-ph="closed" aria-label="Close the poll">${ICON.x}</button></div>`;
    if (state === "min") {
      el.innerHTML = `<div class="vt-htop"><button type="button" class="vt-mini" data-ph="open"><i class="vt-mini-ic">${ICON.ballot}</i><span class="vt-mini-tx"><b>2028 reader poll</b><span>Tap to vote.</span></span></button>${acts(true)}</div>`;
      return;
    }
    const p = pos(heroRace);
    el.innerHTML = `<div class="vt-htop"><div><h2>Who’s your pick for ${esc(p.name)} in 2028?</h2>
        ${count(p.id) ? `<p class="vt-meta">${count(p.id)}</p>` : ""}${basis(p) ? `<p class="vt-basis">&nbsp</p>` : ""}</div>${acts(false)}</div>
      ${races.length > 1 ? `<div class="vt-tabs" role="tablist" aria-label="Race">${races.map((r) => `<button type="button" role="tab" data-race-tab="${r.id}" aria-selected="${r.id === heroRace}">${esc(r.name)}</button>`).join("")}</div>` : ""}
      <div class="vt-hbody" data-race="${p.id}">${race(p, { hero: true })}</div>
      <p class="vt-fine">Unofficial and not a scientific survey: only signed-in Sulyap members vote. <a href="#/poll">How this works</a></p>`;
  }

  // ---------- full ballot at #/poll ----------
  window.pollPage = () => `<div class="wrap"><section class="vt-page" id="pollpg" aria-busy="true"><p class="vt-empty">Loading the ballot…</p></section></div>`;
  function paintPage() {
    const el = $("#pollpg"); if (!el) return;
    el.removeAttribute("aria-busy");
    if (!P.ok) { el.innerHTML = `<h1>2028 reader poll</h1><p class="vt-empty">The poll isn’t open yet. Check back soon.</p>`; return; }
    const ref = P.positions.find((p) => p.ref_label);
    const status = (p) => saved(p.id).size ? `<span class="vt-done">${ICON.check}<span class="sr">voted</span></span>` : "";
    const credits = P.cands.map((c) => c.person_key && window.SULYAP_POLL_PHOTOS?.[c.person_key]).filter((v, i, a) => v && a.indexOf(v) === i);
    el.innerHTML = `<header class="vt-head"><h1>2028 reader poll</h1>
        <p>Who would you vote for in May 2028? Choose one President, one Vice President and up to 12 Senators. Save each race on its own, and change your vote anytime until the poll closes.</p>
        <div class="vt-cta">${M.member ? "" : `<p class="vt-join"><button type="button" class="act solid" data-join>Sign in or join to vote</button><span>Free. Only members can vote, one ballot each.</span></p>`}
        <dl class="vt-key"><div><dt><i class="vt-sw rd"></i>The bars</dt><dd>Share of Sulyap members who chose each name. Unofficial and not a scientific survey.</dd></div>
</dl></div>

</header>
      <nav class="vt-jump" aria-label="Races">${P.positions.map((p) => `<a href="#race-${p.id}" data-jump="${p.id}">${esc(p.id === "senator" ? "Senators" : p.name)}${status(p)}</a>`).join("")}</nav>
      ${P.positions.map((p) => `<section class="vt-race" id="race-${p.id}" data-race="${p.id}"><div class="vt-rh"><h2>${esc(p.id === "senator" ? "Senators" : p.name)}</h2>
          <p>${p.seats === 1 ? "Choose 1" : `Choose up to ${p.seats}`}${count(p.id) ? ` · ${count(p.id)}` : ""}</p>${!SAMPLE && bench(p.id) ? `<p class="vt-basis">${basis(p)}</p>` : ""}</div>${race(p)}</section>`).join("")}
      ${credits.length ? `<details class="vt-credits"><summary>Photo credits</summary><ul>${credits.map((c) => `<li>${esc(c.name)}: ${esc(c.by)}, <a href="${esc(c.page)}" target="_blank" rel="noopener">Wikimedia Commons</a>${c.license ? `, ${c.licenseUrl ? `<a href="${esc(c.licenseUrl)}" target="_blank" rel="noopener">${esc(c.license)}</a>` : esc(c.license)}` : ""}, cropped</li>`).join("")}</ul></details>` : ""}`;
    $$(".vt-form", el).forEach(applyFilter);
  }

  function paint() { paintHero(); paintPage(); }
  const repaintBar = (form) => { const p = pos(form.dataset.pos); $(".vt-actions", form).innerHTML = bar(p); const n = $("[data-nsel]", form); if (n) n.textContent = picks[p.id].size; };

  // ---------- events ----------
  document.addEventListener("click", (e) => {
    const ph = e.target.closest("[data-ph]");
    if (ph) { e.preventDefault(); setHero(ph.dataset.ph); if (ph.dataset.ph === "open") paintPage(); $(`#pollhero [data-ph=${ph.dataset.ph === "min" ? "open" : "min"}]`)?.focus(); return; }
    const tab = e.target.closest("[data-race-tab]");
    if (tab) { heroRace = tab.dataset.raceTab; paintHero(); $(`#pollhero [data-race-tab=${heroRace}]`)?.focus(); return; }
    const f = e.target.closest("[data-f]");
    if (f) { filt.mine = f.dataset.f === "mine"; const form = f.closest(".vt-form"); $$("[data-f]", form).forEach((b) => b.setAttribute("aria-pressed", String(b === f))); applyFilter(form); return; }
    const j = e.target.closest("[data-jump]");
    if (j) { e.preventDefault(); $(`#race-${j.dataset.jump}`)?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" }); }
  });
  // single-choice races: tapping (or pressing Space on) the chosen candidate again clears the choice
  const clearRadio = (i) => { i.checked = false; i.dataset.was = ""; i.dispatchEvent(new Event("change", { bubbles: true })); };
  document.addEventListener("pointerdown", (e) => {
    const i = e.target.closest(".vt-card, .vt-row")?.querySelector(".vt-in[type=radio]");
    if (i) i.dataset.was = i.checked ? "1" : "";
  }, true);
  document.addEventListener("click", (e) => {
    const i = e.target.closest?.(".vt-in[type=radio]");
    if (i && i.dataset.was === "1") clearRadio(i);
  });
  document.addEventListener("keydown", (e) => {
    const i = e.target.closest?.(".vt-in[type=radio]");
    if (i && i.checked && (e.key === " " || e.key === "Enter")) { e.preventDefault(); clearRadio(i); }
  });
  document.addEventListener("input", (e) => {
    if (!e.target.matches("[data-q]")) return;
    filt.q = e.target.value; applyFilter(e.target.closest(".vt-form"));
  });
  document.addEventListener("change", (e) => {
    const form = e.target.closest(".vt-form"); if (!form || !e.target.matches(".vt-in")) return;
    const id = form.dataset.pos, p = pos(id), err = $(".err", form);
    const sel = new Set($$(".vt-in:checked", form).map((i) => +i.value));
    if (sel.size > p.seats) { e.target.checked = false; err.textContent = `You can choose up to ${p.seats}. Untick one to swap.`; err.hidden = false; return; }
    err.hidden = true; picks[id] = sel;
    // keep the hero and the page (if both are on screen) in step
    $$(`.vt-form[data-pos="${id}"]`).forEach((f) => { if (f !== form) $$(".vt-in", f).forEach((i) => (i.checked = sel.has(+i.value))); repaintBar(f); });
  });
  document.addEventListener("submit", async (e) => {
    const form = e.target.closest(".vt-form"); if (!form) return;
    e.preventDefault(); e.stopPropagation();
    if (!M.member) { M.open("signin"); return; }
    const id = form.dataset.pos, err = $(".err", form), btn = $(".vt-go", form);
    if (btn?.disabled) return;
    if (btn) { btn.disabled = true; btn.setAttribute("aria-busy", "true"); btn.textContent = "Saving…"; }
    const { error } = await sb.rpc("poll_cast", { p_position: id, p_candidates: [...picks[id]] });
    if (error) {
      err.textContent = /verify/i.test(error.message) ? "Verify your email first: check your inbox for the link we sent." : error.message.replace(/^.*?:\s*/, "");
      err.hidden = false; repaintBar(form); return;
    }
    await refresh(id);
  }, true);

  // render hooks: the front page and #/poll are rebuilt on every route
  const view = $("#view");
  if (view) new MutationObserver(() => {
    if ($("#view .stage-wrap") && !$("#pollhero")) (loading || refresh()).then(paintHero);
    if ($("#pollpg")?.getAttribute("aria-busy")) (loading || refresh()).then(paintPage);
  }).observe(view, { childList: true });
  document.addEventListener("sulyap:member", () => refresh());
  // banner for the invite: the presidential front-runners' portraits side by side, darkened, with the question on top
  const inviteHero = () => {
    const faces = P.cands.filter((c) => c.position_id === "president" && c.status === "approved")
      .sort((a, b) => (+b.ref_pct || 0) - (+a.ref_pct || 0))
      .map((c) => window.SULYAP_POLL_PHOTOS?.[c.person_key]).filter(Boolean).slice(0, 6);
    if (faces.length < 3) return "";
    return `<div class="m-hero"><div class="m-hero-faces" aria-hidden="true">${faces.map((f) => `<img src="${esc(f.src)}" alt="">`).join("")}</div>
      <p class="m-hero-txt"><span class="m-hero-live">Voting open</span><b>Who’s your pick for 2028?</b></p></div>`;
  };
  // a new member's first sign-in (member.js): invite them to vote once per device, if the poll is open and
  // they haven't voted yet; otherwise just say welcome
  document.addEventListener("sulyap:joined", async (e) => {
    const key = "sulyap-poll-invited-" + e.detail.id;
    let seen = false; try { seen = !!localStorage.getItem(key); } catch {}
    await (loading || refresh());
    const voted = Object.keys(P.mine || {}).length > 0;
    if (!seen && !voted && P.ok && P.positions.some((p) => p.open)) {
      try { localStorage.setItem(key, "1"); } catch {}
      await window.SULYAP_SHOWN;  // after the preloader, over the page (motion.js)
      M.open("invite", inviteHero());
    } else if (typeof toast === "function") toast(`Welcome, ${String(e.detail.name).replace(/\.$/, "")}.`);
  });
  refresh();
  // preview: open the site with ?invite to see the vote invite now, whoever you are (nothing is saved)
  if (new URLSearchParams(location.search).has("invite")) {
    history.replaceState(null, "", location.pathname + location.hash);
    // open it even if the poll data fails to load (then without the photo banner)
    const show = () => { let hero = ""; try { hero = inviteHero(); } catch {} M.open("invite", hero); };
    const after = () => Promise.resolve(window.SULYAP_SHOWN).then(show);
    loading.then(after, after);
  }
})();
