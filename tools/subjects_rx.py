import re
RX = [
 ("icc", r"\bicc\b|hague|international criminal"),
 ("courts", r"\bcourt|jury|judge|sandiganbayan|extradition|warrant|ombudsman|\bdoj\b|justice|judiciary"),
 ("senate", r"impeach|senate|senator|\bsen\.|witness|testif|trial|saln|duterte|romualdez|padilla|lacson|trillanes|diokno|prosecut|defen[cs]e|corona|kickback|estrada|alcantara|amlc|gencorp|calle?88|brib|subpoena|ethics"),
 ("house", r"house of rep|congress|lawmaker|solon|speaker|budget|cayetano"),
 ("palace", r"marcos|malaca|palace|president|executive secretary"),
 ("lotto", r"lotto|pcso|jackpot|sweepstakes"),
 ("fuel", r"fuel|\boil\b|gas station|pump price|rollback|\bdoe\b|diesel|gasoline"),
 ("air", r"flight|airport|naia|airline|cebu pacific|philippine airlines|plane|aircraft"),
 ("sea", r"coast guard|vessel|south china sea|west philippine|fast craft|\bship|boat|sea turtle"),
 ("asean", r"asean|summit"),
 ("volcano", r"kanlaon|mayon|taal|bulusan|volcan"),
 ("police", r"police|pnp|ncrpo|arrest|\bshot\b|shoot|kill|murder|cidg|\bnbi\b|suspect|detain|brawl|crime|robber|drug"),
 ("school", r"student|school|deped|ched|universit|\bup\b|teacher|licensure|exam|class suspension"),
 ("church", r"pope|bishop|church|cardinal|catholic|priest"),
 ("economy", r"inflation|jobless|unemploy|wage|peso|econom|gdp|prices?\b|sws|survey|\btax|dole|labor|bpo|job fair|\bdti\b|\bboc\b|pay rules|stocks?\b|psei"),
]
from people import PEOPLE

def person(t):
    hits = [(m.start(), k) for k, (rx, *_) in PEOPLE.items() for m in [re.search(rx, t, re.I)] if m]
    return min(hits)[1] if hits else None

def subject(t):
    p = person(t)
    if p: return p
    for g, r in RX:
        if re.search(r, t, re.I): return g
