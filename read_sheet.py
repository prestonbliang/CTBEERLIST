#!/usr/bin/env python3
"""Turn the restaurant's tap sheet into tapsheet.json, which the app follows.

    python3 read_sheet.py "CT Bar Inventory_Draft Only.xlsx"      read the sheet
    python3 read_sheet.py --set 4 name="Nado" maker="Coronado Brewing Company" \\
        style="Japanese Rice Lager" abv=4.5 suggest="4/5.50//8.50/15.50"    settle one tap
    python3 read_sheet.py --hold 4                                nobody can tell which beer it is
    python3 read_sheet.py --check                                 is it ready to publish, and what needs a person?
    python3 read_sheet.py --live 4 25                             after publishing: did those taps reach the TV?

A tap whose line hasn't changed keeps the details it already had. A new line is looked up in the
built-in beer lists. Whatever can't be matched is marked "check" and stays off the TV until --set.
Beers in the BACK-UP columns whose text is black are in the cooler. They go in the file as "backups", so staff can
enter prices before a beer is tapped. They are called backup-3 (for tap 3) here, and --set works on them too.
--hold leaves what the TV shows on that tap alone, until the sheet's line changes.

People make mistakes on the sheet, so it isn't taken at its word:
- A beer with a tapped date is pouring, whatever its color.
- An unclear tap is noted once, for a person to look at. "notes" in the file remembers what was already said.
- When many taps change at once, or the sheet can't be read, nothing on the TV changes until a person says so.

The taps the sheet calls "Nitro" are saved too, so the app can mark them.

This repository may be public, so keg costs are printed on the screen but never saved to the file.
suggest is the price for 5 / 8 / 13 / 16 / 32 oz. Staff see it; guests don't until staff save it.
Reading the sheet needs one extra package: pip install openpyxl
"""
import json
import os
import re
import sys
import subprocess
import tempfile
import time
import urllib.request
from datetime import date, datetime, timedelta, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import server  # noqa: E402
from server import COMMON, Problem, maker_key, plain  # noqa: E402

FILE = server.TAPSHEET
TAPS = [str(n) for n in range(1, 33)] + list("ABCDEFG")
HAPPY = "$6 'til 6"
BACKUP = {5: "", 6: "b"}  # the columns with back-ups, and what their names end in
GREEN, ORANGE = {"00B050"}, {"ED7D31", "FF9900"}  # not delivered yet; happy hour beer
NO_COST = re.compile(r"[-\u2013\s]*\$\s*\?+")  # "$???"
COST = re.compile(r"[-\u2013\s]*(?:(50\s*L|1/\d\s*bbl)\b[\s-]*)?\$\s*(\d+(?:\.\d+)?)", re.I)
DATE = re.compile(r"[-\u2013\s]*\b(\d{1,2})/(\d{1,2})(?:/(?:20)?\d\d)?\s*$")
RED = {"FF0000"}  # how the staff write the tapped date
LIVE = "https://ctbeerlist.vercel.app/api/board"
MOST_OFF, MOST_BLANK, MOST_CHANGED = 5, 5, 12  # more than this in one go looks like a mistake


class Stop(Exception):
    """The sheet looks wrong. Nothing on the TV may change until a person has looked."""


def load():
    if not os.path.exists(FILE):
        return {"tapsheet": 1, "made": 0, "sheet_changed": "", "taps": {}}
    with open(FILE, encoding="utf-8") as handle:
        return json.load(handle)


def save(data, same=False):
    """same: nothing changed for the TV, so the app doesn't need to follow this version."""
    if not same:
        data["made"] = max(int(time.time()), data["made"] + 1)
    data["taps"] = {t: data["taps"][t] for t in TAPS if t in data["taps"]}
    lines = ",\n".join("  %s: %s" % (json.dumps(t), json.dumps(e, ensure_ascii=False)) for t, e in data["taps"].items())
    data["backups"] = dict(sorted(data.get("backups", {}).items(), key=lambda b: TAPS.index(b[0].rstrip("b"))))
    extra_nitro = ' "nitro": %s,\n' % json.dumps(data["nitro"]) if data.get("nitro") else ""
    backups = ",\n".join("  %s: %s" % (json.dumps(t), json.dumps(e, ensure_ascii=False)) for t, e in data["backups"].items())
    extra = "".join(' "%s": %s,\n' % (k, json.dumps(data[k], ensure_ascii=False)) for k in ("stopped", "notes") if data.get(k))
    with open(FILE, "w", encoding="utf-8") as handle:
        handle.write('{\n "tapsheet": 1,\n "made": %d,\n "sheet_changed": %s,\n%s "taps": {\n%s\n },\n "backups": {\n%s\n }\n}\n'
                     % (data["made"], json.dumps(data["sheet_changed"]), extra + extra_nitro, lines, backups))


def rgb(font):
    color = font.color if font is not None else None
    return color.rgb[-6:] if color is not None and color.type == "rgb" else ""


def shade(font):
    """Like rgb, but a color from the workbook's theme counts as a color, unless it's the ordinary text color."""
    color = font.color if font is not None else None
    if color is None or color.type == "theme" and color.theme == 1 or color.type == "indexed" and color.indexed in (8, 64):
        return "000000"
    return color.rgb[-6:] if color.type == "rgb" else "other"


def is_black(cell):
    color = seen_color(cell, shade)
    return bool(re.fullmatch(r"[0-9A-Fa-f]{6}", color)) and all(int(color[i:i + 2], 16) < 0x48 for i in (0, 2, 4))


def seen_color(cell, rgb=rgb):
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


def today():
    """In San Diego, without needing a time zone list. An hour off in summer doesn't matter here."""
    return (datetime.now(timezone.utc) - timedelta(hours=8)).date()


def tapped(cell, raw, now=None):
    """What the date at the end of a line says: "yes" it was tapped, "later", "odd", or "" for no date."""
    found = DATE.search(raw)
    if not found:
        return ""
    now, month, day = now or today(), int(found[1]), int(found[2])
    if found[0].strip(" -\u2013") in ("1/2", "1/4", "1/6"):  # also keg sizes, so believe it only in red
        parts = cell.value if isinstance(cell.value, list) else []
        if not any(hasattr(p, "font") and rgb(p.font) in RED and DATE.search(" " + str(p)) for p in parts):
            return ""
    near = []
    for year in (now.year - 1, now.year, now.year + 1):
        try:
            near.append(date(year, month, day))
        except ValueError:
            pass
    if not near:
        return "odd"
    return "later" if min(near, key=lambda d: abs((d - now).days)) > now + timedelta(days=1) else "yes"


def bare(raw):
    """A line without its cost, date and stray dashes."""
    line = COST.sub(" ", NO_COST.sub(" ", raw))
    return DATE.sub("", " ".join(line.split())).strip(" -\u2013|")


def backups_of(page, rows):
    """{"3": (line, cost note, happy hour or not)} for the black beers in the BACK-UP columns, or None if those have moved.
    Green ones may not be here yet, and other colors have their own meaning in the sheet's KEY."""
    out = {}
    for column, end in BACKUP.items():
        if plain(str(page.cell(1, column).value or "")) != "back up":
            return None
        options = False
        for row in range(2, max(rows) + 1):
            cell = page.cell(row, column)
            raw = " ".join(str(cell.value or "").split())
            options = options or "til 6" in plain(raw)  # below "$6 Til 6 - Good beer options" is a wish list, not kegs
            line = bare(raw)
            if row not in rows or options or not line or plain(line) in ("open", "tbd") or line.upper().startswith("N/A") or not is_black(cell):
                continue
            out[rows[row] + end] = (line, cost_note(raw), seen_color(cell))
    return out


def cost_note(raw):
    cost = COST.search(raw)
    return "%s keg, $%s" % (cost.group(1) or "full-size", cost.group(2)) if cost else "no cost given"


def lines_of(path):
    """What the sheet says is on tap, and the back-ups. On tap is {tap: (line without costs or dates, the color people see, cost note, what its tapped date says)}.
    Last come the taps whose kind of beer, in the column between, is Nitro."""
    import openpyxl
    try:
        book = openpyxl.load_workbook(path, rich_text=True)  # keeps the color of each word
    except Exception as err:
        raise Stop("the file can't be opened as a spreadsheet (%s)." % type(err).__name__)
    if "Draft Inventory" not in book.sheetnames:
        raise Stop("there is no Draft Inventory tab.")
    page = book["Draft Inventory"]
    if plain(str(page["B1"].value or "")) != "tap" or plain(str(page["D1"].value or "")) != "on tap":
        raise Stop("the TAP and ON-TAP columns have moved.")
    out, rows, nitro = {}, {}, []
    for row in range(2, 80):
        label = str(page.cell(row, 2).value or "").strip()
        tap = re.fullmatch(r"(\d{1,2})(?:\.0)?|S\d+\s*-\s*([A-G])", label)
        tap = tap and (tap.group(1) or tap.group(2))
        if tap not in TAPS or tap in out:
            continue
        cell = page.cell(row, 4)
        raw = " ".join(str(cell.value or "").split())
        color = seen_color(cell)
        rows[row] = tap
        if plain(str(page.cell(row, 3).value or "")) == "nitro":
            nitro.append(tap)
        out[tap] = (bare(raw), color, cost_note(raw), tapped(cell, raw))
    missing = [t for t in TAPS if t not in out]
    if missing:
        raise Stop("couldn't find tap %s." % ", ".join(missing))
    return out, backups_of(page, rows), nitro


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


NO_ABV = "has no ABV. Copy it from the keg"
HELD = "can't be matched to a beer. The TV was left alone. Check the spelling, or type the beer on the staff page"


def note(line, color, when):
    """What a person should look at on this tap, or nothing."""
    if not line:
        return "blank on the sheet. Type the beer, or OPEN. The TV was left alone"
    if plain(line) == "open":
        return ""
    if color in GREEN:
        return {"yes": "has a tapped date but is still green. The TV shows it as pouring. If that's right, make the text black",
                "later": "is green with a date that hasn't come yet. The TV was left alone",
                "odd": "is green and its date isn't a real date. The TV was left alone",
                }.get(when, "is green, so not here yet, and has no tapped date. The TV was left alone")
    return {"yes": "", "later": "is on the TV, but its tapped date hasn't come yet",
            "odd": "is on the TV, but its tapped date isn't a real date"}.get(when, "is on the TV, but has no tapped date")


def halt(data, changed, why):
    """Remember why the sheet was refused, so it is reported once and not every two hours."""
    before = data.get("stopped", {})
    again = before.get("why") == why
    if not again:
        data["stopped"] = {"changed": changed, "why": why}
        save(data, same=True)
    sys.exit("STOP%s: %s Nothing on the TV was changed." % (" (already reported)" if again else "", why))


def read(path, changed, force):
    data = load()
    try:
        lines, spare, nitro = lines_of(path)
        old = data["taps"]
        busy = [t for t in TAPS if old.get(t) and plain(old[t]["on"]) not in ("", "open")]
        off = [t for t in busy if plain(lines[t][0]) == "open"]
        blank = [t for t in busy if not lines[t][0]]
        moved = [t for t in TAPS if old.get(t) and old[t]["on"] != lines[t][0]]
        if not force:
            for taps, most, what in ((off, MOST_OFF, "went OPEN"), (blank, MOST_BLANK, "went blank"), (moved, MOST_CHANGED, "changed")):
                if len(taps) > most:
                    raise Stop("%d taps %s at once, which looks like a mistake: %s." % (len(taps), what, ", ".join(taps)))
    except Stop as err:
        halt(data, changed, str(err))
    finder, taps, report = None, {}, []
    notes = {t: n for t in TAPS for n in [note(lines[t][0], lines[t][1], lines[t][3])] if n}
    for tap in TAPS:
        line, color, cost, when = lines[tap]
        was = old.get(tap)
        tag = HAPPY if tap.isalpha() or color in ORANGE else ""
        waiting = not line or color in GREEN and when != "yes" and plain(line) != "open"
        if was and was["on"] == line and was.get("held") and not waiting:
            taps[tap] = was
            continue
        if was and was["on"] == line and not was.get("held") and bool(was.get("wait")) == waiting \
                and (not was.get("beer") or was["beer"].get("tag", "") == tag):
            taps[tap] = was
            continue
        if plain(line) == "open":
            taps[tap] = {"on": "OPEN", "beer": None}
            report.append("%s: now OPEN" % tap)
        elif waiting:
            taps[tap] = {"on": line, "beer": None, "wait": True}
            report.append("%s: %s. Left alone." % (tap, "blank on the sheet" if not line else "green, so not here yet: " + line))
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
    backups, before = {}, data.get("backups", {})
    if spare is None:
        backups = before
        report.append("The BACK-UP columns have moved, so the back-ups were left as they were.")
    for key, (line, cost, _color) in (spare or {}).items():
        was, tag = before.get(key), HAPPY if key[0].isalpha() else ""
        again = was or next((b for b in before.values() if b["on"] == line), None)
        if again and again["on"] == line and again["beer"].get("tag", "") == tag:
            backups[key] = again
            continue
        tap = next((e for e in list(taps.values()) + list(before.values()) if e["on"] == line and e.get("beer") and not e.get("check")), None)
        if tap:  # already worked out: another keg of what is on tap, or a back-up that moved rows
            beer, sure = dict(tap["beer"]), True
        else:
            finder = finder or Finder()
            beer, sure = finder.find(line)
        beer.pop("tag", None)
        backups[key] = {"on": line, "beer": {**beer, **({"tag": tag} if tag else {})}, **({} if sure else {"check": True})}
        report.append("backup-%s: %s  (%s)\n     %s %s | %s | %s | %s%%" % (
            key, line, cost, "matched:" if sure else "CHECK THIS, best guess:", beer["name"] or "?", beer["maker"] or "?",
            beer["style"] or "no style", beer["abv"] or "?"))
    report += ["backup-%s: gone (%s)" % (k, b["on"]) for k, b in before.items() if k not in backups]
    nitro = nitro or data.get("nitro", [])
    if nitro != data.get("nitro", []):
        report.append("Nitro taps: " + ", ".join(nitro))
    if taps == old and backups == before and nitro == data.get("nitro", []) and not data.get("stopped") and notes == {t: n for t, n in data.get("notes", {}).items() if n != NO_ABV and n != HELD}:
        print("No tap changed. Nothing to publish.")
        return
    same = taps == old and backups == before and nitro == data.get("nitro", [])  # only the notes are new, so the app has nothing to do
    kept = {t: n for t, n in data.get("notes", {}).items() if n in (NO_ABV, HELD) and taps[t] == old.get(t)}
    data.update(taps=taps, backups=backups, nitro=nitro, notes={**kept, **notes}, sheet_changed=changed or data["sheet_changed"])
    data.pop("stopped", None)
    save(data, same)
    print("%d taps or back-ups changed:\n%s" % (len(report), "\n".join(report)) if report else "No tap changed, but the notes did. Go on to --check and publish.")


def hold(tap):
    data = load()
    entry = data["taps"].get(tap)
    if not entry or not entry.get("check"):
        sys.exit("Tap %s isn't waiting for a decision." % tap)
    data["taps"][tap] = {"on": entry["on"], "beer": None, "wait": True, "held": True}
    save(data)
    print("Tap %s: the TV keeps what it has until the sheet's line changes." % tap)


def settle(tap, pairs):
    data = load()
    spare = re.fullmatch(r"BACKUP-(\w+)", tap)
    entry = data.get("backups", {}).get(re.sub(r"(?<=.)B$", "b", spare[1])) if spare else data["taps"].get(tap)
    if entry and entry.pop("held", None):  # somebody worked it out after all
        entry.pop("wait", None)
        entry["beer"] = {"name": "", "maker": "", "style": "", "abv": "", **({"tag": HAPPY} if tap.isalpha() else {})}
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


def published():
    """The file as it was last published, to tell new notes from ones a person has already been given."""
    try:
        return json.loads(subprocess.run(["git", "show", "HEAD:tapsheet.json"], cwd=HERE, capture_output=True, check=True).stdout)
    except (OSError, ValueError, subprocess.CalledProcessError):
        return {"taps": {}}


def check():
    data, bad = load(), []
    notes = {t: n for t, n in data.get("notes", {}).items() if n not in (NO_ABV, HELD)}
    for tap, entry in data["taps"].items():
        if entry.get("held"):
            notes[tap] = HELD
        elif entry.get("beer") and not entry["beer"].get("abv") and not entry.get("check"):
            notes.setdefault(tap, NO_ABV)
    if notes != data.get("notes", {}):
        data["notes"] = notes
        save(data, same=True)
    with open(FILE, encoding="utf-8") as handle:
        if "$" in handle.read().replace(json.dumps(HAPPY)[1:-1], ""):
            bad.append("There is a dollar amount in the file. Keg costs must not be published.")
    if sorted(data["taps"]) != sorted(TAPS):
        bad.append("Some taps are missing.")
    for tap, entry in list(data["taps"].items()) + [("backup-" + k, b) for k, b in data.get("backups", {}).items()]:
        if entry.get("check"):
            bad.append("Tap %s isn't settled: %s" % (tap, entry["on"]))
    os.environ.pop("VERCEL_ENV", None)
    if not server.App(tempfile.mkdtemp(), 0).sheet:
        bad.append("The app can't read the file.")
    last = published()
    fresh = [t for t in TAPS if t in notes and not (last.get("notes", {}).get(t) == notes[t]
                                                    and last["taps"].get(t, {}).get("on") == data["taps"][t]["on"])]
    if fresh:
        print("NEW, TELL A PERSON:\n" + "\n".join("  Tap %s, %s: %s." % (t, data["taps"][t]["on"] or "no beer", notes[t]) for t in fresh))
    if len(notes) > len(fresh):
        print("Already told, don't repeat: tap " + ", ".join(t for t in TAPS if t in notes and t not in fresh))
    if bad:
        sys.exit("NOT READY\n" + "\n".join(bad))
    print("READY: %d beers, %d open, %d left alone, %d back-ups" % (
        sum(bool(e.get("beer")) for e in data["taps"].values()),
        sum(not e.get("beer") and not e.get("wait") for e in data["taps"].values()),
        sum(bool(e.get("wait")) for e in data["taps"].values()), len(data.get("backups", {}))))


def live(taps):
    """Is the TV showing what the sheet says? Give the taps that just changed, to hear about their prices too."""
    wanted, board, wrong = load()["taps"], {}, ["not read yet"]
    for turn in range(16):  # a new version takes a minute or two to go up
        if turn:
            time.sleep(15)
        try:
            with urllib.request.urlopen(LIVE, timeout=20) as reply:
                board = {b["tap"]: b for b in json.load(reply)["beers"]}
        except (OSError, ValueError, KeyError) as err:
            wrong = ["the TV page didn't answer (%s)" % type(err).__name__]
            continue
        wrong = ["tap %s should be %s and the TV has %s" % (t, (e["beer"] or {}).get("name", "OPEN"), board.get(t, {}).get("name", "nothing"))
                 for t, e in wanted.items() if t in taps and not e.get("wait") and not e.get("check")
                 and plain((e["beer"] or {}).get("name")) != plain(board.get(t, {}).get("name"))]
        if not wrong:
            break
    others = [t for t, e in wanted.items() if t not in taps and not e.get("wait") and not e.get("check") and bool(e["beer"]) != (t in board)]
    if others:
        print("Different from the sheet, which is fine if staff changed it on a phone: tap " + ", ".join(others))
    for tap in taps:
        beer = board.get(tap)
        if beer and not any(beer["prices"].values()):
            print("No prices on tap %s, %s. Suggested: %s" % (tap, beer["name"], json.dumps((wanted[tap].get("beer") or {}).get("suggest") or "none")))
    if wrong:
        sys.exit("NOT ON THE TV: " + "; ".join(wrong))
    print("ON THE TV: %d beers%s" % (len(board), ", with tap %s as the sheet says" % ", ".join(taps) if taps else ""))


def main():
    args = sys.argv[1:]
    try:
        if args[:1] == ["--check"]:
            check()
        elif args[:1] == ["--set"] and len(args) > 2:
            settle(args[1].upper(), args[2:])
        elif args[:1] == ["--hold"] and len(args) == 2:
            hold(args[1].upper())
        elif args[:1] == ["--live"]:
            live([t for t in (a.upper().strip(",") for a in args[1:]) if t in TAPS])
        elif args and not args[0].startswith("-"):
            changed = next((a.split("=", 1)[1] for a in args[1:] if a.startswith("--changed=")), "")
            read(args[0], changed, "--force" in args)
        else:
            print(__doc__)
    except Problem as err:
        sys.exit(str(err))


if __name__ == "__main__":
    main()
