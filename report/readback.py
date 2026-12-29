"""Read the exported files. Requires Python 3, Pillow and PyMuPDF."""
import json
import sys
from collections import Counter, defaultdict
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path

import fitz
from PIL import Image

OUT = Path("report/out")
PT = 72 / 25.4


def load(name):
    return json.loads((OUT / (name + ".json")).read_text())


def decimal(s):
    return None if s == "-" else Decimal(s.replace(",", "."))


def cells(geo, facts):
    """Read the numeric columns by row in the final SVG, including repeated values."""
    rows = defaultdict(lambda: defaultdict(list))
    for t in geo["texts"]:
        rows[t["part"]][t["y"]].append(t)
    checks = []

    def record(column, actual, expected):
        checks.append([column, actual, str(expected), decimal(actual) == expected])

    def area(column, actual, expected):
        record(column, actual, None if expected is None else Decimal(str(expected)))

    def table(part):
        return [[t["value"] for t in sorted(row, key=lambda t: t["x"])]
                for _, row in sorted(rows[part].items())][2:]

    if "schedule" in facts:
        entries = {r["id"]: r for r in facts["rooms"]}
        printed = table("schedule")
        data = [row for row in printed if len(row) == 4]
        for row, listed in zip(data, facts["schedule"], strict=True):
            room = entries[listed["id"]]
            assert row[0] == listed["no"]
            area("room", row[2], room["area_m2"])
            area("net", row[3], room.get("net_area_m2"))
        totals = facts["totals"]
        area("total", printed[-1][-2], totals["floor_area_m2"])
        area("total net", printed[-1][-1], totals.get("net_floor_area_m2"))
        # The grouped examples have disjoint rooms and one level of zones.
        at = 0
        for row in printed[:-1]:
            if len(row) == 1:
                group = []
            elif len(row) == 4:
                if "zones" in facts:
                    group.append(entries[facts["schedule"][at]["id"]])
                at += 1
            elif len(row) == 3:
                for j, key in enumerate(["area_m2", "net_area_m2"]):
                    record(key+" subtotal", row[j+1], sum(Decimal(str(r[key])) for r in group))

    if "openings" in rows:
        listed = facts["doors"] + facts["windows"]
        tags = [t["value"].split() for t in geo["texts"] if t["part"] == "tag"]
        for i, (row, obj, tag) in enumerate(zip(table("openings"), listed, tags, strict=True)):
            n = len(facts["doors"])
            prefix, pos, count = ("D", i+1, n) if i < n else ("W", i+1-n, len(listed)-n)
            assert row[0] == tag[0] == prefix + str(pos).zfill(max(2, len(str(count))))
            value = Decimal(str(obj["width"]))
            record("width", row[2], value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))
            if decimal(row[2]) == 0 and value > 0:
                checks.append(["positive width", row[2], str(value), False])
            if len(tag) == 2:
                if value < Decimal(".05"):
                    assert tag[1].replace(",", ".") == "<0.01"
                else:
                    cm = (Decimal.from_float(obj["width"])/10).quantize(Decimal(".01"), rounding=ROUND_HALF_UP)
                    record("tag cm decimal", tag[1], (value/10).quantize(Decimal(".01"), rounding=ROUND_HALF_UP))
                    if cm != decimal(tag[1]):
                        record("tag cm reference", tag[1], cm)

    if "schedule_outdoor" in facts:
        data = table("outdoor")
        items = {r["id"]:r for r in facts["outdoor"]}
        values = [Decimal(str(items[r["id"]]["area_m2"])) for r in facts["schedule_outdoor"]]
        group = Decimal(0)
        n = 0
        for row in data[:-1]:
            if len(row) == 3:
                record("outdoor", row[2], values[n])
                group += values[n]
                n += 1
            elif len(row) == 2:
                record("outdoor subtotal", row[1], group)
                group = Decimal(0)
        assert n == len(values)
        record("outdoor total", data[-1][-1], sum(values))
    if "schedule_fixtures" in facts:
        data = table("fixtures")
        counts = [r["count"] for r in facts["schedule_fixtures"]]
        for row, count in zip(data[:-1], counts, strict=True):
            record("fixtures", row[-1], count)
        record("fixtures total", data[-1][-1], sum(counts))
    return checks


def inspect(key):
    geo, meta = load(key+".geo"), load(key)
    checks = cells(geo, meta["facts"])
    left, top, right, bottom = geo["page"]
    w, h = right-left, bottom-top
    d = geo.get("denom")
    k = PT/d if d else min(1, 14400/max(w, h))
    result = {"checks": checks, "key": key}
    flags = []
    if d:
        assert all(abs(float(mm[:-2])*d-span) <= .006*d+.02
                   for mm, span in zip(geo["svgSize"], [w, h]))
        sheet = meta["sheet"]
        if sheet["grown"] and sheet["drawingFits"] and sheet["fits"]:
            flags.append("silent growth")
    with fitz.open(OUT/(key+".pdf")) as doc, Image.open(OUT/(key+".png")) as png:
        assert len(doc) == 1
        page = doc[0]
        assert abs(page.rect.width-w*k)<.03 and abs(page.rect.height-h*k)<.03
        assert png.width == meta["width"] and abs(png.height-h*png.width/w)<1.1
        # The footer is emitted in a different order. Compare as a multiset.
        trace = page.get_texttrace()
        pdf = ["".join(chr(c[0]) for c in run["chars"]) for run in trace]
        svg = [t["value"] for t in geo["texts"]]
        result["pdfLines"] = len(pdf)
        if Counter(pdf) != Counter(svg):
            flags.append("text runs")
            result["runDiff"] = [list((Counter(a)-Counter(b)).elements()) for a,b in [(svg,pdf),(pdf,svg)]]
        if key in {"whitespace","space-control","space-dim","space-dim-control"}:
            b = trace[0]["bbox"]
            result["pdfFirstSpanPt"] = round(b[2]-b[0],3)
        if "bar" in geo:
            bar = geo["bar"]
            # Look for adjacent fill and stroke rectangles in actual PDF operations.
            paths = page.get_drawings()
            x = (bar["a"][0]-left)*k
            y = (bar["a"][1]-top)*k
            rects = [(a["rect"], b["rect"]) for a,b in zip(paths,paths[1:])
                     if a["type"]=="f" and b["type"]=="s" and a["items"][0][0]=="re"
                     and abs(a["rect"].x0-x)<.03+w*5e-7
                     and abs(a["rect"].y0-y)<.03+h*5e-7]
            if len(rects)!=1:
                flags.append("PDF bar not isolated")
            else:
                a,b = rects[0]
                result["pdfBarPt"] = round(b.x1-a.x0,4)
                if abs(a.x1-b.x0)>.02 or abs(b.x1-a.x0-bar["mm"]*k)>.03:
                    flags.append("PDF bar span")
            # Measure the solid half at mid-height, accounting for its neighbour's pen.
            sx, sy = png.width/w, png.height/h
            mid = int(((bar["a"][1]+bar["a"][3])/2-top)*sy)
            start = (bar["a"][0]-left)*sx
            expected = bar["mm"]*sx/2
            if 0<=mid<png.height and 0<=start<png.width:
                line = png.crop((0,mid,png.width,mid+1)).convert("L")
                run = round(start)
                while run<png.width and line.getpixel((run,0))<180:
                    run+=1
                result["pngHalfPx"] = [round(run-start,2),round(expected,2)]
                visible = min(png.width-start,expected)
                if abs(run-start-visible)>2.5+(d or 0)*.09*sx:
                    flags.append("PNG bar sample")
            else:
                flags.append("PNG bar outside")
    result["flags"] = flags
    (OUT/(key+".read.json")).write_text(json.dumps(result,ensure_ascii=False,indent=2))
    failures = [x for x in checks if not x[-1]]
    if failures or flags:
        print(key, failures, flags)
    return result


if __name__ == "__main__":
    pages = sys.argv[1:] or load("pages")
    results = [inspect(k) for k in pages]
    print(len(results),"pages",sum(r["pdfLines"] for r in results),"PDF runs",
          sum("pdfBarPt" in r for r in results),"PDF bars")
    print(Counter(c[0] for r in results for c in r["checks"]))
    for a,b in [("whitespace","space-control"),("space-dim","space-dim-control")]:
        if a in pages and b in pages:
            same = (OUT/(a+".png")).read_bytes()==(OUT/(b+".png")).read_bytes()
            print(a,"PNG identical",same,"PDF widths (pt)",*[load(k+".read")["pdfFirstSpanPt"] for k in [a,b]])
