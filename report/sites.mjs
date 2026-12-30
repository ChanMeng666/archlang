import {chromium} from "playwright";
import {existsSync,mkdtempSync,writeFileSync,mkdirSync,rmSync} from "node:fs";
import {resolve} from "node:path";
import assert from "node:assert/strict";
import {seed} from "./common.mjs";

// Chromium stores page zoom in powers of 1.2. Use a disposable profile per setting.
for (const z of [1,2]) {
const profile=mkdtempSync(resolve("report/profile-"));
mkdirSync(profile+"/Default");
writeFileSync(profile+"/Default/Preferences",JSON.stringify({
  partition:{default_zoom_level:{x:Math.log(z)/Math.log(1.2)}}
}));
const ctx=await chromium.launchPersistentContext(profile,{
  executablePath:process.env.CHROMIUM||"/usr/bin/chromium",headless:true,
  viewport:{width:1280,height:800},reducedMotion:"reduce",
});
try {
  const p=ctx.pages()[0];
  p.setDefaultTimeout(30000);
  const roots=["playground/dist","docs-site/.vitepress/dist"];
  await ctx.route("**/*",async r=>{
    const u=new URL(r.request().url());
    if(u.hostname!=="127.0.0.1" || !["3018","3019"].includes(u.port)) return r.abort();
    const base=resolve(roots[+u.port-3018]);
    const f=resolve(base,"."+decodeURIComponent(u.pathname));
    if(f!==base&&!f.startsWith(base+"/"))return r.abort();
    const file=[f+"/index.html",f+".html",f].find(x=>existsSync(x));
    if(!file)return r.fulfill({status:404,body:""});
    await r.fulfill({path:file});
  });
  p.on("pageerror",e=>console.error("page error",e.message));
  console.log({seed,version:ctx.browser()?.version()});
  const settle=()=>p.evaluate(async()=>{await document.fonts.ready; await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));});
  async function visit(site,path,zoom) {
    await p.goto("http://127.0.0.1:"+(3018+site)+path,{waitUntil:"domcontentloaded"});
    await p.waitForFunction(z=>devicePixelRatio===z,zoom);
    await p.waitForLoadState("load");
    await settle();
    console.log(roots[site],path,zoom,await p.evaluate(()=>[innerWidth,innerHeight,devicePixelRatio,document.documentElement.scrollWidth,document.title]));
    assert.equal(await p.evaluate(()=>innerWidth),1280/zoom);
  }
  async function contrast(){
    console.log("contrast",await p.evaluate(()=>{
      const rgb=s=>s.match(/[\d.]+/g)?.map(Number)??[];
      function ratio(a,b){
        const lum=v=>v.slice(0,3).map(k=>k/255).reduce((l,k,i)=>l+[.2126,.7152,.0722][i]*(k<=.04045?k/12.92:((k+.055)/1.055)**2.4),0);
        const x=lum(a),y=lum(b);
        return +((Math.max(x,y)+.05)/(Math.min(x,y)+.05)).toFixed(3);
      }
      const seen=new Set(),samples=[],low=[];
      for(const el of document.querySelectorAll("body *")){
        if(!el.checkVisibility({opacityProperty:true,visibilityProperty:true})||el.closest("svg,button:disabled")||![...el.childNodes].some(n=>n.nodeType===3&&n.data.trim()))continue;
        const cs=getComputedStyle(el),fg=cs.color;
        let bg,valid=true;
        for(let a=el;a;a=a.parentElement){
          const s=getComputedStyle(a);
          if(s.opacity!=="1"||s.backgroundImage!=="none"){valid=false;break;}
          if(s.backgroundColor!=="rgba(0, 0, 0, 0)"){bg=s.backgroundColor;break;}
        }
        if(!valid||!bg?.startsWith("rgb(")||!fg.startsWith("rgb("))continue;
        const key=fg+bg;
        const r=ratio(rgb(fg),rgb(bg)),size=parseFloat(cs.fontSize);
        const item=[el.id||el.classList[0],el.textContent.trim().slice(0,24),size,fg,bg,r];
        if(!seen.has(key))samples.push(item);
        if(r<(size>=24||(+cs.fontWeight>=700&&size>=18.67)?3:4.5)&&low.length<8)low.push(item);
        seen.add(key);
      }
      const svg=document.querySelector(".pz-stage svg");
      const text=svg&&[...svg.querySelectorAll("text")].find(t=>t.textContent.includes("m²"));
      let area;
      if(text){
        const b=text.getBoundingClientRect();
        const floor=[...svg.querySelectorAll("polygon,path")].find(el=>{
          const q=el.getBoundingClientRect();
          return q.left<=b.left&&q.right>=b.right&&q.top<=b.top&&q.bottom>=b.bottom&&getComputedStyle(el).fill.startsWith("rgb");
        });
        if(floor){
          const a=getComputedStyle(text).fill,f=getComputedStyle(floor).fill;
          area=[text.textContent,a,f,b.height,ratio(rgb(a),rgb(f)),floor.getAttribute("data-arch-kind"),floor.closest("g")?.id];
        }
      }
      return JSON.stringify({pairs:seen.size,examples:samples.slice(0,3),low,area});
    }));
  }
  async function key(key="Tab") {
    await p.keyboard.press(key);
    await settle();
    const f=await p.evaluate(()=>{
      const a=document.activeElement,r=a.getBoundingClientRect(),cs=getComputedStyle(a);
      const label=a.getAttribute("aria-label")||a.innerText||a.tagName;
      const x=r.x+r.width/2,y=r.y+r.height/2;
      const top=document.elementFromPoint(x,y);
      return [a.id||a.classList[0]||a.tagName,label.trim().replace(/\s+/g," ").slice(0,28),
        [r.x,r.y,r.width,r.height].map(Math.round),cs.outline,top && a.contains(top)?"hit":(top?.id||top?.classList[0]||"outside")];
    });
    console.log(key,JSON.stringify(f));
    return f;
  }
  {
    await visit(0,"/",z);
    await p.locator(".ri-toggle").waitFor({state:"attached"});
    await contrast();
    for(let i=0;i<30;i++){
      const [id,label]=await key();
      if(label==="Zoom out"){
        console.log("toolbar",await p.evaluate(()=>{
          const tip=document.querySelector("#knobsTip"),r=tip.getBoundingClientRect();
          return [[r.x,r.y,r.width,r.height],...[...document.querySelectorAll(".pz-toolbar button")].filter(b=>b.checkVisibility()).map(b=>{
            const box=b.getBoundingClientRect();
            const sample=[.05,.5,.95].flatMap(x=>[.05,.5,.95].map(y=>document.elementFromPoint(box.x+x*box.width,box.y+y*box.height)));
            return [b.dataset.pz||b.id,sample.filter(t=>tip.contains(t)).length];
          })];
        }));
        if(process.argv.includes("--proof"))await p.screenshot({path:"report/toolbar"+z+"-local.png"});
      }
      if(id==="ri-toggle"){
        for(const k of ["Enter","Tab","Enter","Escape"])await key(k);
        break;
      }
    }
    await visit(1,"/",z);
    await contrast();
    for(let i=0;i<22;i++)await key();
    await visit(1,"/guide",z);
    await contrast();
    let invisible=0;
    for(let i=0;i<90;i++){
      const f=await key();
      const inside=await p.evaluate(()=>!!document.activeElement.closest(".VPSidebar"));
      if(z===2&&inside){
        invisible++;
        if(invisible===1){
          console.log("sidebar",await p.locator(".VPSidebar").evaluate(el=>[el.className,el.getBoundingClientRect().right,getComputedStyle(el).opacity,el.inert]));
          if(process.argv.includes("--proof"))await p.screenshot({path:"report/sidebar-local.png"});
        }
      }
      if((z===1&&i===14)||(invisible&&!inside))break;
    }
    console.log("offscreen sidebar stops",invisible);
  }
} finally {
  await ctx.close();
  rmSync(profile,{recursive:true});
}
}
