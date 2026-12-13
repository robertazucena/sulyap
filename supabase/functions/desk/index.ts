// Editor's desk helper, from the review page.
//   POST { action: "photos", story_id } (with the signed-in editor's token) -> { photos: [...] }
//     each reporting outlet's own photo for the story, for "Try another outlet's photo" (_shared/outlet-photo.ts).
//     Fetched here because outlets don't let a browser read their pages. Nothing is changed: the editor picks.
// Editors only (is_editor, checked with the caller's own sign-in; the story is read with it too).
import { createClient } from "npm:@supabase/supabase-js@2";
import { outletPhotos } from "../_shared/outlet-photo.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  try {
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } }, auth: { persistSession: false },
    });
    const { data: ok } = await sb.rpc("is_editor");
    if (ok !== true) return json({ error: "editors only" }, 403);

    const body = await req.json();
    if (body.action !== "photos") return json({ error: "unknown action" }, 400);
    const { data: s, error } = await sb.from("stories").select("id,articles(url,title,published_at,sources(name))").eq("id", Number(body.story_id)).single();
    if (error || !s) return json({ error: "story not found" }, 404);
    // deno-lint-ignore no-explicit-any
    const arts = (s.articles || []).map((a: any) => ({ url: a.url, title: a.title, published_at: a.published_at, outlet: a.sources?.name || "" }));
    return json({ photos: await outletPhotos(arts) });
  } catch (e) {
    console.error(e);
    return json({ error: "unavailable" }, 500);
  }
});
