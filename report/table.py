"""python3 report/table.py <dir>... : per lint code, the pairs in which it fires on either side, and how many agree.
'strict' = the rule's count and its messages (position, side words and name order removed) are the same; 'count' = its number of findings is."""
import json,glob,sys,collections
codes=[l.strip() for l in open(sys.argv[1])]
base={}; rows=[]
for d in sys.argv[2:]:
    for f in sorted(glob.glob(d+'/*.jsonl')):
        for l in open(f):
            r=json.loads(l); k=(d,r['base'])
            if r['t']=='e': base[k]=collections.Counter(c.split('@')[0] for c in r['codes'])
            else: rows.append((k,r))
G={'turn':lambda t:t in('r90','r180','r270'),'mirror':lambda t:t in('mx','my','md'),'shift':lambda t:t.startswith('t('),'order':lambda t:t=='shuffle','wall':lambda t:t in('split','splitStatements','reverse'),'poly':lambda t:t=='poly','unit':lambda t:t in('m','ft')}
def g(t): return next(k for k,f in G.items() if f(t))
tot=collections.defaultdict(collections.Counter); fail=collections.defaultdict(list)
for k,r in rows:
    if 'err' in r or 'thrown' in r: continue
    diff=collections.Counter()
    for x in r.get('codes',[]): diff[x[2:].split('@')[0]]+=1
    msg={x[2:].split('@')[0] for x in r.get('lint',[])}
    for c in set(base[k])|set(diff):
        t=tot[c]; t['n']+=1; t['n_'+g(r['t'])]+=1
        if c in diff: t['bad']+=1; t['bad_'+g(r['t'])]+=1; fail[c].append((r['base'],r['t']))
        elif c in msg: t['msg']+=1
print('| Rule | Pairs | Same finding | Changed by |'); print('|---|---:|---:|---|')
for c in codes:
    t=tot[c]; print(f"| `{c}` | {t['n']} | {t['n']-t['bad']} | "+', '.join(f"{k} {t['bad_'+k]}/{t['n_'+k]}" for k in G if t['bad_'+k])+' |')
print('\nunder 30:',[ (c,tot[c]['n']) for c in codes if tot[c]['n']<30])
