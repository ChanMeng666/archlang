"""python3 report/totals.py <dir>... : plans, pairs, identical pairs and plans whose lint codes differ."""
import json,glob,sys
for d in sys.argv[1:]:
  b=set();p=s=0;cb=set()
  for f in glob.glob(d+'/*.jsonl'):
    for l in open(f):
      r=json.loads(l)
      if r['t']=='e': b.add(r['base']); continue
      p+=1; s+=bool(r.get('same'))
      if r.get('codes'): cb.add(r['base'])
      if r.get('err') or r.get('thrown'): print('  error',r['base'],r['t'],str(r.get('err') or r.get('thrown'))[:120])
  print(d.split('/')[-1],'plans',len(b),'pairs',p,'same',s,'plans with a changed finding',len(cb))
