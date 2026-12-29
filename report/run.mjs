import { matrix } from "./matrix.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compile, describe, lint } from "../dist/index.js";

const seed = 40;
const selected = process.argv[2];
const plans = new Map();
const totals = new Map();
const source = (name) => readFileSync(new URL(`./${name}.arch`, import.meta.url), "utf8").trim();
const log = (name, data) => console.log(name, JSON.stringify(data));

// Count unique plan texts, including controls. A failed suggested edit is evidence on
// the original plan. Do not silently treat a parse error as a successful lint run.
function check(group, name, src, test, expectedError) {
  if (selected && selected !== group) return;
  if (selected && process.argv.includes("--source")) console.log(src);
  const d = describe(src, {
    facts: group === "turn" ? ["stairs", "clearances"] : group === "return" ? ["stairs", "egress"] : ["stairs"],
  });
  const errors = d.diagnostics.filter((x) => x.severity === "error");
  assert.deepEqual(
    errors.map((x) => x.code),
    expectedError ? [expectedError] : [],
    name,
  );
  const result = test(d, errors.length ? [] : lint(src), src);
  const hit = Boolean(result);
  assert(!plans.has(src), `Duplicate input ${name}`);
  plans.set(src, hit);
  const row = totals.get(group) ?? { plans: 0, affected: 0 };
  row.plans++;
  if (hit) row.affected++;
  totals.set(group, row);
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
const front = entry.match(/ {4}wall[\s\S]*?width 1000\n/)[0];
for (const [from, to, broken, fixed] of [
  [-1, 7, "ddu", "udu"],
  [7, -1, "duu", "dud"],
]) {
  const template = from === -1 ? entry : entry.replace(front, "").replace("level 7 {", "level 7 {\n" + front);
  for (const dirs of [broken, fixed]) {
    let i = 0;
    const p = template.replace(/dir (up|down)/g, () => (dirs[i++] === "u" ? "dir up" : "dir down"));
    check("entry", "entrance on " + from + " " + dirs, p, (d, ws) => {
      const entrance = d.levels.find((l) => l.level === from).access.rooms[0];
      assert.equal(entrance.reachable, true);
      assert.equal(entrance.depthFromEntrance, 1);
      if (dirs === fixed) {
        assert.deepEqual(d.vertical.reachable_levels, [-1, 2, 7]);
        return assert.deepEqual(ws, []);
      }
      const far = ws.find((w) => w.level === to && w.code === "W_NO_ENTRANCE");
      assert.deepEqual(d.vertical.reachable_levels, [from]);
      assert(far.message.includes("room nobody can walk to on level " + from));
      return { entrance, message: far.message, hint: far.hints[0] };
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
check(
  "car",
  "with dir",
  car.replace("{ }", `{ ${run} dir down }`),
  (d) => {
    const e = d.diagnostics.find((x) => x.code === "E_PARSE");
    log("rejected edit", [e.code, e.message]);
  },
  "E_PARSE",
);
check("car", "without dir", car.replace("{ }", `{ ${run} }`), (d, warnings) => {
  assert.deepEqual(d.vertical.connections[0].levels, [-1, 2]);
  assert(!warnings.some((x) => x.code === "W_STAIR_UNMATCHED"));
});

const trip = source("return");
const extension = "elevator id=c at (5000,2600) size 1000x1000";
const onward = trip
  .replace("level 2 {", `level 2 { ${extension}`)
  .replace("level 7 {", `level 4 { room id=other at (4000,0) size 4000x4000 ${extension} }\n  level 7 {`);
const express = trip.replace(/(level 2 \{[\s\S]*?)elevator id=a[^\n]*/, "$1");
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
for (const plan of [
  turn,
  turn.replace(/ {2}opening.*/, ""),
  turn.replace(" head 2100", ""),
  turn.replace("thickness 100", "thickness 100 height 2300"),
]) {
  check("turn", "turn landing", plan, (d, ws) => {
    const stair = d.stairs[0];
    const landing = stair.landings[0];
    const clearance = d.clearances.stairs[0].landings.find((l) => l.end === "turn");
    const solid = !plan.includes("opening");
    assert.equal(landing.level_mm, (12 * 3600) / (12 + 6));
    assert.equal(stair.riser_mm, 200);
    assert.equal(clearance.clear_mm, solid ? 0 : 1000);
    assert.equal(
      ws.some((w) => w.code === "W_STAIR_NO_LANDING"),
      solid,
    );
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
    assert.deepEqual(
      d.levels.map((l) => l.stairs[0].risers),
      [12, 12],
    );
    assert.deepEqual(
      ws.map((w) => w.code),
      [code],
    );
    const hint = ws[0].hints[0];
    for (const [, from, to] of hint.matchAll(/from `(flight [^`]+)` to `(flight [^`]+)`/g)) {
      assert.equal(edited.split(from).length, 3);
      edited = edited.replaceAll(from, to);
    }
    assert.notEqual(edited, original);
    return { height, hint };
  });
  check("counts", "paste", edited, (d, ws) => {
    assert.deepEqual(
      ws.map((w) => w.code),
      ["W_SHAFT_FOOTPRINT_MISMATCH"],
    );
    assert.deepEqual(
      d.levels.map((l) => l.stairs[0].flights[0].risers),
      [first, 6],
    );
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

// Pairing controls. Level numbers do not stand for distances.
const single = source("single");
const flight = single.match(/stair.*/)[0];
const pair = single.replace("{ }", "{ " + flight.replace("up", "down") + " }");
const placed = source("placed");
const aligned = placed.replace("at (1000,5200) mirror y", "at (1000,1000)");
const miss = "W_STAIR_UNMATCHED";
const dir = "W_STAIR_DIR_MISMATCH";
const shape = "W_SHAFT_FOOTPRINT_MISMATCH";
for (const [name, plan, expected] of [
  ["unlabelled", 'plan "Stop" { ' + flight + " }", []],
  ["one labelled level", single.replace("level 6 { }", ""), [[miss, -4]]],
  ["missing upper", single, [[miss, -4]]],
  ["same id as room", single.replace("{ }", "{ room id=s at (0,0) size 6000x6000 }"), [[miss, -4]]],
  [
    "two ids",
    pair.replace("s at (0,0) size 1000x4200 dir down", "t at (0,0) size 1000x4200 dir down"),
    [
      [miss, -4],
      [miss, 6],
    ],
  ],
  ["lower down", pair.replace("dir up", "dir down"), [[dir, -4]]],
  ["upper up", pair.replace("dir down", "dir up"), [[dir, 6]]],
  ["matched", pair, []],
  ["anonymous", single.replace(" id=s", ""), [[miss, -4]]],
  ["two generated ids", pair.replaceAll(" id=s", ""), []],
  ["opposite ends", placed, [[shape, 6]]],
  ["same placement", aligned, []],
]) {
  check("stops", name, plan, (d, ws) => {
    const actual = ws.filter((w) => [miss, dir, shape].includes(w.code)).map((w) => [w.code, w.level]);
    assert.deepEqual(actual, expected, name);
    if (name === "two generated ids") assert.equal(d.vertical.connections[0].id, "stair_1");
    if (name === "opposite ends") assert(ws[0].hints[0].includes("same `mirror` and `rotate`"));
    if (selected) log(name, actual);
  });
}
const oneWay = source("oneway");
for (const flip of [true, false]) {
  const s = flip ? oneWay : oneWay.replace("at (1000,5200) mirror y", "at (1000,1000)");
  check("oneway", "mirrored=" + flip, s, (d, ws) => {
    const [lower, upper] = d.levels.map((l) => l.verticals[0].bbox);
    assert.deepEqual(lower, upper);
    assert.deepEqual(ws, []);
    const result = compile(s);
    assert.deepEqual(result.errors, []);
    const tips = result.pages.map((page) => {
      const [a, b, label] = page.scene.nodes
        .filter((n) => n.layerName === "A-FLOR-STRS")
        .map((n) => n.prim)
        .slice(-3);
      assert.equal(label.value, "UP");
      assert.deepEqual(a.a, b.a);
      return [a.a.x, a.a.y];
    });
    assert.deepEqual(tips, [
      [1500, 1112],
      [1500, flip ? 5088 : 1112],
    ]);
    if (selected) log("UP tips", tips);
  });
}

const elevator = entry.replaceAll(/escalator (.*) dir \w+/g, "elevator $1");
for (const skip of [false, true]) {
  const s = skip ? elevator.replace(/(level 2 \{[\s\S]*?) {4}elevator[^\n]+/, "$1") : elevator;
  check("stops", "car skip=" + skip, s, (d, ws) => {
    const levels = skip ? [-1, 7] : [-1, 2, 7];
    assert.deepEqual(d.vertical.connections[0].levels, levels);
    assert.deepEqual(d.vertical.reachable_levels, levels);
    assert.deepEqual(
      ws.filter((w) => w.code === "W_NO_ENTRANCE").map((w) => w.level),
      skip ? [2] : [],
    );
  });
}

const passed = source("passed");
for (const [y, h, missing] of [
  [0, 0, true],
  [1000, 7000, false],
  [1000, 2500, true],
  [3500, 2000, false],
]) {
  const s = h
    ? passed.replace("level 2 height 2800 {", "level 2 height 2800 { void id=v at (1000," + y + ") size 1000x" + h)
    : passed;
  check("past", "opening " + y + "+" + h, s, (d, ws) => {
    assert.equal(d.stairs[0].riser_mm, 215.385);
    assert.deepEqual(
      ws.filter((w) => w.code === "W_STAIR_NO_VOID").map((w) => w.level),
      missing ? [2] : [],
    );
  });
}
const datum = source("counts").replace("2700", "2400").replace("level -2", "datum level 3 level -2");
for (const skip of [false, true]) {
  const s = skip ? datum.replace("level 3 {", "level 0 height 3000 { } level 3 {") : datum;
  check("past", "datum skip=" + skip, s, (d) => {
    const t = d.stairs[0];
    assert.equal(t.riser_mm, skip ? 450 : 200);
    const landing = t.landings[0];
    assert.equal(landing.after_riser, 6);
    if (skip) assert.equal(landing.level_omitted, "skips-storey");
    else assert.equal(landing.level_mm, -1200);
  });
}

const door = source("door");
for (const [lift, head, depth] of [
  ["high 500", false, null],
  ["high 500", true, 1900],
  ["high 2400", true, null],
  ["high 2399", true, 1],
  ["vertical", false, 0],
  ["vertical", true, 0],
]) {
  const s = door.replace("high 500", lift).replace(" head 2400", head ? " head 2400" : "");
  check(
    "panel",
    lift + " head=" + head,
    s,
    (d) => {
      if (depth === null) {
        const e = d.diagnostics.find((x) => x.code === "E_DOOR_LIFT");
        assert(e.hints[0].includes(head ? "lift vertical" : "head <mm>"));
        if (selected) log("repair", e.hints);
        return;
      }
      const l = d.doors[0].lift;
      assert.equal(l.overhead_depth_mm, depth);
      if (head) assert.equal(l.headroom_mm, 1600);
      else assert.equal(l.headroom_omitted, "no-height");
    },
    depth === null ? "E_DOOR_LIFT" : undefined,
  );
}

// Interpretation open. These three plans stay out of the confirmed numerator.
const cap = source("cap");
const slab = cap.replace(/ {4}void.*/, "");
for (const [label, p, mm, to] of [
  ["void", cap, 300, "clear"],
  ["solid", slab, 300, "clear"],
  ["no room above panel", slab.replace("q at (0,0)", "q at (0,3000)"), 1100, "ceiling"],
]) {
  check("cap", label, p, (d) => {
    const l = d.doors[0].lift;
    assert.deepEqual([l.headroom_mm, l.headroom_to], [mm, to]);
    if (selected) log(label, l);
  });
}

assert(plans.size, "Unknown group");
const affected = [...plans.values()].filter(Boolean).length;
if (!selected) {
  assert.deepEqual([plans.size, affected], [400, 16]);
  log("groups", Object.fromEntries(totals));
}
log("summary", { seed, plans: plans.size, affected });
