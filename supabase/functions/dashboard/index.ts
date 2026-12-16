// Sulyap owner dashboard: visitor numbers from Cloudflare Web Analytics, for editors only.
//   POST (with the signed-in editor's token) -> { visitors } or { visitors: null, reason }
// Needs one secret: CF_API_TOKEN, a Cloudflare API token with "Account Analytics: Read".
// Visitor counts are aggregate only (Cloudflare does not track individual people).
import { createClient } from "npm:@supabase/supabase-js@2";

const ACCOUNT = "a4fc38dfcff1ca025682520be13bda8d"; // Cloudflare account (not secret)
const SITE = "393aff1a1e99471bb0912b149c45d7d6";    // Web Analytics site tag for sulyap.co (not secret)
// accept a bare token, or a pasted "curl ... Authorization: Bearer <token>" line from Cloudflare's page
const RAW = (Deno.env.get("CF_API_TOKEN") ?? "").trim();
const TOKEN = (RAW.match(/Bearer\s+([A-Za-z0-9_\-.]+)/)?.[1] ?? RAW).replace(/^["']|["']$/g, "");
const DAYS = 14;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });

const Q = `query($a:String!,$t:String!,$d:Date!){viewer{accounts(filter:{accountTag:$a}){
  days:rumPageloadEventsAdaptiveGroups(limit:40,filter:{siteTag:$t,date_geq:$d},orderBy:[date_ASC]){count sum{visits} dimensions{date}}
  countries:rumPageloadEventsAdaptiveGroups(limit:6,filter:{siteTag:$t,date_geq:$d},orderBy:[sum_visits_DESC]){sum{visits} dimensions{countryName}}
  refs:rumPageloadEventsAdaptiveGroups(limit:8,filter:{siteTag:$t,date_geq:$d},orderBy:[sum_visits_DESC]){sum{visits} dimensions{refererHost}}
  devices:rumPageloadEventsAdaptiveGroups(limit:4,filter:{siteTag:$t,date_geq:$d},orderBy:[sum_visits_DESC]){sum{visits} dimensions{deviceType}}
  stories:rumPageloadEventsAdaptiveGroups(limit:2000,filter:{siteTag:$t,date_geq:$d,requestPath_like:"/story/%"},orderBy:[count_DESC]){count dimensions{requestPath}}
}}}`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  try {
    // only editors: check with the caller's own sign-in
    const auth = req.headers.get("Authorization") ?? "";
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: auth } }, auth: { persistSession: false },
    });
    const { data: ok } = await sb.rpc("is_editor");
    if (ok !== true) return json({ error: "editors only" }, 403);
    if (!TOKEN) return json({ visitors: null, reason: "not connected" });

    const since = new Date(Date.now() + 8 * 3600_000 - (DAYS - 1) * 86400_000).toISOString().slice(0, 10);
    const r = await fetch("https://api.cloudflare.com/client/v4/graphql", {
      method: "POST",
      headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({ query: Q, variables: { a: ACCOUNT, t: SITE, d: since } }),
    });
    const body = await r.json();
    const acc = body?.data?.viewer?.accounts?.[0];
    if (!acc) {  // never echo Cloudflare's message: it can quote the header that carries the token
      console.error("cloudflare", r.status, JSON.stringify(body?.errors ?? []).slice(0, 300).replace(/Bearer\s+\S+/g, "Bearer ***"));
      return json({ visitors: null, reason: r.status === 401 || r.status === 403 || /auth/i.test(JSON.stringify(body?.errors ?? "")) ? "token rejected" : "unavailable" });
    }
    const pick = (rows: any[], key: string) => (rows || []).map((x) => ({ name: x.dimensions[key] || "Direct or unknown", visits: x.sum.visits }));
    return json({
      visitors: {
        since,
        days: (acc.days || []).map((x: any) => ({ day: x.dimensions.date, visits: x.sum.visits, views: x.count })),
        countries: pick(acc.countries, "countryName"),
        refs: pick(acc.refs, "refererHost").filter((x) => !/sulyap\.(co|pages\.dev)$/.test(x.name)).slice(0, 6),
        devices: pick(acc.devices, "deviceType"),
        // page views per story (/story/<id>-headline), for the "Sections" panel: the page adds each story's section
        stories: Object.entries((acc.stories || []).reduce((m: Record<string, number>, x: any) => {
          const id = /^\/story\/(\d+)/.exec(x.dimensions.requestPath || "")?.[1];
          if (id) m[id] = (m[id] || 0) + x.count;
          return m;
        }, {})).map(([id, views]) => ({ id: +id, views })),
      },
    });
  } catch (e) {
    console.error(e);
    return json({ visitors: null, reason: "unavailable" }, 500);
  }
});
