import { matrix } from "./matrix.mjs";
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
  const d = describe(src, { facts: group === "turn" ? ["stairs", "clearances"] : group === "return" ? ["stairs", "egress"] : ["stairs"] });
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
const front = entry.match(/    wall[^]*?width 1000\n/)[0];
for (const [from, to, broken, fixed] of [[-1,7,"ddu","udu"],[7,-1,"duu","dud"]]) {
  const template = from === -1 ? entry : entry.replace(front,"").replace("level 7 {", "level 7 {\n"+front);
  for (const dirs of [broken, fixed]) {
    let i=0;
    const p = template.replace(/dir (up|down)/g, () => dirs[i++] === "u" ? "dir up" : "dir down");
    check("entry", "entrance on "+from+" "+dirs, p, (d,ws)=>{
      const entrance = d.levels.find(l=>l.level===from).access.rooms[0];
      assert.equal(entrance.reachable,true);
      assert.equal(entrance.depthFromEntrance,1);
      if (dirs===fixed) {
        assert.deepEqual(d.vertical.reachable_levels,[-1,2,7]);
        return assert.deepEqual(ws,[]);
      }
      const far = ws.find(w=>w.level===to && w.code==="W_NO_ENTRANCE");
      assert.deepEqual(d.vertical.reachable_levels,[from]);
      assert(far.message.includes("room nobody can walk to on level "+from));
      return {entrance, message:far.message,hint:far.hints[0]};
    });
  }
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

const headWarning = (ws) => ws.find((w) => w.code === "W_STAIR_HEAD_VOID");
const wide = source("wide");
for (const length of [4200, 4190]) {
  const s = wide.replace("1500x4200 dir down", `1500x${length} dir down`);
  check("wide", `upper length ${length}`, s, (_, ws) => {
    assert.equal(Boolean(headWarning(ws)), length === 4190);
    if (length === 4200) return { codes: ws.map((w) => w.code) };
    log("shorten far end", headWarning(ws).message);
  });
}
check("wide", "equal widths", wide.replace("width 900", "width 1500"), (_, ws) => {
  assert(headWarning(ws).message.includes("1500 mm short"));
});

const probe = source("probe");
for (const x of [700, 800]) {
  for (const open of [false, true]) {
    let s = probe.replaceAll("700,", `${x},`);
    if (open) s = s.replace("level 3 {", `level 3 { void id=h at (100,2000) size ${x - 100}x1000`);
    check("probe", `x=${x} hole=${open}`, s, (_, ws) => {
      const codes = ws.map((w) => w.code);
      assert.equal(codes.includes("W_STAIR_NO_VOID"), !open && x === 800);
      if (!open && x === 700) return { codes };
    });
  }
}

const near = source("near");
const farHole = "void id=far at (0,500) size 1000x200";
const nearHole = "void id=near at (0,1200) size 1000x300";
const swapped = near.replace(farHole, "@").replace(nearHole, farHole).replace("@", nearHole);
for (const s of [near, swapped, near.replace(farHole, ""), near.replace(farHole, "").replace(nearHole, "")]) {
  check("near", s === near ? "far first" : s === swapped ? "near first" : "remove hole", s, (_, ws) => {
    const w = headWarning(ws);
    if (!s.includes(nearHole)) return assert(!w);
    assert(w.message.includes(s === near ? "ends 800 mm" : "ends 0 mm"));
    if (s === near) return { message: w.message, hint: w.hints[0] };
    if (selected) log("recheck", w.message);
  });
}

const turn = source("turn");
for (const plan of [turn, turn.replace(/  opening.*/, ""), turn.replace(" head 2100", ""),
  turn.replace("thickness 100", "thickness 100 height 2300")]) {
  check("turn", "turn landing", plan, (d, ws) => {
    const stair = d.stairs[0];
    const landing = stair.landings[0];
    const clearance = d.clearances.stairs[0].landings.find((l) => l.end === "turn");
    const solid = !plan.includes("opening");
    assert.equal(landing.level_mm, 12 * 3600 / (12 + 6));
    assert.equal(stair.riser_mm, 200);
    assert.equal(clearance.clear_mm, solid ? 0 : 1000);
    assert.equal(ws.some((w) => w.code === "W_STAIR_NO_LANDING"), solid);
    if (plan === turn) return { landing, clearance, head: d.openings[0].head, codes: ws.map((w) => w.code) };
  });
}

const kinds = source("kinds");
const square = source("square");
for (const [base, edit] of [
  [kinds, kinds.replace("elevator id=s at (0,0) size 1200x3000", "stair id=s at (0,0) size 1200x3000 dir down")],
  [square, square.replace("at (1000,0) rotate 90", "at (0,0)")],
]) {
  for (const s of [base, edit]) {
    check("mismatch", s === kinds ? "kind" : s === square ? "axis" : "corrected", s, (d, ws) => {
      const [lo, hi] = d.levels.map((l) => l.verticals[0].bbox);
      assert.deepEqual(lo, hi);
      const w = ws.find((x) => x.code === "W_SHAFT_FOOTPRINT_MISMATCH");
      if (s === edit) return assert(!w);
      assert(w.hints[0].includes("same footprint"));
      return { lo, hi, hint: w.hints[0] };
    });
  }
}

for (const height of [2700, 3300]) {
  const original = source("counts").replace("2700", String(height));
  const code = height === 2700 ? "W_STAIR_RISER_TOO_HIGH" : "W_STAIR_TOO_STEEP";
  const first = height === 2700 ? 7 : 8;
  let edited = original;
  check("counts", code, original, (d, ws) => {
    assert.deepEqual(d.levels.map((l) => l.stairs[0].risers), [12, 12]);
    assert.deepEqual(ws.map((w) => w.code), [code]);
    const hint = ws[0].hints[0];
    for (const [, from, to] of hint.matchAll(/from `(flight [^`]+)` to `(flight [^`]+)`/g)) {
      assert.equal(edited.split(from).length, 3);
      edited = edited.replaceAll(from, to);
    }
    assert.notEqual(edited, original);
    return { height, hint };
  });
  check("counts", "paste", edited, (d, ws) => {
    assert.deepEqual(ws.map((w) => w.code), ["W_SHAFT_FOOTPRINT_MISMATCH"]);
    assert.deepEqual(d.levels.map((l) => l.stairs[0].flights[0].risers), [first, 6]);
    log("after paste", ws[0].message);
  });
  check("counts", "match upper count", edited.replace("risers 6", `risers ${first}`), (_, ws) => {
    assert.deepEqual(ws, []);
  });
}
matrix(check, seed);

const edge = source("edge");
const cut = edge.replace(/polygon.*/, "at (0,0) size 5000x5000 void id=v at (1000,3100) size 4000x400");
for (const [label, s, issue] of [
  ["notch to 3500", edge, true],
  ["notch to 3599", edge.replaceAll("3500", "3599"), true],
  ["notch to 3601", edge.replaceAll("3500", "3601"), false],
  ["same cut as void", cut, false],
]) {
  check("edge", label, s, (d, ws) => {
    assert.deepEqual(ws, []);
    const q = d.levels[1].circulation.rooms.find((r) => r.roomId === "q");
    assert.deepEqual([q.walkDistanceMm, q.bottleneckClearWidthMm], issue ? [5100, 700] : [3500, 900]);
    if (issue) return q;
    if (selected) log(label, q);
  });
}

assert(plans.size, "Unknown group");
log("summary", { seed, plans: plans.size, affected: [...plans.values()].filter(Boolean).length });
