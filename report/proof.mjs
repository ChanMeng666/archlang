import assert from "node:assert/strict";
import { checkFidelity, proveInfeasible } from "../eval/fidelity.ts";
import { validateIntent, feedbackForResult } from "../dist/index.js";
import { cli, counter, plan, random, read } from "./common.mjs";

const rand = random(23),
  counts = counter();
function mixed(m2, cap) {
  return [
    ...["bedroom", "kitchen"].map((concept, i) => ({
      id: "R" + i,
      kind: "room-area",
      op: "at-least",
      concept,
      m2,
      quote: concept,
    })),
    { id: "T", kind: "total-area", op: "at-most", m2: cap, quote: "total" },
  ];
}
function room(x, w, h, label = "Bedroom") {
  return "room at (" + x + ",0) size " + w + "x" + h + ' label "' + label + '"';
}
const hasProof = (result) => result.violations.some((v) => v.code === "E_INTENT_INFEASIBLE");
for (let i = 0; i < 128; i++) {
  // One shared label, one floor, integral hundredths of a square metre.
  const k = 200 + i,
    h = 1 + rand(4),
    area = k * h;
  const s = plan(room(0, k * 10, h * 1000, rand(2) ? "Bedroom Kitchen" : "Kitchen Bedroom"));
  const min = area - rand(10),
    cap = area + rand(area + 10);
  const req = mixed(min / 100, cap / 100);
  const checked = checkFidelity(s, req);
  assert(checked.ok && checked.checks.every((c) => c.measured === area / 100));
  counts.add(s, proveInfeasible(req).length && "A");
}
for (let i = 0; i < 256; i++) {
  // Compare a decimal gap of 0, 5, 10 or 15 thousandths to the strict 10/1000 rule.
  const n = 1000 + i,
    gap = rand(4) * 5;
  const s = plan(room(0, n, 1000));
  const brief = {
    roomsInclude: [{ concept: "bedroom", areaM2: { min: n / 1000, source: "floor" } }],
    totalAreaM2: { max: (n - gap) / 1000, source: "cap" },
  };
  const r = validateIntent(s, brief);
  assert.deepEqual(
    r.assertions.map((a) => a.pass),
    [true, true, gap === 0],
  );
  const shouldProve = gap > 10;
  counts.add(s, hasProof(r) !== shouldProve && "B");
}
for (let i = 0; i < 128; i++) {
  const n = 1 + rand(4),
    max = 1 + rand(3);
  const rows = Array.from({ length: n }, (_, j) => room(j * 5000, 3000 + i, 2000 + rand(1000)));
  const s = plan(rows.join("\n"));
  const brief = { roomsInclude: [{ concept: "bedroom", count: { max } }] };
  const r = validateIntent(s, brief);
  assert.deepEqual(
    r.assertions.map((a) => a.pass),
    [n <= max],
  );
  const add = feedbackForResult(r).some((f) => f.startsWith("Add a room"));
  if (add) assert(!validateIntent(plan([...rows, room(n * 5000, 2000, 2000)].join("\n")), brief).ok);
  counts.add(s, n > max && add && "C");
}
console.log(counts.result());
const req = mixed(4, 4);
console.log("A", req, proveInfeasible(req), checkFidelity(read("mixed.arch"), req));
for (const f of ["edge", "extra"]) {
  const res = cli("validate report/" + f + ".arch --intent report/" + f + ".json --feedback");
  console.log(f, res.intent);
  if (f === "edge") console.log("score", cli("score report/edge.arch --brief report/edge.json"));
}
const after = read("extra.arch").replace("}", room(6000, 2000, 2000) + "\n}");
console.log("C after", cli("validate - --intent report/extra.json --feedback", after).intent);
