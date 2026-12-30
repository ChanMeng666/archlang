import assert from "node:assert/strict";
import { describe } from "../dist/index.js";
import { sample, counts, expose, random } from "./probe.mjs";
expose({ "src/cli/transform-check.ts": "shareEdge" });
const { shareEdge } = await import("../src/cli/transform-check.ts");
const { roomsAdjacent } = await import("../src/analyze/room-kinds.ts");
const { collinearOverlapLength, rectRing } = await import("../src/geometry/polygon.ts");
const { ringOfCircle } = await import("../src/geometry/room-ring.ts");
const rng = random(4501);
const radii = new Set();
function run(body, show) {
  const source = 'plan "P" {' + body + "}";
  sample(source);
  const s = describe(source);
  assert.ok(s.ok && s.rooms.length === 2, source);
  const [a, b] = s.rooms.map((r) =>
    r.floor_circle ? ringOfCircle({ x: r.floor_circle.cx, y: r.floor_circle.cy }, r.floor_circle.r) : r.floor_polygon,
  );
  const cli = shareEdge(a, b);
  assert.equal(cli, shareEdge(b, a));
  const out = s.rooms.map((r) => r.adjacent);
  if (show) console.log(source, JSON.stringify({ out, cli }));
  return { out, cli, a, b };
}
const triangles = [],
  circles = [],
  controls = [];
for (let i = 0; i <= 80; i++) {
  const w = i ? 600 + rng(3401) : 1000,
    h = i ? 600 + rng(3401) : 1000;
  const t = run(
    `room id=a polygon (0,0) (${w},${h}) (0,${h}) room id=b polygon (${w},${h}) (${2 * w},${2 * h}) (${2 * w},${h})`,
    !i,
  );
  if (!i) console.log("overlap mm", collinearOverlapLength(t.a[0], t.a[1], t.b[0], t.b[1], 200));
  assert.equal(t.cli, false);
  triangles.push(t.out.some((r) => r.length));
  let r = i ? 5 * (100 + rng(501)) : 1000;
  // Keep the triangle coordinates on the same random stream when a radius recurs.
  while (radii.has(r)) r = r === 3000 ? 500 : r + 5;
  radii.add(r);
  const c = run(
    `room id=a circle at (0,0) radius ${r} room id=b circle at (${(6 * r) / 5},${(8 * r) / 5}) radius ${r}`,
    !i,
  );
  assert.equal(c.cli, false);
  circles.push(c.out.some((a) => a.length));
  const y = i % 2 ? h : 0;
  const d = run(`room id=a at (0,0) size ${w}x${h} room id=b at (${w},${y}) size ${w}x${h}`, false);
  const box = { x: 0, y: 0, w, h },
    other = { ...box, x: w, y };
  assert.equal(roomsAdjacent(box, other, 200), roomsAdjacent({ ...box, poly: rectRing(box) }, other, 200));
  assert.equal(d.cli, y === 0);
  controls.push(d.out.some((a) => Boolean(a.length) !== d.cli));
}
counts("A1", triangles);
counts("A2", circles);
counts("controls", controls);
