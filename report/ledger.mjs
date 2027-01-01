// node report/ledger.mjs FILE|SEED [rule…]: what `archlang3d build --json` lists under `assumptions`
import { existsSync, readFileSync } from "node:fs";
import { plan } from "./gen.mjs";
import { read } from "./measure.mjs";
const [f, ...rules] = process.argv.slice(2);
const r = read(existsSync(f) ? readFileSync(f, "utf8") : plan(+f).src);
const n = {};
for (const a of r.mesh.assumptions) if (!rules.length || rules.some((q) => a.rule.includes(q))) rules.length ? console.log(JSON.stringify(a)) : (n[a.rule] = (n[a.rule] ?? 0) + 1);
if (!rules.length) console.log(n);
