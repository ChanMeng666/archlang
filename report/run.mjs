// node report/run.mjs examples | node report/run.mjs FILE…
import { readFileSync, readdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { makeNodeWorld } from "../packages/archlang-3d/dist/node.js";
import { compare } from "./compare.mjs";
import { read } from "./measure.mjs";
let files = process.argv.slice(2);
if (files[0] === "examples") files = readdirSync("examples").filter((f) => f.endsWith(".arch")).sort().map((f) => `examples/${f}`);
for (const file of files) {
  const r = read(readFileSync(file, "utf8"), makeNodeWorld(dirname(resolve(file))));
  if (!r.levels) { console.log(file, JSON.stringify(r.refusal ?? r.errors.map((e) => `${e.code} ${e.message}`))); continue; }
  const { out, stat } = compare(r, { net: true });
  console.log(`${file}: ${out.length} differences ${JSON.stringify(stat)} ${r.warnings.map((w) => w.code).join(" ")}`);
  for (const o of out) console.log(`  L${o.level} ${o.what} at ${JSON.stringify(o.at)}: plan ${o.plan}; 3D ${o.model}`);
}
