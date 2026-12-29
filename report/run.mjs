import { limits } from "./limits.mjs";
import { extra } from "./extra.mjs";
import { gaps } from "./gaps.mjs";
import { sweep, mixed } from "./sweep.mjs";
import { solids } from "./solids.mjs";
import { turns } from "./turns.mjs";
import { topology, read } from "./topology.mjs";
const pick = process.argv[2];
const seen = new Set(),
  counts = {};
let failed = 0;
const sampledMaxMM = {};
function test(name, src, check) {
  if (pick && name !== pick) return;
  if (seen.has(src)) throw Error("duplicate source " + name);
  seen.add(src);
  if (process.argv.includes("--source")) {
    process.stdout.write(src);
    return;
  }
  const [issues, details] = check(src);
  for (const key of ["station", "windowEdge", "swing", "leader"]) {
    if (typeof details[key] === "number") sampledMaxMM[key] = Math.max(details[key], sampledMaxMM[key] ?? 0);
  }
  if (issues.length) failed++;
  for (const id of new Set(issues)) counts[id] = (counts[id] ?? 0) + 1;
  if (pick || issues.length) console.log(name, JSON.stringify(details));
}
topology(test);
turns(test);
solids(test);
gaps(test);
extra(test);
limits(test);
mixed(test, read("mixed"));
sweep(test);
if (!seen.size) throw Error("Unknown case " + pick);
if (!process.argv.includes("--source")) console.log(JSON.stringify({ plans: seen.size, failed, counts, sampledMaxMM }));
