// Area of every A-AREA loop (arcs included) against describe(), examples as written. Usage: node report/areas.mjs
import { readFileSync, readdirSync } from "node:fs"; import { compile, toDxf, describe } from "../dist/index.js";
const D=new URL("../examples/",import.meta.url).pathname; let n=0,bad=0,miss=0;
for (const f of readdirSync(D).filter(f=>f.endsWith(".arch"))) { const s=readFileSync(D+f,"utf8"); const r=compile(s,{noCache:true}); if(!r.scene){continue;} let d; try{d=describe(s);}catch{continue;} const rooms=new Map((d.rooms??[]).map(x=>[x.id,x])); const t=toDxf(r.scene,{roomAreas:true}).split("\n").map(x=>x.trim());
 let i=0,seen=0; const P=[]; for(let j=0;j+1<t.length;j+=2)P.push([+t[j],t[j+1]]);
 const E=[];let c=null; for(const p of P){ if(p[0]===0){c=[p[1],[]];E.push(c);} else c?.[1].push(p);}
 for(const [k,g] of E){ if(k!=="LWPOLYLINE"||!g.some(p=>p[0]===8&&p[1]==="A-AREA"))continue; seen++; const pts=[],b={}; for(const [q,v] of g){if(q===10)pts.push([+v,0]);if(q===20)pts.at(-1)[1]=+v;if(q===42)b[pts.length-1]=+v;}
  let A=0; pts.forEach((p,i)=>{const q=pts[(i+1)%pts.length];A+=(p[0]*q[1]-q[0]*p[1])/2;const u=b[i]; if(u){const th=4*Math.atan(Math.abs(u)),h=Math.hypot(p[0]-q[0],p[1]-q[1]),R=h/2/Math.sin(th/2);A+=Math.sign(u)*R*R/2*(th-Math.sin(th));}});
  const id=JSON.parse(g.filter(p=>p[0]===1000).map(p=>p[1].replace(/\\U\+([0-9A-F]{4})/g,(_,h)=>String.fromCharCode(parseInt(h,16)))).join(""))[0]; const R=rooms.get(id); n++; const a=R&&(R.area_m2??R.area); if(a===undefined){miss++;continue;} if(Math.abs(Math.abs(A)/1e6-a)>.0051){bad++;if(bad<9)console.log(f,id,Math.abs(A)/1e6,a);} }
}
console.log({n,bad,miss});
