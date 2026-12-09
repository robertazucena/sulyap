"""Turn each subject photo (tools/subject_sources.json) into several framings, so a small pool of
on-topic photos still gives every story its own picture. Crops are saved as site/photos/subj/*.webp and
listed in site/photos-subjects.js; credits keep the photographer and licence, marked "cropped".
   python3 tools/subject_crops.py <titles.json from the stories table>
"""
import hashlib, io, json, math, os, sys, time, urllib.request, collections
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from subjects_rx import subject

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "site", "photos", "subj")
# (zoom, x, y): zoom 1 = the widest 3:2 crop; x/y = where the window sits (0 left/top .. 1 right/bottom)
FRAMES = [(1, .5, .5), (.74, .15, .5), (.74, .85, .5), (.58, .5, .4), (.58, .2, .7), (.58, .8, .7), (.5, .35, .3), (.5, .65, .3)]

# people: (window height in face heights, sideways shift in window widths); face sits 40% down the window
FACE_FRAMES = [(3.2, 0), (4.6, 0), (2.5, 0), (3.6, -.16), (3.6, .16), (6, 0)]
import cv2, numpy as np
from subjects_rx import RX
from people import PEOPLE
YUNET = os.path.join(os.path.dirname(os.path.abspath(__file__)), "models", "face_detection_yunet_2023mar.onnx")  # opencv_zoo

def face_crops(im, n):
    bgr = cv2.cvtColor(np.array(im), cv2.COLOR_RGB2BGR)
    det = cv2.FaceDetectorYN.create(YUNET, "", (im.width, im.height), 0.8)
    _, faces = det.detect(bgr)
    if faces is None or not len(faces): return []
    faces = sorted(faces, key=lambda f: -f[2] * f[3])
    if len(faces) > 1 and faces[1][2] > .6 * faces[0][2]: return []  # two people of similar size: can't tell who is who
    fx, fy, fw, fh = [float(v) for v in faces[0][:4]]
    if fw < im.width / 30: return []  # only a face in the crowd
    W, H = im.size; out = []
    for k, dx in FACE_FRAMES[:n]:
        h = min(fh * k, H, W / 1.5); w = h * 1.5
        if w < 420: continue  # too small to stay sharp at 1200px
        l = min(max(fx + fw / 2 - w / 2 + dx * w, 0), W - w); t = min(max(fy + fh / 2 - .4 * h, 0), H - h)
        out.append(im.crop((round(l), round(t), round(l + w), round(t + h))).resize((1200, 800), Image.LANCZOS))
    return out

def crops(im, n, frames=FRAMES):
    W, H = im.size
    bw, bh = (W, W / 1.5) if W / H <= 1.5 else (H * 1.5, H)
    for z, x, y in frames[:n]:
        w, h = bw * z, bh * z
        l, t = (W - w) * x, (H - h) * y
        yield im.crop((round(l), round(t), round(l + w), round(t + h))).resize((1200, 800), Image.LANCZOS)

CACHE = os.path.join(ROOT, "tools", ".cache")

def fetch(url):
    """Download once (cached); Commons thumbnails at its standard 1280px step, with backoff on 429."""
    url = url.replace("/1200px-", "/1280px-")
    path = os.path.join(CACHE, hashlib.sha1(url.encode()).hexdigest() + ".jpg")
    if not os.path.exists(path):
        os.makedirs(CACHE, exist_ok=True)
        for i in range(4):
            try:
                req = urllib.request.Request(url, headers={"User-Agent": "SulyapBot/1.0 (news photo credits)"})
                data = urllib.request.urlopen(req, timeout=40).read(); open(path, "wb").write(data); time.sleep(1.5); break
            except Exception as e:
                time.sleep(10 * (i + 1))
        else:
            return None
    try:
        return Image.open(path).convert("RGB")
    except Exception:
        return None

def main(titles):
    raw = open(titles).read(); rows = json.loads(raw[raw.index("{"):raw.rindex("}") + 1])["rows"]
    need = collections.Counter(subject(r["title"]) for r in rows)
    src = json.load(open(os.path.join(ROOT, "tools", "subject_sources.json")))
    src.pop("sara", None)
    src.update(json.load(open(os.path.join(ROOT, "tools", "people_sources.json"))))
    os.makedirs(OUT, exist_ok=True)
    pools = {}
    for g, items in src.items():
        if not need[g]: continue
        if g.startswith("p_"):
            items = items[:max(3, math.ceil(need[g] * 1.5 / 2))] if g != "p_sara" else items  # a few portraits per person is plenty
        n = min(len(FRAMES), max(2, math.ceil(need[g] * 1.5 / max(len(items), 1))))  # 50% headroom for new stories
        pools[g] = []
        for i, it in enumerate(items):
            im = fetch(it["src"])
            if im is None:
                print("skip", it["title"][:40], file=sys.stderr); continue
            for v, c in enumerate(face_crops(im, n) if g.startswith("p_") else crops(im, n)):
                name = f"{g}_{i:02d}_{v}.webp"
                c.save(os.path.join(OUT, name), "WEBP", quality=66)
                pools[g].append({**it, "src": f"photos/subj/{name}", "original": it["src"],
                                 "title": it["title"] + (" (cropped)" if v else "")})
        print(f"{g}: {need[g]} stories, {len(items)} photos x {n} framings = {len(pools[g])}", file=sys.stderr)
    with open(os.path.join(ROOT, "site", "photos-subjects.js"), "w") as f:
        f.write("// On-topic photos, each cropped into several framings (tools/subject_crops.py).\n")
        f.write("window.SULYAP_SUBJECTS = " + json.dumps(pools, ensure_ascii=False) + ";\n")
        # matching rules for the browser: people first (earliest named), then topics
        f.write("window.SULYAP_SUBJECT_RX = " + json.dumps({"people": [[k, v[0]] for k, v in PEOPLE.items()], "topics": RX}) + ";\n")

if __name__ == "__main__":
    main(sys.argv[1])
