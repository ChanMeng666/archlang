"""Second reader for partition.arch. Save edits only to a temporary copy."""
import io
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory

import ezdxf
from ezdxf.math import area


def read(data):
    return ezdxf.read(io.StringIO(data, newline=None))


def text_of(entity):
    return entity.dxf.text.replace(r"\U+00B2", "²")


def strings(doc):
    return sorted(text_of(e) for e in doc.modelspace().query("TEXT"))


def edit_one(e):
    """Change one property and return the check to apply to the saved entity."""
    if e.dxftype() == "INSERT":
        before = e.dxf.insert
        e.dxf.insert = before + (1, 0, 0)
        return "insert x +1", lambda saved: saved.dxf.insert.x == before.x + 1
    if e.dxftype() == "LWPOLYLINE":
        x, y = e[0][:2]
        e[0] = (x + 1, y)
        return "vertex x +1", lambda saved: len(saved) > 0 and saved[0][0] == x + 1
    value = "probe" if e.dxf.text != "probe" else "probe 2"
    e.dxf.text = value
    return "text override", lambda saved: saved.dxf.text == value


def saved_edits(doc, example, kinds):
    edits = dict.fromkeys(kinds, "unchecked")
    if not example:
        return edits
    # Handles identify the chosen representatives within this one drawing, even if order changes.
    checks = {k: (e.dxf.handle, e.dxftype(), edit_one(e)) for k, e in example.items()}
    with TemporaryDirectory() as folder:
        path = Path(folder) / "edited.dxf"
        doc.saveas(path)
        reopened = ezdxf.readfile(path)
    owner = reopened.modelspace().layout_key
    for kind, (handle, entity_type, (label, matches)) in checks.items():
        e = reopened.entitydb.get(handle)
        ok = e is not None and e.dxftype() == entity_type and e.dxf.owner == owner and matches(e)
        edits[kind] = label if ok else "failed"
    return edits


def probe(data):
    doc = read(data)
    kinds = ("dimensions", "doors", "windows", "loops", "note", "labels")
    items = {kind: [] for kind in kinds}
    example = {}
    for e in doc.modelspace():
        layer = e.dxf.layer
        if e.dxftype() == "DIMENSION":
            kind = "dimensions"
            block = e.get_geometry_block()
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
            if layer in ("A-ANNO-NRTH", "A-ANNO-TTLB"):  # The sheet's marks, not the plan's.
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
    edits = saved_edits(doc, example, kinds)
    return {
        "reading": reading,
        "edits": edits,
        "textRoundTrip": ("preserved" if after == before else "changed") if before else "unchecked",
    }


if __name__ == "__main__":
    probes = {key: probe(data) for key, data in json.load(sys.stdin).items()}
    print(json.dumps({"version": ezdxf.__version__, "probes": probes}))
