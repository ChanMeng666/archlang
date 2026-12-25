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
        raise ValueError("Door rotation outside the quarter-turn example")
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


def reading(doc):
    model = doc.modelspace()
    wall_lines = [
        ((e.dxf.start.x, e.dxf.start.y), (e.dxf.end.x, e.dxf.end.y))
        for e in model.query("LINE")
        if e.dxf.layer.startswith("A-WALL")
    ]
    out = {"insunits": doc.header.get("$INSUNITS"), "doors": [], "walls": {}, "loops": [], "texts": []}
    for e in model:
        layer = e.dxf.layer
        kind = e.dxftype()
        if kind == "LINE" and layer.startswith("A-WALL"):
            out["walls"][layer] = out["walls"].get(layer, 0) + 1
        elif kind == "INSERT" and e.dxf.name.startswith("DOOR-"):
            block = doc.blocks.get(e.dxf.name)
            arcs = block.query("ARC") if block is not None else []
            at = (e.dxf.insert.x, e.dxf.insert.y)
            rotation = e.dxf.get("rotation", 0)
            out["doors"].append([
                layer, e.dxf.name, at[0], at[1], rotation, block is not None,
                arcs[0].dxf.radius if len(arcs) else None, wall_gap(wall_lines, at, rotation),
            ])
        elif kind == "LWPOLYLINE":
            if e.has_arc:
                raise ValueError("Curved room loop outside the straight-edge example")
            ring = [[x, y] for x, y in e.get_points("xy")]
            key, label = "", ""
            if e.has_xdata("ARCHLANG"):
                key, label = json.loads("".join(t.value for t in e.get_xdata("ARCHLANG") if t.code == 1000))
            out["loops"].append([layer, key, label, bool(e.closed), ring, shoelace(ring) / 1e6])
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
    first = reading(doc)
    stream = io.StringIO()
    doc.write(stream)
    saved = stream.getvalue()
    return {
        "reading": first,
        "edits": saved_edits(data),
        # A save that keeps every fact read here can still change the bytes: two separate answers.
        "writeBack": {
            "bytes": "identical" if saved == data else "changed",
            "reading": "preserved" if reading(read(saved)) == first else "changed",
        },
    }


if __name__ == "__main__":
    probes = {key: probe(data) for key, data in json.load(sys.stdin).items()}
    print(json.dumps({"version": ezdxf.__version__, "probes": probes}))
