"""Independent checks for the finite families emitted by generate.mjs. No product imports."""
import io
import json
import math
import re
import sys
import xml.etree.ElementTree as ET
from collections import Counter, defaultdict

import ezdxf
from ezdxf.tools.text import plain_text, plain_mtext

counts, issues, examples = Counter(), Counter(), {}
seen = set()


def near(a, b, tol=0.008):
    return math.dist(a, b) < tol


def xy(v):
    return v[0], v[1]


def point(token):
    x, y = map(float, token.split(","))
    return x, -y


def svg_drawing(svg):
    # Generated plans only have M, L, circular A and Z. Compare in CAD coordinates.
    edges, labels = defaultdict(list), defaultdict(list)
    for group in ET.fromstring(svg).findall("{*}g"):
        layer = group.get("id")
        if layer not in ("A-WALL", "A-DOOR", "A-GLAZ", "A-FLOR", "A-ANNO-DIMS", "A-ANNO-TEXT"):
            continue
        for el in group:
            tag = el.tag.split("}")[-1]
            if tag == "text":
                labels[layer].append(("".join(el.itertext()), (float(el.get("x")), -float(el.get("y")))))
                continue
            if layer == "A-WALL" and not el.get("stroke"):
                continue  # tessellated fill
            if layer == "A-GLAZ" and not el.get("stroke"):
                continue  # SVG paints only the interior of this knockout
            if layer == "A-DOOR" and not el.get("stroke") and el.get("fill") == "none":
                continue  # invisible mask
            dst = edges[layer]
            if tag == "polygon":
                pts = [point(s) for s in el.get("points").split()]
                dst.extend(("L", a, b) for a, b in zip(pts, pts[1:] + pts[:1]))
            elif tag == "line":
                a, b = [(float(el.get("x"+i)), -float(el.get("y"+i))) for i in "12"]
                dst.append(("L", a, b))
            elif tag == "circle":
                dst.append(("C", (float(el.get("cx")), -float(el.get("cy"))), float(el.get("r"))))
            elif tag == "path":
                tokens = iter(el.get("d").split())
                for op in tokens:
                    if op == "M":
                        a = start = point(next(tokens))
                    elif op == "L":
                        b = point(next(tokens))
                        dst.append(("L", a, b))
                        a = b
                    elif op == "A":
                        r, ry, rot, large, sweep = [float(next(tokens)) for _ in range(5)]
                        assert r == ry and rot == large == 0
                        b = point(next(tokens))
                        # CAD traverses CCW. Reverse SVG's clockwise arcs before matching.
                        dst.append(("A", b, a, r) if sweep else ("A", a, b, r))
                        a = b
                    elif op == "Z":
                        if a != start:
                            dst.append(("L", a, start))
                    else:
                        raise ValueError(op)
            else:
                raise ValueError(tag)
    return edges, labels


def matches(entity, mark):
    d = entity.dxf
    if mark[0] == "L" and entity.dxftype() == "LINE":
        a, b = xy(d.start), xy(d.end)
        return (near(a, mark[1]) and near(b, mark[2])) or (near(a, mark[2]) and near(b, mark[1]))
    if mark[0] == "A" and entity.dxftype() == "ARC":
        # At house scale allow SVG's 0.01 mm grid plus angular error up to ~0.015 mm.
        return (near(xy(entity.start_point), mark[1], 0.025) and near(xy(entity.end_point), mark[2], 0.025)
                and abs(d.radius - mark[3]) < 0.006)
    return (mark[0] == "C" and entity.dxftype() == "CIRCLE" and near(xy(d.center), mark[1])
            and abs(d.radius - mark[2]) < 0.006)


def area(points):
    # Signed shoelace plus the circular segment between each chord and its arc.
    total = 0
    for (x, y, b), (u, v, _) in zip(points, points[1:] + points[:1]):
        total += (x*v - y*u) / 2
        if b:
            theta = 4 * math.atan(b)
            r = math.hypot(x-u, y-v) / (2 * abs(math.sin(theta/2)))
            total += r*r*(theta - math.sin(theta)) / 2
    return abs(total) / 1e6


def text(e):
    return plain_text(ezdxf.decode_dxf_unicode(e.dxf.text))


def inspect(q, page):
    key = q["id"], page.get("level")
    bad = {}

    def check(ok, why, evidence=None):
        if not ok:
            bad.setdefault(why, evidence)

    raw = page["dxf"]
    expected, labels = svg_drawing(page["svg"])
    doc = ezdxf.read(io.StringIO(raw))
    m = doc.modelspace()
    check(raw.isascii() and doc.dxfversion == "AC1015" and doc.units == 4 and
          doc.header["$MEASUREMENT"] == 1 and doc.header["$LWDISPLAY"] == 1, "header")
    declared = set(re.findall(r"\nAcDbLayerTableRecord\n2\n([^\n]+)", raw))
    for layer in declared:
        pen = doc.layers.get(layer).dxf.lineweight
        want = -3 if layer == "0" else 50 if layer.startswith("A-WALL") else 25 if layer == "A-DOOR" else None
        check(pen == want if want is not None else pen > 0, "layer pen", (layer, pen))

    ins = list(m.query("INSERT"))
    for tag, field in [("DOOR", "doors"), ("WINDOW", "windows"), ("OPENING", "openings")]:
        items = [e for e in ins if e.dxf.name.startswith(tag + "-")]
        counts[field] += len(items)
        check(len(items) == len(page[field]), "insert count")
        for item, ref in zip(items, page[field]):
            name = item.dxf.name
            w = str(ref["width"]).replace(".", "P")
            check(re.search("-" + w + r"(-\d+)?$", name), "width", (name, w))
            check(item.dxf.layer == ("A-GLAZ" if tag == "WINDOW" else "A-DOOR"), "insert layer")
            if tag == "OPENING":
                check(len(doc.blocks[name]) == 0, "opening block")

    flat, wall_layers = [], set()
    dims = list(m.query("DIMENSION"))
    counts["dimensions"] += len(dims)
    check(len(dims) == len(labels["A-ANNO-DIMS"]), "dim count")
    for e in m:
        if e.dxftype() in ("INSERT", "DIMENSION"):
            flat.extend(e.virtual_entities())
        else:
            flat.append(e)
    for e in flat + ins + dims:
        layer = e.dxf.layer
        check(layer in declared, "undeclared", layer)
        if layer.startswith("A-WALL"):
            wall_layers.add(layer)
    if q["kind"] == "junction":
        extra = {"existing": "", "new": "-NEWW", "demolish": "-DEMO"}[q["status"]]
        second = "A-WALL-" + (("LOAD"+extra) if q["load"] else (extra[1:] or "INTR"))
        check(wall_layers == {"A-WALL-EXTR", second}, "junction layers", wall_layers)
        fresh = [e for e in m.query("HATCH") if e.dxf.layer == second]
        check(bool(fresh) == (q["status"] != "demolish"), "wall fill")
        if q["status"] == "new" and q["mat"] == "brick":
            check(any(e.dxf.pattern_name == "ANSI32" for e in fresh), "new brick")
    if "category" in q:
        want = "A-WALL-" + ("INTR" if q["category"] == "partition" else "EXTR")
        check(wall_layers == {want}, "host layer", wall_layers)
    for e in flat:
        layer = e.dxf.layer
        if layer.startswith("A-WALL"):
            layer = "A-WALL"
        if e.dxftype() in ("LINE", "ARC", "CIRCLE"):
            marks = expected[layer]
            for i, mark in enumerate(marks):
                if matches(e, mark):
                    marks.pop(i)
                    break
            else:
                counts["extra " + layer + " " + e.dxftype()] += 1
                check(False, "geometry " + layer, (e.dxftype(), e.dxfattribs()))
        if e.dxftype() == "TEXT":
            val, at = text(e), xy(e.dxf.align_point)
            if val.startswith("Room areas net of walls"):
                check(val in page["svg"], "area note")
                continue
            for i, (v, pos) in enumerate(labels[layer]):
                if v == val and near(at, pos):
                    labels[layer].pop(i)
                    break
            else:
                check(False, "text " + layer, (val, at, str(labels[layer])[:140]))
    for layer, rest in expected.items():
        if rest:
            counts["missing " + layer] += len(rest)
            check(False, "geometry " + layer, rest[:1])
    for layer, rest in labels.items():
        check(not rest, "text " + layer, rest[:1])

    spans = []
    for dim in dims:
        d = dim.dxf
        if q["kind"] == "junction" and d.text and d.text.isdecimal() and abs(float(d.text) - q["t"]) < 0.001:
            counts["whole thickness overrides"] += 1
        check(dim.dimtype == 0 and d.layer == "A-ANNO-DIMS", "dim type")
        mm = abs(dim.get_measurement())
        spans.append(mm)
        figure = [t for t in doc.blocks[d.geometry] if t.dxftype() == "TEXT"]
        check(len(figure) == 1, "dim block")
        if not figure:
            continue
        printout = text(figure[0])
        check(near(xy(d.text_midpoint), xy(figure[0].dxf.align_point)), "dim anchor")
        if d.text:
            value = ezdxf.decode_dxf_unicode(d.text).replace("<>", "MEASURE").replace("[]", "ALT")
            shown = "" if value == " " else plain_mtext(value)
            check(shown == printout, "override", (shown, printout))
        if re.fullmatch(r"[Rφ]?\d+(\.\d+)?", printout):
            check(abs(mm - float(printout.lstrip("Rφ"))) <= 0.0052, "dim value", (mm, printout))
    if q["kind"] == "text":
        check(near(sorted(spans), sorted([math.hypot(q["x"], q["h"]), int(q["x"]), 3810, 1250]), 0.0002),
              "measured mm", spans)
    if q["kind"] == "twins":
        check(near(spans, [q["w"], q["w"]], 0.0002), "twin spans", spans)
    if q["kind"] == "curve":
        check(near(spans, [q["r"]], 0.0002), "radius", spans)
    loops = list(m.query("LWPOLYLINE"))
    counts["loops"] += len(loops)
    rooms = {r["id"]: r for r in page["rooms"]}
    check(len(rooms) == len(loops), "room count")
    for loop in loops:
        check(loop.is_closed and loop.dxf.layer == "A-AREA" and not doc.layers.get("A-AREA").dxf.plot, "area layer")
        name, label = json.loads("".join(t.value for t in loop.get_xdata("ARCHLANG") if t.code == 1000))
        room = rooms.pop(name)
        check(label == room.get("label", ""), "room label")
        pts = list(loop.get_points("xyb"))
        value = area(pts)
        check(abs(value - room["area_m2"]) <= 0.005001, "area", (value, room["area_m2"]))
        if "floor_circle" in room:
            check(len(pts) == 2 and all(abs(b) == 1 for _, _, b in pts), "circle")
        else:
            check([(x, -y) for x, y, _ in pts] == [(v["x"], v["y"]) for v in room["floor_polygon"]], "vertices")
            for arc in room.get("floor_arcs", []):
                check(any(abs(4*math.atan(b) + arc["sweep"]) < 1e-9 for _, _, b in pts), "bulge")
    if q["kind"] == "shallow":
        arcs = list(m.query("ARC"))
        check(all(e.dxf.radius <= 33554432 for e in arcs), "radius out of range")
        if any(e.dxf.start_angle == e.dxf.end_angle for e in arcs):
            counts["collapsed pages"] += 1
        lines = list(m.query("LINE"))
        ends = [xy(p) for e in lines for p in (e.dxf.start, e.dxf.end)]
        miss = max((min(math.dist(xy(p), v) for v in ends) for a in arcs
                    for p in (a.start_point, a.end_point)), default=0)
        check(miss <= 1, "arc gap > 1 mm", miss)
    audit = doc.audit()
    check(not audit.errors and not audit.fixes, "audit", (len(audit.errors), len(audit.fixes)))
    for name, info in bad.items():
        kind = q["kind"], name
        issues[kind] += 1
        examples.setdefault(kind, (key, info))


for row in sys.stdin:
    data = json.loads(row)
    assert data["source"] not in seen
    seen.add(data["source"])
    assert data["pages"] and not data["diagnostics"], (data["id"], data["diagnostics"])
    counts[data["kind"]] += 1
    for page in data["pages"]:
        counts["pages"] += 1
        inspect(data, page)
print(len(seen), "distinct sources", dict(counts))
for problem, n in sorted(issues.items()):
    print(*problem, n, "pages, first", examples[problem])
assert len(seen) == 2400 and counts["pages"] == 2800
