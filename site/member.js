// Sulyap membership: sign up with email (verified) or continue with Google / Facebook.
// Members keep saved stories and their theme on every device, and can post reader notes
// (an editor approves each note first). Voting will build on the same accounts.
(() => {
  if (!window.supabase) return;
  const sb = supabase.createClient("https://awtbdzniyopcwolvrmuc.supabase.co", "sb_publishable_UAGCHUEUOCW_uhdWoAvDUQ_qdUYzq_b", {
    auth: { flowType: "pkce", detectSessionInUrl: true, persistSession: true },
  });
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const HOME = location.protocol.startsWith("http") ? location.origin + "/" : null; // sign-in links need the live site
  let user = null, member = null, editor = false, waiting = 0;

  // ---------- header button ----------
  const ICON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg>';
  const btn = document.createElement("button");
  btn.className = "iconbtn acct"; btn.id = "acct"; btn.type = "button";
  const tools = $("header.top .tools");
  if (tools) tools.append(btn); // theme, saved, then the account
  const paintBtn = () => {
    btn.innerHTML = member ? `<span class="acct-av">${esc(member.display_name.trim()[0] || "S").toUpperCase()}</span>` : ICON;
    btn.setAttribute("aria-label", member ? `Your account, ${member.display_name}` : "Sign in or join Sulyap");
    btn.title = member ? member.display_name : "Sign in";
  };
  btn.onclick = () => open(member ? "account" : "signin");

  // ---------- dialog ----------
  const dlg = document.createElement("dialog");
  dlg.id = "mdlg"; dlg.setAttribute("aria-labelledby", "mdlg-h");
  document.body.appendChild(dlg);
  dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
  let mode = "signin", note = "", pendingEmail = "", checkHead = "Check your email", inbox = "";

  // After an email sign-up: a button that opens the reader's own mailbox, picked from the address's domain.
  // Unknown domains (work or school email) get no button, just the instructions.
  const MAILBOXES = [
    [/^(gmail|googlemail)\.com$/, "Gmail", (e) => `https://mail.google.com/mail/?authuser=${encodeURIComponent(e)}#search/in%3Aanywhere+newer_than%3A1d`],
    [/^(yahoo|ymail|rocketmail)\.[a-z.]+$/, "Yahoo Mail", () => "https://mail.yahoo.com/"],
    [/^(outlook|hotmail|live|msn)\.[a-z.]+$/, "Outlook", () => "https://outlook.live.com/mail/"],
    [/^(icloud|me|mac)\.com$/, "iCloud Mail", () => "https://www.icloud.com/mail"],
    [/^(proton\.me|protonmail\.com|pm\.me)$/, "Proton Mail", () => "https://mail.proton.me/"],
    [/^aol\.com$/, "AOL Mail", () => "https://mail.aol.com/"],
  ];
  const inboxBtn = (email) => {
    const domain = email.split("@")[1]?.toLowerCase() || "";
    const box = MAILBOXES.find(([re]) => re.test(domain));
    return box ? `<a class="act solid m-cta" href="${esc(box[2](email))}" target="_blank" rel="noopener">Open ${box[1]}</a>` : "";
  };

  const G = '<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3 0 5.8 1.1 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3 0 5.8 1.1 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';
  const F = '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="#1877F2" d="M24 12a12 12 0 1 0-13.9 11.9v-8.4H7.1V12h3V9.4c0-3 1.8-4.7 4.5-4.7 1.3 0 2.7.2 2.7.2v3h-1.5c-1.5 0-2 .9-2 1.9V12h3.4l-.5 3.5h-2.9v8.4A12 12 0 0 0 24 12z"/></svg>';
  // add "facebook" / "google" once that provider's app is set up and switched on in Supabase (Auth > Providers)
  const SSO = ["google"]; // add "facebook" once Meta approves the Sulyap app (Business verification, then Publish)
  const SSO_NAME = { google: "Google", facebook: "Facebook" }, SSO_ICON = { google: G, facebook: F };
  const ssoBtns = SSO.map((p) => `<button type="button" class="m-sso" data-sso="${p}">${SSO_ICON[p]}Continue with ${SSO_NAME[p]}</button>`).join("");
  const MAIL = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>';
  // Step 1 (when social sign-in is on): three buttons. "Continue with email" opens the form (step 2).
  let byEmail = false;
  const withForm = () => byEmail || !SSO.length;
  const choose = () => `<div class="m-social">${ssoBtns}<button type="button" class="m-sso" data-email>${MAIL}Continue with email</button>
      <p class="m-next">By continuing you agree to our <a href="/terms" target="_blank">Terms</a> and <a href="/privacy" target="_blank">Privacy Policy</a>. You must be 13 or older.</p></div>`;
  const otherWays = (verb) => SSO.length ? `<p class="m-alt"><button type="button" data-ways>← Other ways to ${verb}</button></p>` : "";
  const PERKS = "Save stories and keep your theme on every device, add reader notes, and vote when polls open.";

  const views = {
    // any page can show its own content in this popup: SULYAP_MEMBER.open("page", html), html carries the h2#mdlg-h
    page: () => note,
    signin: () => `<h2 id="mdlg-h">Sign in to Sulyap</h2><p class="m-sub">${PERKS}</p>${!withForm() ? `${choose()}
      <p class="m-alt"><span>New here? <button type="button" data-m="signup">Create an account</button></span></p>` : `
      <form class="m-form" data-f="signin" novalidate>
        <label>Email<input type="email" name="email" required autocomplete="email" value="${esc(pendingEmail)}"></label>
        <label>Password<input type="password" name="pw" required autocomplete="current-password"></label>
        <p class="m-err" hidden></p>
        <button class="act solid" type="submit">Sign in</button>
      </form>
      <p class="m-alt"><button type="button" data-m="forgot">Forgot password?</button><span>New here? <button type="button" data-m="signup">Create an account</button></span></p>${otherWays("sign in")}`}`,
    signup: () => `<h2 id="mdlg-h">Join Sulyap</h2><p class="m-sub">Free. ${PERKS}</p>${!withForm() ? `${choose()}
      <p class="m-alt"><span>Already a member? <button type="button" data-m="signin">Sign in</button></span></p>` : `
      <form class="m-form" data-f="signup" novalidate>
        <label>Your name<input name="name" required maxlength="60" autocomplete="name"><small>Shown on your notes as first name and last initial.</small></label>
        <label>Email<input type="email" name="email" required autocomplete="email" value="${esc(pendingEmail)}"></label>
        <label>Password<input type="password" name="pw" required minlength="8" autocomplete="new-password"><small>At least 8 characters.</small></label>
        <label class="m-check"><input type="checkbox" name="brief" checked><span><b>Send me the morning briefing</b><small>The day's top stories in your inbox after 6 AM. Free; unsubscribe anytime.</small></span></label>
        <p class="m-err" hidden></p>
        <button class="act solid" type="submit">Create account</button>
        <p class="m-next">By creating an account you agree to our <a href="/terms" target="_blank">Terms</a> and <a href="/privacy" target="_blank">Privacy Policy</a>. You must be 13 or older.</p>
        <p class="m-next"><b>Next:</b> we'll email you a link to confirm your account. If it isn't in your inbox within a minute, check <b>Spam</b> or <b>Promotions</b>.</p>
      </form>
      <p class="m-alt"><span>Already a member? <button type="button" data-m="signin">Sign in</button></span></p>${otherWays("join")}`}`,
    forgot: () => `<h2 id="mdlg-h">Reset your password</h2><p class="m-sub">We’ll email you a link to set a new one.</p>
      <form class="m-form" data-f="forgot" novalidate>
        <label>Email<input type="email" name="email" required autocomplete="email" value="${esc(pendingEmail)}"></label>
        <p class="m-err" hidden></p>
        <button class="act solid" type="submit">Send reset link</button>
      </form>
      <p class="m-alt"><button type="button" data-m="signin">Back to sign in</button></p>`,
    check: () => `<h2 id="mdlg-h">${checkHead}</h2><p class="m-sub">${note}</p>${inbox}
      <p class="m-alt"><button type="button" data-resend>Send the link again</button><button type="button" data-m="signin">Back to sign in</button></p>`,
    // shown once by poll.js right after a new member's first sign-in, if the poll is open and they haven't voted;
    // poll.js passes the photo banner (note) built from the presidential candidates
    invite: () => { const first = (member?.display_name || "").trim().split(" ")[0];
      return `${note}<h2 id="mdlg-h">Welcome to Sulyap${first ? `, ${esc(first)}` : ""}!</h2>
      <p class="m-sub">You’re in. Pick your President, Vice President and Senators in our 2028 reader poll. It takes a few seconds, and everyone sees the totals, never who voted for whom.</p>
      <a class="act solid m-cta" href="#/poll" data-close>Vote now</a>
      <p class="m-alt"><button type="button" data-close>Maybe later</button></p>`; },
    newpw: () => `<h2 id="mdlg-h">Set a new password</h2>
      <form class="m-form" data-f="newpw" novalidate>
        <label>New password<input type="password" name="pw" required minlength="8" autocomplete="new-password"><small>At least 8 characters.</small></label>
        <p class="m-err" hidden></p>
        <button class="act solid" type="submit">Save password</button>
      </form>`,
    account: () => `<h2 id="mdlg-h">Your account</h2><p class="m-sub">${esc(user?.email || "")}</p>
      <form class="m-form" data-f="rename" novalidate>
        <label>Name on your notes<input name="name" required maxlength="60" value="${esc(member?.display_name || "")}"></label>
        <p class="m-err" hidden></p>
        <button class="act" type="submit">Save name</button>
      </form>
      <ul class="m-list"><li>Saved stories and your theme follow you to every device.</li><li>Your notes appear after an editor reviews them.</li></ul>
      ${editor ? `<nav class="m-ed" aria-label="Editor tools"><p>For editors</p>
        <a href="/dashboard"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg><span>Dashboard<small>Visitors, sign-ups and the poll</small></span></a>
        <a href="/review"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h16v12H8l-4 4z"/><path d="M9 10l2 2 4-4"/></svg><span>Editor desk<small>${waiting ? "Waiting for your approval" : "Nothing waiting right now"}</small></span>${waiting ? `<b>${waiting}</b>` : ""}</a></nav>` : ""}
      <p class="m-alt"><a href="#/saved" data-close>Saved stories</a><button type="button" data-signout>Sign out</button></p>`,
  };

  function open(m, msg) {
    if (!dlg.open) byEmail = false; // a fresh open starts on the three buttons
    mode = m; if (msg !== undefined) note = msg;
    dlg.innerHTML = `<button class="m-x" type="button" aria-label="Close" data-close>×</button><div class="m-body">${views[m]()}</div>`;
    if (!dlg.open) dlg.showModal();
    const f = $("input", dlg) || $(".m-sso, .m-cta", dlg) || (mode === "page" && $(".m-x", dlg)); f && setTimeout(() => f.focus(), 30);
  }
  const fail = (form, text) => { const e = $(".m-err", form); e.textContent = text; e.hidden = false; };
  const busy = (form, on) => { const b = $("button[type=submit]", form); if (b) { b.disabled = on; b.classList.toggle("is-busy", on); } };
  const nice = (msg) => /invalid login/i.test(msg) ? "That email and password don’t match."
    : /not confirmed/i.test(msg) ? "Verify your email first: tap the link we sent you."
    : /already registered|already been registered/i.test(msg) ? "There’s already an account with this email. Sign in instead."
    : /rate limit|too many/i.test(msg) ? "Too many tries. Wait a few minutes and try again."
    : /password/i.test(msg) && /characters|short|weak/i.test(msg) ? "Use a longer password (at least 8 characters)."
    : msg || "Something went wrong. Try again.";
  const rememberPlace = () => { try { sessionStorage.setItem("sulyap-return", SULYAP_HERE() || "#/"); } catch {} };
  const needsLive = () => { if (!HOME) { alertBox("Sign-in works on the live site, not on a local file."); return true; } return false; };
  const alertBox = (t) => { if (typeof toast === "function") toast(t); };

  dlg.addEventListener("click", async (e) => {
    const t = e.target.closest("button,a"); if (!t) return;
    if (t.dataset.close !== undefined) { dlg.close(); return; }
    if (t.dataset.email !== undefined || t.dataset.ways !== undefined) { byEmail = t.dataset.email !== undefined; open(mode); return; }
    if (t.dataset.m) { const em = $("input[name=email]", dlg); if (em) pendingEmail = em.value; open(t.dataset.m); return; }
    if (t.dataset.sso) {
      if (needsLive()) return;
      rememberPlace();
      const { error } = await sb.auth.signInWithOAuth({ provider: t.dataset.sso, options: { redirectTo: HOME } });
      if (error) alertBox(/not enabled|unsupported provider/i.test(error.message) ? `${SSO_NAME[t.dataset.sso]} sign-in isn’t switched on yet.` : nice(error.message));
      return;
    }
    if (t.dataset.resend !== undefined) {
      const { error } = await sb.auth.resend({ type: "signup", email: pendingEmail, options: { emailRedirectTo: HOME || undefined } });
      alertBox(error ? nice(error.message) : "Sent. Check your inbox and spam folder.");
      return;
    }
    if (t.dataset.signout !== undefined) { await sb.auth.signOut(); dlg.close(); alertBox("Signed out."); }
  });

  dlg.addEventListener("submit", async (e) => {
    e.preventDefault(); e.stopPropagation();
    const form = e.target, d = Object.fromEntries(new FormData(form)), kind = form.dataset.f;
    const email = (d.email || "").trim(); pendingEmail = email || pendingEmail;
    if ((kind === "signup" || kind === "rename") && !(d.name || "").trim()) return fail(form, "Add your name.");
    if (d.email !== undefined && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(form, "Enter a valid email address.");
    if ((kind === "signup" || kind === "newpw") && (d.pw || "").length < 8) return fail(form, "Use a password of at least 8 characters.");
    if (kind === "signin" && !d.pw) return fail(form, "Enter your password.");
    busy(form, true);
    let error;
    if (kind === "signin") ({ error } = await sb.auth.signInWithPassword({ email, password: d.pw }));
    if (kind === "signup") {
      if (needsLive()) return busy(form, false);
      rememberPlace();
      const r = await sb.auth.signUp({ email, password: d.pw, options: { emailRedirectTo: HOME, data: { full_name: d.name.trim() } } });
      error = r.error;
      if (!error && d.brief) sb.from("subscribers").insert({ email }).then(() => {});  // briefing sends its own confirm link; a repeat address is ignored
      if (!error && !r.data.session) {
        busy(form, false);
        checkHead = "Confirm your email"; inbox = inboxBtn(email);
        return open("check", `You’re signed up. One last step: tap the link we sent to <b>${esc(email)}</b> to switch on your account. Then you can save stories, add reader notes and vote.</p><p class="m-sub">Not there after a minute? Check <b>Spam</b> or <b>Promotions</b>, and mark it "Not spam" so you don't miss the next one.${d.brief ? " Your morning briefing has its own confirm email, so tap that one too." : ""}`);
      }
    }
    if (kind === "forgot") {
      if (needsLive()) return busy(form, false);
      ({ error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: HOME }));
      if (!error) { busy(form, false); checkHead = "Check your email"; inbox = ""; return open("check", `If <b>${esc(email)}</b> has an account, a reset link is on its way.`); }
    }
    if (kind === "newpw") ({ error } = await sb.auth.updateUser({ password: d.pw }));
    if (kind === "rename") {
      ({ error } = await sb.from("members").update({ display_name: d.name.trim() }).eq("user_id", user.id));
      if (!error) member.display_name = d.name.trim();
    }
    busy(form, false);
    if (error) return fail(form, nice(error.message));
    if (kind === "signin" || kind === "newpw") dlg.close();
    if (kind === "rename") { paintBtn(); alertBox("Name saved."); paintNotes(); }
    if (kind === "newpw") alertBox("Password updated.");
  });

  // ---------- saved stories and theme follow the member ----------
  const local = { get: (k, d) => { try { const v = localStorage.getItem("sulyap-" + k); return v ? JSON.parse(v) : d; } catch { return d; } },
                  set: (k, v) => { try { localStorage.setItem("sulyap-" + k, JSON.stringify(v)); } catch {} } };
  let lastSaved = local.get("saved", []);
  async function syncIn() {
    // saved: the union of this device and the account
    const { data: rows } = await sb.from("member_saved").select("story_id").order("saved_at", { ascending: false });
    const server = (rows || []).map((r) => Number(r.story_id)), here = local.get("saved", []);
    const merged = [...new Set([...here, ...server])];
    const up = here.filter((id) => !server.includes(id));
    if (up.length) await sb.from("member_saved").upsert(up.map((story_id) => ({ story_id })), { ignoreDuplicates: true });
    local.set("saved", merged); lastSaved = merged;
    if (typeof badge === "function") badge();
    // theme and edition: the account's choice wins; a first sign-in keeps this device's choice
    const root = document.documentElement;
    if (member.theme || member.skin) {
      if (member.theme) { root.dataset.theme = member.theme; try { localStorage.setItem("sulyap-theme", member.theme); } catch {} }
      delete root.dataset.skin; // print edition retired
      if (typeof skinLbl === "function") skinLbl();
    } else pushPrefs();
    if (typeof route === "function") route();
  }
  function pushPrefs() {
    if (!member) return;
    const root = document.documentElement;
    const theme = root.dataset.theme || null, skin = root.dataset.skin === "print" ? "print" : "metal";
    member.theme = theme; member.skin = skin;
    sb.from("members").update({ theme, skin }).eq("user_id", user.id).then(() => {});
  }
  document.addEventListener("click", (e) => {
    if (!member) return;
    if (e.target.closest("#theme,#skin")) setTimeout(pushPrefs, 0);
    if (e.target.closest("[data-save],[data-clear]")) setTimeout(() => {
      const now = local.get("saved", []);
      const add = now.filter((id) => !lastSaved.includes(id)), del = lastSaved.filter((id) => !now.includes(id));
      lastSaved = now;
      if (add.length) sb.from("member_saved").upsert(add.map((story_id) => ({ story_id })), { ignoreDuplicates: true }).then(() => {});
      if (del.length) sb.from("member_saved").delete().in("story_id", del).then(() => {});
    }, 0);
  });

  // ---------- reader notes (Your say) ----------
  const ago = (t) => { const m = Math.max(0, Math.round((Date.now() - Date.parse(t)) / 6e4)); return m < 60 ? `${m} min ago` : m < 1440 ? `${Math.floor(m / 60)} hr ago` : `${Math.floor(m / 1440)} days ago`; };
  let paintId = 0;
  async function paintNotes() {
    const box = $("#rnotes"); if (!box) return;
    const id = Number(box.dataset.id), my = ++paintId;
    const { data } = await sb.from("reader_notes").select("id,name,body,status,created_at,user_id").eq("story_id", id).order("created_at", { ascending: false }).limit(50);
    if (my !== paintId || !box.isConnected) return;
    const notes = (data || []).filter((n) => n.status === "approved" || (user && n.user_id === user.id && n.status === "pending"));
    const shown = notes.filter((n) => n.status === "approved").length;
    const list = notes.map((n) => `<li class="${n.status === "pending" ? "is-pending" : ""}"><b>${esc(n.name)}</b><time>${ago(n.created_at)}</time>${n.status === "pending" ? `<span class="rn-wait">Awaiting review</span><button type="button" class="rn-del" data-del="${n.id}">Delete</button>` : ""}<p>${esc(n.body)}</p></li>`).join("");
    box.innerHTML = `<h3 class="notes-h">Reader notes${shown ? ` <span>(${shown})</span>` : ""}</h3>
      ${member ? `<form class="fld rn-form" data-story="${id}" novalidate>
          <label>Add a note<textarea name="t" maxlength="500" rows="3" placeholder="Add context, a correction or a question for other readers"></textarea></label>
          <p class="err" hidden></p>
          <small>Posting as <b>${esc(member.display_name)}</b>. Editors review every note before it appears.</small>
          <button class="act solid" type="submit">Post note</button>
        </form>`
      : `<div class="rn-join"><p>Members can add notes to stories. Editors review every note before it appears.</p><button type="button" class="act solid" data-join>Sign in or join to add a note</button></div>`}
      ${list ? `<ul class="notes">${list}</ul>` : shown ? "" : `<p class="rn-empty">No reader notes yet.</p>`}`;
  }
  document.addEventListener("click", async (e) => {
    if (e.target.closest("[data-join]")) { open("signin"); return; }
    const del = e.target.closest("[data-del]");
    if (del) { await sb.from("reader_notes").delete().eq("id", del.dataset.del); paintNotes(); }
  });
  document.addEventListener("submit", async (e) => {
    const form = e.target.closest(".rn-form"); if (!form) return;
    e.preventDefault(); e.stopPropagation(); // the page's own form handler stays out of it
    const body = (new FormData(form).get("t") || "").trim(), err = $(".err", form);
    if (body.length < 2) { err.textContent = "Write a note before posting."; err.hidden = false; return; }
    busy(form, true);
    const { error } = await sb.from("reader_notes").insert({ story_id: Number(form.dataset.story), name: member.display_name, body });
    busy(form, false);
    if (error) { err.textContent = /too many/i.test(error.message) ? "You’ve posted a lot this hour. Try again later." : /row-level|policy/i.test(error.message) ? "Verify your email before posting." : nice(error.message); err.hidden = false; return; }
    alertBox("Thanks. Your note will appear once an editor reviews it.");
    paintNotes();
  }, true);
  const view = $("#view");
  if (view) new MutationObserver(() => { if ($("#rnotes") && !$("#rnotes").childElementCount) paintNotes(); }).observe(view, { childList: true });

  // ---------- session ----------
  async function setUser(u) {
    user = u || null; member = null; editor = false;
    if (user) sb.rpc("is_editor").then(async ({ data }) => {
      editor = data === true; if (!editor) return;
      const c = (t, k, v) => sb.from(t).select("id", { count: "exact", head: true }).eq(k, v).then((r) => r.count || 0);
      const [a, b, j] = await Promise.all([c("stories", "status", "review"), c("reader_notes", "status", "pending"), c("job_posts", "status", "pending")]);
      waiting = a + b + j;
    });
    if (user) { const { data } = await sb.from("members").select("display_name,theme,skin,banned").eq("user_id", user.id).maybeSingle(); member = data || { display_name: (user.user_metadata?.full_name || user.email || "Reader").split(" ")[0] }; }
    paintBtn(); paintNotes();
    document.dispatchEvent(new Event("sulyap:member"));
  }
  // coming back from Facebook/Google with an error (cancelled, no email on the account, ...)
  {
    const q = new URLSearchParams(location.search + "&" + location.hash.replace(/^#\/?/, ""));
    const err = q.get("error"), desc = q.get("error_description") || "";
    if (err) {
      const who = /facebook/i.test(desc) ? "Facebook" : /google/i.test(desc) ? "Google" : "That";
      setTimeout(() => alertBox(
        err === "access_denied" || /cancel|denied/i.test(desc) ? "Sign-in was cancelled."
        : /email/i.test(desc) ? `${who === "That" ? "Your account" : who} didn’t share an email address with us. Add one there, or join with your email instead.`
        : `${who} sign-in didn’t work. Try again, or use your email instead.`), 300);
      let back = null; try { back = sessionStorage.getItem("sulyap-return"); sessionStorage.removeItem("sulyap-return"); } catch {}
      history.replaceState(null, "", "/" + (back || "#/"));
    }
  }
  sb.auth.onAuthStateChange((event, session) => {
    setTimeout(async () => {  // keep auth callbacks short (supabase-js guidance)
      const was = user?.id;
      await setUser(session?.user);
      if (event === "PASSWORD_RECOVERY") open("newpw");
      if (user && was !== user.id) {
        await syncIn();
        // back to the story the reader was on before the Google/Facebook/email link
        let back = null; try { back = sessionStorage.getItem("sulyap-return"); sessionStorage.removeItem("sulyap-return"); } catch {}
        if (location.search || back) history.replaceState(null, "", back ? "/" + back : location.pathname + location.hash);
        if (back && typeof route === "function") route();
        if (!was) {
          // an account made in the last week: poll.js may invite them to vote (and says welcome if it doesn't)
          // not keyed to the SIGNED_IN event: coming back from Google/an email link, supabase reports
          // INITIAL_SESSION first and SIGNED_IN second, and by then `was` is already this user, so the
          // invite never fired. Once per device is kept by the localStorage key below.
          const fresh = Date.now() - new Date(user.created_at) < 7 * 864e5, key = "sulyap-welcomed-" + user.id;
          let welcomed = true; try { welcomed = !!localStorage.getItem(key); localStorage.setItem(key, "1"); } catch {}
          if (fresh && !welcomed) document.dispatchEvent(new CustomEvent("sulyap:joined", { detail: { id: user.id, name: member.display_name } }));
          else if (back) alertBox(`Welcome, ${member.display_name.replace(/\.$/, "")}.`);
        }
      }
    }, 0);
  });
  paintBtn();
  window.SULYAP_MEMBER = { open, client: sb, get member() { return member; } };
})();
