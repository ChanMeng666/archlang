/**
 * Walls, curved ones above all, that run almost ALONG another boundary: the joined outline still closes.
 *
 * A curve grazing a face, or meeting another curve end to end, puts two separate boundaries
 * within `SNAP_MM` of each other for some millimetres. The classification took anything that
 * near for the edge it was reading, stepped over the sliver between them, and kept or dropped
 * one edge too many, so a loop came back open and a renderer drew its closing edge straight
 * across the plan. No diagnostic said so. `settle` (`src/geometry/joinery-settle.ts`) sets those edges right.
 *
 * Two laws, over a repeatable scatter of each junction at mixed thicknesses, both turn
 * directions and any rotation, with coordinates written to 0.001 mm and to coarser steps:
 *
 *  - every loop of the outline, of each group's fill and of a split's fills ends where it began;
 *  - round a point clear of every boundary the outline turns once if it is inside a band and no opening, and
 *    not at all otherwise; and so do the groups' fills together, and a split's. Never twice: a second loop
 *    inside the first looks right filled nonzero and comes out hollow in a DXF hatch, which counts parity.
 *
 * One case is known to break the second, and is pinned below: a wall drawn again about 0.015 to 0.02 mm out,
 * square on.
 */

import { describe, expect, it } from "vitest";
import type { Point } from "../src/ast.js";
import { meterDraw } from "../src/draw-meter.js";
import { distPointToArc } from "../src/geometry/arc.js";
import { type EdgeLoop, edgeEnd, edgeLength, edgeStart, loopWinding } from "../src/geometry/band.js";
import { joinWalls } from "../src/geometry/joinery.js";
import {
  CERTAIN,
  type Doubt,
  NEAR,
  SETTLE_WORK,
  STEPPED_OVER,
  type Way,
  settle,
} from "../src/geometry/joinery-settle.js";
import { distPointToSegment } from "../src/geometry.js";
import { compile, describe as describePlan } from "../src/index.js";
import { joinWallSet } from "../src/wall-lowering.js";
import { type WallSpec, renderWalls } from "./helpers/arbitrary-joinery.js";

/** A small repeatable generator (Park-Miller), so a red run reproduces. */
function scatter(seed: number): { num: () => number; pick: <T>(from: readonly T[]) => T } {
  let s = seed;
  const num = (): number => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
  return { num, pick: (from) => from[Math.floor(num() * from.length)]! };
}
type Random = ReturnType<typeof scatter>;

const THICKNESS = [50, 75, 100, 150, 215, 325] as const;
const TURNS = ["cw", "ccw"] as const;
/** The steps per mm coordinates are written to: a plan's own grid may be much coarser than 0.001 mm. */
let grid = 1000;
const P = (x: number, y: number): Point => ({ x: Math.round(x * grid) / grid, y: Math.round(y * grid) / grid });
const straight = (a: Point, b: Point, thickness: number): WallSpec => ({
  points: [a, b],
  thickness,
  closed: false,
  group: "x",
  openings: [],
});
/** A curve from a to b, its radius raised to the least that spans them. */
const curve = (a: Point, b: Point, thickness: number, radius: number, dir: "cw" | "ccw"): WallSpec => ({
  ...straight(a, b, thickness),
  arc: { radius: Math.ceil(Math.max(radius, Math.hypot(a.x - b.x, a.y - b.y) / 2) * 1e3) / 1e3, dir },
});

const X = 2000;
const Y = 1900;
const host = (r: Random): WallSpec => straight(P(X, 0), P(X, 3600), r.pick(THICKNESS));
/** Off true by nothing, by about the fusing distance, by a little, or by a lot. */
const slack = (r: Random): number => (r.num() - 0.5) * r.pick([0, 0.02, 2, 120]);
const halfCircle = (r: Random, y: number): WallSpec => {
  const radius = 300 + r.num() * 500;
  const side = r.pick([1, -1]);
  return curve(P(X + 2 * radius * side, y), P(X, y + slack(r)), r.pick(THICKNESS), radius, r.pick(TURNS));
};
const circle = (r: Random, x: number, radius: number): WallSpec[] => {
  const a = P(x - radius, Y);
  const b = P(x + radius, Y);
  const t = r.pick(THICKNESS);
  return [curve(a, b, t, radius, "cw"), curve(b, a, t, radius, "cw")];
};

const FAMILIES: Record<string, (r: Random) => WallSpec[]> = {
  "a half circle landing mid-wall": (r) => [host(r), halfCircle(r, Y)],
  "a curve ending at a wall's end, in line with it": (r) => {
    const radius = 300 + r.num() * 500;
    const side = r.pick([1, -1]);
    return [
      straight(P(X, 3600), P(X, Y), r.pick(THICKNESS)),
      curve(P(X + 2 * radius * side, Y + slack(r)), P(X, Y), r.pick(THICKNESS), radius, side > 0 ? "ccw" : "cw"),
    ];
  },
  "a quarter circle, tangent or a few degrees off it": (r) => {
    const radius = 300 + r.num() * 500;
    const side = r.pick([1, -1]);
    const wider = radius * (1 + r.pick([0, r.num() * 0.1]));
    return [
      host(r),
      curve(P(X + radius * side, Y - radius), P(X, Y), r.pick(THICKNESS), wider, side < 0 ? "cw" : "ccw"),
    ];
  },
  "a circle touching a wall, or lying along its faces": (r) => {
    const h = host(r);
    const radius = 300 + r.num() * 400;
    const away = r.pick([0, h.thickness / 2, -h.thickness / 2, h.thickness / 2 + 50, h.thickness / 2 - 50]);
    return [h, ...circle(r, X + r.pick([1, -1]) * (radius + away) + slack(r) / 100, radius)];
  },
  "a circle in two halves, alone": (r) => circle(r, X, 300 + r.num() * 400),
  "several curves landing on one wall": (r) => [
    host(r),
    ...[900, 1300, 1700].map((y) => halfCircle(r, y + 200 * r.num())),
  ],
  "a tangent curve and its host, each with an opening": (r) => {
    const radius = 700 + r.num() * 600;
    const side = r.pick([1, -1]);
    const end = P(X, Y + (r.num() - 0.5) * 0.04);
    return [
      { ...host(r), openings: [{ t: 0.15 + r.num() * 0.05, width: 900 }] },
      {
        ...curve(P(X + 2 * radius * side, Y), end, r.pick(THICKNESS), radius, r.pick(TURNS)),
        openings: [{ t: 0.3 + r.num() * 0.4, width: 700 }],
      },
    ];
  },
  "two straight walls a hair off parallel": (r) => {
    const lean = (r.num() - 0.5) * r.pick([1e-5, 1e-4, 1e-3, 1e-2]);
    const run = 1500 + r.num() * 2000;
    const x = X + r.pick([0, r.num() * 0.03, r.num(), 50]);
    return [host(r), straight(P(x, 1000), P(x + run * lean, 1000 + run), r.pick(THICKNESS))];
  },
  "a wall drawn twice, a hair out": (r) => {
    const first = host(r);
    const off = (): number => (r.num() - 0.5) * r.pick([0.02, 0.05, 0.08]);
    return [first, straight(P(X + off(), off()), P(X + off(), 3600 + off()), first.thickness)];
  },
  "a partition beside a landing": (r) => {
    const side = r.pick([1, -1]);
    const y = (): number => Y + (r.num() - 0.5) * 300;
    return [host(r), halfCircle(r, Y), straight(P(X, y()), P(X + 800 * side, y()), r.pick(THICKNESS))];
  },
  "two half circles almost on top of each other": (r) => {
    const radius = 1000 + r.num() * 2000;
    const off = (): number => r.num() * 0.02;
    return [
      curve(P(X - radius, Y), P(X + radius, Y), r.pick(THICKNESS), radius * 1.01, "cw"),
      curve(P(X - radius + off(), Y), P(X + radius + off(), Y), r.pick(THICKNESS), radius * 1.01, "cw"),
    ];
  },
  // Card RM8.1e: corners too far apart for the interner to fuse, faces near enough for it to.
  "an L whose second leg starts 0.015 to 0.022 mm off the first's end": (r) => {
    const apart = 0.015 + 0.007 * r.num();
    const slip = (r.num() - 0.5) * 0.02;
    const run = Math.sqrt(apart * apart - slip * slip) * r.pick([1, -1]);
    // Mostly along one leg, so one pair of faces is within the fusing distance; or any way at all.
    const any = r.num() * 2 * Math.PI;
    const [dx, dy] = r.pick([
      [run, slip],
      [slip, run],
      [apart * Math.cos(any), apart * Math.sin(any)],
    ] as const);
    const turn = r.pick([Math.PI / 2, -Math.PI / 2, 0.2 + 2.6 * r.num()]);
    const leg = 1000 + r.num() * 2000;
    const first = r.pick(THICKNESS);
    // Not through `P`: at a coarser step the offset under test would round away.
    const a = { x: X + dx, y: Y + dy };
    return [
      straight({ x: X - 1500, y: Y }, { x: X, y: Y }, first),
      straight(a, { x: a.x + leg * Math.cos(turn), y: a.y + leg * Math.sin(turn) }, r.pick([first, r.pick(THICKNESS)])),
    ];
  },
  "a large curve tangent to a long wall": (r) => {
    const radius = 5000 + r.num() * 40000;
    return [
      straight(P(X, -60000), P(X, 60000), r.pick(THICKNESS)),
      curve(
        P(X + radius, Y - radius),
        P(X, Y + 3 * r.num()),
        r.pick(THICKNESS),
        radius * (1 + 0.01 * r.num()),
        r.pick(TURNS),
      ),
    ];
  },
};

/** The families whose offset is finer than the coarser steps: always written to 0.001 mm. */
const FINE = new Set(["an L whose second leg starts 0.015 to 0.022 mm off the first's end"]);

const turned = (specs: readonly WallSpec[], th: number): WallSpec[] =>
  specs.map((s) => ({
    ...s,
    points: s.points.map((p) => P(p.x * Math.cos(th) - p.y * Math.sin(th), p.x * Math.sin(th) + p.y * Math.cos(th))),
  }));

const runLength = (loops: readonly EdgeLoop[]): number => loops.flat().reduce((n, e) => n + edgeLength(e), 0);
const opened = (loops: readonly EdgeLoop[]): number =>
  loops.filter((l) => {
    const a = edgeStart(l[0]!);
    const b = edgeEnd(l[l.length - 1]!);
    return a.x !== b.x || a.y !== b.y;
  }).length;
const turns = (loops: readonly EdgeLoop[], p: Point): number => loops.reduce((n, l) => n + loopWinding(l, p), 0);
const inside = (loops: readonly EdgeLoop[], p: Point): boolean => turns(loops, p) !== 0;

/** Each family's cases; half of them turned, one in three of all by a quarter turn exactly. */
const CASES = 200;

describe("a wall running almost along another boundary", () => {
  for (const [name, make] of Object.entries(FAMILIES)) {
    it(`closes every loop, on the solid the bands cover: ${name}`, () => {
      const r = scatter(20261223);
      let clear = 0;
      for (let n = 0; n < CASES; n++) {
        grid = FINE.has(name) ? 1000 : [1000, 1000, 100, 10, 1][n % 5]!;
        const flat = make(r);
        const specs = n % 3 === 0 ? flat : turned(flat, n % 3 === 1 ? Math.PI / 2 : r.num() * 2 * Math.PI);
        // Two groups and two faces, so the fills and a split's fills are chained for themselves.
        const { walls, cuts } = renderWalls(specs.map((s, i) => ({ ...s, group: i % 2 ? "b" : "a" })));
        const faced = walls.map((w) => ({ ...w, face: w.index === 0 ? "out" : "in" }));
        const joined = joinWalls(faced, cuts, ["a", "b"], ["out", "in"]);
        const what = JSON.stringify(specs);
        expect(opened(joined.outline), what).toBe(0);
        for (const f of [...joined.fills, ...joined.split!.fills]) expect(opened(f.loops), what).toBe(0);

        // The runs of a split are the outline cut up: none of it lost to an edge without a face.
        const runs = joined.split!.faces.flatMap((f) => f.runs);
        expect(runLength(runs), what).toBeCloseTo(runLength(joined.outline), 3);
        // The same walls handed over in another order, their numbers kept, are the same drawing.
        expect(joinWalls([...faced].reverse(), [...cuts].reverse(), ["a", "b"], ["out", "in"]), what).toEqual(joined);

        const edges = [...walls.flatMap((w) => w.loops.flat()), ...cuts.flatMap((c) => c.loop)];
        for (const e of edges) {
          const q = edgeStart(e);
          for (const reach of [0.3, 3, 30, 300]) {
            const a = r.num() * 2 * Math.PI;
            const p = { x: q.x + reach * Math.cos(a), y: q.y + reach * Math.sin(a) };
            const near = Math.min(
              ...edges.map((o) => (o.t === "arc" ? distPointToArc(p, o.arc) : distPointToSegment(p, o.a, o.b))),
            );
            if (near < 0.05) continue;
            clear++;
            const solid = walls.some((w) => inside(w.loops, p)) && !cuts.some((c) => inside([c.loop], p));
            const all = [joined.outline, ...[joined.fills, joined.split!.fills].map((f) => f.flatMap((x) => x.loops))];
            for (const loops of all) expect(turns(loops, p), what).toBe(solid ? 1 : 0);
          }
        }
      }
      expect(clear).toBeGreaterThan(CASES);
    }, 60_000);
  }

  it("closes the outline of a plan whose half circle lands 20 mm off level, from source", () => {
    const { scene, diagnostics } = compile(`plan "landing" {
  units mm
  wall id=m partition thickness 100 { (2400,0) (2400,3600) }
  wall id=c partition thickness 100 { (1200,2300) arc (2400,2320) radius 600.084 cw }
}`);
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const outline = joinWallSet(scene!.walls!, [])!.result.outline;
    expect(outline.length).toBeGreaterThan(0);
    expect(opened(outline)).toBe(0);
  });

  it("closes the outline where a partition crosses both faces just past the landing, from source", () => {
    const { scene } = compile(`plan "landing" {
  units mm
  wall id=m partition thickness 100 { (2400,0) (2400,3600) }
  wall id=c partition thickness 100 { (2400,2300) arc (3700,2308.125) radius 650.013 ccw }
  wall id=q partition thickness 100 { (2400,2361) (3000,2361) }
}`);
    const outline = joinWallSet(scene!.walls!, [])!.result.outline;
    expect(outline.length).toBeGreaterThan(0);
    expect(opened(outline)).toBe(0);
  });

  it("sees a retraced circuit made of separate walls, including an opening through both copies", () => {
    const sides = (d: number) => {
      const a = `(${d},${d})`;
      const b = `(${5000 + d},${d})`;
      const c = `(${5000 + d},${4000 + d})`;
      const e = `(${d},${4000 + d})`;
      return [a + " " + b, b + " " + c, c + " " + e, e + " " + a]
        .map((s) => `wall exterior thickness 200 { ${s} }`)
        .join("\n");
    };
    const plan = `plan "Sides" { units mm\n grid 0\n${sides(0)}\n${sides(0.012)}\n door at (2500,0) width 1000\n}`;
    expect(describePlan(plan).totals.gross_internal_area_m2).toBe(18.24);
    const { outline } = joinWallSet(compile(plan).scene!.walls!, [])!.result;
    expect(opened(outline)).toBe(0);
    expect(turns(outline, P(2500, 0))).toBe(0);
    expect(turns(outline, P(1000, 0))).toBe(1);
    expect(turns(outline, P(5000, 2000))).toBe(1);
  });

  it("keeps the floor when each repeated corner moves independently and the order reverses", () => {
    const src = `plan "Corners" {
  units mm
  grid 0
  wall exterior thickness 200 { (5999.978,14000.019) (11000.027,13999.981) (10999.977,10000.028) (6000.021,10000.002) close }
  wall exterior thickness 200 { (6000,10000) (11000,10000) (11000,14000) (6000,14000) close }
}`;
    expect(describePlan(src).totals.gross_internal_area_m2).toBe(18.24);
    const { outline } = joinWallSet(compile(src).scene!.walls!, [])!.result;
    expect(opened(outline)).toBe(0);
    expect(outline).toHaveLength(2);
    expect(turns(outline, P(8500, 14000))).toBe(1);
    expect(turns(outline, P(8500, 12000))).toBe(0);
  });

  it("recognises a displaced third trace in every order, beside a curved junction", () => {
    const a = "wall exterior thickness 200 { (0,0) (5000,0) (5000,4000) (0,4000) close }";
    const b =
      "wall exterior thickness 200 { (0.012,0.012) (5000.012,0.012) (5000.012,4000.012) (0.012,4000.012) close }";
    const arc = `wall partition thickness 100 { (8400,0) (8400,3600) }
  wall partition thickness 100 { (8400,2300) arc (9700,2308.125) radius 650.013 ccw }
  wall partition thickness 100 { (8400,2361) (9000,2361) }`;
    for (const rings of [
      [a, a, b],
      [a, b, a],
      [b, a, a],
    ]) {
      const src = `plan "Three" { units mm\n grid 0\n ${rings.join("\n")}\n ${arc}\n}`;
      expect(describePlan(src).totals.gross_internal_area_m2, src).toBe(18.24);
      const { outline } = joinWallSet(compile(src).scene!.walls!, [])!.result;
      expect(opened(outline)).toBe(0);
      expect(turns(outline, P(2500, 0))).toBe(1);
      expect(turns(outline, P(2500, 2000))).toBe(0);
      expect(turns(outline, P(8400, 1000))).toBe(1);
    }
  });

  // Use the isolated pair below as a witness for a storey switching to finer keys.
  // A disconnected non-circuit must leave its outline alone.
  const witness = `wall partition thickness 100 { (0,0) (3000,0) }
  wall partition thickness 100 { (0.012,0.012) (3000.012,0.012) }`;
  const local = (other: string) => {
    const src = `plan "Local" { units mm\n grid 0\n ${witness}\n ${other}\n}`;
    const { outline } = joinWallSet(compile(src).scene!.walls!, [])!.result;
    return outline.filter((loop) => edgeStart(loop[0]!).x < 3100);
  };

  it("ignores roundoff in an otherwise exact second trace", () => {
    const ring = (x: number) => `wall exterior thickness 200 { (${x},0) (9000,0) (9000,4000) (${x},4000) close }`;
    const a = 10000 / 3;
    const b = 10000 * (1 / 3);
    expect(b).not.toBe(a);
    expect(local(ring(a) + "\n" + ring(b))).toEqual(local(ring(a) + "\n" + ring(a)));
  });

  it("does not count parallel copies of one side at two thicknesses as a circuit", () => {
    const pair = (t: number) => `wall exterior thickness ${t} { (6000,0) (6000,4000) }
  wall exterior thickness ${t} { (6000.012,0.012) (6000.012,4000.012) }`;
    expect(local(pair(100) + "\n" + pair(200))).toEqual(local(pair(100)));
  });

  it("keeps a single skin and the floor of a retraced ring", () => {
    const ring = (d: number, e: number, reversed: boolean) => {
      const points = [`(${d},${e})`, `(${5000 + d},${e})`, `(${5000 + d},${4000 + e})`, `(${d},${4000 + e})`];
      return `wall exterior thickness 200 { ${(reversed ? points.reverse() : points).join(" ")} close }`;
    };
    for (const [x, y] of [
      [0.012, 0.012],
      [-0.012, 0.012],
      [0.04, 0.01],
      [0.01, -0.04],
      [0.015, 0],
      [0.06, 0],
      [0, 0],
    ] as const) {
      for (const reverse of [false, true]) {
        const src = `plan "Double" { units mm\n grid 0\n ${ring(0, 0, false)}\n ${ring(x, y, reverse)}\n}`;
        expect(describePlan(src).totals.gross_internal_area_m2, src).toBe(18.24);
        const scene = compile(src).scene!;
        const { outline } = joinWallSet(scene.walls!, [])!.result;
        expect(opened(outline)).toBe(0);
        expect(outline).toHaveLength(2);
        for (const p of [P(2500, 0), P(0, 2000), P(2500, 4000), P(5000, 2000)]) expect(turns(outline, p)).toBe(1);
        expect(turns(outline, P(2500, 2000))).toBe(0);
      }
    }
  });

  it("draws a wall once where its double's caps are clear of it and its faces are not", () => {
    // The caps lie 0.02 mm apart, read rightly; the faces half that, both kept.
    const { walls } = renderWalls([
      straight({ x: 0, y: 0 }, { x: 3000, y: 0 }, 100),
      straight({ x: -0.02, y: 0.005 }, { x: 3000.02, y: 0.02 }, 100),
    ]);
    const { outline } = joinWalls(walls, [], ["x"]);
    expect(opened(outline)).toBe(0);
    expect(turns(outline, { x: 1500, y: 0 })).toBe(1);
  });

  it("still draws a wall twice where its double is 0.017 mm out, square on: a known limit", () => {
    // Every face and cap is kept twice, and only two edges as short as that offset are missing. Both outlines
    // come back closed; before `settle` both were drawn too, one of them open. One turn here would be better.
    const { walls } = renderWalls([
      straight({ x: 0, y: 0 }, { x: 3000, y: 0 }, 100),
      straight({ x: 0.012, y: 0.012 }, { x: 3000.012, y: 0.012 }, 100),
    ]);
    const { outline } = joinWalls(walls, [], ["x"]);
    expect(opened(outline)).toBe(0);
    expect(turns(outline, { x: 1500, y: 0 })).toBe(2);
  });
});

describe("settle", () => {
  const key = (p: Point): string => `${p.x},${p.y}`;
  const corner = [
    { x: 0, y: 0 },
    { x: 9, y: 0 },
    { x: 9, y: 9 },
    { x: 0, y: 9 },
  ];
  const square = (...doubt: Doubt[]) =>
    corner.map((a, i) => ({ edge: { t: "line" as const, a, b: corner[(i + 1) % 4]! }, doubt: doubt[i]! }));
  const plenty = () => ({ left: SETTLE_WORK });

  it("keeps a dropped edge that was in doubt, and drops a kept one", () => {
    const edges = square(CERTAIN, STEPPED_OVER, CERTAIN, CERTAIN);
    const dropped: Way[] = [1, 0, 1, 1];
    settle(dropped, edges, key, plenty());
    expect(dropped).toEqual([1, 1, 1, 1]);
    const alone: Way[] = [0, -1, 0, 0];
    settle(alone, edges, key, plenty());
    expect(alone).toEqual([0, 0, 0, 0]);
  });

  it("leaves a loop open where the edges were read with certainty", () => {
    const ways: Way[] = [1, 0, 1, 1];
    settle(ways, square(CERTAIN, CERTAIN, CERTAIN, CERTAIN), key, plenty());
    expect(ways).toEqual([1, 0, 1, 1]);
  });

  it("goes over the edges a probe stepped over before a shorter way over one it did not", () => {
    const ways: Way[] = [1, 0, 1, 1];
    settle(ways, square(STEPPED_OVER, NEAR, STEPPED_OVER, STEPPED_OVER), key, plenty());
    expect(ways).toEqual([0, 0, 0, 0]);
  });

  it("stops at its budget, and leaves what is open as it was", () => {
    const budget = { left: 6 };
    const ways: Way[] = [1, 0, 1, 1];
    settle(ways, square(CERTAIN, STEPPED_OVER, CERTAIN, CERTAIN), key, budget);
    expect(ways).toEqual([1, 0, 1, 1]);
    expect(budget.left).toBeGreaterThanOrEqual(0);
  });

  it("pays for the cluster, search and path before changing any edge", () => {
    const edges = square(CERTAIN, STEPPED_OVER, CERTAIN, CERTAIN);
    const run = (left: number) => {
      const ways: Way[] = [1, 0, 1, 1];
      const budget = { left };
      settle(ways, edges, key, budget);
      return { ways, spent: left - budget.left };
    };
    // The old 7 units covered the four edges, two minimum probes and one outgoing link only.
    expect(run(7).ways).toEqual([1, 0, 1, 1]);
    const whole = run(SETTLE_WORK);
    expect(whole.ways).toEqual([1, 1, 1, 1]);
    expect(run(whole.spent)).toEqual(whole);
  });

  it("charges the drawing's meter what it takes from its budget", () => {
    const budget = plenty();
    const { used } = meterDraw(() => {
      settle([1, 0, 1, 1], square(CERTAIN, STEPPED_OVER, CERTAIN, CERTAIN), key, budget);
    });
    expect(used[0]).toBeGreaterThan(4);
    expect(used[0]).toBe(SETTLE_WORK - budget.left);
  });

  it("costs faults far apart no more than their number", () => {
    // Pairs of walls drawn over each other, each pair clear of the next: `describe` and `lint` join such
    // a set without the drawing's meter.
    const spent = (n: number): number => {
      const edges = Array.from({ length: n }, (_, k) =>
        square(CERTAIN, STEPPED_OVER, CERTAIN, CERTAIN).map(({ edge, doubt }) => ({
          edge: { ...edge, a: { x: edge.a.x + 99 * k, y: edge.a.y }, b: { x: edge.b.x + 99 * k, y: edge.b.y } },
          doubt,
        })),
      ).flat();
      const ways = edges.map((_, i): Way => (i % 4 === 1 ? 0 : 1));
      const budget = plenty();
      settle(ways, edges, key, budget);
      expect(ways.every((w) => w === 1)).toBe(true);
      return SETTLE_WORK - budget.left;
    };
    expect(spent(1000)).toBe(10 * spent(100));
  });
});
