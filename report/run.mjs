import {solids} from './solids.mjs'
import {turns} from './turns.mjs'
import {topology} from './topology.mjs'
const pick=process.argv[2]
const seen=new Set(), counts={}
let failed=0
function test(name,src,check){
  if(pick && name!==pick) return
  if(seen.has(src)) throw Error('duplicate source '+name)
  seen.add(src)
  if(process.argv.includes('--source')){process.stdout.write(src);return}
  const [issues,details]=check(src)
  if(issues.length) failed++
  for(const id of new Set(issues)) counts[id]=(counts[id]??0)+1
  if(pick||issues.length) console.log(name,JSON.stringify(details))
}
topology(test)
turns(test)
solids(test)
if(!seen.size) throw Error('Unknown case '+pick)
if(!process.argv.includes('--source')) console.log(JSON.stringify({plans:seen.size,failed,counts}))
