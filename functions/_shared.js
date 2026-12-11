// Shared by the Cloudflare Pages functions in this folder. Deployed with the site by deploy.sh.
export const ORIGIN = "https://sulyap.co";
const API = "https://awtbdzniyopcwolvrmuc.supabase.co/rest/v1";
// Supabase's PUBLISHABLE key, the same one as site/live.js: it can only read published stories.
const KEY = "sb_publishable_UAGCHUEUOCW_uhdWoAvDUQ_qdUYzq_b";

// answers are kept for a minute at Cloudflare's edge, so a busy story does not query the database each time
export async function get(path) {
  const r = await fetch(`${API}/${path}`, { headers: { apikey: KEY }, cf: { cacheTtlByStatus: { "200-299": 60, "300-599": 0 } } });
  if (!r.ok) throw new Error(`${path.split("?")[0]} ${r.status}`);
  return r.json();
}

// same rule as slug() in site/routes.js
const slug = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
  .replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").slice(0, 70).replace(/^-+|-+$/g, "");
export const storyUrl = (s) => `${ORIGIN}/story/${s.id}${slug(s.title) ? "-" + slug(s.title) : ""}`;

export const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export const xml = (body) => new Response(`<?xml version="1.0" encoding="UTF-8"?>\n${body}\n`, {
  headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=300" },
});
