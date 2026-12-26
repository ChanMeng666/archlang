import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { compile, describe, lint, resolvePlan, clearCache } from "../../src/index.ts";

import { makeNodeWorld } from "../../src/cli/io.ts";
const root = process.cwd();
const files = execSync("git ls-files", { cwd: root, encoding: "utf8", maxBuffer: 1e8 }).trim().split("\n");
type P = { name: string; src: string; dir: string; kind: string };
const plans: P[] = [];
const block = (t: string, i: number): string | null => { // balanced braces from `plan "`
  let d = 0, on = false, q = false;
  for (let k = i; k < t.length; k++) { const c = t[k]!;
    if (c === '"') q = !q; if (q) continue;
    if (c === "#") { while (k < t.length && t[k] !== "\n") k++; continue; }
    if (c === "{") { d++; on = true; } else if (c === "}") { d--; if (on && d === 0) return t.slice(i, k + 1); } }
  return null; };
let templ = 0;
for (const f of files) {
  if (f.startsWith("dist/")) continue;
  if (!/\.(arch|md|ts|mjs|js|vue|tsx|jsonl|json|html)$/.test(f)) continue;
  const t = readFileSync(resolve(root, f), "utf8");
  if (f.endsWith(".arch")) { if (/\barc\b/.test(t) || /import/.test(t)) plans.push({ name: f, src: t, dir: dirname(resolve(root, f)), kind: "arch" }); continue; }
  if (!/\barc\s*\(|"arc"|circle/.test(t)) continue;
  if (/\.jsonl?$/.test(f) && !/arc \(/.test(t)) continue;
  const u = /\.jsonl?$/.test(f) ? t.replaceAll("\\n", "\n").replaceAll('\\"', '"') : t;
  for (const m of u.matchAll(/\bplan\s+"/g)) { const b = block(u, m.index!); if (!b || !/\barc\s*\(/.test(b)) continue; if (b.includes("${")) { templ++; continue; }
    plans.push({ name: `${f}:${u.slice(0, m.index).split("\n").length}`, src: b.replaceAll("\\n", "\n").replaceAll('\\"', '"'), dir: dirname(resolve(root, f)), kind: f.endsWith(".md") ? "fence" : f.endsWith(".ts") ? "test" : "other" }); }
}
const G = globalThis as any;
const run = (p: P, mode: any) => { G.__ARCH_JAMBS = mode; clearCache(); const world = makeNodeWorld(p.dir, root);
  const out: any = {};
  const c = compile(p.src, { world, noCache: true } as any); out.svg = c.svg; out.codes = (c.diagnostics ?? []).map((d: any) => d.code).join();
  const c2 = resolvePlan(p.src, { world } as any); out.pages = [];
  for (const l of c2.levels.length ? c2.levels.map((x: any) => x.level) : [undefined]) { try { out.pages.push(compile(p.src, { world, noCache: true, ...(l !== undefined ? { level: l } : {}) } as any).svg); } catch (e) { out.pages.push(String(e)); } }
  out.describe = JSON.stringify(describe(p.src, { world } as any)); out.sym = JSON.stringify(describe(p.src, { world, facts: ["symmetry"] } as any));
  out.lint = JSON.stringify(lint(p.src, { world } as any).map((d: any) => [d.code, d.message, d.hints])); return out; };
const rows: any[] = []; let tested = 0, bad = 0;
for (const p of plans) {
  G.__ARCH_JAMBS = undefined; clearCache();
  let r: any; try { r = resolvePlan(p.src, { world: makeNodeWorld(p.dir, root) } as any); } catch { bad++; continue; }
  const irs = r.levels.length ? r.levels.map((l: any) => l.ir ?? l) : r.ir ? [r.ir] : []; if (!irs.length) { bad++; continue; }
  tested++;
  const ops = irs.flatMap((ir: any) => (ir.elements ?? []).filter((e: any) => ["door", "window", "opening"].includes(e.kind) && e.host?.arc).map((e: any) => ({ lv: ir.level?.level, id: e.id, k: e.kind + (e.doorKind ? ":" + e.doorKind : ""), w: e.width, r: +e.host.arc.r.toFixed(1), t: e.host.thickness, derived: !!e._derived })));
  if (!ops.length) continue;
  const row: any = { name: p.name, kind: p.kind, ops, err: r.diagnostics.filter((d: any) => d.severity === "error").map((d: any) => d.code) };
  const off = run(p, undefined);
  for (const [n, m] of Object.entries({ door: { door: "parallel" }, both: { door: "parallel", opening: "parallel" }, cdoor: { door: "clear" }, cboth: { door: "clear", opening: "clear" } })) { if (!ops.some((o: any) => o.k !== "window")) continue;
    const on = run(p, m); row[n] = { svg: on.pages.filter((s: string, i: number) => s !== off.pages[i]).length + "/" + off.pages.length, describe: on.describe !== off.describe, sym: on.sym !== off.sym, lint: on.lint !== off.lint, codes: on.codes !== off.codes };
    if (on.lint !== off.lint) row[n].lintDiff = [off.lint, on.lint]; if (on.describe !== off.describe) row[n].dd = [off.describe, on.describe]; if (on.sym !== off.sym) row[n].sd = [off.sym, on.sym]; }
  rows.push(row);
}
writeFileSync(process.argv[2]!, JSON.stringify(rows, null, 1));
console.log({ candidates: plans.length, tested, bad, templatedSkipped: templ, withCurved: rows.length });
for (const r of rows) console.log(r.kind, r.name, r.err.join() , "|", r.ops.map((o: any) => `${o.lv ? "L" + o.lv + " " : ""}${o.id}[${o.k} ${o.w} r${o.r} t${o.t}]`).join(" "), "|", ["door", "both", "cdoor", "cboth"].map((n) => r[n] ? `${n}:svg${r[n].svg}${r[n].describe ? " D" : ""}${r[n].sym ? " S" : ""}${r[n].lint ? " L" : ""}${r[n].codes ? " C" : ""}` : "-").join(" "));
