"""Second reader for two-storey.arch: the same facts as door-change.ts takes, read by ezdxf."""
import io
import json
from pathlib import Path
import re
import sys
from tempfile import TemporaryDirectory

import ezdxf

QUARTER = {0: (1, 0), 90: (0, 1), 180: (-1, 0), 270: (0, -1)}


def read(data):
    return ezdxf.read(io.StringIO(data, newline=None))


def decoded(text):
    return re.sub(r"\\U\+([0-9A-Fa-f]{4})", lambda m: chr(int(m.group(1), 16)), text)


def shoelace(ring):
    twice = 0
    for i, (x, y) in enumerate(ring):
        nx, ny = ring[(i + 1) % len(ring)]
        twice += x * ny - nx * y
    return abs(twice) / 2


def wall_gap(lines, at, rotation):
    if rotation not in QUARTER:
        return None
    ux, uy = QUARTER[rotation]
    before = after = None
    for a, b in lines:
        ta, tb = ((p[0] - at[0]) * ux + (p[1] - at[1]) * uy for p in (a, b))
        sa, sb = ((p[0] - at[0]) * -uy + (p[1] - at[1]) * ux for p in (a, b))
        if ta != tb or sa * sb >= 0:
            continue
        if ta < 0 and (before is None or ta > before):
            before = ta
        if ta > 0 and (after is None or ta < after):
            after = ta
    return None if before is None or after is None else after - before


def loop_data(e):
    """The [id, label] a room loop carries, or None when it is not that."""
    try:
        data = json.loads("".join(t.value for t in e.get_xdata("ARCHLANG") if t.code == 1000))
    except ValueError:
        return None
    if isinstance(data, list) and len(data) >= 2 and isinstance(data[0], str) and isinstance(data[1], str):
        return data[0], data[1]
    return None


def reading(doc, data):
    model = doc.modelspace()
    wall_lines = [
        ((e.dxf.start.x, e.dxf.start.y), (e.dxf.end.x, e.dxf.end.y))
        for e in model.query("LINE")
        if e.dxf.layer.startswith("A-WALL")
    ]
    out = {
        "insunits": doc.header.get("$INSUNITS"),
        "doors": [], "walls": {}, "loops": [], "texts": [], "problems": [],
    }
    if not data.replace("\r\n", "\n").rstrip().endswith("\nEOF"):
        out["problems"].append("the file does not end with EOF: it is cut short")
    for e in model:
        layer = e.dxf.layer
        kind = e.dxftype()
        if kind == "LINE" and layer.startswith("A-WALL"):
            out["walls"][layer] = out["walls"].get(layer, 0) + 1
        elif kind == "INSERT" and e.dxf.name.startswith("DOOR-"):
            block = doc.blocks.get(e.dxf.name)
            arcs = block.query("ARC") if block is not None else []
            at = [e.dxf.insert.x, e.dxf.insert.y]
            rotation = e.dxf.get("rotation", 0)
            radius = hinge = tip = None
            if len(arcs):
                arc = arcs[0]
                radius = arc.dxf.radius
                hinge = [arc.dxf.center.x, arc.dxf.center.y]
                # The arc runs from the leaf shut (on the wall's line, local y 0) to the leaf open.
                ends = [QUARTER.get(arc.dxf.start_angle), QUARTER.get(arc.dxf.end_angle)]
                is_open = next((p for p in ends if p is not None and p[1] != 0), None)
                if is_open is not None:
                    tip = [hinge[0] + is_open[0] * radius, hinge[1] + is_open[1] * radius]
            if rotation not in QUARTER:
                where = ",".join(json.dumps(v) for v in (int(c) if c == int(c) else c for c in at))
                turned = int(rotation) if rotation == int(rotation) else rotation
                out["problems"].append(f"door block at {where} is turned {turned}: not a quarter turn")
            out["doors"].append({
                "layer": layer, "block": e.dxf.name, "at": at, "rotation": rotation,
                "scale": [e.dxf.get("xscale", 1), e.dxf.get("yscale", 1)],
                "defined": block is not None, "swingRadius": radius, "hinge": hinge, "openTip": tip,
                "wallGap": wall_gap(wall_lines, at, rotation),
            })
        elif kind == "LWPOLYLINE":
            if e.has_arc:
                out["problems"].append("a room loop has a curved edge: only straight loops are read")
                continue
            ring = [[x, y] for x, y in e.get_points("xy")]
            key, label = "", ""
            if e.has_xdata("ARCHLANG"):
                found = loop_data(e)
                if found is None:
                    out["problems"].append("a room loop's ARCHLANG data is not the [id, label] it should be")
                else:
                    key, label = found
            out["loops"].append({
                "layer": layer, "id": key, "label": label, "closed": bool(e.closed),
                "ring": ring, "area_m2": shoelace(ring) / 1e6,
            })
        elif kind == "TEXT" and layer == "A-ANNO-TEXT":
            out["texts"].append([layer, decoded(e.dxf.text)])
    return out


def saved_edits(data):
    """Change one door, one loop and one text, save to a temporary file and read them back by handle."""
    doc = read(data)
    model = doc.modelspace()
    checks = {}
    door = next((e for e in model.query("INSERT") if e.dxf.name.startswith("DOOR-")), None)
    if door is not None:
        x = door.dxf.insert.x
        door.dxf.insert = door.dxf.insert + (1, 0, 0)
        checks["doors"] = (door.dxf.handle, "insert x +1", lambda e, x=x: e.dxf.insert.x == x + 1)
    loop = next(iter(model.query("LWPOLYLINE")), None)
    if loop is not None:
        x, y = loop[0][:2]
        loop[0] = (x + 1, y)
        checks["loops"] = (loop.dxf.handle, "vertex x +1", lambda e, x=x: e[0][0] == x + 1)
    text = next((e for e in model.query("TEXT") if e.dxf.layer == "A-ANNO-TEXT"), None)
    if text is not None:
        text.dxf.text = "probe"
        checks["texts"] = (text.dxf.handle, "text value", lambda e: e.dxf.text == "probe")
    edits = dict.fromkeys(("doors", "loops", "texts"), "unchecked")
    with TemporaryDirectory() as folder:
        path = Path(folder) / "edited.dxf"
        doc.saveas(path)
        reopened = ezdxf.readfile(path)
    for kind, (handle, label, matches) in checks.items():
        e = reopened.entitydb.get(handle)
        edits[kind] = label if e is not None and matches(e) else "failed"
    return edits


def probe(data):
    doc = read(data)
    first = reading(doc, data)
    stream = io.StringIO()
    doc.write(stream)
    saved = stream.getvalue()
    return {
        "reading": first,
        "edits": saved_edits(data),
        # A save that keeps every fact read here can still change the bytes: two separate answers.
        "writeBack": {
            "bytes": "identical" if saved == data else "changed",
            "reading": "preserved" if reading(read(saved), saved) == first else "changed",
        },
    }


def answer(data):
    """One file's probe, or the reason ezdxf could not open it. A bad file is an answer, not a crash."""
    try:
        return probe(data)
    except Exception as e:  # noqa: BLE001 - whatever ezdxf raises on a damaged file is the answer
        return {"error": f"{type(e).__name__}: {e}"}


if __name__ == "__main__":
    probes = {key: answer(data) for key, data in json.load(sys.stdin).items()}
    print(json.dumps({"version": ezdxf.__version__, "probes": probes}))
