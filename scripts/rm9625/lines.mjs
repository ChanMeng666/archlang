import fs from "node:fs";
const S=process.argv[2]; const rd=f=>{const out=new Map();let on=false,last;for(const l of fs.readFileSync(`${S}/dp-${f}.txt`,"utf8").split("\n")){if(/^The lines that hold/.test(l)){on=true;continue}if(on&&/^\S/.test(l))on=false;if(!on)continue;const m=/^  (\S+:\d+)(.*)$/.exec(l);if(m){last=m[1]+m[2];out.set(last,{})}else if(last){const p=/pinned (\S+)/.exec(l),n=/now\s+(\S+)/.exec(l);if(p)out.get(last).p=p[1];if(n)out.get(last).n=n[1]}}return out};
const B=rd("both"),O=rd("off"),D=rd("door");
console.log("off",[...O.keys()]);
const key=(m,o)=>[...m].filter(([k,v])=>!O.has(k)||v.n!==O.get(k).n);
const b=key(B),d=key(D);console.log("both beyond control",b.length,"door beyond control",d.length);
const by=(a)=>{const c={};for(const [k] of a){const f=k.split(":")[0];c[f]=(c[f]||0)+1}return c};console.log(by(b),by(d));
const pl={};for(const [k] of b){const n=k.replace(/^\S+\s*/,"");pl[n]=(pl[n]||0)+1}console.log(pl);
fs.writeFileSync(process.argv[3],"| line | row | old | both kinds of doorway | doors only |\n|---|---|---|---|---|\n"+b.map(([k,v])=>`| \`${k.split(" ")[0]}\` | ${k.replace(/^\S+\s*/,"")||"-"} | \`${(v.p||"?")}\` | \`${(v.n||"?")}\` | ${D.has(k)&&D.get(k).n!==O.get(k)?.n?`\`${(D.get(k).n||"?")}\``:"holds"} |`).join("\n")+"\n");
