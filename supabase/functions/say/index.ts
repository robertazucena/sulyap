// Reader notes without an account (temporary, until membership launches).
// GET  ?challenge          -> { q: "7 + 4", token }   a signed arithmetic captcha, valid 15 minutes
// GET  ?story=ID           -> approved notes for a story
// POST { story_id, name, body, answer, token, website } -> stored as pending for an editor
// Guards: captcha, honeypot field ("website"), at least 3 s to fill the form, 3 notes per visitor per hour, max 2 links.
import { createClient } from "jsr:@supabase/supabase-js@2";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const SECRET = Deno.env.get("SAY_SECRET") ?? "";
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type, apikey, authorization", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, "content-type": "application/json" } });

const key = SECRET ? crypto.subtle.importKey("raw", new TextEncoder().encode(SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]) : null;
async function sign(text: string) {
  const sig = await crypto.subtle.sign("HMAC", await key!, new TextEncoder().encode(text));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (!key) return json({ error: "Notes are not switched on yet." }, 503);
  const url = new URL(req.url);

  if (req.method === "GET" && url.searchParams.has("challenge")) {
    const a = 2 + Math.floor(Math.random() * 8), b = 1 + Math.floor(Math.random() * 9);
    const issued = Date.now(), exp = issued + 15 * 60_000;
    return json({ q: `${a} + ${b}`, token: `${exp}.${issued}.${await sign(`${a + b}|${exp}|${issued}`)}` });
  }
  if (req.method === "GET" && url.searchParams.has("story")) {
    const { data } = await sb.from("reader_notes").select("name,body,created_at").eq("story_id", Number(url.searchParams.get("story")))
      .eq("status", "approved").order("created_at", { ascending: false }).limit(50);
    return json({ notes: data ?? [] });
  }
  if (req.method !== "POST") return json({ error: "Not found" }, 404);

  let d: Record<string, unknown>;
  try { d = await req.json(); } catch { return json({ error: "Bad request" }, 400); }
  if (typeof d.website === "string" && d.website.trim()) return json({ ok: true }); // honeypot: pretend it worked

  const [exp, issued, mac] = String(d.token ?? "").split(".");
  const now = Date.now();
  if (!exp || +exp < now) return json({ error: "The question expired. Here’s a new one.", retry: true }, 400);
  if (now - +issued < 3000) return json({ error: "That was quick. Take a moment and try again.", retry: true }, 400);
  if (mac !== await sign(`${String(d.answer ?? "").trim()}|${exp}|${issued}`)) return json({ error: "That answer isn’t right. Try the new question.", retry: true }, 400);

  const body = String(d.body ?? "").trim(), name = String(d.name ?? "").trim().slice(0, 40) || "Reader";
  const story = Number(d.story_id);
  if (body.length < 2 || body.length > 500) return json({ error: "Write a note between 2 and 500 characters." }, 400);
  if ((body.match(/https?:\/\/|www\./gi) ?? []).length > 2) return json({ error: "Notes can include at most two links." }, 400);

  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  const ip_hash = (await sign(`ip|${ip}`)).slice(0, 32);
  const { count } = await sb.from("reader_notes").select("id", { count: "exact", head: true })
    .eq("ip_hash", ip_hash).gte("created_at", new Date(now - 3600_000).toISOString());
  if ((count ?? 0) >= 3) return json({ error: "You’ve left a few notes this hour. Try again later." }, 429);

  const { data: s } = await sb.from("stories").select("id").eq("id", story).eq("status", "published").maybeSingle();
  if (!s) return json({ error: "That story isn’t available." }, 400);

  const { error } = await sb.from("reader_notes").insert({ story_id: story, name, body, status: "pending", ip_hash, user_id: null });
  if (error) return json({ error: "Couldn’t save your note. Try again." }, 500);
  return json({ ok: true });
});
