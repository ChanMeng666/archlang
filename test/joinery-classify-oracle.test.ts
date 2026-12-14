/**
 * The joinery's classification (card RM9.123) against the full scan it replaced, kept here
 * VERBATIM as the oracle and compared BIT FOR BIT.
 *
 * The classification used to read every band edge of its midpoint's wall-index cell for every edge
 * group, which is sub-edges x band-edges where walls overlap. It now reads only what can change the
 * answer (`classify`, `src/geometry/joinery.ts`), and the gate is that it changes nothing: per group,
 * the offset its probes are read at (compared with `Object.is`), the wall that owns each side
 * (compared by identity) and, for a split, each side's face. The offset is compared on its own
 * because no shipped plan's drawing depends on it: an over-eager prune of the nearest-boundary search
 * left every corpus digest unmoved, so only this comparison can see one.
 *
 * Inputs: every shipped example storey by storey, the joinery arbitraries, and families aimed at the
 * prunes: overlapping piles, faces a few hundredths of a millimetre apart (the nearest-boundary
 * search decides the offset), walls thinner than the offset's search (whose reach is shorter than
 * it), curves, openings, a split by face, and walls that share an `index` (the full-scan path).
 * Each block counts the groups that reached what it is about, so a green run is not a vacuous one.
 */

import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { Point } from "../src/ast.js";
import { distPointToArc } from "../src/geometry/arc.js";
import {
  type Edge,
  PointInterner,
  SNAP_MM,
  edgeEnd,
  edgeStart,
  edgeTangentAt,
  loopBBox,
  loopWinding,
  openingCut,
  wallBand,
} from "../src/geometry/band.js";
import { GridIndex, type GridBox } from "../src/geometry/grid-index.js";
import { perp } from "../src/geometry/intersect.js";
import {
  type ClassifyTrace,
  type EdgeGroup,
  type JoineryCut,
  type JoineryWall,
  bandBBox,
  joinWalls,
  pointCell,
} from "../src/geometry/joinery.js";
import { distPointToSegment } from "../src/geometry.js";
import { hatchKey, hatchOf } from "../src/hatches.js";
import { makeVirtualWorld } from "../src/index.js";
import type { RWall } from "../src/ir.js";
import { resolveAll } from "../src/ir.js";
import { parse } from "../src/parser.js";
import { MITER_LIMIT } from "../src/scene.js";
import { type WallSpec, angledWalls, rectilinearWalls, renderWalls } from "./helpers/arbitrary-joinery.js";
import { runs } from "./setup/fast-check.js";

/* ---------------------------------------------------------------------------
 * The oracle: the classification before RM9.123, verbatim (`joinWalls`'s index, `contextAt` and
 * group map, `ownerAt`, `faceAt`), returning each group's probe offset with its readings
 * ------------------------------------------------------------------------- */

const REACH_FACTOR = 1 + MITER_LIMIT;

/** A single edge's bounding box (arc bulges included, closed form). */
const edgeBBox = (e: Edge): GridBox => loopBBox([e]);

/** A sub-edge's owner on one side: the thickest wall whose material is there, or `null`. */
type Owner = JoineryWall | null;

/** Nonzero winding over a wall's whole band (its outer loop and any hole). */
function bandContains(w: JoineryWall, p: Point): boolean {
  let n = 0;
  for (const l of w.loops) n += loopWinding(l, p);
  return n !== 0;
}

/** Thickest first, ties by index — the order a candidate list is scanned in. */
const byOwnership = (a: JoineryWall, b: JoineryWall): number => b.thickness - a.thickness || a.index - b.index;

function ownerAtBefore(p: Point, wallsNear: readonly JoineryWall[], cuts: GridIndex<JoineryCut>): Owner {
  let inCut = false;
  cuts.forEach({ minX: p.x, minY: p.y, maxX: p.x, maxY: p.y }, (c) => {
    if (!inCut && loopWinding(c.loop, p) !== 0) inCut = true;
  });
  if (inCut) return null;
  for (const w of wallsNear) if (bandContains(w, p)) return w;
  return null;
}

/** Run length of an edge — arc length for a curve, never its chord. */
const edgeLength = (e: Edge): number =>
  e.t === "arc" ? Math.abs(e.arc.r * e.arc.sweep) : Math.hypot(e.b.x - e.a.x, e.b.y - e.a.y);

/** Distance from a point to an edge — exact for both kinds, never sampled. */
const edgeDist = (p: Point, e: Edge): number =>
  e.t === "arc" ? distPointToArc(p, e.arc) : distPointToSegment(p, edgeStart(e), edgeEnd(e));

function faceAtBefore(
  p: Point,
  owner: Owner,
  wallsNear: readonly JoineryWall[],
  faces: readonly string[],
): string | undefined {
  if (owner === null) return undefined;
  const rank = (w: JoineryWall): number => faces.indexOf(w.face ?? "");
  let best = owner;
  let bestRank = rank(owner);
  for (const w of wallsNear) {
    if (w === owner || w.thickness !== owner.thickness || w.group !== owner.group) continue;
    const r = rank(w);
    if (r < bestRank && bandContains(w, p)) {
      best = w;
      bestRank = r;
    }
  }
  return best.face ?? "";
}

interface Before {
  d: number;
  plus: Owner;
  minus: Owner;
  plusFace?: string;
  minusFace?: string;
}

function classifyBefore(
  edgeGroups: readonly EdgeGroup[],
  wallsSorted: readonly JoineryWall[],
  cutsSorted: readonly JoineryCut[],
  faces: readonly string[] | undefined,
): Before[] {
  // Spatial index over each wall's BAND EDGES, so the containment question reaches only
  // the walls actually near the point. Indexing the wall's whole bbox instead is what
  // made this the hot loop: a closed ring's band bbox is the WHOLE BUILDING, so every
  // midpoint wound every wall in the plan.
  const reachOf = (w: JoineryWall): number => (w.thickness / 2) * REACH_FACTOR;
  const edgeBoxes: GridBox[] = [];
  const entries: Array<{ wall: JoineryWall; edge: Edge; reach: number; slot: number }> = [];
  // One SLOT per distinct wall `index`, so `contextAt` can de-duplicate candidate walls by
  // index with a stamp array instead of a `Set` per group. Keyed by the index VALUE, as the
  // `Set` was, so two walls that shared an index would still collapse to the first one met.
  const slotOf = new Map<number, number>();
  for (const w of wallsSorted) {
    const reach = reachOf(w);
    let slot = slotOf.get(w.index);
    if (slot === undefined) {
      slot = slotOf.size;
      slotOf.set(w.index, slot);
    }
    for (const l of w.loops) {
      for (const e of l) {
        const b = edgeBBox(e);
        // Grown by the offset ceiling too: a wall that covers the PROBE must be a
        // candidate, and the probe sits up to `SNAP_MM * 4` off the midpoint queried.
        const g = reach + SNAP_MM * 4;
        const box = { minX: b.minX - g, minY: b.minY - g, maxX: b.maxX + g, maxY: b.maxY + g };
        edgeBoxes.push(box);
        entries.push({ wall: w, edge: e, reach: g, slot });
      }
    }
  }
  // Sized by `pointCell`, because the queries here are single POINTS: a fine cell keeps
  // the candidate list per probe short, and the distance test that follows is what stops
  // a winding walk. Coarsening it to `spanCell` was measured and is 50% slower overall.
  const wallIndex = new GridIndex<number>(pointCell(edgeBoxes));
  for (let i = 0; i < entries.length; i++) wallIndex.insert(edgeBoxes[i]!, i);
  const cutIndex = new GridIndex<JoineryCut>(pointCell(cutsSorted.map((c) => c.bbox)));
  for (const c of cutsSorted) cutIndex.insert(c.bbox, c);

  const pointBox = (p: Point): GridBox => ({ minX: p.x, minY: p.y, maxX: p.x, maxY: p.y });

  /**
   * Everything a group needs, from ONE index query.
   *
   * The candidate walls and the safe offset come out of the same scan because they read
   * the same thing: the band edges near the midpoint, with their exact distances. Asking
   * separately cost five queries per group (one for the offset, two per side for walls
   * and cuts) where one does.
   *
   * `dmin` counts only boundaries at least `SNAP_MM` away. Anything nearer is, by this
   * layer's own resolution, the same curve as the one being classified - which is exactly
   * what the group's coincident members are - so including it would collapse the offset
   * to nothing on every ordinary edge.
   */
  // `seen[slot] === query` marks a wall already taken by the current `contextAt` call.
  const seen = new Int32Array(slotOf.size).fill(-1);
  let query = 0;
  const contextAt = (mid: Point, cap: number): { walls: JoineryWall[]; dmin: number } => {
    const stamp = query++;
    const walls: JoineryWall[] = [];
    let dmin = Number.POSITIVE_INFINITY;
    wallIndex.forEach(pointBox(mid), (i) => {
      const en = entries[i]!;
      const d = edgeDist(mid, en.edge);
      if (d >= SNAP_MM && d < dmin) dmin = d;
      if (d > en.reach || seen[en.slot] === stamp) return;
      seen[en.slot] = stamp;
      walls.push(en.wall);
    });
    cutIndex.forEach(pointBox(mid), (c) => {
      for (const e of c.loop) {
        const d = edgeDist(mid, e);
        if (d >= SNAP_MM && d < dmin) dmin = d;
      }
    });
    walls.sort(byOwnership);
    return { walls, dmin: Math.min(cap, dmin / 2) };
  };

  return edgeGroups.map((g): Before => {
    const span = edgeLength(g.rep);
    // The ceiling is deliberately SMALL - four times the interner's own fusing distance,
    // or a quarter of the edge if that is smaller. It does not need to be the largest
    // safe step, only a safe one, and a large ceiling makes the search box large too.
    let cap = Math.min(span / 4, SNAP_MM * 4);
    if (g.rep.t === "arc") cap = Math.min(cap, g.rep.arc.r / 4);
    const ctx = contextAt(g.mid, cap);
    // A floor keeps a pathologically close neighbour from collapsing the step to zero.
    const d = Math.max(ctx.dmin, 1e-9);
    const n = perp(edgeTangentAt(g.rep, g.mid));
    const read = (sign: 1 | -1): Owner => {
      const p = { x: g.mid.x + sign * n.x * d, y: g.mid.y + sign * n.y * d };
      return ownerAtBefore(p, ctx.walls, cutIndex);
    };
    const plus = read(1);
    const minus = read(-1);
    if (!faces) return { d, plus, minus };
    // A split also asks which FACE the solid on each side belongs to (`faceAt`), at the
    // very probe point the owner was read at.
    const face = (sign: 1 | -1, owner: Owner): string | undefined => {
      const p = { x: g.mid.x + sign * n.x * d, y: g.mid.y + sign * n.y * d };
      return faceAtBefore(p, owner, ctx.walls, faces);
    };
    return { d, plus, minus, plusFace: face(1, plus), minusFace: face(-1, minus) };
  });
}

/* ---------------------------------------------------------------------------
 * Inputs
 * ------------------------------------------------------------------------- */

interface Input {
  name: string;
  walls: JoineryWall[];
  cuts: JoineryCut[];
  groups: string[];
  faces?: string[];
}

const EXAMPLES = join(dirname(fileURLToPath(import.meta.url)), "..", "examples");
const files: Record<string, string> = {};
const walk = (dir: string, prefix: string): void => {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) walk(join(dir, e.name), `${prefix}${e.name}/`);
    else if (e.name.endsWith(".arch")) files[`${prefix}${e.name}`] = readFileSync(join(dir, e.name), "utf8");
  }
};
walk(EXAMPLES, "");
const world = makeVirtualWorld(files);

/** One storey's wall set as `joinCounted` (src/wall-lowering.ts) builds it, filed by category. */
function inputOf(name: string, walls: readonly RWall[]): Input {
  const intern = new PointInterner();
  const jwalls: JoineryWall[] = [];
  const cuts: JoineryCut[] = [];
  for (let i = 0; i < walls.length; i++) {
    const w = walls[i]!;
    const loops = wallBand(w, intern);
    if (loops.length > 0) {
      jwalls.push({
        index: i,
        id: w.id,
        thickness: w.thickness,
        group: hatchKey(hatchOf(w)),
        face: w.category,
        loops,
        bbox: bandBBox(loops),
      });
    }
    for (const op of w.openings) {
      const loop = openingCut(w, op, intern);
      if (loop) cuts.push({ index: cuts.length, loop, bbox: loopBBox(loop) });
    }
  }
  const faces = [...new Set(jwalls.map((w) => w.face!))].sort();
  return { name, walls: jwalls, cuts, groups: [...new Set(jwalls.map((w) => w.group))].sort(), faces };
}

const CORPUS: Input[] = Object.keys(files)
  .sort()
  .flatMap((name) => {
    const { plan } = parse(files[name]!);
    const res = resolveAll(plan!, undefined, world);
    const storeys =
      res.levels.length > 0 ? res.levels.map((l) => ({ lv: l.level, ir: l.ir })) : [{ lv: 0, ir: res.ir }];
    return storeys.map(({ lv, ir }) => inputOf(`${name} L${lv}`, ir.walls));
  })
  .filter((inp) => inp.walls.length > 0);

/** A spec set as `joinWalls` input, each wall filed under one of two faces by its position. */
function rendered(name: string, specs: readonly WallSpec[]): Input {
  const r = renderWalls(specs);
  const walls = r.walls.map((w, i) => ({ ...w, face: i % 3 === 0 ? "exterior" : "interior" }));
  return { name, walls, cuts: r.cuts, groups: r.groups, faces: ["exterior", "interior"] };
}

const ARBITRARY: Input[] = [rectilinearWalls, angledWalls].flatMap((arb, k) =>
  fc.sample(arb, { numRuns: runs(300), seed: 123 + k }).map((specs, i) => rendered(`arbitrary ${k}:${i}`, specs)),
);

/** A deterministic stream in [0, 1) (an LCG), so the families below are fixed inputs. */
function stream(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1103515245) + 12345) >>> 0;
    return s / 2 ** 32;
  };
}

const spec = (points: Point[], thickness: number, group: string, more: Partial<WallSpec> = {}): WallSpec => ({
  points,
  thickness,
  closed: false,
  group,
  openings: [],
  ...more,
});

/** Overlapping piles: zig-zags a millimetre apart, every band over every other (the dense case). */
const PILES: Input[] = [4, 8, 12].map((n) => {
  const specs: WallSpec[] = [];
  for (let k = 0; k < n; k++) {
    const points: Point[] = [];
    for (let i = 0; i < 10; i++) points.push({ x: i * 7, y: k + (i % 2) * 3 });
    specs.push(spec(points, 100, k % 2 === 0 ? "brick" : "block"));
  }
  return rendered(`pile ${n}`, specs);
});

/**
 * Faces a few hundredths of a millimetre apart, so the nearest OTHER boundary (`dmin`) decides the
 * offset: two parallel walls whose facing faces are `gap` apart, turned by an angle, crossed by a
 * third, some curved, some with an opening.
 */
const NEAR: Input[] = [];
{
  const rnd = stream(7);
  const gaps = [0.004, 0.012, 0.016, 0.03, 0.05, 0.07, 0.09, 0.11, 0.13, 0.2];
  for (let n = 0; n < 60; n++) {
    const gap = gaps[n % gaps.length]!;
    const turn = rnd() * Math.PI;
    const c = Math.cos(turn);
    const s = Math.sin(turn);
    const at = (x: number, y: number): Point => ({ x: 1000 + x * c - y * s, y: 1000 + x * s + y * c });
    const t1 = [100, 200, 300][n % 3]!;
    const t2 = [100, 150][n % 2]!;
    const off = t1 / 2 + t2 / 2 + gap;
    const specs = [
      spec([at(0, 0), at(3000, 0)], t1, "brick", n % 4 === 0 ? { openings: [{ t: 0.5, width: 900 }] } : {}),
      spec([at(500, off), at(2500, off)], t2, n % 5 === 0 ? "block" : "brick"),
      spec([at(1500, -800), at(1500, 900)], [100, 0.05][n % 2]!, "brick"),
    ];
    if (n % 6 === 0)
      specs.push(spec([at(200, -300), at(2800, -300)], 100, "brick", { arc: { radius: 2000, dir: "cw" } }));
    NEAR.push(rendered(`near ${n} gap ${gap}`, specs));
  }
}

/**
 * Walls thinner than the offset search: a reach of `REACH_FACTOR · t / 2 + 4 · SNAP_MM` below twice the
 * ceiling (`8 · SNAP_MM`), so a boundary can sit inside the search yet outside the cell the full scan
 * read. Mixed with ordinary walls that cross and overlap them.
 */
const THIN: Input[] = [];
{
  const rnd = stream(11);
  for (let n = 0; n < 60; n++) {
    const specs: WallSpec[] = [];
    const count = 3 + Math.floor(rnd() * 5);
    for (let k = 0; k < count; k++) {
      const x = Math.round(rnd() * 400) / 4;
      const y = Math.round(rnd() * 400) / 4;
      const len = 5 + Math.round(rnd() * 200);
      const vertical = rnd() < 0.5;
      const b = vertical ? { x, y: y + len } : { x: x + len, y };
      const t = [0.01, 0.02, 0.05, 0.1, 0.5, 20][Math.floor(rnd() * 6)]!;
      specs.push(spec([{ x, y }, b], t, "brick"));
    }
    THIN.push(rendered(`thin ${n}`, specs));
  }
  // Two thin walls whose facing faces are 0.1 mm apart, inside the search (0.12 mm) but beyond the
  // nearer one's grown box; tiny stubs elsewhere keep the cells a fraction of a millimetre, and the
  // pair steps across a cell line so that some midpoints and their neighbour fall in different cells.
  for (let k = 0; k < 40; k++) {
    const y = k * 0.0137;
    const specs = [
      spec(
        [
          { x: 0, y },
          { x: 5, y },
        ],
        0.01,
        "brick",
      ),
      spec(
        [
          { x: 0, y: y + 0.11 },
          { x: 5, y: y + 0.11 },
        ],
        0.01,
        "brick",
      ),
    ];
    for (let i = 0; i < 12; i++)
      specs.push(
        spec(
          [
            { x: 50 + i, y: 3 },
            { x: 50.3 + i, y: 3 },
          ],
          0.01,
          "brick",
        ),
      );
    THIN.push(rendered(`thin pair ${k}`, specs));
  }
}

/** Random wall sets: arcs, closed rings, openings, mixed thickness and material. */
const MIXED: Input[] = [];
{
  const rnd = stream(23);
  for (let n = 0; n < 80; n++) {
    const specs: WallSpec[] = [];
    const count = 2 + Math.floor(rnd() * 6);
    for (let k = 0; k < count; k++) {
      const points: Point[] = [];
      const np = 2 + Math.floor(rnd() * 3);
      for (let i = 0; i < np; i++) points.push({ x: Math.round(rnd() * 3000), y: Math.round(rnd() * 3000) });
      const closed = np > 2 && rnd() < 0.3;
      const more: Partial<WallSpec> = { closed };
      if (rnd() < 0.3) more.arc = { radius: 1500 + Math.round(rnd() * 2000), dir: rnd() < 0.5 ? "cw" : "ccw" };
      if (rnd() < 0.4) more.openings = [{ t: 0.5, width: 700 }];
      specs.push(
        spec(points, [100, 100, 200, 300, 30][Math.floor(rnd() * 5)]!, rnd() < 0.7 ? "brick" : "concrete", more),
      );
    }
    MIXED.push(rendered(`mixed ${n}`, specs));
  }
}

/** Two walls share an `index` (no caller makes this): the classification falls back to the full scan. */
const SHARED_INDEX: Input[] = [...ARBITRARY.slice(0, 40), ...MIXED.slice(0, 20)]
  .filter((inp) => inp.walls.length >= 2)
  .map((inp) => ({
    ...inp,
    name: `${inp.name} shared index`,
    walls: inp.walls.map((w, i) => (i === 1 ? { ...w, index: inp.walls[0]!.index } : w)),
  }));

/* ---------------------------------------------------------------------------
 * The comparison
 * ------------------------------------------------------------------------- */

interface Tally {
  groups: number;
  /** Groups whose offset came from the nearest other boundary, not the ceiling. */
  byNeighbour: number;
  /**
   * Groups whose offset a search over EVERY boundary (not only the midpoint's cell) would have
   * set differently: the full scan's cell decided it, so the classification's own cell rule did.
   */
  byCell: number;
}

/** Every boundary of an input: band edges and cut edges. */
const allEdges = (walls: readonly JoineryWall[], cuts: readonly JoineryCut[]): Edge[] => [
  ...walls.flatMap((w) => w.loops.flat()),
  ...cuts.flatMap((c) => c.loop),
];

/**
 * Runs the classification and the oracle on one input (split mode when `faces`) and throws on a
 * difference. `global`: also search every boundary for each group, to count {@link Tally.byCell}.
 */
function compare(inp: Input, faces: readonly string[] | undefined, tally: Tally, global: boolean): void {
  let trace: ClassifyTrace | undefined;
  joinWalls(inp.walls, inp.cuts, inp.groups, faces, undefined, (t) => {
    trace = t;
  });
  if (!trace) return;
  const everywhere = global ? allEdges(trace.walls, trace.cuts) : null;
  const before = classifyBefore(trace.groups, trace.walls, trace.cuts, trace.faces);
  expect(trace.classified.length).toBe(before.length);
  for (let i = 0; i < before.length; i++) {
    const b = before[i]!;
    const a = trace.classified[i]!;
    const where = `${inp.name}${faces ? " (split)" : ""}, group ${i}`;
    if (!Object.is(trace.offsets[i], b.d)) throw new Error(`${where}: offset ${trace.offsets[i]} vs ${b.d}`);
    if (a.plus !== b.plus || a.minus !== b.minus) throw new Error(`${where}: owners differ`);
    if (a.plusFace !== b.plusFace || a.minusFace !== b.minusFace) throw new Error(`${where}: faces differ`);
    tally.groups++;
    const g = trace.groups[i]!;
    let cap = Math.min(edgeLength(g.rep) / 4, SNAP_MM * 4);
    if (g.rep.t === "arc") cap = Math.min(cap, g.rep.arc.r / 4);
    if (b.d < cap) tally.byNeighbour++;
    if (everywhere) {
      let dmin = Number.POSITIVE_INFINITY;
      for (const e of everywhere) {
        const d = edgeDist(g.mid, e);
        if (d >= SNAP_MM && d < dmin) dmin = d;
      }
      if (!Object.is(Math.max(Math.min(cap, dmin / 2), 1e-9), b.d)) tally.byCell++;
    }
  }
}

const run = (inputs: readonly Input[], split: boolean, global = false): Tally => {
  const tally: Tally = { groups: 0, byNeighbour: 0, byCell: 0 };
  for (const inp of inputs) compare(inp, split ? inp.faces : undefined, tally, global);
  return tally;
};

describe("the pruned classification equals the full scan, bit for bit", () => {
  it("on every example, storey by storey, plain and split by category", () => {
    expect(CORPUS.length).toBeGreaterThanOrEqual(29);
    const plain = run(CORPUS, false);
    const split = run(CORPUS, true);
    expect(plain.groups).toBeGreaterThan(1000);
    expect(split.groups).toBe(plain.groups);
  });

  it("on the joinery arbitraries, plain and split", () => {
    expect(run(ARBITRARY, false).groups).toBeGreaterThan(0);
    expect(run(ARBITRARY, true).groups).toBeGreaterThan(0);
  });

  it("on overlapping piles, where every band covers every other", () => {
    const t = run(PILES, true);
    expect(t.groups).toBeGreaterThan(100);
    expect(run(PILES, false).groups).toBe(t.groups);
  });

  it("where faces are hundredths of a millimetre apart, so the nearest boundary sets the offset", () => {
    const t = run(NEAR, true);
    run(NEAR, false);
    // Not vacuous: the neighbour, not the ceiling, set the offset of these groups.
    expect(t.byNeighbour).toBeGreaterThan(20);
  });

  it("with walls thinner than the offset search, where the cell, not the distance, bounds it", () => {
    const t = run(THIN, true, true);
    run(THIN, false);
    expect(t.byNeighbour, "no offset came from a neighbour").toBeGreaterThan(0);
    // Not vacuous: a nearer boundary outside the midpoint's cell was left out of these offsets, as
    // the full scan left it out.
    expect(t.byCell, "no offset was bounded by the cell").toBeGreaterThan(0);
  });

  it("on random wall sets with curves, rings and openings", () => {
    expect(run(MIXED, true).groups).toBeGreaterThan(0);
    expect(run(MIXED, false).groups).toBeGreaterThan(0);
  });

  it("when two walls share an index (the full-scan path)", () => {
    expect(SHARED_INDEX.length).toBeGreaterThan(20);
    expect(run(SHARED_INDEX, true).groups).toBeGreaterThan(0);
    expect(run(SHARED_INDEX, false).groups).toBeGreaterThan(0);
  });
});
