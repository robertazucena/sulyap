// /place/cebu-city: one city, province or Metro Manila, with its stories and the places around it.
// Open to search engines once it has PLACES.MIN stories; thinner pages still work but carry noindex.
import { PLACES, guarded, placeCounts, placePath, placeStories, regionPath } from "../_hub.js";

export function onRequestGet(ctx) {
  const p = PLACES.bySlug[String(ctx.params.slug || "").toLowerCase()];
  if (!p) return guarded(ctx, async () => ({ status: 404 }));
  return guarded(ctx, async () => {
    const stories = await placeStories(p);
    const links = placeCounts(stories, (q) => q.parent === p).map(([q, n]) => [q.name, placePath(q), n]);
    const crumbs = [[p.group, regionPath(p.group)]];
    if (p.parent) crumbs.push([p.parent.name, placePath(p.parent)]);
    return {
      status: 200, index: stories.length >= PLACES.MIN, path: placePath(p), h1: p.name, title: `${PLACES.full(p)} news`,
      about: PLACES.about(p), crumbs, stories, links, linksTitle: `Cities in ${p.name}`,
    };
  });
}
