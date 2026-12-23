#!/usr/bin/env python3
"""Downloads beer lists from Catalog.beer into beers.csv, so the app can search instantly.

    python3 get_beers.py                       San Diego first, then well-known and California breweries
    python3 get_beers.py "Some Brewery"        make sure these breweries are included too

It asks for your Catalog.beer key and never saves it. Each brewery takes one request.
It stops before your free monthly allowance runs out. Run it again to carry on or refresh.
Beer data: Catalog.beer, CC BY 4.0.
"""
import base64
import collections
import concurrent.futures
import csv
import getpass
import json
import os
import re
import sys
import threading
import time
import urllib.error
import urllib.request

from server import HERE, maker_key, number_text, tidy_style

API = "https://api.catalog.beer"
SAVED = os.path.join(HERE, "data", "catalog.json")
OUT = os.path.join(HERE, "beers.csv")
SPARE = 100  # requests left over each month for looking up odd beers in the app
REFRESH_DAYS = 80

COUNTY = set("""San Diego|Carlsbad|Oceanside|Vista|San Marcos|Escondido|Chula Vista|El Cajon|La Mesa|Santee|Poway|
Encinitas|Ramona|Alpine|Julian|Solana Beach|Coronado|National City|Lakeside|Fallbrook|Imperial Beach|Del Mar|La Jolla|
Spring Valley|Lemon Grove|Bonsall|Valley Center|Santa Ysabel""".replace("\n", "").split("|"))
LOCAL = """AleSmith|Ballast Point|Belching Beaver|Burgeon|Burning Beard|Eppig|Fall|Green Flash|Harland|Hopnonymous|
Karl Strauss|Kilowatt|The Lost Abbey|Port Brewing|Pizza Port|Mikkeller|Mikkeller San Diego|Mikkeller Brewing San Diego|
Modern Times|Mother Earth|North Park|Original 40|Pure Project|Resident|Rouleur|Second Chance|Societe|Stone|TapRoom|Thorn|
Thorn Street|Wild Barrel|Abnormal|Alpine|Artifex|Beachwood|Craft Coast|Culver|Deft|Embolden|Gravity Heights|
Bivouac Ciderworks|Newtopia Cyder|JuneShine|Longship|My Yard Live|Northern Pine|Protector|Viewpoint|Weir|Battlemage|
Black Plague|Mason Ale Works|Mike Hess|Coronado|New English|Novo Brazil|Rip Current|Latitude 33|Goal|Dogleg|Ketch|
Ataraxia Aleworks|Shipwright|Lost Cause Meadery|Ebullition|Bitter Brothers|Little Miss|Kairoa|South Park|Bay City"""
WIDER = """Russian River|Sierra Nevada|Lagunitas|Firestone Walker|21st Amendment|Anchor|Anderson Valley|Almanac|Altamont|
Alvarado Street|Bear Republic|Bottle Logic|Cellarmaker|Cismontane|Craftsman|Drakes|El Segundo|Fieldwork|Fort Point|
Great Notion|Green Cheek|Henhouse|Highland Park|Humble Sea|Kern River|Los Angeles Ale Works|Monkish|Moonraker|Noble Ale Works|
North Coast|Offshoot|The Bruery|Radiant|Riip|Sante Adairius|Smog City|Solarc|There Does Not Exist|Three Weavers|Topa Topa|
Track 7|Trademark|Urban Roots|Brouwerij West|Everywhere|Phantom Carriage|Boomtown|Golden Road|Angel City|Figueroa Mountain|
Allagash|Alaskan|Avery|Bells|Blue Moon|Boulevard|Breakside|Brooklyn|Cigar City|Dale's|Deschutes|Dogfish Head|Elysian|
Epic|Founders|Fremont|Goose Island|Great Divide|Great Lakes|Hop Valley|Jolly Pumpkin|Kona|Left Hand|Maui|Melvin|New Belgium|
New Glarus|Ninkasi|Odell|Oskar Blues|Pfriem|Prairie Artisan Ales|Rogue|Samuel Adams|Boston|Shiner|Spoetzl|Ska|Surly|
Tree House|Trillium|Other Half|Toppling Goliath|Two Roads|Victory|Westbrook|Wicked Weed|WeldWerks|Tired Hands|3 Floyds|
Three Floyds|Hoppin Frog|Clown Shoes|Evil Twin|Omission|Athletic|Best Day|Pabst|Coors|Miller|Budweiser|Anheuser-Busch|Michelob|
Modelo|Grupo Modelo|Corona|Pacifico|Tecate|Dos Equis|Cuauhtemoc Moctezuma|Heineken|Stella Artois|Guinness|Smithwicks|
Asahi|Sapporo|Kirin|Orion|Hitachino|Kiuchi|Kawaba|Echigo|Coedo|Tsingtao|Singha|Chang|Boon Rawd|Hite|Cass|
Weihenstephan|Bayerische Staatsbrauerei Weihenstephan|Weihenstephaner|Ayinger|Privatbrauerei Aying|Paulaner|Hofbrau|
Hofbrau Munchen|Staatliches Hofbrauhaus Munchen|Hofbrauhaus|Spaten|Franziskaner|Spaten Franziskaner|Lowenbrau|Augustiner|
Hacker-Pschorr|Erdinger|Schneider Weisse|Aecht Schlenkerla|Bitburger|Warsteiner|Beck's|Krombacher|Radeberger|Reissdorf|
Gaffel|Kostritzer|Rothaus|Tucher|Stiegl|Pilsner Urquell|Plzensky Prazdroj|Budvar|Chimay|Duvel|Duvel Moortgat|Delirium|Huyghe|
Saint Bernardus|St Bernardus|Rochefort|Orval|Westmalle|La Trappe|Leffe|Abbaye de Leffe|Hoegaarden|Lindemans|Rodenbach|
Boon|Cantillon|Tripel Karmeliet|Bosteels|Unibroue|La Fin du Monde|Fullers|Samuel Smith|BrewDog|Old Speckled Hen|Newcastle|
Ace Cider|Angry Orchard|2 Towns Ciderhouse|Golden State Cider|Incline|Schilling|Stem|Strongbow|Julian Hard Cider"""


def loose(name):
    return " ".join(w for w in maker_key(name).split() if w not in ("brew", "beers", "gmbh", "ag", "kg", "s", "a"))


def names(block):
    return [n.strip() for n in block.replace("\n", "").split("|") if n.strip()]


class Stop(Exception):
    pass


def ask(path, key, tries=3):
    login = base64.b64encode((key + ":").encode()).decode()
    request = urllib.request.Request(API + path, headers={
        "Accept": "application/json", "Authorization": "Basic " + login,
        "User-Agent": "Tapboard/2 (restaurant beer list)"})
    for turn in range(tries):
        try:
            with urllib.request.urlopen(request, timeout=90) as reply:
                return json.loads(reply.read())
        except urllib.error.HTTPError as err:
            if err.code == 402:
                raise Stop("This month's free requests are used up. Run this again next month.")
            if err.code in (401, 403):
                raise Stop("Catalog.beer didn't accept that key. Copy it again from catalog.beer/account.")
            if err.code == 404:
                return {"data": []}
            problem = "error %s" % err.code
        except (OSError, ValueError) as err:
            problem = str(err) or type(err).__name__
        if turn + 1 < tries:
            time.sleep(3 * (turn + 1))
    raise OSError(problem)


def lacking():
    """Breweries on the state lists whose beers have no ABV yet, the ones with most beers first."""
    path = os.path.join(HERE, "more.csv")
    if not os.path.exists(path):
        return []
    with open(path, encoding="utf-8", newline="") as handle:
        return [n for n, _c in collections.Counter(r["maker"] for r in csv.DictReader(handle) if not r["abv"]).most_common()]


def wanted(extra):
    """Brewery names, most useful first."""
    with open(os.path.join(HERE, "breweries.csv"), encoding="utf-8", newline="") as handle:
        rows = [r for r in csv.DictReader(handle) if r["state"] == "California"]
    split = [(p, r["city"]) for r in rows for p in re.split(r"\s+[-/]\s*|\s*/\s*", r["name"]) if len(p) > 2]
    order = list(extra) + names(LOCAL) + [n for n, city in split if city in COUNTY]
    order += lacking() + names(WIDER) + [n for n, city in split if city not in COUNTY]
    return list(dict.fromkeys(filter(None, map(loose, order))))


def save(kept):
    os.makedirs(os.path.dirname(SAVED), exist_ok=True)
    with open(SAVED + ".new", "w", encoding="utf-8") as handle:
        json.dump(kept, handle, ensure_ascii=False)
    os.replace(SAVED + ".new", SAVED)
    seen, count = set(), 0
    with open(OUT + ".new", "w", encoding="utf-8", newline="") as handle:
        out = csv.writer(handle)
        out.writerow(["name", "maker", "style", "abv"])
        for brewer in sorted(kept["done"].values(), key=lambda b: b["name"].lower()):
            for name, style, abv in brewer["beers"]:
                mark = (maker_key(brewer["name"]), name.lower())
                if mark not in seen:
                    seen.add(mark)
                    count += 1
                    out.writerow([name, brewer["name"], tidy_style(style), number_text(abv, 70)])
    os.replace(OUT + ".new", OUT)
    return count


def main():
    key = getpass.getpass("Paste your Catalog.beer key (it stays hidden), then press Enter: ")
    found = re.search(r"[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}", key, re.I)
    key = found.group() if found else key.strip()
    if not key:
        raise Stop("No key entered.")
    usage = ask("/usage/my-usage", key)
    left = int(usage.get("request_limit", 1000)) - int(usage.get("count", 0)) - SPARE
    print("You have %d requests to use this month (keeping %d spare)." % (max(left, 0), SPARE), flush=True)

    kept = {"brewers": [], "when": 0, "done": {}}
    if os.path.exists(SAVED):
        with open(SAVED, encoding="utf-8") as handle:
            kept = json.load(handle)
    now = time.time()
    if now - kept["when"] > REFRESH_DAYS * 86400:
        print("Getting the list of breweries...", flush=True)
        brewers, cursor = [], ""
        while left > 0:
            page = ask("/brewer?count=500" + ("&cursor=" + urllib.request.quote(cursor) if cursor else ""), key)
            left -= 1
            brewers += [[b["id"], b["name"]] for b in page.get("data", [])]
            cursor = page.get("next_cursor") or ""
            if not page.get("has_more") or not cursor:
                kept["brewers"], kept["when"] = brewers, now
                break
    by_name = {}
    for ident, name in kept["brewers"]:
        by_name.setdefault(loose(name), []).append((ident, name))
    missing = [n for n in sys.argv[1:] if loose(n) not in by_name]
    if missing:
        print("Not on Catalog.beer under that name: " + ", ".join(missing))
    todo = [b for n in wanted(sys.argv[1:]) for b in by_name.get(n, [])]
    todo = [b for b in dict.fromkeys(todo)
            if now - kept["done"].get(b[0], {}).get("at", 0) > REFRESH_DAYS * 86400]
    later, todo = todo[max(left, 0):], todo[:max(left, 0)]
    print("%d breweries to download. Press Ctrl+C any time; what's done is kept.\n" % len(todo), flush=True)

    lock, halt, trouble = threading.Lock(), threading.Event(), []

    def fetch(item):
        if halt.is_set():
            return
        ident, name = item
        try:
            rows = ask("/brewer/%s/beer" % ident, key).get("data") or []
        except Stop as err:
            halt.set()
            trouble.append(str(err))
            return
        except OSError as err:
            with lock:
                print("  skipped %s (%s)" % (name, err), flush=True)
            return
        beers = [[" ".join(str(r.get("name") or "").split())[:80], str(r.get("style") or "")[:80], r.get("abv")]
                 for r in rows if r.get("name")]
        with lock:
            kept["done"][ident] = {"name": name, "at": now, "beers": beers}
            fetch.count += 1
            print("%4d/%d  %s: %d beers" % (fetch.count, len(todo), name, len(beers)), flush=True)
            if fetch.count % 25 == 0:
                save(kept)
    fetch.count = 0

    pool = concurrent.futures.ThreadPoolExecutor(3)
    try:
        for job in [pool.submit(fetch, item) for item in todo]:
            job.result()
    except KeyboardInterrupt:
        halt.set()
        print("\nStopping...", flush=True)
    pool.shutdown(wait=True)
    total = save(kept)
    for line in dict.fromkeys(trouble):
        print("\n" + line)
    if later:
        print("\n%d smaller breweries are left for next month." % len(later))
    print("\nbeers.csv now has %d beers from %d breweries." % (total, len(kept["done"])))


if __name__ == "__main__":
    try:
        main()
    except Stop as err:
        sys.exit(str(err))
    except OSError as err:
        sys.exit("Couldn't reach Catalog.beer (%s). Try again in a few minutes." % err)
    except KeyboardInterrupt:
        sys.exit("\nStopped.")
