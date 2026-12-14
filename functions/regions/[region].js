// /regions/luzon, /regions/visayas, /regions/mindanao: the region's latest stories and its place pages.
import { FIELDS, PLACES, guarded, placeCounts, placePath, regionPath } from "../_hub.js";
import { get } from "../_shared.js";

export function onRequestGet(ctx) {
  const r = PLACES.region(ctx.params.region);
  if (!r) return guarded(ctx, async () => ({ status: 404 }));
  return guarded(ctx, async () => {
    const stories = await get(`public_stories?select=${FIELDS}&region=eq.${r}&order=published_at.desc&limit=200`);
    const links = placeCounts(stories, (p) => p.group === r).map(([p, n]) => [p.name, placePath(p), n]);
    return {
      status: 200, index: true, path: regionPath(r), h1: r, title: `${r} news`,
      about: `Latest news from ${r}: provinces and cities beyond the capital, gathered from the national and local outlets that cover them.`,
      crumbs: [["Regions", regionPath("Luzon")]], stories, links, linksTitle: `Places in ${r}`,
    };
  });
}
