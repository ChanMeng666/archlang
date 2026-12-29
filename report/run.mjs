import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, lint } from "../dist/index.js";

const seed = 40;
const selected = process.argv[2];
const plans = new Map();
const source = (name) => readFileSync(new URL(`./${name}.arch`, import.meta.url), "utf8").trim();
const log = (name, data) => console.log(name, JSON.stringify(data));

// Count unique plan texts, including controls. A failed suggested edit is evidence on
// the original plan. Do not silently treat a parse error as a successful lint run.
function check(group, name, src, test, expectedError) {
  if (selected && selected !== group) return;
  const d = describe(src, { facts: ["stairs"] });
  const errors = d.diagnostics.filter((x) => x.severity === "error");
  assert.deepEqual(errors.map((x) => x.code), expectedError ? [expectedError] : [], name);
  const result = test(d, errors.length ? [] : lint(src), src);
  const hit = Boolean(result);
  assert(!plans.has(src), `Duplicate input ${name}`);
  plans.set(src, hit);
  if (hit || selected) log(name, result || "control");
}
const entry = source("entry");
for (const fixed of [false, true]) {
  const plan = fixed ? entry.replace("dir down", "dir up") : entry;
  check("entry", fixed ? "middle up" : "original", plan, (d, warnings) => {
    const w = warnings.find((x) => x.code === "W_NO_ENTRANCE" && x.level === 7);
    const levels = d.vertical.reachable_levels;
    assert.deepEqual(levels, fixed ? [-1, 2, 7] : [-1, 2]);
    assert.equal(Boolean(w), !fixed);
    if (!w) return;
    assert(w.hints[0].includes("level -1 as `dir up`"));
    assert.equal(d.vertical.connections[0].stops[0].dir, "up");
    return { levels, hint: w.hints[0] };
  });
}
const car = source("car");
const run = "elevator id=e at (0,0) size 1500x1800";
check("car", "original", car, (_, warnings) => {
  const w = warnings.find((x) => x.code === "W_STAIR_UNMATCHED");
  assert(w.hints[0].includes("`dir`"));
  return w.hints;
});
check("car", "with dir", car.replace("{ }", `{ ${run} dir down }`), (d) => {
  const e = d.diagnostics.find((x) => x.code === "E_PARSE");
  log("rejected edit", [e.code, e.message]);
}, "E_PARSE");
check("car", "without dir", car.replace("{ }", `{ ${run} }`), (d, warnings) => {
  assert.deepEqual(d.vertical.connections[0].levels, [-1, 2]);
  assert(!warnings.some((x) => x.code === "W_STAIR_UNMATCHED"));
});

assert(plans.size, "Unknown group");
log("summary", { seed, plans: plans.size, affected: [...plans.values()].filter(Boolean).length });
