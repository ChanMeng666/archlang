/** node --import tsx report/gaps.ts <shard> <of> <out.jsonl> [moves]
 *  With [moves], each threshold plan is only moved, by that many seeded offsets in tenths of a mm, and raw float tails are noted.
 *  Small rooms with ONE dimension swept in 10 mm steps. Wherever the conclusions change between two steps, both plans
 *  stand on a rule's threshold: each of them is then moved, turned, mirrored and respelled. */
import { writeFileSync } from "node:fs";
import { resolvePlan } from "../src/resolve-full.js";
import { makeVirtualWorld } from "../src/index.js";
import { D4, E0, emit, rng, tr, type T } from "./model.js";
import { facts, mapDiff, multiDiff } from "./facts.js";
const [, , shard = "0", of = "1", out = "gaps.jsonl", moves = "0"] = process.argv;
const shell = (w = 6000, h = 4000, door = `door id=d at (5400,${h}) width 900 wall s hinge left swing out`) =>
  `wall id=s exterior thickness 200 { (0,0) (${w},0) (${w},${h}) (0,${h}) close }\n${door}\n`;
const K: [string, number, number, string][] = [
  ["bed", 1500, 2000, "bedroom"], ["single_bed", 900, 2000, "bedroom"], ["wardrobe", 1200, 600, "bedroom"], ["nightstand", 450, 400, "bedroom"], ["desk", 1200, 600, "office"],
  ["sofa", 2000, 900, "living"], ["armchair", 800, 800, "living"], ["table", 1400, 800, "dining"], ["chair", 450, 450, "dining"], ["shelf", 900, 300, "living"],
  ["wc", 400, 700, "bath"], ["basin", 600, 450, "bath"], ["bathtub", 1700, 700, "bath"], ["shower", 900, 900, "bath"], ["bidet", 400, 600, "bath"],
  ["counter", 1800, 600, "kitchen"], ["kitchen_sink", 800, 600, "kitchen"], ["hob", 600, 600, "kitchen"], ["fridge", 600, 650, "kitchen"], ["washer", 600, 600, "utility"],
];
type Tpl = [string, number, number, (d: number) => string];
const P = (b: string) => `plan "G" {\n${b}\n}`;
const TPL: Tpl[] = [];
for (const [k, w, h, use] of K) {
  const room = `room id=r at (0,0) size 6000x4000 uses ${use}\nwindow id=w at (6000,1000) width 900 wall s\n`;
  TPL.push([`${k}/back`, 0, 1300, (d) => P(shell() + room + `furniture ${k} at (1500,${100 + d}) size ${w}x${h}`)]);
  TPL.push([`${k}/side`, 0, 1000, (d) => P(shell() + room + `furniture ${k} at (${100 + d},100) size ${w}x${h}`)]);
  TPL.push([`${k}/front`, 0, 1500, (d) => P(shell() + room + `furniture ${k} at (1500,100) size ${w}x${h}\nfurniture cabinet at (1500,${100 + h + d}) size ${w}x400`)]);
  TPL.push([`${k}/beside`, 0, 1000, (d) => P(shell() + room + `furniture ${k} at (1500,100) size ${w}x${h}\nfurniture cabinet at (${1500 + w + d},100) size 400x${h}`)]);
  TPL.push([`${k}/door`, 0, 1300, (d) => P(shell(6000, 4000, `door id=d at (3000,4000) width 900 wall s hinge left swing in`) + room + `furniture ${k} at (${3000 - w / 2},${3900 - d - h}) size ${w}x${h} rotate 180`)]);
  TPL.push([`${k}/window`, 0, 1600, (d) => P(shell() + room + `window id=w2 at (3500,0) width 1000 wall s\nfurniture ${k} at (${2000 + d},100) size ${w}x${h}`)]);
}
const two = (b: string, use = "living", use2 = "bedroom") => P(shell(8000, 4000, "door id=d at (2000,4000) width 900 wall s hinge left swing out") + `room id=a at (0,0) size 4000x4000 uses ${use}\nroom id=b at (4000,0) size 4000x4000 uses ${use2}\nwindow id=w at (6000,0) width 1200 wall s\n${b}`);
const mid = "wall id=m partition thickness 100 { (4000,0) (4000,4000) }\n";
for (const u of ["bedroom", "wc", "bath", "storage", "office", "hall", "garage", "kitchen"]) {
  TPL.push([`room-w/${u}`, 600, 4000, (d) => P(shell(d, 2500, `door id=d at (${d / 2},2500) width 600 wall s hinge left swing out`) + `room id=r at (0,0) size ${d}x2500 uses ${u}`)]);
  TPL.push([`doorwidth/${u}`, 400, 1500, (d) => two(mid + `door id=e at (4000,2000) width ${d} wall m hinge left swing out`, "living", u)]);
}
TPL.push(["junction", 300, 2000, (d) => two(mid + `door id=e at (4000,${d}) width 800 wall m hinge left swing out`)]);
TPL.push(["pocket", 400, 3600, (d) => two(mid + `door id=e pocket at (4000,${d}) width 800 wall m slide left`)]);
TPL.push(["barn", 400, 3600, (d) => two(mid + `door id=e barn at (4000,${d}) width 800 wall m slide left swing into b`)]);
TPL.push(["wallgap", 0, 1500, (d) => two(`wall id=m partition thickness 100 { (4000,0) (4000,${4000 - 100 - d}) }\ndoor id=e at (4000,1200) width 800 wall m hinge left swing out`)]);
TPL.push(["mullion", 900, 2500, (d) => two(mid + `door id=e at (4000,1200) width 800 wall m hinge left swing out\nopening id=o at (4000,${1200 + d}) width 800 wall m`)]);
TPL.push(["opening-pair", 0, 1500, (d) => two(mid + `door id=e at (4000,2000) width 800 wall m hinge left swing out\nfurniture cabinet at (4050,${2400 + d - 200}) size 600x400`)]);
TPL.push(["corridor", 400, 1500, (d) => P(shell(6000, d, `door id=d at (0,${d / 2}) width ${Math.min(900, d - 200)} wall s hinge left swing out`) + `room id=r at (0,0) size 6000x${d} uses circulation`)]);
TPL.push(["gap-rooms", 0, 1500, (d) => two(mid + `door id=e at (4000,2000) width 800 wall m hinge left swing out\nroom id=c at (${8000 - 2000 - d},0) size 2000x1000 uses storage`)]);
TPL.push(["hob-fridge", 0, 1500, (d) => P(shell() + `room id=r at (0,0) size 6000x4000 uses kitchen\nfurniture counter at (1000,100) size 2500x600\nfurniture hob at (1500,100) size 600x600\nfurniture fridge at (${2100 + d},100) size 600x650`)]);
TPL.push(["hob-landing", 0, 800, (d) => P(shell() + `room id=r at (0,0) size 6000x4000 uses kitchen\nfurniture counter at (1000,100) size ${600 + d}x600\nfurniture hob at (1000,100) size 600x600`)]);
TPL.push(["table-seat", 0, 1500, (d) => P(shell() + `room id=r at (0,0) size 6000x4000 uses dining\nfurniture table at (2000,1500) size 1400x800\nfurniture chair at (2400,${2300 + d}) size 450x450 rotate 180`)]);
TPL.push(["seat-wall", 0, 1500, (d) => P(shell() + `room id=r at (0,0) size 6000x4000 uses living\nfurniture sofa at (1500,${100 + d}) size 2000x900 rotate 180`)]);
TPL.push(["leaf-across", 300, 2500, (d) => two(mid + `door id=e at (4000,${4000 - d}) width 900 wall m hinge left swing in\ndoor id=f at (3000,4000) width 900 wall s hinge left swing in`)]);
TPL.push(["wallend", 0, 600, (d) => two(`wall id=m partition thickness 100 { (4000,0) (4000,${4000 - d}) }\ndoor id=e at (4000,1200) width 800 wall m hinge left swing out`)]);
TPL.push(["garage-door", 1800, 4000, (d) => P(shell(6000, 6000, `door id=d garage at (3000,6000) width ${d} wall s`) + `room id=r at (0,0) size 6000x6000 uses garage`)]);
TPL.push(["stair-width", 500, 1500, (d) => P(`level 1 height 3000 { ${shell()} room id=r at (0,0) size 6000x4000 uses hall\nstair id=st at (500,100) size ${d}x3400 dir up }\nlevel 2 height 3000 { ${shell()} room id=r at (0,0) size 6000x4000 uses hall\nstair id=st at (500,100) size ${d}x3400 dir down\nvoid at (500,100) size ${d}x3400 }`)]);
TPL.push(["stair-going", 1800, 3800, (d) => P(`level 1 height 3000 { ${shell()} room id=r at (0,0) size 6000x4000 uses hall\nstair id=st at (500,100) size 1000x${d} dir up }\nlevel 2 height 3000 { ${shell()} room id=r at (0,0) size 6000x4000 uses hall\nstair id=st at (500,100) size 1000x${d} dir down\nvoid at (500,100) size 1000x${d} }`)]);
TPL.push(["stair-void", 0, 3000, (d) => P(`level 1 height 3000 { ${shell()} room id=r at (0,0) size 6000x4000 uses hall\nstair id=st at (500,100) size 1000x3400 dir up }\nlevel 2 height 3000 { ${shell()} room id=r at (0,0) size 6000x4000 uses hall\nstair id=st at (500,100) size 1000x3400 dir down\nvoid at (500,${100 + d}) size 1000x${3400 - d} }`)]);
TPL.push(["stair-landing", 0, 1500, (d) => P(`level 1 height 3000 { ${shell()} room id=r at (0,0) size 6000x4000 uses hall\nstair id=st at (500,100) size 1000x3000 dir up\nfurniture cabinet at (500,${3100 + d}) size 1000x200 }\nlevel 2 height 3000 { ${shell()} room id=r at (0,0) size 6000x4000 uses hall\nstair id=st at (500,100) size 1000x3000 dir down\nvoid at (500,100) size 1000x3000 }`)]);
TPL.push(["storey-height", 2400, 4200, (d) => P(`level 1 height ${d} { ${shell()} room id=r at (0,0) size 6000x4000 uses hall\nstair id=st at (500,100) size 1000x3400 dir up }\nlevel 2 height 3000 { ${shell()} room id=r at (0,0) size 6000x4000 uses hall\nstair id=st at (500,100) size 1000x3400 dir down\nvoid at (500,100) size 1000x3400 }`)]);
const VAR: T[] = [...D4, tr(5000, -3000), tr(0.1, 0.3), tr(7.7, 3.3), tr(1234.1, 9.9), tr(20000.7, 20000.9), { ...E0, name: "reverse", reverse: true }, { ...E0, name: "shuffle", shuffle: 7 }, { ...E0, name: "split", split: true }, { ...E0, name: "splitStatements", splitStatements: true }, { ...E0, name: "poly", poly: true }, { ...E0, name: "m", units: "m" }];
const rand = rng(52);
if (+moves) { VAR.length = 0; for (let i = 0; i < +moves; i++) { const k = [100, 1000, 10000, 200000][i % 4]!; VAR.push(tr(Math.floor(rand() * k * 10) / 10, Math.floor(rand() * k * 10) / 10)); } }
const TAIL = /\d\.\d{7,}/;
const rows: any[] = []; const bad: Record<string, string> = {}; const t0 = Date.now(); let scanned = 0;
TPL.forEach(([name, lo, hi, f], i) => {
  if (i % +of !== +shard) return;
  let prev: any, prevD = -1, prevDone = false;
  for (let d = lo; d <= hi; d += 10) {
    const r: any = resolvePlan(f(d), { world: makeVirtualWorld({}) }); r.src = f(d);
    const err = [...(r.diagnostics ?? []), ...(r.levels ?? []).flatMap((l: any) => l.diagnostics)].find((x: any) => x.severity === "error");
    if (!r.ir || err) { bad[name] ??= `${d}: ${err?.message}`; prev = undefined; continue; }
    let s0: string, f0: any;
    try { s0 = emit(r, E0); f0 = facts(s0, false); } catch (e) { bad[name] ??= `${d}: ${(e as Error).message}`; prev = undefined; continue; }
    scanned++;
    if (f0.errors.length) { bad[name] ??= `${d} P0: ${f0.errors[0]}`; prev = undefined; continue; }
    const key = f0.codes.join();
    const test = (r: any, f0: any, s0: string, d: number) => {
      rows.push({ base: `${name}@${d}`, t: "e", codes: f0.codes });
      for (const t of VAR) {
        const s = emit(r, t); if (s === s0) continue;
        const g = facts(s, false); const row: any = { base: `${name}@${d}`, t: t.name };
        if (g.errors.length) row.err = g.errors.slice(0, 2);
        else { const c = multiDiff(f0.codes, g.codes), l = multiDiff(f0.lint, g.lint), h = multiDiff(f0.hints, g.hints), e = mapDiff(f0.desc, g.desc); if (c.length) row.codes = c; if (l.length) row.lint = l; if (h.length) row.hints = h; if (e.length) row.desc = e.slice(0, 8); }
        if (+moves) { const tail = [...g.desc].filter(([, v]) => TAIL.test(v)).map(([k, v]) => `${k}: ${v}`).concat(g.lint.filter((x) => TAIL.test(x))); if (tail.length) row.tail = tail.slice(0, 3); }
        if (Object.keys(row).length === 2) row.same = 1;
        rows.push(row);
      }
    };
    if (prev && prev.key !== key) { if (!prevDone) test(prev.r, prev.f0, prev.s0, prevD); test(r, f0, s0, d); prevDone = true; } else prevDone = false;
    prev = { r, f0, s0, key }; prevD = d;
  }
});
writeFileSync(out, rows.map((x) => JSON.stringify(x)).join("\n") + "\n");
console.log(JSON.stringify({ shard, templates: TPL.length, scanned, tested: rows.filter((r) => r.t === "e").length, pairs: rows.filter((r) => r.t !== "e").length, bad, s: (Date.now() - t0) / 1000 }));
