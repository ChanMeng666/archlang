import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {describe} from "@chanmeng666/archlang";
import {adaptPlan,buildMesh,drawView} from "../packages/archlang-3d/src/index.ts";
import {bounds,hits,measure,round,span,vertices,vertical,volume} from "./mesh.mjs";

const read=name=>readFileSync(new URL(name+".arch",import.meta.url),"utf8");
const seed=39;
let state=seed;
const pick=n=>((state=(Math.imul(state,1664525)+1013904223)>>>0)%n);
const totals={seed,plans:0,affected:0,shells:0,triangles:0,flat:0,badEdges:0,nonpositive:0};
const cases=[];
function test(name,src,check) {cases.push({name,src,check});}
function run({name,src,check}) {
  const d=describe(src), r=adaptPlan(src);
  if(!r.ok) throw Error(name+" "+r.refusal.message);
  const mesh=buildMesh(r.scene), nodes=mesh.nodes;
  const node=(kind,id,part,level)=> {
    const n=nodes.find(n=>n.kind===kind&&(!id||n.id===id)&&n.part===part&&(level==null||n.level===level));
    assert(n,[name,kind,id,part,level].join(" "));
    return n;
  };
  const issues=new Set();
  const flag=(id,failed)=>{if(failed) issues.add(id);};
  const say=(...args)=>console.log(name,...args.map(a=>typeof a==="string"?a:JSON.stringify(a)));
  for(const n of nodes) n.shells.forEach((s,i)=>{
    const m=measure(s);
    totals.shells++;
    for(const k of ["triangles","flat","badEdges","nonpositive"]) totals[k]+=m[k];
    if(m.flat||m.badEdges||m.nonpositive) say("inspect",n.key,i,m);
  });
  const section=()=>{
    const v=drawView(src,{kind:"section"});
    if(!v.ok) throw Error(name+" "+v.refusal.message);
    return v.svg;
  };
  check({d,r,mesh,nodes,node,flag,say,section});
  if(issues.size){totals.affected++;say("confirmed",[...issues]);}
  totals.plans++;
}
for (const curved of [true,false]) {
  const src=curved?read("arc"):read("arc").replace("arc (4000,0) radius 2000 cw","(4000,0)");
  test(curved?"arc":"straight",src,({d,node,flag,say,section})=>{
    const f=node("window","a","frame");
    const shellPoints=f.shells.flatMap(vertices);
    const range=span(shellPoints.map(([x,,z])=>curved?Math.hypot(x/1000-2000,z/1000):z/1000)).map(round);
    say("width",d.windows[0].width,curved?"radius":"depth",range,"frame Y",bounds(f)[1]);
    say("frame at x=2000 Y=925",hits(f,2,2000,925),"section",section().match(/class="cut-secondary" d="([^"]+)/)?.[1]);
    const centre=curved?2000:0;
    flag("W1",range[0]<centre-20.002||range[1]>centre+20.002);
  });
}

// Run all cases or a list of exact names.
const filter=process.argv.slice(2);
const selected=cases.filter(c=>!filter.length||filter.includes(c.name));
assert(selected.length&&filter.every(f=>selected.some(c=>c.name===f)));
assert.equal(new Set(selected.map(c=>c.src)).size,selected.length);
for(const c of selected) run(c);
console.log(JSON.stringify(totals));
