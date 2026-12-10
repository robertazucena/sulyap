"""Poll candidates -> one licensed portrait each from Wikimedia Commons, cropped square on the face.
Writes site/photos/poll/<key>.webp and site/poll-photos.js (with photographer + licence for credits).
   python3 -I tools/poll_photos.py            # all candidates
   python3 -I tools/poll_photos.py p_go 2     # one candidate, take the 3rd usable photo instead
Keys match poll_candidates.person_key.
"""
import io, json, os, re, sys, time, urllib.request, urllib.error
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cv2, numpy as np
from PIL import Image
from people import portraits, pages, TWO
import commons_photos as C
import urllib.parse

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "site", "photos", "poll")
JS = os.path.join(ROOT, "site", "poll-photos.js")
YUNET = os.path.join(os.path.dirname(os.path.abspath(__file__)), "models", "face_detection_yunet_2023mar.onnx")
SIZE = 480
# never a ballot photo: police and court pictures are unfair to a candidate
UNFAIR = re.compile(r"mugshot|mug shot|booking|arrest|detention|detained|jail|custody|handcuff|inquest"
                    # a photo of someone else in a story about them (e.g. their lawyer at a press conference)
                    r"|lawyer|counsel|complaint filed by", re.I)
# other names people are filed under on Commons, tried when the main name finds nothing usable
ALT = {"p_teodoro": ["Gilberto Teodoro Jr.", "Gibo Teodoro"], "p_angara": ["Juan Edgardo Angara", "Edgardo Angara Jr."],
       "p_escudero": ["Francis Escudero"], "p_legarda": ["Loren Legarda"], "p_lapid": ["Mark Lapid"],
       "p_go": ["Christopher Lawrence Go"], "p_baste": ["Baste Duterte"], "p_pimentel": ["Aquilino Pimentel III"],
       "p_ejercito": ["Joseph Victor Ejercito"], "p_revilla": ["Ramon Revilla Jr."], "p_delima": ["Leila De Lima"],
       "p_mvillar": ["Mark A. Villar"], "p_roxas": ["Mar Roxas", "Manuel Roxas II"], "p_rgatchalian": ["Rex Gatchalian"],
       "p_abalos": ["Benjamin Abalos Jr."], "p_recto": ["Ralph Recto"], "p_tolentino": ["Francis Tolentino"]}
VETTED = os.path.join(os.path.dirname(os.path.abspath(__file__)), "people_sources.json")  # portraits already checked for the stories

from poll_candidates import PEOPLE as CANDIDATES  # key -> (Commons search name, surname, first-name regex)


def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": "SulyapPhotoTool/1.0 (news site photo credits)"})
    for wait in (0, 20, 60, 120):          # Wikimedia rate limit: back off and retry
        time.sleep(wait)
        try: return Image.open(io.BytesIO(urllib.request.urlopen(req, timeout=40).read())).convert("RGB")
        except urllib.error.HTTPError as e:
            if e.code != 429: raise
    raise RuntimeError("still rate limited")


def wiki_lead(name):
    """The lead photo of the person's English Wikipedia article, if it is a free file on Commons."""
    q = urllib.parse.urlencode({"action": "query", "prop": "pageimages", "piprop": "name", "titles": name, "redirects": 1, "format": "json", "formatversion": 2})
    req = urllib.request.Request(f"https://en.wikipedia.org/w/api.php?{q}", headers={"User-Agent": C.UA})
    try: fn = (json.load(urllib.request.urlopen(req, timeout=30))["query"]["pages"][0] or {}).get("pageimage")
    except Exception: return []
    if not fn: return []
    out = []
    for p in pages({"titles": "File:" + fn}):
        ii = (p.get("imageinfo") or [{}])[0]; md = ii.get("extmetadata") or {}
        lic = C.strip(md.get("LicenseShortName", {}).get("value")); artist = C.strip(md.get("Artist", {}).get("value"))[:60]
        if not ii.get("thumburl") or not C.OK_LICENSE.match(lic or ""): continue
        out.append({"src": ii["thumburl"], "by": artist or "Unknown", "site": "Wikimedia Commons", "license": lic,
                    "licenseUrl": C.strip(md.get("LicenseUrl", {}).get("value")) or "", "page": ii.get("descriptionurl"),
                    "profile": "", "title": p.get("title", "")[5:-4], "lead": True})
    return out


def face_square(im):
    # detect on a copy at most 640px across: the detector misses very large faces in big photos
    sc = min(1.0, 640 / max(im.width, im.height))
    small = im.resize((max(1, int(im.width * sc)), max(1, int(im.height * sc)))) if sc < 1 else im
    bgr = cv2.cvtColor(np.array(small), cv2.COLOR_RGB2BGR)
    det = cv2.FaceDetectorYN.create(YUNET, "", (small.width, small.height), 0.8)
    _, faces = det.detect(bgr)
    if faces is None or not len(faces): return None
    faces = np.array([[v / sc for v in f[:4]] + list(f[4:]) for f in faces])
    faces = sorted(faces, key=lambda f: -f[2] * f[3])
    if len(faces) > 1 and faces[1][2] > .6 * faces[0][2]: return None  # two people: can't tell who is who
    fx, fy, fw, fh = [float(v) for v in faces[0][:4]]
    if fh < 45: return None                                              # face too small to crop sharply
    side = min(fh * 2.7, im.width, im.height)
    cx, cy = fx + fw / 2, fy + fh / 2
    x0 = min(max(cx - side / 2, 0), im.width - side)
    y0 = min(max(cy - side * .42, 0), im.height - side)
    return im.crop((int(x0), int(y0), int(x0 + side), int(y0 + side))).resize((SIZE, SIZE), Image.LANCZOS)


def run(key, skip=0):
    name, sur, must = CANDIDATES[key]
    vetted = json.load(open(VETTED)).get(key, []) if os.path.exists(VETTED) else []
    found = wiki_lead(name) + vetted + portraits(name, sur, want=12)
    if not found:                            # an empty answer is usually the rate limit: wait and ask once more
        time.sleep(45); found = portraits(name, sur, want=8)
    for alt in ALT.get(key, []):
        if len(found) >= 3: break
        time.sleep(4); found += portraits(alt, sur, want=6)
    for p in found:
        if UNFAIR.search(p["title"]) or (not p.get("lead") and (not re.search(must, p["title"], re.I) or TWO.search(p["title"]))): continue
        try: sq = face_square(fetch(p["src"]))
        except Exception as e: print(key, "fetch failed", e, file=sys.stderr); continue
        if sq is None: continue
        if skip: skip -= 1; continue
        os.makedirs(OUT, exist_ok=True)
        sq.save(os.path.join(OUT, key + ".webp"), "WEBP", quality=82)
        return {"src": f"photos/poll/{key}.webp", "name": name, "by": p["by"], "license": p["license"],
                "licenseUrl": p["licenseUrl"], "page": p["page"], "site": "Wikimedia Commons"}
    return None


def save(have):
    open(JS, "w").write("// Poll candidate portraits from Wikimedia Commons, cropped square (tools/poll_photos.py). Credited on #/poll.\n"
                        "window.SULYAP_POLL_PHOTOS = " + json.dumps(have, ensure_ascii=False, indent=0) + ";\n")


if __name__ == "__main__":
    have = {}
    if os.path.exists(JS):
        have = json.loads(open(JS).read().split("=", 1)[1].rstrip().rstrip(";"))
    if len(sys.argv) > 1 and sys.argv[1] == "--all": keys, skip = list(CANDIDATES), 0   # redo everyone (keeps the old photo if nothing new)
    else:
        keys = [sys.argv[1]] if len(sys.argv) > 1 else [k for k in CANDIDATES if k not in have]
        skip = int(sys.argv[2]) if len(sys.argv) > 2 else 0
    for k in keys:
        r = run(k, skip)
        print(k, "ok" if r else "NO PHOTO", (r or {}).get("page", ""), file=sys.stderr)
        if r: have[k] = r
        save(have)
        time.sleep(4)

