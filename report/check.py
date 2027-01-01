"""Measure every dumped page. Usage: python3 -B report/check.py <dir> [--ez] [name-prefix]
Every check compares two independent sources: written numbers (truth), DXF by our reader, DXF by ezdxf,
PDF by our interpreter, PDF by MuPDF. Prints one line per failing check, then a census."""
import collections, glob, json, math, os, re, sys, xml.etree.ElementTree as ET
from multiprocessing import Pool
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from readers import Dxf, Pdf, rec_text
ISO = dict(A4=(210, 297), A3=(297, 420), A2=(420, 594), A1=(594, 841), A0=(841, 1189))
MM = 25.4 / 72
KIND = dict(EXTR='A-WALL-EXTR')

def svg_facts(path):
    r = ET.parse(path).getroot(); ns = '{http://www.w3.org/2000/svg}'
    vb = [float(x) for x in r.get('viewBox').split()]; out = []
    for t in r.iter(ns + 'text'):
        sp = t.findall(ns + 'tspan'); rot = re.match(r'rotate\((\S+)', t.get('transform', ''))
        for e in sp or [t]:
            v = re.sub(' {2,}', ' ', e.text or '').strip(' ')
            x, y = float(e.get('x', t.get('x'))), float(e.get('y', t.get('y', 0)))
            out.append(dict(text=v, x=x, y=y, size=float(t.get('font-size')), anchor=t.get('text-anchor', 'start'), rot=float(rot[1]) if rot else 0.0, tspan=bool(sp)))
    return vb, out

def bez(q, t):
    a, b, c, d = q; u = 1 - t
    return tuple(u*u*u*a[i] + 3*u*u*t*b[i] + 3*u*t*t*c[i] + t*t*t*d[i] for i in (0, 1))

class Grid:
    """Collinear/curve cover lookup on sampled points."""
    def __init__(s, cell): s.c, s.g = cell, collections.defaultdict(list)
    def add(s, a, b):
        n = max(1, int(max(abs(a[0]-b[0]), abs(a[1]-b[1])) / s.c) + 1)
        seen = set()
        for i in range(n * 2 + 1):
            x, y = a[0] + (b[0]-a[0]) * i / (2*n), a[1] + (b[1]-a[1]) * i / (2*n); k = (math.floor(x/s.c), math.floor(y/s.c))
            if k not in seen: seen.add(k); s.g[k].append((a, b))
    def dist(s, p):
        k = (math.floor(p[0]/s.c), math.floor(p[1]/s.c)); best = 9e9
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                for a, b in s.g.get((k[0]+dx, k[1]+dy), ()):
                    vx, vy = b[0]-a[0], b[1]-a[1]; L = vx*vx + vy*vy
                    t = 0 if L == 0 else max(0, min(1, ((p[0]-a[0])*vx + (p[1]-a[1])*vy) / L))
                    best = min(best, math.hypot(a[0]+t*vx-p[0], a[1]+t*vy-p[1]))
        return best

def strokes(dxf):
    """Stroked DXF geometry on the page: polylines of points with their layer."""
    for e, (f, rot), owner in dxf.flat():
        if e.layer == 'A-AREA': continue
        if e.kind == 'LINE': yield e, [f(*e.pt(10)), f(*e.pt(11))], owner
        elif e.kind in ('ARC', 'CIRCLE'):
            c, r = e.pt(), e.num(40); a0, a1 = (0, 360) if e.kind == 'CIRCLE' else (e.num(50), e.num(51))
            if a1 <= a0: a1 += 360
            n = max(4, int((a1 - a0) / 3) + 1)
            yield e, [f(c[0] + r*math.cos(math.radians(a0 + (a1-a0)*i/n)), c[1] + r*math.sin(math.radians(a0 + (a1-a0)*i/n))) for i in range(n+1)], owner

def check(job):
    base, name, page, truth, ez = job; bad = []; stem = os.path.join(base, page['stem'])
    def B(k, msg): bad.append((k, page['stem'], msg))
    try:
        vb, svg = svg_facts(stem + '.svg'); dxf = Dxf(stem + '.dxf'); pdf = Pdf(stem + '.pdf')
    except Exception as x:
        return [('READ', page['stem'], repr(x))], {}
    n = collections.Counter(pages=1)
    # --- page count and paper
    if len(pdf.pages) != 1: B('PAGES', len(pdf.pages))
    src = open(os.path.join(base, name + '.arch')).read()
    m = re.search(r'^\s*paper\s+(A\d)(?:\s+(portrait|landscape))?', src, re.M); W, H = pdf.media[2], pdf.media[3]
    sc = next((r['text'] for r in svg if re.fullmatch(r'1\s?:\s?\d+', r['text'])), None)
    if m:
        n['paper'] += 1; w, h = ISO[m[1]]
        if m[2] != 'portrait': w, h = h, w
        over = abs(W*MM - w) > .01 or abs(H*MM - h) > .01
        if over and not ({'W_SCALE_OVERFLOW', 'W_DRAWING_OVERFLOW'} & set(page['codes'])) and not any('OVERFLOW' in c for c in page['codes']): B('PAPER', f'{W*MM:.2f}x{H*MM:.2f} for {m[0].strip()} codes {sorted(set(page["codes"]))}')
        if over and (W*MM < w - .01 or H*MM < h - .01): B('PAPER<', f'{W*MM:.2f}x{H*MM:.2f}')
    k = W / vb[2]                                   # pt per model mm, from page width over the SVG sheet
    reduced = any('W_PDF_SCALE_REDUCED' in d for d in page['pdfDiags'])
    sm = re.search(r'^\s*scale\s+1:(\d+)', src, re.M)
    if m and sm and not reduced and abs(1 / (k * MM) - int(sm[1])) > int(sm[1]) * 1e-4: B('SCALE', f'1:{1/(k*MM):.3f} written 1:{sm[1]}')
    if sc and m and not reduced and abs(1 / (k * MM) - int(sc.split(':')[1])) > .01: B('SCALEROW', f'{sc} drawn 1:{1/(k*MM):.3f}')
    # the page rectangle as drawn gives the working factor (six decimals in the file); above, the page size gave the true one
    bg = pdf.fills[0][0][0][0]; kd = math.dist(bg[1], bg[2]) / vb[2]; n['worst factor error ppm'] = 0
    if abs(kd / k - 1) > 1e-4: B('FACTOR', f'{kd/k-1:.2e}')
    k = kd; to = lambda p: (p[0] / k + vb[0], p[1] / k + vb[1])
    # --- text
    norm = lambda s: re.sub(' {2,}', ' ', s).strip(' ')
    pt = collections.Counter(norm(r['text']) for r in pdf.runs if norm(r['text'])); st = collections.Counter(t['text'] for t in svg if t['text'])
    warned = ''.join(page['pdfDiags'])
    if not page['pdfDiags']:
        if pdf.bad: B('NOTDEF', pdf.bad[:3])
    import unicodedata as U
    joined, want = (''.join(sorted(U.normalize('NFKC', ''.join(x).replace(' ', '')))) for x in ([norm(r['text']) for r in pdf.runs], [t['text'] for t in svg]))
    if joined != want and 'GLYPH' not in warned: B('PDFTEXT', f'missing {"".join((collections.Counter(want)-collections.Counter(joined)).elements())[:60]!r} extra {"".join((collections.Counter(joined)-collections.Counter(want)).elements())[:60]!r}')
    if any(not f['embedded'] for f in pdf.fonts.values()): B('FONT', 'not embedded')
    n['texts'] += len(svg)
    # anchors: group consecutive PDF runs that abut into one string, compare anchor point
    groups = []
    for r in pdf.runs:
        if groups and math.dist(groups[-1]['b'], r['a']) < .02 * r['em'] and abs(groups[-1]['em'] - r['em']) < 1e-6 and groups[-1]['rot'] == round(math.atan2(r['b'][1]-r['a'][1], r['b'][0]-r['a'][0]), 3): groups[-1]['text'] += r['text']; groups[-1]['b'] = r['b']
        else: groups.append(dict(r, rot=round(math.atan2(r['b'][1]-r['a'][1], r['b'][0]-r['a'][0]), 3)))
    pool = collections.defaultdict(list)
    for g in groups: pool[norm(g['text'])].append(g)
    for t in svg:
        if not t['text'] or t['text'] not in pool: continue
        best = None
        for g in pool[t['text']]:
            f = dict(start=0, middle=.5, end=1)[t['anchor']]; ax, ay = g['a'][0] + (g['b'][0]-g['a'][0])*f, g['a'][1] + (g['b'][1]-g['a'][1])*f; p = to((ax, ay))
            a = math.radians(t['rot']); dx, dy = p[0]-t['x'], p[1]-t['y']; along, across = (dx*math.cos(a)+dy*math.sin(a))/t['size'], (-dx*math.sin(a)+dy*math.cos(a))/t['size']
            c = (abs(along) + abs(across), along, across, math.degrees(g['rot']) - t['rot'], g['em'] / k / t['size'])
            if best is None or c < best: best = c
        n['placed'] += 1; n[f'baseline {best[2]:.2f} em below anchor'] += 1
        if abs(best[1]) > .03 or not .2 < best[2] < .67: B('TEXTPOS', f'{t["text"]!r} off {best[1]:.3f},{best[2]:.3f} em')
        if abs((best[3] + 180) % 360 - 180) > .1: B('TEXTROT', f'{t["text"]!r} {best[3]:.2f}')
        if abs(best[4] - 1) > .001: B('TEXTSIZE', f'{t["text"]!r} {best[4]:.4f}')
    dt = [(rec_text(e.get(1)), f(*e.pt(11)), e, rot) for e, (f, rot), o in dxf.flat() if e.kind == 'TEXT']
    clean = lambda s: norm(re.sub('[\U00010000-\U0010ffff]', '?', s)); dc = collections.Counter(clean(x[0]) for x in dt); sc2 = collections.Counter(clean(t['text']) for t in svg)
    if dc - sc2 and not any(x.startswith('Room areas') for x in (dc - sc2)): B('DXFTEXT+', list((dc - sc2).items())[:4])
    lost = sc2 - dc; chrome = {c for c in lost}
    page_lost = [c for c in lost]
    for t in svg:
        if t['text'] in lost: n['svg-only text'] += 1
    spool = collections.defaultdict(list)
    for t in svg: spool[clean(t['text'])].append(t)
    for v, p, e, rot in dt:
        c = [math.hypot(t['x']-p[0], t['y']-p[1]) for t in spool[clean(v)]]
        if c and min(c) > .02 and not v.startswith('Room areas'): B('DXFTEXTPOS', f'{v!r} {min(c):.3f} mm')
        if e.num(40) <= 0: B('DXFTEXTH', v)
    # --- dimensions, both files
    G = Grid(max(vb[2], vb[3]) / 60)
    ends = set()
    for (e, w, dash, col) in pdf.segs:
        q = [to(x) for x in e[1:]]
        if e[0] == 'L': G.add(*q)
        else:
            p = [bez(q, i / 24) for i in range(25)]
            for a, b in zip(p, p[1:]): G.add(a, b)
    tol = max(.06, 2e-6 / k * 1e3)
    dec = lambda s: float(s.replace(',', '.'))
    dims = list(dxf.dims()); n['dims'] += len(dims)
    for d in dims:
        s = d['shown'][0] if d['shown'] else None
        if s is not None and re.fullmatch(r'\d+(?:[.,]\d+)?', s):
            if abs(dec(s) - d['measure']) > .0051: B('DIM', f'shows {s} measures {d["measure"]:.4f}')
            if not re.fullmatch(r'\d+', s) and (d['over'] is None): B('DIMOVER', s)
        elif s is not None and re.fullmatch(r'[Rφ]\d+(?:[.,]\d+)?', s):
            if abs(dec(s[1:]) - d['measure']) > .0051: B('DIMR', f'{s} measures {d["measure"]:.4f}')
        elif s is not None and d['over'] != s and clean(d['over'] or '') != clean(s): B('DIMTEXT', f'{s!r} override {d["over"]!r}')
        hit = min((abs(math.dist(*l) - d['measure']) for l in d['lines']), default=9)
        if hit > .012: B('DIMLINE', f'{s} line off {hit:.4f}')
    # --- geometry both ways
    arcs = []; F = Grid(max(vb[2], vb[3]) / 60); layers = collections.Counter(); ext = [9e9, 9e9, -9e9, -9e9]
    for e, pts, o in strokes(dxf):
        layers[e.layer] += 1; n['strokes'] += 1
        if e.kind == 'LINE': F.add(*pts)
        else: arcs.append((pts, e.num(40)))
        for p in pts: ext = [min(ext[0], p[0]), min(ext[1], p[1]), max(ext[2], p[0]), max(ext[3], p[1])]
        if e.layer == 'A-FLOR' and e.kind != 'CIRCLE' or e.layer == 'A-FLOR': continue
        r = e.num(40) if e.kind in ('ARC', 'CIRCLE') else 0
        worst = max(G.dist(p) for p in pts + [((a[0]+b[0])/2, (a[1]+b[1])/2) for a, b in zip(pts, pts[1:])][:1])
        if worst > tol + 4e-4 * r + (r * (1 - math.cos(math.radians(1.6)))): B('DXF-not-PDF', f'{e.layer} {e.kind} {[tuple(round(v, 2) for v in p) for p in (pts[0], pts[-1])]} off {min(worst, 1e6):.2f}')
    txt = [t for t in svg]
    for (e, w, dash, col) in pdf.segs:
        q = [to(x) for x in e[1:]]; p = [q[0], q[1], ((q[0][0]+q[1][0])/2, (q[0][1]+q[1][1])/2)] if e[0] == 'L' else [bez(q, i / 6) for i in range(7)]
        worst = max(F.dist(x) for x in p); R = 0
        if e[0] == 'C' and worst > tol:
            # every sample on one true arc (centre from its chord polyline's ends and middle is not assumed: use the radius)
            for pts, r in arcs:
                A = Grid(max(vb[2], vb[3]) / 60); 
                if min(math.dist(x, p[0]) for x in pts) > r * .06 + tol or min(math.dist(x, p[-1]) for x in pts) > r * .06 + tol: continue
                for a, b in zip(pts, pts[1:]): A.add(a, b)
                w2 = max(A.dist(x) for x in p); 
                if w2 < worst: worst, R = w2, r
        if worst > tol + 8e-4 * R: n['PDF only stroke'] += 1; bad.append(('PDF-not-DXF', page['stem'], f'{e[0]} {[tuple(round(v, 1) for v in x) for x in (q[0], q[-1])]} w {w*MM:.3f}mm col {tuple(round(c,2) for c in col)}'))
    # --- layers
    for e, _, _ in dxf.flat():
        if e.layer not in dxf.layers: B('LAYER?', e.layer)
        if e.layer == '0': B('LAYER0', e.kind)
        if e.get(6) and e.get(6) not in dxf.ltypes: B('LTYPE?', e.get(6))
    # extents header
    if '$EXTMIN' not in dxf.header:  # an empty drawing (a component library) has no extents to state
        if dxf.model: B('NOEXTENTS', len(dxf.model))
        if ez: ez_checks(stem, dxf, pdf, dims, svg, B, n, warned)
        return bad, n
    h0, h1 = dxf.header['$EXTMIN'], dxf.header['$EXTMAX']; x0, y1 = h0.num(10), -h0.num(20); x1, y0 = h1.num(10), -h1.num(20)
    if ext[0] < x0 - .01 or ext[1] < y0 - .01 or ext[2] > x1 + .01 or ext[3] > y1 + .01: B('EXTENTS', f'{ext} vs {(x0, y0, x1, y1)}')
    # ink off the page
    for g in groups:
        for p in (g['a'], g['b']):
            if not (-.5 <= p[0] <= W + .5 and -.5 <= p[1] <= H + .5): B('OFFPAGE', f'{g["text"]!r} at {p[0]:.1f},{p[1]:.1f} of {W:.0f}x{H:.0f} {[c for c in set(page["codes"]) if "OVER" in c]}'); break
    # --- pens on paper
    if truth is not None: truth_checks(truth, dxf, pdf, dims, to, k, B, n)
    if ez: ez_checks(stem, dxf, pdf, dims, svg, B, n, warned)
    return bad, n

def truth_checks(T, dxf, pdf, dims, to, k, B, n):
    if T['scale'] and T['paper'] and abs(k * MM * T['scale'] - 1) > 1e-4: B('T-SCALE', f'{1/(k*MM):.3f} for 1:{T["scale"]}')
    for d in T['dims']:
        n['truth dims'] += 1; ang = math.degrees(math.atan2(-(d['b'][1]-d['a'][1]), d['b'][0]-d['a'][0])) % 360
        c = [x for x in dims if abs(x['measure'] - d['len']) < .006 and abs((x['angle'] - ang + 90) % 180 - 90) < .01]
        if not c: B('T-DIM', d); continue
        want = d['text']; shown = {y for x in c for y in x['shown']}
        if want is not None and re.sub('[\U00010000-\U0010ffff]', '?', want) not in shown: B('T-DIMTEXT', f'{want!r} in {shown}')
        # the PDF line: on the left normal (page axes, y down) at the written offset
        L = d['len']; u = ((d['b'][0]-d['a'][0])/L, (d['b'][1]-d['a'][1])/L); nn = (-u[1], u[0]); ok = False
        for side in (1,):
            a = (d['a'][0] + nn[0]*d['off']*side, d['a'][1] + nn[1]*d['off']*side); b = (d['b'][0] + nn[0]*d['off']*side, d['b'][1] + nn[1]*d['off']*side)
            for (e, w, dash, col) in pdf.segs:
                if e[0] != 'L': continue
                p, q = to(e[1]), to(e[2])
                if min(math.dist(p, a) + math.dist(q, b), math.dist(p, b) + math.dist(q, a)) < .05 + 4e-6 / k * 100: ok = True; break
        if not ok: B('T-PDFDIM', d)
    for key, pre in (('doors', 'DOOR-'), ('windows', 'WINDOW-')):
        ins = [(e.get(2), e.pt()) for e in dxf.model if e.kind == 'INSERT' and e.get(2).startswith(pre)]
        for d in T[key]:
            n['truth ' + key] += 1; c = [i for i in ins if math.hypot(i[1][0]-d['x'], -i[1][1]-d['y']) < .01]
            if not c: B('T-' + pre, f'{d} in {ins}'); continue
            m = re.search(r'-([\dP]+)(?:-\d+)?$', c[0][0])
            if abs(float(re.match(r'\d+(?:P\d+)?', m[1])[0].replace('P', '.')) - d['w']) > .5: B('T-W', f'{d} {c[0][0]}')
            if key == 'doors' and d['k'] == 'hinged':
                a = [e for e in dxf.blocks[c[0][0]] if e.kind == 'ARC']
                if not a or abs(a[0].num(40) - d['w']) > .006 or abs((a[0].num(51) - a[0].num(50)) % 360 - 90) > .01: B('T-SWING', f'{d} {[x.tags for x in a]}')
    if T.get('arc'):
        A = T['arc']; rs = sorted({round(e.num(40), 3) for e, _, _ in dxf.flat() if e.kind == 'ARC' and 'WALL' in e.layer})
        if rs and rs != [A['R'] - A['t']/2, A['R'] + A['t']/2]: B('T-ARC', f'{rs} for {A}')
        n['truth arcs'] += 1

def ez_checks(stem, dxf, pdf, dims, svg, B, n, warned):
    import ezdxf, warnings; warnings.simplefilter('ignore'); import fitz
    from ezdxf.lldxf.encoding import decode_dxf_unicode
    doc = ezdxf.readfile(stem + '.dxf'); aud = doc.audit(); n['ez'] += 1
    for x in aud.errors + aud.fixes: B('EZ-AUDIT', x.message)
    if doc.header['$INSUNITS'] != 4: B('UNITS', '')
    ms = doc.modelspace(); a = [round(d.get_measurement(), 3) for d in ms.query('DIMENSION')]; b = [round(d['measure'], 3) for d in dims]
    if any(abs(x - y) > .0021 for x, y in zip(a, b)) or len(a) != len(b): B('EZ-DIM', f'{[(x, y) for x, y in zip(a, b) if abs(x-y) > .0021][:3]}')
    et = collections.Counter(re.sub(' {2,}', ' ', decode_dxf_unicode(e.plain_text())).strip() for s in [ms] + [q for q in doc.blocks if q.name not in ('*Model_Space', '*Paper_Space')] for e in s.query('TEXT'))
    mt = collections.Counter(re.sub(' {2,}', ' ', rec_text(e.get(1))).strip() for s in [dxf.model] + list(dxf.blocks.values()) for e in s if e.kind == 'TEXT')
    if et != mt: B('EZ-TEXT', f'{list((et-mt).items())[:3]} / {list((mt-et).items())[:3]}')
    for h in list(ms.query('HATCH')):
        if not h.paths.paths: B('EZ-HATCH', 'no boundary')
    d = fitz.open(stem + '.pdf'); p = d[0]
    if len(d) != 1: B('MU-PAGES', len(d))
    if abs(p.rect.width - pdf.media[2]) > .01: B('MU-SIZE', p.rect)
    words = ''.join(sorted(''.join(c for c in p.get_text(clip=fitz.INFINITE_RECT()) if not c.isspace()))); ours = ''.join(sorted(''.join(c for r in pdf.runs for c in r['text'] if not c.isspace())))
    if words != ours and 'GLYPH' not in warned: B('MU-TEXT', f'{"".join((collections.Counter(ours)-collections.Counter(words)).elements())[:40]!r} {"".join((collections.Counter(words)-collections.Counter(ours)).elements())[:40]!r}')
    if fitz.TOOLS.mupdf_warnings(): B('MU-WARN', fitz.TOOLS.mupdf_warnings()[:80]); fitz.TOOLS.reset_mupdf_warnings()

if __name__ == '__main__':
    base = sys.argv[1]; ez = '--ez' in sys.argv; pre = next((a for a in sys.argv[2:] if a[:2] != '--'), '')
    jobs = [(base, r['name'], p, r.get('truth'), ez) for f in sorted(glob.glob(base + '/index.*.json')) for r in json.load(open(f)) if r['name'].startswith(pre) for p in r['pages']]
    tot = collections.Counter(); kinds = collections.defaultdict(list)
    with Pool(4) as P:
        for bad, c in P.imap_unordered(check, jobs, 8):
            tot.update(c)
            for k, s, m in bad: kinds[k].append((s, m))
    print(dict(tot))
    for k in sorted(kinds, key=lambda k: -len(kinds[k])):
        v = kinds[k]; print(f'== {k}: {len(v)} on {len({s for s, _ in v})} pages'); [print('   ', s, str(m)[:260]) for s, m in sorted(v, key=lambda x: str(x))[::max(1, len(v)//6)][:6]]
