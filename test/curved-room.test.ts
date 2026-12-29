/** Curved room validation and measurements against analytic examples and an independent polyline sweep. */
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { describe, resolvePlan } from "../src/index.js";
import { roomNetPerimeter } from "../src/analyze/quantities.js";
import { netAreaBands } from "../src/analyze/net-area.js";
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
  const mirror = body.replaceAll(/\((-?[\d.]+),(-?[\d.]+)\)/g, (_, x, y) => `(${-x},${y})`).replaceAll(" cw", " ccw");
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

it("prepays the pair scan even for a long straight return split into collinear pieces", () => {
  const tail = Array.from({ length: 3200 }, (_, i) => `(${1600 - i},500)`).join(" ");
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

it("agrees with dense polylines for seeded minor, major and mixed rings", () => {
  const random = rng(9741);
  const coord = () => Math.round(random() * 10000);
  let crossed = 0;
  for (let i = 0; i < 100; i++) {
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
    const hit = sampledCrossing(sides, 512);
    expect(sampledCrossing(sides, 256), path).toBe(hit);
    expect(errors(room(path)), path).toEqual(hit ? [crossing] : []);
    if (hit) crossed++;
  }
  expect(crossed).toBeGreaterThan(20);
  expect(100 - crossed).toBeGreaterThan(20);
});

const drum = (r: number) => `(${r},0) arc (${-r},0) radius ${r} cw arc (${r},0) radius ${r} cw`;
const wall = `wall exterior thickness 200 { ${drum(2900)} }`;
const quantities = (src: string) => describe(src, { facts: ["quantities"], netFloorRings: true }).quantities!;

it("retains both sides of a narrow annulus even when split arcs share snapped point keys", () => {
  for (const r of [3000.01, 3000.02, 3000.001]) {
    const expected = Math.round(2 * Math.PI * (2800 + 3000 + r));
    for (const shape of [`polygon ${drum(r)}`, `circle at (0,0) radius ${r}`]) {
      for (const body of variants(`${wall}\n room id=r ${shape}`)) {
        const src = plan(body);
        expect(errors(src)).toEqual([]);
        const q = quantities(src).rooms[0]!;
        expect(q.perimeter_net_mm, body).toBe(expected);
        expect(q.area_net_m2).toBe(24.63);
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
