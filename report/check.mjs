import {execFileSync} from "node:child_process";
import {isDeepStrictEqual} from "node:util";
import {compile,takeoffSummary,takeoffCsv} from "../dist/index.js";

const select = process.argv[2];
const mode = process.argv[3];
const seen = new Set(), counts = new Map();
let bad = 0, unexpected = 0, ran = 0;
const seed = 31;
let state = seed;
function next(n) {
  state = (Math.imul(1664525, state) + 1013904223) >>> 0;
  return state % n;
}
function words(svg) {
  return Array.from(svg.matchAll(/<text\b[^>]*>([\s\S]*?)<\/text>/g), m =>
    m[1].replace(/<[^>]+>/g,"").replaceAll("&amp;","&").replaceAll("&lt;","<").replaceAll("&gt;",">")
  );
}
function run(id, body, inspect) {
  if (select && !id.startsWith(select)) return;
  const src = 'plan "Test" {\n  '+body.trim().replaceAll("\n","\n  ")+'\n}\n';
  if(seen.has(src)) throw Error("Duplicate source "+id);
  seen.add(src);
  if(mode==="--source"){process.stdout.write(src);return}
  const result = compile(src);
  if(result.errors.length || !result.svg) throw Error(id+" "+JSON.stringify(result.diagnostics)+"\n"+src);
  const svg = result.svg;
  const a = words(svg);
  if(mode==="--cli"){
    const out = execFileSync(process.execPath, ["dist/cli.js","compile","-","-o","-"], {input:src,encoding:"utf8"});
    if(!isDeepStrictEqual(words(out),a)) throw Error("CLI disagrees "+id);
  }
  const failures = new Set();
  function check(key,actual,expected){
    if(isDeepStrictEqual(actual,expected)) return;
    failures.add(key);
    if(key==="unexpected" || select || mode==="--verbose") console.log(id,key,JSON.stringify({actual,expected}));
  }
  inspect({a,svg,src,check,result});
  if(select) console.log(id, result.diagnostics.map(d=>d.code).join(" "),a.join(" | "));
  if(failures.size) bad++;
  if(failures.has("unexpected")) unexpected++;
  ran++;
  for(const key of [id.split("-")[0],...Array.from(failures,k=>"failed "+k)]) counts.set(key,(counts.get(key)??0)+1);
}
const nums=(a)=>a.map(String);
const sorted=a=>nums(a).sort();


// All lengths below are positive. Resolve a half by integer division in micrometres.
const hundredth = um => String(Math.floor((um+5)/10)/100);
for(const x of [1000,3000]) {
  run("D1-"+x, `dims auto
wall id=w exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }
window on w at ${x} width 900.055
schedule openings`,({a,check})=>{
    const w=hundredth(900055);
    check("D1",a.slice(0,7),nums([4200,3200,(x*100-35003)/100,w,(364997-x*100)/100,4200,200]));
    check("unexpected",a.slice(7),["W01","DOOR & WINDOW SCHEDULE","TAG","ROOM(S)","WIDTH","TYPE","HAND","W01","-",w,"window","-","N","0","1 m"]);
  });
}
run("D2",`wall id=w exterior thickness 200 { (0,0) (4000,0) }
window on w at center width 1024.215
schedule openings
dim (0,0)->(1024.215,0)`,({a,check})=>{
  const w=hundredth(1024215);
  check("D2",a, [w,"W01","DOOR & WINDOW SCHEDULE","TAG","ROOM(S)","WIDTH","TYPE","HAND","W01","-",w,"window","-","N","0","1 m"]);
});
run("L1",`legend
wall exterior thickness 200 material brick scale 1.001 { (0,0) (5000,0) }
wall exterior thickness 200 material brick scale 1.002 { (0,3000) (5000,3000) }`,({a,check,svg})=>{
  check("unexpected",Array.from(svg.matchAll(/<pattern id="([^"]+)"/g),m=>m[1]).sort(),["hatch-brick-s1_001-a0","hatch-brick-s1_002-a0"]);
  check("L1",a,["LEGEND","brick x1.001","brick x1.002","N","0","1 m"]);
});

for(const kind of ["faces","clear"]) for(const extra of [true,false]){
  const x=kind==="faces"?-200:200, end=kind==="faces"?5100:4900;
  run("D3-"+kind+(extra?"":"-control"),[
    "wall exterior thickness 400 { (0,0) (0,1000) }",
    ...(extra?[`wall partition thickness 100 { (${x},1100) (${x},2000) }`]:[]),
    "wall exterior thickness 200 { (5000,0) (5000,1000) }",
    `dim ${kind} (${x},960)->(${end},960)`
  ].join("\n"),({a,check})=>check("D3",a,nums([end-x,"N",0,"1 m"])));
}
run("C1","dims auto rooms\nroom circle at (0,0) radius 3000",({a,check})=>{
  check("C1",a,[(Math.PI*9).toFixed(1)+" m²","φ6000","N","0","1 m"]);
});
run("C2","dims auto overall\nwall exterior thickness 200 { (0,0) arc (5000,0) radius 2500 arc (0,0) radius 2500 }",({a,check})=>{
  check("C2",a,["R2500","N","0","1 m"]);
});

// Percentages are integer thousandths of a percentage point.
function csv(src,pct) {
  const table=takeoffCsv(takeoffSummary(src,{wastePct:pct}));
  if(mode==="--cli") {
    const out=execFileSync(process.execPath,["dist/cli.js","takeoff","-","--format","csv","--waste",String(pct)],{input:src,encoding:"utf8"});
    if(out.trim()!==table.trim()) throw Error("CLI CSV disagrees");
  }
  return table.trim().split("\n").slice(1);
}
for(const [id,h,rate] of [["T1",8750,5320],["T2",20000,10004],["Takeoff-control",4505,10000]]){
  run(id,`room id=r at (0,0) size 10000x${h}`,({a,src,check})=>{
    const rows=csv(src,rate/1000), perimeter=2*(10000+h);
    check("unexpected",a,[(Math.floor((h+5)/10)/10).toFixed(1)+" m²","N","0",h>15000?"5 m":"2 m"]);
    check("unexpected",rows.slice(0,4),[
      ",rooms,r,,perimeter_centreline_mm,"+perimeter,",rooms,r,,perimeter_net_mm,"+perimeter,
      ",rooms,r,,area_net_m2,"+h/100,",rooms,r,,area_centreline_m2,"+h/100
    ]);
    const total=Math.floor((h*(100000+rate)+50000)/100000)/100;
    check(id==="Takeoff-control"?"unexpected":id,rows.slice(4),[
       ",floor,storey,,floor_area_net_m2,"+h/100,",floor,storey,,waste_pct,"+rate/1000,",floor,storey,,floor_area_with_waste_m2,"+total
    ]);
  });
}

const transforms=["","rotate 90","rotate 180","rotate 270","mirror x","rotate 90 mirror x","rotate 180 mirror x","rotate 270 mirror x"];
const fixedArea=(mm2,dp=2)=> (Math.floor((mm2+5*10**(5-dp))/10**(6-dp))/10**dp).toFixed(dp);
const rh=["ROOM SCHEDULE","NO.","NAME","AREA (CENTRELINE, m²)","NET AREA (m²)"];
const oh=["OUTDOOR SCHEDULE","NAME","KIND","AREA (m²)"];
for(const [i,turn] of transforms.entries()){
  const swap=i%2===1;
  const piece=(source,at="0,0")=>`component part() {
  ${source}
}
place part() as wing at (${at})${turn?" "+turn:""}`;
  for(const room of [false,true]){
    const name=room?"room":"outdoor paving";
    const body=piece(name+' id=a polygon (0,0) (2000.8,0) (2000.8,6250) (0,6250) label "A"',"10000,0");
    run("O1-"+(room?"room":"outdoor")+"-"+i,"schedule "+(room?"rooms":"outdoor")+"\n"+body,({a,check})=>{
      const area=20008*6250/10, n=fixedArea(area);
      const table=room?[...rh,"01","A",n,n,"TOTAL",n,n]:[...oh,"A","paving",n,"TOTAL",n];
      check("O1",a,["A",fixedArea(area,1)+" m²",...table,"N","0","1 m"]);
    });
  }
  run("D4-"+i,"dims auto rooms\n"+piece("room at (0,0) size 3000x3000\n  room at (3000.4,0) size 4000x3000"),({a,check})=>{
    const horizontal=[3000,0.4,4000];
    if([2,3,4,5].includes(i))horizontal.reverse();
    const dims=swap?[3000,...horizontal]:[...horizontal,3000];
    check("D4",a,nums(["9.0 m²","12.0 m²",...dims,"N",0,"2 m"]));
  });
}

if(!seen.size) throw Error("No such case");
if(mode!=="--source") console.log({seed,ran,bad,unexpected,counts:Object.fromEntries(counts)});
if(unexpected) process.exitCode=1;
