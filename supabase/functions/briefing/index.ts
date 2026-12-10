// Sulyap morning briefing (Supabase Edge Function, Deno).
//   GET  ?confirm=TOKEN      -> confirms a sign-up (link in the confirmation email), shows a small page
//   GET  ?unsubscribe=TOKEN  -> removes the address, shows a small page
//   POST ?unsubscribe=TOKEN  -> one-click unsubscribe from mail apps (RFC 8058)
//   POST (cron, hourly)      -> sends pending confirmation emails; once per Manila day after 06:00,
//                               sends the briefing (stories published since the last one) to confirmed readers
// Does nothing until these secrets are set:
//   RESEND_API_KEY   from resend.com (free: 3,000 emails a month, 100 a day)
//   BRIEFING_FROM    e.g. "Sulyap <briefing@your-domain>"  (the domain must be verified in Resend)
//   SITE_URL         public site address, e.g. https://sulyap.pages.dev  (links in the email)

import { createClient } from "npm:@supabase/supabase-js@2";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});
const RESEND = Deno.env.get("RESEND_API_KEY") ?? "";
const FROM = Deno.env.get("BRIEFING_FROM") ?? "";
const SITE = (Deno.env.get("SITE_URL") ?? "").replace(/\/+$/, "");
const SELF = `${Deno.env.get("SUPABASE_URL")}/functions/v1/briefing`;

const SEND_HOUR_MNL = 6; // the briefing goes out on the first run after 06:00 Manila time
const MAX_STORIES = 8;
const CONFIRMS_PER_RUN = 50;
const CONFIRM_WINDOW_D = 7; // unconfirmed sign-ups older than this are never emailed

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const mnl = () => new Date(Date.now() + 8 * 3600_000); // read with getUTC* = Manila wall clock
const uuid = /^[0-9a-f-]{36}$/i;

// ---------------------------------------------------------------- email pieces

// Email-safe design: tables, inline styles, system fonts. Dark masthead, yellow star, topic tags.
const INK = "#14120e", MANGO = "#e8b23a", PAPER = "#f3f2ee", MUTED = "#6b6b6b", LINE = "#e6e4de";
const SANS = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const SERIF = "Georgia,'Times New Roman',serif";
const TOPIC: Record<string, [string, string]> = {
  nation: ["Nation", "#1f4fa3"], regions: ["Regions", "#0f7a5c"], business: ["Business", "#7a4bb3"],
  weather: ["Weather", "#0b7fa3"], sports: ["Sports", "#c2410c"], ent: ["Entertainment", "#be185d"],
  world: ["World", "#475569"], tech: ["Tech", "#0f766e"], opinion: ["Opinion", "#57534e"],
};
const tag = (topic?: string) => {
  const [label, c] = TOPIC[topic ?? ""] ?? ["News", "#475569"];
  return `<span style="display:inline-block;font:700 11px/1 ${SANS};letter-spacing:.08em;text-transform:uppercase;color:${c}">${label}</span>`;
};
const button = (href: string, label: string, dark = true) =>
  `<a href="${href}" style="display:inline-block;background:${dark ? INK : "#ffffff"};color:${dark ? "#ffffff" : INK};padding:13px 22px;border-radius:999px;text-decoration:none;white-space:nowrap;font:700 15px/1 ${SANS}">${label}</a>`;

const shell = (body: string, opts: { unsub?: string; pre?: string; kicker?: string } = {}) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light">
<title>Sulyap</title>
<style>@media (max-width:620px){.px{padding-left:22px!important;padding-right:22px!important}.h1{font-size:26px!important}.lead{font-size:24px!important}}</style>
</head><body style="margin:0;padding:0;background:${PAPER};-webkit-text-size-adjust:100%">
${opts.pre ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">${esc(opts.pre)}&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;</div>` : ""}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${PAPER}"><tr><td align="center" style="padding:24px 12px 40px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px">
<tr><td class="px" style="background:${INK};border-radius:20px 20px 0 0;padding:26px 32px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
    <td style="font:800 20px/1 ${SANS};letter-spacing:.14em;color:#ffffff">SULYAP<span style="color:${MANGO};font-size:16px;vertical-align:top;letter-spacing:0">&#10022;</span></td>
    <td align="right" style="font:700 11px/1 ${SANS};letter-spacing:.12em;text-transform:uppercase;color:#a8a49a">${opts.kicker ?? ""}</td>
  </tr></table>
</td></tr>
${body}
<tr><td class="px" style="padding:26px 32px 0;font:13px/1.6 ${SANS};color:${MUTED};text-align:center">
  Sulyap reads the Philippines' newsrooms and writes each story in a few lines, with links to everyone who reported it.<br>
  <a href="${SITE}/" style="color:${INK};font-weight:700;text-decoration:none">sulyap.co</a>${opts.unsub ? ` &nbsp;·&nbsp; <a href="${opts.unsub}" style="color:${MUTED}">Unsubscribe</a>` : ""}
</td></tr>
</table></td></tr></table></body></html>`;

function confirmMail(token: string) {
  const link = `${SELF}?confirm=${token}`;
  return {
    subject: "Confirm your Sulyap morning briefing",
    html: shell(`<tr><td class="px" style="background:#ffffff;border-radius:0 0 20px 20px;padding:36px 32px 34px">
  <p class="h1" style="margin:0;font:800 30px/1.15 ${SANS};letter-spacing:-.02em;color:${INK}">One tap and you're in.</p>
  <p style="margin:12px 0 26px;font:16px/1.6 ${SANS};color:#3a3a3a">Each morning after 6:00 you'll get the day's Philippine stories, a few lines each, with links to every newsroom that reported them.</p>
  ${button(link, "Confirm my email")}
  <p style="margin:26px 0 0;font:13px/1.5 ${SANS};color:${MUTED}">Didn't sign up? Ignore this email and you won't hear from us.</p>
</td></tr>`, { kicker: "Morning briefing", pre: "Confirm your email to start getting the Sulyap morning briefing." }),
    text: `Confirm your Sulyap morning briefing: ${link}\n\nIf you didn't sign up, ignore this email.`,
  };
}

type Story = { id: number; topic?: string; title: string; dek: string | null; facts?: string[] | null; outlets: { outlet: string }[] };

function briefingMail(stories: Story[], token: string, day: string) {
  const unsub = `${SELF}?unsubscribe=${token}`;
  const date = new Date(day + "T00:00:00Z").toLocaleDateString("en-PH", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
  const mins = Math.max(2, Math.round(stories.length * 0.5));
  const link = (s: Story) => `${SITE}/#/story/${s.id}`;
  const outlets = (s: Story) => new Set((s.outlets ?? []).map((o) => o.outlet)).size;
  const [lead, ...rest] = stories;
  const facts = (lead.facts ?? []).filter(Boolean).slice(0, 3);

  const hero = `<tr><td class="px" style="background:${INK};padding:6px 32px 34px">
  <p style="margin:0;font:600 15px/1.4 ${SANS};color:${MANGO}">Magandang umaga.</p>
  <p class="h1" style="margin:8px 0 0;font:800 34px/1.1 ${SANS};letter-spacing:-.02em;color:#ffffff">${esc(date)}</p>
  <p style="margin:10px 0 0;font:14px/1.4 ${SANS};color:#a8a49a">${stories.length} ${stories.length === 1 ? "story" : "stories"} &nbsp;·&nbsp; ${mins}-minute read</p>
</td></tr>`;

  const leadCard = `<tr><td class="px" style="background:#ffffff;padding:32px 32px 30px;border-bottom:1px solid ${LINE}">
  <p style="margin:0 0 12px"><span style="display:inline-block;background:${MANGO};color:${INK};font:800 11px/1 ${SANS};letter-spacing:.08em;text-transform:uppercase;padding:6px 9px;border-radius:6px">Top story</span>&nbsp;&nbsp;${tag(lead.topic)}</p>
  <a href="${link(lead)}" class="lead" style="display:block;color:${INK};text-decoration:none;font:800 28px/1.2 ${SANS};letter-spacing:-.015em">${esc(lead.title)}</a>
  ${lead.dek ? `<p style="margin:12px 0 0;font:17px/1.55 ${SERIF};color:#333333">${esc(lead.dek)}</p>` : ""}
  ${facts.length ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:20px 0 0;background:${PAPER};border-radius:14px"><tr><td style="padding:16px 18px 6px">
    <p style="margin:0 0 8px;font:800 11px/1 ${SANS};letter-spacing:.1em;text-transform:uppercase;color:${MUTED}">What to know</p>
    ${facts.map((f) => `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 10px"><tr><td valign="top" style="padding:7px 10px 0 0"><div style="width:7px;height:7px;border-radius:2px;background:${MANGO}"></div></td><td style="font:15px/1.5 ${SANS};color:#2b2b2b">${esc(f)}</td></tr></table>`).join("")}
  </td></tr></table>` : ""}
  <table role="presentation" cellpadding="0" cellspacing="0" style="margin:22px 0 0"><tr>
    <td>${button(link(lead), "Read the brief &rarr;")}</td>
    <td style="padding-left:14px;font:13px/1.4 ${SANS};color:${MUTED}">Reported by ${outlets(lead)} ${outlets(lead) === 1 ? "newsroom" : "newsrooms"}</td>
  </tr></table>
</td></tr>`;

  const list = rest.length ? `<tr><td class="px" style="background:#ffffff;padding:26px 32px 8px">
  <p style="margin:0 0 4px;font:800 12px/1 ${SANS};letter-spacing:.12em;text-transform:uppercase;color:${MUTED}">Also today</p>
</td></tr>
${rest.map((s, i) => `<tr><td class="px" style="background:#ffffff;padding:0 32px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:${i ? `1px solid ${LINE}` : "0"}"><tr>
    <td valign="top" width="44" style="padding:20px 0 20px;font:800 22px/1 ${SANS};color:${MANGO}">${String(i + 2).padStart(2, "0")}</td>
    <td valign="top" style="padding:18px 0 20px">
      ${tag(s.topic)}
      <a href="${link(s)}" style="display:block;margin-top:6px;color:${INK};text-decoration:none;font:700 18px/1.3 ${SANS};letter-spacing:-.01em">${esc(s.title)}</a>
      ${s.dek ? `<p style="margin:6px 0 0;font:15px/1.5 ${SANS};color:#4a4a4a">${esc(s.dek)}</p>` : ""}
      <p style="margin:8px 0 0;font:13px/1 ${SANS}"><a href="${link(s)}" style="color:${INK};font-weight:700;text-decoration:none">Read &rarr;</a><span style="color:${MUTED}">&nbsp;&nbsp;${outlets(s)} ${outlets(s) === 1 ? "source" : "sources"}</span></p>
    </td></tr></table>
</td></tr>`).join("")}
<tr><td style="background:#ffffff;height:12px;line-height:12px;font-size:0">&nbsp;</td></tr>` : "";

  const cta = `<tr><td class="px" style="background:${MANGO};border-radius:0 0 20px 20px;padding:28px 32px;text-align:center">
  <p style="margin:0 0 14px;font:800 20px/1.25 ${SANS};letter-spacing:-.01em;color:${INK}">There's more on today's front page.</p>
  ${button(`${SITE}/`, "Open Sulyap")}
</td></tr>`;

  return {
    subject: `${lead.title}, and ${rest.length} more this morning`,
    html: shell(hero + leadCard + list + cta, { unsub, kicker: "Morning briefing", pre: lead.dek ?? lead.title }),
    text: `Sulyap morning briefing, ${date}\n\n` + stories.map((s, i) => `${i + 1}. ${s.title}\n${s.dek ?? ""}\n${link(s)}`).join("\n\n") +
      `\n\nOpen Sulyap: ${SITE}/\nUnsubscribe: ${unsub}`,
    headers: { "List-Unsubscribe": `<${unsub}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
  };
}

// Resend batch API: up to 100 emails per call. Returns how many were accepted.
async function sendBatch(mails: Record<string, unknown>[]): Promise<number> {
  let ok = 0;
  for (let i = 0; i < mails.length; i += 100) {
    const chunk = mails.slice(i, i + 100).map((m) => ({ from: FROM, ...m }));
    const r = await fetch("https://api.resend.com/emails/batch", {
      method: "POST",
      headers: { Authorization: `Bearer ${RESEND}`, "Content-Type": "application/json" },
      body: JSON.stringify(chunk),
    });
    if (r.ok) ok += chunk.length;
    else console.error("resend", r.status, await r.text());
  }
  return ok;
}

// ---------------------------------------------------------------- jobs

async function sendConfirmations() {
  const since = new Date(Date.now() - CONFIRM_WINDOW_D * 86400_000).toISOString();
  const { data: subs, error } = await db.from("subscribers").select("id,email,token")
    .eq("confirmed", false).is("confirm_sent_at", null).gte("created_at", since).limit(CONFIRMS_PER_RUN);
  if (error) throw error;
  if (!subs?.length) return 0;
  // mark first, so an overlapping run can't email the same person twice
  await db.from("subscribers").update({ confirm_sent_at: new Date().toISOString() }).in("id", subs.map((s) => s.id));
  return sendBatch(subs.map((s) => ({ to: s.email, ...confirmMail(s.token) })));
}

async function sendBriefing() {
  const now = mnl();
  if (now.getUTCHours() < SEND_HOUR_MNL) return { skipped: "before 06:00 Manila" };
  const day = now.toISOString().slice(0, 10);
  const { data: last } = await db.from("briefing_log").select("at").gt("stories", 0).order("day", { ascending: false }).limit(1).maybeSingle();
  // claim today (primary key): a second run the same day stops here
  const { error: claim } = await db.from("briefing_log").insert({ day });
  if (claim) return { skipped: "already sent today" };

  const since = last?.at ?? new Date(Date.now() - 86400_000).toISOString();
  const { data: stories, error } = await db.from("public_stories").select("id,topic,title,dek,facts,outlets")
    .gt("published_at", since).order("published_at", { ascending: false }).limit(MAX_STORIES);
  if (error) throw error;
  if (!stories?.length) return { skipped: "no new stories" };

  const { data: subs } = await db.from("subscribers").select("id,email,token").eq("confirmed", true);
  const mails = (subs ?? []).map((s) => ({ to: s.email, ...briefingMail(stories as Story[], s.token, day) }));
  const sent = await sendBatch(mails);
  await db.from("briefing_log").update({ stories: stories.length, sent, failed: mails.length - sent, at: new Date().toISOString() }).eq("day", day);
  if (sent) await db.from("subscribers").update({ last_sent_at: new Date().toISOString() }).eq("confirmed", true);
  return { day, stories: stories.length, sent, failed: mails.length - sent };
}

// ---------------------------------------------------------------- pages

const page = (title: string, msg: string, status = 200) =>
  new Response(shell(`<tr><td class="px" style="background:#ffffff;border-radius:0 0 20px 20px;padding:36px 32px 34px">
  <p class="h1" style="margin:0;font:800 30px/1.15 ${SANS};letter-spacing:-.02em;color:${INK}">${esc(title)}</p>
  <p style="margin:12px 0 24px;font:16px/1.6 ${SANS};color:#3a3a3a">${msg}</p>${SITE ? button(`${SITE}/`, "Go to Sulyap") : ""}</td></tr>`),
    { status, headers: { "Content-Type": "text/html; charset=utf-8" } });

Deno.serve(async (req) => {
  const q = new URL(req.url).searchParams;
  const confirm = q.get("confirm"), unsub = q.get("unsubscribe");
  try {
    if (confirm) {
      if (!uuid.test(confirm)) return page("Link not recognised", "This confirmation link is incomplete.", 400);
      const { data } = await db.from("subscribers").update({ confirmed: true, confirmed_at: new Date().toISOString() })
        .eq("token", confirm).select("id");
      return data?.length
        ? page("You're subscribed", "The Sulyap briefing arrives each morning after 6:00.")
        : page("Link not recognised", "This address may have been removed. Sign up again on the site.", 404);
    }
    if (unsub) {
      if (uuid.test(unsub)) await db.from("subscribers").delete().eq("token", unsub);
      return req.method === "POST"
        ? new Response("ok")
        : page("Unsubscribed", "You won't get the Sulyap briefing any more. Your address has been deleted.");
    }
    if (req.method !== "POST") return new Response("POST only", { status: 405 });
    if (!RESEND || !FROM || !SITE) return Response.json({ skipped: "not configured: set RESEND_API_KEY, BRIEFING_FROM, SITE_URL" });
    return Response.json({ confirmations: await sendConfirmations(), briefing: await sendBriefing() });
  } catch (e) {
    console.error(e);
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
});
