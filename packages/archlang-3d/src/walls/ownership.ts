/**
 * Per-wall ownership (H1): the region of the joined wall solid each wall owns, from the core's
 * one joinery. `joinWallSet(walls, groups, { faceOf, faces })` partitions every group's fill by
 * face; with one face per wall the partition IS the ownership, so the 3D package never derives a
 * second footprint (ADR 0018, ADR 0031).
 *
 * Two rules from the wall-geometry spike:
 *  1. one solid per CONNECTED PIECE: a wall can own several pieces (a thinner wall split by a
 *     thicker one), and two pieces touching at a point are separate solids;
 *  2. an opening's cut is removed from EVERY piece it covers, not only its host's.
 * Ownership is computed with the openings stripped (the solid), and the cuts are returned
 * beside it, so the geometry stage can keep the sill and lintel under and over each cut.
 */
import * as core from "@chanmeng666/archlang";
import {
  type Arc,
  type EdgeLoop,
  joinWallSet,
  loopsToPolygons,
  type JoinedCut,
  type Point,
  type RWall,
} from "@chanmeng666/archlang";
import { type Box, BoxTree } from "../mesh/box-tree.js";

export type { Point };

/** A ring of plan points (mm), as `loopsToPolygons` returns it: closed, no repeated vertex. */
export type Ring = Point[];

/** One connected piece of a wall's owned region: its outer ring, then the holes inside it. */
export interface Piece {
  outer: Ring;
  holes: Ring[];
}

export interface OwnedWall {
  /** Index into the wall list given to {@link wallOwnership}. */
  index: number;
  wall: RWall;
  pieces: Piece[];
  /** The same region with EVERY opening's cut removed (the plan's slots), one entry per piece:
   *  the wall body between each opening's sill and head. */
  body: Piece[];
  /** Plan area owned, mm² (outer minus holes). */
  area: number;
}

export interface Ownership {
  owned: OwnedWall[];
  /** Area of the joined solid (every group's fill), mm²: the owned areas tile it. */
  fillArea: number;
  /** Every opening's cut, joined back to its host wall, from the same joinery. A curve of it that a wall's body
   *  meets is cut at the same points as the body's, unless another opening overlaps it there. */
  cuts: JoinedCut[];
  /** The outer rings of the joined solid (the building's wall footprint, holes dropped). */
  outline: Ring[];
}

/** Signed shoelace area of a ring in plan axes (y down). */
export function signedArea(r: readonly Point[]): number {
  let s = 0;
  for (let i = 0; i < r.length; i++) {
    const a = r[i] as Point;
    const b = r[(i + 1) % r.length] as Point;
    s += a.x * b.y - b.x * a.y;
  }
  return s / 2;
}

/** Even-odd point-in-ring test. */
export function inRing(p: Point, r: readonly Point[]): boolean {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[i] as Point;
    const b = r[j] as Point;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
}

/**
 * Rings → connected pieces. The joinery's loops come out with outers and holes of opposite
 * orientation; the sign of the larger-magnitude ring is the outer sign, and each hole joins the
 * outer that contains its first vertex.
 */
export function piecesOf(rings: readonly Ring[]): Piece[] {
  if (rings.length === 0) return [];
  const largest = rings.reduce((a, b) => (Math.abs(signedArea(b)) > Math.abs(signedArea(a)) ? b : a));
  const outerSign = Math.sign(signedArea(largest));
  const outers = rings.filter((r) => Math.sign(signedArea(r)) === outerSign);
  const holes = rings.filter((r) => Math.sign(signedArea(r)) !== outerSign);
  return outers.map((outer) => ({ outer, holes: holes.filter((h) => inRing(h[0] as Point, outer)) }));
}

const pieceArea = (p: Piece): number =>
  Math.abs(signedArea(p.outer)) - p.holes.reduce((s, h) => s + Math.abs(signedArea(h)), 0);

/** Two points this near (mm) are one point, two circles' centres too: the joinery fuses its vertices so (`SNAP_MM`). */
const SAME_POINT_MM = 0.015;
/** Two radii about one centre this near (mm) are one: float noise, far under any authored difference. */
const SAME_RADIUS_MM = 1e-6;
const TAU = 2 * Math.PI;

/**
 * Which circle an arc lies on, as a number: one for all arcs whose centres are within {@link SAME_POINT_MM} and whose
 * radii are the same. A centre is the first one registered within that distance, wherever a cell's border falls, as
 * the joinery reads it (`PointInterner`, which the core does not export), so arcs it merges are one circle here too.
 */
function circleIds(): (c: Arc) => number {
  const cells = new Map<string, { p: Point; radii: Map<number, number> }[]>();
  let centres = 0;
  let circles = 0;
  const order = new Map<Point, number>();
  return ({ center, r }) => {
    const [cx, cy] = [Math.floor(center.x / SAME_POINT_MM), Math.floor(center.y / SAME_POINT_MM)];
    let found: { p: Point; radii: Map<number, number> } | undefined;
    for (let i = cx - 1; i <= cx + 1; i++)
      for (let j = cy - 1; j <= cy + 1; j++)
        for (const c of cells.get(`${i} ${j}`) ?? []) {
          if (Math.hypot(c.p.x - center.x, c.p.y - center.y) > SAME_POINT_MM) continue;
          if (!found || (order.get(c.p) as number) < (order.get(found.p) as number)) found = c;
        }
    if (!found) {
      found = { p: center, radii: new Map() };
      order.set(center, centres++);
      const key = `${cx} ${cy}`;
      cells.set(key, [...(cells.get(key) ?? []), found]);
    }
    const k = Math.round(r / SAME_RADIUS_MM);
    const id = found.radii.get(k) ?? found.radii.get(k - 1) ?? found.radii.get(k + 1) ?? circles++;
    found.radii.set(k, id);
    return id;
  };
}

/**
 * Cuts every arc at each arc end of `sets` that lies on it, so that loops which share a curve cut it into the
 * same chords. The joinery ends an arc where a boundary turns off it: a straight wall that ends in a round one
 * ends the arc of its own region and of the joined solid at its two corners, but the round wall's own arc runs
 * on past both. Cut into chords each for itself, the two leave a sliver between them that no wall owns.
 *
 * An arc's points are sorted once a circle and found by bisection, so the work is the arcs' and the cuts' made.
 */
function cutAlike(sets: readonly (readonly EdgeLoop[])[]): (loops: readonly EdgeLoop[]) => EdgeLoop[] {
  const circleOf = circleIds();
  const angleOf = (c: Arc, p: Point): number => {
    const t = Math.atan2(p.y - c.center.y, p.x - c.center.x);
    return t < 0 ? t + TAU : t;
  };
  type End = { p: Point; t: number };
  const circles = new Map<number, End[]>();
  for (const loops of sets)
    for (const loop of loops)
      for (const e of loop) {
        if (e.t !== "arc") continue;
        const key = circleOf(e.arc);
        const ends = circles.get(key) ?? [];
        if (ends.length === 0) circles.set(key, ends);
        for (const p of [e.arc.a, e.arc.b]) ends.push({ p, t: angleOf(e.arc, p) });
      }
  for (const [key, ends] of circles) {
    ends.sort((a, b) => a.t - b.t || a.p.x - b.p.x || a.p.y - b.p.y);
    const near = (a: End, b: End): boolean => Math.hypot(a.p.x - b.p.x, a.p.y - b.p.y) <= SAME_POINT_MM;
    const kept: End[] = [];
    for (const e of ends) if (kept.length === 0 || !near(kept[kept.length - 1] as End, e)) kept.push(e);
    // The first and the last can be one point, either side of the angle 0.
    if (kept.length > 1 && near(kept[0] as End, kept[kept.length - 1] as End)) kept.pop();
    circles.set(key, kept);
  }
  const cut = (arc: Arc): Arc[] => {
    const ends = circles.get(circleOf(arc)) ?? [];
    const size = Math.abs(arc.sweep);
    const slack = SAME_POINT_MM / arc.r;
    if (!(size > 2 * slack)) return [arc];
    // The arc's lower end by angle, whichever way it runs: the ends past it are read upwards from there.
    const from = angleOf(arc, arc.sweep > 0 ? arc.a : arc.b);
    let lo = 0;
    for (let hi = ends.length; lo < hi; ) {
      const mid = (lo + hi) >> 1;
      if ((ends[mid] as End).t <= from + slack) lo = mid + 1;
      else hi = mid;
    }
    const inside: { p: Point; along: number }[] = [];
    for (let i = 0; i < ends.length; i++) {
      const { p } = ends[(lo + i) % ends.length] as End;
      // Read about this arc's own centre: the end can come from an arc whose centre is up to SAME_POINT_MM off, and
      // that much on a sweep of a whole number of the core's steps is one chord more on one side of the joint.
      const past = angleOf(arc, p) - from;
      const along = past < -slack ? past + TAU : past;
      if (along >= size - slack) break;
      if (along > slack) inside.push({ p, along });
    }
    if (inside.length === 0) return [arc];
    if (arc.sweep < 0) inside.reverse();
    const way = Math.sign(arc.sweep);
    const stops = inside.map(({ p, along }) => ({ p, at: way > 0 ? along : size - along }));
    let a = arc.a;
    let done = 0;
    return [...stops, { p: arc.b, at: size }].map(({ p, at }) => {
      const piece: Arc = { ...arc, a, b: p, start: arc.start + way * done, sweep: way * (at - done) };
      a = p;
      done = at;
      return piece;
    });
  };
  return (loops) =>
    loops.map((loop) =>
      loop.flatMap((e): EdgeLoop => (e.t === "arc" ? cut(e.arc).map((arc) => ({ ...e, arc })) : [e])),
    );
}

/** The joinery's answer for some walls: joined as solids, their openings stripped, and as drawn, with the cuts. */
interface Joined {
  walls: readonly RWall[];
  solid: ReturnType<typeof joinWallSet>;
  withCuts: ReturnType<typeof joinWallSet>;
}

type Join = (set: readonly RWall[]) => ReturnType<typeof joinWallSet>;

/** The one joinery call for some of `walls`, each wall a face of its own. */
function joinerOf(walls: readonly RWall[]): Join {
  // Read through the namespace, never a named import: a named import of an export a 1.44 core
  // lacks fails at link time, before `adaptPlan` can refuse with `E3D_CORE_TOO_OLD` (card A9).
  const groups = [...new Set(walls.map((w) => core.hatchKey(core.hatchOf(w))))];
  // Faces are wall INDICES, so two walls sharing an id (a placed component) never merge.
  const faces = walls.map((_, i) => String(i));
  return (set) => {
    const index = new Map(set.map((w, i) => [w, i] as const));
    return joinWallSet(set, groups, { faceOf: (w) => String(index.get(w)), faces });
  };
}

/** The walls without their openings. */
const solidOf = (walls: readonly RWall[]): RWall[] => walls.map((w) => ({ ...w, openings: [] }));

function joinOf(walls: readonly RWall[]): Joined {
  const join = joinerOf(walls);
  return { walls, solid: join(solidOf(walls)), withCuts: join(walls) };
}

/** Every loop of a joined set: the outline, the fills and each wall's share of them. */
const loopsOf = (joined: Joined["solid"]): (readonly EdgeLoop[])[] => {
  const r = joined?.result;
  return [r?.outline ?? [], ...(r?.fills ?? []).map((f) => f.loops), ...(r?.split?.fills ?? []).map((f) => f.loops)];
};

/**
 * Every wall's owned region, in the order given. `walls` must be in the drawing's order
 * (`ResolvedPlan.walls` is): that order breaks the joinery's thickness ties.
 */
export function wallOwnership(
  walls: readonly RWall[],
  tessellate: (loops: Parameters<typeof loopsToPolygons>[0]) => Ring[] = loopsToPolygons,
): Ownership {
  if (walls.length === 0) return { owned: [], fillArea: 0, cuts: [], outline: [] };
  const joined = joinOf(walls);
  return ownershipIn(joined, tessellate, cutsOf(joined));
}

/** Each face's rings, its curves cut by `cut`. */
function ringsByFace(
  joined: Joined["solid"],
  cut: ReturnType<typeof cutAlike>,
  tessellate: (loops: Parameters<typeof loopsToPolygons>[0]) => Ring[],
): Map<number, Ring[]> {
  const m = new Map<number, Ring[]>();
  for (const f of joined?.result.split?.fills ?? [])
    m.set(Number(f.face), [...(m.get(Number(f.face)) ?? []), ...tessellate(cut(f.loops))]);
  return m;
}

/** How a storey's curves are cut: those of its solid, and those of what its openings leave with the openings' own. */
interface Cuts {
  solid: ReturnType<typeof cutAlike>;
  body: ReturnType<typeof cutAlike>;
  /** The openings cut as the bodies are ({@link apartCuts}). */
  apart: ReadonlySet<JoinedCut>;
}

/**
 * The cuts of openings that stand on their curve alone. One that overlaps another opening on a curve (the core warns,
 * `W_OPENING_OVERLAP`) keeps the chords it has by itself: cut at every other's jambs, a row of openings laid over each
 * other would have the square of their number in corners. So a point of a curve cuts one opening at most.
 */
function apartCuts(cuts: readonly JoinedCut[]): Set<JoinedCut> {
  const circleOf = circleIds();
  type Span = { cut: JoinedCut; from: number; to: number; slack: number };
  const circles = new Map<number, Span[]>();
  for (const cut of cuts)
    for (const e of cut.loop) {
      if (e.t !== "arc") continue;
      const { arc } = e;
      const low = arc.sweep > 0 ? arc.a : arc.b;
      const t = Math.atan2(low.y - arc.center.y, low.x - arc.center.x);
      const from = t < 0 ? t + TAU : t;
      const key = circleOf(arc);
      const spans = circles.get(key) ?? [];
      if (spans.length === 0) circles.set(key, spans);
      spans.push({ cut, from, to: from + Math.abs(arc.sweep), slack: SAME_POINT_MM / arc.r });
    }
  const apart = new Set(cuts);
  for (const spans of circles.values()) {
    spans.sort((a, b) => a.from - b.from);
    // Each is read beside the one before it that runs furthest, twice round for those that pass the angle 0.
    let last: Span | undefined;
    for (const turn of [0, TAU])
      for (const s of spans) {
        if (last && last.cut !== s.cut && s.from + turn < last.to - s.slack) {
          apart.delete(s.cut);
          apart.delete(last.cut);
        }
        if (!last || s.to + turn > last.to) last = { ...s, to: s.to + turn };
      }
  }
  return apart;
}

/** The cuts of some walls already joined, at the corners of `beside`, another solid that meets theirs, too. */
function cutsOf({ solid, withCuts }: Joined, beside?: Joined["solid"]): Cuts {
  const also = beside ? loopsOf(beside) : [];
  const apart = apartCuts(withCuts?.cuts ?? []);
  return {
    solid: cutAlike([...loopsOf(solid), ...also]),
    body: cutAlike([...loopsOf(withCuts), [...apart].map((c) => c.loop), ...also]),
    apart,
  };
}

/** The outer rings of a joined solid. */
const outlineIn = (
  joined: Joined["solid"],
  cut: ReturnType<typeof cutAlike>,
  tessellate: (loops: Parameters<typeof loopsToPolygons>[0]) => Ring[],
): Ring[] => piecesOf(tessellate(cut(joined?.result.outline ?? []))).map((p) => p.outer);

/** {@link wallOwnership} of walls already joined. */
function ownershipIn(
  { walls, solid: joined, withCuts }: Joined,
  tessellate: (loops: Parameters<typeof loopsToPolygons>[0]) => Ring[],
  cut: Cuts,
): Ownership {
  const fillArea = (joined?.result.fills ?? []).reduce(
    (s, f) => s + tessellate(cut.solid(f.loops)).reduce((t, r) => t + signedArea(r), 0),
    0,
  );
  const rings = ringsByFace(joined, cut.solid, tessellate);
  const bodies = ringsByFace(withCuts, cut.body, tessellate);
  const owned = walls.map((wall, i) => {
    const pieces = piecesOf(rings.get(i) ?? []);
    return {
      index: i,
      wall,
      pieces,
      body: piecesOf(bodies.get(i) ?? []),
      area: pieces.reduce((s, p) => s + pieceArea(p), 0),
    };
  });
  const outline = outlineIn(joined, cut.solid, tessellate);
  const cuts = (withCuts?.cuts ?? []).map((c) =>
    cut.apart.has(c) ? { ...c, loop: cut.body([c.loop])[0] ?? c.loop } : c,
  );
  return { owned, fillArea: Math.abs(fillArea), cuts, outline };
}

/** A wall that is taken down, beside the standing ones ({@link ownershipBeside}). */
export type GoneWall = Pick<OwnedWall, "wall" | "pieces" | "body">;

/** What {@link ownershipBeside} finds. */
export interface Beside {
  standing: Ownership;
  /** The same join with the core's chords and no extra cuts from demolished walls, for mixed-height warnings. */
  forJoints: () => Ownership;
  /** Joined faces of the standing walls before curves are divided into chords. */
  exactOutline: readonly EdgeLoop[];
  gone: GoneWall[];
  /** The outer rings some of the standing walls have alone, their curves cut where those of all of them are
   *  (up to `most` corners more). */
  outlineOf: (some: readonly RWall[]) => Ring[];
}

/**
 * The most corners that the walls ending in a storey's round walls may add: walls taken down to the standing walls'
 * regions, and garden walls (or walls taken down) to the outline of the house. A wall that ends in a round one brings
 * it 3 to 6. What is laid on, over or under a round wall is charged the square of its corners (the slab, the storey
 * above, the ground), so past this many the curves keep the chords they have without those walls, up to 2 mm away.
 * A surveyed terrain is charged those corners for each of its triangles and is left out whole past its allowance: there
 * none may be added (`most` 0).
 */
export const MAX_ADDED_CORNERS = 100;

const cornersOf = (rings: readonly Ring[]): number => rings.reduce((n, r) => n + r.length, 0);

/**
 * {@link wallOwnership} of the standing walls, and what is left of the walls `gone` where the standing ones are
 * joined first. The standing walls' share is theirs alone, as if nothing were taken down. But a gone wall that ends in
 * a round one ends its own arc there and not the round wall's, so both are cut at the corners of the two together
 * (up to `most` corners more). A
 * gone wall hosts nothing: its `body` is its `pieces`, their curves cut as the standing bodies' and the openings' are.
 */
export function ownershipBeside(
  standing: readonly RWall[],
  gone: readonly RWall[],
  tessellate: (loops: Parameters<typeof loopsToPolygons>[0]) => Ring[] = loopsToPolygons,
  tessellateGone: (loops: Parameters<typeof loopsToPolygons>[0]) => Ring[] = tessellate,
  most = MAX_ADDED_CORNERS,
): Beside {
  const all = [...standing, ...gone];
  const both = gone.length > 0 ? joinerOf(all)(solidOf(all)) : null;
  const joined = joinOf(standing);
  const without = cutsOf(joined);
  const within = both ? cutsOf(joined, both) : without;
  const corners = (cut: Cuts): number =>
    cornersOf([...ringsByFace(joined.solid, cut.solid, tessellateGone).values()].flat());
  const apart = both !== null && corners(within) - corners(without) > most;
  const cut = apart ? without : within;
  const alone = apart ? cutAlike(loopsOf(both)) : undefined;
  const rings = ringsByFace(both, alone ?? cut.solid, tessellateGone);
  const bodies = ringsByFace(both, alone ?? cut.body, tessellateGone);
  return {
    standing: standing.length > 0 ? ownershipIn(joined, tessellate, cut) : wallOwnership([]),
    forJoints: () => ownershipIn(joined, loopsToPolygons, without),
    exactOutline: joined.solid?.result.outline ?? [],
    outlineOf: (some) => {
      if (some.length === 0) return [];
      const solid = joinerOf(some)(solidOf(some));
      const own = outlineIn(solid, cutAlike(loopsOf(solid)), tessellateGone);
      const flush = outlineIn(solid, cut.solid, tessellateGone);
      return cornersOf(flush) - cornersOf(own) > most ? own : flush;
    },
    gone: gone.map((wall, i) => ({
      wall,
      pieces: piecesOf(rings.get(standing.length + i) ?? []),
      body: piecesOf(bodies.get(standing.length + i) ?? []),
    })),
  };
}

/** Whether the distance from `p` to segment `ab` is within `tol`. */
function nearSegment(p: Point, a: Point, b: Point, tol: number): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  // Either component of the original projection can rule out contact. Keep the radial test at the boundary.
  const x = p.x - (a.x + t * dx);
  if (Math.abs(x) > tol) return false;
  const y = p.y - (a.y + t * dy);
  return Math.abs(y) <= tol && Math.hypot(x, y) <= tol;
}

const ringsOf = (p: Piece): Ring[] => [p.outer, ...p.holes];

/**
 * How close two boundary points must be to count as touching (mm): the core's joinery fuses
 * vertices within 0.015 mm (`SNAP_MM`, `src/geometry/band.ts`), so a tighter tolerance could miss
 * a contact the joinery made; 0.02 mm sits just above it.
 */
export const TOUCH_TOL_MM = 0.02;

/** Whether two pieces share a point of their boundaries (an edge or a vertex), within `tol` mm. */
export function piecesTouch(a: Piece, b: Piece, tol = TOUCH_TOL_MM): boolean {
  const near = (p: Point, rs: Ring[]): boolean =>
    rs.some((r) => r.some((q, i) => nearSegment(p, q, r[(i + 1) % r.length] as Point, tol)));
  const left = ringsOf(a);
  const right = ringsOf(b);
  return left.some((r) => r.some((p) => near(p, right))) || right.some((r) => r.some((p) => near(p, left)));
}

/** BoxTree tests strict overlap. Pad both walls so even a contact exactly at the tolerance reaches piecesTouch. */
function jointBox({ pieces }: OwnedWall): Box {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const piece of pieces)
    for (const ring of ringsOf(piece))
      for (const { x, y } of ring) {
        x0 = Math.min(x0, x);
        y0 = Math.min(y0, y);
        x1 = Math.max(x1, x);
        y1 = Math.max(y1, y);
      }
  return [x0 - TOUCH_TOL_MM, y0 - TOUCH_TOL_MM, x1 + TOUCH_TOL_MM, y1 + TOUCH_TOL_MM];
}

export interface MixedHeightJoint {
  code: "W3D_MIXED_HEIGHT_JOINT";
  /** The lower wall that owns part of the taller wall's band, and the taller wall it notches. */
  owner: { id: string; height: number };
  notched: { id: string; height: number };
  /** Plan area of the taller wall's band the lower wall owns, mm². */
  lostMm2: number;
  message: string;
}

/** A notch smaller than this (mm²) is joinery dust, not a notch: a butt joint loses exactly 0. */
const NOTCH_MIN_MM2 = 1;

/**
 * Same-storey walls of different heights where the LOWER wall owns part of the taller wall's band,
 * so the taller wall is notched where they meet (archlang-3d Q19, V-GEO-12; the synthetic `s11` is
 * the regression case). Decided by ownership, never by thickness alone: each touching pair is
 * joined on its own (in the drawing's order, so the joinery's tie-break holds) and the taller
 * wall's owned area compared with its band alone. A butt joint, where the bands meet without
 * overlapping, loses nothing and is not reported. Reported, never repaired: the geometry is the
 * core's ownership, as drawn.
 */
export function mixedHeightJoints(own: Ownership): MixedHeightJoint[] {
  return measureJoints(own);
}

/** The 3D adapter can restrict the pair's notch to the part left standing by the roof. */
export function measureJoints(
  own: Ownership,
  standing?: (
    lower: OwnedWall,
    taller: OwnedWall,
    alone: OwnedWall,
    kept: OwnedWall,
  ) => { area: number; height: number } | undefined,
): MixedHeightJoint[] {
  const out: MixedHeightJoint[] = [];
  const { owned } = own;
  if (owned.length < 2 || owned.every((o) => o.wall.height === owned[0]!.wall.height)) return out;
  // File the whole storey first. The tree returns candidates in drawing order, including across split pieces.
  const boxes = owned.map(jointBox);
  const tree = new BoxTree<{ box: Box; at: number }>();
  for (const [at, box] of boxes.entries()) if (owned[at]!.pieces.length) tree.add({ at, box });
  const solo = new Map<number, Joined>();
  for (const [i, a] of owned.entries()) {
    if (!a.pieces.length) continue;
    for (const { at: j } of tree.near(boxes[i]!)) {
      if (j <= i) continue;
      const b = owned[j] as OwnedWall;
      if (a.wall.height === b.wall.height) continue;
      if (!a.pieces.some((p) => b.pieces.some((q) => piecesTouch(p, q)))) continue;
      const [lower, taller] = a.wall.height < b.wall.height ? [a, b] : [b, a];
      // The pair alone, in the drawing's order (a before b): the taller wall's share of it.
      const pair = joinOf(a.index < b.index ? [a.wall, b.wall] : [b.wall, a.wall]);
      const single = solo.get(taller.index) ?? joinOf([taller.wall]);
      solo.set(taller.index, single);
      // Both on the same cuts: a round wall that the lower one ends in is cut at that joint in the pair, and cut
      // elsewhere alone, and the difference of the chords is no notch.
      const kept = ownershipIn(pair, loopsToPolygons, cutsOf(pair, single.solid)).owned.find(
        (o) => o.wall === taller.wall,
      );
      const alone = ownershipIn(single, loopsToPolygons, cutsOf(single, pair.solid)).owned[0];
      if (!alone || !kept) continue;
      if (!(alone.area - kept.area > NOTCH_MIN_MM2)) continue;
      const measured = standing?.(lower, taller, alone, kept);
      const lost = measured?.area ?? alone.area - kept.area;
      const height = measured?.height ?? lower.wall.height;
      if (!(lost > NOTCH_MIN_MM2)) continue;
      out.push({
        code: "W3D_MIXED_HEIGHT_JOINT",
        owner: { id: lower.wall.id, height },
        notched: { id: taller.wall.id, height: taller.wall.height },
        lostMm2: Math.round(lost),
        message:
          `Wall ${lower.wall.id} (${height} mm high) owns ${Math.round(lost)} mm² of the taller wall ` +
          `${taller.wall.id}'s footprint (${taller.wall.height} mm), so the taller wall is notched where they meet.`,
      });
    }
  }
  return out;
}
