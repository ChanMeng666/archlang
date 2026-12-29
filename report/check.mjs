import {execFileSync} from "node:child_process";
import {isDeepStrictEqual} from "node:util";
import {compile} from "../dist/index.js";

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

if(!seen.size) throw Error("No such case");
if(mode!=="--source") console.log({seed,ran,bad,unexpected,counts:Object.fromEntries(counts)});
if(unexpected) process.exitCode=1;
