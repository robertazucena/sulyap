"""People named in headlines -> licensed portraits from Wikimedia Commons (tools/people_sources.json).
A story about a person shows the person (subject_crops.py frames each photo on the detected face).
   python3 -I tools/people.py
"""
import json, os, re, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import commons_photos as C

# key: (headline regex, full name on Commons, surname that must be in the file title)
PEOPLE = {
    "p_sara": (r"sara duterte|\bvp duterte|vice president duterte|\bvp sara|\bduterte\b(?!.*\bicc\b)", "Sara Duterte", "duterte"),
    "p_rodrigo": (r"rodrigo duterte|\bicc\b.*duterte|duterte.*\bicc\b|former president duterte", "Rodrigo Duterte", "duterte"),
    "p_marcos": (r"\bmarcos\b|bongbong", "Bongbong Marcos", "marcos"),
    "p_padilla": (r"\bpadilla\b", "Robin Padilla", "padilla"),
    "p_lacson": (r"\blacson\b", "Panfilo Lacson", "lacson"),
    "p_romualdez": (r"\bromualdez\b", "Martin Romualdez", "romualdez"),
    "p_trillanes": (r"\btrillanes\b", "Antonio Trillanes", "trillanes"),
    "p_diokno": (r"\bdiokno\b", "Chel Diokno", "diokno"),
    "p_cayetano": (r"\bcayetano\b", "Alan Peter Cayetano", "cayetano"),
    "p_escudero": (r"\bescudero\b", "Chiz Escudero", "escudero"),
    "p_legarda": (r"\blegarda\b", "Loren Legarda", "legarda"),
    "p_marcoleta": (r"\bmarcoleta\b", "Rodante Marcoleta", "marcoleta"),
    "p_quiboloy": (r"\bquiboloy\b", "Apollo Quiboloy", "quiboloy"),
    "p_leviste": (r"\bleviste\b", "Leandro Leviste", "leviste"),
    "p_estrada": (r"\bestrada\b", "Jinggoy Estrada", "estrada"),
    "p_gatchalian": (r"\bgatchalian\b", "Win Gatchalian", "gatchalian"),
    "p_pangilinan": (r"\bpangilinan\b", "Kiko Pangilinan", "pangilinan"),
    "p_delarosa": (r"\bdela rosa\b|\bbato\b", "Ronald dela Rosa", "rosa"),
    "p_panelo": (r"\bpanelo\b", "Salvador Panelo", "panelo"),
    "p_cusi": (r"\bcusi\b", "Alfonso Cusi", "cusi"),
    "p_trump": (r"\btrump\b", "Donald Trump", "trump"),
    "p_pope": (r"pope leo", "Pope Leo XIV", "leo"),
    "p_pattinson": (r"pattinson", "Robert Pattinson", "pattinson"),
    "p_caine": (r"michael caine", "Michael Caine", "caine"),
    "p_buffett": (r"buffett", "Warren Buffett", "buffett"),
    "p_cyrus": (r"miley cyrus", "Miley Cyrus", "cyrus"),
    "p_taylor": (r"andy taylor", "Andy Taylor (guitarist)", "taylor"),
    "p_miller": (r"frank miller", "Frank Miller", "miller"),
    "p_tuan": (r"mark tuan", "Mark Tuan", "tuan"),
    "p_mikha": (r"mikha", "Mikha Lim", "mikha"),
    "p_abay": (r"dong abay", "Dong Abay", "abay"),
}
# the file title must also carry a first name or alias, to keep out namesakes
MUST = {"p_sara": "sara", "p_rodrigo": "rodrigo|digong", "p_marcos": "bongbong|marcos jr|bbm", "p_padilla": "robin", "p_lacson": "panfilo|ping", "p_romualdez": "martin", "p_trillanes": "antonio|sonny|trillanes iv", "p_diokno": "chel", "p_cayetano": "alan", "p_escudero": "chiz|francis", "p_legarda": "loren", "p_marcoleta": "rodante", "p_quiboloy": "apollo", "p_leviste": "leandro", "p_estrada": "jinggoy", "p_gatchalian": "win|sherwin", "p_pangilinan": "kiko|francis", "p_delarosa": "dela rosa|bato", "p_panelo": "salvador|sal ", "p_cusi": "alfonso", "p_trump": "donald", "p_pope": "leo xiv|prevost", "p_pattinson": "robert", "p_caine": "michael", "p_buffett": "warren", "p_cyrus": "miley", "p_taylor": "andy taylor", "p_miller": "frank miller", "p_tuan": "mark", "p_mikha": "mikha", "p_abay": "dong"}
# one person per photo: titles naming someone else too ("X and Y", "X with Y") are skipped
TWO = re.compile(r"\band\b|\bwith\b|&|,\s*(sen|rep|sec|mayor|gov|atty)\.?\s", re.I)
BAD = re.compile(r"collage|rally|protest|signature|logo|poster|tomb|grave|mausoleum|house of|residence|ancestral|monument|statue|mural|caricature|cartoon|family|wedding|funeral", re.I)


def pages(params):
    d = C.get({"action": "query", "prop": "imageinfo", "iiprop": "url|size|mime|extmetadata", "iiurlwidth": 1200, **params})
    return (d.get("query") or {}).get("pages", [])


def portraits(name, sur, want=6):
    out, seen = [], set()
    for params in ({"generator": "categorymembers", "gcmtitle": f"Category:{name}", "gcmtype": "file", "gcmlimit": 100},
                   {"generator": "search", "gsrsearch": f"{name} filetype:bitmap", "gsrnamespace": 6, "gsrlimit": 50}):
        for p in pages(params):
            ii = (p.get("imageinfo") or [{}])[0]; title = p.get("title", "")
            if ii.get("mime") != "image/jpeg" or sur not in title.lower() or BAD.search(title) or ii.get("width", 0) < 600:
                continue
            md = ii.get("extmetadata") or {}
            lic = C.strip(md.get("LicenseShortName", {}).get("value")); artist = C.strip(md.get("Artist", {}).get("value"))[:60]
            if not C.OK_LICENSE.match(lic) or not artist or "http" in artist or ii["thumburl"] in seen:
                continue
            seen.add(ii["thumburl"])
            out.append({"src": ii["thumburl"], "by": artist, "site": "Wikimedia Commons", "license": lic,
                        "licenseUrl": C.strip(md.get("LicenseUrl", {}).get("value")) or "", "page": ii.get("descriptionurl"),
                        "profile": "", "title": title[5:-4]})
        if len(out) >= want: break
        time.sleep(1.5)
    return out[:want * 2]


if __name__ == "__main__":
    res = {}
    for k, (_, name, sur) in PEOPLE.items():
        res[k] = [x for x in portraits(name, sur) if re.search(MUST[k], x["title"], re.I) and not TWO.search(x["title"])]; print(k, len(res[k]), file=sys.stderr); time.sleep(1.5)
    json.dump(res, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "people_sources.json"), "w"), ensure_ascii=False, indent=0)
