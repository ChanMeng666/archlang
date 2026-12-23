"""Read only the fixed RM9.370 samples produced by samples.mjs. Save edits in a fresh directory."""

import hashlib
import json
import math
from pathlib import Path
import sys

import ezdxf
from ezdxf import recover
from ezdxf.lldxf.encoding import decode_dxf_unicode

if not __debug__:
    raise RuntimeError("Run without -O so the probe can check its assertions")
root = Path(sys.argv[1])
out = root / "edits"
out.mkdir()


def read(path, units, count):
    doc = ezdxf.readfile(path)
    assert doc.dxfversion == "AC1015" and doc.units == units, path
    assert len(doc.modelspace().query("DIMENSION")) == count, path
    return doc


def clean(doc):
    audit = doc.audit()
    assert not audit.errors and not audit.fixes, (audit.errors, audit.fixes)


def observe(doc, refs):
    """Follow group 2 again after each render. Old blocks can still exist."""
    rows = []
    for ref in refs:
        dim = doc.entitydb[ref["handle"]]
        assert dim.dxftype() == "DIMENSION" and dim.dxf.owner == doc.modelspace().layout_key
        block = dim.get_geometry_block()
        texts = [e for e in block if e.dxftype() in ("TEXT", "MTEXT")]
        assert len(texts) == 1
        actual = dim.get_measurement()
        assert dim.dimtype == ref["kind"]
        assert abs(actual - ref["value"]) < 0.0002, (actual, ref)
        override = decode_dxf_unicode(dim.dxf.text)
        drawn = decode_dxf_unicode(texts[0].dxf.text)
        assert override == ref["label"], (override, ref)
        if override != "<>":
            assert drawn == override, (drawn, override)
        rows.append(dict(handle=dim.dxf.handle, code70=dim.dxf.dimtype, value=actual,
                         override=override, block=dim.dxf.geometry, entity=texts[0].dxftype(), drawn=drawn))
    return rows


def edit(doc, refs, name):
    """Move just the second definition point one drawing unit along the measurement."""
    count = len(doc.modelspace().query("DIMENSION"))
    stages = {"input": observe(doc, refs)}
    for ref in refs:
        d = doc.entitydb[ref["handle"]].dxf
        first, last = ("defpoint", "defpoint4") if ref["kind"] else ("defpoint2", "defpoint3")
        end = d.get(last)
        d.set(last, end + (end - d.get(first)).normalize())
        ref["value"] += 1
    for stage in ("longer", "renamed", "automatic"):
        for ref in refs:
            dim = doc.entitydb[ref["handle"]]
            if stage != "longer":
                ref["label"] = "Rev " + ref["handle"] if stage == "renamed" else "<>"
                dim.dxf.text = ref["label"]
            before = dim.dxf.geometry
            dim.render()
            assert dim.dxf.geometry != before
        rendered = observe(doc, refs)
        path = out / f"{name}-{stage}.dxf"
        doc.saveas(path)
        doc = read(path, doc.units, count)
        reopened = observe(doc, refs)
        assert reopened == rendered, stage
        stages[stage] = reopened
    clean(doc)
    return stages


def compare(case, mode, run):
    assert case["name"] in {"library", "plain", "turn", "mirror", "feet", "fraction"}
    assert mode in {"original", "native", "revert3", "revert4"}
    name = case["name"] + "-" + mode
    path = root / (name + ".dxf")
    assert path.stat().st_size < 1_000_000
    assert hashlib.sha256(path.read_bytes()).hexdigest() == run["sha256"]
    doc = read(path, 4, case["count"])
    mismatches, refs = [], []
    for ref, raw in zip(case["refs"], run["records"], strict=True):
        dim = doc.entitydb[ref["handle"]]
        assert dim.dxf.handle == raw["handle"] and dim.dxf.geometry == ref["block"]
        assert dim.dxf.dimtype == raw["code70"] and dim.dimtype == raw["actual"]
        assert dim.dxf.text == raw["override"] and decode_dxf_unicode(dim.dxf.text) == ref["label"]
        kind = 0 if mode == "original" else ref["type"]
        if dim.dimtype != kind:
            mismatches.append(kind)
        refs.append(dict(ref, kind=kind, value=math.dist(ref["a"], ref["b"])))
    if mode.startswith("revert"):
        # Invalid on purpose. Never ask a renderer to repair or measure this record.
        assert mismatches == [int(mode[-1])] == run["mismatches"]
        return {"rejected": mismatches}
    assert not mismatches
    clean(ezdxf.readfile(path))  # Audit another read so fixes cannot feed the edit.
    _, recovery = recover.readfile(path)
    assert not recovery.errors
    result = edit(doc, refs, name)
    # Current whole-mm style. The half-mm diameter rounds up after the edit.
    for ref, row in zip(refs, result["automatic"], strict=True):
        prefix = {0: "", 4: "R", 3: "%%c"}[ref["kind"]]
        assert row["drawn"] == prefix + str(math.floor(ref["value"] + 0.5)), row
    return result


def inches():
    """A separate inch drawing, independent of the compiler's mm model."""
    doc = ezdxf.new("R2000", units=1)
    msp = doc.modelspace()
    refs = []
    for spec, kind, value, label in [
        (msp.add_radius_dim((0, 0), (12.5, 0), text="R12.5"), 4, 12.5, "R12.5"),
        (msp.add_diameter_dim((50, 0), (62.5, 0), text="D25"), 3, 25, "D25"),
    ]:
        spec.render()
        refs.append(dict(handle=spec.dimension.dxf.handle, kind=kind, value=value, label=label))
    path = out / "inches.dxf"
    doc.saveas(path)
    result = edit(read(path, 1, 2), refs, "inches")
    assert [r["value"] * 25.4 for r in result["input"]] == [317.5, 635]
    assert [r["drawn"] for r in result["automatic"]] == ["R14", "%%c26"]
    return result


manifest = root / "records.json"
assert manifest.stat().st_size < 1_000_000
cases = json.loads(manifest.read_text(encoding="utf8"))["cases"]
assert len(cases) == 6 and all(len(c["runs"]) == 4 for c in cases)
results = {c["name"]: {k: compare(c, k, v) for k, v in c["runs"].items()} for c in cases}
results["inches"] = inches()
report = {"python": sys.version.split()[0], "ezdxf": ezdxf.__version__, "results": results}
(out / "readback.json").write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf8")
print("Read, regenerated and reopened", len(results), "cases with ezdxf", ezdxf.__version__)
