#!/usr/bin/env python3
"""Adds beers from two official lists to the app's search, on top of beers.csv.

    python3 more_beers.py                 opens both pages, then reads what you saved in Downloads
    python3 more_beers.py FILE [FILE]     reads files you already have

1. California: every beer a brewery or distributor may sell in the state must be on the state's price list.
   Names and breweries, no ABV. Cleaned copy by Matthew T. Cole, California ABC Product Data Project.
2. Kansas: every beer registered there, with its exact ABV. Kansas Department of Revenue.

Writes more.csv (name,maker,style,abv). ABV stays blank when no list has it; it is never guessed.
Styles are only filled in when the beer's own name says so ("... Hazy IPA").
"""
import collections
import csv
import glob
import html.parser
import io
import os
import re
import sys
import time
import webbrowser
import xml.etree.ElementTree as ET
import zipfile

from server import HERE, maker_key, number_text, plain, tidy_style

OUT = os.path.join(HERE, "more.csv")
CALIFORNIA = "https://sites.google.com/site/matthewtcoleecon/ca-abc-price-project"
KANSAS = "https://www.kdor.ks.gov/apps/liquorlicensee/ActiveBrands/"

# Read off the brewery's own page by hand, for beers people asked for.
CHECKED = [("One Wish Mallow", "Great Notion Brewing", "Smoothie Sour", "6.4")]

# ---------------------------------------------------------------- comparing names

SAME_WORD = {"pils": "pilsner", "pilsener": "pilsner", "hefe": "hefeweizen", "imp": "imperial", "choc": "chocolate",
             "ba": "barrel aged", "dipa": "double ipa", "tipa": "triple ipa", "wc": "west coast", "dbl": "double"}
EMPTY = {"beer", "ale", "the", "a", "and", "style"}
STYLE_WORDS = {"ipa", "pale", "pilsner", "lager", "stout", "porter", "saison", "hefeweizen", "sour", "gose", "blonde",
               "wheat", "amber", "brown", "red", "kolsch", "witbier", "cider", "double", "imperial", "hazy", "juicy"}


def loose(name):
    """'Great Notion Brewing Co.' and 'GREAT NOTION' are the same brewery."""
    words = maker_key(name).split()
    return " ".join(w for w in words if w not in ("brew", "beers", "brews", "corp", "usa", "gmbh", "ag", "kg", "s", "a")) \
        or " ".join(words)


def beer_words(name):
    name = re.sub(r"\bindia pale\b", "ipa", plain(name))
    words = " ".join(SAME_WORD.get(w, w) for w in name.split()).split()
    return frozenset(w for w in words if w not in EMPTY) or frozenset(words)


class Known:
    """Beers of each brewery, to tell whether a name is already there."""
    def __init__(self):
        self.exact, self.core = {}, {}

    def add(self, maker, words, value):
        self.exact.setdefault((maker, words), value)
        self.core.setdefault((maker, words - STYLE_WORDS), []).append((words, value))

    def find(self, maker, words):
        if (maker, words) in self.exact:
            return self.exact[(maker, words)]
        core = words - STYLE_WORDS
        if core:  # "Pivo" is "Pivo Pilsner", but "Sculpin IPA" isn't "Sculpin Pale"
            near = [v for w, v in self.core.get((maker, core), []) if w == core or words == core]
            if len(near) == 1:
                return near[0]
        return None


# ---------------------------------------------------------------- tidying names

PACKAGE = re.compile(r"""\(?\b(?:
    \d+\s*/\s*\d+(?:\s*/\s*\d+)*(?:\s*(?:oz|ml|l|pk|pack|cans?|btls?|bbl|cn|bt|gal|keg|k))? |
    \d+(?:\.\d+)?\s*-?\s*(?:oz|ozs|ounces?|ml|cl|ltr|liters?|litres?|l|gal|gallons?|bbls?|pk|packs?|ct)\b\.? |
    (?:\d+\s*x\s*)?\d+\s*x\s*\d+(?:\.\d+)?(?:\s*(?:oz|ml|l|pk|pack))? |
    (?:sixth|sixtel|half|quarter|sixth-|1/6|1/2|1/4)\s*(?:bbl|barrel|keg)s? |
    kegs? | cans? | bottles? | btls? | draft\s+only | sixtels? | loose
    )(?!\w)\)?""", re.I | re.X)
KEEP_CAPS = set("""IPA DIPA TIPA NEIPA XPA ESB DDH TDH IPL APA USA BBA AF NA XX XXX II III IV VI VII VIII IX XI XII XIII
XIV XV XVI XVII XVIII XIX XXI XXII XXIII XXIV XXV LA SD SF CA DBA PB NZ UK IBU ABV LTD DH BA PA PM NW""".split())
SMALL = {"of", "the", "and", "in", "on", "with", "a", "an", "for", "to", "de", "la", "at", "by", "or", "n"}


def nice(name):
    """'MIND HAZE JUICY HAZY IPA 4/6' -> 'Mind Haze Juicy Hazy IPA'"""
    name = " ".join(str(name or "").replace("\u2019", "'").split())
    short = PACKAGE.sub(" ", name)
    short = re.sub(r"\s*\b\d+(?:\.\d+)?\s*%(?:\s*(?:abv|alc\S*))?", " ", short, flags=re.I)
    short = " ".join(re.sub(r"\(\s*\)", " ", short).split()).strip(" -,/&;:*")
    name = short if len(plain(short)) > 1 else name
    letters = [c for c in name if c.isalpha()]
    if letters and (all(c.isupper() for c in letters) or all(c.islower() for c in letters)):
        out = []
        for i, word in enumerate(name.split()):
            bare = re.sub(r"[^A-Za-z]", "", word).upper()
            if bare in KEEP_CAPS and not (bare in ("LA", "PA", "NA") and i):
                out.append(word.upper())
            elif i and word.lower() in SMALL:
                out.append(word.lower())
            else:
                out.append(re.sub(r"[A-Za-z]+(?:'[A-Za-z]+)?", lambda m: m.group().capitalize(), word))
        name = " ".join(out)
    return name[:80]


STYLES = [(re.compile(r"\b(?:%s)\b" % words), style) for words, style in [
    (r"smoothie.*sour|sour.*smoothie", "Smoothie Sour"), (r"hard seltzer|seltzer", "Hard Seltzer"),
    (r"hard kombucha|kombucha", "Hard Kombucha"), (r"hard tea", "Hard Tea"), (r"mead", "Mead"),
    (r"cider", "Cider"), (r"black ipa|cascadian dark", "Black IPA"), (r"cold ipa", "Cold IPA"),
    (r"(?:triple|3x) (?:hazy |juicy )?ipa|tipa|hazy triple ipa", "Triple IPA"),
    (r"(?:hazy|juicy).*(?:double|dbl|imperial).*ipa|(?:double|imperial|dbl).*(?:hazy|juicy).*ipa|hazy dipa|hazy.*dipa",
     "Hazy Double IPA"),
    (r"double (?:west coast |wc )?ipa|dbl ipa|dipa|imperial (?:\w+ )?ipa|imp ipa", "Double IPA"),
    (r"session (?:hazy )?ipa", "Session IPA"), (r"hazy pale(?: ale)?", "Hazy Pale Ale"),
    (r"(?:hazy|juicy|new england|ne).*ipa|neipa|hazy india pale ale", "Hazy IPA"),
    (r"(?:west coast|wc) (?:style )?ipa", "West Coast IPA"), (r"west coast pils(?:ner|ener)?", "West Coast Pilsner"),
    (r"red ipa", "Red IPA"), (r"white ipa", "White IPA"), (r"ipa|india pale ale", "IPA"),
    (r"xpa|extra pale(?: ale)?", "Extra Pale Ale"), (r"apa|pale ale", "Pale Ale"),
    (r"(?:italian|german|czech|mexican|french|dry hopped) pils(?:ner|ener)?", None), (r"pils(?:ner|ener)?", "Pilsner"),
    (r"(?:imperial|barrel aged|pastry|milk|oatmeal|coffee|nitro|dry irish|irish|russian imperial) stout", None),
    (r"stout", "Stout"), (r"(?:baltic|imperial|coffee|vanilla|robust) porter", None), (r"porter", "Porter"),
    (r"barley ?wine", "Barleywine"), (r"berliner weisse|berliner", "Berliner Weisse"), (r"gose", "Gose"),
    (r"hefeweizen|hefe", "Hefeweizen"), (r"witbier|wit", "Witbier"), (r"saison|farmhouse ale", "Saison"),
    (r"lambic|gueuze|kriek", "Lambic"), (r"sours?", "Sour"), (r"kolsch", "Kolsch"), (r"schwarzbier", "Schwarzbier"),
    (r"doppelbock", "Doppelbock"), (r"maibock", "Maibock"), (r"bock", "Bock"), (r"dunkel", "Dunkel"),
    (r"oktoberfest|marzen|festbier", "Marzen / Oktoberfest"), (r"helles", "Helles Lager"),
    (r"(?:mexican|japanese|rice|amber|dark|vienna|light|black|italian|hoppy|india pale) lager", None),
    (r"cream ale", "Cream Ale"), (r"blonde(?: ale)?", "Blonde Ale"), (r"golden ale", "Golden Ale"),
    (r"amber(?: ale)?", "Amber Ale"), (r"red ale", "Red Ale"), (r"brown(?: ale)?", "Brown Ale"),
    (r"scotch ale|wee heavy", "Scotch Ale"), (r"esb|extra special bitter", "ESB"), (r"tripel", "Belgian Tripel"),
    (r"dubbel", "Belgian Dubbel"), (r"quadrupel|quad", "Belgian Quad"), (r"wheat(?: ale| beer)?", "Wheat Beer"),
    (r"lager", "Lager")]]


def style_in(name):
    words = plain(name)
    for pattern, style in STYLES:
        found = pattern.search(words)
        if found:
            return style or found.group().title()
    return ""


SKIP = re.compile(r"\b(?:variety|varity|mix(?:ed)? ?(?:pack|case)|sampler|assorted|gift ?(?:set|pack)|combo|"
                  r"tap handle|advent|deposit|test product|do not use)\b", re.I)

# ---------------------------------------------------------------- reading files


class Trouble(Exception):
    pass


class Table(html.parser.HTMLParser):
    """Some sites' "Excel" files are really web tables."""
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.rows, self.cell = [], None

    def handle_starttag(self, tag, attrs):
        if tag == "tr":
            self.rows.append([])
        elif tag in ("td", "th"):
            self.cell = []

    def handle_data(self, data):
        if self.cell is not None:
            self.cell.append(data)

    def handle_endtag(self, tag):
        if tag in ("td", "th") and self.cell is not None and self.rows:
            self.rows[-1].append(" ".join("".join(self.cell).split()))
            self.cell = None


def sheet_rows(book):
    """The rows of the first sheet of an .xlsx, without needing any add-ons."""
    shared = []
    if "xl/sharedStrings.xml" in book.namelist():
        with book.open("xl/sharedStrings.xml") as handle:
            for _, node in ET.iterparse(handle):
                if node.tag.endswith("}si"):
                    shared.append("".join(t.text or "" for t in node.iter() if t.tag.endswith("}t")))
                    node.clear()
    sheets = sorted((n for n in book.namelist() if re.fullmatch(r"xl/worksheets/sheet\d+\.xml", n)),
                    key=lambda n: int(re.search(r"\d+", n).group()))
    if not sheets:
        raise Trouble("That Excel file has no sheet in it.")
    with book.open(sheets[0]) as handle:
        for _, node in ET.iterparse(handle):
            if not node.tag.endswith("}row"):
                continue
            row, spot = [], 0
            for cell in node:
                if not cell.tag.endswith("}c"):
                    continue
                letters = re.match(r"[A-Z]+", cell.get("r") or "")
                if letters:
                    spot = 0
                    for letter in letters.group():
                        spot = spot * 26 + ord(letter) - 64
                    spot -= 1
                value = "".join(t.text or "" for t in cell.iter() if t.tag.endswith(("}v", "}t")))
                if cell.get("t") == "s" and value.isdigit() and int(value) < len(shared):
                    value = shared[int(value)]
                row += [""] * (spot - len(row)) + [value]
                spot += 1
            node.clear()
            yield row


def text_rows(handle):
    """Rows of a CSV or tab-separated file, whatever its encoding."""
    head = handle.peek(4096)[:4096] if hasattr(handle, "peek") else b""
    code = "utf-16" if head[:2] in (b"\xff\xfe", b"\xfe\xff") else "utf-8-sig"
    stream = io.TextIOWrapper(handle, encoding=code, errors="replace", newline="")
    first = stream.readline()
    mark = max(",\t;|", key=first.count)
    yield from csv.reader([first], delimiter=mark)
    yield from csv.reader((line.replace("\0", "") for line in stream), delimiter=mark)


def rows_of(path):
    """Every table in a file: .csv, .xlsx, a web table saved as .xls, or a .zip of any of those."""
    if zipfile.is_zipfile(path):
        with zipfile.ZipFile(path) as box:
            if "[Content_Types].xml" in box.namelist():
                yield sheet_rows(box)
                return
            for item in box.infolist():
                base = os.path.basename(item.filename)
                if not item.is_dir() and not base.startswith(".") and "__MACOSX" not in item.filename \
                        and base.lower().endswith((".csv", ".txt", ".tsv")):
                    with box.open(item) as handle:
                        yield text_rows(io.BufferedReader(handle))
        return
    with open(path, "rb") as handle:
        start = handle.read(600)
        if start.startswith(b"\xd0\xcf\x11\xe0"):
            raise Trouble("%s is an old-style Excel file. Open it, choose Save As, pick CSV, then run this again."
                          % os.path.basename(path))
        handle.seek(0)
        if re.match(rb"(?:\xef\xbb\xbf)?\s*<", start):
            table = Table()
            table.feed(handle.read().decode("utf-8", "replace"))
            yield iter(table.rows)
        else:
            yield text_rows(handle)


def squash(name):
    return re.sub(r"[^a-z0-9]", "", str(name).lower())


def column(heads, *wanted):
    for want in wanted:
        if want in heads:
            return heads.index(want)
    for want in wanted:
        for i, head in enumerate(heads):
            if head.startswith(want) and not re.search(r"(?:size|type|category|state|county|config\w*|id|code)$", head):
                return i
    return None


def read(path, california, kansas, peek=False):
    """Sorts a file's rows into the right list. Returns which list it was, and how many rows."""
    kind, count = "", 0
    for rows in rows_of(path):
        spots, seen = None, []
        for row in rows:
            if spots is None:
                heads = [squash(c) for c in row]
                brand, label = column(heads, "branddescription"), column(heads, "labeldescription")
                abv, supplier = column(heads, "alcohol", "abv"), column(heads, "supplier")
                trade = column(heads, "tradename", "tradenameclean", "brewery", "brewer")
                product = column(heads, "productname", "productnameclean", "product", "beername", "variety")
                if None not in (brand, label, abv):
                    kind, spots = "Kansas", (brand, label, abv, supplier, column(heads, "itemtype"),
                                             column(heads, "combo"), column(heads, "vap"))
                elif None not in (trade, product) and trade != product:
                    kind, spots = "California", (trade, product)
                else:
                    seen.append(row)
                    if len(seen) > 15:
                        break
                if peek and kind:
                    return kind, 0
                continue
            pick = [row[i] if i is not None and i < len(row) else "" for i in spots]
            count += 1
            if kind == "California":
                california[(pick[0], pick[1])] += 1
            else:
                kansas.append(pick)
    if not kind:
        names = ", ".join(str(c) for c in (seen[0] if seen else [])[:20])
        raise Trouble("Couldn't find the beer columns in %s. Its columns are: %s" % (os.path.basename(path), names))
    return kind, count


# ---------------------------------------------------------------- putting it together

BREWERY = re.compile(r"\b(?:brew|cider|meader|beer c|bier|brau|ales\b|aleworks|ale works|cerve)", re.I)


def kansas_beers(rows, makers):
    """(brewery, beer, ABV), one line per beer."""
    votes = collections.defaultdict(collections.Counter)
    for brand, label, abv, supplier, kind, combo, vap in rows:
        kind, whole = kind.lower(), brand + " " + label
        if "yes" in (combo.lower(), vap.lower()) or SKIP.search(whole):
            continue
        if kind and not ("beer" in kind or "malt" in kind or re.search(r"\bcider\b", whole, re.I)):
            continue
        supplier = re.sub(r"\s*\(\d+\)\s*$", "", supplier)
        if loose(brand) in makers or BREWERY.search(brand):
            maker, name = brand, label or brand
        else:
            maker = supplier or brand
            name = label if plain(brand) in plain(label) else brand + " " + label
        abv = number_text(abv, 70)
        if name.strip() and abv:
            votes[(maker, name)][abv] += 1
    return [(maker, name, found.most_common(1)[0][0]) for (maker, name), found in votes.items()]


def merge(california, kansas_rows, have):
    """Beers the built-in list lacks, or lacks an ABV for."""
    makers, known = {}, Known()
    for name, maker, style, abv in have:
        makers.setdefault(loose(maker), maker)
        known.add(loose(maker), beer_words(name), (name, style, abv, maker))

    def clean(maker, name):
        maker = " ".join(maker.split())
        key = loose(maker)
        shown = makers.setdefault(key, nice(maker))
        short = nice(name)
        words, own = plain(short).split(), key.split()  # "Great Notion Ripe" -> "Ripe"
        if own and words[:len(own)] == own and len(words) > len(own):
            rest = " ".join(short.split()[len(own):]).strip(" -:,")
            rest = re.sub(r"^(?:brewing|brewery|beer|co\.?|company)\s+", "", rest, flags=re.I)
            if beer_words(rest) - STYLE_WORDS:
                short = rest
        return key, shown, short

    strong, new = Known(), {}
    kansas = []
    for maker, name, abv in kansas_beers(kansas_rows, set(makers)):
        key, shown, short = clean(maker, name)
        strong.add(key, beer_words(short), abv)
        kansas.append((key, shown, short, abv))

    def put(key, shown, name, style="", abv=""):
        words = beer_words(name)
        if not words or not key:
            return
        old = known.find(key, words)
        if old and (old[2] or not abv):
            return
        abv = abv or strong.find(key, words) or ""
        if old:  # it's listed without an ABV, and now there is one
            name, style, shown = old[0], old[1], old[3]
        there = new.get((key, words))
        if there is None:
            new[(key, words)] = [name, shown, style or tidy_style(style_in(name)), abv]
        elif abv and not there[3]:
            there[3] = abv

    for name, maker, style, abv in CHECKED:
        key, shown, short = clean(maker, name)
        put(key, shown, short, style, abv)
    for (maker, name), _times in california.most_common():  # the usual spelling comes first
        if maker.strip() and name.strip() and not SKIP.search(name):
            key, shown, short = clean(maker, name)
            printed = re.search(r"\b(\d{1,2}(?:\.\d+)?)\s*%", name)
            put(key, shown, short, "", number_text(printed.group(1), 20) if printed else "")
    for key, shown, short, abv in kansas:
        put(key, shown, short, "", abv)
    return sorted(new.values(), key=lambda r: (r[1].lower(), r[0].lower()))


def kind_of(path):
    """Which list a file is, going by its columns, whatever it's called."""
    try:
        return read(path, collections.Counter(), [], peek=True)[0]
    except (Trouble, OSError, zipfile.BadZipFile, ET.ParseError, csv.Error, UnicodeError):
        return ""


def downloads(days):
    """The newest copy of each list in Downloads, including ones the browser already unzipped."""
    folder = os.path.join(os.path.expanduser("~"), "Downloads")
    files = []
    for path in glob.glob(os.path.join(folder, "*")) + glob.glob(os.path.join(folder, "*", "*.csv")):
        if os.path.isfile(path) and path.lower().endswith((".csv", ".xlsx", ".xls", ".zip")):
            info = os.stat(path)
            when = max(info.st_mtime, info.st_ctime)
            if when > time.time() - days * 86400:
                files.append((when, path))
    found = {}
    for _when, path in sorted(files, reverse=True)[:60]:
        kind = kind_of(path)
        year = re.search(r"20\d\d", os.path.basename(path))
        if kind == "California" and year:
            kind += " " + year.group()
        if kind:
            found.setdefault(kind, path)
    return found


def missing(found):
    names = {k.split()[0] for k in found}
    return [n for n in ("California", "Kansas") if n not in names]


def ask_for_files():
    found = downloads(20)
    if missing(found):
        print("""
Two pages are opening in your browser. Save one file from each:

  1. California ABC Product Data Project: scroll to Annual Data Files and click 2026.
  2. Kansas Active Brand Search: wait for the table to fill in, then click "Export to Excel".
""", flush=True)
        for name, page in (("California", CALIFORNIA), ("Kansas", KANSAS)):
            if name in missing(found):
                webbrowser.open(page)
    while missing(found):
        if input("When they have finished downloading, press Enter (or type skip): ").strip().lower() == "skip":
            break
        found = downloads(20)
        for name in missing(found):
            print("  The %s file isn't in Downloads yet." % name, flush=True)
    return list(found.values())


def main():
    paths = sys.argv[1:] or ask_for_files()
    if not paths:
        raise Trouble("Found neither file in Downloads. Save them there, then run this again.")
    california, kansas, got = collections.Counter(), [], set()
    for path in paths:
        print("Reading %s ..." % os.path.basename(path), flush=True)
        try:
            kind, count = read(path, california, kansas)
        except Trouble as err:
            print("  " + str(err))
            continue
        except (OSError, zipfile.BadZipFile, ET.ParseError, csv.Error, UnicodeError) as err:
            print("  Couldn't read it (%s). Download it again." % err)
            continue
        got.add(kind)
        print("  %s list, %s rows" % (kind, format(count, ",")), flush=True)
    if not got:
        raise Trouble("Nothing was added. more.csv is unchanged.")
    have = []
    if os.path.exists(os.path.join(HERE, "beers.csv")):
        with open(os.path.join(HERE, "beers.csv"), encoding="utf-8", newline="") as handle:
            have = [row for row in list(csv.reader(handle))[1:] if len(row) == 4]
    rows = merge(california, kansas, have)
    with open(OUT + ".new", "w", encoding="utf-8", newline="") as handle:
        out = csv.writer(handle)
        out.writerow(["name", "maker", "style", "abv"])
        out.writerows(rows)
    os.replace(OUT + ".new", OUT)
    print("\nAdded %s beers from %s breweries. %s of them have an ABV." % (
        format(len(rows), ","), format(len({r[1] for r in rows}), ","), format(sum(bool(r[3]) for r in rows), ",")))
    for name in ("California", "Kansas"):
        if name not in got:
            print("The %s list is still missing. Run this again once you have it." % name)


if __name__ == "__main__":
    try:
        main()
    except Trouble as err:
        sys.exit(str(err))
    except (KeyboardInterrupt, EOFError):
        sys.exit("\nStopped.")
