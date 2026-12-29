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
