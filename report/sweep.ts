/** node --import tsx report/sweep.ts <shard> <of> <out.jsonl> [groups]  — every base plan against every transform. */
import { writeFileSync } from "node:fs";
import { resolvePlan } from "../src/resolve-full.js";
import { makeVirtualWorld } from "../src/index.js";
import { corpus } from "./corpus.js";
import { D4, E0, emit, tr, Unsupported, type T } from "./model.js";
import { facts, mapDiff, multiDiff } from "./facts.js";
const [, , shard = "0", of = "1", out = "sweep.jsonl"] = process.argv;
const VAR: T[] = [
  ...D4, tr(5000, -3000), tr(0.3, 0.7), tr(123456, 7.1),
  { ...E0, name: "reverse", reverse: true }, { ...E0, name: "shuffle", shuffle: 7 }, { ...E0, name: "split", split: true },
  { ...E0, name: "splitStatements", splitStatements: true }, { ...E0, name: "poly", poly: true }, { ...E0, name: "m", units: "m" },
];
const rows: any[] = []; let skipped: Record<string, number> = {};
const bases = corpus();
const t0 = Date.now();
bases.forEach((b, i) => {
  if (i % +of !== +shard) return;
  let r: any, s0: string, f0: any;
  const skip = (k: string) => { skipped[k] = (skipped[k] ?? 0) + 1; };
  try {
    r = resolvePlan(b.src, { world: makeVirtualWorld(b.files) });
    if (!r.ir) return skip("no ir");
    const bad = [...r.diagnostics, ...r.levels.flatMap((l: any) => l.diagnostics)].find((d: any) => d.severity === "error");
    if (bad) return skip("base error");
    if (!r.ir.elements.length && !r.levels.length) return skip("empty");
    s0 = emit(r, E0); f0 = facts(s0);
  } catch (e) { return skip(e instanceof Unsupported ? `unsupported: ${e.message}` : `throw ${(e as Error).message.slice(0, 80)}`); }
  if (f0.errors.length) return skip("P0 error " + f0.errors[0].slice(0, 60));
  rows.push({ base: b.name, t: "e", codes: f0.codes });
  for (const t of VAR) {
    try {
      const s = emit(r, t); if (s === s0) continue;
      const f = facts(s);
      const row: any = { base: b.name, t: t.name, same: 1 };
      if (f.errors.length) { row.err = f.errors.slice(0, 3); }
      else {
        const c = multiDiff(f0.codes, f.codes), l = multiDiff(f0.lint, f.lint), h = multiDiff(f0.hints, f.hints), d = mapDiff(f0.desc, f.desc), sc = mapDiff(f0.score, f.score);
        if (c.length) row.codes = c; if (l.length) row.lint = l; if (h.length) row.hints = h; if (d.length) row.desc = d.slice(0, 12); if (sc.length) row.score = sc;
      }
      if (Object.keys(row).length > 3) delete row.same;
      rows.push(row);
    } catch (e) { if (!(e instanceof Unsupported)) rows.push({ base: b.name, t: t.name, thrown: String((e as Error).stack).slice(0, 300) }); }
  }
  if (rows.length % 200 < 15) writeFileSync(out, rows.map((x) => JSON.stringify(x)).join("\n") + "\n");
});
writeFileSync(out, rows.map((x) => JSON.stringify(x)).join("\n") + "\n");
console.log(JSON.stringify({ shard, bases: rows.filter((r) => r.t === "e").length, pairs: rows.filter((r) => r.t !== "e").length, skipped, s: (Date.now() - t0) / 1000 }));
