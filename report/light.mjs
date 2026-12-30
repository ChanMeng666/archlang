import assert from "node:assert/strict";
import { mark, meter, totals } from "./check.mjs";
const a = "room id=a at (0,0) size 3000x3000 uses living";
const b = "room id=b at (3000,0) size 3000x3000 uses bedroom";
const pair = [
  [a, b],
  [b, a],
].map(
  (rooms) => `plan "P" {
  ${rooms.join("\n  ")}
  wall id=x exterior thickness 200 { (0,0) (0,3000) }
  wall id=y partition thickness 100 { (3000,0) (3000,3000) }
  window on x at 70% width 1200
  window on y at 70% width 1200
  door on y at 20% width 900
  door on x at 20% width 900
}`,
);
assert.deepEqual(
  pair.map((s) => {
    const r = meter(s, "generic", ["R7", "R12"]);
    return [r.validity.pass, r.R7.score, r.R12.score, r.score];
  }),
  [
    [true, 1, 1, 0.875],
    [true, 1, 0.5, 0.8125],
  ],
);
mark("L1", ...pair);
const upper = `plan "P" {
  level 0 "L" height 3000 {}
  level 1 "U" height 3000 {
    ${a}
    walls from rooms exterior 200 partition 100
    window id=w on a.top width 1000
  }
}`;
const r = meter(upper, "generic", ["R7", "R12"]);
assert.deepEqual(
  [r.R7, r.R12].map((row) => row.evidence[0].level),
  [1, 0],
);
mark("L2", upper);
const empty = 'plan "P" {}';
for (const profile of ["generic", "uk-residential-advisory", "us-residential-advisory", "cn-residential-advisory"]) {
  const t = meter(empty, profile, ["R7"]);
  assert.equal(t.score, null);
  assert.match(t.R7.message, /at least 8 %/);
  if (profile.startsWith("cn")) {
    assert.match(t.R7.source, /1\/7/);
    mark("L3", empty);
  }
}
totals();
