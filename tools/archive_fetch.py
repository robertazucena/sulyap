"""Fetch past items (headline, the feed's short summary, link, date) from paged WordPress feeds
and write SQL that adds them to `articles`. Never fetches article pages or bodies.

  python3 -I tools/archive_fetch.py 2026-11-09 out.sql
Then: supabase db query --remote=<ref> --yes -f out.sql

Archive items get fetched_at = their published_at, so the live 2-hourly job never groups them;
the newsroom function's `archive` step drafts them one news day at a time.
"""
import html, re, sys, time, urllib.request
from datetime import datetime, timezone, timedelta
from email.utils import parsedate_to_datetime

# feed -> source name in the `sources` table
FEEDS = {
    "https://www.rappler.com/feed/": "Rappler",
    "https://newsinfo.inquirer.net/feed": "Philippine Daily Inquirer",
    "https://cebudailynews.inquirer.net/feed": "Cebu Daily News",
    "https://www.panaynews.net/feed/": "Panay News",
}
UA = "SulyapBot/1.0 (news index; links back to publishers)"
MAX_PAGES = 200


def clean(s):
    s = re.sub(r"<!\[CDATA\[([\s\S]*?)\]\]>", r"\1", s or "")
    s = re.sub(r"<[^>]+>", " ", s)
    return re.sub(r"\s+", " ", html.unescape(s)).strip()


def tag(block, name):
    m = re.search(rf"<{name}(?:\s[^>]*)?>([\s\S]*?)</{name}>", block, re.I)
    return m.group(1) if m else ""


def items(xml):
    for b in re.findall(r"<item[\s>][\s\S]*?</item>", xml, re.I):
        title, url = clean(tag(b, "title"))[:300], clean(tag(b, "link"))
        if not title or not re.match(r"https?://", url):
            continue
        try:
            at = parsedate_to_datetime(clean(tag(b, "pubDate"))).astimezone(timezone.utc)
        except Exception:
            continue
        yield url, title, clean(tag(b, "description"))[:400], at


def q(s):
    return "'" + s.replace("'", "''") + "'"


def main(start, out):
    cutoff = datetime.fromisoformat(start).replace(tzinfo=timezone(timedelta(hours=8))).astimezone(timezone.utc)
    rows = {}
    for feed, source in FEEDS.items():
        n0 = len(rows)
        for page in range(2, MAX_PAGES + 1):  # page 1 = the live feed, already collected
            req = urllib.request.Request(f"{feed}?paged={page}", headers={"User-Agent": UA})
            try:
                xml = urllib.request.urlopen(req, timeout=25).read().decode("utf-8", "replace")
            except Exception as e:
                print(f"  {source} p{page}: {e}", file=sys.stderr)
                time.sleep(3)
                continue
            got = list(items(xml))
            if not got:
                break
            for url, title, summary, at in got:
                if at >= cutoff:
                    rows.setdefault(url, (source, title, summary, at))
            if min(a for *_, a in got) < cutoff:
                break
            time.sleep(1)
        print(f"{source}: {len(rows) - n0} items, to page {page}", file=sys.stderr)

    with open(out, "w") as f:
        f.write("insert into articles (source_id, url, title, summary, published_at, fetched_at)\n"
                "select s.id, v.url, v.title, nullif(v.summary, ''), v.at::timestamptz, v.at::timestamptz\n"
                "from (values\n")
        f.write(",\n".join(f"({q(src)}, {q(u)}, {q(t)}, {q(sm)}, {q(at.isoformat())})"
                           for u, (src, t, sm, at) in rows.items()))
        f.write("\n) as v(source, url, title, summary, at)\njoin sources s on s.name = v.source\n"
                "on conflict (url) do nothing;\n")
    print(f"wrote {len(rows)} rows to {out}", file=sys.stderr)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
