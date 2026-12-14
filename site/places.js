// Place pages: every province, Metro Manila and the main cities, each with its own address (/place/cebu-city).
// The newsroom writes a story's place as free text ("Dalaguete, Cebu", "Mall of Asia Arena, Pasay City"),
// so SULYAP_PLACES.of(place) reads each comma part against the names below and returns the pages the
// story belongs on: the city first, then its province (or Metro Manila).
// Used by script.js in the browser and by functions/regions and functions/place on the server, so it is a
// plain script that sets globalThis.SULYAP_PLACES; it has no imports and no exports.
(() => {
  // a place page is listed in the sitemap and open to search engines once it has this many stories
  const MIN = 5;

  // [name, extra names the newsroom might use]; every province also answers to "<name> province"
  const PROVINCES = {
    Luzon: [["Abra"], ["Apayao"], ["Benguet"], ["Ifugao"], ["Kalinga"], ["Mountain Province", "mt. province"],
      ["Ilocos Norte"], ["Ilocos Sur"], ["La Union"], ["Pangasinan"], ["Batanes"], ["Cagayan"], ["Isabela"],
      ["Nueva Vizcaya"], ["Quirino"], ["Aurora"], ["Bataan"], ["Bulacan"], ["Nueva Ecija"], ["Pampanga"], ["Tarlac"],
      ["Zambales"], ["Batangas"], ["Cavite"], ["Laguna"], ["Quezon", "quezon province"], ["Rizal"], ["Marinduque"],
      ["Occidental Mindoro"], ["Oriental Mindoro"], ["Palawan"], ["Romblon"], ["Albay"], ["Camarines Norte"],
      ["Camarines Sur"], ["Catanduanes"], ["Masbate"], ["Sorsogon"]],
    Visayas: [["Aklan"], ["Antique"], ["Capiz"], ["Guimaras"], ["Iloilo"], ["Negros Occidental"], ["Bohol"], ["Cebu"],
      ["Negros Oriental"], ["Siquijor"], ["Biliran"], ["Eastern Samar"], ["Leyte"], ["Northern Samar"],
      ["Samar", "western samar"], ["Southern Leyte"]],
    Mindanao: [["Zamboanga del Norte"], ["Zamboanga del Sur"], ["Zamboanga Sibugay"], ["Bukidnon"], ["Camiguin"],
      ["Lanao del Norte"], ["Misamis Occidental"], ["Misamis Oriental"], ["Davao de Oro", "compostela valley"],
      ["Davao del Norte"], ["Davao del Sur"], ["Davao Occidental"], ["Davao Oriental"], ["Cotabato", "north cotabato"],
      ["Sarangani"], ["South Cotabato"], ["Sultan Kudarat"], ["Agusan del Norte"], ["Agusan del Sur"],
      ["Dinagat Islands"], ["Surigao del Norte"], ["Surigao del Sur"], ["Basilan"], ["Lanao del Sur"],
      ["Maguindanao del Norte"], ["Maguindanao del Sur"], ["Sulu"], ["Tawi-Tawi", "tawi tawi"]],
  };

  // [name, province it sits in, extra names]. A city also answers to "<name> City" and "City of <name>".
  // Bare names that would clash are left out: "Cebu" is the province, "Quezon" the province, "Iloilo" the province.
  const METRO = "Metro Manila";
  const CITIES = [
    ["Manila", METRO], ["Quezon City", METRO, "qc"], ["Makati", METRO], ["Pasig", METRO], ["Taguig", METRO],
    ["Pasay", METRO], ["Parañaque", METRO], ["Mandaluyong", METRO], ["San Juan", METRO, "san juan city"],
    ["Caloocan", METRO], ["Las Piñas", METRO], ["Muntinlupa", METRO], ["Marikina", METRO], ["Valenzuela", METRO],
    ["Malabon", METRO], ["Navotas", METRO],
    ["Baguio", "Benguet"], ["Laoag", "Ilocos Norte"], ["Vigan", "Ilocos Sur"], ["Dagupan", "Pangasinan"],
    ["Tuguegarao", "Cagayan"], ["Angeles", "Pampanga"], ["Mabalacat", "Pampanga"], ["Olongapo", "Zambales"],
    ["Cabanatuan", "Nueva Ecija"], ["Malolos", "Bulacan"], ["Antipolo", "Rizal"], ["Calamba", "Laguna"],
    ["San Pablo", "Laguna", "san pablo city"], ["Batangas City", "Batangas"], ["Lipa", "Batangas"],
    ["Tagaytay", "Cavite"], ["Dasmariñas", "Cavite"], ["Bacoor", "Cavite"], ["Imus", "Cavite"],
    ["General Trias", "Cavite"], ["Lucena", "Quezon"], ["Naga", "Camarines Sur"], ["Legazpi", "Albay"],
    ["Puerto Princesa", "Palawan"],
    ["Cebu City", "Cebu"], ["Mandaue", "Cebu"], ["Lapu-Lapu", "Cebu", "lapu lapu"], ["Iloilo City", "Iloilo"],
    ["Bacolod", "Negros Occidental"], ["Dumaguete", "Negros Oriental"], ["Tagbilaran", "Bohol"],
    ["Tacloban", "Leyte"], ["Ormoc", "Leyte"], ["Roxas City", "Capiz"], ["Boracay", "Aklan"],
    ["Davao City", "Davao del Sur", "davao"], ["Cagayan de Oro", "Misamis Oriental", "cdo"],
    ["Zamboanga City", "Zamboanga del Sur", "zamboanga"], ["General Santos", "South Cotabato", "gensan"],
    ["Koronadal", "South Cotabato"], ["Iligan", "Lanao del Norte"], ["Marawi", "Lanao del Sur"],
    ["Cotabato City", "Maguindanao del Norte"], ["Butuan", "Agusan del Norte"], ["Surigao City", "Surigao del Norte"],
    ["Tagum", "Davao del Norte"], ["Pagadian", "Zamboanga del Sur"], ["Dipolog", "Zamboanga del Norte"],
  ];

  // same rule as slug() in routes.js and functions/_shared.js
  const slug = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").slice(0, 70).replace(/^-+|-+$/g, "");
  // how a name is compared: no accents, no case, single spaces, "-" as a space
  const norm = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/[-–]/g, " ").replace(/\./g, "").replace(/\s+/g, " ").trim();

  // [latitude, longitude]: a city's centre, a province's middle; used to put pins on the maps (placemap.js)
  const LL = {
    "Metro Manila": [14.6, 121.0], Abra: [17.57, 120.73], Apayao: [18.01, 121.17], Benguet: [16.56, 120.8],
    Ifugao: [16.83, 121.17], Kalinga: [17.47, 121.35], "Mountain Province": [17.04, 121.11], "Ilocos Norte": [18.17, 120.71],
    "Ilocos Sur": [17.22, 120.57], "La Union": [16.62, 120.38], Pangasinan: [15.9, 120.33], Batanes: [20.45, 121.97],
    Cagayan: [18.0, 121.8], Isabela: [16.98, 122.0], "Nueva Vizcaya": [16.33, 121.17], Quirino: [16.27, 121.54],
    Aurora: [15.98, 121.63], Bataan: [14.64, 120.48], Bulacan: [14.96, 121.03], "Nueva Ecija": [15.58, 121.0],
    Pampanga: [15.08, 120.67], Tarlac: [15.47, 120.51], Zambales: [15.51, 120.07], Batangas: [13.92, 121.1],
    Cavite: [14.27, 120.87], Laguna: [14.17, 121.33], Quezon: [14.03, 122.11], Rizal: [14.6, 121.31],
    Marinduque: [13.4, 121.97], "Occidental Mindoro": [13.1, 120.77], "Oriental Mindoro": [13.05, 121.41], Palawan: [9.9, 118.8],
    Romblon: [12.58, 122.27], Albay: [13.18, 123.53], "Camarines Norte": [14.14, 122.76], "Camarines Sur": [13.53, 123.35],
    Catanduanes: [13.71, 124.24], Masbate: [12.31, 123.53], Sorsogon: [12.97, 124.01],
    Aklan: [11.58, 122.37], Antique: [11.37, 122.06], Capiz: [11.38, 122.63], Guimaras: [10.59, 122.63],
    Iloilo: [10.95, 122.57], "Negros Occidental": [10.2, 122.95], Bohol: [9.85, 124.14], Cebu: [10.45, 123.88],
    "Negros Oriental": [9.63, 123.01], Siquijor: [9.2, 123.56], Biliran: [11.58, 124.47], "Eastern Samar": [11.5, 125.5],
    Leyte: [10.86, 124.88], "Northern Samar": [12.37, 124.73], Samar: [11.8, 125.0], "Southern Leyte": [10.33, 125.17],
    "Zamboanga del Norte": [8.15, 122.99], "Zamboanga del Sur": [7.84, 123.3], "Zamboanga Sibugay": [7.52, 122.31],
    Bukidnon: [8.05, 125.09], Camiguin: [9.17, 124.72], "Lanao del Norte": [7.87, 123.88], "Misamis Occidental": [8.34, 123.71],
    "Misamis Oriental": [8.5, 124.62], "Davao de Oro": [7.31, 126.17], "Davao del Norte": [7.56, 125.65], "Davao del Sur": [6.77, 125.33],
    "Davao Occidental": [6.1, 125.61], "Davao Oriental": [7.32, 126.54], Cotabato: [7.2, 124.84], Sarangani: [5.93, 125.46],
    "South Cotabato": [6.27, 124.86], "Sultan Kudarat": [6.51, 124.42], "Agusan del Norte": [8.95, 125.53], "Agusan del Sur": [8.15, 126.0],
    "Dinagat Islands": [10.13, 125.61], "Surigao del Norte": [9.51, 125.97], "Surigao del Sur": [8.54, 126.11], Basilan: [6.42, 121.99],
    "Lanao del Sur": [7.82, 124.44], "Maguindanao del Norte": [7.22, 124.25], "Maguindanao del Sur": [6.94, 124.42], Sulu: [5.97, 121.03],
    "Tawi-Tawi": [5.13, 119.95],
    Manila: [14.599, 120.984], "Quezon City": [14.676, 121.044], Makati: [14.555, 121.024], Pasig: [14.576, 121.085],
    Taguig: [14.518, 121.051], Pasay: [14.538, 121.0], "Parañaque": [14.479, 121.02], Mandaluyong: [14.579, 121.036],
    "San Juan": [14.602, 121.034], Caloocan: [14.652, 120.973], "Las Piñas": [14.445, 120.983], Muntinlupa: [14.408, 121.042],
    Marikina: [14.651, 121.103], Valenzuela: [14.7, 120.983], Malabon: [14.666, 120.957], Navotas: [14.667, 120.942],
    Baguio: [16.412, 120.599], Laoag: [18.197, 120.594], Vigan: [17.575, 120.387], Dagupan: [16.043, 120.334],
    Tuguegarao: [17.613, 121.727], Angeles: [15.145, 120.587], Mabalacat: [15.223, 120.574], Olongapo: [14.829, 120.282],
    Cabanatuan: [15.486, 120.967], Malolos: [14.844, 120.811], Antipolo: [14.586, 121.176], Calamba: [14.212, 121.165],
    "San Pablo": [14.069, 121.326], "Batangas City": [13.757, 121.058], Lipa: [13.941, 121.164], Tagaytay: [14.115, 120.962],
    "Dasmariñas": [14.329, 120.937], Bacoor: [14.459, 120.944], Imus: [14.43, 120.937], "General Trias": [14.387, 120.882],
    Lucena: [13.937, 121.617], Naga: [13.621, 123.195], Legazpi: [13.139, 123.744], "Puerto Princesa": [9.739, 118.735],
    "Cebu City": [10.316, 123.891], Mandaue: [10.323, 123.922], "Lapu-Lapu": [10.31, 123.949], "Iloilo City": [10.72, 122.562],
    Bacolod: [10.676, 122.951], Dumaguete: [9.307, 123.308], Tagbilaran: [9.648, 123.854], Tacloban: [11.244, 125.004],
    Ormoc: [11.006, 124.607], "Roxas City": [11.585, 122.751], Boracay: [11.968, 121.925],
    "Davao City": [7.19, 125.455], "Cagayan de Oro": [8.454, 124.632], "Zamboanga City": [6.921, 122.079], "General Santos": [6.116, 125.172],
    Koronadal: [6.503, 124.847], Iligan: [8.228, 124.24], Marawi: [7.999, 124.293], "Cotabato City": [7.223, 124.246],
    Butuan: [8.948, 125.543], "Surigao City": [9.789, 125.495], Tagum: [7.448, 125.808], Pagadian: [7.826, 123.437],
    Dipolog: [8.589, 123.341],
  };

  const list = [], bySlug = {}, byName = {};
  const add = (p, names) => {
    p.slug = slug(p.name);
    list.push(p); bySlug[p.slug] = p;
    for (const n of names) byName[norm(n)] = byName[norm(n)] || p;
  };

  add({ name: METRO, group: "Luzon", kind: "metro" }, [METRO, "ncr", "national capital region", "metro manila area"]);
  for (const [group, rows] of Object.entries(PROVINCES))
    for (const [name, ...more] of rows) add({ name, group, kind: "province" }, [name, name + " province", "province of " + name, ...more]);
  for (const [name, parent, ...more] of CITIES) {
    const up = bySlug[slug(parent)], bare = name.replace(/ City$/, "");
    const names = [name, ...more];
    if (bare === name) names.push(name + " city", "city of " + name);
    else names.push("city of " + bare);
    add({ name, group: up.group, kind: "city", parent: up }, names);
  }
  for (const p of list) p.children = list.filter((c) => c.parent === p);
  for (const p of list) p.ll = LL[p.name] || null;

  // the place pages a story belongs on, most specific first
  const cache = new Map();
  const of = (place) => {
    const key = String(place || "");
    if (cache.has(key)) return cache.get(key);
    const out = [];
    for (const part of key.split(/[,;(]|\s\/\s/)) {
      const n = norm(part.replace(/\)/g, ""));
      const p = byName[n] || byName[n.replace(/^(the )?(city|municipality|province) of /, "")];
      if (p && !out.includes(p)) out.push(p);
    }
    for (const p of [...out]) if (p.parent && !out.includes(p.parent)) out.push(p.parent);
    out.sort((a, b) => (a.kind === "city" ? 0 : 1) - (b.kind === "city" ? 0 : 1));
    cache.set(key, out);
    return out;
  };

  // "Cebu City, Cebu" for a city, "Cebu" for a province
  const full = (p) => (p.parent && p.parent.kind !== "metro" ? `${p.name}, ${p.parent.name}` : p.name);
  const about = (p) => p.kind === "metro"
    ? "Latest news from Metro Manila and its cities, from the outlets that cover the capital."
    : `Latest news from ${full(p)}${p.kind === "city" && p.parent?.kind === "metro" ? " in Metro Manila" : `, ${p.group}`}, gathered from the outlets that cover it.`;

  // the patterns a database search uses to find a place's stories (the exact check is of() above):
  // a page's own names and those of the cities inside it, with ñ left as a one-letter wildcard
  const patterns = (p) => {
    const out = new Set();
    for (const q of [p, ...p.children]) for (const [n, hit] of Object.entries(byName))
      if (hit === q) out.add(n.replace(/ /g, "_"));
    for (const q of [p, ...p.children]) if (/ñ/i.test(q.name)) out.add(q.name.toLowerCase().replace(/ñ/g, "_"));
    // "cebu" already finds "cebu city": keep only the shortest patterns
    return [...out].filter((a) => ![...out].some((b) => b !== a && a.includes(b)));
  };

  const REGIONS = ["Luzon", "Visayas", "Mindanao"];
  const region = (s) => REGIONS.find((r) => r.toLowerCase() === String(s || "").toLowerCase()) || null;

  globalThis.SULYAP_PLACES = { MIN, list, bySlug, of, full, about, patterns, slug, REGIONS, region };
})();
