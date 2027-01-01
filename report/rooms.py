"""Each straight edge of each A-AREA room loop must lie on a drawn A-FLOR line. Usage: rooms.py <dump dir>"""
import sys, glob, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from readers import *; from check import Grid, strokes; from multiprocessing import Pool
def f(p):
    d=Dxf(p); L=[pts for e,pts,o in strokes(d) if e.layer=='A-FLOR' and e.kind=='LINE']
    loops=[]
    for e in d.model:
        if e.layer=='A-AREA' and e.kind=='LWPOLYLINE':
            xs=[float(v) for k,v in e.tags if k==10]; ys=[-float(v) for k,v in e.tags if k==20]; bl=any(k==42 and abs(float(v))>1e-9 for k,v in e.tags); q=list(zip(xs,ys)); loops.append((q,bl))
    flat=Grid(50); [flat.add(*l) for l in L]; n=b=0; ex=None
    for q,bl in loops:
        if bl: continue
        for a,c in zip(q,q[1:]+q[:1]):
            n+=1
            if max(flat.dist(a),flat.dist(c),flat.dist(((a[0]+c[0])/2,(a[1]+c[1])/2)))>.02: b+=1; ex=ex or (p,a,c)
    return n,b,ex
if __name__=='__main__':
    F=[x for x in glob.glob(sys.argv[1]+'/*.dxf') if '@' not in x or '@none' in x or '@own' in x]
    with Pool(4) as P: r=P.map(f,F,8)
    print(len(F),'files',sum(x[0] for x in r),'room edges; without an A-FLOR line',sum(x[1] for x in r),[x[2] for x in r if x[2]][:4])
