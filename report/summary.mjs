import { readFileSync } from "node:fs";
import { make, source, seed } from "./generate.mjs";
// Read one run or newline-delimited disjoint runs. Count source-identical
// inputs once. Controls, transforms, and repeated manifestations share a base.
const runs = readFileSync(0, "utf8")
  .trim()
  .split("\n")
  .map((s) => JSON.parse(s));
const counts = {},
  seen = new Set(),
  ids = new Set(),
  first = {},
  totals = {},
  hits = {};
const add = (k, i) => {
  counts[k] = (counts[k] ?? 0) + 1;
  first[k] ??= i;
};
for (const r of runs) {
  if (r.seed !== seed) throw Error("wrong seed");
  for (const [k, n] of Object.entries(r.totals)) totals[k] = (totals[k] ?? 0) + n;
  const rows = new Map(r.rows.map(([i, ...tags]) => [i, new Set(tags)]));
  for (let i = r.start; i < r.stop; i++) {
    if (ids.has(i)) throw Error("overlap");
    ids.add(i);
    const plan = make(i),
      text = source(plan);
    if (seen.has(text)) continue;
    seen.add(text);
    const a = rows.get(i) ?? new Set();
    // An open slit is not a fully enclosed control, however small. E.5
    // explicitly permits changing the facing of a tied window after rotation.
    for (const k of a) hits[k] = (hits[k] ?? 0) + 1;
    const tee = a.has("missNib.snap") || a.has("missNib.tee");
    const turnTie = a.has("transform.facing.return");
    const issues = {
      junction: tee,
      cross: a.has("cross"),
      slot: a.has("owner.slot") && a.has("daylight"),
      return: a.has("facing") && !turnTie,
    };
    const backlog = {
      step: a.has("span.step"),
      chord: a.has("chord"),
      face: plan.nib?.meets !== false && [...a].some((k) => k.startsWith("enclosure.")),
    };
    for (const [k, hit] of Object.entries({ ...issues, ...backlog })) if (hit) add(k, i);
    const fresh = Object.values(issues).some(Boolean),
      known = Object.values(backlog).some(Boolean);
    if (fresh) add("fresh", i);
    if (known) add("backlog", i);
    if (fresh || known) add("confirmed", i);
    if (fresh && known) add("both", i);
    if (!fresh && !known) add("noCountedFinding", i);
    if (tee && plan.nib.gap < 0) add("doorPier", i);
    if (a.has("blockedFix")) add("post", i);
  }
}
console.log(JSON.stringify({ seed, totals, unique: seen.size, counts, first, hits }, null, 2));
