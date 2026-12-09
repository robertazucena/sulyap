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

const shell = (body: string, unsub?: string) => `<!doctype html><html><body style="margin:0;background:#f4f1ea">
<div style="max-width:560px;margin:0 auto;padding:32px 24px;font:16px/1.55 Georgia,serif;color:#1c1a17">
<p style="margin:0 0 24px;font:700 22px/1 Georgia,serif;letter-spacing:-.02em">Sulyap</p>
${body}
<p style="margin:32px 0 0;padding-top:16px;border-top:1px solid #d8d2c4;font:13px/1.5 Arial,sans-serif;color:#6b655a">
Sulyap writes short briefs and links to the newsrooms that reported each story.${unsub ? ` <a href="${unsub}" style="color:#6b655a">Unsubscribe</a>.` : ""}</p>
</div></body></html>`;

function confirmMail(token: string) {
  const link = `${SELF}?confirm=${token}`;
  return {
    subject: "Confirm your Sulyap briefing",
    html: shell(`<p>Tap below to get the Sulyap morning briefing: the day's Philippine stories in a few lines each.</p>
<p style="margin:24px 0"><a href="${link}" style="background:#1c1a17;color:#f4f1ea;padding:12px 20px;text-decoration:none;font:600 15px Arial,sans-serif">Confirm my email</a></p>
<p style="font-size:14px;color:#6b655a">If you didn't sign up, ignore this email and you won't hear from us.</p>`),
    text: `Confirm your Sulyap morning briefing: ${link}\n\nIf you didn't sign up, ignore this email.`,
  };
}

type Story = { id: number; title: string; dek: string | null; outlets: { outlet: string }[] };

function briefingMail(stories: Story[], token: string, day: string) {
  const unsub = `${SELF}?unsubscribe=${token}`;
  const date = new Date(day + "T00:00:00Z").toLocaleDateString("en-PH", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
  const items = stories.map((s) => {
    const link = `${SITE}/#/story/${s.id}`;
    const n = new Set((s.outlets ?? []).map((o) => o.outlet)).size;
    return `<div style="margin:0 0 22px">
<a href="${link}" style="color:#1c1a17;text-decoration:none;font:700 19px/1.3 Georgia,serif">${esc(s.title)}</a>
${s.dek ? `<p style="margin:6px 0 0">${esc(s.dek)}</p>` : ""}
<p style="margin:6px 0 0;font:13px Arial,sans-serif;color:#6b655a">${n} ${n === 1 ? "source" : "sources"} · <a href="${link}" style="color:#6b655a">Read the brief</a></p></div>`;
  }).join("");
  return {
    subject: `Sulyap briefing: ${stories[0].title}`,
    html: shell(`<p style="margin:0 0 24px;font:13px Arial,sans-serif;color:#6b655a">${esc(date)} · ${stories.length} ${stories.length === 1 ? "story" : "stories"}</p>${items}`, unsub),
    text: `Sulyap briefing, ${date}\n\n` + stories.map((s) => `${s.title}\n${s.dek ?? ""}\n${SITE}/#/story/${s.id}`).join("\n\n") +
      `\n\nUnsubscribe: ${unsub}`,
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
  const { data: stories, error } = await db.from("public_stories").select("id,title,dek,outlets")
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
  new Response(shell(`<h1 style="font:700 26px/1.2 Georgia,serif;margin:0 0 12px">${esc(title)}</h1><p>${msg}</p>` +
    (SITE ? `<p><a href="${SITE}/" style="color:#1c1a17">Go to Sulyap</a></p>` : "")),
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
