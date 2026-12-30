import assert from "node:assert/strict";
import { describe } from "../dist/index.js";
import { mark, meter, totals } from "./check.mjs";

// Keep the score rounded as specified. Compare the count and prose to the unrounded facts.
const windowCase =
  'plan "P" {room id=a at (0,0) size 3200x4200 uses living walls from rooms exterior 200 partition 100 window on a.top width 799.99 }';
const aspectCase = 'plan "P" { room id=a at (0,0) size 6000.1x3000 uses living }';
const windowSummary = describe(windowCase);
assert.equal(windowSummary.windows[0].width, 799.99);
assert.equal(windowSummary.rooms[0].net_area_m2, 12);
assert(79999 * 1200 < 12_000_000 * 8);
assert(60001 > 30000 * 2);
for (const [s, id] of [
  [windowCase, "R7"],
  [aspectCase, "R9"],
]) {
  const c = meter(s, "generic", [id])[id];
  assert.deepEqual([c.score, c.measured], [1, { num: 1, den: 1 }]);
  mark("T1", s);
}
for (const width of [4998, 4999, 5000]) {
  const s = `plan "P" { room id=a at (0,0) size ${width}x3000 uses living room id=b at (${width},0) size 2000x3000 uses hall walls from rooms exterior 200 partition 100 door between a and b at center width 900 }`;
  assert.equal(meter(s, "generic", ["R16"]).R16.score, width === 4998 ? 0 : null);
}
totals();
