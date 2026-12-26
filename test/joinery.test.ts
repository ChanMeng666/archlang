/**
 * `src/geometry/joinery.ts` — one boundary for a set of walls, with nothing drawn inside
 * another wall's solid.
 *
 * The assertions here are about SHAPE, stated exactly: which vertices exist, which face
 * lines survive, which do not, and where two groups' fills meet. Where a claim can be
 * checked by geometry rather than by counting edges it is — an edge count changes when
 * the merge pass changes, but "no line runs through the shell's poché" does not.
 *
 * The two junction cases worth naming, because they are what the whole feature is for:
 * a T-junction must not draw the stem's end cap across the head's face, and a thin
 * partition on a thick shell's centreline must vanish INTO the shell rather than laying
 * two faces down inside its poché.
 */

import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import type { Point } from "../src/ast.js";
import { arcAngleOffset, arcFromChord, arcPointAt, distPointToArc } from "../src/geometry/arc.js";
import type { Arc } from "../src/geometry/arc.js";
import { reverseArc } from "../src/geometry/intersect.js";
import { distPointToSegment } from "../src/geometry.js";
import {
  type BandWall,
  type EdgeLoop,
  PointInterner,
  edgeEnd,
  edgeStart,
  loopArea,
  loopWinding,
  openingCut,
  pointKey,
  wallBand,
} from "../src/geometry/band.js";
import {
  type JoineryCut,
  type JoineryWall,
  bandBBox,
  emitLoops,
  joinWalls,
  loopsToPolygons,
} from "../src/geometry/joinery.js";

const P = (x: number, y: number): Point => ({ x, y });

interface WallSpec {
  points: Point[];
  thickness: number;
  closed?: boolean;
  group?: string;
  arcs?: Array<Arc | undefined>;
  openings?: Array<{ at: Point; width: number }>;
}

/** Build a `joinWalls` input from a list of plain wall specs. */
function build(specs: WallSpec[]): {
  walls: JoineryWall[];
  cuts: JoineryCut[];
  groups: string[];
  intern: PointInterner;
} {
  const intern = new PointInterner();
  const walls: JoineryWall[] = [];
  const cuts: JoineryCut[] = [];
  let cutIndex = 0;
  specs.forEach((spec, index) => {
    const w: BandWall = {
      thickness: spec.thickness,
      points: spec.points,
      closed: spec.closed ?? false,
      ...(spec.arcs ? { arcs: spec.arcs } : {}),
    };
    const loops = wallBand(w, intern);
    walls.push({
      index,
      id: `w${index}`,
      thickness: spec.thickness,
      group: spec.group ?? "brick",
      loops,
      bbox: bandBBox(loops),
    });
    for (const op of spec.openings ?? []) {
      const loop = openingCut(w, op, intern);
      if (loop) cuts.push({ index: cutIndex++, loop, bbox: bandBBox([loop]) });
    }
  });
  const groups = [...new Set(specs.map((s) => s.group ?? "brick"))];
  return { walls, cuts, groups, intern };
}

const join = (specs: WallSpec[]) => {
  const { walls, cuts, groups } = build(specs);
  return joinWalls(walls, cuts, groups);
};

const allVerts = (loops: EdgeLoop[]): Point[] => loops.flatMap((l) => l.map(edgeStart));
const vertKeys = (loops: EdgeLoop[]): Set<string> => new Set(allVerts(loops).map(pointKey));
const insideAny = (loops: EdgeLoop[], p: Point): boolean => loops.reduce((n, l) => n + loopWinding(l, p), 0) !== 0;

/**
 * Does any emitted edge pass within `tol` of `p`? EXACT — `distPointToSegment` for a
 * line and `distPointToArc` for a curve, never a sampled walk: a sampled test on a
 * multi-metre facade misses the point it was asked about and reports "no line here"
 * about a line that is right there.
 */
function anyEdgeNear(loops: EdgeLoop[], p: Point, tol: number): boolean {
  for (const l of loops) {
    for (const e of l) {
      const d = e.t === "arc" ? distPointToArc(p, e.arc) : distPointToSegment(p, edgeStart(e), edgeEnd(e));
      if (d <= tol) return true;
    }
  }
  return false;
}

/**
 * Is `p` on a wall's own solid, by 2 mm or more: beside one of its straights within half its thickness, or in
 * one of its curves' sectors? What a corner adds outside that (a mitre, a bevel, a cap) is not asked.
 */
function onOwnSolid(w: WallSpec, p: Point): boolean {
  const h = w.thickness / 2;
  return w.points.slice(1).some((b, i) => {
    const a = w.points[i]!;
    const arc = w.arcs?.[i];
    if (arc) {
      const rad = Math.hypot(p.x - arc.center.x, p.y - arc.center.y);
      const [off, side] = [arcAngleOffset(arc, p), Math.min(1, 2 / rad) * 1.6];
      return Math.abs(rad - arc.r) < h - 2 && off > side && off < Math.abs(arc.sweep) - side;
    }
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const [ux, uy] = [(b.x - a.x) / len, (b.y - a.y) / len];
    const along = (p.x - a.x) * ux + (p.y - a.y) * uy;
    return along > 2 && along < len - 2 && Math.abs((p.x - a.x) * uy - (p.y - a.y) * ux) < h - 2;
  });
}

/** The first point of a grid over the wall that its own solid covers and the outline leaves empty, if any. */
function firstHole(w: WallSpec, outline: EdgeLoop[]): Point | undefined {
  const box = bandBBox(outline);
  const n = 40;
  for (let i = 0; i <= n; i++) {
    for (let j = 0; j <= n; j++) {
      const p = P(box.minX + ((box.maxX - box.minX) * i) / n, box.minY + ((box.maxY - box.minY) * j) / n);
      if (onOwnSolid(w, p) && !insideAny(outline, p)) return p;
    }
  }
  return undefined;
}

/** A wall built up from (0,0) heading `th`: each step turns by `turn`, then runs `len` straight or `sweep` round `r`. */
function walked(
  thickness: number,
  th: number,
  steps: Array<{ turn?: number; len?: number; r?: number; sweep?: number }>,
) {
  const points = [P(0, 0)];
  const arcs: Array<Arc | undefined> = [];
  for (const { turn = 0, len = 0, r, sweep = 0 } of steps) {
    const a = points[points.length - 1]!;
    th += turn;
    if (r === undefined) {
      points.push(P(a.x + len * Math.cos(th), a.y + len * Math.sin(th)));
      arcs.push(undefined);
      continue;
    }
    const s = Math.sign(sweep);
    const center = P(a.x - s * r * Math.sin(th), a.y + s * r * Math.cos(th));
    const start = Math.atan2(a.y - center.y, a.x - center.x);
    const b = P(center.x + r * Math.cos(start + sweep), center.y + r * Math.sin(start + sweep));
    points.push(b);
    arcs.push({ center, r, a, b, sweep, start });
    th += sweep;
  }
  return { thickness, points, arcs } satisfies WallSpec;
}

/** The same wall written from its other end. */
const fromOtherEnd = (w: WallSpec): WallSpec => ({
  ...w,
  points: [...w.points].reverse(),
  arcs: [...(w.arcs ?? [])].reverse().map((a) => a && reverseArc(a)),
});

const RAD = Math.PI / 180;

describe("endpoint reuse in the split (RM7.1)", () => {
  // Only count the join's own interner. Building the bands and cuts uses a separate one.
  function counted(specs: WallSpec[]) {
    const { walls, cuts, groups } = build(specs);
    const spy = vi.spyOn(PointInterner.prototype, "get");
    try {
      const { outline } = joinWalls(walls, cuts, groups);
      return { outline, calls: spy.mock.calls.length };
    } finally {
      spy.mockRestore();
    }
  }

  const wall = { points: [P(0, 0), P(4000, 0)], thickness: 200 };

  it("looks up each of the twelve corners once, including the two cuts on coincident faces", () => {
    const { outline, calls } = counted([
      {
        ...wall,
        openings: [
          { at: P(1000, 0), width: 500 },
          { at: P(2000, 0), width: 600 },
        ],
      },
    ]);
    expect(calls).toBe(12);
    expect(outline.map((loop) => bandBBox([loop])).sort((a, b) => a.minX - b.minX)).toEqual([
      { minX: -100, minY: -100, maxX: 750, maxY: 100 },
      { minX: 1250, minY: -100, maxX: 1700, maxY: 100 },
      { minX: 2300, minY: -100, maxX: 4100, maxY: 100 },
    ]);
  });

  it("still looks up all four crossings when two miss an endpoint by just 0.01 mm", () => {
    const { outline, calls } = counted([wall, { points: [P(0.01, -1000), P(0.01, 1000)], thickness: 200 }]);
    expect(calls).toBe(8 + 4);
    const vertices = allVerts(outline);
    for (const y of [-100, 100]) {
      expect(vertices).toContainEqual(P(-100, y));
      expect(vertices).not.toContainEqual(P(-99.99, y));
      expect(vertices).toContainEqual(P(100.01, y));
    }
  });
});

/* ------------------------------------------------------------------ junctions */

describe("junctions", () => {
  it("an L: one loop, six vertices, all on integers", () => {
    const r = join([
      { points: [P(0, 0), P(4000, 0)], thickness: 200 },
      { points: [P(4000, 0), P(4000, 3000)], thickness: 200 },
    ]);
    expect(r.outline).toHaveLength(1);
    const vs = allVerts(r.outline);
    expect(vs).toHaveLength(6);
    for (const p of vs) {
      expect(Number.isInteger(p.x)).toBe(true);
      expect(Number.isInteger(p.y)).toBe(true);
    }
    // The inner corner of the L is a real vertex; the crossing face lines are gone.
    expect(vertKeys(r.outline).has(pointKey(P(3900, 100)))).toBe(true);
    expect(insideAny(r.outline, P(2000, 0))).toBe(true);
    expect(insideAny(r.outline, P(4000, 1500))).toBe(true);
    expect(insideAny(r.outline, P(2000, 1500))).toBe(false);
  });

  it("a T: the stem's END CAP is not drawn across the head's face", () => {
    const r = join([
      { points: [P(0, 0), P(6000, 0)], thickness: 200 },
      { points: [P(3000, 0), P(3000, 4000)], thickness: 200 },
    ]);
    expect(r.outline).toHaveLength(1);
    // The stem's cap would be the line y = -100 from x = 2900 to 3100 — INSIDE the head.
    // Nothing may run through the head's poché there.
    expect(anyEdgeNear(r.outline, P(3000, -50), 1e-6)).toBe(false);
    expect(anyEdgeNear(r.outline, P(3000, 0), 1e-6)).toBe(false);
    // But the head's own face on the far side is still drawn.
    expect(anyEdgeNear(r.outline, P(3000, -100), 1e-6)).toBe(true);
    // and the two re-entrant corners exist.
    expect(vertKeys(r.outline).has(pointKey(P(2900, 100)))).toBe(true);
    expect(vertKeys(r.outline).has(pointKey(P(3100, 100)))).toBe(true);
  });

  it("an X: one outline, four re-entrant corners, no line through the crossing", () => {
    const r = join([
      { points: [P(0, 0), P(6000, 0)], thickness: 200 },
      { points: [P(3000, -3000), P(3000, 3000)], thickness: 200 },
    ]);
    expect(r.outline).toHaveLength(1);
    expect(anyEdgeNear(r.outline, P(3000, 0), 1e-6)).toBe(false);
    for (const c of [P(2900, -100), P(3100, -100), P(2900, 100), P(3100, 100)]) {
      expect(vertKeys(r.outline).has(pointKey(c))).toBe(true);
    }
  });

  it("two collinear walls end to end read as ONE face, with no cap between them", () => {
    const r = join([
      { points: [P(0, 0), P(3000, 0)], thickness: 200 },
      { points: [P(3000, 0), P(6000, 0)], thickness: 200 },
    ]);
    expect(r.outline).toHaveLength(1);
    // Four vertices, not eight: the two caps at x = 3000 are gone and the two collinear
    // face runs have merged.
    expect(allVerts(r.outline)).toHaveLength(4);
    expect(anyEdgeNear(r.outline, P(3000, 0), 1e-6)).toBe(false);
    expect(Math.abs(loopArea(r.outline[0]!))).toBeCloseTo(6200 * 200, 6);
  });

  it("a partition ENDING inside a thicker wall has its cap swallowed", () => {
    const r = join([
      { points: [P(0, 0), P(6000, 0)], thickness: 400, group: "concrete" },
      { points: [P(3000, 0), P(3000, 4000)], thickness: 100, group: "concrete" },
    ]);
    // The stem's cap sits at y = -50, deep inside the 400 mm head (y ∈ [-200, 200]).
    expect(anyEdgeNear(r.outline, P(3000, -50), 1e-6)).toBe(false);
    expect(anyEdgeNear(r.outline, P(2950, 0), 1e-6)).toBe(false);
    // The head's own faces survive intact.
    expect(anyEdgeNear(r.outline, P(3000, -200), 1e-6)).toBe(true);
  });

  it("duplicate identical walls yield the SAME outline as one of them", () => {
    const one = join([{ points: [P(0, 0), P(4000, 0)], thickness: 200 }]);
    const two = join([
      { points: [P(0, 0), P(4000, 0)], thickness: 200 },
      { points: [P(0, 0), P(4000, 0)], thickness: 200 },
    ]);
    expect(vertKeys(two.outline)).toEqual(vertKeys(one.outline));
    expect(two.outline).toHaveLength(1);
    expect(Math.abs(loopArea(two.outline[0]!))).toBeCloseTo(Math.abs(loopArea(one.outline[0]!)), 6);
  });

  it("a zero-thickness or zero-length wall contributes nothing and never throws", () => {
    expect(() => join([{ points: [P(0, 0), P(1000, 0)], thickness: 0 }])).not.toThrow();
    expect(join([{ points: [P(0, 0), P(1000, 0)], thickness: 0 }]).outline).toEqual([]);
    expect(join([{ points: [P(0, 0), P(0, 0)], thickness: 200 }]).outline).toEqual([]);
    const mixed = join([
      { points: [P(0, 0), P(4000, 0)], thickness: 200 },
      { points: [P(0, 0), P(0, 0)], thickness: 200 },
      { points: [P(1000, 1000), P(2000, 1000)], thickness: 0 },
    ]);
    expect(mixed.outline).toHaveLength(1);
  });

  it("joinWalls of NO walls is empty, and still reports every requested group", () => {
    const r = joinWalls([], [], ["brick", "concrete"]);
    expect(r.outline).toEqual([]);
    expect(r.fills.map((f) => f.group)).toEqual(["brick", "concrete"]);
    expect(r.fills.every((f) => f.loops.length === 0)).toBe(true);
  });
});

/* --------------------------------------------------- the villa's shared centreline */

describe("a thin partition on a thick shell's centreline (examples/hillside-villa.arch)", () => {
  // The real case: `component ensuite` draws its own 100 mm ring, and every instance
  // backs one edge onto the 300 mm `shell` running along the SAME line. Before joinery
  // that laid two partition faces down inside the shell's poché. (RM1.4: the shell was written
  // `thickness 250` and drawn 300 under `grid 100`; it is now written as drawn. The synthetic join
  // below keeps the 250 it was taken with: any shell thicker than the partition is this case.)
  const src = readFileSync("examples/hillside-villa.arch", "utf8");

  it("the example really does declare that pairing (the fixture is not stale)", () => {
    expect(src).toContain("wall id=wall partition thickness 100");
    expect(src).toContain("wall id=shell exterior thickness 300");
  });

  const r = join([
    { points: [P(0, 0), P(10000, 0)], thickness: 250, group: "brick" },
    { points: [P(2000, 0), P(5000, 0)], thickness: 100, group: "brick" },
  ]);

  it("the partition's own faces vanish inside the shell", () => {
    expect(anyEdgeNear(r.outline, P(3000, 50), 1e-6)).toBe(false);
    expect(anyEdgeNear(r.outline, P(3000, -50), 1e-6)).toBe(false);
    expect(anyEdgeNear(r.outline, P(2000, 0), 1e-6)).toBe(false);
  });

  it("the outline is exactly the shell's own rectangle", () => {
    expect(r.outline).toHaveLength(1);
    expect(allVerts(r.outline)).toHaveLength(4);
    expect(Math.abs(loopArea(r.outline[0]!))).toBeCloseTo(10250 * 250, 6);
  });
});

/* --------------------------------------------------------------------- openings */

describe("opening cuts", () => {
  it("on a straight host: the face is absent between the jambs and the jambs are drawn", () => {
    const r = join([{ points: [P(0, 0), P(6000, 0)], thickness: 200, openings: [{ at: P(3000, 0), width: 900 }] }]);
    // The face between the jambs is gone …
    expect(anyEdgeNear(r.outline, P(3000, 100), 1e-6)).toBe(false);
    expect(anyEdgeNear(r.outline, P(3000, -100), 1e-6)).toBe(false);
    // … and outside them it is still there.
    expect(anyEdgeNear(r.outline, P(1000, 100), 1e-6)).toBe(true);
    expect(anyEdgeNear(r.outline, P(5000, -100), 1e-6)).toBe(true);
    // Both jamb reveals are drawn.
    expect(anyEdgeNear(r.outline, P(2550, 0), 1e-6)).toBe(true);
    expect(anyEdgeNear(r.outline, P(3450, 0), 1e-6)).toBe(true);
    // The doorway is a real hole in the solid.
    expect(insideAny(r.outline, P(3000, 0))).toBe(false);
    expect(insideAny(r.outline, P(1000, 0))).toBe(true);
  });

  it("on an ANGLED host the cut turns with the wall", () => {
    const r = join([
      {
        points: [P(0, 0), P(4000, 4000)],
        thickness: 200,
        openings: [{ at: P(2000, 2000), width: 900 }],
      },
    ]);
    expect(insideAny(r.outline, P(2000, 2000))).toBe(false);
    expect(insideAny(r.outline, P(500, 500))).toBe(true);
  });

  it("on an ARC host the cut is an annular sector and the curve stops at the jambs", () => {
    const arc = arcFromChord(P(2000, 0), P(-2000, 0), 2000, "cw", false)!;
    const r = join([
      {
        points: [P(2000, 0), P(-2000, 0)],
        arcs: [arc],
        thickness: 200,
        openings: [{ at: P(0, 2000), width: 900 }],
      },
    ]);
    // A point on the wall centreline at the opening is void; one a quarter turn away is solid.
    expect(insideAny(r.outline, P(0, 2000))).toBe(false);
    expect(insideAny(r.outline, P(2000, 0))).toBe(true);
    // The two faces still curve: some arc edge survives.
    expect(r.outline.some((l) => l.some((e) => e.t === "arc"))).toBe(true);
  });

  it("the area removed equals the cut's own area (nothing else is lost)", () => {
    const solid = join([{ points: [P(0, 0), P(6000, 0)], thickness: 200 }]);
    const holed = join([{ points: [P(0, 0), P(6000, 0)], thickness: 200, openings: [{ at: P(3000, 0), width: 900 }] }]);
    const area = (ls: EdgeLoop[]) => ls.reduce((s, l) => s + Math.abs(loopArea(l)), 0);
    // The doorway splits the run in two, so the outline is two loops whose total area is
    // the solid's minus the cut's.
    expect(area(solid.outline) - area(holed.outline)).toBeCloseTo(900 * 200, 6);
  });
});

/* ------------------------------------------------------------------------ curves */

describe("curves", () => {
  it("two 180° arcs closing a circle emit MINOR pieces with no extra vertex introduced", () => {
    const a1 = arcFromChord(P(38000, 14000), P(22000, 14000), 8000, "ccw", false)!;
    const a2 = arcFromChord(P(22000, 14000), P(38000, 14000), 8000, "ccw", false)!;
    const r = join([
      {
        points: [P(38000, 14000), P(22000, 14000), P(38000, 14000)],
        arcs: [a1, a2],
        closed: true,
        thickness: 200,
      },
    ]);
    expect(r.outline).toHaveLength(2);
    for (const l of r.outline) expect(l.every((e) => e.t === "arc")).toBe(true);
    // Exact annulus, computed with no tessellation anywhere.
    const areas = r.outline.map((l) => Math.abs(loopArea(l))).sort((a, b) => b - a);
    expect(areas[0]).toBeCloseTo(Math.PI * 8100 * 8100, 3);
    expect(areas[1]).toBeCloseTo(Math.PI * 7900 * 7900, 3);

    // Emission: a full circle becomes 3 x 120° pieces, and that is ALL — no vertex is
    // introduced beyond the piece boundaries the `arc` contract forces.
    const prim = emitLoops(r.outline);
    expect(prim.t).toBe("path");
    if (prim.t === "path") {
      for (const lp of prim.loops) {
        expect(lp.edges).toHaveLength(3);
        expect(lp.edges.every((e) => e.t === "arc")).toBe(true);
      }
    }
  });

  it("a partition and a door on the far part of a curve past a half circle are cut in there", () => {
    const r = 1500;
    for (const deg of [200, 270, 340]) {
      for (const turned of [deg, -deg]) {
        const sweep = (turned * Math.PI) / 180;
        const at = (t: number, k = 1): Point => P(k * r * Math.cos(sweep * t), k * r * Math.sin(sweep * t));
        const arc: Arc = { center: P(0, 0), r, a: at(0), b: at(1), sweep, start: 0 };
        const { outline } = join([
          { thickness: 200, points: [arc.a, arc.b], arcs: [arc], openings: [{ at: at(0.8), width: 600 }] },
          { thickness: 100, points: [at(0.6), at(0.6, 2)] },
        ]);
        const what = `${turned}`;
        // The door leaves two pieces, both closed; the partition is joined to one of them.
        expect(outline, what).toHaveLength(2);
        for (const l of outline) expect(edgeEnd(l[l.length - 1]!), what).toBe(edgeStart(l[0]!));
        for (const t of [0.05, 0.3, 0.6, 0.95]) expect(insideAny(outline, at(t)), `${what} ${t}`).toBe(true);
        expect(insideAny(outline, at(0.8)), what).toBe(false);
        expect(insideAny(outline, at(0.6, 1.5)), what).toBe(true);
        // No line across the partition where it runs into the curve's outer face.
        expect(anyEdgeNear(outline, at(0.6, (r + 100) / r), 40), what).toBe(false);
        // The solid: the ring less the door's sector, two caps, and the partition past the outer face.
        const solid = outline.reduce((n, l) => n + loopArea(l), 0);
        const ring = 200 * (r * Math.abs(sweep) - 600 + 200);
        const partition = 100 * (r + 50 - 100);
        expect(Math.abs(solid - ring - partition), what).toBeLessThan(100);
      }
    }
  });

  it("a curved wall meeting a straight one keeps its arc and loses the crossing lines", () => {
    const arc = arcFromChord(P(4400, 10200), P(1600, 10200), 2000, "cw", false)!;
    const r = join([
      {
        points: [P(13800, 10200), P(4400, 10200), P(1600, 10200), P(0, 10200)],
        arcs: [undefined, arc, undefined],
        thickness: 250,
      },
      { points: [P(0, 10200), P(0, 0)], thickness: 250 },
    ]);
    expect(r.outline.some((l) => l.some((e) => e.t === "arc"))).toBe(true);
    // Nothing runs through the corner where the two walls meet.
    expect(anyEdgeNear(r.outline, P(0, 10200), 1e-6)).toBe(false);
  });
});

describe("a curve with a corner at both its ends", () => {
  /** The outline's vertices, in no order: what two outlines of one shape share whichever way each was built. */
  const corners = (w: WallSpec): string[] => [...vertKeys(join([w]).outline)].sort();
  const between = (r: number, sweep: number, t1: number, t2: number): WallSpec =>
    walked(200, 0.4, [{ len: 900 }, { turn: t1 * RAD, r, sweep: sweep * RAD }, { turn: t2 * RAD, len: 900 }]);

  it("draws the same written from either end, near a full circle and on a short curve", () => {
    for (const [r, sweeps] of [
      [300, [300, 330, 345, 355]],
      [1500, [340, 350, 356]],
      [500, [12, 18, 24, 30]],
    ] as const) {
      for (const sweep of sweeps) {
        for (const t1 of [-120, -80, -30, 30, 80, 120]) {
          for (const t2 of [-120, -80, -30, 30, 80, 120]) {
            for (const dir of [1, -1]) {
              const w = between(r, dir * sweep, t1, t2);
              expect(corners(fromOtherEnd(w)), `${r} ${dir * sweep} ${t1} ${t2}`).toEqual(corners(w));
            }
          }
        }
      }
    }
  });

  it("cuts off the corner that reaches further round where both would carry the face past a full turn", () => {
    /** How far round the outer face goes, in degrees: 345 and what each pointed corner adds. */
    const outerTurn = (w: WallSpec): number => {
      const [loop] = wallBand({ ...w, closed: false }, new PointInterner());
      const sweeps = loop!.map((e) => (e.t === "arc" && e.arc.r === 400 ? Math.abs(e.arc.sweep) / RAD : 0));
      return Math.max(...sweeps);
    };
    // A 30, 40, 50 or 60 degree corner on this face adds 4.1, 5.5, 7.1 or 8.7.
    for (const [t1, t2, turned] of [
      [60, 30, 357.8], // room for both
      [60, 50, 352.1], // the 50 degree one keeps its point
      [40, 70, 350.5],
      [60, 60, 345], // neither goes before the other
    ] as const) {
      const w = between(300, 345, t1, t2);
      for (const spec of [w, fromOtherEnd(w)]) expect(outerTurn(spec), `${t1} ${t2}`).toBeCloseTo(turned, 1);
    }
  });

  it("keeps a corner that was given up only for a neighbour given up as well (RM9.523)", () => {
    // Of two near-full curves in a row, the middle corner goes for one and takes a further one's reason with it.
    for (const [s1, s2, t0, t1, t2, outer] of [
      [340, 340, 60, 80, 80, [348.7, 350.7]], // the last corner keeps its point: 340 before
      [340, 345, 70, 70, 60, [350.4, 352.5]], // the first one does
    ] as const) {
      const w = walked(200, 0.4, [
        { len: 900 },
        { turn: t0 * RAD, r: 300, sweep: s1 * RAD },
        { turn: t1 * RAD, r: 360, sweep: s2 * RAD },
        { turn: t2 * RAD, len: 900 },
      ]);
      const sweepOf = (spec: WallSpec, r: number): number => {
        const [loop] = wallBand({ ...spec, closed: false }, new PointInterner());
        return Math.max(...loop!.map((e) => (e.t === "arc" && e.arc.r === r ? Math.abs(e.arc.sweep) / RAD : 0)));
      };
      for (const spec of [w, fromOtherEnd(w)]) {
        expect(sweepOf(spec, 400), `${t0} ${t1} ${t2}`).toBeCloseTo(outer[0], 1);
        expect(sweepOf(spec, 460), `${t0} ${t1} ${t2}`).toBeCloseTo(outer[1], 1);
      }
      expect(corners(fromOtherEnd(w))).toEqual(corners(w));
    }
  });

  it("draws two near-full curves in a row the same written from either end", () => {
    for (const [r, s1, s2, t0, t1, t2] of [
      [300, 320, 345, -80, -60, -30],
      [300, 320, 355, -80, -60, -80],
      [500, 345, 345, 30, 60, 80],
      [500, 355, 320, -30, 120, 30],
    ] as const) {
      for (const dir of [1, -1]) {
        const w = walked(200, 0.4, [
          { len: 900 },
          { turn: dir * t0 * RAD, r, sweep: dir * s1 * RAD },
          { turn: dir * t1 * RAD, r: r + 60, sweep: dir * s2 * RAD },
          { turn: dir * t2 * RAD, len: 900 },
        ]);
        expect(corners(fromOtherEnd(w)), `${r} ${s1} ${s2} ${t0} ${t1} ${t2} ${dir}`).toEqual(corners(w));
      }
    }
  });
});

describe("a curve tighter than half its wall is thick", () => {
  /** Two straights round a corner of radius `r`, turned clockwise (`1`) or back, rotated by `th`. */
  const rounded = (r: number, turn: 1 | -1, th: number, back: boolean): WallSpec => {
    const at = (x: number, y: number): Point =>
      P(x * Math.cos(th) - turn * y * Math.sin(th), x * Math.sin(th) + turn * y * Math.cos(th));
    const points = [at(0, 0), at(1500, 0), at(1500 + r, r), at(1500 + r, 1500)];
    const arc = arcFromChord(points[1]!, points[2]!, r, turn > 0 ? "cw" : "ccw", false)!;
    return back
      ? { thickness: 300, points: points.reverse(), arcs: [undefined, reverseArc(arc)] }
      : { thickness: 300, points, arcs: [undefined, arc] };
  };

  it("rounds a corner: one closed outline, square inside and curved outside", () => {
    for (const r of [20, 100, 149.99, 150, 150.01, 200]) {
      // Two capped straights out to the square corner, less what the outer curve rounds off it,
      // plus what the inner one leaves in where it has a radius.
      const off = (radius: number): number => (1 - Math.PI / 4) * Math.max(0, radius) ** 2;
      const solid = 300 * (1800 + r) + 300 * 1500 - off(r + 150) + off(r - 150);
      for (const turn of [1, -1] as const) {
        for (const th of [0, Math.PI / 2, 0.4, 2.5]) {
          for (const back of [false, true]) {
            const { outline } = join([rounded(r, turn, th, back)]);
            const what = `${r} ${turn} ${th} ${back}`;
            expect(outline, what).toHaveLength(1);
            expect(edgeEnd(outline[0]![outline[0]!.length - 1]!), what).toBe(edgeStart(outline[0]![0]!));
            expect(Math.abs(loopArea(outline[0]!) - solid), what).toBeLessThan(20);
          }
        }
      }
    }
  });

  it("closes a ring: a hole where the inner face leaves one, solid where it turned inside out", () => {
    const h = 100;
    /** A ring round `x` by `y`, its corners rounded to `r`; `y` 0 makes a capsule of two half circles. */
    const ring = (x: number, y: number, r: number): WallSpec => {
      const [L, R, T, B] = [-r, x + r, -r, y + r];
      if (y === 0) {
        const pts = [P(0, T), P(x, T), P(x, B), P(0, B), P(0, T)];
        const bow = (a: Point, b: Point): Arc => arcFromChord(a, b, r, "cw", false)!;
        return {
          thickness: 2 * h,
          points: pts,
          arcs: [undefined, bow(pts[1]!, pts[2]!), undefined, bow(pts[3]!, pts[4]!)],
        };
      }
      const pts = [P(0, T), P(x, T), P(R, 0), P(R, y), P(x, B), P(0, B), P(L, y), P(L, 0), P(0, T)];
      const arcs = pts.slice(1).map((b, i) => (i % 2 ? arcFromChord(pts[i]!, b, r, "cw", false)! : undefined));
      return { thickness: 2 * h, points: pts, arcs };
    };
    const back = (w: WallSpec): WallSpec => ({
      ...w,
      points: [...w.points].reverse(),
      arcs: [...w.arcs!].reverse().map((a) => a && reverseArc(a)),
    });
    for (const [x, y, r] of [
      [1000, 0, 50],
      [40, 0, 50],
      [1000, 0, 100],
      [1000, 0, 130],
      [1000, 800, 50],
      [1000, 60, 50],
      [30, 40, 50],
      [1000, 60, 100],
    ] as const) {
      // Inside the wall's outer face, less the hole: what lies further than `h` inside the centreline.
      const outer = (x + 2 * (r + h)) * (y + 2 * (r + h)) - (4 - Math.PI) * (r + h) ** 2;
      const [w, d] = [x + 2 * (r - h), y + 2 * (r - h)];
      const hole = w > 0 && d > 0 ? w * d - (4 - Math.PI) * Math.max(0, r - h) ** 2 : 0;
      for (const spec of [ring(x, y, r), back(ring(x, y, r))]) {
        const { outline } = join([spec]);
        const what = `${x} ${y} ${r}`;
        expect(outline, what).toHaveLength(hole > 0 ? 2 : 1);
        expect(Math.abs(outline.reduce((n, l) => n + loopArea(l), 0) - (outer - hole)), what).toBeLessThan(5);
      }
    }
  });

  it("does not cut a hole when both pairs of inner faces have crossed", () => {
    for (const [w, h] of [
      [180, 200],
      [200, 180],
      [300, 300],
      [301, 301],
    ] as const) {
      const points = [P(0, 0), P(w, 0), P(w, h), P(0, h), P(0, 0)];
      for (const pts of [points, [...points].reverse()]) {
        const { outline } = join([{ thickness: 300, points: pts }]);
        const hole = Math.max(0, w - 300) * Math.max(0, h - 300);
        expect(outline).toHaveLength(hole ? 2 : 1);
        expect(outline.reduce((n, l) => n + loopArea(l), 0)).toBe((w + 300) * (h + 300) - hole);
      }
    }
  });

  it("keeps a hole when only the arcs reach beyond the thickness", () => {
    // The endpoints span 180 by 240, but the circle is 300 mm across.
    const a = P(0, 0);
    const b = P(180, 240);
    const arc = arcFromChord(a, b, 150, "cw", false)!;
    const back = arcFromChord(b, a, 150, "cw", false)!;
    const { outline } = join([{ thickness: 250, points: [a, b, a], arcs: [arc, back] }]);
    expect(outline).toHaveLength(2);
    expect(insideAny(outline, P(90, 120))).toBe(false);
  });

  it("and so does a straight ring narrower than its wall is thick", () => {
    const points = [P(0, 0), P(3000, 0), P(3000, 150), P(0, 150), P(0, 0)];
    for (const pts of [points, [...points].reverse()]) {
      const { outline } = join([{ thickness: 200, points: pts }]);
      expect(outline).toHaveLength(1);
      expect(loopArea(outline[0]!)).toBeCloseTo(3200 * 350, 3);
    }
  });

  it("and a straight ring narrower than its wall both ways: solid, with no hole", () => {
    for (const [x, y] of [
      [100, 100],
      [150, 150],
      [190, 120],
      [20, 199],
      [200, 200],
      [201, 210],
      [500, 260],
    ] as const) {
      const hole = Math.max(0, x - 200) * Math.max(0, y - 200);
      for (const th of [0, 0.4]) {
        const at = (u: number, v: number) =>
          P(u * Math.cos(th) - v * Math.sin(th), u * Math.sin(th) + v * Math.cos(th));
        const points = [at(0, 0), at(x, 0), at(x, y), at(0, y), at(0, 0)];
        for (const pts of [points, [...points].reverse()]) {
          const { outline } = join([{ thickness: 200, points: pts }]);
          const what = `${x} ${y} ${th}`;
          expect(outline, what).toHaveLength(hole > 0 ? 2 : 1);
          const solid = outline.reduce((n, l) => n + loopArea(l), 0);
          expect(solid, what).toBeCloseTo((x + 200) * (y + 200) - hole, 3);
        }
      }
    }
  });

  it("turns back on itself: a half circle of radius 100 on a 300 mm wall is solid to its caps", () => {
    for (const dir of ["cw", "ccw"] as const) {
      const { outline } = join([
        { thickness: 300, points: [P(0, 0), P(200, 0)], arcs: [arcFromChord(P(0, 0), P(200, 0), 100, dir, false)!] },
      ]);
      expect(outline, dir).toHaveLength(1);
      expect(loopArea(outline[0]!), dir).toBeCloseTo((Math.PI * 250 ** 2) / 2 + 500 * 150, 3);
    }
  });

  it("and a triangle or polygon ring narrower than its wall, either way round and mirrored; a wider one keeps its hole", () => {
    const rings: Array<[number, number][]> = [
      [
        // Legs longer than the wall is thick, an inner circle (radius 117) smaller than half of it.
        [0, 0],
        [400, 0],
        [0, 400],
      ],
      [
        [180, 0],
        [360, 180],
        [180, 360],
        [0, 180],
      ],
      [
        [0, 0],
        [110, -40],
        [190, 60],
        [120, 170],
        [-10, 130],
      ],
    ];
    for (const ring of rings) {
      for (const [grow, loops] of [
        [1, 1],
        [6, 2],
      ] as const) {
        for (const mirror of [1, -1]) {
          const at = ring.map(([x, y]) => P(mirror * grow * x, grow * y));
          for (const pts of [at, [...at].reverse()]) {
            const spec = { thickness: 300, points: [...pts, pts[0]!] };
            const { outline } = join([spec]);
            const what = `${ring.length} corners, x${grow}, ${mirror}`;
            expect(outline, what).toHaveLength(loops);
            expect(firstHole(spec, outline), what).toBeUndefined();
          }
        }
      }
    }
  });

  it("draws a wall and its mirror image alike", () => {
    const mirrored = (w: WallSpec): WallSpec => {
      const flip = (p: Point) => P(-p.x, p.y);
      return {
        ...w,
        points: w.points.map(flip),
        arcs: w.arcs?.map(
          (a) =>
            a && {
              center: flip(a.center),
              r: a.r,
              a: flip(a.a),
              b: flip(a.b),
              sweep: -a.sweep,
              start: Math.PI - a.start,
            },
        ),
      };
    };
    const area = (w: WallSpec) => join([w]).outline.reduce((n, l) => n + loopArea(l), 0);
    for (const steps of [
      [
        { r: 60, sweep: 90 * RAD },
        { turn: 100 * RAD, len: 1500 },
      ],
      [{ len: 1500 }, { turn: 120 * RAD, len: 100 }, { turn: 60 * RAD, len: 1500 }],
    ]) {
      const w = walked(300, 0.4, steps);
      expect(firstHole(mirrored(w), join([mirrored(w)]).outline)).toBeUndefined();
      expect(area(mirrored(w))).toBeCloseTo(area(w), 3);
    }
  });

  it("leaves a ring of many tiny steps mitred: no more edges than its faces, but for its own sharp ends", () => {
    for (const step of [100, 10]) {
      const points = [P(0, 0)];
      for (let k = 0; k * step < 7000; k++) points.push(P((k + 1) * step, k * step), P((k + 1) * step, (k + 1) * step));
      points.push(P(0, points[points.length - 1]!.y), P(0, 0));
      const loops = wallBand({ thickness: 300, points, closed: false }, new PointInterner());
      expect(loops).toHaveLength(2);
      for (const l of loops) expect(l.length, `${step}`).toBeLessThanOrEqual(points.length - 1 + 8);
    }
  });

  it("keeps all of both segments' solid at a sharp corner beside it", () => {
    for (const r of [20, 60, 100, 140]) {
      for (const sweep of [40, 90, 150, 240]) {
        for (const turn of [60, 100, 150, -60, -100, -150]) {
          for (const dir of [1, -1]) {
            const w = walked(300, 0.4, [
              { r, sweep: dir * sweep * RAD },
              { turn: turn * RAD, len: 1500 },
            ]);
            for (const spec of [w, fromOtherEnd(w)])
              expect(firstHole(spec, join([spec]).outline), `${r} ${dir * sweep} ${turn}`).toBeUndefined();
          }
        }
      }
    }
  });

  it("keeps the solid where a few very short straights turn back on themselves", () => {
    for (const pts of [
      [P(-1000, 0), P(0, 0), P(0, 100), P(14, 62), P(-24, 49), P(1000, 49)],
      [P(-1000, 0), P(0, 0), P(60, 10), P(5, 25), P(70, 40), P(70, 1500)],
    ]) {
      for (const k of [1, -1]) {
        const spec = { thickness: 300, points: pts.map((p) => P(p.x, k * p.y)) };
        for (const w of [spec, fromOtherEnd(spec)]) expect(firstHole(w, join([w]).outline), `${k}`).toBeUndefined();
      }
    }
  });

  it("leaves a long saw edge mitred: past a few teeth no more edges than its faces and the bevels at its points", () => {
    for (const teeth of [40, 400]) {
      const points = [P(0, 0), P(2000, 0)];
      for (let i = 0; i < teeth; i++) points.push(P(2003 + 17 * i, 20), P(2017 + 17 * i, 0));
      points.push(P(4000 + 17 * teeth, 0));
      const [loop] = wallBand({ thickness: 300, points, closed: false }, new PointInterner());
      expect(loop, `${teeth}`).toHaveLength(4 * teeth + 10);
    }
  });

  it("and so does a straight run shorter than the wall is thick, between two sharp corners", () => {
    for (const len of [40, 100, 180, 290]) {
      for (const [t1, t2] of [
        [120, 120],
        [150, 60],
        [120, -130],
        [-150, -150],
      ] as const) {
        const w = walked(300, 0.4, [{ len: 1500 }, { turn: t1 * RAD, len }, { turn: t2 * RAD, len: 1500 }]);
        for (const spec of [w, fromOtherEnd(w)])
          expect(firstHole(spec, join([spec]).outline), `${len} ${t1} ${t2}`).toBeUndefined();
      }
    }
  });

  it("two in a row a hair either side of half its thickness: nothing is missing, from either end", () => {
    for (const [r1, r2] of [
      [149.94, 149.96],
      [149.97, 150.03],
      [150.01, 149.96],
      [150.04, 150.01],
    ] as const) {
      for (const [s1, s2, turn] of [
        [-240, -48, 158],
        [-160, -25, 100],
        [160, 45, -158],
        [200, 25, -110],
        [110, -170, 70],
        [-60, 250, 0],
      ] as const) {
        for (const tail of [[], [{ len: 900 }]]) {
          const w = walked(300, 0.4, [
            { r: r1, sweep: s1 * RAD },
            { turn: turn * RAD, r: r2, sweep: s2 * RAD },
            ...tail,
          ]);
          for (const spec of [w, fromOtherEnd(w)]) {
            const { outline } = join([spec]);
            const what = `${r1} ${r2} ${s1} ${s2} ${turn}`;
            for (const l of outline) expect(edgeEnd(l[l.length - 1]!), what).toBe(edgeStart(l[0]!));
            expect(firstHole(spec, outline), what).toBeUndefined();
          }
        }
      }
    }
  });

  it("joins a thinner straight wall that runs into its end", () => {
    const arc = arcFromChord(P(0, 0), P(100, 100), 100, "cw", false)!;
    const { outline } = join([
      { thickness: 300, points: [P(0, 0), P(100, 100)], arcs: [arc] },
      { thickness: 100, points: [P(-900, 0), P(0, 0)] },
    ]);
    expect(outline).toHaveLength(1);
    expect(edgeEnd(outline[0]![outline[0]!.length - 1]!)).toBe(edgeStart(outline[0]![0]!));
    for (const p of [P(-800, 0), P(-100, 0), P(60, 30), arcPointAt(arc, 0.5)]) expect(insideAny(outline, p)).toBe(true);
  });
});

/* ------------------------------------------------------------------------- fills */

describe("fills by material group", () => {
  // A 100 mm brick partition running INTO a 250 mm concrete shell.
  const specs: WallSpec[] = [
    { points: [P(0, 0), P(10000, 0)], thickness: 250, group: "concrete" },
    { points: [P(5000, 0), P(5000, 4000)], thickness: 100, group: "brick" },
  ];

  it("the brick fill stops at the concrete's face — its cap does not enter the shell", () => {
    const r = join(specs);
    const brick = r.fills.find((f) => f.group === "brick")!.loops;
    expect(brick.length).toBeGreaterThan(0);
    // The brick region must not include any point inside the concrete band.
    for (const y of [-100, 0, 100]) {
      expect(insideAny(brick, P(5000, y))).toBe(false);
    }
    // But it does include the partition below the shell's face.
    expect(insideAny(brick, P(5000, 500))).toBe(true);
    expect(insideAny(brick, P(5000, 3900))).toBe(true);
  });

  it("the two groups' fills do not overlap anywhere", () => {
    const r = join(specs);
    const brick = r.fills.find((f) => f.group === "brick")!.loops;
    const concrete = r.fills.find((f) => f.group === "concrete")!.loops;
    let both = 0;
    let either = 0;
    for (let x = -300; x <= 10300; x += 37) {
      for (let y = -300; y <= 4300; y += 23) {
        const p = P(x, y);
        const a = insideAny(brick, p);
        const b = insideAny(concrete, p);
        if (a && b) both++;
        if (a || b) either++;
      }
    }
    expect(both).toBe(0);
    expect(either).toBeGreaterThan(100);
  });

  it("their union is the outline — every sampled point agrees", () => {
    const r = join(specs);
    const brick = r.fills.find((f) => f.group === "brick")!.loops;
    const concrete = r.fills.find((f) => f.group === "concrete")!.loops;
    let mismatches = 0;
    for (let x = -300; x <= 10300; x += 37) {
      for (let y = -300; y <= 4300; y += 23) {
        const p = P(x, y);
        const union = insideAny(brick, p) || insideAny(concrete, p);
        if (union !== insideAny(r.outline, p)) mismatches++;
      }
    }
    expect(mismatches).toBe(0);
  });

  it("a single-group plan puts every wall in that one fill", () => {
    const r = join([
      { points: [P(0, 0), P(4000, 0)], thickness: 200 },
      { points: [P(4000, 0), P(4000, 3000)], thickness: 200 },
    ]);
    expect(r.fills).toHaveLength(1);
    expect(vertKeys(r.fills[0]!.loops)).toEqual(vertKeys(r.outline));
  });
});

/* ---------------------------------------------------------------------- closed ring */

describe("a closed ring with partitions", () => {
  // The partition runs to the RING'S CENTRELINES, so its square caps (y = -50 and 6050)
  // land inside the ring's own poché (y ∈ [-125, 125] and [5875, 6125]) and the two rooms
  // are genuinely separate. A partition stopped at the inner faces would float, leaving
  // one connected room and a second outer loop.
  const r = join([
    { points: [P(0, 0), P(8000, 0), P(8000, 6000), P(0, 6000)], closed: true, thickness: 250 },
    { points: [P(4000, 0), P(4000, 6000)], thickness: 100 },
  ]);

  it("gives one outer loop and the holes the rooms make", () => {
    const outer = r.outline.filter((l) => loopArea(l) > 0);
    const holes = r.outline.filter((l) => loopArea(l) < 0);
    expect(outer).toHaveLength(1);
    expect(holes).toHaveLength(2); // the partition splits the interior in two
    expect(Math.abs(loopArea(outer[0]!))).toBeCloseTo(8250 * 6250, 6);
  });

  it("fills solid in the walls and hollow in both rooms", () => {
    expect(insideAny(r.outline, P(4000, 0))).toBe(true); // the north wall
    expect(insideAny(r.outline, P(4000, 3000))).toBe(true); // the partition
    expect(insideAny(r.outline, P(2000, 3000))).toBe(false); // room A
    expect(insideAny(r.outline, P(6000, 3000))).toBe(false); // room B
    expect(insideAny(r.outline, P(-200, 3000))).toBe(false); // outside
  });
});

/* -------------------------------------------------------------------- emission */

describe("emitLoops / loopsToPolygons", () => {
  it("an all-straight set becomes a `region` — the primitive every backend already has", () => {
    const r = join([{ points: [P(0, 0), P(4000, 0)], thickness: 200 }]);
    const prim = emitLoops(r.outline);
    expect(prim.t).toBe("region");
    if (prim.t === "region") expect(prim.loops[0]).toHaveLength(4);
  });

  it("a set with any curve becomes a `path`, arcs cut into minor pieces", () => {
    const arc = arcFromChord(P(2000, 0), P(0, 2000), 2000, "ccw", false)!;
    const r = join([{ points: [P(2000, 0), P(0, 2000)], arcs: [arc], thickness: 200 }]);
    const prim = emitLoops(r.outline);
    expect(prim.t).toBe("path");
    if (prim.t === "path") {
      const arcs = prim.loops.flatMap((l) => l.edges.filter((e) => e.t === "arc"));
      expect(arcs.length).toBeGreaterThan(0);
      // Every emitted arc is a MINOR piece: its chord is at most 2r·sin(60°).
      for (const lp of prim.loops) {
        let from = lp.start;
        for (const e of lp.edges) {
          if (e.t === "arc") {
            const chord = Math.hypot(e.to.x - from.x, e.to.y - from.y);
            expect(chord).toBeLessThanOrEqual(2 * e.r * Math.sin(Math.PI / 3) + 1e-6);
          }
          from = e.to;
        }
      }
      // The closing edge is present: the last edge lands back on the start.
      for (const lp of prim.loops) {
        const last = lp.edges[lp.edges.length - 1]!;
        expect(pointKey(last.to)).toBe(pointKey(lp.start));
      }
    }
  });

  it("loopsToPolygons tessellates for a hatch, without repeating a shared endpoint", () => {
    const arc = arcFromChord(P(2000, 0), P(0, 2000), 2000, "ccw", false)!;
    const r = join([{ points: [P(2000, 0), P(0, 2000)], arcs: [arc], thickness: 200 }]);
    const polys = loopsToPolygons(r.outline);
    expect(polys).toHaveLength(r.outline.length);
    for (const poly of polys) {
      expect(poly.length).toBeGreaterThan(3);
      expect(pointKey(poly[0]!)).not.toBe(pointKey(poly[poly.length - 1]!));
    }
  });
});

/* ------------------------------------------------- regressions from failing seeds */

describe("regressions — cases a property run found, pinned as examples", () => {
  /** Every loop closes: each edge ends where the next begins, cyclically. */
  const allClosed = (loops: EdgeLoop[]): boolean =>
    loops.every((l) => l.every((e, k) => pointKey(edgeEnd(e)) === pointKey(edgeStart(l[(k + 1) % l.length]!))));

  it("a lone curved wall yields ONE closed loop — not a stray one-edge loop beside it", () => {
    // `joinWalls` used to build its own `PointInterner` and leave the caller's alone, so
    // a band vertex and a split point at the SAME position were different objects. Every
    // identity test in the layer then answered "different", `addSplit` registered a split
    // AT an endpoint, and the 0.014 mm sub-edge that produced came back as a loop of its
    // own with an area of 0.012 mm². One interner per call, seeded from the input, is the
    // fix; this is the smallest input that showed it.
    const arc = arcFromChord(P(0, 0), P(1500, 0), 1401.6082102156001, "ccw", false)!;
    const r = join([{ points: [P(0, 0), P(1500, 0)], arcs: [arc], thickness: 120 }]);
    expect(r.outline).toHaveLength(1);
    expect(r.outline[0]).toHaveLength(8);
    expect(allClosed(r.outline)).toBe(true);
    expect(Math.abs(loopArea(r.outline[0]!))).toBeGreaterThan(200000);
  });

  it("a bulging arc into an acute straight run closes, though the band overlaps ITSELF", () => {
    // The case that rules out the purely analytic side rule. A 120° arc meeting a nearly
    // reversed straight run buries part of its own boundary inside its own solid — the
    // true windings there are 2 and 1, not 1 and 0 — so "the own band's material is on
    // the side its coincident edge says" keeps an edge that must be dropped.
    const arc = arcFromChord(P(0, 0), P(1500, 0), 862.4999999999999, "cw", false)!;
    const r = join([
      {
        points: [P(0, 0), P(1500, 0), P(1284.8304283909251, -1484.4871354961508)],
        arcs: [arc, undefined],
        thickness: 120,
      },
    ]);
    expect(allClosed(r.outline)).toBe(true);
    expect(r.outline.every((l) => l.length >= 3 || l.some((e) => e.t === "arc"))).toBe(true);
  });

  it("an opening centred on a deep arc leaves two closed halves, no 0.01 mm sliver", () => {
    // Two points 0.01 mm apart could round to different interner cells and stay distinct
    // while `pointKey` called them equal; the chainer, which keys vertices by `pointKey`,
    // then read the sliver between them as a self-loop. The fuse radius is now the cell
    // DIAGONAL, so same key implies same object.
    const arc = arcFromChord(P(-500, 0), P(3445.3873829037966, 0), 2280.882896778086, "cw", false)!;
    const r = join([
      {
        points: [P(-500, 0), P(3445.3873829037966, 0)],
        arcs: [arc],
        thickness: 310,
        openings: [{ at: arcPointAt(arc, 0.5), width: 700 }],
      },
    ]);
    expect(r.outline).toHaveLength(2);
    expect(allClosed(r.outline)).toBe(true);
    // The doorway splits the wall into two equal halves.
    const [a, b] = r.outline.map((l) => Math.abs(loopArea(l)));
    expect(a).toBeCloseTo(b!, 3);
  });

  it("the caller need NOT share an interner with joinWalls", () => {
    // The same plan built with one interner per wall must join identically to one built
    // with a single shared interner — the API must not depend on the caller's bookkeeping.
    const specs: WallSpec[] = [
      { points: [P(0, 0), P(4000, 0)], thickness: 200 },
      { points: [P(4000, 0), P(4000, 3000)], thickness: 200 },
    ];
    const shared = join(specs);
    const perWall = specs.map((spec, index) => {
      const own = new PointInterner();
      const loops = wallBand({ thickness: spec.thickness, points: spec.points, closed: false }, own);
      return { index, id: `w${index}`, thickness: spec.thickness, group: "brick", loops, bbox: bandBBox(loops) };
    });
    const split = joinWalls(perWall, [], ["brick"]);
    expect(vertKeys(split.outline)).toEqual(vertKeys(shared.outline));
    expect(split.outline.map((l) => l.length)).toEqual(shared.outline.map((l) => l.length));
  });
});
