import { readdirSync, readFileSync } from "node:fs";
const dir = process.argv[2], all = {};
for (const f of readdirSync(dir)) { let j; try { j = JSON.parse(readFileSync(`${dir}/${f}`, "utf8")); } catch { continue; }
  const a = (all[j.mode] ??= { count: {}, hits: {} });
  for (const [k, n] of Object.entries(j.count)) a.count[k] = (a.count[k] ?? 0) + n;
  for (const [k, h] of Object.entries(j.hits)) { const b = (a.hits[k] ??= { n: 0, seeds: [] }); b.n += h.n; b.seeds.push(...h.seeds); } }
for (const [m, a] of Object.entries(all)) { console.log(m, a.count); for (const [k, h] of Object.entries(a.hits).sort((x, y) => y[1].n - x[1].n)) console.log(`  ${h.n}\t${k}\t${[...new Set(h.seeds)].sort((x, y) => x - y).slice(0, 10)}`); }
