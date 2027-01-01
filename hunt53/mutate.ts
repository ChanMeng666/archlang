/** tsx hunt53/mutate.ts <n>: one seeded edit to an exported Plan JSON. Accepted with no diagnostic and no change to the way back = ignored without a word. */
import { compile, planJsonToArch, planToJson } from "../src/index.js";
import { plan as gen, kinds as KINDS } from "./gen.js";
import { repair } from "./repair.js";
const n = +(process.argv[2] ?? 1500); let s = 53;
const rnd = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = <T,>(l: T[]) => l[Math.floor(rnd() * l.length)]!;
const docs: any[] = [];
for (const k of KINDS) for (let i = 0; i < 12; i++) { const r = repair(gen(k, i)).src; const j: any = planToJson(r).json; if (j && planJsonToArch(j).source) docs.push(j); }
const paths = (v: any, at: string[] = []): string[][] => (v && typeof v === "object" ? Object.keys(v).flatMap((k) => [[...at, k], ...paths(v[k], [...at, k])]) : []);
// Written for reading only (the schema says so): edits there are expected to change nothing.
const OUTPUT = /floor_polygon|^edges|^input_graph|area|room_types|room_count|^verticals|^voids|^version|^units/;
const tally = new Map<string, { n: number; eg: string }>(), hit = (k: string, eg = "") => { const t = tally.get(k) ?? { n: 0, eg }; t.n++; tally.set(k, t); };
for (let i = 0; i < n; i++) {
  const doc = structuredClone(pick(docs)), before = planJsonToArch(doc).source, p = pick(paths(doc)), key = p[p.length - 1]!;
  let o = doc, inst = ""; for (const k of p.slice(0, -1)) { o = o[k]; if (o?.instance) inst = " (row of an instance)"; }
  if (!inst && OUTPUT.test(p.join("/"))) continue;
  const old = o[key], how = pick(["change", "type", "delete", "typo", "null"]), name = p.map((x) => (/^\d+$/.test(x) ? "*" : x)).join("/") + inst;
  if (how === "change") o[key] = typeof old === "number" ? old + 100 : typeof old === "string" ? `${old}x` : typeof old === "boolean" ? !old : old;
  else if (how === "type") o[key] = typeof old === "string" ? 7 : "zz"; else if (how === "null") o[key] = null; else if (Array.isArray(o)) o.splice(+key, 1); else { delete o[key]; if (how === "typo") o[`${key}z`] = old; }
  if (how === "change" && old !== null && typeof old === "object") continue;
  hit("edits"); let r: any;
  try { r = planJsonToArch(doc); } catch (e) { hit(`THROW ${how} ${name}`, String(e)); continue; }
  if (r.diagnostics.length) { hit(r.source ? "warned" : "refused"); if (r.diagnostics.some((d: any) => !d.message || /undefined|NaN|\[object/.test(d.message))) hit(`ODD MESSAGE ${how} ${name}`, r.diagnostics[0].message); if (!r.source) continue; }
  let errs: any[]; try { errs = compile(r.source).diagnostics.filter((d) => d.severity === "error"); } catch (e) { hit(`THROW compile ${name}`, String(e)); continue; }
  if (errs.some((e) => /^E_PARSE|^E_TOKEN/.test(e.code ?? ""))) hit(`BAD SOURCE ${how} ${name}`, errs[0].message);
  if (!r.diagnostics.length) hit(r.source === before ? `SILENT ${how} ${name}` : "changed the plan");
}
for (const [k, v] of [...tally].sort((a, b) => b[1].n - a[1].n)) console.log(v.n, k, v.eg.slice(0, 160));
