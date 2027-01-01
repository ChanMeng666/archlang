#!/usr/bin/env python3
"""Rerun every reported problem from an empty directory: `python3 -B report/findings.py`.
Needs `npm run build`, pdftocairo (poppler) and Pillow + numpy for the two raster checks."""
import os, re, subprocess, sys, tempfile
import numpy as np
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from readers import Dxf, Pdf, rec_text
CLI = ['node', os.path.join(HERE, '..', 'dist', 'cli.js')]
D = tempfile.mkdtemp(prefix='hunt58-'); os.chdir(D); print('directory', D)

def build(name, src):
    open(name + '.arch', 'w').write(src)
    for f in ('svg', 'dxf', 'pdf', 'png'):
        r = subprocess.run(CLI + ['compile', name + '.arch', '-f', f, '-o', f'{name}.{f}', '--json'] + (['--width', '2000'] if f == 'png' else []), capture_output=True, text=True, timeout=120)
        codes = re.findall(r'"code": ?"(\w+)"', r.stdout)
        print(f'  compile {name}.arch -f {f}: exit {r.returncode}, diagnostics {codes}')
    subprocess.run(['pdftocairo', '-png', '-singlefile', '-scale-to-x', '2000', '-scale-to-y', '-1', name + '.pdf', name + '.pdf-page'], check=True, timeout=60)
rgb = lambda c: None if c is None else tuple(round(v * 255) for v in c)

print('\nF1  CSS colours that are not hex or one of the basic names')
THEME = '''plan "T" {
  theme { wallStroke: "%s" roomFill: "%s" roomLabel: "%s" }
  room at (0,0) size 4000x3000 label "Hall"
  walls from rooms exterior 200 partition 100
}
'''
for name, c in (('functions', ('rgb(200,0,0)', 'hsl(0 100% 40%)', 'rgb(0,0,200)')), ('hex', ('#c80000', '#cc0000', '#0000c8'))):
    build(name, THEME % c)
    png = Image.open(name + '.png').convert('RGB'); pdf = Image.open(name + '.pdf-page.png').convert('RGB')
    p = Pdf(name + '.pdf'); hall = next(r for r in p.runs if r['text'] == 'Hall')
    # a floor pixel: a quarter of the way across the room, clear of the text
    at = lambda im: im.getpixel((int(im.width * .35), int(im.height * .35)))
    print(f'  {name}: floor pixel PNG {at(png)}  PDF {at(pdf)};  "Hall" ink in the PDF {rgb(hall["fill"])};  stroke inks in the PDF {sorted({str(rgb(c)) for _, _, _, c in p.segs})}')

print('\nF2  PDF text sits below where the SVG and PNG draw it')
build('text', '''plan "T" {
  paper A4
  scale 1:50
  room at (0,0) size 4000x3000
  dim (4000,0)->(0,0) offset 600 text "约四米"
  dim (4000,0)->(0,0) offset 1100 text "4000"
}
''')
svg = open('text.svg').read(); vb = [float(v) for v in re.search(r'viewBox="([^"]+)"', svg)[1].split()]
for word, line in (('约四米', -600), ('4000', -1100)):
    for kind, file in (('PNG', 'text.png'), ('PDF', 'text.pdf-page.png')):
        im = Image.open(file).convert('RGB'); k = im.width / vb[2]; a = np.asarray(im).astype(int)
        y0, y1, x0, x1 = [round(v) for v in ((line - 230 - vb[1]) * k, (line + 60 - vb[1]) * k, (1700 - vb[0]) * k, (2300 - vb[0]) * k)]
        ink = (a[y0:y1, x0:x1, 2] - a[y0:y1, x0:x1, 0] > 60).sum(1); full = [i for i, v in enumerate(ink) if v > .9 * (x1 - x0)]
        rows = [i for i, v in enumerate(ink) if v and i < full[0]]; clear = full[0] - rows[-1] - 1
        print(f'  {word} {kind}: ink top {(y0 + rows[0]) / k + vb[1]:.0f}, bottom {(y0 + rows[-1] + 1) / k + vb[1]:.0f}, dimension line at {line}; clear rows between number and line {clear} ({clear / k / 50:.2f} mm on paper)')
p = Pdf('text.pdf')
for r in p.runs:
    if r['text'] in ('约四米', '4000'): print('  PDF run', r['text'], 'em', round(r['em'], 3), 'pt, baseline at', [round(v, 3) for v in r['a']])

print('\nF3  the north arrow, scale bar and title block are not in the DXF')
build('sheet', '''plan "T" {
  title { project "Annex" drawn_by "AB" date "2027-01-01" }
  paper A4
  scale 1:50
  north up
  room at (0,0) size 4000x3000 label "Hall"
}
''')
dx = Dxf('sheet.dxf')
print('  DXF text', [rec_text(e.get(1)) for e, _, _ in dx.flat() if e.kind == 'TEXT'], ' entities', [e.kind + ' ' + e.layer for e in dx.model])
print('  PDF text', [r['text'] for r in Pdf('sheet.pdf').runs])

print('\nU1  DXF dashes are fixed in the model, the SVG and PDF dashes are fixed on paper')
for s in (50, 500):
    build(f'dash{s}', f'''plan "T" {{
  paper A4
  scale 1:{s}
  wall partition thickness 300 status demolish {{ (0,0) (8000,0) }}
}}
''')
    dx = Dxf(f'dash{s}.dxf'); d = re.search(r'stroke-dasharray="([^"]*)"', open(f'dash{s}.svg').read())[1].split(); raw = open(f'dash{s}.dxf').read()
    lt = re.search(r'\n2\nDASHED\n.*?\n49\n(\S+)\n.*?\n49\n(\S+)\n', re.sub(r'\n +', '\n', raw), re.S)
    print(f'  1:{s}: SVG dash/gap on paper {[round(float(v) / s, 2) for v in d]} mm;  DXF {[round(abs(float(v)) / s, 2) for v in lt.groups()]} mm;  $LTSCALE written: {"$LTSCALE" in raw}')
