// Exhaustive finite ranges, no random state. The oracle uses integer ticks.
import assert from "node:assert/strict";
import { compile, describe, lint } from "../dist/index.js";

const [filter, which, side] = process.argv.slice(2);
const sources = new Set();
const failures = new Set();
const counts = {};
function check(kind, row, bodies, measure, expected) {
  if (filter && filter !== kind) return;
  if (which !== undefined && +which !== row) return;
  counts[kind] ??= { groups: 0, drawings: 0, affected: 0, wrong: 0 };
  const stats = counts[kind];
  stats.groups++;
  let affected = false;
  const results = bodies.map((body, j) => {
    const source = `plan "P" {\n${body}\n}`;
    const tag = "ABCDEFGHIJ"[j];
    assert(!sources.has(source));
    sources.add(source);
    const c = compile(source),
      d = describe(source),
      l = lint(source);
    assert(c.svg && d.ok, source);
    const actual = measure(c.svg, d);
    const wrong = expected !== undefined && actual !== expected;
    if (wrong) {
      failures.add(source);
      stats.wrong++;
      affected = true;
    }
    stats.drawings++;
    if (side && side === tag) console.log(source);
    return { tag, actual, svg: c.svg, lint: l.map((v) => v.code).sort() };
  });
  if (kind === "G1") {
    // B is the literal midpoint, C the exact snapped control. The projections must agree.
    const [a, b, c] = results;
    assert.equal(b.svg, c.svg);
    assert.deepEqual(b.lint, c.lint);
    assert.deepEqual(a.lint, c.lint);
    if (a.svg !== c.svg) {
      assert.notEqual(a.actual, c.actual);
      failures.add(`plan "P" {\n${bodies[0]}\n}`);
      stats.wrong++;
      affected = true;
    }
  } else if (kind === "G2") {
    assert.equal(results[1].actual, expected);
    assert.equal(results[0].svg, results[2].svg);
    assert.equal(results[0].svg === results[1].svg, !affected);
  }
  if (affected) stats.affected++;
  if (filter && !side && (affected || which !== undefined)) {
    console.log(
      kind,
      row,
      results.map((r) => r.actual),
      expected ?? results[2].actual,
    );
  }
}

for (let i = 0; i < 100; i++) {
  const x = 2100 + 200 * (i % 20),
    y = 1800 + 800 * Math.floor(i / 20);
  const points = ["on w at center", `at (${x / 2},${y / 2})`, `at (${(x + 100) / 2},${y / 2})`];
  check(
    "G1",
    i,
    points.map(
      (p) => `grid 100
wall id=w exterior thickness 200 { (0,0) (${x},${y}) }
door ${p} width 800`,
    ),
    (svg) => svg.match(/<g id="A-DOOR".*?<polygon points="([^ ]+)/s)[1],
  );
}
for (let n = 100; n < 160; n++) {
  const width = (n * 254) / 10,
    h = 3302;
  const room = `room id=a at (0,0) size ${width}x${h}\nroom id=b`;
  // Exact tenths of a mm. A half-step at positive x always goes to step n+1.
  check(
    "G2",
    n,
    [
      `${room} right-of a gap 12.7 size 3048x${h}`,
      `${room} at (${(n * 254 + 127) / 10},0) size 3048x${h}`,
      `strip right at (0,0) gap 12.7 height ${h} { room id=a size ${width} room id=b size 3048 }`,
    ].map((b) => "grid 25.4\n" + b),
    (svg, d) => {
      const x = Number([...svg.matchAll(/<polygon points="([^,]+),/g)][1][1]);
      assert.equal(Math.round(x * 10), Math.round(d.rooms[1].bbox.x * 10));
      return Math.round(x * 10);
    },
    254 * (n + 1),
  );
}
check(
  "V1",
  0,
  Array.from(
    { length: 10 },
    (_, i) => `component c() {
room id=a at (0,0) size 1200x3000
room id=b right-of a size 1200x3000
void polygon (100,500) (1600,500) (1600,2500) (1100,2500) (1100,1500) (100,1500)
}
place c() as k at (${i / 10},0)`,
  ),
  (_svg, d) => {
    assert.equal(d.voids[0].area_m2, 2);
    return d.voids[0].room;
  },
  "k.a",
);
for (let i = 10; i < 20; i++) {
  check(
    "F1",
    i,
    [i, i + 1240].map((x) => `fence { (${x / 10},0) (${(x + 9000) / 10},0) }`),
    (svg, d) => {
      assert.equal(d.fences[0].length_mm, 900);
      return [...svg.matchAll(/<line x1="([^"]+)" y1="-[^"]+" x2="\1"/g)].length;
    },
    3,
  );
}
if (!side) {
  assert(sources.size > 0);
  console.table(counts);
  console.log({ unique: sources.size, wrong: failures.size });
}
