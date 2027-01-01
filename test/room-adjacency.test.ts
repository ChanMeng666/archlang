/** Room adjacency needs a shared boundary run, including on a curve. */
import { expect, it } from "vitest";
import { compile, describe, feedbackForResult, makeVirtualWorld, validateIntent } from "../src/index.js";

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
  const source = pair("circle at (0,0) radius 2000 uses living", "circle at (4000,0) radius 2000 uses bedroom");
  const brief = { adjacency: { requiredEdges: { "living-room": ["bedroom"] }, source: "join the rooms" } };
  const result = validateIntent(source, brief);
  expect(result.assertions[0]!.contact).toEqual({
    kind: "no-shared-wall",
    a: "a",
    b: "b",
    touch: "unmeasured",
    via: [],
  });
  const [prompt] = feedbackForResult(result);
  expect(prompt).toContain("Contact at a point was not measured");
  expect(prompt).not.toContain("no door can join them directly");
  expect(prompt).toContain("`door at (x,y) width <mm>`");
  for (const width of [800, 900]) {
    const door = prompt!.split("`")[1]!.replaceAll("(x,y)", "(2000,0)").replaceAll("<mm>", String(width));
    const wall = "wall partition thickness 100 { (2000,-1200) (2000,1200) }";
    const joined = source.replaceAll("}", `  ${wall}\n  ${door}\n}`);
    expect(compile(joined).errors).toEqual([]);
    expect(validateIntent(joined, brief).violations).toEqual([]);
    check(joined, false);
  }
});

it.each(["(3536,3536)", "(0,5100)"])("excludes arc endpoint contact with a shifted centre from %s", (end) => {
  const a = "polygon (0,-5000) arc (5000,0) radius 5000 cw (0,0)";
  const b = `polygon (5000,0) arc ${end} radius 5000 cw (6000,6000) (6000,0)`;
  check(pair(a, b), false);
});

it("allows for a rounded arc centre and charges its offset against the partition tolerance", () => {
  const cap = "polygon (3536,-3536) arc (5000,0) radius 5000 cw (8000,0) (8000,-3536)";
  check(pair("circle at (0,0) radius 5000", cap), true);
  check(pair("circle at (0,0) radius 5000", cap), false, 0);
  check(pair("circle at (0,0) radius 4801", cap), true);
  check(pair("circle at (0,0) radius 4800", cap), false);
});

it("uses the same boundary rule for circles and pairs of semicircles", () => {
  const forms = (x: number) => [
    `circle at (${x},0) radius 2000`,
    `polygon (${x - 2000},0) arc (${x + 2000},0) radius 2000 cw arc (${x - 2000},0) radius 2000 cw`,
  ];
  for (const a of forms(0)) {
    for (const distance of [3999, 4000, 201, 200, 0.125, 0]) {
      for (const b of forms(distance)) check(pair(a, b), distance <= 200);
    }
  }
});

it("recognises successive chords tracing the rim, in either direction", () => {
  const rim = Array.from({ length: 48 }, (_, i) => {
    const angle = (i * Math.PI) / 24;
    return `(${(2000 * Math.cos(angle)).toFixed(9)},${(2000 * Math.sin(angle)).toFixed(9)})`;
  });
  const circle = "circle at (0,0) radius 2000";
  check(pair(circle, `polygon ${rim.join(" ")}`), true);
  check(pair(circle, `polygon ${rim.slice().reverse().join(" ")}`), true);
  check(pair(circle, `polygon ${rim.join(" ")}`), false, 4);
  check(pair(circle, `polygon ${rim[0]} ${rim[1]} (3000,0)`), false);
});

it("does not turn a split tangent into a faceted rim", () => {
  check(
    pair("circle at (0,0) radius 2000", "polygon (2000,-0.01) (2000,0) (2000,0.01) (3000,1000) (3000,-1000)"),
    false,
  );
});

it("keeps decimal arcs meeting at one endpoint separate after translation", () => {
  check(
    pair(
      "polygon (20000000.1,9998999.85) arc (20001000.45,10000000.2) radius 1000.35 cw (20000000.1,10000000.2)",
      "polygon (20001000.45,10000000.2) arc (20000000.1,10001000.55) radius 1000.35 cw " +
        "(20000000.1,10001200.62) (20001200.52,10001200.62) (20001200.52,10000000.2)",
    ),
    false,
  );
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
