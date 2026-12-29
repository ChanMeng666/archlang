// node --import tsx report/findings.mjs
import {cli} from './cli.mjs'
const room='room at (0,0) size 3000x3000'
const examples=[
 ['M1','site { ground -100 } '+room],
 ['M2','level 1 { height 2700 '+room+' }'],
 ['L2','wall id=w exterior thickness 200 height 2700 status new { (0,0) (4000,0) } window on w at center width 1200 head 2000 sill 800'],
 ['L3','height 0 '+room]
]
for(const [id,body] of examples) {
 const source='plan "P" { '+body+' }'
 const {status,out}=await cli(['describe','-','--json'],source)
 const {heights,windows,diagnostics}=JSON.parse(out)
 console.log(id,source,status,JSON.stringify({heights,windows,diagnostics:diagnostics.map(d=>[d.code,d.message])}))
 if(id==='M1'){
   const plan=await cli(['compile','-','-f','json','-o','-'],source)
   console.log('storey_height in Plan JSON',Object.hasOwn(JSON.parse(plan.out),'storey_height'))
 }
}

import {validateIntent} from '../dist/index.js'
for(const kind of ['door','window','opening']) {
 const line=kind+' at (2000,500) width 900'
 for (const change of [line,line+' wall w',line+' wall exterior',kind+' on w at center width 900']){
   const src='plan "P" { wall id=w exterior thickness 200 { (0,0) (4000,0) } '+change+' }'
   const r=await cli(['describe','-','--json'],src)
   console.log('M3',src,r.status,JSON.parse(r.out).diagnostics.map(d=>d.code))
 }
}
const facts={adjacency:{requiredEdges:{hall:['bathroom']},source:'hall to bath'}}
const single='room id=a at (0,0) size 3000x3000'
const two=single+' uses hall room id=b right-of a size 3000x3000 uses bath'
const walls=' walls from rooms exterior 200 partition 100 '
for(const [prefix,changes] of [
 [single,['door on a.top width 900','opening on a.top width 900','window on a.top width 900','door on a.top at center width 900','opening on a.top at center width 900']],
 [two,['','door between a and b','door between a and b width 900','door between a and b at center width 900']]
])for(const change of changes){
 const src='plan "P" { '+prefix+walls+change+' }'
 const r=await cli(['describe','-','--json'],src)
 console.log('M4',change,r.status,JSON.parse(r.out).diagnostics.map(d=>d.code),prefix===two&&!r.status?validateIntent(src,facts).violations.map(d=>d.code):'')
}

for(const use of ['living','dining','bedroom']){
 const source='plan "P" { site { street north } room id=a at (0,0) size 4000x4000 uses '+use+' walls from rooms exterior 200 partition 100 door on a.left at center width 900 swing outward }'
 const result=await cli(['lint','-','--json'],source)
 console.log('L5',use,result.status,JSON.parse(result.out).diagnostics.map(d=>d.code))
}

import {compile} from '../dist/index.js'
import {extractKnobs} from '../playground/src/knobs.ts'
const slider='plan "P" { grid 100 let D = 100 let N = 2 let W = 3000 room at (0,0) size W x 3000 }'
console.log('M7',compile(slider).diagnostics,extractKnobs(slider,compile(slider).ast).map(k=>[k.name,k.min,k.max,k.step]))
const wall='wall id=w exterior thickness 200 { (0,0) (4000,0) } '
for(const [id,body] of [
 ...[0,200,300,301,500].map(y=>['M6',wall+'door at (1000,'+y+') width 900 window at (3000,'+y+') width 900']),
 ['M6',room+' door at (6000,6000) width 900 window at (7500,7500) width 900'],
 ...['vertical','standard','high 300'].map(k=>['L6',wall+'door garage on w at center width 2400 lift '+k]),
 ...[-90,270,360,450,45].map(n=>['L7','furniture wc at (0,0) rotate '+n]),
 ...[-30,-33554433,33554432,33554433].map(n=>['L8','north '+n+' '+room])
]){
 const src='plan "P" { '+body+' }'
 const r=await cli(['describe','-','--json'],src)
 const d=JSON.parse(r.out)
 console.log(id,body,r.status,d.diagnostics.map(d=>d.code),d.furniture[0]?.rotate??d.doors[0]?.lift??'')
}
import {formatDiagnostic} from '../dist/index.js'
const badSize='plan "P" {\nroom id=a at (0,0) size 0x4000\n}'
console.log('L9',formatDiagnostic(badSize,compile(badSize).diagnostics[0]))
for(const name of ['wc','sofa']){
 const src='plan "P" { furniture '+name+' at (0,0) }'
 const r=await cli(['compile','-','-f','json','-o','-'],src)
 console.log('L10',src,r.status,r.status?r.err.slice(0,130):JSON.parse(r.out).furniture)
}
for(const s of ['\ufeffplan "P" { height 0 }','plan "房" { for i in 0..501 { let a = 1 / 0 } }']){
 const ds=compile(s).diagnostics
 const d=ds.find(d=>d.code==='E_DIAGNOSTIC_LIMIT')??ds[0]
 console.log('L11',d.code,d.span,'UTF-8 start',Buffer.byteLength(s.slice(0,d.span.start)))
}
