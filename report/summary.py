"""Triage the fixed corpus. One vote per page and finding, plus a union."""
import json
import re
from collections import Counter, defaultdict

from readback import OUT, load

pages = load("pages")
pixels = load("pixels")
assert pages == pixels["keys"] and not pixels["differences"]
counts = Counter()
index = defaultdict(list)
rows = []
affected = set()
for key in pages:
    meta = load(key)
    g = load(key+".geo")
    result = load(key+".read")
    assert not result["flags"], (key, result["flags"])
    texts, events = g["texts"], g["events"]
    codes = set(sum(g["warnings"].values(), []))
    ids = set()
    clipped = any(e["type"] == "short-bar" for e in events)
    for e in events:
        kind = e["type"]
        a = texts[e["i"]] if "i" in e else {}
        b = texts[e["j"]] if "j" in e else {}
        part = a.get("part")
        if kind.startswith("tag plate "):
            # White masks can only hide earlier text. Reverse intersections
            # and text pairs on those masks are the same event.
            label = kind.removeprefix("tag plate ")
            if any(t["part"] == "tag" and t["value"] == label for t in texts[a["i"]+1:]):
                ids.add("F01")
                ids.add("mask-"+part)
        if kind == "pair" and part == b["part"] == "A-ANNO-DIMS" and a["y"] == b["y"]:
            ids.add("F02")
        if kind == "wall" and part == "A-ANNO-DIMS":
            ids.add("F03")
        if kind == "wall" and part == "A-ANNO-TEXT" and "W_ANNOTATION_OVERLAP" not in codes:
            ids.add("U01")
        if kind in {"pair", "crosses-divider"} and part in {"schedule", "openings", "outdoor"}:
            if kind == "crosses-divider" and part == "openings" and re.fullmatch(r"\d+[.,]\d+", a["value"]):
                ids.add("F05")
            else:
                ids.add("F04")
        assert kind != "wrong-bar"
        if kind == "short-bar":
            ids.add("F06")
        if kind == "page" and part == "A-ANNO-DIMS":
            ids.add("F07")
        if kind == "page" and part in {"L-PLNT", "A-ANNO-TEXT"}:
            if key == "pinned":
                ids.add("pinned-control")
            else:
                ids.add("F08")
        if kind in {"bar-title", "frame-page"} and not clipped:
            ids.add("F09")
        if kind == "frame":
            if part == "title" and "W_TITLE_OVERFLOW" not in codes:
                ids.add("F10" if "level" in meta else "F11")
            if part in {"legend", "schedule"}:
                ids.add("F04")
            if part == "notes":
                ids.add("F13" if re.fullmatch(r"\d+\.|[说明注]+", a["value"]) else "F04")
        if kind == "pointer":
            ids.add("F12")
    for col, actual, expected, same in result["checks"]:
        counts[col] += 1
        if not same:
            ids.add({"positive width":"F15", "tag cm reference":"D01"}[col])
    control = {"whitespace":"space-control", "space-dim":"space-dim-control"}.get(key)
    if control:
        assert (OUT/(key+".png")).read_bytes() == (OUT/(control+".png")).read_bytes()
        if result["pdfFirstSpanPt"] > load(control+".read")["pdfFirstSpanPt"]:
            ids.add("F14")
    for issue in ids:
        index[issue].append(key)
    confirmed = sorted(i for i in ids if i.startswith("F"))
    if confirmed:
        affected.add(meta["id"])
    rows.append({"page":key, "source":meta["id"], "confirmed":confirmed,
                 "codes":sorted(codes), "events":len(events)})
totals = dict(plans=len({r["source"] for r in rows}), pages=len(pages),
              affectedPlans=len(affected), affectedPages=sum(bool(r["confirmed"]) for r in rows),
              withoutDiagnostics=sum(bool(r["confirmed"]) and not r["codes"] for r in rows),
              rawGeometryPages=sum(bool(r["events"]) for r in rows),
              pageHits={k:len(index[k]) for k in sorted(index)}, comparisons=dict(counts))
print(json.dumps(totals, indent=2))
for k in sorted(index):
    print(k, *index[k])
(OUT/"summary.json").write_text(json.dumps(
    {"totals":totals, "index":dict(sorted(index.items())), "rows":rows}, indent=2))


with (OUT/"pages.tsv").open("w") as f:
    print("page", "source", "findings", "other evidence", "diagnostic codes", sep="\t", file=f)
    for r in rows:
        other = [i for i in sorted(index) if not i.startswith("F") and r["page"] in index[i]]
        print(r["page"], r["source"], ",".join(r["confirmed"]) or "-", ",".join(other) or "-",
              ",".join(r["codes"]) or "-", sep="\t", file=f)
