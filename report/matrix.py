"""Independent geometric checks. All coordinates refer to the small sources in cases/."""
import json
import math
import random
import subprocess
import tempfile
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor


SEED = 34017


def approx(a, b, eps=.015):
    return math.dist(a, b) < eps


def same_segment(pair, a, b, eps=.015):
    x, y = pair
    return (approx(x, a, eps) and approx(y, b, eps)) or (approx(x, b, eps) and approx(y, a, eps))


def has_segment(pairs, a, b, eps=.015):
    return any(same_segment(pair, a, b, eps) for pair in pairs)


def dim_check(s, readings):
    dims = s.d.find("DIMENSION")
    assert len(dims) == len(readings), (len(dims), readings)
    for ent, (value, text) in zip(dims, readings):
        assert abs(ent.measure()-value) < .001 and ent.n(70) % 8 == 0
        assert ent.get(8) == "A-ANNO-DIMS"
        assert [n.label for n in s.d.blocks[ent.get(2)] if n.kind == "TEXT"] == [text]
        assert text in s.p.get_text().splitlines() and text in list(s.svg.itertext())


def paper(s, w, h, denom):
    assert s.j["sheet"]["scale_denominator"] == denom
    assert (s.svg.get("width"), s.svg.get("height")) == (f"{w}mm", f"{h}mm")
    assert (s.w, s.h) == (w*denom, h*denom)
    assert approx((s.p.rect.width, s.p.rect.height), (w*72/25.4, h*72/25.4), .001)
    assert abs(s.png.height - s.png.width*h/w) < 1


def exported(source, Sheet, render, width):
    full = json.loads(render(source, "json"))
    assert [j["level"] for j in full["levels"]] == [-1, 2]
    formats = ["svg", "pdf", "png", "dxf", "txt"]
    with tempfile.TemporaryDirectory(prefix="hunt34-", dir="report") as tmp:
        def export(fmt):
            out = Path(tmp) / ("test." + fmt)
            args = ["node", "dist/cli.js", "compile", "-", "-f", fmt, "-o", str(out)]
            if fmt == "png":
                args += ["--width", str(width)]
            subprocess.run(args, input=source, capture_output=True, check=True)
        with ThreadPoolExecutor(3) as pool:
            list(pool.map(export, formats))
        for i, level in enumerate([-1, 2]):
            s = Sheet(source, level=level)
            for fmt in formats:
                assert (Path(tmp) / f"test.L{level}.{fmt}").read_bytes() == s.raw[fmt], (level, fmt)
            length, label, symbol = [(4000, "Hall", "·"), (5000, "书房", "=")][i]
            assert full["levels"][i]["rooms"] == s.j["rooms"]
            assert s.j["rooms"][0]["label"] == label and s.j["bbox_outer"]["w"] == length+200
            assert label in s.p.get_text() and label in s.txt and symbol in s.txt
            assert len(s.d.find("INSERT", "A-DOOR")) == 1-i
            assert len(s.d.find("INSERT", "A-GLAZ")) == i
            paper(s, 420, 297, 50)
            dim_check(s, [(length, str(length))])
            print("  level", level, label, "five byte matches, length", length, flush=True)
            s.doc.close()
    failed = view_checks(source, Sheet, multi=True)
    for flags in [["-f","txt"], ["--level", "2"]]:
        q = subprocess.run(["node","dist/cli.js","compile","-","--view","iso",*flags,"-o","-"],
                           input=source, capture_output=True)
        assert q.returncode == 3 and b"--view" in q.stderr
    return failed


def view_checks(source, Sheet, multi=False):
    failed = set()
    for view in ["iso", "axon"]:
        s = Sheet(source, view=view)
        assert not s.p.get_text().strip() and not s.d.find("DIMENSION")
        layers = set(e.get(8) for e in s.d.model)
        assert layers <= {"V-3D-FLOR", "V-3D-WALL", "V-3D-GLAZ"}
        assert not s.d.find("LWPOLYLINE")
        if "V-3D-WALL" in layers:
            assert s.d.layers["V-3D-WALL"].n(370) == 30
        def project(x, y, z):
            if view == "iso":
                return (x+y)/math.sqrt(2), (-x+y-2*z)/math.sqrt(6)
            return (x*math.sqrt(3)+y)/2, (-x+y*math.sqrt(3))/2-z
        assert s.w < 14400 and s.h < 14400
        floor = s.d.lines("V-3D-FLOR")
        assert len(floor) == (8 if multi else 4)
        pdf = [(q.x+s.x, q.y+s.y) for path in s.p.get_drawings() if path["type"] == "fs"
               for kind, *pts in path["items"] if kind == "l" for q in pts]
        for length, z in ([(4000, 0), (5000, 3000)] if multi else [(4000, 0)]):
            corners = [project(x,y,z) for x,y in [(0,0), (length,0), (length,3000), (0,3000)]]
            for a,b in zip(corners, corners[1:]+corners[:1]):
                assert has_segment(floor, a, b) and any(approx(a, u) for u in pdf), (a,b)
        faces = [v for v in s.p.get_drawings() if v["type"] == "fs"]
        paths = s.svg.findall(".//{*}g/{*}path")
        missing = "V-3D-WALL" not in layers or (multi and "V-3D-GLAZ" not in layers)
        s.observe("V1", missing, view, "floor edges", len(floor),
                  "wall edges", len(s.d.lines("V-3D-WALL")), "PDF faces", len(faces),
                  "SVG paths", len(paths), "PNG", s.png.size, sorted(layers))
        assert len(faces) == len(paths)
        failed.update(s.issues)
        s.doc.close()
    return failed


def controls(name, s, pdf_edges, sample):
    d = s.d
    if name == "imperial":
        paper(s, 841, 1189, 100)
        assert s.j["bbox_outer"] == {"w":3962,"h":3200} and s.j["doors"][0]["width"] == 914
        dim_check(s, [(3962, "3962"), (3658, "3658")])
        lengths = [math.dist(q[1], q[2])*25.4/72 for path in s.p.get_drawings()
                   for q in path["items"] if q[0]=="l"]
        actual = [min(lengths, key=lambda v: abs(v-t)) for t in (39.62,36.58)]
        assert approx(actual, (39.62,36.58), .002)
        print("  paper mm", actual)
        for label in ["D01 91,4", "914", "点检室"]:
            assert label in [n.label for n,_,_ in d.world() if n.kind == "TEXT"]
            assert label in s.p.get_text().splitlines() and label in list(s.svg.itertext())
        for x in [1448,2362]:
            assert has_segment(d.lines("A-WALL-EXTR"), (x,76), (x,-76))
        assert d.layers["A-DOOR"].n(370) == 25 and "·" in s.txt
        assert d.layers["A-ANNO-DIMS"].n(370) == 18
        door = s.svg.findall(".//{*}g[@id='A-DOOR']/*")
        assert [n.get("stroke-width") for n in door if n.get("stroke-width")] == ["23.4", "13"]
        pens = [path["width"]*25.4/72 for path in s.p.get_drawings() if path.get("width")]
        assert approx(pens[:3], (.5, .234, .13), .0001)
        assert not s.doc.get_ocgs()
        print("  wall, leaf, swing PDF pens (mm)", pens[:3])
        print("  A0", s.p.rect, "faces 3962 clear 3658, 914 mm D01 91,4")
    if name == "mixed":
        paper(s, 297, 210, 50)
        names = ["东区实验室 A101", "资料储藏室 North", "Archive"]
        assert s.j["rooms"][0]["label"] == " ".join(names)
        assert all(n in list(s.svg.itertext()) for n in names)
        assert [n.label for n in d.find("TEXT", "A-ANNO-TEXT")][:3] == names
        assert s.p.get_text().splitlines()[:3] == names and " ".join(names) in s.txt
        print("  three matching lines", names)
    if name == "renew":
        assert s.j["wall_status"]["counts"] == {"new":1,"existing":1,"demolish":1}
        lines = d.find("LINE","A-WALL-DEMO")
        assert len(lines) == 4 and all(e.get(6) == "DASHED" for e in lines)
        assert [e.get(2) for e in d.find("HATCH", "A-WALL-NEWW")] == ["ANSI32"]
        assert not d.find("HATCH", "A-WALL-DEMO")
        assert len([v for v in s.p.get_drawings() if v["dashes"] not in (None,"[] 0")]) == 2
        assert len([n for n in s.svg.iter() if n.get("stroke-dasharray")]) == 2
        assert sample(s, (4000,1200)) < 70
        # The 200 mm existing wall owns the joint, leaving a 100 mm notch for the new return.
        chains = {
            "EXTR": [(3950,100),(0,100),(0,-100),(6000,-100),(6000,100),(4050,100)],
            "NEWW": [(4050,100),(4050,3000),(3950,3000),(3950,100)],
            "DEMO": [(1950,-50),(2050,-50),(2050,3000),(1950,3000),(1950,-50)],
        }
        strokes = [(a,b) for k,a,b in pdf_edges(s) if k=="l"]
        for suffix, chain in chains.items():
            layer = "A-WALL-" + suffix
            segments = d.lines(layer)
            assert len(segments) == len(chain)-1 and d.layers[layer].n(370) == 50
            for a,b in zip(chain, chain[1:]):
                assert has_segment(segments, a, b, .001) and has_segment(strokes, a, b), (suffix,a,b)
        assert not d.lines("A-WALL-INTR")
        assert not s.doc.get_ocgs()
        print("  12 wall edges checked in PDF and in three CAD layers")
        print("  DEMO four DASHED lines, NEWW ANSI32, dashed PDF wall and legend")
    if name == "fixtures":
        parts = d.find("INSERT","A-FURN")
        assert [v["rotate"] for v in s.j["furniture"]] == [90,270,180]
        assert [v.n(50) for v in parts] == [270,90,180]
        assert [v.xy() for v in parts] == [(500,1200),(4300,1200),(2500,3300)]
        assert len(set(v.get(2) for v in parts)) == 1
        edges = [(a,b) for k,a,b in pdf_edges(s) if k == "l"]
        strokes = d.lines("A-FURN")
        assert len(strokes) > 20 and all(has_segment(edges,a,b) for a,b in strokes)
        assert s.txt.count("S") == 3
        print("  matching sofa lines", len(strokes), "inserts", [v.n(50) for v in parts])
    if name == "circle":
        poly, = d.find("LWPOLYLINE", "A-AREA")
        assert d.layers["A-AREA"].n(290) == 0 and poly.n(70) == 1
        assert list(map(float,poly.tags[42])) == [-1,-1]
        assert d.find("CIRCLE","A-FLOR")[0].n(40) == 2700
        assert s.j["rooms"][0]["area_m2"] == round(math.pi*2.7**2,2)
        dim_check(s, [(5400,"φ5400")])
        print("  circle area", s.j["rooms"][0]["area_m2"], "diameter 5400")
    if name == "curvewin":
        arcs = list(d.arcs("A-GLAZ"))
        assert sorted(a[1] for a in arcs) == [2900,2975,3025,3100]
        points = [v for k,a,b in pdf_edges(s) if k=="c" for v in (a,b)]
        for center,r,angle,ends in arcs:
            assert center == (3000,0) and abs(math.radians(angle)*3000-1200) < .001
            for sign in [-1,1]:
                q = 3000+sign*r*math.sin(.2), -r*math.cos(.2)
                assert any(approx(e,q) for e in ends) and any(approx(p,q) for p in points)
        assert "=" in s.txt and s.j["windows"][0]["width"] == 1200
        dim_check(s, [(3000, "R3000")])
        print("  four radial glazing arcs", arcs[0][2], "degrees")


def generated():
    """Each direction gets its own case so a failed run can be repeated by name."""
    rng = random.Random(SEED)
    directions = [(5,0),(0,5),(-5,0),(0,-5),(4,3),(-3,4),(-4,-3),(3,-4)]
    cases = {}
    for i, (dx,dy) in enumerate(directions):
        a = rng.randrange(-15,16)*100, rng.randrange(-15,16)*100
        b = a[0]+1000*dx, a[1]+1000*dy
        width = rng.choice([760,810,914,1020])
        thick = rng.choice([140,180,220])
        station = rng.choice([35,40,55,65])
        hinge = "left" if i%2 == 0 else "right"
        swing = "in" if i%4 < 2 else "out"
        source = f'''plan "Test" {{
  wall id=w exterior thickness {thick} {{ {a} {b} }}
  door on w at {station}% width {width} hinge {hinge} swing {swing}
  dim {a}->{b} offset -500
}}
'''
        c = complex(*a)
        t = complex(dx,dy)/5
        mid = c + t * (50*station)
        n = t*1j
        jambs = []
        faces = []
        for sign in [-1,1]:
            q = mid + sign*t*width/2
            jambs.append((q-n*thick/2, q+n*thick/2))
            off = n*sign*thick/2
            faces.extend([(c+off, mid-t*width/2+off),
                          (mid+t*width/2+off, complex(*b)+off)])
        cases[f"line{i}"] = (source.encode(), mid, t, width, hinge, swing, jambs+faces, [])
    for i in range(6):
        radius = rng.choice([1600,2200,3000])
        width = rng.choice([860,960,1200])
        thick = 200
        pos = rng.choice([30,45,60])
        direction = "cw" if i%2 == 0 else "ccw"
        hinge = ["left","right","double"][i//2]
        swing = "out" if i%2 else "in"
        spec = f"door double on w at {pos}% width {width}" if hinge == "double" else (
            f"door on w at {pos}% width {width} hinge {hinge}")
        source = f'''plan "Test" {{
  wall id=w exterior thickness 200 {{ ({-radius},0) arc ({radius},0) radius {radius} {direction} }}
  {spec} swing {swing}
  dim radius w
}}
'''
        # Start at the west point of the circle. Positive angles turn clockwise in plan coordinates.
        sign = 1 if direction == "cw" else -1
        theta = math.pi + sign*math.pi*pos/100
        radial = complex(math.cos(theta), math.sin(theta))
        t = sign*radial*1j
        mid = radial*math.sqrt(radius**2 - (width/2)**2)
        jambs = [tuple(radial*math.sqrt(r*r-(width/2)**2) + side*t*width/2
                       for r in (radius-100, radius+100)) for side in (-1,1)]
        cases[f"arc{i}"] = (source.encode(), mid, t, width, hinge, swing, jambs, [radius-100,radius+100])
    return cases


def check_generated(s, case, pdf_edges, sample):
    import re
    source, mid, t, width, hinge, swing, segments, radii = case
    def xy(p):
        return p.real, p.imag
    assert s.j["doors"][0]["width"] == width and "·" in s.txt
    d = s.d
    assert d.layers["A-WALL-EXTR"].n(370) == 50
    assert len(d.find("INSERT","A-DOOR")) == 1
    wall = d.lines("A-WALL-EXTR")
    pdf = list(pdf_edges(s))
    lines = [(a,b) for k,a,b in pdf if k == "l"]
    wall_path = next(n for n in s.svg.findall(".//{*}g[@id='A-WALL']/{*}path") if n.get("stroke"))
    coords = [tuple(map(float,v)) for v in re.findall(r"(-?[\d.]+),(-?[\d.]+)", wall_path.get("d"))]
    for a,b in segments:
        assert has_segment(wall, xy(a), xy(b), .001), (source,wall,a,b)
        assert has_segment(lines, xy(a), xy(b)), (source,a,b,lines)
        assert all(any(approx(xy(p),q) for q in coords) for p in (a,b))
        assert sample(s, xy((a+b)/2), 2) < 220
    if radii:
        arcs = list(d.arcs("A-WALL-EXTR"))
        assert {arc[1] for arc in arcs} == set(radii)
        for r in radii:
            covered = sum(math.radians(arc[2]) for arc in arcs if arc[1] == r)
            assert abs(covered - (math.pi-2*math.asin(width/(2*r)))) < 1e-7
        radius = sum(radii)//2
        dim_check(s, [(radius, f"R{radius}")])
    else:
        dim_check(s, [(5000, "5000")])
    arcs = list(d.arcs("A-DOOR"))
    assert len(arcs) == (2 if hinge == "double" else 1)
    for sign in ([-1,1] if hinge == "double" else [-1 if hinge == "left" else 1]):
        pin = mid + sign*t*width/2
        r = width/len(arcs)
        tip = pin + (1 if swing == "in" else -1)*t*1j*r
        closed = pin - sign*t*r
        arc, = [a for a in arcs if approx(a[0],xy(pin),.001)]
        assert abs(arc[1]-r) < .001 and abs(arc[2]-90) < .001
        assert same_segment(arc[3], xy(tip), xy(closed), .001)
        assert has_segment(d.lines("A-DOOR"), xy(pin), xy(tip), .001)
        assert has_segment(lines, xy(pin), xy(tip))
        assert any(k=="c" and same_segment((a,b),xy(tip),xy(closed)) for k,a,b in pdf)
    print("  checked", width, hinge, swing, "jambs, strokes and", len(arcs), "swing(s)")
