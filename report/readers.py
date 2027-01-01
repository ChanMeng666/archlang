"""Two readers written for this audit, no exporter code and no third-party module:
   Dxf  group-code reader, explodes INSERT and DIMENSION blocks, page axes (y down), model mm.
   Pdf  object/stream/content interpreter: page tree, CTM, paths, pens, glyph text through ToUnicode."""
import math, re, zlib

def rec_text(s, mtext=False):
    s = re.sub(r'\\U\+([0-9A-Fa-f]{4})', lambda m: '\0B' if m[1].upper() == '005C' else chr(int(m[1], 16)), s)
    if mtext:
        s = s.replace('\0B', '\\')
        s = re.sub(r'\\([\\{}])|\{\}', lambda m: m[1] or '', s)
    s = s.replace('\0B', '\\')
    return s.replace('%%%', '%').replace('^ ', '^')

class Ent:
    __slots__ = ('kind', 'tags')
    def __init__(s, kind): s.kind, s.tags = kind, []
    def get(s, c, d=None): return next((v for k, v in s.tags if k == c), d)
    def num(s, c, d=0.0): return float(s.get(c, d))
    def all(s, c): return [v for k, v in s.tags if k == c]
    def pt(s, c=10): return s.num(c), s.num(c + 10)
    @property
    def layer(s): return s.get(8)

class Dxf:
    def __init__(s, path):
        t = open(path, 'rb').read().decode('ascii').split('\n')
        if t[-1] == '': t.pop()
        assert len(t) % 2 == 0 and t[-1] == 'EOF'
        s.header, s.layers, s.blocks, s.model, s.ltypes = {}, {}, {}, [], {}
        sec = blk = cur = None
        for i in range(0, len(t), 2):
            c, v = int(t[i]), t[i + 1]
            if c == 0:
                cur = Ent(v)
                if v == 'ENDSEC': sec = None
                elif v == 'ENDBLK': blk = None
                elif v == 'BLOCK': s._b = cur
                elif sec == 'ENTITIES': s.model.append(cur)
                elif blk is not None: blk.append(cur)
                elif v == 'LAYER' and sec == 'TABLES': s.layers[len(s.layers)] = cur
                elif v == 'LTYPE' and sec == 'TABLES': s.ltypes[len(s.ltypes)] = cur
            elif c == 9 and sec == 'HEADER': cur = s.header[v] = Ent(v)
            else:
                cur.tags.append((c, v))
                if c == 2 and cur.kind == 'SECTION': sec = v
                elif c == 2 and cur.kind == 'BLOCK': s.blocks[v] = blk = []
        s.layers = {e.get(2): e for e in s.layers.values() if e.get(2)}
        s.ltypes = {e.get(2): e for e in s.ltypes.values() if e.get(2)}
    def flat(s):
        """(entity, place) with place(x, y) -> page point and turn in degrees, blocks exploded; the owning INSERT/DIMENSION third."""
        idt = (lambda x, y: (x, -y), 0.0)
        for e in s.model:
            if e.kind == 'INSERT':
                a = math.radians(e.num(50)); c, n = math.cos(a), math.sin(a); ox, oy = e.pt()
                f = lambda x, y, c=c, n=n, ox=ox, oy=oy: (ox + x * c - y * n, -(oy + x * n + y * c))
                for k in s.blocks[e.get(2)]: yield k, (f, e.num(50)), e
                yield e, idt, None
            elif e.kind == 'DIMENSION':
                for k in s.blocks[e.get(2)]: yield k, idt, e
                yield e, idt, None
            else: yield e, idt, None
    def dims(s):
        for e in s.model:
            if e.kind != 'DIMENSION': continue
            a, b = e.pt(13), e.pt(14); t = math.radians(e.num(50))
            m = abs((b[0] - a[0]) * math.cos(t) + (b[1] - a[1]) * math.sin(t))
            body = s.blocks[e.get(2)]
            txt = [rec_text(k.get(1, '')) for k in body if k.kind == 'TEXT']
            lines = [(k.pt(10), k.pt(11)) for k in body if k.kind == 'LINE']
            over = e.get(1)
            yield dict(measure=m, shown=txt, over=None if over is None else rec_text(over, True), lines=lines, angle=e.num(50), ent=e, layer=e.layer)

class Pdf:
    def __init__(s, path):
        s.raw = d = open(path, 'rb').read(); s.obj = {}
        for m in re.finditer(rb'(?:^|\n)(\d+) 0 obj\n(.*?)\nendobj', d, re.S): s.obj[int(m[1])] = m[2]
        s.pages = [v for v in s.obj.values() if re.search(rb'/Type /Page\b(?!s)', v)]
        p = s.pages[0]
        s.media = [float(x) for x in re.search(rb'/MediaBox \[([^\]]*)\]', p)[1].split()]
        res = s.obj[int(re.search(rb'/Resources (\d+) 0 R', p)[1])]
        s.fonts = {k.decode(): s._font(int(r)) for k, r in re.findall(rb'/(F\d+) (\d+) 0 R', res)}
        s.patterns = {k.decode(): int(r) for k, r in re.findall(rb'/(P\d+) (\d+) 0 R', res)}
        s.segs, s.fills, s.runs, s.curves = [], [], [], []
        s._run(s.stream(int(re.search(rb'/Contents (\d+) 0 R', p)[1])))
    def stream(s, n):
        b = s.obj[n]; h, t = b.split(b'stream\n', 1); t = t[:int(re.search(rb'/Length (\d+)', h)[1])]
        return zlib.decompress(t) if b'FlateDecode' in h else t
    def _font(s, n):
        o = s.obj[n]; cmap = {}
        m = re.search(rb'/ToUnicode (\d+) 0 R', o)
        for a, b, arr in re.findall(rb'<(\w+)> <(\w+)> \[([^\]]*)\]', s.stream(int(m[1]))):
            for i, h in enumerate(re.findall(rb'<([0-9a-fA-F ]*)>', arr)):
                cmap[int(a, 16) + i] = bytes.fromhex(h.decode().replace(' ', '')).decode('utf-16-be', 'replace')
        desc = s.obj[int(re.search(rb'/DescendantFonts \[(\d+) 0 R', o)[1])]
        w = {}; wt = re.search(rb'/W \[(.*)\]', desc, re.S)
        if wt:
            for a, arr in re.findall(rb'(\d+) \[([^\]]*)\]', wt[1]):
                for i, v in enumerate(arr.split()): w[int(a) + i] = float(v)
        embedded = re.search(rb'/FontFile[23]? ', s.obj[int(re.search(rb'/FontDescriptor (\d+) 0 R', desc)[1])]) is not None
        return dict(cmap=cmap, w=w, embedded=embedded)
    def _run(s, data):
        mul = lambda a, b: (a[0]*b[0]+a[1]*b[2], a[0]*b[1]+a[1]*b[3], a[2]*b[0]+a[3]*b[2], a[2]*b[1]+a[3]*b[3], a[4]*b[0]+a[5]*b[2]+b[4], a[4]*b[1]+a[5]*b[3]+b[5])
        ap = lambda m, x, y: (m[0]*x+m[2]*y+m[4], m[1]*x+m[3]*y+m[5])
        H = s.media[3]; gs = dict(ctm=(1,0,0,1,0,0), w=1.0, dash=(), f=None, s=None); stack = []; st = []; subs = []; cur = None
        font = size = None; tm = None; s.bad = []; pend = False
        for m in re.finditer(rb'\[((?:<[0-9a-fA-F]*>|[^\]<])*)\]|<([0-9a-fA-F]*)>|/([\w.-]+)|(-?\d*\.?\d+(?:e-?\d+)?)|([A-Za-z\'"*]+\*?)', data):
            if m[4]: st.append(float(m[4])); continue
            if m[1] is not None: st.append(m[1]); continue
            if m[3]: st.append(m[3].decode()); continue
            if m[2] is not None: st.append(m[0]); continue
            o = m[5].decode()
            if o == 'q': stack.append(dict(gs))
            elif o == 'Q': gs = stack.pop()
            elif o == 'cm': gs['ctm'] = mul(st[-6:], gs['ctm'])
            elif o == 'w': gs['w'] = st[-1]
            elif o == 'd': gs['dash'] = tuple(float(x) for x in st[-2].split())
            elif o == 'm': cur = ap(gs['ctm'], *st[-2:]); subs.append([cur, [], False])
            elif o == 'l': p = ap(gs['ctm'], *st[-2:]); subs[-1][1].append(('L', cur, p)); cur = p
            elif o == 'c':
                q = [ap(gs['ctm'], *st[-6+i:][:2]) for i in (0, 2, 4)]; subs[-1][1].append(('C', cur, *q)); cur = q[2]
            elif o == 're':
                x, y, w, h = st[-4:]; c = [ap(gs['ctm'], *z) for z in ((x,y),(x+w,y),(x+w,y+h),(x,y+h))]
                subs.append([c[0], [('L', c[i], c[(i+1) % 4]) for i in range(4)], True]); cur = c[0]
            elif o == 'h':
                if cur != subs[-1][0]: subs[-1][1].append(('L', cur, subs[-1][0]))
                cur = subs[-1][0]; subs[-1][2] = True
            elif o in ('S', 's', 'f', 'f*', 'B', 'B*', 'b', 'n'):
                k = math.sqrt(abs(gs['ctm'][0]*gs['ctm'][3]-gs['ctm'][1]*gs['ctm'][2]))
                flip = lambda p: (p[0], H - p[1])
                es = [(e[0], *map(flip, e[1:])) for sb in subs for e in sb[1]]
                if o in ('S', 's', 'B', 'B*', 'b'):
                    for e in es: s.segs.append((e, gs['w'] * k, tuple(d * k for d in gs['dash']), gs['s']))
                if o in ('f', 'f*', 'B', 'B*', 'b'): s.fills.append(([[ (e[0], *map(flip, e[1:])) for e in sb[1]] for sb in subs], gs['f']))
                subs = []
            elif o in ('W',): pass
            elif o == 'scn': gs['f'] = tuple(st)
            elif o == 'SCN': gs['s'] = tuple(st)
            elif o == 'BT': tm = (1,0,0,1,0,0)
            elif o == 'Tm': tm = tuple(st[-6:])
            elif o == 'Td': tm = mul((1,0,0,1,*st[-2:]), tm)
            elif o == 'Tf': font, size = s.fonts[st[-2]], st[-1]
            elif o in ('TJ', 'Tj'):
                out, adv = '', 0.0
                for a in re.finditer(rb'<([0-9a-fA-F]*)>|(-?\d*\.?\d+)', st[-1]):
                    if a[2]: adv -= float(a[2]); continue
                    for i in range(0, len(a[1]), 4):
                        g = int(a[1][i:i+4], 16); out += font['cmap'].get(g, '\ufffd'); adv += font['w'].get(g, 1000)
                        if g == 0: s.bad.append(out)
                M = mul(tm, gs['ctm']); a = ap(M, 0, 0); b = ap(M, adv / 1000 * size, 0); up = ap(M, 0, size)
                s.runs.append(dict(text=out, a=(a[0], H - a[1]), b=(b[0], H - b[1]), em=math.hypot(up[0]-a[0], up[1]-a[1]), fill=gs['f'], cjk=False))
            st = []
