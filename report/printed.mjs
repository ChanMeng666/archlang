import * as A from "../dist/index.js";
import { make, source } from "./generate.mjs";
import { chains } from "./checks.mjs";
// Read the numbers the plan actually draws. Chain spans precede the separate
// radius and thickness call-outs, in synthDims order.
const start = Number(process.argv[2] ?? 0),
  stop = Number(process.argv[3] ?? 4000);
const totals = { start, stop, chains: 0, figures: 0, missing: 0, rounding: 0, sums: 0, axisChanges: 0 };
for (let i = start; i < stop; i++) {
  const m = make(i);
  let s = source(m);
  const fixes = A.compile(s).diagnostics.flatMap((d) =>
    d.code.endsWith("_OFF_WALL") ? A.rankFixes(d.fixes ?? []).slice(0, 1) : [],
  );
  s = A.applyFixes(s, fixes, { maxApplicability: "machine-applicable" }).output;
  let axes;
  for (const mode of ["all", "walls", "overall", "rooms", "rooms clear"]) {
    const ir = A.resolvePlan(s.replace("dims auto all", "dims auto " + mode)).ir;
    const sc = A.toScene(ir);
    const output = sc.nodes.filter((n) => n.layer === "dims" && n.prim.t === "text").map((n) => n.prim.value);
    const expected = chains(ir, sc, mode);
    if (mode === "rooms") axes = JSON.stringify(expected.map((q) => q.ticks));
    if (mode === "rooms clear" && axes !== JSON.stringify(expected.map((q) => q.ticks))) totals.axisChanges++;
    let cursor = 0;
    for (const q of expected) {
      totals.chains++;
      let sum = 0;
      for (const mm of q.mm) {
        totals.figures++;
        const num = Number(output[cursor++]);
        if (!Number.isFinite(num)) totals.missing++;
        if (Math.abs(num - mm) > 0.00501) totals.rounding++;
        sum += num;
      }
      if (Math.abs(sum - q.sum) > 0.00501) {
        totals.sums++;
        totals.example ??= { i, mode, q, sum };
      }
    }
  }
}
console.log(JSON.stringify(totals));
