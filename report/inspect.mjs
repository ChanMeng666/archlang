import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { describe, describeLevel, parse } from "../dist/index.js";
import { sample, random, counts } from "./probe.mjs";
import { openingRows } from "../src/opening-schedule.ts";
// Match the playground Vite alias without another package build.
const entry = new URL("../packages/archlang-3d/src/index.ts", import.meta.url).href;
registerHooks({
  resolve(spec, ctx, next) {
    return next(spec === "@chanmeng666/archlang-3d" ? entry : spec, ctx);
  },
});
const { adaptPlan, buildMesh } = await import(entry);
const { catalogue } = await import("../playground/src/inspect-data.ts");
const rng = random(4504);
const results = [];
for (let i = 0; i <= 60; i++) {
  const w = i ? (800005 + i * 1000 + rng(100) * 10) / 1000 : 900.005;
  const kind = i % 2 ? "window" : "door";
  const source = `plan "P" {grid 0 wall id=w exterior thickness 100 {(0,0) (3000,0)} ${kind} on w at center width ${w} schedule openings}`;
  sample(source);
  const s = describe(source);
  const r = adaptPlan(source);
  assert.ok(s.ok && r.ok, source);
  const { elements } = catalogue(buildMesh(r.scene), r.scene, r.storeys, parse(source).plan, (n) =>
    describeLevel(s, n),
  );
  const row = elements.find((e) => e.kind === kind).rows.find((x) => x.name === "Width");
  const schedule = openingRows(r.storeys[0].ir.elements)[0].width;
  const microns = r.scene.levels[0].openings[0].width;
  assert.equal(w, microns / 1000);
  assert.equal(Number(schedule), Math.floor((microns + 5) / 10) / 100);
  if (!i) console.log(source, { microns, schedule, row });
  results.push(row.value !== schedule + " mm");
}
counts("R1", results);
console.log("doors, windows", ...[0, 1].map((k) => results.filter((x, i) => x && i % 2 === k).length));
const levels = [];
for (let i = 0; i < 40; i++) {
  const h = 2600 + rng(1201),
    k = 2700 + rng(1201);
  const body = "room id=a at (0,0) size 3000x3000 walls from rooms exterior 200 partition 100";
  const source = `plan "P" {height ${h} level 0 {${body}} level 1 height ${k} {${body}}}`;
  sample(source);
  levels.push(source);
  const s = describe(source),
    r = adaptPlan(source);
  assert.ok(s.ok && r.ok, source);
  const cat = catalogue(buildMesh(r.scene), r.scene, r.storeys, parse(source).plan, (n) => describeLevel(s, n));
  for (const [j, z] of [h, k].entries()) {
    const level = r.scene.levels[j],
      ir = r.storeys[j].ir;
    const floor = cat.elements.find((e) => e.kind === "floor" && e.level === j);
    assert.equal(ir.storeyHeight, z);
    assert.equal(level.storeyHeight, z * 1000);
    assert.equal(floor.rows.find((r) => r.name === "Floor to floor").value, z + " mm");
    assert.equal(ir.elevation, j ? h : 0);
    assert.equal(level.elevation, ir.elevation * 1000);
  }
}
console.log("height controls", levels.length, "plans, 0 affected");
