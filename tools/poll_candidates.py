"""2028 reader-poll candidate lists, taken from Pulse Asia's "September 2026 Nationwide Survey on the
May 2028 Elections" (fieldwork Sept 17-24, 2026; 2,400 adults; +/-2% at 95% confidence; released Oct 12, 2026):
https://pulseasia.ph/wp-content/uploads/2026/10/MR1-UB2026-3-MR-on-the-May-2028-Elections-Final.pdf
Each entry: (key, name shown, role as Pulse Asia gives it, Pulse Asia %, Commons search name, surname, first-name regex).
   python3 tools/poll_candidates.py > seed.sql     # SQL that loads them into poll_candidates
"""
SOURCE = "Pulse Asia, Sept 17–24, 2026"
SOURCE_URL = "https://pulseasia.ph/wp-content/uploads/2026/10/MR1-UB2026-3-MR-on-the-May-2028-Elections-Final.pdf"

PRESIDENT = [
    ("p_sara", "Sara Duterte", "Vice President", 50, "Sara Duterte", "duterte", r"sara"),
    ("p_robredo", "Leni Robredo", "Naga City Mayor", 26, "Leni Robredo", "robredo", r"leni|maria leonor"),
    ("p_rtulfo", "Raffy Tulfo", "Senator", 12, "Raffy Tulfo", "tulfo", r"raffy|raffaelito"),
    ("p_hontiveros", "Risa Hontiveros", "Senator", 3, "Risa Hontiveros", "hontiveros", r"risa|ana theresia"),
    ("p_teodoro", "Gibo Teodoro", "Defense Secretary", 1, "Gilberto Teodoro", "teodoro", r"gilberto|gibo"),
    ("p_dizon", "Vince Dizon", "Public Works Secretary", 1, "Vince Dizon", "dizon", r"vince|vivencio"),
    ("p_magalong", "Benjamin Magalong", "Baguio City Mayor", 0.3, "Benjamin Magalong", "magalong", r"benjamin|benjie"),
]
VP = [
    ("p_go", "Bong Go", "Senator", 31, "Bong Go", "go", r"bong go|christopher (lawrence )?go"),
    ("p_padilla", "Robin Padilla", "Senator", 19, "Robin Padilla", "padilla", r"robin"),
    ("p_aquino", "Bam Aquino", "Senator", 17, "Bam Aquino", "aquino", r"\bbam\b|paolo benigno"),
    ("p_poe", "Grace Poe", "Former Senator", 14, "Grace Poe", "poe", r"grace"),
    ("p_etulfo", "Erwin Tulfo", "Senator", 10, "Erwin Tulfo", "tulfo", r"erwin"),
    ("p_pangilinan", "Kiko Pangilinan", "Senator", 3, "Kiko Pangilinan", "pangilinan", r"kiko|francis"),
    ("p_torre", "Nicolas Torre III", "MMDA General Manager", 0.3, "Nicolas Torre", "torre", r"nicolas|nic\b"),
]
# Table 6, all 66 names as Pulse Asia lists them (multiple response, up to 12). Roles only where the release states them.
SENATOR = [
    ("p_poe", "Grace Poe", "Former Senator", 50.2, "Grace Poe", "poe", r"grace"),
    ("p_cayetano", "Alan Peter Cayetano", "Senator", 46.5, "Alan Peter Cayetano", "cayetano", r"alan"),
    ("p_padilla", "Robin Padilla", "Senator", 45.9, "Robin Padilla", "padilla", r"robin"),
    ("p_rtulfo", "Raffy Tulfo", "Senator", 44.4, "Raffy Tulfo", "tulfo", r"raffy|raffaelito"),
    ("p_baste", "Baste Duterte", "Davao City Mayor", 37.2, "Sebastian Duterte", "duterte", r"sebastian|baste"),
    ("p_pacquiao", "Manny Pacquiao", "Former Senator", 36.5, "Manny Pacquiao", "pacquiao", r"manny|emmanuel"),
    ("p_legarda", "Loren Legarda", "Senator", 33.0, "Loren Legarda", "legarda", r"loren"),
    ("p_binay", "Nancy Binay", "Makati City Mayor", 31.7, "Nancy Binay", "binay", r"nancy"),
    ("p_escudero", "Chiz Escudero", "Senate President", 30.1, "Chiz Escudero", "escudero", r"chiz|francis"),
    ("p_angara", "Sonny Angara", "Education Secretary", 26.3, "Sonny Angara", "angara", r"sonny|juan edgardo"),
    ("p_btulfo", "Ben Tulfo", None, 21.5, "Ben Tulfo", "tulfo", r"\bben\b"),
    ("p_lapid", "Mark Lapid", "TIEZA COO", 19.8, "Mark Lapid", "lapid", r"mark"),
    ("p_estrada", "Jinggoy Estrada", "Senator", 18.2, "Jinggoy Estrada", "estrada", r"jinggoy"),
    ("p_revillame", "Willie Revillame", None, 17.7, "Willie Revillame", "revillame", r"willie"),
    ("p_defensor", "Mike Defensor", "Former Party-List Representative", 16.9, "Mike Defensor", "defensor", r"mike|michael"),
    ("p_mvillar", "Mark Villar", None, 16.6, "Mark Villar", "villar", r"mark"),
    ("p_roxas", "Mar Roxas", None, 16.5, "Mar Roxas", "roxas", r"\bmar\b|manuel"),
    ("p_ejercito", "JV Ejercito", None, 15.5, "JV Ejercito", "ejercito", r"\bjv\b|joseph victor"),
    ("p_pimentel", "Koko Pimentel", None, 14.2, "Koko Pimentel", "pimentel", r"koko|aquilino"),
    ("p_rgatchalian", "Rex Gatchalian", None, 14.1, "Rex Gatchalian", "gatchalian", r"\brex\b"),
    ("p_revilla", "Bong Revilla", None, 13.8, "Bong Revilla", "revilla", r"bong|ramon"),
    ("p_abalos", "Benhur Abalos", None, 13.7, "Benhur Abalos", "abalos", r"benhur|benjamin"),
    ("p_diokno", "Chel Diokno", None, 11.8, "Chel Diokno", "diokno", r"chel"),
    ("p_tolentino", "Francis Tolentino", None, 11.5, "Francis Tolentino", "tolentino", r"francis"),
    ("p_recto", "Ralph Recto", "Executive Secretary", 11.4, "Ralph Recto", "recto", r"ralph"),
    ("p_delima", "Leila de Lima", None, 11.2, "Leila de Lima", "lima", r"leila"),
    ("p_bondoc", "Jimmy Bondoc", None, 10.4, "Jimmy Bondoc", "bondoc", r"jimmy"),
    ("p_salvador", "Phillip Salvador", None, 10.3, "Phillip Salvador", "salvador", r"phillip"),
    ("p_teodoro", "Gibo Teodoro", "Defense Secretary", 10.2, "Gilberto Teodoro", "teodoro", r"gilberto|gibo"),
    ("p_sanchez", "Korina Sanchez", None, 8.3, "Korina Sanchez", "sanchez", r"korina"),
    ("p_failon", "Ted Failon", None, 7.8, "Ted Failon", "failon", r"\bted\b"),
    ("p_dizon", "Vince Dizon", "Public Works Secretary", 7.2, "Vince Dizon", "dizon", r"vince|vivencio"),
    ("p_vrodriguez", "Vic Rodriguez", None, 6.9, "Vic Rodriguez", "rodriguez", r"\bvic\b|victor"),
    ("p_remulla", "Jonvic Remulla", None, 6.8, "Jonvic Remulla", "remulla", r"jonvic|juanito victor"),
    ("p_belmonte", "Joy Belmonte", None, 6.0, "Joy Belmonte", "belmonte", r"\bjoy\b|josefina"),
    ("p_sotto", "Lala Sotto", None, 4.9, "Lala Sotto", "sotto", r"lala"),
    ("p_hmendoza", "Heidi Mendoza", None, 4.0, "Heidi Mendoza", "mendoza", r"heidi"),
    ("p_lambino", "Raul Lambino", None, 3.6, "Raul Lambino", "lambino", r"raul"),
    ("p_magalong", "Benjamin Magalong", "Baguio City Mayor", 3.3, "Benjamin Magalong", "magalong", r"benjamin|benjie"),
    ("p_casino", "Teddy Casiño", None, 3.1, "Teddy Casiño", "casi", r"teddy|teodoro"),
    ("p_zamora", "Francis Zamora", None, 2.6, "Francis Zamora", "zamora", r"francis"),
    ("p_mata", "Marites Mata", None, 2.4, "Marites Mata", "mata", r"marites"),
    ("p_alvarez", "Bebot Alvarez", None, 2.3, "Pantaleon Alvarez", "alvarez", r"bebot|pantaleon"),
    ("p_guanzon", "Bing Guanzon", None, 2.2, "Rowena Guanzon", "guanzon", r"bing|rowena"),
    ("p_espiritu", "Luke Espiritu", None, 1.9, "Luke Espiritu", "espiritu", r"luke"),
    ("p_ridon", "Terry Ridon", None, 1.6, "Terry Ridon", "ridon", r"terry"),
    ("p_torre", "Nicolas Torre III", "MMDA General Manager", 1.6, "Nicolas Torre", "torre", r"nicolas|nic\b"),
    ("p_deguzman", "Leody de Guzman", None, 1.5, "Leody de Guzman", "guzman", r"leody"),
    ("p_deleon", "Dino de Leon", None, 1.5, "Dino de Leon", "leon", r"dino"),
    ("p_hinlo", "Jayvee Hinlo", None, 1.2, "Jayvee Hinlo", "hinlo", r"jayvee"),
    ("p_elago", "Sarah Elago", None, 1.1, "Sarah Elago", "elago", r"sarah"),
    ("p_pangandaman", "Amenah Pangandaman", None, 1.0, "Amenah Pangandaman", "pangandaman", r"amenah"),
    ("p_luistro", "Gerville Luistro", None, 1.0, "Gerville Luistro", "luistro", r"gerville|jinky"),
    ("p_topacio", "Ferdinand Topacio", None, 0.9, "Ferdinand Topacio", "topacio", r"ferdinand"),
    ("p_david", "Rafaela David", None, 0.8, "Rafaela David", "david", r"rafaela"),
    ("p_herbosa", "Ted Herbosa", None, 0.7, "Ted Herbosa", "herbosa", r"\bted\b|teodoro"),
    ("p_magno", "Cielo Magno", None, 0.7, "Cielo Magno", "magno", r"cielo"),
    ("p_angeles", "Trixie Cruz-Angeles", None, 0.6, "Trixie Cruz-Angeles", "angeles", r"trixie"),
    ("p_lacierda", "Edwin Lacierda", None, 0.6, "Edwin Lacierda", "lacierda", r"edwin"),
    ("p_falcis", "Jesus Falcis", None, 0.5, "Jesus Falcis", "falcis", r"jesus|jesse"),
    ("p_tiulaurel", "Francisco Tiu Laurel", None, 0.4, "Francisco Tiu Laurel", "laurel", r"francisco"),
    ("p_tinio", "Antonio Tinio", None, 0.4, "Antonio Tinio", "tinio", r"antonio"),
    ("p_tanada", "Erin Tañada", None, 0.4, "Erin Tañada", "ada", r"erin"),
    ("p_gutierrez", "Barry Gutierrez", None, 0.3, "Barry Gutierrez", "gutierrez", r"barry"),
    ("p_llamas", "Ronald Llamas", None, 0.2, "Ronald Llamas", "llamas", r"ronald"),
    ("p_tarriela", "Jay Tarriela", None, 0.1, "Jay Tarriela", "tarriela", r"\bjay\b"),
]
RACES = {"president": PRESIDENT, "vp": VP, "senator": SENATOR}
PEOPLE = {k: (search, sur, must) for race in RACES.values() for (k, _, _, _, search, sur, must) in race}

if __name__ == "__main__":
    q = lambda s: "null" if s is None else "'" + s.replace("'", "''") + "'"
    print("-- generated by tools/poll_candidates.py")
    print(f"update poll_positions set ref_label = {q(SOURCE)}, ref_url = {q(SOURCE_URL)};")
    print("insert into poll_candidates (position_id, name, role, ref_pct, person_key, declared, status, suggested_by, sort, note) values")
    rows = []
    for pos, race in RACES.items():
        for i, (k, name, role, pct, *_rest) in enumerate(race):
            rows.append(f"  ({q(pos)}, {q(name)}, {q(role)}, {pct}, {q(k)}, false, 'approved', 'editor', {i}, {q('From ' + SOURCE)})")
    print(",\n".join(rows))
    print("on conflict (position_id, lower(btrim(name))) do update set role = excluded.role, ref_pct = excluded.ref_pct,"
          " person_key = excluded.person_key, sort = excluded.sort, note = excluded.note, status = 'approved';")
