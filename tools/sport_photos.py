"""Build site/photos-sports.js: one photo group per sport, so a tennis story shows tennis, a football story a
pitch, a golf story a course, instead of every sport sharing the athletics track. Freely licensed Commons
photos of the sport's venue or gear (court, net, ball, ring, pool), never a player or a match in progress:
a stock photo must never pose as the game the story reports. Unlike the scene groups, these need not be
in the Philippines (a tennis court looks the same everywhere); Philippine venues are searched first.

Sources, in order: Wikimedia Commons, then Openverse (openly licensed photos from Flickr and other
collections) to add variety, when OPENVERSE_TOKEN is set. Only licences that allow commercial use and need nothing but credit:
CC0, public domain, CC BY, CC BY-SA. Every photo records its URL, original page, photographer, licence,
credit line, commercial-use permission and the date it was retrieved.

  python3 -I tools/sport_photos.py site/photos-sports.js
"""
import datetime, json, os, re, sys, time, urllib.parse, urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import commons_photos as cp  # noqa: E402

# group -> (Commons target count, search phrases); keys match SPORT_OF in site/photos.js
GROUPS = {
    "sp_basketball": (14, ["Smart Araneta Coliseum", "Mall of Asia Arena", "PhilSports Arena", "basketball court Philippines",
                           "basketball hoop", "basketball arena empty", "basketball court outdoor"]),
    "sp_football": (12, ["Rizal Memorial Stadium football", "football pitch", "football stadium empty", "soccer ball grass",
                         "football goal net", "association football stadium"]),
    "sp_tennis": (12, ["Rizal Memorial Tennis Center", "tennis court", "tennis ball court", "tennis net", "hard court tennis",
                       "clay tennis court"]),
    "sp_volleyball": (10, ["volleyball net", "volleyball court indoor", "beach volleyball net", "volleyball ball"]),
    "sp_baseball": (10, ["baseball field", "baseball diamond", "baseball stadium empty", "baseball glove ball", "baseball bat ball"]),
    "sp_golf": (10, ["golf course Philippines", "golf course", "golf green flag", "golf ball tee", "golf fairway"]),
    "sp_boxing": (8, ["boxing ring", "boxing gloves", "boxing ring empty arena", "punching bag gym"]),
    "sp_swimming": (8, ["swimming pool lanes", "olympic swimming pool", "swimming pool Philippines", "competition swimming pool"]),
    "sp_athletics": (8, ["New Clark City athletics stadium", "athletics track", "running track lanes", "athletics stadium"]),
    "sp_pickleball": (6, ["pickleball court", "pickleball paddle", "pickleball"]),
    "sp_billiards": (6, ["billiard table", "pool table balls", "snooker table"]),
    "sp_chess": (6, ["chess board pieces", "chessboard", "chess pieces"]),
    "sp_cycling": (6, ["road bicycle", "velodrome", "cycling road race bicycle"]),
    "sp_motorsport": (6, ["race track circuit", "motor racing circuit", "racing car"]),
    "sp_esports": (6, ["esports arena", "gaming setup", "video game controller"]),
    "sp_martial": (6, ["mixed martial arts cage", "judo mat", "karate dojo"]),
    "sp_arena": (10, ["Smart Araneta Coliseum", "Philippine Arena", "stadium seats", "sports arena interior", "stadium lights"]),
}

# the general list minus words that are normal in sports titles; people and play still excluded
BAD = re.compile(cp.BAD_TITLE.pattern.replace("|concert|festival|march|launch|opening", "")
                 + r"|player|athlete|game \d|match|vs\.?|versus|final|champion|tournament|team|squad|coach|fans|"
                 r"cup \d|league \d|olymp\w* \d|\b(19|20)\d\d\b|nike|adidas|advert|banner|"
                 r"covid|vaccin|church|chapel|theat|construct|install|building|pouring|chair|pros\b|boys|night|"
                 r"\d{6}-[A-Z]-|validation|museu|dusk|asiangames|attack|block|sportsman|racer|soho|man cave", re.I)
# checked by hand: people or the wrong thing under a neutral title
SKIP = {"Laura Robson", "Camille Lacourt 03574", "Natalia Mammadowa (6807685317)", "Azules (172839847)", "Ring (1)",
        "Planetboom's Aimee Evans-Walker at Day 4 of Abundance Tour.", "PATAFA chair Rufus Rodriguez", "The club",
        "BayCityjf0491 18", "Highlands, Tagaytay, Philippines (5757134908)", "Esport Arena",
        "Asylum Arena signage at the former ECW Arena",
        "BRAVE Darius-7",
        "Ben Nosa Ehis standing in boxing ring after professional victory",
        "Brazilian Jiu-Jitsu Gi Competition-Armbar",
        "2300 Arena, Philadelphia",
        "2300 Arena, Philly",
        "2300 Arena Exterior",
        "Aldo Valtierra tags Rogers Mtagwa during their fight at New Alhambra Arena",
        "Between rounds during boxing at New Alhambra Arena",
        "Brazilian Jiu-Jitsu training with CJTF-HOA and French Partners (9406530)",
        "Brazilian Jiu-Jitsu training with CJTF-HOA and French Partners (9406531)",
        "Jiu-jitsu brasileño 20180120 123356",
        "Jiu-jitsu brasileño 20180120 130906",
        "Jiu-jitsu brasileño 20180120 120705",
        "Jiu-jitsu brasileño 20180120 122019",
        "Malloreigh wearing boxing gloves",
        "Paris - Playing chess at the Jardins du Luxembourg - 2966",
        "Ricardo Celis and Bernardo Osuna broadcast boxing from New Alhambra Arena",
        "Rogers Mtagwa boxing Aldo Valtierra at New Alhambra Arena",
        "The Asylum Arena",
        "Video production stage at The Arena for CHIKARA's Aniversario Yang"}


TODAY = datetime.date.today().isoformat()
OPENVERSE = "https://api.openverse.org/v1/images/"
OV_EXTRA = 6  # Openverse photos added to each group after the Commons ones
OV_LICENSE = {"cc0": "CC0", "pdm": "Public domain", "by": "CC BY", "by-sa": "CC BY-SA"}


def record(src, page, by, lic, lic_url, title, site):
    return {"src": src, "by": by, "site": site, "license": lic, "licenseUrl": lic_url or "", "page": page,
            "profile": "", "title": title, "credit": f"{by} / {site} ({lic})", "commercial": True, "retrieved": TODAY}


def openverse(phrase):
    token = os.environ.get("OPENVERSE_TOKEN")  # Openverse refuses scripts without one (free: api.openverse.org)
    if not token:
        return
    q = urllib.parse.urlencode({"q": phrase, "license": ",".join(OV_LICENSE), "license_type": "commercial",
                                "page_size": 40, "mature": "false"})
    req = urllib.request.Request(f"{OPENVERSE}?{q}", headers={"User-Agent": cp.UA, "Authorization": f"Bearer {token}"})
    try:
        d = json.load(urllib.request.urlopen(req, timeout=30))
    except Exception as e:
        print("  openverse", phrase, e, file=sys.stderr)
        return
    for r in d.get("results", []):
        title, by = (r.get("title") or "").strip(), (r.get("creator") or "").strip()[:60]
        w, h = r.get("width") or 0, r.get("height") or 0
        if r.get("source") == "wikimedia" or not title or not by or "http" in by or BAD.search(title) or title in SKIP:
            continue
        if w < 1000 or not (1.25 <= w / max(h, 1) <= 2.1) or not r.get("url", "").startswith("https://"):
            continue
        lic = OV_LICENSE.get(r.get("license"))
        if not lic:
            continue
        if r.get("license_version") and lic.startswith("CC BY"):
            lic += " " + r["license_version"]
        site = "Flickr" if r.get("source") == "flickr" else (r.get("source") or "Openverse").replace("_", " ").title()
        yield record(r["url"], r.get("foreign_landing_url") or r["url"], by, lic, r.get("license_url"), title, site)


def search(phrase):
    d = cp.get({"action": "query", "generator": "search", "gsrsearch": f"{phrase} filetype:bitmap", "gsrnamespace": 6,
                "gsrlimit": 40, "prop": "imageinfo", "iiprop": "url|size|mime|extmetadata", "iiurlwidth": 1200})
    for p in (d.get("query") or {}).get("pages", []):
        ii = (p.get("imageinfo") or [{}])[0]
        title = p.get("title", "")
        if ii.get("mime") != "image/jpeg" or BAD.search(title) or title[5:-4] in SKIP:
            continue
        w, h = ii.get("width", 0), ii.get("height", 0)
        if w < 1400 or not (1.25 <= w / max(h, 1) <= 2.1):
            continue
        md = ii.get("extmetadata") or {}
        lic = cp.strip(md.get("LicenseShortName", {}).get("value"))
        artist = cp.strip(md.get("Artist", {}).get("value"))[:60]
        if not cp.OK_LICENSE.match(lic) or not artist or "http" in artist:
            continue
        yield record(ii.get("thumburl"), ii.get("descriptionurl"), artist, lic,
                     cp.strip(md.get("LicenseUrl", {}).get("value")), title[5:-4], "Wikimedia Commons")


def main(out):
    seen, groups = set(), {}
    for g, (target, phrases) in GROUPS.items():
        picked, series = [], {}
        for ph in phrases:
            for item in search(ph):
                key = re.sub(r"[^a-z]+", " ", re.sub(r"\d+", " ", item["title"].lower())).strip()[:30]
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
        n = len(picked)
        for ph in phrases:  # then Openverse, for variety
            for item in openverse(ph):
                key = re.sub(r"[^a-z]+", " ", re.sub(r"\d+", " ", item["title"].lower())).strip()[:30]
                if item["src"] in seen or series.get(key, 0) >= 2:
                    continue
                series[key] = series.get(key, 0) + 1
                seen.add(item["src"])
                picked.append(item)
                if len(picked) >= n + OV_EXTRA:
                    break
            if len(picked) >= n + OV_EXTRA:
                break
            time.sleep(1.5)
        groups[g] = picked
        print(f"{g}: {n} Commons + {len(picked) - n} Openverse", file=sys.stderr)
    with open(out, "w") as f:
        f.write("// One photo group per sport, freely licensed from Wikimedia Commons (tools/sport_photos.py).\n")
        f.write("window.SULYAP_COMMONS = Object.assign(window.SULYAP_COMMONS || {}, "
                + json.dumps(groups, ensure_ascii=False) + ");\n")


if __name__ == "__main__":
    main(sys.argv[1])
