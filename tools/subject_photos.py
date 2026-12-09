"""Subject photo pools (Wikimedia Commons) so a story's photo matches what it is about:
the impeachment trial gets the Senate, lotto stories get PCSO, fuel stories get gas stations...
Reuses the filters in commons_photos.py.   python3 -I tools/subject_photos.py site/photos-subjects.js
"""
import json, os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import commons_photos as C

# subject -> (target, phrases, must be in the Philippines?)
SUBJECTS = {
    "senate": (60, ["Senate of the Philippines", "GSIS Building Pasay", "Senate of the Philippines session hall",
                    "Philippine Senate building", "Senate of the Philippines plenary", "GSIS Complex Pasay",
                    "Senate Philippines facade", "Philippine Senate"], True),
    "house": (15, ["Batasang Pambansa Complex", "House of Representatives of the Philippines building",
                   "Batasang Pambansa session hall", "Batasan Hills Quezon City"], True),
    "courts": (30, ["Supreme Court of the Philippines building", "Sandiganbayan Centennial Building", "Hall of Justice Philippines",
                    "Regional Trial Court Philippines", "Court of Appeals Philippines building", "Padre Faura Manila"], True),
    "icc": (6, ["International Criminal Court building The Hague", "ICC permanent premises Hague"], False),
    "ombudsman": (6, ["Office of the Ombudsman Philippines", "Ombudsman Agham Road Quezon City"], True),
    "palace": (20, ["Malacañang Palace", "Malacañang Palace facade", "Kalayaan Hall Malacañang", "Malacañang Park",
                    "Mabini Hall Malacañang"], True),
    "police": (25, ["police station Philippines", "Camp Crame", "Philippine National Police car", "police mobile Philippines",
                    "PNP station"], True),
    "lotto": (25, ["PCSO lotto outlet", "lotto outlet Philippines", "Philippine Charity Sweepstakes Office building",
                   "PCSO Mandaluyong", "lotto booth Philippines", "STL Philippines"], True),
    "economy": (25, ["public market Philippines", "Divisoria Manila", "Quiapo market", "sari-sari store",
                     "Philippine Statistics Authority", "Carbon Market Cebu", "palengke"], True),
    "fuel": (12, ["gas station Philippines", "Petron station", "Shell gas station Philippines", "Caltex Philippines",
                  "fuel pump Philippines"], True),
    "air": (15, ["Ninoy Aquino International Airport terminal", "Philippine Airlines aircraft", "Cebu Pacific aircraft",
                 "Mactan-Cebu International Airport", "NAIA Terminal 3"], True),
    "sea": (15, ["Philippine Coast Guard vessel", "BRP Teresa Magbanua", "Philippine Coast Guard ship",
                 "fast craft Cebu", "Manila Bay ships", "Port of Cebu"], True),
    "asean": (8, ["Philippine International Convention Center", "ASEAN Summit Manila venue", "PICC Pasay"], True),
    "school": (18, ["University of the Philippines Diliman", "Quezon Hall UP Diliman", "Oblation UP Diliman",
                    "public school Philippines building", "Department of Education Pasig", "campus Philippines university"], True),
    "church": (10, ["Manila Cathedral", "Cebu Metropolitan Cathedral", "Quiapo Church", "Basilica del Santo Niño",
                    "church Philippines facade"], True),
    "volcano": (12, ["Kanlaon Volcano", "Mayon Volcano", "Taal Volcano", "Phivolcs building", "Bulusan Volcano"], True),
}


def main(out):
    seen, series, groups = set(), {}, {}
    for g, (target, phrases, ph_only) in SUBJECTS.items():
        picked = []
        for phrase in phrases:
            for item in C.search(phrase) if ph_only else search_any(phrase):
                key = C.re.sub(r"[^a-z]+", " ", C.re.sub(r"^\d+|jf\w*|\d+", " ", item["title"].lower())).strip()[:40]
                if item["src"] in seen or series.get(key, 0) >= 3:
                    continue
                series[key] = series.get(key, 0) + 1
                seen.add(item["src"]); picked.append(item)
                if len(picked) >= target: break
            if len(picked) >= target: break
            time.sleep(1.5)
        groups[g] = picked
        print(f"{g}: {len(picked)} / {target}", file=sys.stderr)
    with open(out, "w") as f:
        f.write("// Subject photo pools from Wikimedia Commons (tools/subject_photos.py).\n")
        f.write("window.SULYAP_SUBJECTS = " + json.dumps(groups, ensure_ascii=False) + ";\n")


def search_any(phrase):
    # like C.search but without the Philippines-only rule (e.g. the ICC in The Hague)
    keep = C.PH_PLACE
    C.PH_PLACE = C.re.compile(r".")
    try:
        yield from C.search(phrase)
    finally:
        C.PH_PLACE = keep


if __name__ == "__main__":
    main(sys.argv[1])
