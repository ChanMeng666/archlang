/** Room adjacency needs a shared boundary run, including on a curve. */
import { expect, it } from "vitest";
import { compile, describe, makeVirtualWorld, validateIntent } from "../src/index.js";

const pair = (a: string, b: string) => `plan "Pair" {
  units mm
  room id=a ${a}
  room id=b ${b}
}`;

function check(source: string, adjacent: boolean, adjacencyTolMm?: number) {
  const d = describe(source, { adjacencyTolMm });
  expect(d.ok, JSON.stringify(d.diagnostics)).toBe(true);
  expect(d.rooms.map((r) => [r.id, r.adjacent, r.adjacent_omitted])).toEqual([
    ["a", adjacent ? ["b"] : [], undefined],
    ["b", adjacent ? ["a"] : [], undefined],
  ]);
}

const tangent = pair("circle at (0,0) radius 2000", "circle at (4000,0) radius 2000");

it("excludes external and internal tangency in both directions", () => {
  expect(compile(tangent).diagnostics).toEqual([]);
  check(tangent, false);
  check(pair("circle at (0,0) radius 2000", "circle at (100,0) radius 1900"), false);
  check(pair("circle at (0,0) radius 2000", "circle at (4000.001,0) radius 2000"), false);
  check(pair("circle at (0,0) radius 1500", "circle at (2100,2800) radius 2000"), false);
});

it("does not offer a shared wall for an unmet intent at a tangent", () => {
  const result = validateIntent(
    pair("circle at (0,0) radius 2000 uses living", "circle at (4000,0) radius 2000 uses bedroom"),
    { adjacency: { requiredEdges: { "living-room": ["bedroom"] }, source: "join the rooms" } },
  );
  expect(result.assertions[0]!.contact).toEqual({
    kind: "no-shared-wall",
    a: "a",
    b: "b",
    touch: "unmeasured",
    via: [],
  });
});

it("excludes a straight tangent parallel to a tessellation chord", () => {
  // Rotate the tangent x = 2000 halfway between successive circle vertices.
  const angle = Math.PI / 48;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const point = (x: number, y: number) => `(${x * c - y * s},${x * s + y * c})`;
  check(
    pair("circle at (0,0) radius 2000", `polygon ${point(2000, -1000)} ${point(3000, 0)} ${point(2000, 1000)}`),
    false,
  );
});

it("keeps a shared subarc even when the rooms have no matching chord", () => {
  // (200, -4998) and (0, -5002) lie on the same circle. The short arc fits inside one chord.
  const cap = "polygon (200,-4998) arc (0,-5002) radius 5002 ccw (0,-6000) (200,-6000)";
  check(pair("polygon (-5002,0) arc (5002,0) radius 5002 cw (0,1000)", cap), true, 0);
  check(pair("circle at (0,0) radius 5002", cap), true, 0);
  check(pair("circle at (0,0) radius 4802", cap), true, 200);
  check(pair("circle at (0,0) radius 4802", cap), false, 199);
});

it("separates adjoining sweeps and keeps a run across the angle seam", () => {
  const quarter = "polygon (0,-5000) arc (5000,0) radius 5000 cw (0,0)";
  check(pair(quarter, "polygon (5000,0) arc (0,5000) radius 5000 cw (6000,6000) (6000,0)"), false);
  const west = "polygon (-3000,4000) arc (-3000,-4000) radius 5000 cw (0,0)";
  check(pair(west, "polygon (-3000,-4000) arc (-5000,0) radius 5000 ccw (-6000,0) (-6000,-4000)"), true, 0);
  check(pair(quarter, "at (0,0) size 5000x3000"), true, 0);
});

it("distinguishes a corner from a short run at the partition tolerance", () => {
  const rect = "at (0,0) size 4000x4000";
  check(pair(rect, "at (4000,4000) size 3000x3000"), false);
  check(pair("at (0,0.3) size 4000x4000.3", "at (4000,4000.6) size 3000x3000"), false);
  check(pair(rect, "at (4000,3999.9999999) size 3000x3000"), true);
  const poly = "polygon (0,0) (4000,0) (4000,2000) (4000,4000) (0,4000)";
  const next = (y: number) => `polygon (4200,${y}) (8000,4000) (8000,8000) (4200,8000)`;
  check(pair(poly, next(3999.9999999999995)), false);
  check(pair(poly, next(3999.9999)), true);
  check(pair(poly, next(3999.9999)), false, 199);
});

it("keeps tangent rooms separate in rotated and reflected imports upstairs", () => {
  const world = makeVirtualWorld({ "pair.arch": tangent });
  const d = describe(
    `plan "Tower" {
    import "pair.arch" as unit
    level 1 { room id=base at (0,0) size 4000x4000 }
    level 2 {
      place unit() as left at (0.25,0.5) rotate 90
      place unit() as right at (15000,0) mirror x
    }
  }`,
    { world },
  );
  expect(d.ok, JSON.stringify(d.diagnostics)).toBe(true);
  expect(d.levels!.map((l) => l.rooms.map((r) => [r.id, r.adjacent]))).toEqual([
    [["base", []]],
    [
      ["left.a", []],
      ["left.b", []],
      ["right.a", []],
      ["right.b", []],
    ],
  ]);
});
