"""Build site/photos-commons.js: freely licensed Philippine photos from Wikimedia Commons, grouped like
the story scenes, so every story can get its own photo. Places and things only: titles that suggest
real incidents, people or documents are skipped, because a stock photo must never pose as the event.

  python3 -I tools/commons_photos.py site/photos-commons.js
"""
import json, re, sys, time, urllib.parse, urllib.request

API = "https://commons.wikimedia.org/w/api.php"
UA = "SulyapBot/1.0 (news index; photo credits page)"

# group -> (target count, search phrases)
GROUPS = {
    "law": (110, ["Hall of Justice Philippines", "Sandiganbayan", "Supreme Court of the Philippines building",
                  "Court of Appeals Philippines", "Department of Justice Manila", "Ombudsman Philippines building",
                  "Senate of the Philippines building", "GSIS Building Pasay", "Batasang Pambansa",
                  "Camp Crame", "Camp Aguinaldo", "police station Philippines", "city jail Philippines",
                  "provincial capitol Philippines", "municipal hall Philippines", "Philippine flag pole"]),
    "civic": (110, ["Malacañang Palace", "Manila City Hall", "Quezon City Hall", "city hall Philippines",
                    "provincial capitol Philippines", "municipal hall Philippines", "Quezon Memorial Circle",
                    "Rizal Park Manila", "Intramuros", "National Museum of the Philippines building",
                    "Philippine Post Office building", "Batasang Pambansa", "Philippine International Convention Center",
                    "Commonwealth Avenue Quezon City", "EDSA Shrine", "plaza Philippines town",
                    "Cebu Provincial Capitol", "Davao City Hall", "Iloilo City Hall", "Baguio City Hall"]),
    "pump": (35, ["flooded street Manila", "flooding Quezon City", "flooded road Metro Manila", "Marikina River", "Pasig River floodgate",
                  "drainage canal Manila", "rain Manila street", "flood control Philippines"]),
    "towers": (25, ["Makati skyline", "Bonifacio Global City skyline", "Ortigas Center skyline", "Cebu IT Park",
                    "Ayala Avenue Makati"]),
    "city": (30, ["EDSA traffic", "jeepney Manila street", "Manila street", "Cebu City street", "Davao City street",
                  "Quezon City street", "MRT-3 Manila", "LRT Manila", "Iloilo City street"]),
    "bank": (25, ["Bangko Sentral ng Pilipinas main building", "Philippine Stock Exchange tower", "Philippine peso banknotes",
                  "Philippine peso coins", "bank branch Philippines", "public market Philippines", "Divisoria market"]),
    "storm": (25, ["storm clouds Philippines", "dark clouds sky Philippines", "rain clouds", "rough sea Philippines",
                   "cumulonimbus Philippines", "rainy day Manila", "PAGASA weather station", "sunset clouds Philippines"]),
    "film": (18, ["cinema Philippines", "Manila Metropolitan Theater", "Cultural Center of the Philippines",
                  "movie theater Manila", "concert stage Philippines"]),
    "coast": (18, ["Philippines beach", "fishing boat Philippines", "bangka boat", "port Philippines ferry",
                   "Manila Bay sunset", "Batangas port"]),
    "komiks": (10, ["bookstore Philippines", "library Philippines", "newsstand Philippines", "comics"]),
    "quake": (10, ["Phivolcs", "Taal Volcano", "Mayon Volcano", "earthquake damage church Bohol"]),
    "track": (10, ["Rizal Memorial Sports Complex", "athletics track Philippines", "New Clark City athletics stadium"]),
    "court": (10, ["basketball court Philippines", "Smart Araneta Coliseum", "Mall of Asia Arena", "PhilSports Arena"]),
    "farm": (10, ["rice field Philippines", "rice terraces", "farm Philippines", "coconut plantation Philippines"]),
    "river": (8, ["Pasig River", "river Philippines", "Iloilo River", "Cagayan River"]),
    "pines": (8, ["Baguio pine trees", "Cordillera mountains", "Benguet"]),
    "clinic": (8, ["hospital Philippines", "Philippine General Hospital", "health center Philippines"]),
    "fintech": (8, ["mobile phone Philippines", "ATM Philippines", "Makati office"]),
}

OK_LICENSE = re.compile(r"^(CC0|CC BY(-SA)? \d\.\d|CC BY(-SA)? \d\.\d [A-Za-z ]+|Public domain|PD.*)$", re.I)
BAD_TITLE = re.compile(
    r"protest|rally|funeral|wake|victim|dead|death|body|corpse|accident|crash|fire|burn|blood|arrest|suspect|"
    r"prisoner|inmate|mugshot|portrait|president|senator|mayor|governor|congressman|secretary|justice |judge|"
    r"logo|seal|map|flag of|coat of arms|diagram|chart|document|signature|svg|scan|page|interior of .*room|"
    r"selfie|wedding|nude|child|kids|students|people|crowd|campaign|election|inaug|oath|mass |relief|aid|"
    r"humanitarian|flight|usaid|donat|postcard|soldier|troops|military|navy|marine|war|19[0-8]\d|haiyan|yolanda|"
    r"odette|ondoy|aftermath|damage|destroy|collapse|evacu|papua|tropical|typhoon|cyclone|\d{4}z|lrg|gallery|modis|"
    r"satellite|habagat|carina|fungus|editathon|feminism|meeting|signing|visit|ceremony|conference|award|summit|"
    r"christmas|bbm|pbbm|duterte|marcos|aquino|robredo|binay|estrada|arroyo|ramos|michael|frederick|official|"
    r"bill|budget|appropriations|vigil|parade|concert|festival|march|launch|opening",
    re.I)
# the photo must be in the Philippines: GPS inside the country, or a Philippine place in its title
PH_PLACE = re.compile(r"philippin|pilipinas|manila|quezon|makati|taguig|pasig|pasay|cebu|davao|iloilo|baguio|"
    r"luzon|visayas|mindanao|bulacan|pampanga|cavite|laguna|batangas|rizal|bicol|albay|leyte|samar|bohol|negros|"
    r"palawan|zamboanga|cagayan|ilocos|tarlac|nueva ecija|benguet|marikina|muntinlupa|para[nñ]aque|caloocan|"
    r"mandaluyong|san juan|malabon|navotas|valenzuela|las pi[nñ]as|ortigas|bgc|bonifacio|intramuros|malaca[nñ]ang|"
    r"edsa|cubao|binondo|ermita|malate|tondo|quiapo|sandiganbayan|batasan|camp crame|pagasa|phivolcs|bangko sentral|"
    r"mayon|taal|boracay|siargao|el nido|aklan|antique|capiz|surigao|agusan|cotabato|lanao|sulu|basilan|jf", re.I)
in_ph = lambda c: bool(c) and 4.4 <= c[0]["lat"] <= 21.3 and 116.0 <= c[0]["lon"] <= 127.0


def get(params):
    q = urllib.parse.urlencode({**params, "format": "json", "formatversion": 2})
    req = urllib.request.Request(f"{API}?{q}", headers={"User-Agent": UA})
    for i in range(3):
        try:
            return json.load(urllib.request.urlopen(req, timeout=30))
        except Exception as e:
            print("  retry", e, file=sys.stderr)
            time.sleep(3 * (i + 1))
    return {}


def strip(html):
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", html or "")).strip()


def search(phrase):
    d = get({"action": "query", "generator": "search", "gsrsearch": f"{phrase} filetype:bitmap", "gsrnamespace": 6,
             "gsrlimit": 40, "prop": "imageinfo|coordinates", "colimit": "max", "iiprop": "url|size|mime|extmetadata", "iiurlwidth": 1200})
    for p in (d.get("query") or {}).get("pages", []):
        ii = (p.get("imageinfo") or [{}])[0]
        title = p.get("title", "")
        if ii.get("mime") != "image/jpeg" or BAD_TITLE.search(title):
            continue
        if not (in_ph(p.get("coordinates")) or PH_PLACE.search(title)):
            continue
        w, h = ii.get("width", 0), ii.get("height", 0)
        if w < 1600 or not (1.25 <= w / max(h, 1) <= 2.1):
            continue
        md = ii.get("extmetadata") or {}
        lic = strip(md.get("LicenseShortName", {}).get("value"))
        artist = strip(md.get("Artist", {}).get("value"))[:60]
        if not OK_LICENSE.match(lic) or not artist or "http" in artist:
            continue
        yield {
            "src": ii.get("thumburl"), "by": artist, "site": "Wikimedia Commons", "license": lic,
            "licenseUrl": strip(md.get("LicenseUrl", {}).get("value")) or "",
            "page": ii.get("descriptionurl"), "profile": "", "title": title[5:-4],
        }


def main(out):
    seen, groups, series = set(), {}, {}
    for g, (target, phrases) in GROUPS.items():
        picked = []
        for ph in phrases:
            for item in search(ph):
                key = re.sub(r"[^a-z]+", " ", re.sub(r"^\d+|jf\w*|\d+", " ", item["title"].lower())).strip()[:40]
                if item["src"] in seen or series.get(key, 0) >= 2:
                    continue
                series[key] = series.get(key, 0) + 1
                seen.add(item["src"])
                picked.append(item)
                if len(picked) >= target:
                    break
            if len(picked) >= target:
                break
            time.sleep(1.5)
        groups[g] = picked
        print(f"{g}: {len(picked)} / {target}", file=sys.stderr)
    with open(out, "w") as f:
        f.write("// Freely licensed photos from Wikimedia Commons (tools/commons_photos.py). Credited on each image and on #/credits.\n")
        f.write("window.SULYAP_COMMONS = " + json.dumps(groups, ensure_ascii=False) + ";\n")


if __name__ == "__main__":
    main(sys.argv[1])
