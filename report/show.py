"""python3 report/show.py <file.arch>... : the lint codes and messages, circulation and score of each file."""
import json,subprocess,sys,os
root=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
cli=os.path.join(root,'dist','cli.js')
def run(*a): return json.loads(subprocess.run(['node',cli,*a,'--json'],capture_output=True,text=True).stdout)
for f in sys.argv[1:]:
    d=run('lint',f); print('==',f)
    for x in d['diagnostics']: print('  ',x['code'],x['message'][:230])
    c=run('describe',f).get('circulation')
    if c: print('   rooms',[(r['roomId'],r['walkDistanceMm'],r['bottleneckClearWidthMm']) for r in c['rooms']],'blocked',c.get('blocked'))
