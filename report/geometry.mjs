import assert from "node:assert/strict";
import { validateIntent, repair, lint, describe } from "../dist/index.js";
import { cli, counter, random, plan, read } from "./common.mjs";

const rand = random(2302),
  counts = counter();
let falsePass = 0,
  falseFail = 0;
for (let i = 0; i < 512; i++) {
  // Tenths of mm times mm, always an exact half mm². Translate only x.
  const w = 20001 + 2 * i,
    h = 2005 + 10 * rand(200),
    x = 1 + rand(10000);
  const s = plan("room id=a at (" + x / 10 + ",0) size " + w / 10 + "x" + h);
  const mm2 = Math.floor((w * h + 5) / 10);
  let bad = false;
  for (const upper of [true, false]) {
    const band = upper ? { max: (mm2 - 1) / 1e6, source: "cap" } : { min: mm2 / 1e6, source: "floor" };
    const it = {
      roomsInclude: [{ concept: "a", areaM2: band }],
      totalAreaM2: band,
      roomDimensions: [{ room: "a", sizeMm: { w: w / 10, h, source: "rectangle" } }],
    };
    const r = validateIntent(s, it);
    const a = r.assertions.map((a) => a.pass);
    assert.equal(a.length, 4);
    assert(a[0] && a[3] && a[1] === a[2]);
    if (r.ok !== !upper) {
      bad = true;
      if (upper) falsePass++;
      else falseFail++;
    }
  }
  counts.add(s, bad && "D");
}
console.log({ falsePass, falseFail });
for (let i = 0; i < 96; i++) {
  const half = 60 + rand(80),
    y = 500 + i,
    w = 500 + rand(300),
    gap = rand(2) ? 0 : 200;
  const s = plan(
    "wall partition thickness " +
      2 * half +
      " { (0,0) (0,3000) }\n" +
      "furniture box at (" +
      (w + gap) +
      "," +
      y +
      ") size 1000x800\n" +
      "furniture id=b box at (0," +
      y +
      ") size " +
      w +
      "x800",
  );
  assert(describe(s).ok);
  const r = repair(s);
  // x=2200 is right of both the wall face and the first box (right <=1999).
  const control = s.replace("id=b box at (0,", "id=b box at (2200,");
  assert(describe(control).ok && !lint(control).length && !repair(control).unresolved.length);
  const impossible = r.unresolved.some((u) => u.reason.includes("can't be placed without conflict"));
  if (!impossible) assert(!lint(r.source).length);
  counts.add(s, impossible && "E");
}
console.log(counts.result());
for (const b of ["min", "max"]) {
  const opt = " --intent report/" + b + ".json";
  const v = cli("validate report/shift.arch" + opt);
  console.log("D", v.ok, v.intent.satisfied, v.intent.total, v.intent.violations);
  const score = cli("score report/shift.arch --brief report/" + b + ".json");
  console.log("score", score.score);
  const origin = cli("validate -" + opt, read("shift.arch").replace("(0.1,0)", "(0,0)"));
  console.log("origin", origin.ok, origin.intent.satisfied);
}
const rr = cli("repair report/cycle.arch");
console.log("E", rr.changed, rr.unresolved);
const moved = read("cycle.arch").replace("(0,800)", "(2000,800)");
console.log("witness", cli("validate - --strict", moved).summary, cli("repair -", moved).unresolved);
