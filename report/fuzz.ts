/** node --import tsx report/fuzz.ts <seed> <plans> <step mm> : two furnished rooms, compared with their seven other frames,
 *  with the second room written as a polygon, with the rooms listed the other way round, and in metres. */
import { describe, lint } from "../src/index.js";
import { D4, E0, emit, rng, type T } from "./model.js";
import { facts, multiDiff } from "./facts.js";
import { resolvePlan } from "../src/resolve-full.js";
import { makeVirtualWorld } from "../src/index.js";
void describe; void lint;
const [, , seed = "52", count = "300", step = "100", only = ""] = process.argv;
const r = rng(+seed); const S = +step;
const R = (a: number, b: number, s = S) => Math.round(a / s) * s + s * Math.floor(r() * (Math.round(b / s) - Math.round(a / s) + 1));
const pick = <X>(a: X[]): X => a[Math.floor(r() * a.length)]!;
const K: [string, number, number][] = [["bed", 1500, 2000], ["single_bed", 900, 2000], ["wardrobe", 1200, 600], ["sofa", 2000, 900], ["table", 1400, 800], ["shelf", 900, 300], ["cabinet", 1200, 500], ["desk", 1200, 600], ["armchair", 800, 800]];
const V: T[] = [...D4, { ...E0, name: "poly", poly: true }, { ...E0, name: "shuffle", shuffle: 7 }, { ...E0, name: "m", units: "m" }, { ...E0, name: "split", split: true }, { ...E0, name: "splitStatements", splitStatements: true }, { ...E0, name: "reverse", reverse: true }];
const tally: Record<string, number> = {}; const ex: Record<string, string> = {}; let plans = 0, pairs = 0, off = 0;
for (let i = 0; i < +count; i++) {
  const W = R(6000, 9000), H = R(3000, 5500), m = R(2500, W - 2500);
  const f: string[] = [];
  for (let k = 0; k < 4; k++) { const [n, w0, h0] = pick(K); const q = pick([0, 90, 180, 270]); const [w, h] = q % 180 ? [h0, w0] : [w0, h0]; const room = pick([[0, m], [m, W]]); if (room[1]! - room[0]! < w + 300 || H < h + 300) continue; f.push(`furniture ${n} at (${R(room[0]! + 100, room[1]! - w - 100, Math.min(S, 50))},${R(100, H - h - 100, Math.min(S, 50))}) size ${w}x${h} rotate ${q}`); }
  const src = `plan "P" {\n  wall id=s exterior thickness 200 { (0,0) (${W},0) (${W},${H}) (0,${H}) close }\n  wall id=m partition thickness 100 { (${m},0) (${m},${H}) }\n  room id=a at (0,0) size ${m}x${H} label "Living" uses living\n  room id=b at (${m},0) size ${W - m}x${H} label "Bedroom" uses bedroom\n  door id=d at (0,${R(700, H - 700)}) width 900 wall s hinge left swing out\n  door id=e at (${m},${R(700, H - 700)}) width ${pick([800, 900])} wall m hinge left swing ${pick(["in", "out"])}\n  window id=v at (${m + Math.round((W - m) / 2)},0) width 1200 wall s\n  ${f.join("\n  ")}\n}`;
  const ir: any = resolvePlan(src, { world: makeVirtualWorld({}) }); if (!ir.ir || ir.diagnostics.some((x: any) => x.severity === "error")) continue;
  const s0 = emit(ir, E0), a = facts(s0, false); plans++; let any = false;
  for (const t of V) { if (only && t.name !== only) continue; pairs++; const s = emit(ir, t), b = facts(s, false); for (const c of multiDiff(a.codes, b.codes)) { const k = `${t.name} ${c}`; tally[k] = (tally[k] ?? 0) + 1; ex[k] ??= `${s0}---\n${s}`; if (!/BACK_TO_ROOM/.test(c)) any = true; } }
  if (any) off++;
}
console.log(JSON.stringify({ seed, step, plans, pairs, plansWithADifference: off, tally }, null, 1));
if (process.env.SHOW) for (const k in ex) if (new RegExp(process.env.SHOW).test(k)) console.log(k, "\n" + ex[k]);
