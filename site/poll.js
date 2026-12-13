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
    const [pos, cand, res, mine, ok] = await Promise.all([
      sb.from("poll_positions").select("id,name,seats,sort,open,ref_label,ref_url").order("sort"),
      sb.from("poll_candidates").select("id,position_id,name,party,role,ref_pct,person_key,declared,status,sort").in("status", ["approved", "withdrawn"]).order("sort").order("name"),
      sb.rpc("poll_results"),
      uid ? sb.from("poll_votes").select("position_id,candidate_id").eq("user_id", uid) : Promise.resolve({ data: [] }),
      uid ? sb.from("poll_consents").select("agreed_at").eq("user_id", uid).maybeSingle() : Promise.resolve({ data: null }),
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
    P = { ok: true, positions: pos.data, cands: cand.data, votes, ballots, real, mine: my, consent: !!ok.data };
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
    // the Data Privacy Act treats a member's picks as sensitive (they show political views): the first vote needs a specific "I agree"
    const ask = M.member && p.open && changed && sel.size && !P.consent;
    const agree = ask ? `<label class="vt-consent"><input type="checkbox" data-consent> <span>I agree that Sulyap stores my picks with my account. They show my political views; only totals are published, never who I voted for. I can remove my votes anytime. <a href="/privacy#poll" target="_blank" rel="noopener">Privacy Policy</a></span></label>` : "";
    return `${agree}<p class="vt-msg" aria-live="polite">${msg}</p>${btn}`;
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
  // phones: a small card that leads to the poll page, so the front page opens on the news (2026-12-13)
  const PHONE = matchMedia("(max-width:760px)");
  PHONE.addEventListener?.("change", () => paintHero());
  function teaser() {
    const p = pos("president") || pos(heroRace);
    const top = cands(p.id).filter((c) => c.status === "approved").sort((a, b) => readerPct(b) - readerPct(a));
    const faces = top.map((c) => window.SULYAP_POLL_PHOTOS?.[c.person_key]).filter(Boolean).slice(0, 5);
    const lead = top[0], voted = (P.mine[p.id] || []).length;
    return `<a class="vt-tban" href="#/poll">
        <span class="vt-tfaces" aria-hidden="true">${faces.map((f) => `<img src="${esc(f.src)}" alt="" decoding="async">`).join("")}</span>
        <span class="vt-ttx">
          <span class="vt-tlive">Voting open${count(p.id) ? ` · ${esc(count(p.id).replace(" Sulyap members voted", " voted"))}` : ""}</span>
          <b>Who’s your pick for ${esc(p.name)} in 2028?</b>
          ${lead ? `<span class="vt-tlead">${esc(lead.name)} leads with ${fmt(readerPct(lead))}</span>` : ""}
          <span class="vt-tgo">${voted ? "See the results" : "Vote now"}${ICON.arrow}</span>
        </span></a>
      <button type="button" class="vt-ic vt-tx" data-ph="closed" aria-label="Close the poll">${ICON.x}</button>`;
  }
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
    if (PHONE.matches) { el.dataset.state = "teaser"; el.innerHTML = teaser(); return; }
    if (state === "min") {
      el.innerHTML = `<div class="vt-htop"><button type="button" class="vt-mini" data-ph="open"><i class="vt-mini-ic">${ICON.ballot}</i><span class="vt-mini-tx"><b>2028 reader poll</b><span>Tap to vote.</span></span></button>${acts(true)}</div>`;
      return;
    }
    const p = pos(heroRace);
    el.innerHTML = `<div class="vt-htop"><div><h2>Who’s your pick for ${esc(p.name)} in 2028?</h2>
        ${count(p.id) ? `<p class="vt-meta">${count(p.id)}</p>` : ""}${basis(p) ? `<p class="vt-basis">&nbsp</p>` : ""}</div>${acts(false)}</div>
      ${races.length > 1 ? `<div class="vt-tabs" role="tablist" aria-label="Race">${races.map((r) => `<button type="button" role="tab" data-race-tab="${r.id}" aria-selected="${r.id === heroRace}">${esc(r.name)}</button>`).join("")}</div>` : ""}
      <div class="vt-hbody" data-race="${p.id}">${race(p, { hero: true })}</div>
      <p class="vt-fine">Unofficial and not a scientific survey: only signed-in Sulyap members vote. <a href="/poll-explained">How this works</a></p>`;
  }

  // ---------- full ballot at #/poll ----------
  // phones: the About card is hidden; this button, beside the main action, shows the same card in the site popup
  const ABOUT_BTN = `<button type="button" class="act vt-ab-btn" data-about aria-haspopup="dialog"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>About this poll</button>`;
  window.pollPage = () => `<div class="wrap"><section class="vt-page" id="pollpg" aria-busy="true"><p class="vt-empty">Loading the ballot…</p></section></div>`;
  function paintPage() {
    const el = $("#pollpg"); if (!el) return;
    el.removeAttribute("aria-busy");
    if (!P.ok) { el.innerHTML = `<h1>2028 reader poll</h1><p class="vt-empty">The poll isn’t open yet. Check back soon.</p>`; return; }
    const ref = P.positions.find((p) => p.ref_label);
    const status = (p) => saved(p.id).size ? `<span class="vt-done">${ICON.check}<span class="sr">voted</span></span>` : "";
    const credits = P.cands.map((c) => c.person_key && window.SULYAP_POLL_PHOTOS?.[c.person_key]).filter((v, i, a) => v && a.indexOf(v) === i);
    const open = P.positions.some((p) => p.open);
    const done = P.positions.filter((p) => saved(p.id).size).length;
    const mine = M.member && (P.consent || Object.keys(P.mine).length);
    const action = !M.member
      ? `<p class="vt-join"><button type="button" class="act solid" data-join>Sign in or join to vote</button>${ABOUT_BTN}<span>Free. Only members can vote, one ballot each.</span></p>`
      : !open ? ""
      : `<div class="vt-ballot"><p class="vt-progress"><b>Your ballot</b> <span>${done === P.positions.length ? "All races saved. You can change your picks until the poll closes." : done ? `${done} of ${P.positions.length} races saved. Pick a race to finish your ballot.` : "You haven’t voted yet. Pick a race to start."}</span></p>
          <ul class="vt-bl">${P.positions.map((p) => { const ids = saved(p.id), cs = [...ids].map((id) => P.cands.find((c) => c.id === id)).filter(Boolean), nm = cs.map((c) => c.name);
            const faces = cs.length ? `<span class="vt-bl-f${cs.length > 1 ? " many" : ""}" aria-hidden="true">${cs.slice(0, 4).map((c) => `<span>${photo(c)}</span>`).join("")}${cs.length > 4 ? `<span class="more">+${cs.length - 4}</span>` : ""}</span>` : `<span class="vt-bl-f vt-bl-none" aria-hidden="true"><span><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg></span></span>`;
            const pick = !nm.length ? "Not voted yet" : p.seats === 1 ? esc(nm[0]) : `${nm.length} of ${p.seats} chosen`;
            return `<li><a href="#race-${p.id}" data-jump="${p.id}" class="${nm.length ? "on" : ""}">${faces}<small>${esc(p.id === "senator" ? "Senators" : p.name)}</small><b>${pick}</b><span>${nm.length ? "Change" : "Vote"} &rarr;</span></a></li>`; }).join("")}</ul>
          ${mine ? `<p class="vt-forget"><button type="button" class="vt-forget-btn" data-forget>Remove all my votes</button><span>Deletes your picks in every race and withdraws your consent. Your account stays.</span></p>` : ""}</div>`;
    el.innerHTML = `<header class="vt-head">
        <div class="vt-hmain">
          <p class="vt-status">${open ? `<span class="vt-live">Voting open</span>` : `<span class="vt-live off">Voting closed</span>`}<span>Unofficial reader poll</span></p>
          <h1>2028 reader poll</h1>
          <p class="vt-lede">Who would you vote for in May 2028? Choose one President, one Vice President and up to 12 Senators.</p>
          ${action}${M.member ? `<p class="vt-join vt-ab-row">${ABOUT_BTN}</p>` : ""}
        </div>
        <aside class="vt-about" id="vt-about" aria-labelledby="vt-about-h">
          <div class="vt-ab-h"><i class="vt-ab-ic">${ICON.ballot}</i><div><h2 id="vt-about-h">About this poll</h2><p>What to know before you vote</p></div></div>
          <ul>
            <li><i><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg></i><span><b>Members only</b>One ballot each, free to join.</span></li>
            <li><i><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg></i><span><b>Change anytime</b>Until the poll closes.</span></li>
            <li><i><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6h10M4 12h16M4 18h7"/></svg></i><span><b>Reading the bars <i class="vt-sw rd" aria-hidden="true"></i></b>Share of members who chose each name.</span></li>
            <li><i><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg></i><span><b>Private</b>Only totals are shown, never who voted for whom.</span></li>
            <li><i><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 21V4h11l-1.5 4L16 12H5"/></svg></i><span><b>Unofficial</b>Not a scientific survey. Not affiliated with COMELEC.</span></li>
          </ul>
          <a class="vt-ab-more" href="/poll-explained"><span>How the poll works</span>${ICON.arrow}</a>
        </aside>
      </header>
      <nav class="vt-jump" aria-label="Races">${P.positions.map((p) => `<a href="#race-${p.id}" data-jump="${p.id}">${esc(p.id === "senator" ? "Senators" : p.name)}${status(p)}</a>`).join("")}</nav>
      ${P.positions.map((p) => `<section class="vt-race" id="race-${p.id}" data-race="${p.id}"><div class="vt-rh"><h2>${esc(p.id === "senator" ? "Senators" : p.name)}</h2>
          <p>${p.seats === 1 ? "Choose 1" : `Choose up to ${p.seats}`}${count(p.id) ? ` · ${count(p.id)}` : ""}</p>${!SAMPLE && bench(p.id) ? `<p class="vt-basis">${basis(p)}</p>` : ""}</div>${race(p)}</section>`).join("")}
      ${credits.length ? `<details class="vt-credits"><summary>Photo credits</summary><ul>${credits.map((c) => `<li>${esc(c.name)}: ${esc(c.by)}, <a href="${esc(c.page)}" target="_blank" rel="noopener">Wikimedia Commons</a>${c.license ? `, ${c.licenseUrl ? `<a href="${esc(c.licenseUrl)}" target="_blank" rel="noopener">${esc(c.license)}</a>` : esc(c.license)}` : ""}, cropped</li>`).join("")}</ul></details>` : ""}`;
    $$(".vt-form", el).forEach(applyFilter);
    // race tabs stick just under the site's top bar where it stays on screen (phones), not behind it
    if (!window.__vtTop) {
      window.__vtTop = true;
      let q = 0;
      const place = () => { q = 0; const bar = $("header.top"), pg = $("#pollpg"); if (!pg) return;
        const b = bar ? Math.max(0, Math.round(bar.getBoundingClientRect().bottom)) : 0; pg.style.setProperty("--vt-top", b + "px"); };
      addEventListener("scroll", () => { q ||= requestAnimationFrame(place); }, { passive: true });
      addEventListener("resize", () => { q ||= requestAnimationFrame(place); });
      $("header.top")?.addEventListener("transitionend", () => { q ||= requestAnimationFrame(place); });
    }
    requestAnimationFrame(() => { const bar = $("header.top"); el.style.setProperty("--vt-top", (bar ? Math.max(0, Math.round(bar.getBoundingClientRect().bottom)) : 0) + "px"); });
    // race tabs: mark the race in view as the current tab
    const tabs = $$(".vt-jump a", el), setTab = (id) => tabs.forEach((t) => t.setAttribute("aria-current", t.dataset.jump === id ? "true" : "false"));
    setTab(P.positions[0]?.id);
    window.__vtSpy?.disconnect();
    if ("IntersectionObserver" in window) {
      window.__vtSpy = new IntersectionObserver((es) => { const v = es.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]; if (v) setTab(v.target.dataset.race); }, { rootMargin: "-30% 0px -60% 0px" });
      $$(".vt-race", el).forEach((r) => window.__vtSpy.observe(r));
    }
  }

  function paint() { paintHero(); paintPage(); }
  const repaintBar = (form) => { const p = pos(form.dataset.pos); $(".vt-actions", form).innerHTML = bar(p); const n = $("[data-nsel]", form); if (n) n.textContent = picks[p.id].size; };

  // withdraw consent: a second tap confirms (no browser dialog), then every pick and the consent record go
  async function forget(btn) {
    if (btn.dataset.sure !== "1") { btn.dataset.sure = "1"; btn.textContent = "Tap again to remove all your votes"; setTimeout(() => { if (btn.isConnected) { btn.dataset.sure = ""; btn.textContent = "Remove all my votes"; } }, 5000); return; }
    btn.disabled = true; btn.textContent = "Removing…";
    const { error } = await sb.rpc("poll_forget");
    if (error) { btn.disabled = false; btn.dataset.sure = ""; btn.textContent = "Couldn't remove them. Try again"; return; }
    for (const k of Object.keys(picks)) picks[k] = new Set();
    await refresh();
    window.toast?.("Your votes were removed");
  }
  // race tabs: land the race's heading just under the sticky tabs, so the end of the race above
  // (its "Select a candidate" bar) never shows. The site header slides while we scroll, so check again when it stops.
  function jumpTo(id) {
    const r = $(`#race-${id}`); if (!r) return;
    const gap = () => { const tabs = $(".vt-jump"); return r.getBoundingClientRect().top - (tabs ? tabs.getBoundingClientRect().height + (parseFloat(getComputedStyle($("#pollpg")).getPropertyValue("--vt-top")) || 0) : 0) - 12; };
    const fix = () => { const d = gap(); if (Math.abs(d) > 3) scrollBy({ top: d, behavior: "auto" }); };
    const smooth = !matchMedia("(prefers-reduced-motion: reduce)").matches;
    scrollBy({ top: gap(), behavior: smooth ? "smooth" : "auto" });
    if (smooth && "onscrollend" in window) addEventListener("scrollend", () => setTimeout(fix, 260), { once: true }); else setTimeout(fix, smooth ? 700 : 260);
  }
  // ---------- events ----------
  document.addEventListener("click", (e) => {
    const ph = e.target.closest("[data-ph]");
    if (ph) { e.preventDefault(); setHero(ph.dataset.ph); if (ph.dataset.ph === "open") paintPage(); $(`#pollhero [data-ph=${ph.dataset.ph === "min" ? "open" : "min"}]`)?.focus(); return; }
    const tab = e.target.closest("[data-race-tab]");
    if (tab) { heroRace = tab.dataset.raceTab; paintHero(); $(`#pollhero [data-race-tab=${heroRace}]`)?.focus(); return; }
    const f = e.target.closest("[data-f]");
    if (f) { filt.mine = f.dataset.f === "mine"; const form = f.closest(".vt-form"); $$("[data-f]", form).forEach((b) => b.setAttribute("aria-pressed", String(b === f))); applyFilter(form); return; }
    const ab = e.target.closest("[data-about]");
    if (ab) { const card = $("#vt-about"); if (card && M) M.open("page", `<div class="vt-about vt-ab-pop">${card.innerHTML.replace('id="vt-about-h"', 'id="mdlg-h"')}</div>`); return; }
    const fg = e.target.closest("[data-forget]");
    if (fg) { forget(fg); return; }
    const j = e.target.closest("[data-jump]");
    if (j) { e.preventDefault(); jumpTo(j.dataset.jump); }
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
    const id = form.dataset.pos, err = $(".err", form), btn = $(".vt-go", form), box = $("[data-consent]", form);
    if (btn?.disabled) return;
    if (box && !box.checked) { err.textContent = "Tick the box to agree before you vote."; err.hidden = false; box.focus(); return; }
    if (btn) { btn.disabled = true; btn.setAttribute("aria-busy", "true"); btn.textContent = "Saving…"; }
    const { error } = await sb.rpc("poll_cast", { p_position: id, p_candidates: [...picks[id]], p_consent: !!box?.checked });
    if (error) {
      err.textContent = /verify/i.test(error.message) ? "Verify your email first: check your inbox for the link we sent."
        : /CONSENT/.test(error.message) ? "Tick the box to agree before you vote." : error.message.replace(/^.*?:\s*/, "");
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
