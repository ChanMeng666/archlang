from pathlib import Path
import subprocess as sp, re, collections, json,sys
base='2a1f0a0b4'
files=sp.check_output(['git','diff','--name-only',base,'63b704872','--','test']).decode().splitlines()
read=lambda tag,f: sp.check_output(['git','show',tag+':'+f]).decode() if tag else Path(f).read_text()
tags=['63b704872',None] if '--current' in sys.argv else ['63b704872']
before={}
for f in files:
 if not f.endswith('.ts') or 'keep-byte-identity' in f: continue
 for i,l in enumerate(read(base,f).splitlines(),1):
  if '//' in l and 'RM9.299' in l and 'redrawn' in l:
   before[(f,i)]=l.split('//',1)[1].strip()
for tag in tags:
 missing=[]
 for f in sorted(set(f for f,i in before)):
  lines=read(tag,f).splitlines()
  comments=[l.split('//',1)[1].strip() for l in lines if '//' in l]
  for (q,i),reason in before.items():
   if q!=f:continue
   found=next((j for j,c in enumerate(comments) if c.endswith(reason)),None)
   if found is None: missing.append((f,i,reason[:55]))
   else: comments.pop(found)
 print(tag or 'current',len(before),'original historical comments;',len(missing),'missing',len(set(row[0] for row in missing)),'files')
 for f,i,msg in missing[:3]:print(f,i,msg)
 doc=read(tag,'docs/furniture.md')
 row=next(l for l in doc.splitlines() if l.startswith('| `fridge`'))
 valid=bool(re.search('vertical (?:door )?(?:seam|split)',row,re.I) and 'side-by-side' in row)
 print('vertical door seam in double-door docs',valid)
 if tag is None:
  assert valid and not missing
  old=read(base,'test/keep-byte-identity-baseline.ts').split(' * Taken: ')[1].split('\n */')[0]
  assert ' * Earlier: '+old in read(tag,'test/keep-byte-identity-baseline.ts')
  assert read(base,'test/fixture-byte-identity.test.ts').split('  it("fridge"')[0]==read(tag,'test/fixture-byte-identity.test.ts').split('  it("fridge"')[0]
  print('Earlier chain and group 1 preserved')
