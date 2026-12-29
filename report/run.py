"""Run from the root after npm ci and npm run build. No product imports."""
import io
import json
import math
from pathlib import Path
import subprocess
import sys
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor

import fitz
from PIL import Image
from cad import DXF

CASES = Path("report/cases")
WIDTH = 1072
FORMATS = ("json", "svg", "png", "pdf", "dxf", "txt")


def render(source, fmt, level=None, view=None):
    level_args = ["--level", str(level)] if level is not None else []
    if fmt == "json":
        args = ["describe", "-", "--json", "--facts", "walls"] + level_args
    else:
        args = ["compile", "-", "-f", fmt, "-o", "-"] + level_args
        if view:
            args += ["--view", view]
        if fmt == "png":
            args += ["--width", str(WIDTH)]
    p = subprocess.run(["node", "dist/cli.js", *args], input=source, capture_output=True)
    if p.returncode:
        raise RuntimeError((args, p.stderr.decode(), p.stdout[:500]))
    return p.stdout


class Sheet:
    def __init__(self, source, level=None, view=None):
        with ThreadPoolExecutor(3) as pool:
            self.raw = dict(zip(FORMATS, pool.map(lambda f: render(source, f, level, view), FORMATS)))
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
        self.txt = raw["txt"].decode()
        assert self.png.width == WIDTH and self.txt.strip()
        self.issues = set()

    def observe(self, code, failed, *data):
        print(" ", code, "FAIL" if failed else "ok", *data, flush=True)
        if failed:
            self.issues.add(code)


def inspect(name, s):
    j, p, d = s.j, s.p, s.d
    print(name, "bbox_outer", j["bbox_outer"], "PNG", s.png.size,
          "TXT rows", len(s.txt.splitlines()), [x["code"] for x in j["diagnostics"]])
    if name in ("oversize", "unscaled"):
        assert j["walls"][0]["points"][1]["x"] == 260000
        lines = d.lines("A-WALL-EXTR")
        assert len(lines) == 4 and max(math.dist(*pair) for pair in lines) == 260000
        unit = s.doc.xref_get_key(p.xref, "UserUnit")
        s.observe("P1", max(p.rect.width, p.rect.height) > 14400, p.mediabox, unit,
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
        s.observe("P2", (a[0] == 255) != (b[0] == 255), "SVG", wall.get("stroke-width"),
                  "PDF", stroke.get("width"), stroke.get("dashes"), "red PNG/PDF", a, b)


def main(names):
    failures = {}
    for name in names:
        source = (CASES / (name + ".arch")).read_bytes()
        s = Sheet(source)
        inspect(name, s)
        if s.issues:
            failures[name] = sorted(s.issues)
        s.doc.close()
    print("sources", len(names), "affected", len(failures), failures)


if __name__ == "__main__":
    main(sys.argv[1:] or sorted(p.stem for p in CASES.glob("*.arch")))
