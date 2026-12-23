"""Second reader for partition.arch. Only the in-memory copy is ever edited or written."""
import io
import json
import sys

import ezdxf
from ezdxf.math import area


def read(data):
    return ezdxf.read(io.StringIO(data, newline=None))


def text_of(entity):
    return entity.dxf.text.replace(r"\U+00B2", "²")


def strings(doc):
    return sorted(text_of(e) for e in doc.modelspace().query("TEXT"))


def edit_one(e):
    """Check one named property on one representative. No claim about regeneration."""
    if e.dxftype() == "INSERT":
        before = e.dxf.insert
        e.dxf.insert = before + (1, 0, 0)
        return "insert x +1" if e.dxf.insert.x == before.x + 1 else "failed"
    if e.dxftype() == "LWPOLYLINE":
        x, y = e[0][:2]
        e[0] = (x + 1, y)
        return "vertex x +1" if e[0][0] == x + 1 else "failed"
    e.dxf.text = "probe"
    return "text override" if e.dxf.text == "probe" else "failed"


def probe(data):
    doc = read(data)
    kinds = ("dimensions", "doors", "windows", "loops", "note", "labels")
    items = {kind: [] for kind in kinds}
    example = {}
    for e in doc.modelspace():
        layer = e.dxf.layer
        if e.dxftype() == "DIMENSION":
            kind = "dimensions"
            block = doc.blocks.get(e.dxf.geometry)
            row = [layer, e.dimtype, block is not None and len(block) > 0]
        elif e.dxftype() == "INSERT":
            name = e.dxf.name
            if not name.startswith(("DOOR-", "WINDOW-")):
                continue
            kind = "doors" if name.startswith("DOOR-") else "windows"
            block = doc.blocks.get(name)
            row = [layer, name, e.dxf.insert.x, e.dxf.insert.y, block is not None and len(block) > 0]
        elif e.dxftype() == "LWPOLYLINE":
            if e.has_arc:
                raise ValueError("Curved room loop outside the straight-edge example")
            kind = "loops"
            key, label = "", ""
            if e.has_xdata("ARCHLANG"):
                key, label = json.loads("".join(t.value for t in e.get_xdata("ARCHLANG") if t.code == 1000))
            row = [layer, key, label, e.closed, area(e.get_points("xy")) / 1e6]
        elif e.dxftype() == "TEXT":
            if layer == "A-ANNO-DIMS":  # Flat dimension numbers are not room labels.
                continue
            text = text_of(e)
            kind = "note" if text.startswith("Room areas ") else "labels"
            row = [layer, text]
        else:
            continue
        items[kind].append(row)
        example.setdefault(kind, e)

    # Preserve the unmodified reading. Round-trip the model-space TEXT strings separately from edits.
    reading = {"insunits": doc.header.get("$INSUNITS"), "items": items}
    before = strings(doc)
    stream = io.StringIO()
    read(data).write(stream)
    after = strings(read(stream.getvalue()))
    edits = {k: edit_one(example[k]) if k in example else "unchecked" for k in kinds}
    return {
        "reading": reading,
        "edits": edits,
        "textRoundTrip": ("preserved" if after == before else "changed") if before else "unchecked",
    }


if __name__ == "__main__":
    probes = {key: probe(data) for key, data in json.load(sys.stdin).items()}
    print(json.dumps({"version": ezdxf.__version__, "probes": probes}))
