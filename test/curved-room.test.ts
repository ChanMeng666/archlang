/** Curved room validation and measurements against analytic examples and an independent polyline sweep. */
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { applyFixes, compile, describe, resolvePlan } from "../src/index.js";
import { roomNetPerimeter } from "../src/analyze/quantities.js";
import { arcCurve, netAreaBands, regionBoundary } from "../src/analyze/net-area.js";
import { boxesMeet, curveCrossings, curvesOfLoop, ON_MM } from "../src/analyze/net-area.js";
import { type EdgeLoop, edgeStart } from "../src/geometry/band.js";
import { arcFromChord, fullCircleArc } from "../src/geometry/arc.js";
import { evaluationSteps } from "../src/ir/side-table-reads.js";
import { rng } from "./helpers/order-shuffle.js";

const plan = (body: string) => `plan "Test" {\n units mm\n ${body}\n}`;
const room = (path: string) => plan(`room id=r polygon ${path}`);
const errors = (src: string) =>
  resolvePlan(src)
    .diagnostics.filter((d) => d.severity === "error")
    .map((d) => d.code);
const crossing = "E_ROOM_POLY_SELF_INTERSECT";

// Transform the input itself, before the resolver tests it in the local frame.
function variants(body: string): string[] {
  const turn = body.replaceAll(/\((-?[\d.]+),(-?[\d.]+)\)/g, (_, x, y) => `(${-y},${x})`);
  const mirror = body
    .replaceAll(/\((-?[\d.]+),(-?[\d.]+)\)/g, (_, x, y) => `(${-x},${y})`)
    .replaceAll(/ c?cw/g, (way) => (way === " cw" ? " ccw" : " cw"));
  return [body, turn, mirror];
}

const bow = "(-20000,0) arc (20000,0) radius 20000 cw";
it("rejects both legs crossing the arc between consecutive tessellation vertices", () => {
  for (const path of variants(`${bow} (20000,-24000) (1300,-19920) (-20000,-24000)`))
    expect(errors(room(path))).toEqual([crossing]);
});

it.each([
  [`${bow} (1300,-19920)`, 229.92, 119317],
  ["(0,0) arc (6000,400) radius 100000 cw", 0.18, 12028],
] as const)("accepts the simple boundary %s even when its chords cross or collapse", (path, area, perimeter) => {
  for (const shape of variants(path)) {
    const src = room(shape);
    expect(errors(src)).toEqual([]);
    const facts = describe(src, { facts: ["quantities"] });
    expect(facts.rooms[0]!.area_m2).toBe(area);
    expect(facts.quantities!.rooms[0]!.perimeter_centreline_mm).toBe(perimeter);
  }
});

const half = "(-1000,0) arc (1000,0) radius 1000 cw";
it("counts tangencies away from joints, overlaps and a second hit on an adjacent edge", () => {
  for (const gap of [1, 0, -1]) {
    const y = -1000 - gap;
    const expected = gap > 0 ? [] : [crossing];
    expect(errors(room(`${half} (1000,${y}) (-1000,${y})`))).toEqual(expected);
    const other = y - 1000;
    expect(errors(room(`${half} (1000,${other}) arc (-1000,${other}) radius 1000 cw`))).toEqual(expected);
  }
  for (const tail of [
    "(-500,-1500)",
    "arc (0,-1000) radius 1000 ccw",
    "(1000,500) (1000,100) (-1000,500)",
    "(1000,500) (0,500) (1000,0) (-1000,500)",
  ])
    expect(errors(room(`${half} ${tail}`)), tail).toEqual([crossing]);
});

it("allows shared endpoints, repeated straight vertices and tangent joins but rejects zero true area", () => {
  for (const tail of [
    "arc (-1000,0) radius 1000 cw",
    "(1000,0) (1000,500) (0,500) (-1000,500) (-1000,0)",
    "(1000,500) arc (-1000,500) radius 1000 cw",
  ])
    expect(errors(room(`${half} ${tail}`)), tail).toEqual([]);
  expect(errors(room(`${half} arc (-1000,0) radius 1000 ccw`))).toEqual(["E_ROOM_POLY_DEGENERATE"]);
});

// One outline written from each of its vertices, forwards and backwards.
function orders(path: string): string[] {
  const steps = [...path.matchAll(/(arc )?(\([^)]*\))(?: radius ([\d.]+) (cw|ccw)( major)?)?/g)];
  const at = steps.map((m) => m[2]!);
  const edges = steps.slice(1).map((m) => (m[1] ? { tail: `radius ${m[3]}`, way: m[4]!, major: m[5] ?? "" } : null));
  if (at.at(-1) === at[0]) at.pop();
  else edges.push(null);
  const n = at.length;
  const write = (points: string[], between: typeof edges) =>
    points
      .map((_, i) => {
        const e = between[i];
        const to = points[(i + 1) % n]!;
        return e ? `arc ${to} ${e.tail} ${e.way}${e.major}` : i < n - 1 ? to : "";
      })
      .reduce((line, step) => (step ? `${line} ${step}` : line), points[0]!);
  const back = at.map((_, i) => at[(n - i) % n]!);
  const undone = edges.map((_, i) => {
    const e = edges[n - 1 - i]!;
    return e && { ...e, way: e.way === "cw" ? "ccw" : "cw" };
  });
  return at.flatMap((_, k) => [
    write([...at.slice(k), ...at.slice(0, k)], [...edges.slice(k), ...edges.slice(0, k)]),
    write([...back.slice(k), ...back.slice(0, k)], [...undone.slice(k), ...undone.slice(0, k)]),
  ]);
}

// A curve that peels off a straight edge, or off another curve, on one tangent: the outline comes
// round the curve to (0,0) and turns straight back along the other edge.
const micron = (v: number) => Math.round(v * 1000) / 1000;
type Way = "cw" | "ccw";
function peel(r: number, turned: number, other: number, angle: number, mirrored: boolean): string {
  const at = (x: number, y: number) => {
    const v = mirrored ? -y : y;
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    return `(${micron(c * x - s * v)},${micron(s * x + c * v)})`;
  };
  const to = (way: Way) => (mirrored === (way === "cw") ? "ccw" : "cw");
  const onCircle = (radius: number, a: number): [number, number] => [
    radius * Math.sin(a),
    radius - radius * Math.cos(a),
  ];
  const start = onCircle(r, turned);
  // `other`: 0 is a straight edge, a radius curves the same way as the first, a negative one the other way.
  const [x, y] = other ? onCircle(other, other > 0 ? 0.6 : -0.6) : [20000, 0];
  const second = other ? `arc ${at(x, y)} radius ${Math.abs(other)} ${to(other > 0 ? "cw" : "ccw")}` : at(x, y);
  return `${at(...start)} arc ${at(0, 0)} radius ${r} ${to("ccw")} ${second} ${at(20000, y)} ${at(20000, 20000)} ${at(start[0], 20000)}`;
}

it("accepts a curve that peels off an edge along its tangent, whichever side its rounded end falls", () => {
  const refused: string[] = [];
  for (const [r, others] of [
    [600, [0, 3000, -900]],
    [1287.5, [0, 5000, -1287.5]],
    [3000, [0, 9000, -6000]],
  ] as const)
    for (const other of others)
      for (const angle of [0, Math.PI / 2, Math.PI / 4, Math.atan2(3, 4), 0.4])
        for (const mirrored of [false, true])
          for (const turned of [0.5, 0.9, 1.1, 1.3]) {
            const src = room(peel(r, turned, other, angle, mirrored));
            if (errors(src).length) refused.push(src);
          }
  expect(refused).toEqual([]);
});

it("measures the floor beside a curve that peels off a wall", () => {
  const path = "(-3000,8000) (-3000,-600) (1345.437,-600) (1345.437,3286.196) arc (0,2000) radius 1287.5 cw (0,8000)";
  // The circle's centre is (1287.5,2000). The floor is the block to the left of the curve's far end, less
  // what is left of the straight edge above y = 2000 and outside the curve.
  const under = (w: number) => (w * Math.sqrt(1287.5 ** 2 - w * w) + 1287.5 ** 2 * Math.asin(w / 1287.5)) / 2;
  const floor = 4345.437 * 8600 - (1345.437 * 6000 - under(1287.5) - under(1345.437 - 1287.5));
  for (const shape of variants(path)) expect(describe(room(shape)).rooms[0]!.area_m2).toBeCloseTo(floor / 1e6, 2);
});

it("still rejects an edge that crosses the curve it leaves", () => {
  // The straight edge leans into the curve, so the two part by `gap` mm before they meet again.
  const lean = (gap: number) => {
    const x = (Math.sqrt(8 * gap * 1287.5) / (2 * 1287.5)) * 6000;
    return `(-3000,8000) (-3000,-600) (1345.437,-600) (1345.437,3286.196) arc (0,2000) radius 1287.5 cw (${micron(x)},8000)`;
  };
  for (const gap of [0.02, 1, 50])
    for (const path of variants(lean(gap))) expect(errors(room(path))).toEqual([crossing]);
  for (const path of variants(lean(0.005))) expect(errors(room(path))).toEqual([]);
  // Two curves of one radius that bend apart, 2.5 mm at most, and cross 100 mm from the joint.
  const curves = "(-891.471,458.447) arc (0,0) radius 1000 cw arc (-529.426,-121.167) radius 1000 cw";
  for (const path of variants(`${curves} (-3000,-121.167) (-3000,3000) (-891.471,3000)`))
    expect(errors(room(path))).toEqual([crossing]);
});

it("still rejects an edge that cuts across the far end of nearly a whole circle, beside the joint", () => {
  for (const path of variants("(2,-999.998) arc (0,-1000) radius 1000 cw major (500,-999) (500,-2000) (0,-2000)"))
    expect(errors(room(path))).toEqual([crossing]);
});

it("still rejects an edge that goes back along the one it leaves", () => {
  for (const back of [
    "(-5000,0) arc (0,-5000) radius 5000 cw arc (-1400,-4800) radius 5000 ccw (-1400,-9000) (-5000,-9000)",
    "(-5000,0) arc (0,-5000) radius 5000 cw (3000,-5000) (1000,-5000) (1000,-9000) (-5000,-9000)",
  ])
    expect(errors(room(back)), back).toEqual([crossing]);
});

it("writes one outline in every order", () => {
  expect(orders("(1,0) arc (2,0) radius 9 cw major (3,0) arc (1,0) radius 8 ccw")).toEqual([
    "(1,0) arc (2,0) radius 9 cw major (3,0) arc (1,0) radius 8 ccw",
    "(1,0) arc (3,0) radius 8 cw (2,0) arc (1,0) radius 9 ccw major",
    "(2,0) (3,0) arc (1,0) radius 8 ccw arc (2,0) radius 9 cw major",
    "(3,0) (2,0) arc (1,0) radius 9 ccw major arc (3,0) radius 8 cw",
    "(3,0) arc (1,0) radius 8 ccw arc (2,0) radius 9 cw major",
    "(2,0) arc (1,0) radius 9 ccw major arc (3,0) radius 8 cw",
  ]);
});

it("accepts the tangent joint wherever the outline starts and whichever way it runs", () => {
  for (const path of [
    // The joint first, in the middle and at the closing edge; the curve coming in and going out.
    "(3000,8000) (3000,-600) (-1345.437,-600) (-1345.437,3286.196) arc (0,2000) radius 1287.5 ccw (0,8000)",
    // Three edges: every pair shares a corner.
    "(-1345.437,3286.196) arc (0,2000) radius 1287.5 ccw (0,8000)",
    peel(3000, 0.9, 9000, 0.4, false),
    peel(1287.5, 1.1, -1287.5, Math.atan2(3, 4), true),
  ])
    for (const ring of orders(path)) expect(errors(room(ring)), ring).toEqual([]);
});

it("still rejects a three-edge outline that goes back along itself, in every order", () => {
  for (const path of [
    // Two arcs of one circle, two lines, and a line with an arc that never leaves it by 0.01 mm.
    "(1000.016,0) arc (0,1000.016) radius 1000.016 cw arc (999.984,8) radius 1000.016 ccw",
    "(0,0) (1000,0) (20,0) arc (0,0) radius 10000 cw",
    "(0,0) (100,0) arc (20,-0.001) radius 200000 cw",
  ])
    for (const shape of variants(path))
      for (const ring of orders(shape)) expect(errors(room(ring)), ring).toEqual([crossing]);
});

it("accepts an arc that goes back beside another for metres once its end is more than 0.01 mm off", () => {
  // The second arc retraces 7.85 m of the first and ends 30 degrees past its start. The floor is that
  // sector of 5 m, 6.545 m2, less the triangle (0,0) (0,1000) (-2500,4330), 1.25 m2.
  const path = "(0,5000) arc (5000,0) radius 5000 ccw arc (-2500.075,4330.141) radius 5000.05 cw (0,1000)";
  for (const shape of variants(path)) {
    const src = room(shape);
    expect(compile(src).errors, shape).toEqual([]);
    expect(describe(src).rooms[0]!.area_m2, shape).toBe(5.3);
  }
});

it("still rejects a spike past the far end of nearly a whole circle, in every order", () => {
  for (const path of [
    "(-4,0) arc (4,0) radius 1000 cw major (-5000,0.000001)",
    "(-4,0) arc (4,0) radius 1000 cw major (-5000,0)",
    "(-4,0) arc (4,0) radius 1000 cw major (-5000,-0.000001)",
  ])
    for (const shape of variants(path))
      for (const ring of orders(shape)) expect(errors(room(ring)), ring).toEqual([crossing]);
});

it("accepts the compiler's minimum radius even when the raw chord is a fraction of a micron longer", () => {
  for (const path of variants("(0,0) arc (1000.0004,0) radius 400 cw (500,-200)")) {
    const src = room(path);
    const issue = compile(src).diagnostics.find((d) => d.code === "E_ROOM_ARC_RADIUS")!;
    const fixed = applyFixes(src, issue.fixes!).output;
    expect(fixed).toBe(src.replace("radius 400", "radius 500"));
    expect(compile(fixed).errors).toEqual([]);
    expect(quantities(fixed).rooms[0]!.net_floor_rings).toHaveLength(1);
    expect(compile(fixed.replace("radius 500", "radius 501")).errors).toEqual([]);
  }
});

it("reports a crossing before zero signed area, and describes a retraced arc without counting samples", () => {
  const eight = "(-1000,0) arc (0,0) radius 500 cw arc (1000,0) radius 500 ccw";
  expect(errors(room(eight))).toEqual([crossing]);
  const ds = resolvePlan(room(`${half} arc (-1000,0) radius 1000 ccw`)).diagnostics;
  const message = ds.find((d) => d.code === "E_ROOM_POLY_DEGENERATE")!.message;
  expect(message).toContain("nonzero area");
  expect(message).not.toContain("effective vertices");
});

it("keeps the original evaluation count for curved rooms", () => {
  const tail = Array.from({ length: 2233 }, (_, i) => `(${1200 - i},500)`).join(" ");
  const result = resolvePlan(room(`${half} ${tail}`));
  expect(result.diagnostics).toEqual([]);
  expect(evaluationSteps({ ir: result.ir!, levels: result.levels })).toBe(2_510_973);
});

it("accepts a curved boundary with many corners", () => {
  const tail = Array.from({ length: 2998 }, (_, i) => `(${1500 - i},500)`).join(" ");
  expect(errors(room(`${half} ${tail}`))).toEqual([]);
});

it("compiles rooms with curved edges and many corners again", () => {
  const tail = Array.from({ length: 3200 }, (_, i) => `(${1600 - i},500)`).join(" ");
  const diagonal = tail.replaceAll(/\((-?\d+),500\)/g, (_, x) => `(${x},${2500 + Number(x)})`);
  const circle = Array.from({ length: 3200 }, (_, i) => {
    const t = (2 * Math.PI * i) / 3200;
    return `${i === 1 ? "arc " : ""}(${Math.round(1e5 * Math.cos(t))},${Math.round(1e5 * Math.sin(t))})${i === 1 ? " radius 100000 cw" : ""}`;
  });
  for (const path of [...variants(`${half} ${tail}`), `${half} ${diagonal}`, circle.join(" ")])
    expect(compile(room(path)).errors).toEqual([]);
});

const run = (n: number, point: (i: number) => string) => Array.from({ length: n }, (_, i) => point(i + 1)).join(" ");

it("compiles a curved room with many corners on adjoining sides", () => {
  const up = run(3200, (i) => `(1000,${i})`);
  const across = run(3200, (i) => `(${1000 - i},3200)`);
  expect(compile(room(`${half} ${up} ${across}`)).errors).toEqual([]);
});

it("compiles a curved room with many corners around its perimeter", () => {
  const path = [
    "(0,0) arc (1,0) radius 1 cw",
    run(2299, (i) => `(${i + 1},0)`),
    run(2300, (i) => `(2300,${i})`),
    run(2300, (i) => `(${2300 - i},2300)`),
    run(2299, (i) => `(0,${2300 - i})`),
  ];
  expect(compile(room(path.join(" "))).errors).toEqual([]);
});

it("compiles a curved room with many corners on a slant", () => {
  const tail = run(2246, (i) => (i % 2 ? `(100000,${100000 + i})` : `(0,${i})`));
  const other = run(2198, (i) => `(${1100 - i},-1500)`);
  const src = plan(`room polygon (-10,0) arc (0,0) radius 5 cw ${tail} (-10,2246)
    room polygon (-1000,-2000) arc (1000,-2000) radius 1000 cw ${other}`);
  expect(compile(src).errors).toEqual([]);
}, 30_000);

// Keep a bounded-work control.
it("keeps curved room validation within bounded work", () => {
  const tail = Array.from({ length: 3200 }, (_, i) => (i % 2 ? "(-500,-500)" : "(500,500)")).join(" ");
  expect(errors(room(`${half} ${tail}`))).toEqual(["E_STEP_LIMIT"]);
});

type Point = [number, number];
type Side = { a: Point; b: Point; radius: number; sign: number; major: boolean };

// Independent chord-frame construction. Sample each arc at equal angles and sweep
// the resulting segments in x. Strict straddles exclude tangencies and vertex hits,
// covered explicitly above. No generated case is skipped, even on parse failure.
function sampledCrossing(sides: Side[], steps: number): boolean {
  const segments: { a: Point; b: Point; side: Side }[] = [];
  for (const side of sides) {
    const { a, b, sign, radius: r, major } = side;
    const dx = b[0] - a[0],
      dy = b[1] - a[1];
    const length = Math.hypot(dx, dy);
    const h = Math.sqrt(r * r - length ** 2 / 4) * (major ? -1 : 1);
    const angle = Math.atan2(length / 2, h);
    let prev = a;
    const n = sign ? steps : 1;
    for (let k = 1; k <= n; k++) {
      const t = angle * ((2 * k) / n - 1);
      const u = 0.5 + (r * Math.sin(t)) / length;
      const v = (sign * (r * Math.cos(t) - h)) / length;
      const p: Point = k === n ? b : [a[0] + u * dx + v * dy, a[1] + u * dy - v * dx];
      segments.push(prev[0] < p[0] ? { a: prev, b: p, side } : { a: p, b: prev, side });
      prev = p;
    }
  }
  const orient = (a: Point, b: Point, c: Point) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  segments.sort((p, q) => p.a[0] - q.a[0]);
  for (const [i, { a, b, side }] of segments.entries()) {
    for (let j = i + 1; j < segments.length && segments[j]!.a[0] <= b[0]; j++) {
      const { a: c, b: d, side: other } = segments[j]!;
      if (side !== other && orient(a, b, c) * orient(a, b, d) < 0 && orient(c, d, a) * orient(c, d, b) < 0) return true;
    }
  }
  return false;
}

// Reference traversal before the sweep. Keep original indices even at the wraparound joint. It holds the
// strict rule: any second contact of two adjacent edges is a crossing, with no 0.01 mm allowance for a
// tangent corner. The seeded rings below have no such corner, so there the two rules agree.
function allPairs(sides: Side[]): boolean {
  const edges: EdgeLoop = sides.map(({ a, b, sign, major, radius }) => {
    const start = { x: a[0], y: a[1] };
    const end = { x: b[0], y: b[1] };
    return sign
      ? { t: "arc", arc: arcFromChord(start, end, radius, sign > 0 ? "cw" : "ccw", major)! }
      : { t: "line", a: start, b: end };
  });
  const curves = curvesOfLoop(edges);
  for (let i = 0; i < edges.length; i++) {
    const a = edgeStart(edges[i]!);
    for (let j = i + 1; j < edges.length; j++) {
      if (!boxesMeet(curves[i]!.box, curves[j]!.box, ON_MM)) continue;
      const b = edgeStart(edges[j]!);
      if (a.x === b.x && a.y === b.y) return true;
      const joint = j === i + 1 ? b : i === 0 && j === edges.length - 1 ? a : undefined;
      let hit = false;
      const cut = (p: typeof a) => {
        if (!joint || Math.hypot(p.x - joint.x, p.y - joint.y) > ON_MM) hit = true;
      };
      curveCrossings(curves[i]!, curves[j]!, cut, cut, ON_MM, true);
      if (hit) return true;
    }
  }
  return false;
}

it("agrees with dense polylines for seeded minor, major and mixed rings", () => {
  const random = rng(9741);
  const coord = () => Math.round(random() * 10000);
  let crossed = 0;
  for (let i = 0; i < 400; i++) {
    const points = Array.from({ length: 3 + (i % 3) }, (): Point => [coord(), coord()]);
    const sides = points.map((a, j): Side => {
      const b = points[(j + 1) % points.length]!;
      const min = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2);
      const radius = [min, 46000, min + coord()][i % 3]!;
      return { a, b, radius, sign: j && random() < 0.45 ? 0 : random() < 0.5 ? 1 : -1, major: random() < 0.3 };
    });
    const path = [
      `(${points[0]})`,
      ...sides.map(({ b, radius, sign, major }) =>
        sign ? `arc (${b}) radius ${radius} ${sign > 0 ? "cw" : "ccw"}${major ? " major" : ""}` : `(${b})`,
      ),
    ].join(" ");
    const hit = allPairs(sides);
    if (i < 100) {
      expect(sampledCrossing(sides, 512), path).toBe(hit);
      expect(sampledCrossing(sides, 256), path).toBe(hit);
    }
    expect(errors(room(path)), path).toEqual(hit ? [crossing] : []);
    if (hit) crossed++;
  }
  expect(crossed).toBeGreaterThan(20);
  expect(400 - crossed).toBeGreaterThan(20);
});

it.each([false, true])("agrees with the original traversal on seeded rings with tied coordinates (%s)", (cross) => {
  const random = rng(9816);
  for (let trial = 0; trial < 3; trial++) {
    const points: Point[] = [
      [-1200, 0],
      [1200, 0],
    ];
    for (let x = 1199; x >= -1199; x--) points.push([x, 500 + Math.floor(random() * 4)]);
    if (cross) points[1100 + trial]![1] = -1300;
    const sides = points.map(
      (a, j): Side => ({
        a,
        b: points[(j + 1) % points.length]!,
        radius: 1200,
        sign: j === 0 ? 1 : 0,
        major: false,
      }),
    );
    const hit = allPairs(sides);
    expect(hit).toBe(cross);
    const path = `(-1200,0) arc (1200,0) radius 1200 cw ${points
      .slice(2)
      .map((p) => `(${p})`)
      .join(" ")}`;
    expect(errors(room(path))).toEqual(hit ? [crossing] : []);
  }
});

it("accepts a tangent corner in a ring long enough for the sorted sweep, and still finds a crossing", () => {
  const joint: Point = [0, 2000];
  for (const cross of [false, true]) {
    const points: Point[] = [[-1345.437, 3286.196], joint, [0, 8000]];
    for (let i = 1; i <= 2400; i++) points.push([-i / 2, 8000 + (i % 4)]);
    if (cross) points[1200]![1] = 2500;
    // All pairs are checked up to 2,235 edges, and a longer ring is swept.
    expect(points.length).toBeGreaterThan(2235);
    const sides = points.map(
      (a, j): Side => ({ a, b: points[(j + 1) % points.length]!, radius: 1287.5, sign: j ? 0 : -1, major: false }),
    );
    // The strict reference refuses the ring for its tangent corner alone.
    if (!cross) expect(allPairs(sides)).toBe(true);
    // The corner between two consecutive edges, then at the closing edge.
    for (const ring of [sides, [...sides.slice(1), sides[0]!]]) {
      const path = `(${ring[0]!.a}) ${ring.map(({ b, radius, sign }) => (sign ? `arc (${b}) radius ${radius} ccw` : `(${b})`)).join(" ")}`;
      expect(errors(room(path))).toEqual(cross ? [crossing] : []);
    }
  }
});

const drum = (r: number) => `(${r},0) arc (${-r},0) radius ${r} cw arc (${r},0) radius ${r} cw`;
const wall = `wall exterior thickness 200 { ${drum(2900)} }`;
const quantities = (src: string) => describe(src, { facts: ["quantities"], netFloorRings: true }).quantities!;

it.each([
  [wall, "0.0000005,0"],
  [variants(wall)[1]!, "0,0.0000005"],
  [variants(wall)[2]!, "-0.0000005,0"],
])("keeps the inner wall perimeter of %s with the room centre at (%s)", (band, centre) => {
  const src = plan(`${band}\n room id=r circle at (${centre}) radius 2800`);
  expect(quantities(src).rooms[0]!.perimeter_net_mm).toBe(17593);
});

it("measures the lens of two nearly coincident disks within one millimetre in eight directions", () => {
  const r = 2800;
  for (const d of [1e-9, 1e-8, 1e-7, 5e-7, 9.99e-7, 1e-6, 1.001e-6, 1e-5, 1e-4]) {
    // The common chord bisects the line of centres. Each circle contributes
    // an arc of angle 2 acos(d / (2 r)) to the intersection.
    const expected = 4 * r * Math.acos(d / (2 * r));
    for (let i = 0; i < 8; i++) {
      const angle = (i * Math.PI) / 4;
      const x = (d * Math.cos(angle)).toFixed(15);
      const y = (d * Math.sin(angle)).toFixed(15);
      const src = plan(`${wall}\n room id=r circle at (${x},${y}) radius ${r}`);
      const length = quantities(src).rooms[0]!.perimeter_net_mm!;
      expect(Math.abs(length - expected), src).toBeLessThanOrEqual(1);
    }
  }
});

it("still probes both sides when half the distance to a neighbour rounds to zero", () => {
  // At x = 999000 one ulp is 2^-33 mm. Either a tangent or a one-ulp
  // gap makes both adaptive probes round back to the west point.
  const centre = { x: 1e6, y: 1e6 };
  const circle = arcCurve(fullCircleArc(centre, 1000));
  for (const gap of [0, 2 ** -33]) {
    const other = arcCurve(fullCircleArc({ x: 998600 - gap, y: centre.y }, 400));
    const probes: number[] = [];
    let length = 0;
    regionBoundary(
      [circle],
      (p) => {
        probes.push(p.x);
        return Math.hypot(p.x - centre.x, p.y - centre.y) < 1000;
      },
      centre,
      (piece) => {
        length += piece.length;
      },
      undefined,
      undefined,
      { arcChecks: 2, neighbours: [circle, other] },
    );
    expect(probes).toHaveLength(2);
    expect(probes[0]).toBeGreaterThan(999000);
    expect(probes[1]).toBeLessThan(999000);
    expect(length).toBeCloseTo(2 * Math.PI * 1000);
  }
});

it("counts one exposed arc when the room ordinate is rounded to a micron", () => {
  const body = `wall exterior thickness 200 { (0,0) arc (6000,0) radius 4000 cw }
 room id=r polygon (600,-428.334) arc (5400,-428.334) radius 3900 cw (5400,3000) (600,3000)`;
  const perimeter = 4800 + 2 * (3000 + 428.334) + 2 * 3900 * Math.asin(2400 / 3900);
  for (const shape of variants(body)) {
    const q = quantities(plan(shape)).rooms[0]!;
    expect(q.perimeter_net_mm).toBe(Math.round(perimeter));
    expect(q.net_floor_rings).toHaveLength(1);
  }
});

it("probes inside a sub-micron gap at the inner wall face without duplicating the floor ring", () => {
  for (const r of [2799.99995, 2799.99999998, 2800.00005]) {
    for (const body of variants(`${wall}\n room id=r polygon ${drum(r)}`)) {
      const q = quantities(plan(body)).rooms[0]!;
      expect(q.perimeter_net_mm).toBe(Math.round(2 * Math.PI * Math.min(r, 2800)));
      expect(q.net_floor_rings).toHaveLength(1);
      expect(q.net_floor_rings_omitted).toBeUndefined();
    }
  }
});

it("retains both sides of a narrow annulus even when split arcs share snapped point keys", () => {
  for (const r of [3000.01, 3000.02, 3000.001, 3000.00005]) {
    const expected = Math.round(2 * Math.PI * (2800 + 3000 + r));
    for (const shape of [`polygon ${drum(r)}`, `circle at (0,0) radius ${r}`]) {
      for (const body of variants(`${wall}\n room id=r ${shape}`)) {
        const src = plan(body);
        expect(errors(src)).toEqual([]);
        const q = quantities(src).rooms[0]!;
        expect(q.perimeter_net_mm, body).toBe(expected);
        expect(q.area_net_m2).toBe(24.63);
        const rings = q.net_floor_rings!;
        if (shape.startsWith("polygon")) expect(rings).toHaveLength(3);
        const radii = rings.flat().map((e) => (e.t === "arc" ? e.arc.r : null));
        expect(new Set(radii)).toEqual(new Set([2800, 3000, r]));
      }
    }
  }
});

it("counts a coincident wall face only once and omits both sides of a zero-width gap", () => {
  for (const r of [3000, 3000.01]) {
    const src = plan(
      `${wall}\n ${Array(7).fill(wall.replaceAll(" cw", " ccw")).join("\n ")}\n room id=r polygon ${drum(r)}`,
    );
    expect(errors(src)).toEqual([]);
    const exposed = r === 3000 ? 2800 : 2800 + 3000 + r;
    expect(quantities(src).rooms[0]!.perimeter_net_mm).toBe(Math.round(2 * Math.PI * exposed));
  }
});

it("distinguishes circles of equal radius by centre", () => {
  // Equal radii swap equal angles at the two crossings. The two exposed arcs
  // together span a full turn in addition to the inner wall face.
  const offset = drum(3000).replaceAll(",0)", ",0.01)");
  for (const body of variants(`${wall}\n room id=r polygon ${offset}`)) {
    expect(quantities(plan(body)).rooms[0]!.perimeter_net_mm).toBe(Math.round(2 * Math.PI * (2800 + 3000)));
  }
});

it("prepays the comparison pool before visiting any net floor piece", () => {
  const { ir } = resolvePlan(plan(`${wall}\n room id=r polygon ${drum(3000.01)}`));
  const bands = netAreaBands(ir!.walls);
  const r = ir!.elements.find((e) => e.kind === "room")!;
  const charges: number[] = [];
  let visited = 0;
  const len = roomNetPerimeter(
    r,
    bands,
    (cost) => {
      charges.push(cost);
      return cost <= 84;
    },
    () => visited++,
  );
  // Six arcs, 15 pairs. Two probes of (one band + four edges + two
  // room edges) per piece would fit 84. The interval checks must not.
  expect(charges).toEqual([15, 84 + 2 * 6]);
  expect(visited).toBe(0);
  expect(len).toBeUndefined();

  // Micron-spaced concentric arcs need only the six visitor slots.
  const grid: number[] = [];
  const length = roomNetPerimeter(
    r,
    bands,
    (cost) => grid.push(cost) <= 3,
    () => visited++,
  );
  expect(grid).toEqual([15, 96, 6]);
  expect(visited).toBe(6);
  expect(length).toBeCloseTo(2 * Math.PI * (2800 + 3000 + 3000.01));
});

it("prepays the distance scan before visiting sub-micron arc gaps", () => {
  const { ir } = resolvePlan(plan(`${wall}\n room id=r polygon ${drum(3000.00005)}`));
  const r = ir!.elements.find((e) => e.kind === "room")!;
  const prepaid: number[] = [];
  let visited = 0;
  const limited = roomNetPerimeter(
    r,
    netAreaBands(ir!.walls),
    (cost) => prepaid.push(cost) < 3,
    () => visited++,
  );
  expect(prepaid).toEqual([15, 96, 36]);
  expect(visited).toBe(0);
  expect(limited).toBeUndefined();
});

it("documents when close adds a return and measures the two-point arc without one", () => {
  const arc = "(3000,0) arc (-3000,0) radius 3000 cw";
  for (const [tail, run, area, perimeter] of [
    ["close", 9425, 13.21, 14911],
    ["(3000,0)", 15425, 12.63, 14707],
    ["(0,0) close", 15425, 12.63, 14707],
  ] as const) {
    for (const body of variants(`wall exterior thickness 200 { ${arc} ${tail} }\n room id=r polygon ${arc}`)) {
      const facts = describe(plan(body), { facts: ["walls", "quantities"] });
      expect(facts.walls![0]!.closed).toBe(tail.includes("close"));
      const q = facts.quantities!;
      expect([q.walls[0]!.length_centreline_mm, q.rooms[0]!.area_net_m2, q.rooms[0]!.perimeter_net_mm]).toEqual([
        run,
        area,
        perimeter,
      ]);
    }
  }
  const reference = readFileSync("docs/language-reference.md", "utf8")
    .split("### Wall\n")[1]!
    .split("**Every wall")[0]!;
  const analysis = readFileSync("docs/analysis.md", "utf8").split("**`length_centreline_mm`**")[1]!.split("- **")[0]!;
  for (const rule of [reference, analysis]) {
    expect(rule).toContain("`close`");
    expect(rule).toMatch(/at least three points/);
  }
});
