"""List each DXF hatch's line families (angle, pitch) beside the SVG tile it should match. Usage: hatches.py <probes out>"""
import glob, math, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from readers import Dxf
for f in sorted(glob.glob(sys.argv[1] + '/hatch/*.dxf')):
    tile = re.search(r'<pattern [^>]*>', open(f[:-3] + 'svg').read())[0]
    for e in Dxf(f).model:
        if e.kind == 'HATCH' and e.get(2) != 'SOLID':
            fam = [(float(a), round(math.hypot(float(x), float(y)), 1)) for a, x, y in zip(e.all(53), e.all(45), e.all(46))]
            print(os.path.basename(f)[:-4], e.get(2), fam[:4], ' '.join(re.findall(r'(?:width|height|patternTransform)="[^"]*"', tile)))
