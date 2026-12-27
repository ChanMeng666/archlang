// Positive and negative controls outside the random sweep.
import assert from "node:assert/strict";
import { describe, compile } from "../dist/index.js";

let count = 0;
function inspect(body) {
  const src = 'plan "Limits" {\nschedule rooms\n' + body + "\n}";
  count++;
  const d = describe(src);
  const c = compile(src, { noCache: true });
  const text = [...c.svg.matchAll(/<text\b[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]);
  return { d, c, text };
}
for (const sign of [1, -1]) {
  for (const over of [0, 1]) {
    const x = sign === 1 ? 33554432 - 4000 + over : -33554432 - over;
    const { d, c } = inspect(`room id=a at (${x},0) size 4000x4000`);
    assert.equal(d.ok, !over);
    if (over) {
      assert(d.diagnostics.some((x) => x.code === "E_OUT_OF_RANGE"));
      assert(c.diagnostics.some((x) => x.code === "E_OUT_OF_RANGE"));
    } else {
      assert.equal(d.totals.floor_area_m2, 16);
      assert.equal(d.schedule[0].net_area_m2, 16);
    }
  }
}
for (const n of [20, 21, 99, 100, 101, 200, 201]) {
  const { d, text } = inspect(Array.from({ length: n }, (_, i) => `room id=r${i} at (0,0) size 4000x4000`).join("\n"));
  const pairs = (n * (n - 1)) / 2;
  const warnings = d.diagnostics.filter((x) => x.code === "W_ROOM_OVERLAP");
  assert.equal(warnings.length, Math.min(201, pairs));
  if (pairs > 200) assert(warnings.at(-1).message.includes("and " + (pairs - 200) + " more"));
  assert.equal(d.totals.rooms, n);
  assert.equal(d.totals.floor_area_m2, 16);
  assert.equal(d.totals.net_floor_area_m2, 16);
  assert.equal(d.schedule.length, n);
  const start = text.indexOf("ROOM SCHEDULE") + 5;
  for (let i = 0; i < n; i++) {
    const no = String(i + 1).padStart(n < 100 ? 2 : 3, "0");
    assert.equal(d.schedule[i].no, no);
    assert.deepEqual(text.slice(start + 4 * i, start + 4 * i + 4), [no, "r" + i, "16.00", "16.00"]);
  }
}
// 4 room edges, then 4 edges per disjoint strip. ADR 0027 admits exactly 2,000.
for (const n of [499, 500]) {
  const walls = Array.from({ length: n }, (_, i) => {
    const x = 100 * (i + 1);
    return `wall partition thickness 20 { (${x},1000) (${x},3000) }`;
  });
  const { d, text } = inspect("room id=a at (0,0) size 60000x4000\n" + walls.join("\n"));
  assert(d.ok);
  const net = n === 499 ? (24000 - 4 * n) / 100 : undefined;
  assert.equal(d.totals.net_floor_area_m2, net);
  assert.equal(d.rooms[0].net_area_m2, net);
  assert.equal(d.schedule[0].net_area_m2, net);
  const i = text.indexOf("TOTAL");
  const value = n === 499 ? "220.04" : "-";
  assert.deepEqual(text.slice(i - 1, i + 3), [value, "TOTAL", "240.00", value]);
}
console.log(count, "boundary controls passed");
