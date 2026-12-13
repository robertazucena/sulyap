"""Save each outlet's own site icon (apple-touch-icon / largest favicon) to site/logos/<slug>.<ext>
and write site/logos.js mapping outlet name -> file. Used only to identify the outlet next to a link to it.

  python3 -I tools/outlet_logos.py site
"""
import json, re, sys, urllib.parse, urllib.request

OUTLETS = {
    "Philippine Daily Inquirer": "https://www.inquirer.net",
    "Rappler": "https://www.rappler.com",
    "GMA News": "https://www.gmanetwork.com/news",
    "Philstar": "https://www.philstar.com",
    "Manila Bulletin": "https://mb.com.ph",
    "The Manila Times": "https://www.manilatimes.net",
    "BusinessWorld": "https://www.bworldonline.com",
    "SunStar": "https://www.sunstar.com.ph",
    "Cebu Daily News": "https://cebudailynews.inquirer.net",
    "Panay News": "https://www.panaynews.net",
    "MindaNews": "https://www.mindanews.com",
    "Punto Central Luzon": "https://punto.com.ph",
    "iOrbit News": "https://iorbitnews.com",
    "Bicol Mail": "https://www.bicolmail.net",
    "Zigzag Weekly": "https://www.zigzagweekly.net",
    # The Freeman is left out: its pages carry the Philstar icon, so it uses the default badge.
    "Digicast Negros": "https://digicastnegros.com",
    "Visayan Daily Star": "https://visayandailystar.com",
    # Mindanao Times is left out: its site icon is the WordPress default, so it uses the default badge.
    "Newsline Philippines": "https://newsline.ph",
    "Davao Today": "https://davaotoday.com",
}
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36"


def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "*/*"})
    with urllib.request.urlopen(req, timeout=20) as r:
        return r.read(), r.headers.get("Content-Type", ""), r.geturl()


def candidates(home):
    out = []
    try:
        html, _, final = fetch(home)
        html = html.decode("utf-8", "replace")
        for tag in re.findall(r"<link[^>]+>", html, re.I):
            rel = (re.search(r'rel=["\']([^"\']+)', tag, re.I) or [None, ""])[1].lower()
            href = (re.search(r'href=["\']([^"\']+)', tag, re.I) or [None, ""])[1]
            if not href or "icon" not in rel:
                continue
            size = re.search(r'sizes=["\'](\d+)x', tag, re.I)
            score = int(size.group(1)) if size else (180 if "apple" in rel else 32)
            if href.endswith(".svg"):
                score = 150
            out.append((score, urllib.parse.urljoin(final, html_unescape(href))))
    except Exception as e:
        print("  page:", e, file=sys.stderr)
    root = "{0.scheme}://{0.netloc}".format(urllib.parse.urlparse(home))
    out += [(170, root + "/apple-touch-icon.png"), (16, root + "/favicon.ico")]
    return [u for _, u in sorted(out, key=lambda x: -x[0])]


def html_unescape(s):
    return s.replace("&amp;", "&")


def main(site):
    logos = {}
    for name, home in OUTLETS.items():
        slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
        for url in candidates(home):
            try:
                data, ctype, _ = fetch(url)
            except Exception:
                continue
            ext = "svg" if "svg" in ctype or url.endswith(".svg") else "png" if data[:8] == b"\x89PNG\r\n\x1a\n" else \
                  "ico" if data[:4] == b"\x00\x00\x01\x00" else "jpg" if data[:3] == b"\xff\xd8\xff" else \
                  "webp" if data[8:12] == b"WEBP" else "gif" if data[:3] == b"GIF" else None
            if not ext or len(data) < 300:
                continue
            path = f"logos/{slug}.{ext}"
            if ext in ("png", "jpg", "webp", "gif", "ico"):
                # shown at 52px at most: keep a 128px WebP (sharp on 2x screens, a few KB)
                from PIL import Image
                import io
                im = Image.open(io.BytesIO(data)).convert("RGBA"); im.thumbnail((128, 128), Image.LANCZOS)
                path = f"logos/{slug}.webp"; im.save(f"{site}/{path}", "WEBP", quality=88, method=6)
            else:
                open(f"{site}/{path}", "wb").write(data)
            logos[name] = path
            print(f"{name}: {path} ({len(data)} B) from {url}", file=sys.stderr)
            break
        else:
            print(f"{name}: NOT FOUND", file=sys.stderr)
    with open(f"{site}/logos.js", "w") as f:
        f.write("// Each outlet's own site icon, shown beside links to that outlet (tools/outlet_logos.py).\n")
        f.write("window.SULYAP_LOGOS = " + json.dumps(logos, indent=1) + ";\n")


if __name__ == "__main__":
    main(sys.argv[1])
