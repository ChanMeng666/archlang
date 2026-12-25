"""How other CAD programs read ArchLang's DXF: `python -I dxf_readback.py <mode> <manifest.json> ...`.

`scripts/check-dxf.ts` writes the manifest, one row per page: the DXF as `toDxf` writes it, the SVG the
compiler drew, the scale and the independent per-storey dimension, room and text expectations.
Check the original model space before an audit can repair it. Three modes:

`check <manifest> [<report-dir>]`: the file as a strict reader takes it. ezdxf reads it strictly and its
audit finds nothing to fix; `recover` finds no error; every LAYER carries a lineweight (370) a DXF
accepts (-3, "default", only on "0" and "Defpoints"); the LAYER table declares "0" and every layer an
entity names; `$LWDISPLAY` is 1; every pattern HATCH carries its definition lines (group 78 > 0), which
a reader with no pattern library needs to draw it, and its own lineweight, and draws no more
short lines than the manifest's `max_hatch_segments` (the most Autodesk Viewer takes, halved). The tables are read from the
file's own groups, because ezdxf quietly adds a layer "0" the file never declared. A pattern HATCH may
go by name alone only on a page the manifest names (`name_only`) and only when its definition would
leave the modelling range. With a report directory, every page is also drawn by ezdxf's drawing add-on,
lineweights absolute, at the plan's scale, to PDF and PNG, next to the SVG, in `index.html`: a page for
a person to look at, not a verdict, unless drawing throws. The render needs PyMuPDF and Pillow
(`e2e/requirements-render.txt`), local only: PyMuPDF's AGPL licence is not cleared for CI, so CI never
imports it, and without it the render is skipped with one line.

`oda <manifest> <ODAFileConverter> <work-dir>`: the ODA File Converter (the Teigha reader, AutoCAD's
lineage) turns every DXF into a DWG with its audit on, and back into DXF. A missing output or an error
in its `.err` file fails; the round trip must keep every layer, its lineweight and the entity count of
every type. Local only.

`acad <manifest> <accoreconsole> <work-dir> [<report-dir>]`: AutoCAD's own engine (the console of DWG
TrueView) opens every DXF and regenerates it; exit 0 and "Regenerating model." pass. With a report
directory, each page that opens is also plotted by AutoCAD to PDF at the plan's scale, lineweights on,
and linked from the report. Its console has no AUDIT. Local only.

Exit 1 names what failed. The readers are test tools, never dependencies.
"""

import html
import json
import math
import os
import re
import shutil
import subprocess
import sys
import time
from collections import Counter
from concurrent.futures import ProcessPoolExecutor

import ezdxf
from ezdxf import bbox, recover
from ezdxf.lldxf.const import VALID_DXF_LINEWEIGHTS
from ezdxf.tools import pattern as pattern_tool
from ezdxf.tools.text import plain_mtext, plain_text

# The metric pattern table ($MEASUREMENT 1), ezdxf's own.
ISO_PATTERNS = pattern_tool.load(measurement=1)

# A layer may say "default" (-3) only where AutoCAD itself does: the two layers it makes.
DEFAULT_LAYERS = ("0", "Defpoints")
DEFAULT_LINEWEIGHT = -3
# Codes of a HATCH's pattern definition lines, after the count in group 78.
PATTERN_LINE_CODES = {"53", "43", "44", "45", "46", "79", "49"}
PNG_DPI = 150
PNG_MAX_PX = 5000
RENDER_WORKERS = 4
RENDER_LICENCE = "its AGPL licence is not cleared for CI"
LINES_PER_STROKE = 500


def raw_pairs(path):
    """The file as (code, value) pairs, exactly as written."""
    with open(path, encoding="utf-8", errors="replace", newline="") as f:
        lines = f.read().replace("\r\n", "\n").split("\n")
    return [(lines[i].strip(), lines[i + 1]) for i in range(0, len(lines) - 1, 2)]


def raw_facts(path):
    """What the file itself declares: header variables, LAYER records, and the layer of every entity."""
    section = table = None
    header, records = {}, []
    var = None
    cur = None
    for code, value in raw_pairs(path):
        if code == "0":
            if cur is not None:
                records.append(cur)
            cur = None
            if value == "SECTION":
                section = "?"
            elif value == "ENDSEC":
                section = None
            elif value == "TABLE":
                table = "?"
            elif value == "ENDTAB":
                table = None
            elif value != "EOF":
                cur = (section, table, value, [])
            continue
        if section == "?" and code == "2":
            section = value
        elif table == "?" and code == "2":
            table = value
        elif section == "HEADER" and code == "9":
            var = value
        elif section == "HEADER" and var is not None:
            header.setdefault(var, value)
        elif cur is not None:
            cur[3].append((code, value))
    if cur is not None:
        records.append(cur)
    layers = {}
    used = Counter()
    for sec, tab, kind, tags in records:
        if sec == "TABLES" and tab == "LAYER" and kind == "LAYER":
            name = next((v for c, v in tags if c == "2"), "")
            layers[name] = next((v.strip() for c, v in tags if c == "370"), None)
        elif sec in ("ENTITIES", "BLOCKS"):
            layer = next((v for c, v in tags if c == "8"), None)
            if layer is not None:
                used[(layer, kind)] += 1
    return header, layers, used


def first(messages, n=3):
    seen = []
    for m in messages:
        if m not in seen:
            seen.append(m)
    more = f" (+{len(seen) - n} more kinds)" if len(seen) > n else ""
    return "; ".join(seen[:n]) + more


def check_layers(name, path, fails):
    header, layers, used = raw_facts(path)
    if header.get("$ACADVER") != "AC1015":
        fails.append(f"{name}: $ACADVER must be AC1015 (AC1027+ is outside the writer contract)")
    if header.get("$INSUNITS", "").strip() != "4":
        fails.append(f"{name}: $INSUNITS must be 4 (mm)")
    lwdisplay = header.get("$LWDISPLAY")
    if lwdisplay is None or lwdisplay.strip() != "1":
        fails.append(f"{name}: $LWDISPLAY is {lwdisplay and lwdisplay.strip()}, not 1: a CAD program shows every line one width")
    if "0" not in layers:
        fails.append(f'{name}: the LAYER table declares no layer "0"')
    for layer, lw in layers.items():
        if lw is None:
            fails.append(f'{name}: layer "{layer}" has no lineweight (370)')
            continue
        try:
            value = int(lw)
        except ValueError:
            fails.append(f'{name}: layer "{layer}" has lineweight (370) "{lw}", not a number')
            continue
        if value not in VALID_DXF_LINEWEIGHTS and not (value == DEFAULT_LINEWEIGHT and layer in DEFAULT_LAYERS):
            fails.append(f'{name}: layer "{layer}" has lineweight (370) {value}, not one a DXF accepts')
    undeclared = Counter()
    kinds = {}
    for (layer, kind), n in used.items():
        if layer not in layers:
            undeclared[layer] += n
            kinds.setdefault(layer, set()).add(kind)
    for layer, n in sorted(undeclared.items()):
        fails.append(f'{name}: {n} entities on layer "{layer}", which the LAYER table does not declare ({", ".join(sorted(kinds[layer]))})')
    return layers


def boundary_points(h):
    """The vertices of a HATCH's boundary paths (the writer writes polyline paths only)."""
    return [(float(v[0]), float(v[1])) for path in h.paths for v in getattr(path, "vertices", [])]


def name_only_allowed(h, row):
    """
    True when a pattern HATCH may be written by name alone, the one case in which the writer leaves its
    lines out: the page is one the driver names as expected to hold such a hatch (`name_only`, the
    kilometre-scale plan alone), the hatch's pattern is one it names, and the definition, recomputed from
    ezdxf's own ISO table (not the writer's) at the hatch's scale (41) and angle (52), holds a length
    past the modelling range. Anywhere else a bare pattern HATCH fails, whatever its 41 says.
    """
    return h.dxf.pattern_name in row.get("name_only", []) and out_of_range(h, row["model_range"])


def out_of_range(h, model_range):
    """
    Does the hatch's definition at its scale and angle hold a length past the modelling range? A bare
    file records no pattern origin, so a base point is allowed the boundary's distance from 0 (the
    origin is the plan's 0, or a legend swatch's tile inside the drawing).
    """
    lines = ISO_PATTERNS.get(h.dxf.pattern_name)
    if not lines:
        return False
    scale = float(h.dxf.get("pattern_scale", 1))
    if scale >= model_range:
        return True
    reach = max((max(abs(x), abs(y)) for x, y in boundary_points(h)), default=0.0)
    for _, base, offset, dashes in pattern_tool.scale_pattern(lines, scale, float(h.dxf.get("pattern_angle", 0))):
        if any(abs(v) > model_range for v in (*offset, *dashes)) or any(abs(v) + reach > model_range for v in base):
            return True
    return False


def drawn_segments(h):
    """
    About how many short lines a reader draws for a pattern HATCH: for each definition line, the lines of
    its family across the boundary's extent times the dashes and dots along it (gaps draw nothing; a
    continuous line is one). The writer's own count (`hatchSegments`, `src/export/dxf-patterns.ts`),
    recomputed here from the file: no pattern HATCH may pass the manifest's `max_hatch_segments`.
    """
    pts = boundary_points(h)
    if not pts or h.pattern is None:
        return 0
    total = 0.0
    for line in h.pattern.lines:
        a = math.radians(line.angle)
        u, n = (math.cos(a), math.sin(a)), (-math.sin(a), math.cos(a))
        spacing = abs(line.offset[0] * n[0] + line.offset[1] * n[1])
        if spacing <= 0:
            return math.inf  # lines no distance apart: without number, as the writer counts them
        along = [x * u[0] + y * u[1] for x, y in pts]
        across = [x * n[0] + y * n[1] for x, y in pts]
        family = (max(across) - min(across)) / spacing
        dashes = list(line.dash_length_items)
        period = sum(abs(d) for d in dashes)
        drawn = sum(1 for d in dashes if d >= 0)
        per_line = max(1.0, (max(along) - min(along)) / period * drawn) if period > 0 else 1.0
        total += family * per_line
    return total


def check_hatches(name, doc, fails, row):
    pattern = [e for e in doc.entitydb.values() if e.is_alive and e.dxftype() == "HATCH" and not e.dxf.solid_fill]
    nameonly = [h for h in pattern if h.pattern is None or len(h.pattern.lines) == 0]
    bare = [h for h in nameonly if not name_only_allowed(h, row)]
    if len(bare) < len(nameonly):
        allowed = [h.dxf.pattern_name for h in nameonly if h not in bare]
        print(f"{name}: {len(allowed)} pattern HATCH by name alone, its lines past the modelling range (allowed): {first(allowed)}")
    if bare:
        # Why each may not go by name alone: the page is not one named for it, or its definition fits.
        allowed = row.get("name_only", [])
        listed = [h for h in bare if h.dxf.pattern_name in allowed]
        unknown = [h for h in listed if h.dxf.pattern_name not in ISO_PATTERNS]
        fitting = [h for h in listed if h not in unknown]
        unlisted = [h for h in bare if h not in listed]
        page_why = "not a pattern this page may write by name alone" if allowed else "not a page that may hold one by name alone"
        reasons = (
            (unlisted, page_why),
            (fitting, "its definition fits the modelling range"),
            (unknown, "ezdxf's pattern table has no definition of it to check"),
        )
        for group, why in reasons:
            if group:
                e = group[0]
                fails.append(
                    f"{name}: {len(group)} of {len(pattern)} pattern HATCH have no definition lines (group 78 = 0),"
                    f" so a reader with no pattern library draws nothing ({why}), e.g. {e.dxf.pattern_name}"
                    f" at scale {e.dxf.get('pattern_scale', 1):.10g}"
                )
    unweighted = [h for h in pattern if h.dxf.get("lineweight") not in VALID_DXF_LINEWEIGHTS]
    if unweighted:
        fails.append(
            f"{name}: {len(unweighted)} of {len(pattern)} pattern HATCH have no lineweight (370) of their own,"
            f" so their lines take the layer's pen, e.g. {first([h.dxf.pattern_name for h in unweighted])}"
        )
    limit = row["max_hatch_segments"]
    counted = [(drawn_segments(h), h.dxf.pattern_name, h.dxf.layer) for h in pattern]
    # The writer counts the numbers as this file prints them (four decimals), so the two counts differ
    # only by float arithmetic.
    dense = [c for c in counted if c[0] > limit * (1 + 1e-9)]
    if dense:
        worst = max(dense)
        fails.append(
            f"{name}: {len(dense)} pattern HATCH draw more than {limit:,} short lines (MAX_HATCH_SEGMENTS, half the density at which Autodesk Viewer leaves a hatch out),"
            f" e.g. {worst[1]} on {worst[2]}, about {worst[0]:,.0f}"
        )
    heaviest = max(((c if math.isinf(c) else round(c), n, layer) for c, n, layer in counted), default=None)
    return len(pattern), heaviest


def point(p):
    return p.x, p.y


def shown_text(raw):
    """What a CAD program shows for a TEXT's group 1: \\U+XXXX decoded on load, then the %% and ^ codes."""
    return plain_text(ezdxf.decode_dxf_unicode(raw))


def shown_override(raw):
    """The same for a DIMENSION's text, an MTEXT, whose <> and [] first take the measured length."""
    if not raw:
        return raw  # absent: the measure itself
    return plain_mtext(ezdxf.decode_dxf_unicode(raw).replace("<>", "MEASURE").replace("[]", "ALTERNATE"))


def check_dimensions(name, space, expected, fails):
    """Keep repeated dimensions and zero counts. Compare stations before looking at a measurement."""
    want = Counter()
    spans = {}
    for d in expected:
        key = (tuple(d["a"]), tuple(d["b"]), tuple(d["line"]), tuple(d["text_at"]), d["angle"], d["override"])
        want[key] += 1
        spans[key] = d["mm"]
    got = Counter()
    for entity in space.query("DIMENSION"):
        d = entity.dxf
        if entity.dimtype != 0 or d.layer != "A-ANNO-DIMS":
            fails.append(f"{name}: wrong DIMENSION type or layer at {d.handle}: {entity.dimtype}, {d.layer}")
            continue
        key = (point(d.defpoint2), point(d.defpoint3), point(d.defpoint), point(d.text_midpoint),
               d.angle, shown_override(d.get("text", "")))
        got[key] += 1
        if key not in want:
            continue
        a, b = key[:2]
        if a == b:
            print(f"{name}: unchecked DIMENSION {d.handle}, stations collapse at four decimals ({spans[key]} mm)")
            continue
        # The facade points can lie off the baseline. ezdxf projects their separation
        # onto group 50. Each point and the angle can move half a last place.
        tolerance = math.sqrt(2) * 0.0001 + math.dist(a, b) * math.radians(0.00005)
        measured = entity.get_measurement()
        for mm in (measured, d.get("actual_measurement", measured)):
            if not math.isclose(mm, spans[key], rel_tol=0, abs_tol=tolerance):
                fails.append(f"{name}: wrong DIMENSION measurement at {d.handle}: {mm} vs {spans[key]} mm")
                break
    if want != got:
        fails.append(f"{name}: DIMENSION multiset mismatch, missing {list((want - got).items())[:1]},"
                     f" extra {list((got - want).items())[:1]}")


def ring_area(points):
    """Signed triangles relative to a local origin, plus the circular segment of each bulge."""
    x0, y0, _ = points[0]
    terms = []
    for (x, y, bulge), (u, v, _) in zip(points, points[1:] + points[:1]):
        terms.append(((x - x0) * (v - y0) - (u - x0) * (y - y0)) / 2)
        if bulge:
            angle = 4 * math.atan(bulge)
            radius = ezdxf.math.bulge_radius((x, y), (u, v), bulge)
            terms.append(radius * radius * (angle - math.sin(angle)) / 2)
    return abs(math.fsum(terms)) / 1_000_000


# A half turn is decided with the ends and the radius rounded to 0.001 mm (`arcRadiusCompare`,
# src/geometry/arc.ts), and the source radius is kept: off that grid it may stand below half the chord
# by the radius's rounding (0.0005 mm) and half the chord's (each end moves up to 0.0005 mm on both axes).
HALF_TURN_SLACK_MM = 0.0005 + 0.0005 * math.sqrt(2) + 1e-9


def check_boundary(name, room, points, fails):
    """Compare in CAD coordinates. A-AREA writes lossless vertices in source order."""
    key = room["id"]
    circle = room.get("floor_circle")
    if circle:
        x, y, r = circle["cx"], -circle["cy"], circle["r"]
        vertices = [(x + r, y), (x - r, y)]
        curves = [(r, -math.pi), (r, -math.pi)]
        exact = math.pi * r * r / 1_000_000
    else:
        polygon = room["floor_polygon"]
        vertices = [(p["x"], -p["y"]) for p in polygon]
        # describe lists only the curved edges, in ring order. Reflecting Y reverses
        # the signed sweep. Use the source radius even for an arc on the closing edge.
        arcs = iter(room.get("floor_arcs", []))
        arc = next(arcs, None)
        curves = []
        x0, y0 = vertices[0]
        terms = []
        for i, (x, y) in enumerate(vertices):
            j = (i + 1) % len(vertices)
            u, v = vertices[j]
            terms.append(((x - x0) * (v - y0) - (u - x0) * (y - y0)) / 2)
            if arc and arc["from"] == polygon[i] and arc["to"] == polygon[j]:
                r, sweep = arc["r"], -arc["sweep"]
                terms.append(r * r * (sweep - math.sin(sweep)) / 2)
                curves.append((r, sweep))
                arc = next(arcs, None)
            else:
                curves.append(None)
        if arc:
            fails.append(f"{name}: unmatched describe arc for {key}")
        exact = abs(math.fsum(terms)) / 1_000_000

    if len(points) != len(vertices):
        fails.append(f"{name}: wrong A-AREA vertex count for {key}: {len(points)} vs {len(vertices)}")
        return exact
    for i, (x, y, bulge) in enumerate(points):
        if (x, y) != vertices[i]:
            fails.append(f"{name}: wrong A-AREA vertex for {key} at {i}: {(x, y)} vs {vertices[i]}")
            break
        curve = curves[i]
        if bool(bulge) != bool(curve):
            fails.append(f"{name}: wrong A-AREA edge type for {key} at {i}")
            break
        if curve:
            radius = ezdxf.math.bulge_radius((x, y), points[(i + 1) % len(points)][:2], bulge)
            # Only allow for floating point roundoff in recovering the radius and angle, and on a half
            # turn, whose bulge says half the chord whatever the source radius, for that decision's grid.
            half_turn = math.isclose(abs(curve[1]), math.pi, rel_tol=1e-12)
            slack = HALF_TURN_SLACK_MM if half_turn else 1e-7
            if not math.isclose(radius, curve[0], rel_tol=1e-9, abs_tol=slack):
                fails.append(f"{name}: wrong A-AREA radius for {key} at {i}: {radius} vs {curve[0]} mm")
            if not math.isclose(4 * math.atan(bulge), curve[1], rel_tol=1e-12, abs_tol=1e-14):
                fails.append(f"{name}: wrong A-AREA sweep for {key} at {i}")
    return exact


def check_loops(name, space, expected, fails):
    rooms = {r["id"]: r for r in expected}
    for line in space:
        if line.dxf.layer != "A-AREA":
            continue
        if line.dxftype() != "LWPOLYLINE" or not line.closed or not line.has_xdata("ARCHLANG"):
            fails.append(f"{name}: expected a closed A-AREA polyline with ARCHLANG XDATA")
            continue
        try:
            data = json.loads("".join(t.value for t in line.get_xdata("ARCHLANG") if t.code == 1000))
            if not isinstance(data, list) or len(data) != 2 or not all(isinstance(v, str) for v in data):
                raise ValueError("expected [id, label]")
        except ValueError as error:
            fails.append(f"{name}: invalid A-AREA XDATA ({error})")
            continue
        key, label = data
        room = rooms.pop(key, None)
        if room is None or room.get("label", "") != label:
            fails.append(f"{name}: unexpected, repeated or mislabelled A-AREA {key}")
            continue
        # get_points returns object coordinates. They coincide with model XY only
        # in the writer's plane, even if every stored vertex matches the manifest.
        if line.dxf.elevation != 0 or tuple(line.dxf.extrusion) != (0, 0, 1):
            fails.append(f"{name}: wrong A-AREA plane for {key}")
        pts = list(line.get_points("xyb"))
        if len(pts) < 2 or any(p[:2] == q[:2] and p[2] for p, q in zip(pts, pts[1:] + pts[:1])):
            fails.append(f"{name}: collapsed A-AREA or arc endpoints for {key}")
            continue
        area = ring_area(pts)
        target = room["area_m2"]
        # describe rounds to 0.01 m². Keep the absolute check even when that rounding
        # alone could exceed the relative error bound on a small room.
        if not math.isclose(area, target, rel_tol=0, abs_tol=0.005000001):
            fails.append(f"{name}: wrong A-AREA for {key}: {area} vs {target} m²")
        exact = check_boundary(name, room, pts, fails)
        spurious_arc = line.has_arc and not room.get("floor_circle") and not room.get("floor_arcs")
        if exact > 0 and (spurious_arc or not abs(area - exact) < 0.001 * exact):
            fails.append(f"{name}: A-AREA relative error >= 0.1% for {key}: {area} vs {exact} m²")
        if not target or abs(exact - target) >= 0.001 * target:
            print(f"{name}: unchecked relative to rounded area for {key}, compared with describe outline")
        elif not abs(area - target) < 0.001 * target:
            fails.append(f"{name}: A-AREA relative error >= 0.1% for {key}: {area} vs {target} m²")
    if rooms:
        fails.append(f"{name}: missing A-AREA loops {sorted(rooms)}")


def check_area_text(name, space, expected, fails):
    # Match the figure at the room's own fitted anchor, not an equal schedule cell or
    # another room's label. The localized legend states the basis, the figure carries m².
    stamps = Counter()
    notes = []
    for e in space.query("TEXT"):
        text = shown_text(e.dxf.text)
        if e.dxf.layer == "A-ANNO-TEXT":
            stamps[(point(e.dxf.align_point), text)] += 1
            if e.dxf.halign == 0 and (text == expected["basis"] or text.startswith("Room areas ")):
                notes.append(text)
    if notes != ([expected["basis"]] if expected["needsNote"] else []):
        fails.append(f"{name}: wrong area basis note {notes}")
    for line in expected["names"]:
        key = (tuple(line["at"]), line["text"])
        if not stamps[key]:
            fails.append(f"{name}: wrong room name for {line['id']}, expected {key}")
        else:
            stamps[key] -= 1
    for stamp in expected["stamps"]:
        key = (tuple(stamp["at"]), stamp["text"])
        if not stamps[key]:
            fails.append(f"{name}: wrong area stamp for {stamp['id']}, expected {key}")
        else:
            stamps[key] -= 1


def check_extents(name, doc, expected, fails):
    """$EXTMIN/$EXTMAX hold the drawing and no more, the opening view shows it, and no doorway is closed.

    The box of everything but text is exact. A side that stands past it is a text's, whose width the
    writer and ezdxf each estimate with their own font metrics, so it has to agree only to a share of that
    text's own length."""
    drawn = []
    for e in doc.modelspace():
        drawn.extend(e.virtual_entities() if e.dxftype() in ("INSERT", "DIMENSION") else [e])
    drawn = [e for e in drawn if e.dxftype() != "POINT"]
    texts = [e for e in drawn if e.dxftype() == "TEXT"]
    lines = bbox.extents((e for e in drawn if e.dxftype() != "TEXT"), fast=False)
    # Each text's box, with how far the two estimates of its width may part.
    boxes = [(bbox.extents([e], fast=False), e.dxf.height * (2 + 0.3 * len(e.dxf.text)) + 1e-3) for e in texts]
    boxes = [(box, slack) for box, slack in boxes if box.has_data]
    low, high = doc.header.get("$EXTMIN"), doc.header.get("$EXTMAX")
    if not lines.has_data and not boxes:
        if low is not None or high is not None:
            fails.append(f"{name}: extents on an empty drawing")
        return
    if low is None or high is None:
        fails.append(f"{name}: no $EXTMIN/$EXTMAX")
        return
    for side, declared, edge in (
        ("left", -low[0], lambda box: -box.extmin.x),
        ("bottom", -low[1], lambda box: -box.extmin.y),
        ("right", high[0], lambda box: box.extmax.x),
        ("top", high[1], lambda box: box.extmax.y),
    ):
        exact = edge(lines) if lines.has_data else -math.inf
        least = max([exact, *(edge(box) - slack for box, slack in boxes)])
        most = max([exact, *(edge(box) + slack for box, slack in boxes)])
        if not least - 1e-3 <= declared <= most + 1e-3:
            fails.append(f"{name}: wrong extents, {side} {declared}, the drawing's is {least} to {most}")
    model = doc.modelspace().dxf_layout.dxf
    if any(abs(a - b) > 1e-6 for a, b in zip((*model.extmin, *model.extmax), (*low, *high))):
        fails.append(f"{name}: the Model layout's extents {model.extmin} {model.extmax} are not the header's")
    view = doc.viewports.get("*Active")[0].dxf
    half = (view.height * view.aspect_ratio / 2, view.height / 2)
    for axis in (0, 1):
        if view.center[axis] - half[axis] > low[axis] or view.center[axis] + half[axis] < high[axis]:
            fails.append(f"{name}: the opening view does not hold the drawing")
            break
    # A block's lines come back turned into place, so compare at a hundredth of a millimetre.
    ends = lambda *points: tuple(sorted(tuple(round(v, 2) + 0.0 for v in p) for p in points))
    gaps = {ends(*gap) for gap in expected["gaps"]}
    for e in drawn:
        if e.dxftype() == "LINE" and e.dxf.layer == "A-DOOR":
            if ends(point(e.dxf.start), point(e.dxf.end)) in gaps:
                fails.append(f"{name}: a line closes the doorway at {point(e.dxf.start)}")


def check_model(row, doc, fails):
    name = row["name"]
    if doc.dxfversion != "AC1015" or doc.units != 4:
        fails.append(f"{name}: effective version/units {doc.dxfversion}/{doc.units}, expected AC1015/4")
    expected = row["expected"]
    space = doc.modelspace()
    check_dimensions(name, space, expected["dimensions"], fails)
    check_loops(name, space, expected["rooms"] if row["roomAreas"] else [], fails)
    check_area_text(name, space, expected, fails)
    check_extents(name, doc, expected, fails)


def check_one(row, fails):
    name, path = row["name"], row["dxf"]
    try:
        doc = ezdxf.readfile(path)
    except Exception as e:  # noqa: BLE001 - any refusal is the finding
        fails.append(f"{name}: ezdxf refuses the file: {type(e).__name__}: {e}")
        return 0, None
    started = time.monotonic()
    check_model(row, doc, fails)
    row["model_ms"] = 1000 * (time.monotonic() - started)
    row["entities"] = len(doc.modelspace())
    patterns = check_hatches(name, doc, fails, row)
    audit = doc.audit()
    if audit.errors:
        fails.append(f"{name}: audit: {len(audit.errors)} errors, e.g. {first([str(x.message) for x in audit.errors])}")
    if audit.fixes:
        fails.append(f"{name}: audit: {len(audit.fixes)} fixes a reader has to make, e.g. {first([str(x.message) for x in audit.fixes])}")
    try:
        _, rec = recover.readfile(path)
        if rec.errors:
            fails.append(f"{name}: recover: {len(rec.errors)} errors, e.g. {first([str(x.message) for x in rec.errors])}")
    except Exception as e:  # noqa: BLE001
        fails.append(f"{name}: recover refuses the file: {type(e).__name__}: {e}")
    check_layers(name, path, fails)
    return patterns


def chunked_backend():
    """
    ezdxf's PyMuPDF backend, with a hatch's lines stroked a few hundred at a time. The stock backend
    strokes a whole batch as one PyMuPDF shape, whose content grows by concatenation, so a hatch of
    100,000 lines took about 170 s to write and takes about 12 s in chunks; what is drawn is the same.
    `make_backend` is the backend's documented override point; `draw_solid_lines`, `finish_line` and
    `content_shape` are not documented (read from ezdxf 1.4.5, `e2e/requirements.txt`). When a later
    ezdxf lacks them, the stock backend draws instead, slower, and the run says so.
    """
    from ezdxf.addons.drawing import pymupdf as backend_mod

    stock = backend_mod.PyMuPdfRenderBackend
    missing = [n for n in ("draw_solid_lines", "finish_line") if not callable(getattr(stock, n, None))]
    if missing or not callable(getattr(backend_mod.PyMuPdfBackend, "make_backend", None)):
        print(f"render: ezdxf {ezdxf.__version__} has no {', '.join(missing) or 'make_backend'}; the stock backend draws (slower)")
        return backend_mod.PyMuPdfBackend()

    class ChunkedRender(stock):
        def draw_solid_lines(self, lines, properties):
            shape = getattr(self, "content_shape", None)
            if shape is None:
                if not getattr(ChunkedRender, "warned", False):
                    print(f"render: ezdxf {ezdxf.__version__} has no content_shape; the stock backend strokes (slower)")
                    ChunkedRender.warned = True
                return super().draw_solid_lines(lines, properties)
            pending = drawn = 0
            for start, end in lines:
                shape.draw_line(start, end)
                pending += 1
                drawn += 1
                if pending == LINES_PER_STROKE:
                    self.finish_line(shape, properties, close=False)
                    pending = 0
            if pending or not drawn:
                self.finish_line(shape, properties, close=False)

    class ChunkedBackend(backend_mod.PyMuPdfBackend):
        @staticmethod
        def make_backend(page, settings):
            return ChunkedRender(page, settings)

    return ChunkedBackend()


def render(row, out_dir, pymupdf):
    """The page drawn by ezdxf: lineweights absolute, one drawing millimetre = 1/denom page millimetres."""
    from ezdxf.addons.drawing import Frontend, RenderContext, config, layout

    doc = ezdxf.readfile(row["dxf"])
    cfg = config.Configuration(
        lineweight_policy=config.LineweightPolicy.ABSOLUTE,
        lineweight_scaling=1.0,
        background_policy=config.BackgroundPolicy.WHITE,
    )
    backend = chunked_backend()
    Frontend(RenderContext(doc), backend, config=cfg).draw_layout(doc.modelspace())
    page = layout.Page(0, 0, layout.Units.mm, margins=layout.Margins.all(10))
    settings = layout.Settings(fit_page=False, scale=1 / row["denom"])
    pdf = backend.get_pdf_bytes(page, settings=settings)
    stem = os.path.join(out_dir, row["slug"])
    with open(stem + ".pdf", "wb") as f:
        f.write(pdf)
    # The PNG is the PDF rasterised: ezdxf's replay transforms its recording in place, so a second
    # output from the same backend would be drawn twice transformed.
    sheet = pymupdf.open(stream=pdf, filetype="pdf")[0]
    # A large sheet is rasterised coarser, so no PNG is wider or taller than PNG_MAX_PX.
    dpi = min(PNG_DPI, int(PNG_MAX_PX / (max(sheet.rect.width, sheet.rect.height) / 72)))
    sheet.get_pixmap(dpi=dpi).save(stem + ".png")
    return sheet.rect.width / 72 * 25.4, sheet.rect.height / 72 * 25.4


def render_job(row, out_dir):
    """One page drawn in a worker: (name, page size, the error it threw, seconds)."""
    import pymupdf

    began = time.monotonic()
    try:
        size = render(row, out_dir, pymupdf)
        return row["name"], size, None, time.monotonic() - began
    except Exception as e:  # noqa: BLE001 - a drawing that throws is the finding
        return row["name"], None, f"{type(e).__name__}: {e}", time.monotonic() - began


def write_report(out_dir, rows, pages, fails, heaviest):
    by_row = {r["name"]: [f for f in fails if f.startswith(r["name"] + ":")] for r in rows}
    parts = [
        "<!doctype html><meta charset=utf-8><title>ArchLang DXF read back by ezdxf</title>",
        "<style>body{font:14px sans-serif;margin:1em}table{border-collapse:collapse}td,th{border:1px solid #ccc;"
        "padding:6px;vertical-align:top}img{max-width:46vw;background:#fff}.fail{color:#b00}.info{color:#555}</style>",
        f"<h1>ArchLang DXF read back by ezdxf {html.escape(ezdxf.__version__)}</h1>",
        "<p>Left: the DXF drawn by ezdxf's drawing add-on, lineweights absolute (the layer's and entity's 370 in"
        " paper millimetres), at the scale the plan is drawn at, rasterised from the PDF at"
        f" {PNG_DPI} dpi (coarser where a side would pass {PNG_MAX_PX} px). Right: the SVG the compiler draws. A report for a person, not a verdict.</p>",
    ]
    limit = rows[0]["max_hatch_segments"] if rows else 0
    over = sorted(((h, n) for n, h in heaviest.items() if h[0] > limit), reverse=True)
    parts.append(
        f"<h2>Pattern HATCH over {limit:,} short lines ({len(over)} pages)</h2>"
        "<p>A failure: the lines of each definition family across the boundary times the dashes and dots"
        " along each, the writer's own count. The writer scales a denser hatch by the smallest whole number"
        " that brings it within the bound (`MAX_HATCH_SEGMENTS`, `src/export/dxf-patterns.ts`, where its"
        " measurement in Autodesk Viewer is recorded).</p><ul>"
        + "".join(
            f"<li>{html.escape(page)}: {html.escape(name)} on {html.escape(layer)}, about {segments:,}</li>"
            for (segments, name, layer), page in over
        )
        + "</ul>"
    )
    parts.append("<table><tr><th>page</th><th>ezdxf (PDF, PNG)</th><th>compiler SVG</th></tr>")
    for r in rows:
        slug = html.escape(r["slug"])
        size = pages.get(r["name"])
        size_text = f"{size[0]:.0f} × {size[1]:.0f} mm" if size else "not drawn"
        verdict = "".join(f"<div class=fail>{html.escape(f)}</div>" for f in by_row[r["name"]]) or "<div>read back clean</div>"
        heavy = heaviest.get(r["name"])
        heavy_text = ""
        if heavy:
            heavy_text = (
                f"<div class=info>densest pattern HATCH: {html.escape(heavy[1])}, about {heavy[0]:,} short lines</div>"
            )
        parts.append(
            f"<tr><td><b>{html.escape(r['name'])}</b><br>1:{r['denom']:g} ({html.escape(r['scale_from'])})<br>"
            f"page {size_text}<br><a href='{slug}.pdf'>PDF</a>{heavy_text}{verdict}</td>"
            f"<td><img src='{slug}.png' alt=''></td><td><img src='{slug}.svg' alt=''></td></tr>"
        )
    parts.append("</table>")
    with open(os.path.join(out_dir, "index.html"), "w", encoding="utf-8") as f:
        f.write("\n".join(parts))


def mode_check(manifest, out_dir):
    rows = json.load(open(manifest, encoding="utf-8"))
    fails = []
    start = time.monotonic()
    patterns = 0
    heaviest = {}
    for row in rows:
        count, heavy = check_one(row, fails)
        patterns += count
        if heavy:
            heaviest[row["name"]] = heavy
    print(
        f"ezdxf {ezdxf.__version__}: {len(rows)} drawings read strictly, audited and recovered;"
        f" {patterns} pattern HATCH ({time.monotonic() - start:.0f} s)"
    )
    if rows:
        largest = max(rows, key=lambda r: r["entities"])
        print(f"Largest model space: {largest['name']}, {largest['entities']} entities checked in {largest['model_ms']:.2f} ms")
    densest = max(((h, n) for n, h in heaviest.items()), default=None)
    if densest:
        (segments, name, layer), page = densest
        print(f"densest pattern HATCH: {page}, {name} on {layer}, about {segments:,} short lines (bound {rows[0]['max_hatch_segments']:,})")
    rendered = {}
    if out_dir:
        # PyMuPDF (AGPL-3.0 or commercial, with MuPDF inside) is not cleared for CI: CI never imports
        # it, and a Python without it skips the render and says so.
        pymupdf = None
        if os.environ.get("CI"):
            print(f"render skipped: never under CI ({RENDER_LICENCE})")
        else:
            try:
                import PIL  # noqa: F401 - ezdxf's drawing add-on needs it
                import pymupdf
            except ImportError:
                print(f"render skipped: PyMuPDF not installed (local only; {RENDER_LICENCE})")
        if pymupdf is not None:
            os.makedirs(out_dir, exist_ok=True)
            start = time.monotonic()
            slowest = []
            # The pages are drawn in parallel, the heaviest hatches first: the drawing add-on is pure
            # Python, one core a page.
            order = sorted(rows, key=lambda r: -(heaviest.get(r["name"]) or (0,))[0])
            with ProcessPoolExecutor(max_workers=min(RENDER_WORKERS, os.cpu_count() or 1)) as pool:
                for name, size, error, seconds in pool.map(render_job, order, [out_dir] * len(order)):
                    if error:
                        fails.append(f"{name}: ezdxf's drawing add-on throws: {error}")
                    else:
                        rendered[name] = size
                    slowest.append((seconds, name))
            write_report(out_dir, rows, rendered, fails, heaviest)
            took = time.monotonic() - start
            slow = ", ".join(f"{name} {t:.1f} s" for t, name in sorted(slowest, reverse=True)[:3])
            print(f"render: {len(rendered)} pages drawn to {os.path.join(out_dir, 'index.html')} ({took:.0f} s; slowest {slow})")
    for f in fails:
        print(f"FAIL {f}")
    summarise(fails, len(rows))
    return 1 if fails else 0


def kind_of(fail):
    """A failure without its drawing, its numbers, its names and its examples."""
    text = fail.split(": ", 1)[1].split(", e.g. ")[0]
    return re.sub(r'"[^"]*"', '"..."', re.sub(r"\d+", "N", text))[:160]


def summarise(fails, drawings):
    """The failures by kind, the drawing's name and the counts left out, so a red run reads in a few lines."""
    kinds = Counter(kind_of(f) for f in fails if ": " in f)
    if kinds:
        names = {f.split(": ", 1)[0] for f in fails}
        print(f"{len(names)} of {drawings} drawings fail:")
        for kind, n in kinds.most_common():
            print(f"  {n} x {kind}")


def err_lines(path, benign):
    """The lines of a converter's .err file that are not a warning it lists as benign."""
    if not os.path.exists(path):
        return []
    text = open(path, encoding="utf-8", errors="replace").read()
    return [line.strip() for line in text.splitlines() if line.strip() and not line.startswith(benign)]


def model_counts(doc):
    return Counter(e.dxftype() for e in doc.modelspace())


def mode_oda(manifest, exe, work):
    rows = json.load(open(manifest, encoding="utf-8"))
    src, dwg, back = (os.path.join(work, d) for d in ("src", "dwg", "back"))
    for d in (src, dwg, back):
        shutil.rmtree(d, ignore_errors=True)
        os.makedirs(d)
    for i, row in enumerate(rows):
        shutil.copyfile(row["dxf"], os.path.join(src, f"p{i}.dxf"))
    # ODAFileConverter <in> <out> <version> <type> <recurse> <audit> <filter>. It returns 0 whatever
    # happened, so only its outputs and its .err files say how it went.
    timeout = 60 + 5 * len(rows)
    subprocess.run([exe, src, dwg, "ACAD2018", "DWG", "0", "1", "*.DXF"], check=False, timeout=timeout, capture_output=True)
    subprocess.run([exe, dwg, back, "ACAD2018", "DXF", "0", "1", "*.DWG"], check=False, timeout=timeout, capture_output=True)
    fails = []
    warnings = 0
    ok = 0
    for i, row in enumerate(rows):
        name = row["name"]
        stage_ok = True
        for out, err in (
            (os.path.join(dwg, f"p{i}.dwg"), os.path.join(dwg, f"p{i}.dwg.err")),
            (os.path.join(back, f"p{i}.dxf"), os.path.join(back, f"p{i}.dxf.err")),
        ):
            if os.path.exists(err):
                warnings += sum(1 for line in open(err, encoding="utf-8", errors="replace") if line.startswith("ODA Warning"))
            errors = err_lines(err, "ODA Warning")
            if errors:
                stage = "DXF to DWG" if out.endswith(".dwg") else "DWG to DXF"
                errors = [line.replace(work, "<work>").replace(work.replace(os.sep, "/"), "<work>") for line in errors]
                fails.append(f"{name}: ODA {stage}: {first(errors)}")
                stage_ok = False
            elif not os.path.exists(out):
                fails.append(f"{name}: ODA wrote no {os.path.basename(out)}")
                stage_ok = False
            if not stage_ok:
                break
        if not stage_ok:
            continue
        before = ezdxf.readfile(row["dxf"])
        after = ezdxf.readfile(os.path.join(back, f"p{i}.dxf"))
        _, want, _ = raw_facts(row["dxf"])
        _, got, _ = raw_facts(os.path.join(back, f"p{i}.dxf"))
        for layer, lw in want.items():
            if layer not in got:
                fails.append(f'{name}: ODA round trip lost layer "{layer}"')
            elif lw is not None and got[layer] is not None and int(got[layer]) != int(lw):
                fails.append(f'{name}: ODA round trip moved layer "{layer}" from lineweight {lw} to {got[layer]}')
        added = sorted(set(got) - set(want) - set(DEFAULT_LAYERS))
        if added:
            fails.append(f"{name}: ODA round trip added layers {added}")
        a, b = model_counts(before), model_counts(after)
        # A pattern HATCH the read-back allows by name alone (its lines past the modelling range) may be
        # dropped by ODA's audit: said out loud, not a failure.
        nameonly = [
            h.dxf.pattern_name
            for h in before.modelspace().query("HATCH")
            if not h.dxf.solid_fill and not (h.pattern and h.pattern.lines) and name_only_allowed(h, row)
        ]
        dropped = a["HATCH"] - b["HATCH"]
        if nameonly and 0 < dropped <= len(nameonly):
            print(f"{name}: ODA dropped {dropped} pattern HATCH written by name alone, past the modelling range: {first(nameonly)}")
            b["HATCH"] = a["HATCH"]
        if a != b:
            diff = {k: (a[k], b[k]) for k in sorted(set(a) | set(b)) if a[k] != b[k]}
            fails.append(f"{name}: ODA round trip changed the entity counts (before, after): {diff}")
        else:
            ok += 1
    print(f"ODA File Converter: {len(rows)} drawings to DWG (audit on) and back; {ok} came back with their layers and entities; {warnings} warnings")
    for f in fails:
        print(f"FAIL {f}")
    summarise(fails, len(rows))
    return 1 if fails else 0


ACAD_OPEN = "_.REGEN\r\n_.QUIT\r\n_Y\r\n"
ACAD_TIMEOUT = 45
# TrueView's console has `_.PLOT` (not `-PLOT`): answered prompt by prompt, Model space to "DWG To PDF"
# at the plan's scale, lineweights on, monochrome. The papers it names, landscape size first.
ACAD_PAPERS = [
    ("ISO full bleed A4 (297.00 x 210.00 MM)", 297, 210),
    ("ISO full bleed A3 (420.00 x 297.00 MM)", 420, 297),
    ("ISO full bleed A2 (594.00 x 420.00 MM)", 594, 420),
    ("ISO full bleed A1 (841.00 x 594.00 MM)", 841, 594),
]


def acad_run(exe, dxf, script, work):
    """Run the console on one file; returns (exit code, the lines it printed), or None on a timeout."""
    try:
        r = subprocess.run(
            [exe, "/i", os.path.abspath(dxf), "/s", script, "/l", "en-US"],
            cwd=work,
            capture_output=True,
            timeout=ACAD_TIMEOUT,
            check=False,
        )
    except subprocess.TimeoutExpired:
        return None
    # The console writes UTF-16-ish bytes; the NULs go and the ASCII it prints stays.
    text = (r.stdout + r.stderr).replace(b"\x00", b"").decode("utf-8", errors="replace")
    return r.returncode, [line.strip() for line in text.splitlines() if line.strip()]


def acad_plot(exe, row, work, out_dir):
    """AutoCAD's own PDF of a page that opened, on the smallest ISO sheet it fits; a note for the report."""
    from ezdxf import bbox

    box = bbox.extents(ezdxf.readfile(row["dxf"]).modelspace(), fast=True)
    if not box.has_data:
        return "nothing to plot"
    w, h = box.size.x / row["denom"] + 20, box.size.y / row["denom"] + 20
    paper = next((p for p, long, short in ACAD_PAPERS if max(w, h) <= long and min(w, h) <= short), None)
    if paper is None:
        return f"{w:.0f} x {h:.0f} mm is larger than A1: not plotted"
    pdf = os.path.abspath(os.path.join(out_dir, row["slug"] + ".autocad.pdf"))
    answers = ["_.PLOT", "Y", "Model", "DWG To PDF.pc3", paper, "Millimeters", "Landscape" if w >= h else "Portrait",
               "N", "Extents", f"1:{row['denom']:g}", "Center", "Y", "monochrome.ctb", "Y", "A", pdf, "N", "Y",
               "_.QUIT", "_Y"]
    script = os.path.join(work, "plot.scr")
    with open(script, "w", encoding="ascii", newline="") as f:
        f.write("\r\n".join(answers) + "\r\n")
    acad_run(exe, row["dxf"], script, work)
    return pdf if os.path.exists(pdf) else "the plot wrote no PDF"


def link_plots(out_dir, plots):
    """Put a link to each AutoCAD PDF next to the ezdxf one in the report."""
    if not out_dir or not plots or not os.path.exists(os.path.join(out_dir, "index.html")):
        return
    index = os.path.join(out_dir, "index.html")
    text = open(index, encoding="utf-8").read()
    for slug in plots:
        s = html.escape(slug)
        text = text.replace(f"<a href='{s}.pdf'>PDF</a>", f"<a href='{s}.pdf'>PDF</a> · <a href='{s}.autocad.pdf'>AutoCAD PDF</a>")
    with open(index, "w", encoding="utf-8") as f:
        f.write(text)


def mode_acad(manifest, exe, work, out_dir=None):
    rows = json.load(open(manifest, encoding="utf-8"))
    os.makedirs(work, exist_ok=True)
    script = os.path.join(work, "open.scr")
    with open(script, "w", encoding="ascii", newline="") as f:
        f.write(ACAD_OPEN)
    fails = []
    ok = 0
    plots = []
    for row in rows:
        name = row["name"]
        ran = acad_run(exe, row["dxf"], script, work)
        if ran is None:
            fails.append(f"{name}: AutoCAD's console did not finish in {ACAD_TIMEOUT} s")
            continue
        returncode, lines = ran
        if returncode == 0 and any("Regenerating model." in line for line in lines):
            ok += 1
            if out_dir:
                note = acad_plot(exe, row, work, out_dir)
                if note.endswith(".autocad.pdf"):
                    plots.append(row["slug"])
                else:
                    print(f"{name}: AutoCAD PDF: {note}")
            continue
        at = next((i for i, line in enumerate(lines) if line.startswith("Invalid or incomplete DXF input")), None)
        if at is not None:
            start = next((i for i in range(at - 1, -1, -1) if lines[i] == "CoreHeartBeat"), max(0, at - 3))
            why = " / ".join(lines[start + 1 : at + 1])
        else:
            why = " / ".join(lines[-3:])
        fails.append(f"{name}: AutoCAD's console (exit {returncode}): {why}")
    link_plots(out_dir, plots)
    plotted = f"; {len(plots)} plotted to PDF in the report" if out_dir else ""
    print(f"AutoCAD console: {len(rows)} drawings; {ok} opened and regenerated{plotted}")
    for f in fails:
        print(f"FAIL {f}")
    summarise(fails, len(rows))
    return 1 if fails else 0


def main():
    # The driver reads UTF-8, whatever the console's code page.
    sys.stdout.reconfigure(encoding="utf-8")
    mode, manifest, *rest = sys.argv[1:]
    if mode == "check":
        return mode_check(manifest, rest[0] if rest else None)
    if mode == "oda":
        return mode_oda(manifest, rest[0], rest[1])
    if mode == "acad":
        return mode_acad(manifest, rest[0], rest[1], rest[2] if len(rest) > 2 else None)
    raise SystemExit(f"unknown mode {mode}")


if __name__ == "__main__":
    sys.exit(main())
