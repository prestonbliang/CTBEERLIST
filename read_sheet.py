#!/usr/bin/env python3
"""Turn the restaurant's tap sheet into tapsheet.json, which the app follows.

    python3 read_sheet.py "CT Bar Inventory_Draft Only.xlsx"      read the sheet
    python3 read_sheet.py --set 4 name="Nado" maker="Coronado Brewing Company" \\
        style="Japanese Rice Lager" abv=4.5 suggest="4/5.50//8.50/15.50"    settle one tap
    python3 read_sheet.py --check                                 is it ready to publish?

A tap whose line hasn't changed keeps the details it already had. A new line is looked up in the
built-in beer lists. Whatever can't be matched is marked "check" and stays off the TV until --set.

This repository may be public, so keg costs are printed on the screen but never saved to the file.
suggest is the price for 5 / 8 / 13 / 16 / 32 oz. Staff see it; guests don't until staff save it.
Reading the sheet needs one extra package: pip install openpyxl
"""
import json
import os
import re
import sys
import tempfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import server  # noqa: E402
from server import COMMON, Problem, maker_key, plain  # noqa: E402

FILE = server.TAPSHEET
TAPS = [str(n) for n in range(1, 33)] + list("ABCDEFG")
HAPPY = "$6 'til 6"
GREEN, ORANGE = {"00B050"}, {"ED7D31", "FF9900"}  # not delivered yet; happy hour beer
COST = re.compile(r"[-\u2013\s]*(?:(50\s*L|1/\d\s*bbl)\b[\s-]*)?\$\s*(\d+(?:\.\d+)?)", re.I)
DATE = re.compile(r"[-\u2013\s]*\b\d{1,2}/\d{1,2}\s*$")


def load():
    if not os.path.exists(FILE):
        return {"tapsheet": 1, "made": 0, "sheet_changed": "", "taps": {}}
    with open(FILE, encoding="utf-8") as handle:
        return json.load(handle)


def save(data):
    data["made"] = max(int(time.time()), data["made"] + 1)
    data["taps"] = {t: data["taps"][t] for t in TAPS if t in data["taps"]}
    lines = ",\n".join("  %s: %s" % (json.dumps(t), json.dumps(e, ensure_ascii=False)) for t, e in data["taps"].items())
    with open(FILE, "w", encoding="utf-8") as handle:
        handle.write('{\n "tapsheet": 1,\n "made": %d,\n "sheet_changed": %s,\n "taps": {\n%s\n }\n}\n'
                     % (data["made"], json.dumps(data["sheet_changed"]), lines))


def rgb(font):
    color = font.color if font is not None else None
    return color.rgb[-6:] if color is not None and color.type == "rgb" else ""


def seen_color(cell):
    """The color a person sees on the beer's name. Words can have their own color, which hides the cell's:
    a keg that has arrived may be typed over in black while the cell underneath is still green."""
    if not isinstance(cell.value, list):
        return rgb(cell.font)
    letters = {}
    for part in cell.value:
        color = rgb(part.font) if hasattr(part, "font") else rgb(cell.font)
        words = DATE.sub("", COST.sub(" ", str(part)))
        letters[color] = letters.get(color, 0) + sum(c.isalpha() for c in words)
    return max(letters, key=letters.get) if any(letters.values()) else rgb(cell.font)


def lines_of(path):
    """{tap: (line without costs or dates, the color people see, cost note)}"""
    import openpyxl
    book = openpyxl.load_workbook(path, rich_text=True)  # keeps the color of each word
    if "Draft Inventory" not in book.sheetnames:
        sys.exit("STOP: there is no Draft Inventory tab. Nothing was changed.")
    page = book["Draft Inventory"]
    if plain(str(page["B1"].value or "")) != "tap" or plain(str(page["D1"].value or "")) != "on tap":
        sys.exit("STOP: the TAP and ON-TAP columns have moved. Nothing was changed.")
    out = {}
    for row in range(2, 80):
        label = str(page.cell(row, 2).value or "").strip()
        tap = re.fullmatch(r"(\d{1,2})(?:\.0)?|S\d+\s*-\s*([A-G])", label)
        tap = tap and (tap.group(1) or tap.group(2))
        if tap not in TAPS or tap in out:
            continue
        cell = page.cell(row, 4)
        raw = " ".join(str(cell.value or "").split())
        color = seen_color(cell)
        cost = COST.search(raw)
        line = COST.sub(" ", raw)
        line = DATE.sub("", " ".join(line.split())).strip(" -\u2013|")
        out[tap] = (line, color, "%s keg, $%s" % (cost.group(1) or "full-size", cost.group(2)) if cost else "no cost given")
    missing = [t for t in TAPS if t not in out]
    if missing:
        sys.exit("STOP: couldn't find tap %s. Nothing was changed." % ", ".join(missing))
    return out


class Finder:
    def __init__(self):
        with open(server.STARTER, encoding="utf-8") as handle:
            self.house = json.load(handle)["beers"]
        self.spelling = {maker_key(b["maker"]): b["maker"] for b in self.house}  # "Pure Project Brewing", every time
        app = server.App(tempfile.mkdtemp(), 0)
        self.listed = {}
        for _name, _all, (name, maker, style, abv, _source) in app.beers:
            key = maker_key(maker)
            self.listed.setdefault(key.split()[0] if key else "", []).append(
                {"name": name, "maker": maker, "style": server.tidy_style(style), "abv": abv})

    def find(self, line):
        """(beer, sure). Sure means the brewery and every word of the beer's name are in the line, and nothing is left over."""
        quoted = re.search(r"[\"\u201c](.+?)[\"\u201d]", line)
        words = set(plain(line).split())
        front = plain(line[:quoted.start()] if quoted else line)
        core = set(plain(quoted.group(1)).split()) - COMMON if quoted else set()
        abv = re.search(r"(\d+(?:\.\d+)?)\s*%", line)
        best = None
        for rank, pool in ((2, self.house), (1, [b for w in front.split() for b in self.listed.get(w, [])])):
            for beer in pool:
                key = maker_key(beer["maker"])
                if not key or key.split()[0] not in front.split():
                    continue
                name = set(re.sub(r"\b20\d\d\b", "", plain(beer["name"])).split())
                if quoted:
                    if not core or not core <= name:
                        continue
                    sure = rank == 2 or name - COMMON <= words
                else:
                    if not name - COMMON or not name <= words:
                        continue
                    sure = True
                score = (sure, rank, (" " + key + " ") in " " + front + " ", len(name & words), -len(name - words), bool(beer["abv"]))
                if best is None or score > best[0]:
                    best = (score, beer, sure)
        if best:
            beer = {k: best[1].get(k, "") for k in ("name", "maker", "style", "abv")}
            beer["maker"] = self.spelling.get(maker_key(beer["maker"]), beer["maker"])
            beer["abv"] = beer["abv"] or (abv.group(1) if abv else "")
            return beer, best[2]
        return {"name": quoted.group(1).strip() if quoted else "", "maker": "", "style": "",
                "abv": abv.group(1) if abv else ""}, False


def read(path, changed, force):
    data, lines, finder = load(), lines_of(path), None
    old, taps, report = data["taps"], {}, []
    for tap in TAPS:
        line, color, cost = lines[tap]
        was = old.get(tap)
        tag = HAPPY if tap.isalpha() or color in ORANGE else ""
        if was and was["on"] == line and bool(was.get("wait")) == (color in GREEN) \
                and (not was.get("beer") or was["beer"].get("tag", "") == tag):
            taps[tap] = was
            continue
        if plain(line) == "open":
            taps[tap] = {"on": "OPEN", "beer": None}
            report.append("%s: now OPEN" % tap)
        elif not line or color in GREEN:
            taps[tap] = {"on": line, "beer": None, "wait": True}
            report.append("%s: %s. Left alone." % (tap, "blank on the sheet" if not line else "green, so not delivered yet: " + line))
        else:
            if was and was.get("beer") and was["on"] == line:
                beer, sure = dict(was["beer"]), not was.get("check")  # only the color changed
            else:
                finder = finder or Finder()
                beer, sure = finder.find(line)
            beer.pop("tag", None)
            taps[tap] = {"on": line, "beer": {**beer, **({"tag": tag} if tag else {})}, **({} if sure else {"check": True})}
            report.append("%s: %s  (%s)\n     %s %s | %s | %s | %s%%" % (
                tap, line, cost, "matched:" if sure else "CHECK THIS, best guess:", beer["name"] or "?", beer["maker"] or "?",
                beer["style"] or "no style", beer["abv"] or "?"))
    emptied = [t for t in TAPS if old.get(t, {}).get("beer") and not taps[t].get("beer") and not taps[t].get("wait")]
    if len(emptied) > 10 and not force:
        sys.exit("STOP: %d taps went OPEN at once, which looks like a mistake. Nothing was changed. "
                 "If it's right, add --force." % len(emptied))
    if taps == old:
        print("No tap changed. Nothing to publish.")
        return
    data.update(taps=taps, sheet_changed=changed or data["sheet_changed"])
    save(data)
    print("%d taps changed:\n%s" % (len(report), "\n".join(report)))


def settle(tap, pairs):
    data = load()
    entry = data["taps"].get(tap)
    if not entry or not entry.get("beer"):
        sys.exit("Tap %s has no beer on the sheet." % tap)
    for pair in pairs:
        key, _, value = pair.partition("=")
        if key == "suggest":
            prices = value.split("/")
            if len(prices) != len(server.POURS):
                sys.exit("suggest needs 5 prices, for 5/8/13/16/32 oz. Leave one empty to skip it: 4/5.50//8.50/15.50")
            entry["beer"]["suggest"] = {i: p.strip() for (i, _n, _s), p in zip(server.POURS, prices) if p.strip()}
        elif key in ("name", "maker", "style", "abv", "ibu"):
            entry["beer"][key] = value.strip()
        else:
            sys.exit("Can't set %s." % key)
    if not entry["beer"]["name"] or not entry["beer"]["maker"]:
        sys.exit("A beer needs a name and a brewery.")
    entry.pop("check", None)
    save(data)
    print("Tap %s: %s" % (tap, json.dumps(entry["beer"], ensure_ascii=False)))


def check():
    data, bad = load(), []
    with open(FILE, encoding="utf-8") as handle:
        if "$" in handle.read().replace(json.dumps(HAPPY)[1:-1], ""):
            bad.append("There is a dollar amount in the file. Keg costs must not be published.")
    if sorted(data["taps"]) != sorted(TAPS):
        bad.append("Some taps are missing.")
    for tap, entry in data["taps"].items():
        if entry.get("check"):
            bad.append("Tap %s isn't settled: %s" % (tap, entry["on"]))
    os.environ.pop("VERCEL_ENV", None)
    if not server.App(tempfile.mkdtemp(), 0).sheet:
        bad.append("The app can't read the file.")
    for tap, entry in data["taps"].items():
        if entry.get("beer") and not entry["beer"].get("abv"):
            print("Note: no ABV for tap %s, %s" % (tap, entry["beer"]["name"]))
    if bad:
        sys.exit("NOT READY\n" + "\n".join(bad))
    print("READY: %d beers, %d open, %d left alone" % (
        sum(bool(e.get("beer")) for e in data["taps"].values()),
        sum(not e.get("beer") and not e.get("wait") for e in data["taps"].values()),
        sum(bool(e.get("wait")) for e in data["taps"].values())))


def main():
    args = sys.argv[1:]
    try:
        if args[:1] == ["--check"]:
            check()
        elif args[:1] == ["--set"] and len(args) > 2:
            settle(args[1].upper(), args[2:])
        elif args and not args[0].startswith("-"):
            changed = next((a.split("=", 1)[1] for a in args[1:] if a.startswith("--changed=")), "")
            read(args[0], changed, "--force" in args)
        else:
            print(__doc__)
    except Problem as err:
        sys.exit(str(err))


if __name__ == "__main__":
    main()
