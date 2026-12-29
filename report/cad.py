"""Small ASCII DXF reader for this audit. All returned geometry is in page axes, mm."""
import math
import re
from collections import defaultdict


class Record:
    def __init__(self, kind):
        self.kind = kind
        self.tags = defaultdict(list)

    def get(self, code, default=None):
        return self.tags[code][0] if self.tags[code] else default

    def n(self, code, default=0):
        return float(self.get(code, default))

    def xy(self, code=10):
        return self.n(code), -self.n(code + 10)

    @property
    def label(self):
        return re.sub(r"\\U\+([0-9A-Fa-f]{4})", lambda m: chr(int(m[1], 16)), self.get(1, ""))

    def measure(self):
        a, b = self.xy(13), self.xy(14)
        t = math.radians(self.n(50))
        return abs((b[0]-a[0])*math.cos(t) - (b[1]-a[1])*math.sin(t))


class DXF:
    def __init__(self, data):
        lines = data.decode("ascii").splitlines()
        assert len(lines) % 2 == 0 and lines[-1] == "EOF"
        self.header, self.layers, self.blocks, self.model = {}, {}, {}, []
        section = block = None
        r = None
        for i in range(0, len(lines), 2):
            c, v = int(lines[i]), lines[i+1]
            if c == 0:
                r = Record(v)
                if v == "VPORT":
                    self.view = r
                if v == "ENDSEC":
                    section = None
                elif v == "ENDBLK":
                    block = None
                elif section == "ENTITIES":
                    self.model.append(r)
                elif block is not None:
                    block.append(r)
            elif c == 9 and section == "HEADER":
                self.header[v] = r = Record(v)
            else:
                r.tags[c].append(v)
                if c == 2 and r.kind == "SECTION":
                    section = v
                elif c == 2 and r.kind == "BLOCK":
                    self.blocks[v] = block = []
                elif c == 2 and r.kind == "LAYER":
                    self.layers[v] = r
        assert self.header["$INSUNITS"].n(70) == 4
        assert self.header["$MEASUREMENT"].n(70) == 1
        for ent in self.model + [e for group in self.blocks.values() for e in group]:
            assert ent.get(8) in self.layers, (ent.kind, ent.get(8))

    def find(self, kind=None, layer=None):
        return [e for e in self.model if (kind is None or e.kind == kind)
                and (layer is None or e.get(8) == layer)]

    def world(self):
        """Yield (record, point map, CAD angle) including the drawn dimension blocks."""
        for ent in self.model:
            if ent.kind not in ("INSERT", "DIMENSION"):
                yield ent, lambda p: p, 0
                continue
            dx, dy = ent.xy() if ent.kind == "INSERT" else (0, 0)
            turn = ent.n(50) if ent.kind == "INSERT" else 0
            t = math.radians(turn)
            co, si = math.cos(t), math.sin(t)
            def project(p, x=dx, y=dy, c=co, s=si):
                return x+c*p[0]+s*p[1], y-s*p[0]+c*p[1]
            for child in self.blocks[ent.get(2)]:
                yield child, project, turn

    def lines(self, layer):
        return [(f(e.xy()), f(e.xy(11))) for e, f, _ in self.world()
                if e.kind == "LINE" and e.get(8) == layer]

    def arcs(self, layer):
        for e, f, turn in self.world():
            if e.kind != "ARC" or e.get(8) != layer:
                continue
            center, radius = f(e.xy()), e.n(40)
            start, end = e.n(50)+turn, e.n(51)+turn
            points = [(center[0]+radius*math.cos(math.radians(a)),
                       center[1]-radius*math.sin(math.radians(a))) for a in (start, end)]
            yield center, radius, (end-start) % 360, points
