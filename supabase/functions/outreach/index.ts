// One-time outreach (2026-12-16): asks six government press offices for permission to use their official photos
// with credit. Sends only the fixed emails below, from editor@sulyap.co (replies come back to editor@, which forwards
// to the editors' inbox). Guarded by the OUTREACH_TOKEN secret; deployed for the send and then deleted.
//   POST ?to=test  -> one copy (the Supreme Court version) to editor@sulyap.co
//   POST ?to=all   -> the six emails, one at a time
const RESEND = Deno.env.get("RESEND_API_KEY") ?? "";
const TOKEN = Deno.env.get("OUTREACH_TOKEN") ?? "";
const FROM = "The Sulyap Editors <editor@sulyap.co>";
const SUBJECT = "Request to use official photos with credit: Sulyap (sulyap.co)";

type Office = { to: string; name: string; about: string; credit: string; extra?: string };
const OFFICES: Office[] = [
  { to: "piocommsoffice.sc@judiciary.gov.ph", name: "Supreme Court Communications Office", about: "the Supreme Court", credit: "Photo: Supreme Court" },
  { to: "afppublicaffairs@afp.mil.ph", name: "AFP Public Affairs Office", about: "the Armed Forces of the Philippines", credit: "Photo: AFP PAO" },
  { to: "presidentialcoverage@pco.gov.ph", name: "Presidential Communications Office", about: "the President and the Executive", credit: "Photo: PCO" },
  { to: "info@pna.gov.ph", name: "Philippine News Agency", about: "government news", credit: "Photo: PNA",
    extra: "We understand from your terms of use that reuse needs NIB-PNA's written consent, and we would be glad to follow your process." },
  { to: "cgpao@coastguard.gov.ph", name: "Coast Guard Public Affairs Service", about: "the Philippine Coast Guard", credit: "Photo: PCG" },
  { to: "ipad@house.gov.ph", name: "Inter-Parliamentary and Public Affairs Department", about: "the House of Representatives", credit: "Photo: House PPAB",
    extra: "We would be grateful if you could forward this to the Press and Public Affairs Bureau." },
];

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

function text(o: Office) {
  return `Good day, ${o.name}.

We're writing from Sulyap (https://sulyap.co), a Philippine news site. We publish short summaries of the day's important news and link readers to the newsrooms that reported each story. Every story is checked by our editors before it's published.

We'd like to ask permission to use your office's official photos (portraits and event photos) with our news stories about ${o.about}. We would:

- always credit the photo as "${o.credit}", or however you prefer;
- use the photos only with news stories, never in ads or in a way that suggests endorsement;
- not alter or crop them in a way that changes their meaning;
- remove any photo promptly if your office asks.
${o.extra ? `\n${o.extra}\n` : ""}
May we ask:
1. Do we have your permission to use your official photos this way?
2. Where do you publish them (website, Facebook, Flickr, a press kit)?
3. Is there a media accreditation form or process we should complete?

Thank you very much. We look forward to your reply.

Respectfully,
The Sulyap Editors
sulyap.co · editor@sulyap.co`;
}

function html(o: Office) {
  const p = (s: string) => `<p style="margin:0 0 14px">${s}</p>`;
  return `<div style="font-family:Georgia,'Times New Roman',serif;font-size:16px;line-height:1.55;color:#1a1a1a;max-width:620px">
${p(`Good day, ${esc(o.name)}.`)}
${p(`We're writing from <b>Sulyap</b> (<a href="https://sulyap.co">https://sulyap.co</a>), a Philippine news site. We publish short summaries of the day's important news and link readers to the newsrooms that reported each story. Every story is checked by our editors before it's published.`)}
${p(`We'd like to ask permission to use your office's <b>official photos</b> (portraits and event photos) with our news stories about ${esc(o.about)}. We would:`)}
<ul style="margin:0 0 14px;padding-left:22px">
<li>always credit the photo as <b>"${esc(o.credit)}"</b>, or however you prefer;</li>
<li>use the photos only with news stories, never in ads or in a way that suggests endorsement;</li>
<li>not alter or crop them in a way that changes their meaning;</li>
<li>remove any photo promptly if your office asks.</li>
</ul>
${o.extra ? p(esc(o.extra)) : ""}
${p("May we ask:")}
<ol style="margin:0 0 14px;padding-left:22px">
<li>Do we have your permission to use your official photos this way?</li>
<li>Where do you publish them (website, Facebook, Flickr, a press kit)?</li>
<li>Is there a media accreditation form or process we should complete?</li>
</ol>
${p("Thank you very much. We look forward to your reply.")}
${p(`Respectfully,<br><b>The Sulyap Editors</b><br><a href="https://sulyap.co">sulyap.co</a> · <a href="mailto:editor@sulyap.co">editor@sulyap.co</a>`)}
</div>`;
}

async function send(o: Office, to = o.to) {
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${RESEND}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: FROM, to: [to], reply_to: "editor@sulyap.co", subject: SUBJECT, text: text(o), html: html(o) }),
  });
  return { to, status: r.status, body: await r.text() };
}

Deno.serve(async (req) => {
  if (req.method !== "POST" || !TOKEN || req.headers.get("x-outreach-token") !== TOKEN) return new Response("no", { status: 403 });
  if (!RESEND) return new Response("RESEND_API_KEY not set", { status: 500 });
  const which = new URL(req.url).searchParams.get("to");
  const out = [];
  if (which === "test") out.push(await send(OFFICES[0], "editor@sulyap.co"));
  else if (which === "all") for (const o of OFFICES) { out.push(await send(o)); await new Promise((r) => setTimeout(r, 700)); }
  else return new Response("to=test or to=all", { status: 400 });
  return Response.json(out);
});
