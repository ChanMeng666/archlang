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
  const d = describe(src, { facts: group === "return" ? ["stairs", "egress"] : ["stairs"] });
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

const trip = source("return");
const extension = "elevator id=c at (5000,2600) size 1000x1000";
const onward = trip.replace("level 2 {", `level 2 { ${extension}`).replace("level 7 {",
  `level 4 { room id=other at (4000,0) size 4000x4000 ${extension} }\n  level 7 {`);
const express = trip.replace(/(level 2 \{[^]*?)elevator id=a[^\n]*/, "$1");
for (const plan of [trip, onward, express]) {
  check("return", plan === trip ? "return" : plan === onward ? "onward" : "express", plan, (d, ws) => {
    const q = d.levels[1].access.rooms.find((r) => r.id === "q");
    const exit = d.egress.rooms.find((r) => r.id === "q").no_route;
    const levels = d.vertical.reachable_levels;
    const other = d.levels.find((l) => l.level === 4)?.access.rooms[0].reachable;
    assert.equal(q.reachable, plan === express);
    assert.equal(exit, "lift-only");
    if (plan === express) {
      assert.equal(q.depthFromEntrance, 1);
      return;
    }
    if (plan === onward) assert.equal(other, true);
    assert(ws.some((w) => w.level === 2 && w.code === "W_ROOM_UNREACHABLE"));
    return { levels, q, other, exit };
  });
}

assert(plans.size, "Unknown group");
log("summary", { seed, plans: plans.size, affected: [...plans.values()].filter(Boolean).length });
