"""Run from the root after npm ci and npm run build. No product imports."""
import io
import json
import math
from pathlib import Path
import subprocess
import sys
import xml.etree.ElementTree as ET
from collections import Counter
from concurrent.futures import ThreadPoolExecutor

import fitz
from PIL import Image
from cad import DXF
import matrix

CASES = Path("report/cases")
WIDTH = 1072
FORMATS = ("json", "svg", "png", "pdf", "dxf", "txt")


def render(source, fmt, level=None, view=None, overlay=None):
    level_args = ["--level", str(level)] if level is not None else []
    if fmt == "json":
        args = ["describe", "-", "--json", "--facts", "walls"] + level_args
    else:
        args = ["compile", "-", "-f", fmt, "-o", "-"] + level_args
        if overlay and fmt != "txt":
            args += ["--overlay", overlay]
        if view:
            args += ["--view", view]
        if fmt == "png":
            args += ["--width", str(WIDTH)]
    p = subprocess.run(["node", "dist/cli.js", *args], input=source, capture_output=True)
    if p.returncode:
        raise RuntimeError((args, p.stderr.decode(), p.stdout[:500]))
    return p.stdout


class Sheet:
    def __init__(self, source, level=None, view=None, overlay=None):
        formats = FORMATS[:-1] if view else FORMATS
        with ThreadPoolExecutor(3) as pool:
            self.raw = dict(zip(formats, pool.map(lambda f: render(source, f, level, view, overlay), formats)))
        raw = self.raw
        self.j = json.loads(raw["json"])
        assert self.j["ok"] and self.j["units"] == "mm"
        self.d = DXF(raw["dxf"])
        self.doc = fitz.open(stream=raw["pdf"], filetype="pdf")
        assert len(self.doc) == 1
        self.p = self.doc[0]
        self.svg = ET.fromstring(raw["svg"])
        self.x, self.y, self.w, self.h = map(float, self.svg.get("viewBox").split())
        self.png = Image.open(io.BytesIO(raw["png"])).convert("RGB")
        self.txt = raw.get("txt", b"").decode()
        assert self.png.width == WIDTH and (view or self.txt.strip() or not self.j["rooms"] and not self.j.get("walls"))
        self.issues = set()

    def observe(self, code, failed, *data):
        print(" ", code, "FAIL" if failed else "ok", *data, flush=True)
        if failed:
            self.issues.add(code)


def segment_distance(p, a, b):
    ux, uy = b[0]-a[0], b[1]-a[1]
    t = ((p[0]-a[0])*ux + (p[1]-a[1])*uy)/(ux*ux+uy*uy)
    t = min(1, max(0, t))
    return math.dist(p, (a[0]+t*ux, a[1]+t*uy))


def pdf_edges(s):
    """Unscaled audit plans below 14400 pt. Expand MuPDF's rectangle shortcuts."""
    def xy(q):
        return q.x + s.x, q.y + s.y
    for path in s.p.get_drawings():
        if not path["type"].endswith("s"):
            continue
        for k, *args in path["items"]:
            if k in ("c", "l"):
                yield k, xy(args[0]), xy(args[-1])
            elif k in ("qu", "re"):
                r = args[0]
                q = [xy(p) for p in ((r.ul, r.ur, r.lr, r.ll) if k == 'qu' else (r.tl, r.tr, r.br, r.bl))]
                for a, b in zip(q, q[1:]+q[:1]):
                    yield "l", a, b


def sample(s, point, radius=1):
    x, y = [round((v-start)*WIDTH/s.w) for v, start in zip(point, (s.x, s.y))]
    return s.png.crop((x-radius, y-radius, x+radius+1, y+radius+1)).getextrema()[0][0]


def joined_door(s):
    d = s.d
    (hinge, r, sweep, ends), = d.arcs("A-DOOR")
    assert s.j["doors"][0]["width"] == r == 1200 and abs(sweep-90) < .001
    assert "·" in s.txt
    leaf = max(d.lines("A-DOOR"), key=lambda ab: math.dist(*ab))
    assert math.dist(hinge, leaf[0]) < .001
    wall = d.lines("A-WALL-EXTR")
    a, b = min((ab for ab in wall if math.dist(*ab) < 300), key=lambda ab: segment_distance(hinge, *ab))
    edges = list(pdf_edges(s))
    def seen(kind, u, v):
        return any(k == kind and min(math.dist(u,x)+math.dist(v,y),
                                     math.dist(u,y)+math.dist(v,x)) < .03 for k,x,y in edges)
    assert seen("l", a, b) and seen("l", *leaf) and seen("c", *ends)
    slab = s.svg.find(".//{*}g[@id='A-DOOR']/{*}polygon")
    assert math.dist(hinge, list(map(float, slab.get("points").split()[0].split(",")))) < .01
    gap = segment_distance(hinge, a, b)
    s.observe("G1", gap > .01, "jamb", a, b, "hinge", hinge, "gap", round(gap, 3))
    if gap > 10:
        c = min([a, b], key=lambda q: math.dist(q, hinge))
        middle = tuple((x+y)/2 for x,y in zip(c, hinge))
        levels = [sample(s, q) for q in (c, middle, hinge)]
        print("    PNG red at wall, gap, hinge", levels)
        assert levels[0] < 240 and levels[1] == 255 and levels[2] < 240


def inspect(name, s):
    j, p, d = s.j, s.p, s.d
    print(name, "bbox_outer", j["bbox_outer"], "PNG", s.png.size,
          "TXT rows", len(s.txt.splitlines()), [x["code"] for x in j["diagnostics"]])
    matrix.controls(name, s, pdf_edges, sample)
    if name in ("renew", "imperial"):
        assert d.header["$ACADVER"].get(1) == "AC1015" and d.header["$LWDISPLAY"].n(290) == 1
    if name in ("junction", "bend", "plainarc"):
        joined_door(s)
    if name in ("oversize", "unscaled"):
        assert j["walls"][0]["points"][1]["x"] == 260000
        lines = d.lines("A-WALL-EXTR")
        assert len(lines) == 4 and max(math.dist(*pair) for pair in lines) == 260000
        unit = s.doc.xref_get_key(p.xref, "UserUnit")
        s.observe("F1", max(p.rect.width, p.rect.height) > 14400, p.mediabox, unit,
                  s.svg.get("width"), "viewBox", s.svg.get("viewBox"))
    if name in ("zero", "normal"):
        assert j["wall_status"]["counts"]["demolish"] == 1
        walls = d.find("LINE", "A-WALL-DEMO")
        assert len(walls) == 4 and all(e.get(6) == "DASHED" for e in walls)
        wall = next(a for a in s.svg.iter() if a.get("stroke-dasharray"))
        stroke = next((a for a in p.get_drawings() if a["type"] == "s"), {})
        px = p.get_pixmap(matrix=fitz.Matrix(.2, .2))
        pic = Image.frombytes("RGB", (px.width, px.height), px.samples)
        def channel(im):
            return im.crop((240, 110, 850, 200)).getextrema()[0]
        a, b = channel(s.png), channel(pic)
        s.observe("F2", (a[0] == 255) != (b[0] == 255), "SVG", wall.get("stroke-width"),
                  "PDF", stroke.get("width"), stroke.get("dashes"), "red PNG/PDF", a, b)
    if name == "walk":
        route = j["circulation"]["rooms"][0]
        n = next(e for e in d.find("LINE", "A-ANNO")
                 if math.dist(e.xy(), e.xy(11)) == route["walkDistanceMm"])
        assert (n.xy(), n.xy(11)) == ((1950, 150), (1950, 1450))
        svg = [a.get("stroke-dasharray") for a in s.svg.iter() if a.get("stroke-dasharray")]
        pdf = [v["dashes"] for v in p.get_drawings() if v["dashes"] not in (None, "[] 0")]
        assert svg == ["53.76 33.6"] and pdf == ["[ 53.76 33.6 ] 0"]
        pixels = [sample(s, (1950,y)) for y in (960,1000,1050)]
        assert pixels[0] < 100 and pixels[1] > 240 and pixels[2] < 100
        print("  PNG red on route, gap, route", pixels)
        style = n.get(6, d.layers[n.get(8)].get(6))
        s.observe("D1", style == "CONTINUOUS", n.xy(), n.xy(11), style, svg, pdf)
    if name == "metadata":
        area, = d.find("LWPOLYLINE", "A-AREA")
        fields = area.tags[1000]
        data = "".join(fields)
        assert json.loads(data) == ["a", j["rooms"][0]["label"]]
        s.observe("D2", len(data) > 16384, "tags", len(fields), "max", max(map(len, fields)),
                  "total bytes", len(data), "letters", len(j["rooms"][0]["label"]))
    if name in ("clip", "cliproom"):
        matrix.paper(s, 210, 297, 50)
        total = 86 if name == "clip" else 110
        text = "区"*total
        assert text in list(s.svg.itertext())
        tag, = [e for e, _, _ in d.world() if e.kind == "TEXT" and e.label == text]
        assert p.get_text(clip=fitz.INFINITE_RECT()).count("区") == total
        visible = p.get_text().count("区")
        ink = next(bounds for op, bounds in p.get_bboxlog() if op == "fill-text")
        assert ink[0] < 0 and ink[2] > p.rect.width
        silent = all(v["code"] != "W_DRAWING_OVERFLOW" for v in j["diagnostics"])
        s.observe("K2", silent and j["sheet"].get("drawing_fits", True) and visible < total,
                  j["sheet"], "PDF x", ink[0], ink[2], "of", p.rect.width,
                  "visible", visible, "of", total, "DXF", tag.xy(), tag.n(40))
    if name == "passage":
        op, = d.find("INSERT", "A-DOOR")
        assert j["openings"][0]["width"] == 4000 and "·" in s.txt
        assert not d.blocks[op.get(2)]
        v = d.view
        print("  U1 INSERT", op.xy(), "extents", d.header["$EXTMIN"].xy(),
              d.header["$EXTMAX"].xy(), "view x max", v.n(12)+v.n(40)*v.n(41)/2)
    if name in ("tie", "origin"):
        dims = d.find("DIMENSION")
        expected = [4000,4200,3000,3200,1649.9975,900.005,1649.9975,4000,4200]
        assert len(dims) == len(expected) and all(e.get(8)=="A-ANNO-DIMS" for e in dims)
        assert all(abs(e.measure()-v) < .001 for e,v in zip(dims,expected))
        printed = [n.label for e in dims for n in d.blocks[e.get(2)] if n.kind == "TEXT"]
        assert len(printed) == 9
        print("  dimensions", printed)
        gap, = [e for e in dims if abs(e.measure()-900.005) < .001]
        labels = [e.label for e in d.blocks[gap.get(2)] if e.kind == "TEXT"]
        table = [e.label for e in d.find("TEXT", "A-ANNO") if e.label.startswith("900")]
        assert j["doors"][0]["width"] == 900.005 and table and labels
        assert Counter(printed+table) <= Counter(p.get_text().splitlines())
        assert Counter(printed+table) <= Counter(s.svg.itertext())
        s.observe("K1", labels != table, gap.xy(13), gap.xy(14), labels, table, "override", gap.get(1))


GENERATED = matrix.generated()


def main(names):
    failures = {}
    for name in names:
        source = GENERATED[name][0] if name in GENERATED else (CASES / (name + ".arch")).read_bytes()
        if name == "levels":
            issues = matrix.exported(source, Sheet, render, WIDTH)
            if issues:
                failures[name] = sorted(issues)
            continue
        s = Sheet(source, overlay="circulation" if name == "walk" else None)
        inspect(name, s)
        if name in GENERATED:
            matrix.check_generated(s, GENERATED[name], pdf_edges, sample)
        if name in ("derived","written"):
            assert len(s.d.lines("A-WALL-EXTR")) == 8
            assert s.j["bbox_outer"] == {"w":4200, "h":3200}
            s.issues.update(matrix.view_checks(source, Sheet))
        if s.issues:
            failures[name] = sorted(s.issues)
        s.doc.close()
    print("sources", len(names), "affected", len(failures), failures)


if __name__ == "__main__":
    if sys.argv[1:2] == ["--show"]:
        print(GENERATED[sys.argv[2]][0].decode(), end="")
    else:
        main(sys.argv[1:] or sorted(p.stem for p in CASES.glob("*.arch")) + list(GENERATED))
