// Sulyap newsroom job (Supabase Edge Function, Deno).
//   POST /functions/v1/newsroom?step=collect  -> read every active RSS feed, store new items (headline, short summary, link)
//   POST /functions/v1/newsroom?step=draft    -> free grouping by headline similarity, then one small Claude call per group
//   POST /functions/v1/newsroom?step=photos   -> find and save photos for stories not yet checked, drafts included, so a photo is ready on approval (photos.ts)
//   POST /functions/v1/newsroom               -> collect, then draft
// Every draft lands with status 'review' and is published only when an editor approves it. (AUTO_TOPICS could let a
// topic publish at once; sports and entertainment did until 2026-12-11. The site still labels those older briefs.)
// Secrets: ANTHROPIC_API_KEY (set by the user in Edge Function secrets). SUPABASE_URL and
// SUPABASE_SERVICE_ROLE_KEY are provided by Supabase automatically.

import Anthropic from "npm:@anthropic-ai/sdk";
import { createClient } from "npm:@supabase/supabase-js@2";
import { findPhoto, sourcePhoto } from "./photos.ts";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});
const MODEL = Deno.env.get("DRAFT_MODEL") ?? "claude-haiku-5-5"; // cheapest; set DRAFT_MODEL to upgrade

// Minimum gap between runs, so a stray or repeated call can't burn feeds or API credit.
const MIN_GAP_MIN = { collect: 8, draft: 25, photos: 10 } as const;
const PHOTO_TOPICS = ["sports", "ent"]; // when no outlet photo is usable, these look for the featured person's free photo
const PHOTO_WINDOW_H = 48; // only new stories get a photo looked up (no backfill of older ones)
const PHOTO_BUDGET_MS = 45_000; // per run: a story takes about 3 s (one Wikimedia request at a time)
const DRAFTS_PER_RUN = 6; // Claude calls per run (one per story group)
const DRAFTS_PER_DAY = 15; // new stories per Manila day (from midnight): the editor's desk gets the 15 most-covered
const TECH_PER_DAY = 3; // of those 15, at most this many Technology stories (worldwide tech; added 2026-12-16)
const MIN_IMPACT = 4; // Claude rates each story 1-5 for readers (STORY_SCHEMA.impact); below this it is not drafted
const MIN_OUTLETS = 3; // popular news only: a group needs this many different outlets reporting it before it is drafted
const MAX_GROUP_ITEMS = 8; // items sent per group
const ITEM_WINDOW_H = 18; // unassigned items older than this are left alone (more feeds: 36h of headlines took too long to match)
const KNOWN_STORY_WINDOW_H = 72; // recent stories Claude checks a group against, so one event never becomes two stories
const OPEN_STORY_WINDOW_H = 48; // recent stories that new items may be attached to

const TOPICS = ["nation", "business", "regions", "weather", "sports", "ent", "tech"] as const;
const AUTO_TOPICS = new Set<string>([]); // none: an editor approves everything
const SPORTS_OUTLETS = new Set(["Tiebreaker Times", "Daily Tribune"]); // feeds that carry only sports
const ENT_OUTLETS = new Set(["PEP.ph"]); // outlets that carry only entertainment
// outlets that carry only technology (migration 0031): world tech sites, plus YugaTech for the Philippines
const TECH_OUTLETS = new Set(["The Verge", "TechCrunch", "Engadget", "Ars Technica", "Wired", "BBC Technology", "Guardian Technology", "CNET", "YugaTech"]);
const REGIONS = ["National", "Luzon", "Visayas", "Mindanao"] as const;
const SCENES = [
  "bank", "city", "civic", "clinic", "coast", "court", "farm", "film", "fintech",
  "komiks", "pines", "pump", "quake", "river", "storm", "towers", "track",
] as const;

// ---------------------------------------------------------------- helpers

let FORCE = false; // true only for a request from a signed-in editor ("Draft now")

async function claimRun(job: keyof typeof MIN_GAP_MIN): Promise<boolean> {
  const { data } = await db.from("job_runs").select("last_run").eq("job", job).maybeSingle();
  const gap = FORCE ? 1 : MIN_GAP_MIN[job]; // editors may re-run after 1 minute
  if (data && Date.now() - new Date(data.last_run).getTime() < gap * 60_000) return false;
  await db.from("job_runs").upsert({ job, last_run: new Date().toISOString() });
  return true;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
function clean(raw = ""): string {
  return raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&(\w+);/g, (m, e) => ENTITIES[e] ?? m)
    .replace(/\s+/g, " ")
    .trim();
}
function tag(xml: string, name: string): string {
  const m = xml.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i"));
  return m ? m[1] : "";
}

type FeedItem = { url: string; title: string; summary: string; published_at: string | null };

function parseFeed(xml: string): FeedItem[] {
  if (/<urlset[\s>]/i.test(xml) && /<news:news[\s>]/i.test(xml)) return parseNewsSitemap(xml);
  const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) ?? xml.match(/<entry[\s>][\s\S]*?<\/entry>/gi) ?? [];
  const out: FeedItem[] = [];
  for (const b of blocks) {
    const title = clean(tag(b, "title"));
    let url = clean(tag(b, "link"));
    if (!url) url = b.match(/<link[^>]*href="([^"]+)"/i)?.[1] ?? "";
    if (!title || !/^https?:\/\//.test(url)) continue;
    // Feed summaries only, trimmed: Sulyap never stores article bodies.
    const summary = clean(tag(b, "description") || tag(b, "summary")).slice(0, 400);
    const date = clean(tag(b, "pubDate") || tag(b, "published") || tag(b, "updated") || tag(b, "dc:date"));
    let t = date ? Date.parse(date) : NaN;
    // Some WordPress posts (seen on Cebu Daily News and the Inquirer) give Manila time labelled as UTC, so the
    // date lands up to 8 hours in the future. Shift those back 8 hours; anything still in the future becomes now.
    const soon = Date.now() + 5 * 60_000;
    if (t > soon) t = t - 8 * 3600_000 <= soon ? t - 8 * 3600_000 : Date.now();
    out.push({ url, title: title.slice(0, 300), summary, published_at: isNaN(t) ? null : new Date(t).toISOString() });
  }
  return out;
}

// A Google News sitemap, for outlets with no RSS feed (PEP.ph): link, headline and publish time, no summary.
function parseNewsSitemap(xml: string): FeedItem[] {
  const out: FeedItem[] = [];
  for (const b of xml.match(/<url[\s>][\s\S]*?<\/url>/gi) ?? []) {
    const url = clean(tag(b, "loc")), title = clean(tag(b, "news:title"));
    if (!title || !/^https?:\/\//.test(url)) continue;
    const t = Date.parse(clean(tag(b, "news:publication_date")));
    out.push({ url, title: title.slice(0, 300), summary: "", published_at: isNaN(t) ? null : new Date(Math.min(t, Date.now())).toISOString() });
  }
  return out;
}

// ---------------------------------------------------------------- step 1: collect

async function collect() {
  if (!(await claimRun("collect"))) return { skipped: "ran recently" };
  const { data: sources, error } = await db.from("sources").select("id,name,feed_url,extra_feeds").eq("active", true);
  if (error) throw error;

  // main feed plus any section feeds (sports, entertainment, technology); all count as the same outlet
  const read = async (url: string) => {
    const res = await fetch(url, {
      headers: { "user-agent": "SulyapBot/1.0 (news index; links back to publishers)" },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
    const section = /sport/i.test(url) ? "sports" : /entertain|showbiz/i.test(url) ? "ent"
      : /technology|technews|scitech/i.test(url) ? "tech" : null;
    return parseFeed(await res.text()).slice(0, 60).map((i) => ({ ...i, section }));
  };
  const results = await Promise.allSettled(
    sources!.map(async (s) => {
      const main = await read(s.feed_url);
      const extra = (await Promise.allSettled((s.extra_feeds ?? []).map(read)))
        .flatMap((r) => (r.status === "fulfilled" ? r.value : []));
      const seen = new Set<string>();
      const items = [...main, ...extra].filter((i) => !seen.has(i.url) && seen.add(i.url));
      const rows = items.map((i) => ({ ...i, section: SPORTS_OUTLETS.has(s.name) ? "sports" : ENT_OUTLETS.has(s.name) ? "ent" : TECH_OUTLETS.has(s.name) ? "tech" : i.section, source_id: s.id }));
      const { error: upErr, count } = await db
        .from("articles")
        .upsert(rows, { onConflict: "url", ignoreDuplicates: true, count: "exact" });
      if (upErr) throw upErr;
      return { source: s, added: count ?? 0 };
    }),
  );

  const report: Record<string, string | number> = {};
  for (let i = 0; i < results.length; i++) {
    const s = sources![i];
    const r = results[i];
    const ok = r.status === "fulfilled";
    const why = (r as PromiseRejectedResult).reason;
    report[s.name] = ok ? r.value.added : `error: ${(why instanceof Error ? why.message : JSON.stringify(why)).slice(0, 160)}`;
    await db
      .from("sources")
      .update({ last_fetched_at: new Date().toISOString(), last_error: ok ? null : String(report[s.name]) })
      .eq("id", s.id);
  }
  return report;
}

// ---------------------------------------------------------------- step 2: group (free) + draft (cheap)
// 1. Free: new items that clearly match a recent story are attached to it (outlet joins "who covered it").
// 2. Free: remaining items are grouped by headline similarity across different outlets.
// 3. Paid, small: one Claude call per group (3+ outlets, most-covered first), capped per run and at 15 new stories a
//    Manila day; Claude rates each for impact and only 4/5 and up are drafted.

const STORY_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["same_event", "item_ids", "existing_story_id", "impact", "impact_reason", "topic", "region", "place", "scene", "title", "dek", "brief", "facts", "notes"],
  properties: {
    same_event: { type: "boolean", description: "true only if at least two items from different outlets report the same specific event" },
    item_ids: { type: "array", items: { type: "integer" }, description: "ids of the items that report that one event" },
    existing_story_id: { type: "integer", description: "id of the story under ALREADY ON SULYAP that covers this same event, or 0 if none does" },
    impact: { type: "integer", enum: [1, 2, 3, 4, 5], description: "How much this story matters to Sulyap's readers, 1 (routine) to 5 (major)" },
    impact_reason: { type: "string", description: "One short sentence: why this rating" },
    topic: { type: "string", enum: [...TOPICS] },
    region: { type: "string", enum: [...REGIONS] },
    place: { type: "string", description: "Province or city, or empty string" },
    scene: { type: "string", enum: [...SCENES] },
    title: { type: "string" },
    dek: { type: "string" },
    brief: { type: "array", items: { type: "string" } },
    facts: { type: "array", items: { type: "string" } },
    notes: { type: "string", description: "Flags for the editor: conflicting reports, unclear facts. Empty if none." },
  },
} as const;

const SYSTEM = `You are the drafting desk for Sulyap, a Philippine news index. Sulyap shows short original briefs and sends readers to the publishers who reported each story. An editor reviews every draft before it is published.

You receive a group of items (outlet, headline, the feed's short summary) that were matched by similar wording. First decide whether at least two items from different outlets report the same specific event. If not, set same_event to false and leave the other text fields empty. If yes, list only the ids of items about that one event.

Next, check the list ALREADY ON SULYAP. If a story there covers the same specific event (the same match and result, the same ruling, the same vote, the same announcement), even in different words, set existing_story_id to its id and leave the text fields empty: the items will be added to that story. A new development counts as a new story (a later match, the next stage of a case, a different day's draw or testimony), and so does a related but different event: set existing_story_id to 0 and draft the story:
- title: plain, factual, sentence case, at most 90 characters, written fresh (never copy an outlet's headline).
- dek: one sentence on why it matters.
- brief: 2 or 3 short paragraphs (40-70 words each) in your own words.
- facts: 2 to 4 short factual bullets taken from the items.
- notes: tell the editor about anything conflicting, uncertain or missing.
- impact: rate how much the story matters to a broad Philippine audience, and how likely they are to read and share it:
  5 major: national decisions and laws that touch daily life, big disasters, typhoons and quakes, prices of fuel, rice and power, a major crime or scandal with national reach, championship results and Filipino athletes winning abroad, very big celebrity news.
  4 strong: notable government, business or court news with clear effect on people, playoff and finals games in the PBA, UAAP, NCAA and PVL, national-team games, notable NBA news (not a routine regular-season game), widely followed showbiz news, large hiring drives readers can apply to now (government vacancies such as teacher or police hiring, big job fairs, new overseas job openings), with where to apply if the items say it.
  3 ordinary: routine government announcements, regular-season games, company results that touch few people, follow-ups that add little.
  2 or 1 minor: press releases, small local events, promotions, listicles, events, rumours.
  Sulyap publishes quality news only (the owner's rule), so rate these 3 or lower, however many outlets ran them:
  feature stories and profiles; opinion, columns and analysis pieces; looks back at old events; foreign news with no
  Philippine angle unless it is world-changing; plans and "expected to" stories; routine lotto results; reality-TV
  evictions, pageant results without a Filipino winner, celebrity social-media posts and giveaways; studies of social
  media comments and focus groups; previews of games that will be over by the time readers see the story.
  Technology (topic "tech"): Sulyap also covers worldwide tech news so Filipinos know the latest, so a world tech story
  does not need a Philippine angle. Rate 5 or 4: major product launches from the big companies (Apple, Samsung, Google,
  Microsoft, Meta, OpenAI and the like), outages or big changes in apps and services Filipinos use (Facebook, Messenger,
  TikTok, YouTube, GCash, Maya, Shopee, Lazada, Grab), large data breaches and scams, major AI news, big-tech government
  rulings, and Philippine tech news (telcos, internet prices, SIM registration, local launches). Rate 3 or lower:
  rumours and leaks, deals and discounts, product reviews and how-tos, minor app updates, startup funding rounds. Give a
  Philippine price or release date only if the items state it. For tech stories use the "fintech" scene.
  Also weigh whether the story has a clear subject a reader recognises (a named person, team or place): those read better and are more likely to have a matching photo. Rate honestly; most days only a handful of stories deserve 5.
Rules: use only facts stated in the items; never add outside knowledge, figures or quotes. When outlets disagree, say so in the brief and in notes. Attribute claims ("police said", "according to PAGASA"). Neutral tone, no opinion. Pick the closest topic, region (National for nationwide or Manila-government news) and illustration scene.`;

type Item = { id: number; title: string; summary: string | null; source_id: number; outlet: string; fetched_at: string; section?: string | null };
// Archive mode: one past news day, no attach step, own cap; stories keep the date the news ran.
type Archive = { since: string; until: string; max: number };

async function draft(arc?: Archive) {
  if (!arc && !(await claimRun("draft"))) return { skipped: "ran recently" };
  const now = Date.now();
  const since = arc ? arc.since : new Date(now - ITEM_WINDOW_H * 3600_000).toISOString();
  const storySince = new Date(now - OPEN_STORY_WINDOW_H * 3600_000).toISOString();

  // 1. free attach
  const { data: matches, error: mErr } = arc
    ? { data: [] as { article_id: number; story_id: number }[], error: null }
    : await db.rpc("attach_matches", { since, story_since: storySince, min_sim: 0.45 });
  if (mErr) throw mErr;
  for (const m of matches ?? []) {
    await db.from("articles").update({ story_id: m.story_id }).eq("id", m.article_id).is("story_id", null);
  }

  // 2. free grouping (union-find over similar headline pairs)
  const { data: pairs, error: pErr } = arc
    ? await db.rpc("candidate_pairs_window", { since, until: arc.until, min_sim: 0.30 })
    : await db.rpc("candidate_pairs", { since, min_sim: 0.30 });
  if (pErr) throw pErr;
  const parent = new Map<number, number>();
  const find = (x: number): number => {
    while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x)!)!); x = parent.get(x)!; }
    return x;
  };
  for (const p of pairs ?? []) {
    for (const id of [p.a_id, p.b_id]) if (!parent.has(id)) parent.set(id, id);
    parent.set(find(p.a_id), find(p.b_id));
  }
  const ids = [...parent.keys()];
  if (!ids.length) return { attached: matches?.length ?? 0, groups: 0, new_drafts: 0 };

  const { data: rows, error: aErr } = await db
    .from("articles").select("id,title,summary,source_id,fetched_at,section,sources(name)").in("id", ids).is("story_id", null);
  if (aErr) throw aErr;
  // deno-lint-ignore no-explicit-any
  const byId = new Map<number, Item>((rows ?? []).map((r: any) => [r.id, { ...r, outlet: r.sources?.name ?? "Unknown" }]));
  const groupsMap = new Map<number, Item[]>();
  for (const id of ids) {
    const it = byId.get(id);
    if (!it) continue;
    const root = find(id);
    groupsMap.set(root, [...(groupsMap.get(root) ?? []), it]);
  }
  const outlets = (g: Item[]) => new Set(g.map((i) => i.source_id)).size;
  const newest = (g: Item[]) => Math.max(...g.map((i) => Date.parse(i.fetched_at)));
  // the most-covered news first (most outlets), then the freshest; a story two outlets carry waits for a third
  let groups = [...groupsMap.values()]
    .filter((g) => outlets(g) >= (arc ? 2 : MIN_OUTLETS))
    .sort((a, b) => outlets(b) - outlets(a) || newest(b) - newest(a))
    .map((g) => g.slice(0, MAX_GROUP_ITEMS));

  // never pay twice for a group already judged "not one event"
  const sig = (g: Item[]) => g.map((i) => i.id).sort((a, b) => a - b).join(",");
  const { data: skipped } = await db.from("skipped_groups").select("sig").in("sig", groups.map(sig));
  const skippedSet = new Set((skipped ?? []).map((s) => s.sig));
  groups = groups.filter((g) => !skippedSet.has(sig(g)));

  // 3. budget: per run and per Manila day (UTC+8, no daylight saving)
  const manilaMidnight = new Date(Math.floor((now + 8 * 3600_000) / 86_400_000) * 86_400_000 - 8 * 3600_000).toISOString();
  const { count: today } = await db
    .from("stories").select("id", { count: "exact", head: true })
    .eq("drafted_by", "claude").gte("created_at", manilaMidnight);
  const budget = arc ? arc.max : Math.max(0, Math.min(DRAFTS_PER_RUN, DRAFTS_PER_DAY - (today ?? 0)));
  // Technology has its own small share of the day: once it is used up, tech-section groups are left out before paying
  const { count: techToday0 } = await db
    .from("stories").select("id", { count: "exact", head: true })
    .eq("drafted_by", "claude").eq("topic", "tech").gte("created_at", manilaMidnight);
  let techToday = techToday0 ?? 0;
  const isTech = (g: Item[]) => g.filter((i) => i.section === "tech").length * 2 > g.length;
  if (!arc && techToday >= TECH_PER_DAY) groups = groups.filter((g) => !isTech(g));
  if (!Deno.env.get("ANTHROPIC_API_KEY")) return { groups: groups.length, skipped: "ANTHROPIC_API_KEY secret not set" };

  // stories already drafted or published around now (for the archive: around that day); grows as this run adds its own
  const { data: known, error: kErr } = arc
    ? await db.from("stories").select("id,title").in("status", ["review", "published"])
      .gte("published_at", new Date(Date.parse(arc.since) - KNOWN_STORY_WINDOW_H * 3600_000).toISOString())
      .lte("published_at", new Date(Date.parse(arc.until) + KNOWN_STORY_WINDOW_H * 3600_000).toISOString()).order("id")
    : await db.from("stories").select("id,title").in("status", ["review", "published"])
      .gte("created_at", new Date(now - KNOWN_STORY_WINDOW_H * 3600_000).toISOString()).order("id");
  if (kErr) throw kErr;
  const onSite: { id: number; title: string }[] = known ?? [];

  const client = new Anthropic(); // reads ANTHROPIC_API_KEY
  let created = 0, joined = 0, calls = 0, inTok = 0, outTok = 0;
  for (const g of groups) {
    if (calls >= budget) break;
    if (!arc && techToday >= TECH_PER_DAY && isTech(g)) continue;
    calls++;
    const text = g.map((i) => `[${i.id}] (${i.outlet}) ${i.title}${i.summary ? " | " + i.summary : ""}`).join("\n");
    let msg;
    try {
      msg = await client.messages.create({
        model: MODEL,
        max_tokens: 8000,
        output_config: { effort: "low", format: { type: "json_schema", schema: STORY_SCHEMA } },
        system: SYSTEM,
        messages: [{ role: "user", content: `ALREADY ON SULYAP:\n${onSite.map((k) => `[${k.id}] ${k.title}`).join("\n") || "(none)"}\n\nITEMS:\n${text}` }],
      } as never);
    } catch (e) {
      console.error("draft call failed", e);
      continue; // try again next run
    }
    // deno-lint-ignore no-explicit-any
    const m = msg as any;
    inTok += m.usage?.input_tokens ?? 0;
    outTok += m.usage?.output_tokens ?? 0;
    if (m.stop_reason === "refusal" || m.stop_reason === "max_tokens") {
      await db.from("skipped_groups").upsert({ sig: sig(g) });
      continue;
    }
    // deno-lint-ignore no-explicit-any
    const s = JSON.parse(m.content.filter((b: any) => b.type === "text").map((b: any) => b.text).join(""));
    const valid = new Set(g.map((i) => i.id));
    const used = (s.item_ids as number[]).filter((id) => valid.has(id));
    // the event already has a story: these outlets join its "who covered it" instead of making a second one
    if (s.same_event && used.length && onSite.some((k) => k.id === s.existing_story_id)) {
      const { error: jErr } = await db.from("articles").update({ story_id: s.existing_story_id }).in("id", used).is("story_id", null);
      if (jErr) throw jErr;
      joined++;
      continue;
    }
    const usedOutlets = new Set(g.filter((i) => used.includes(i.id)).map((i) => i.source_id)).size;
    // quality bar (live desk only): the editor sees at most 15 a day, so routine news is left out
    if (!s.same_event || usedOutlets < 2 || !s.title || (!arc && (s.impact ?? 0) < MIN_IMPACT)) {
      await db.from("skipped_groups").upsert({ sig: sig(g) });
      continue;
    }
    if (!arc && s.topic === "tech" && techToday >= TECH_PER_DAY) { // the day's tech share is used up
      await db.from("skipped_groups").upsert({ sig: sig(g) });
      continue;
    }
    const auto = AUTO_TOPICS.has(s.topic);
    const { data: row, error: insErr } = await db.from("stories").insert({
      status: auto ? "published" : "review",
      ...(auto && !arc ? { published_at: new Date().toISOString() } : {}),
      topic: s.topic, region: s.region, place: s.place || null, scene: s.scene,
      title: s.title, dek: s.dek, brief: s.brief, facts: s.facts,
      drafted_by: "claude", draft_model: m.model ?? MODEL, draft_notes: [s.impact ? `Impact ${s.impact}/5${s.impact_reason ? ": " + s.impact_reason : "."}` : "", s.notes || ""].filter(Boolean).join("\n") || null,
      // archive: dated when the second outlet carried it, i.e. when Sulyap would have run it
      ...(arc ? (() => {
        const at = g.filter((i) => used.includes(i.id)).map((i) => i.fetched_at).sort()[1] ?? g[0].fetched_at;
        return { archive: true, created_at: at, published_at: at };
      })() : {}),
    }).select("id").single();
    if (insErr) throw insErr;
    await db.from("articles").update({ story_id: row.id }).in("id", used).is("story_id", null);
    onSite.push({ id: row.id, title: s.title });
    created++;
    if (s.topic === "tech") techToday++;
  }

  // Haiku 5.5 list price: $0.10 / 1M input, $0.50 / 1M output (estimate only; other models cost more)
  const estUsd = (inTok * 0.1 + outTok * 0.5) / 1e6;
  return {
    attached: matches?.length ?? 0, groups: groups.length, claude_calls: calls, new_drafts: created, joined_existing: joined,
    drafts_last_24h: (today ?? 0) + created, tokens: { in: inTok, out: outTok }, est_usd: Number(estUsd.toFixed(4)),
  };
}

// ---------------------------------------------------------------- photos

// Newest unchecked stories first, so today's stories get their photo within a run or two; a story that
// errors (Wikimedia busy) is left unchecked and tried again next run.
// Every section: the photo of an outlet that reported it first (photos.ts sourcePhoto, credited and linked to their
// article); for sports and entertainment, the featured person's free photo when no outlet photo is usable; otherwise
// null and the site shows its generic photo. Only stories from the last PHOTO_WINDOW_H hours: no backfill.
async function photos() {
  if (!(await claimRun("photos"))) return { skipped: "ran recently" };
  const since = new Date(Date.now() - PHOTO_WINDOW_H * 3600_000).toISOString();
  const { data, error } = await db.from("stories").select("id,topic,title,dek,brief,created_at,articles(url,title,published_at,sources(name))")
    .in("status", ["published", "review"]).is("photo_checked_at", null).gte("created_at", since)
    .order("created_at", { ascending: false }).limit(25);
  if (error) throw error;
  const start = Date.now(), done: Record<string, string> = {};
  for (const s of data ?? []) {
    if (Date.now() - start > PHOTO_BUDGET_MS) break;
    try {
      const arts = (s.articles ?? []).map((a: any) => ({ url: a.url, title: a.title, published_at: a.published_at, outlet: a.sources?.name || "" }))
        .filter((a: { outlet: string }) => a.outlet);
      const p = (await sourcePhoto(arts, s.created_at)) ?? (PHOTO_TOPICS.includes(s.topic) ? await findPhoto(s) : null);
      await db.from("stories").update({ photo: p, photo_checked_at: new Date().toISOString() }).eq("id", s.id);
      done[s.id] = p ? p.tier : "none";
    } catch (e) {
      done[s.id] = "error: " + (e instanceof Error ? e.message : String(e));
    }
  }
  return { checked: Object.keys(done).length, waiting: Math.max(0, (data?.length ?? 0) - Object.keys(done).length), stories: done };
}

// ---------------------------------------------------------------- entry

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, content-type, apikey, x-client-info",
  "access-control-allow-methods": "POST, OPTIONS",
};

async function isEditor(req: Request): Promise<boolean> {
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token || token.startsWith("sb_")) return false;
  const { data } = await db.auth.getUser(token);
  if (!data.user) return false;
  const { data: ed } = await db.from("editors").select("user_id").eq("user_id", data.user.id).maybeSingle();
  return !!ed;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return new Response("POST only", { status: 405, headers: CORS });
  const step = new URL(req.url).searchParams.get("step") ?? "all";
  try {
    FORCE = await isEditor(req);
    const body: Record<string, unknown> = { by_editor: FORCE };
    if (step === "collect" || step === "all") body.collect = await collect();
    if (step === "draft" || step === "all") body.draft = await draft();
    if (step === "photos") body.photos = await photos(); // its own 15-minute schedule (0020), never inside a long "all" run
    if (step === "archive") {
      // one past news day; only with the BACKFILL_TOKEN secret (never public, never on a schedule)
      const tok = Deno.env.get("BACKFILL_TOKEN");
      if (!tok || req.headers.get("x-backfill-token") !== tok) return new Response("forbidden", { status: 403, headers: CORS });
      const q = new URL(req.url).searchParams;
      const since = new Date(q.get("since") ?? ""), until = new Date(q.get("until") ?? "");
      if (isNaN(+since) || isNaN(+until) || until <= since || +until - +since > 2 * 86400_000) return new Response("bad window", { status: 400 });
      body.archive = await draft({ since: since.toISOString(), until: until.toISOString(), max: Math.min(12, +(q.get("max") ?? 8)) });
    }
    return Response.json(body, { headers: CORS });
  } catch (e) {
    console.error(e);
    return Response.json({ error: e instanceof Error ? e.message : e }, { status: 500, headers: CORS });
  }
});
