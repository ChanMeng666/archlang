// RM9.628's random comparison: each wall point by point, this tree's joinery against main's.
//   git archive origin/main src package.json | tar x -C <dir>; ln -s "$PWD/node_modules" <dir>/node_modules
//   npx tsx scripts/rm9628/compare.mts "$PWD" <dir> [walls] [seed] [rows shown]
// skinMain / skinNew: walls with wall left in the hole. grown: wall where main had none. taken: wall gone beside
// the hole. glass: a thin cut outside the hole. moved: walls whose cut is no longer the host's sector.
// NOT SEEN YET: a corner sharper than 1.2 rad (review round 2's tower turns 143 degrees), a cut whose outline crosses
// itself, and anything the 3D package builds.
const root=process.argv[2]!, M=process.argv[3]!, N=+(process.argv[4]??3000), S0=+(process.argv[5]??11), show=+(process.argv[6]??12);
const nw=await import(root+"/src/wall-join.ts"),nb=await import(root+"/src/geometry/band.ts");
const ow=await import(M+"/src/wall-join.ts"),ob=await import(M+"/src/geometry/band.ts");
let seed=S0;const rnd=()=>{seed=(seed*48271)%2147483647;return seed/2147483647};const pick=(a:any[])=>a[Math.floor(rnd()*a.length)];
const T=2*Math.PI;
const seg=(p:any,h:number,r:number,sw:number)=>{const s=Math.sign(sw);const c={x:p.x-Math.sin(h)*r*s,y:p.y+Math.cos(h)*r*s};const start=Math.atan2(p.y-c.y,p.x-c.x),e=start+sw;return{a:p,b:{x:c.x+r*Math.cos(e),y:c.y+r*Math.sin(e)},h:h+sw,L:r*Math.abs(sw),arc:{center:c,r,a:p,b:{x:c.x+r*Math.cos(e),y:c.y+r*Math.sin(e)},sweep:sw,start}}};
const line=(p:any,h:number,L:number)=>({a:p,b:{x:p.x+L*Math.cos(h),y:p.y+L*Math.sin(h)},h,L,arc:undefined});
const tot:any={n:0,skinMain:0,skinNew:0,grown:0,taken:0,glass:0,moved:0};const bad:string[]=[];
for(let q=0;q<N;q++){
 const t=pick([100,200,300,450]),w=pick([700,900,1500]),k=pick([2,3,3,4]);const hostI=pick([0,1,0,k-1])%k;
 let p={x:0,y:0},h=rnd()*T;const run:any[]=[];
 for(let i=0;i<k;i++){const host=i===hostI;const L=host?pick([300,600,1500,3000]):pick([70,200,500,1500,3000]);
  if(i)h+=pick([0,0,0,0,.2,-.2,.6,-.6,1.2,-1.2]);
  const s=(!host&&rnd()<.3)?line(p,h,L):seg(p,h,pick([700,1200,1900,2900,6000,20000]),0+pick([1,-1])*1);
  let z:any=s; if(s.arc){const r=s.arc.r;z=seg(p,h,r,Math.sign(s.arc.sweep)*Math.min(L/r,2.5))}
  run.push(z);p=z.b;h=z.h;}
 const H=run[hostI];const u=pick([0,1,50,200,.5*H.L,H.L,H.L-1,H.L-50,H.L-200]);if(u<0||u>H.L)continue;
 const A=H.arc;const th=A.start+A.sweep*u/H.L;const at={x:A.center.x+A.r*Math.cos(th),y:A.center.y+A.r*Math.sin(th)};
 const wall:any={id:"w",category:"exterior",kind:"wall",thickness:t,points:[run[0].a,...run.map(s=>s.b)],arcs:run.map(s=>s.arc),closed:false,openings:[{at,width:w,seg:hostI}]};
 const full={...wall,openings:[]};
 const nO=nw.joinWallSet([wall],[])!.result.outline,oO=ow.joinWallSet([wall],[])!.result.outline,fO=ow.joinWallSet([full],[])!.result.outline;
 const base=run.slice(0,hostI).reduce((s,x)=>s+x.L,0)+u;let s0=0;const half=w/2/A.r;let sM=0,sN=0,gr=0,tk=0;
 for(const s of run){for(let v=4;v<s.L;v+=13){const d=Math.abs(s0+v-base);if(d>3*w)continue;
  for(const f of[-.96,-.6,0,.6,.96]){let P:any,o=f*t/2;if(s.arc){const c=s.arc,a=c.start+c.sweep*v/s.L;if(c.r+o<=0)continue;P={x:c.center.x+(c.r+o)*Math.cos(a),y:c.center.y+(c.r+o)*Math.sin(a)}}else P={x:s.a.x+v*Math.cos(s.h)-o*Math.sin(s.h),y:s.a.y+v*Math.sin(s.h)+o*Math.cos(s.h)};
   if(!nb.loopsContain(fO,P))continue;
   const m=ob.loopsContain(oO,P),n=nb.loopsContain(nO,P);const rho=Math.hypot(P.x-A.center.x,P.y-A.center.y);
   let g=Math.atan2(P.y-A.center.y,P.x-A.center.x)-th;g=Math.abs(g-T*Math.round(g/T))-half;const inW=g*rho<-3;
   // the hole: the opening's own stretch of the run, between the jambs
   if(inW&&d<w/2-t/2){if(m)sM++;if(n)sN++;}
   if(n&&!m&&Math.abs(g*rho)>3&&Math.abs(Math.abs(rho-A.r)-t/2)>1)gr++;
   if(m&&!n&&(g*rho>3||d>w/2+1.5*t))tk++;
  }} s0+=s.L;}
 const I=new nb.PointInterner();const hole=nb.openingCut(wall,wall.openings[0],I),gl=nb.openingCut(wall,wall.openings[0],new nb.PointInterner(),t/5);
 let gb=0;for(const e of gl){const P=e.t==="arc"?{x:e.arc.center.x+e.arc.r*Math.cos(e.arc.start+e.arc.sweep*.5),y:e.arc.center.y+e.arc.r*Math.sin(e.arc.start+e.arc.sweep*.5)}:{x:(e.a.x+e.b.x)/2,y:(e.a.y+e.b.y)/2};if(e.t==="arc"&&!nb.loopsContain([hole],P))gb++}
 tot.n++;if(sM)tot.skinMain++;if(sN)tot.skinNew++;if(gr)tot.grown++;if(tk)tot.taken++;if(gb)tot.glass++;
 if(hole.length>4)tot.moved++;
 if(gr||tk||gb)bad.push(JSON.stringify({q,t,w,hostI,u,run:run.map(s=>s.arc?[s.arc.r*Math.sign(s.arc.sweep),Math.round(s.L)]:["line",s.L]),sM,sN,gr,tk,gb}));
}
console.log(tot);console.log(bad.slice(0,show).join("\n"));
