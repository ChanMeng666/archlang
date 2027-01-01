import json,sys,glob,collections
rows=[json.loads(l) for f in sorted(glob.glob(sys.argv[1]+'/*.jsonl')) for l in open(f) if l.strip()]
pairs=[r for r in rows if r['t']!='e']
print(len([r for r in rows if r['t']=='e']),'bases',len(pairs),'pairs',sum('same' in r for r in pairs),'same')
ag=collections.defaultdict(list)
for r in pairs:
    for k in ('err','thrown'):
        if k in r: ag[(k,(r[k] if isinstance(r[k],str) else r[k][0])[:45])].append(r)
    for k in ('codes','lint'):
        cs={c.split()[1].split('@')[0] for c in r.get(k,[])}
        if k=='lint': cs-={c.split()[1].split('@')[0] for c in r.get('codes',[])}
        for c in cs: ag[(k,c)].append(r)
    for c in {x.split(':')[0] for x in r.get('score',[])}: ag[('score',c)].append(r)
    import re
    for c in {re.sub(r'\[[^\]]*\]','[]',x.split(': ')[0]) for x in r.get('desc',[])}: ag[('desc',c)].append(r)
for k,v in sorted(ag.items()):
    t=collections.Counter(r['t'] for r in v)
    print(k,len(v),len({r['base'] for r in v}),dict(t), v[0]['base'])
