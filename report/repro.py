"""Run from the repository root after npm run build. Print only the relevant output fields."""
import io
import json
import math
import subprocess
import xml.etree.ElementTree as ET

import ezdxf


def node(*args, src=None, status=0):
    p = subprocess.run(["node", *args], input=src, text=True, capture_output=True, timeout=20)
    if p.returncode != status:
        raise RuntimeError((p.returncode, p.stderr, p.stdout[:800]))
    return p.stdout


def svg_elements(svg, layer):
    return ET.fromstring(svg).find(f"{{*}}g[@id='{layer}']")


def inspect(q):
    print("\n", q["id"], q["source"])
    p, = q["pages"]
    doc = ezdxf.read(io.StringIO(p["dxf"]))
    m = doc.modelspace()
    print("diagnostics", q["diagnostics"])
    if q["id"] == "tie":
        for hatch in m.query("HATCH"):
            print(hatch.dxf.layer, "loops", [path.vertices for path in hatch.paths])
        for line in m.query("LINE"):
            if line.dxf.start.y == line.dxf.end.y == 100:
                print("y=100", line.dxf.layer, line.dxf.start.x, line.dxf.end.x)
    elif q["id"] in ("mask", "curvedMask"):
        group = svg_elements(p["svg"], "A-GLAZ")
        print("SVG stroke count", sum("stroke" in e.attrib for e in group))
        print("SVG fill only", [e.attrib for e in group if "stroke" not in e.attrib])
        insert, = m.query("INSERT")
        print(insert.dxf.name, "expanded")
        for e in insert.virtual_entities():
            if e.dxftype() == "LINE":
                print("LINE", tuple(e.dxf.start)[:2], tuple(e.dxf.end)[:2])
            elif e.dxftype() == "ARC":
                print("ARC radius", e.dxf.radius)
        print("extents", doc.header["$EXTMIN"], doc.header["$EXTMAX"])
    elif q["id"] in ("limit", "shallow", "gap"):
        print("SVG", [e.get("d") for e in svg_elements(p["svg"], "A-WALL") if "stroke" in e.attrib])
        if p["doors"]:
            print("describe doors", p["doors"])
        for e in m.query("ARC"):
            print("ARC r, start, end, x interval", e.dxf.radius, e.dxf.start_angle, e.dxf.end_angle,
                  sorted(round(v.x, 6) for v in (e.start_point, e.end_point)))
        for e in m.query("LINE"):
            print("cap x", e.dxf.start.x, e.dxf.end.x)
    elif q["id"] == "thickness":
        dim, = m.query("DIMENSION")
        print("before", dim.get_measurement(), "group 1", repr(dim.dxf.text))
        print("witnesses", dim.dxf.defpoint2, dim.dxf.defpoint3)
        dim.dxf.defpoint3 = (2000, 150, 0)
        dim.render()
        # Check a new read, including the regenerated dimension block.
        buf = io.StringIO()
        doc.write(buf)
        other = ezdxf.read(io.StringIO(buf.getvalue()))
        dim, = other.modelspace().query("DIMENSION")
        print("after", dim.get_measurement(), [(e.dxftype(), e.dxf.text) for e in dim.virtual_entities()
                                               if e.dxftype().endswith("TEXT")])
    elif q["id"] == "zero":
        print("DIMENSION count", len(m.query("DIMENSION")))
        print("flat", [e.dxftype() for e in m if e.dxf.layer == "A-ANNO-DIMS"],
              [e.dxf.text for e in m.query("TEXT")])
    elif q["id"] == "poche":
        hatch, = m.query("HATCH")
        print(hatch.dxf.layer, hatch.dxf.pattern_name, "solid flag", hatch.dxf.solid_fill)


for line in node("report/generate.mjs", "--cases").splitlines():
    inspect(json.loads(line))

# CLI diagnostic spans are byte offsets. These two fixtures use ASCII.
for end in ["0.0001", "4000"]:
    original = 'plan "p" { wall exterior thickness 200 { (0,0) arc (' + end + ',0) radius 0 } }'
    cmd = ("dist/cli.js", "compile", "-", "-f", "dxf", "--json")
    first = json.loads(node(*cmd, src=original, status=2))["diagnostics"][0]
    edit, = first["fixes"][0]["edits"]
    a, b = edit["span"]
    fixed = original[:a] + edit["newText"] + original[b:]
    print("\n", original, first["code"], first["message"], edit)
    if end == "0.0001":
        dry = json.loads(node("dist/cli.js", "fix", "-", "--dry-run", "--json", src=original, status=2))
        print("fix", dry["passes"], dry["applied"], "unresolved", dry["unresolved"])
        assert "+" + fixed in dry["diff"]
    p = subprocess.run(["node", *cmd], input=fixed, text=True, capture_output=True, timeout=20)
    print(fixed, "exit", p.returncode, [(d["code"], d["message"]) for d in json.loads(p.stdout)["diagnostics"]])
    if not p.returncode:
        exported = node("dist/cli.js", "compile", "-", "-f", "dxf", "-o", "-", src=fixed)
        print("control wall arcs", len(ezdxf.read(io.StringIO(exported)).modelspace().query("ARC")))

# Select the same local id independently on a basement and an upper storey.
levels = ('plan "分层" { level 2 "二楼" { room id=r at (0,0) size 4000x3000 label "书房" } '
          'level -1 "地下" { room id=r at (0,0) size 3000x2000 label "" } }')
facts = json.loads(node("dist/cli.js", "describe", "-", "--json", src=levels))
print("\n", levels)
for level, label, expected in [(-1, "", 6), (2, "书房", 12)]:
    raw = node("dist/cli.js", "compile", "-", "-f", "dxf", "--level", str(level), "-o", "-", src=levels)
    loop, = ezdxf.read(io.StringIO(raw)).modelspace().query("LWPOLYLINE")
    pair = json.loads("".join(t.value for t in loop.get_xdata("ARCHLANG")))
    room, = next(f["rooms"] for f in facts["levels"] if f["level"] == level)
    points = list(loop.get_points("xy"))
    area = math.dist(points[0], points[1]) * math.dist(points[1], points[2]) / 1e6
    print(level, pair, area, "m²")
    assert pair == [room["id"], room["label"]] == ["r", label] and area == room["area_m2"] == expected

# Valid standalone dimension, including the effect of the warning in strict mode.
single = 'plan "p" { dim (0,0)->(4000,0) }'
export = ("dist/cli.js", "compile", "-", "-f")
result = json.loads(node(*export, "dxf", "--json", src=single))
strict = json.loads(node(*export, "dxf", "--strict", "--json", src=single, status=2))
print("\n", single, "ok", result["ok"], "bytes", result["bytes"], result["diagnostics"])
print("strict exit 2", strict)
svg = node(*export, "svg", "-o", "-", src=single)
drawing = node(*export, "dxf", "-o", "-", src=single)
dim, = ezdxf.read(io.StringIO(drawing)).modelspace().query("DIMENSION")
figure, = svg_elements(svg, "A-ANNO-DIMS").findall("{*}text")
print(dim.dxftype(), dim.dxf.layer, dim.get_measurement(), "SVG text", figure.text)
assert dim.get_measurement() == 4000 and figure.text == "4000"
