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

const poche=svg=>svg.match(/class="poche" d="([^"]+)/)?.[1].split("Z").filter(Boolean);
for(const order of ["ab","ba","a","b"]) {
  const src=read("wells").replace(/(  void id=a.*\n)(  void id=b.*\n)/,
    (_,a,b)=>[...order].map(k=>k==="a"?a:b).join(""));
  test("wells-"+order,src,({node,d,mesh,flag,say,section})=>{
    const slab=node("slab"), finish=node("floor");
    const expected=(24540000-(order.includes("a")?5000000:0)-(order.includes("b")?1440000:0))*200;
    say("voids",d.voids.map(v=>v.id),"slab",volume(slab),"finish",volume(finish),
      "A",vertical(slab,2500,1000),"B",vertical(slab,2500,2600));
    say("missed",mesh.assumptions.filter(a=>a.rule==="void-not-cut-non-rect").map(a=>a.id+"/"+a.value),
      "section",poche(section()).slice(0,2));
    flag("S1",volume(slab)!==expected||volume(finish)!==(expected/200-2040000)*5);
  });
}
for(const head of [2800,2801]) {
  test("head-"+head,read("clerestory").replace("2801",String(head)),({node,nodes,d,mesh,section,say,flag})=>{
    const w=node("wall","w",undefined,0);
    const glass=nodes.find(n=>n.part==="glass");
    say("head",d.levels[0].windows[0].head,"wall",vertical(w,1500,0),"glass",glass?bounds(glass)[1]:"absent",
      mesh.assumptions.filter(a=>a.id==="a"&&a.rule!=="window-inside-probe").map(a=>[a.rule,a.value]));
    say("section",poche(section()).slice(1,3));
    flag("W2",!glass || bounds(glass)[1][1]!==2800);
  });
}

for(const [name,sides,x,y] of [
  ["corner",["top","right"],6001,-1],["corner-sw",["bottom","left"],1,4001],
  ["corner-nw",["top","left"],1,-1],["corner-se",["bottom","right"],6001,4001]
]){
  const src=read("corner").replaceAll("r.top","r."+sides[0]).replaceAll("r.right","r."+sides[1]).replaceAll("6001",String(x));
  test(name,src,({node,d,section,say,flag})=>{
    const w=node("wall"), a=node("window","a","glass"), b=node("window","b","glass");
    say("pair",d.windows.map(o=>o.corner_with),"wall",vertical(w,x,y),"volume",volume(w),
        "panes",vertical(a,x,y),vertical(b,x,y));
    say("section",poche(section()).slice(1,3));
    flag("W3",volume(w)!==11402000000);
  });
}

const plan=body=>'plan "Test" {\n  '+body+'\n}\n';
const base="wall id=w exterior thickness 200 { (0,0) (6000,0) }";
for(const [name,x,y,start,end,area] of [
  ["tee",3000,0,100,3000,1200000],["cross",3000,-3000,100,3000,1200000],
  ["elbow",6000,0,100,3000,1210000],["butt",3000,100,100,3000,1200000]
]){
  test(name,plan(base+"\n  wall id=p partition thickness 100 { ("+x+","+y+") ("+x+",3000) }"),
    ({node,say})=>{
      const a=node("wall","w"), b=node("wall","p");
      const seam=n=>hits(n,2,x-13,1100);
      say("seam",seam(a),seam(b),"volumes",volume(a),volume(b));
      assert.deepEqual(seam(a),[[-100,start]]);
      assert.deepEqual(seam(b).flat().sort((a,b)=>a-b),y<0?[y,-100,start,end]:[start,end]);
      assert.equal(volume(a),area*3000);
      assert.equal(volume(b),100*(end-start)*(y<0?2:1)*3000);
    });
}

// Run all cases or a list of exact names.
const filter=process.argv.slice(2);
const selected=cases.filter(c=>!filter.length||filter.includes(c.name));
assert(selected.length&&filter.every(f=>selected.some(c=>c.name===f)));
assert.equal(new Set(selected.map(c=>c.src)).size,selected.length);
for(const c of selected) run(c);
console.log(JSON.stringify(totals));
