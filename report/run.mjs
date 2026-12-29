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

const ring="wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }";
const room="room id=r at (0,0) size 6000x4000";
const sectionAt=x=>"section A ("+x+",-500)->("+x+",4500) look east";
function near(got,expected,tol=0.003){
  assert(Math.abs(got-expected)<=tol,JSON.stringify({got,expected,tol}));
}

// Orthogonal probes measure the actual cut in masonry, independent of the leaf or glazing.
for(let i=0;i<24;i++){
  const t=90+pick(191),h=2500+pick(1001),dx=700+pick(501),wx=3600+pick(1001);
  const dw=700+pick(401),ww=800+pick(901),dh=1900+pick(401),s=500+pick(601),wh=1700+pick(601);
  const src=plan(["height "+h, base.replace("200",String(t)),
    "door id=d on w at "+dx+" width "+dw+" head "+dh,
    "window id=a on w at "+wx+" width "+ww+" sill "+s+" head "+wh,
    sectionAt(i%2?wx:dx)].join("\n  "));
  test("cuts-"+i,src,({node,d,section,say})=>{
    const wall=node("wall");
    assert.deepEqual([d.heights.walls[0].height,d.doors[0].width,d.doors[0].head,d.windows[0].width,d.windows[0].sill,d.windows[0].head],[h,dw,dh,ww,s,wh]);
    assert.deepEqual(bounds(wall),[[0,6000],[0,h],[-t/2,t/2]]);
    assert.deepEqual(hits(wall,0,1300,1).sort((a,b)=>a[0]-b[0]),[[0,dx-dw/2],[dx+dw/2,wx-ww/2],[wx+ww/2,6000]].sort((a,b)=>a[0]-b[0]));
    assert.deepEqual(vertical(wall,dx,1),[[dh,h]]);
    assert.deepEqual(vertical(wall,wx,1).sort((a,b)=>a[0]-b[0]),[[0,s],[wh,h]]);
    near(volume(wall),t*(6000*h-dw*dh-ww*(wh-s)));
    assert.deepEqual(bounds(node("door")),[ [dx-dw/2,dx+dw/2],[0,dh],[-20,20] ]);
    assert.deepEqual(bounds(node("window","a","glass")),[ [wx-ww/2,wx+ww/2],[s,wh],[-8,8] ]);
    const svg=section(),scale=Number(svg.match(/data-scale="1:(\d+)"/)[1]);
    const rects=poche(svg).map(c=>c.match(/^M([-\d.]+) ([-\d.]+)H([-\d.]+)V([-\d.]+)/)).filter(Boolean)
      .map(([,x,y,X,Y])=>[Math.abs(X-x)*scale,Math.abs(Y-y)*scale]);
    // A door casing can split the lintel into multiple adjacent rectangles.
    const body=rects.slice(1,-1);
    assert(body.every(([width])=>Math.abs(width-t)<.2));
    near(body.reduce((sum,[,z])=>sum+z,0),i%2?s+h-wh:h-dh,.2);
    if(i%2) near(body[0][1],s,.2);
    if(!i) say("wall",bounds(wall),"volume",volume(wall),"section rectangles",rects.map(a=>a.map(round)));
  });
}
for(let q=0;q<72;q++){
  const degrees=q*5+1,theta=degrees*Math.PI/180;
  const x=3000+Math.round(2800*Math.cos(theta)), y=Math.round(2800*Math.sin(theta));
  if(Math.abs(y)<=200) continue; // shallow intersections can truncate a free end
  const src=plan(base+"\n  wall id=v partition thickness 120 { (3000,0) ("+x+","+y+") }");
  test("joint-"+degrees,src,({node})=>{
    const len=Math.hypot(x-3000,y);
    const a=node("wall","w"), b=node("wall","v");
    near(volume(a),3600000000);
    near(volume(b),120*3000*(len-100*len/Math.abs(y)),100000);
    // The branch centre at a line 0.05 mm beyond the main wall must be solid.
    const at=z=>[3000+z*(x-3000)/y,z];
    for(const off of [-.05,.05]){
      const p=at(Math.sign(y)*(100+off));
      assert.equal(vertical(a,...p).length,off<0?1:0);
      assert.equal(vertical(b,...p).length,off>0?1:0);
    }
  });
}

const arcWall="height 3100 wall id=w exterior thickness 200 { (0,0) arc (4000,0) radius 2000 cw }";
for(const [kind,clause,lo,hi] of [
  ["bare","",0,0],["door","head 2200",0,2200],["opening","head 2400",0,2400],["window","sill 750 head 2100",750,2100]
]){
  const op=clause?kind+" id=a on w at center width 900 "+clause:"";
  test("curve-"+kind,plan([arcWall,op,"section A (2000,-2500)->(2000,500) look east"].join("\n  ")),
    ({node,section,say,d})=>{
      // Exact integral of sqrt(r²-x²) from -450 to +450, for parallel jambs.
      const strip=r=>450*Math.sqrt(r*r-450*450)+r*r*Math.asin(450/r);
      const cut=kind==="window"?900*200:strip(2100)-strip(1900);
      const expected=Math.PI*2000*200*3100-cut*(hi-lo);
      const w=node("wall"),actual=volume(w);
      near(actual,expected,.005*expected);
      const z=vertical(w,2000,-2000).flat().sort((a,b)=>a-b);
      assert.deepEqual(z,lo?[0,lo,hi,3100]:[hi,3100]);
      if(op) assert.equal(d[kind+"s"][0].width,900);
      const depth=hits(w,2,2000,2875).flat();
      near(depth[0],-2100,2.01);
      near(depth[1],-1900,2.01);
      say("Y",z,"volume",round(actual),"ideal",round(expected),"section",poche(section()).slice(1,3));
    });
}

for(const t of [0,100,200,300]){
  const ghost=t?"wall id=g partition thickness "+t+" height 2500 status demolish { (3000,0) (3000,3000) }":"";
  test("ghost-"+t,plan(["height 3000",base,"door id=a on w at 3000 width 1000 head 2100",ghost,sectionAt(3011)].join("\n  ")),
    ({d,node,mesh,say,section})=>{
      const w=node("wall","w");
      near(volume(w),200*(6000*3000-1000*2100));
      assert.deepEqual(vertical(w,3011,0),[[2100,3000]]);
      const ledger=mesh.assumptions.filter(a=>a.rule==="wall-demolish-overlap");
      assert.equal(ledger.length,t>200?1:0);
      const cut=poche(section()).map(path=>{
        const [,x,y,X,Y]=path.match(/^M([\d.]+) ([\d.]+)H([\d.]+)V([\d.]+)/);
        return [round(X-x),round(Y-y)];
      });
      if(!t) ghostCut=cut;
      else {
        const g=node("wall","g","demolish");
        assert.equal(g.extras.status,"demolish");
        assert.deepEqual(bounds(g)[1],[0,d.heights.walls.find(w=>w.id==="g").height]);
        assert.deepEqual(bounds(g)[2],[t>200?-t/2:100,3000]);
        if(ghostCut) assert.deepEqual(cut,ghostCut);
        say("depth",bounds(g)[2],"overlap",ledger.map(a=>a.value));
      }
    });
}
let ghostCut;

// Run all cases or a list of exact names.
const filter=process.argv.slice(2);
const selected=cases.filter(c=>!filter.length||filter.includes(c.name));
assert(selected.length&&filter.every(f=>selected.some(c=>c.name===f)));
assert.equal(new Set(selected.map(c=>c.src)).size,selected.length);
for(const c of selected) run(c);
console.log(JSON.stringify(totals));
