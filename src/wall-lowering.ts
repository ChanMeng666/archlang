/**
 * **The one wall-lowering path** — a set of resolved walls to the Scene nodes that draw
 * them: one poché fill per material group, and ONE outline for the whole set.
 *
 * One path, for every wall, so there is one set of corner cases, no optional dependency
 * that could move a drawing's bytes, and no shape of plan whose junctions are drawn wrong
 * by construction: `geometry/band.ts` turns each wall into exact mitred
 * edge loops, `geometry/joinery.ts` intersects them and keeps only the edges with solid
 * on exactly one side. It is closed form and zero-dependency, so a curved plan renders
 * identically with and without clipper2, and exact on rectilinear input (checked against
 * the old rectangle union as an oracle in `test/joinery-oracle.test.ts`).
 *
 * ## Why this is not in `scene-build.ts`
 *
 * `elements/wall.ts` delegates its `render` here so a plugin holding the registry's wall
 * def gets the joined drawing rather than the retired per-segment one. `scene-build.ts`
 * imports the registry, which imports `elements/defs.ts`, which imports `elements/wall.ts`
 * — so this has to be a module both can import, not a function on either side of that
 * cycle.
 *
 * ## Node order
 *
 * Fills first, in `hatchesUsed` order (the same order the legend draws its rows), then
 * the single outline. For the one-material plan that is every shipped example bar
 * `materials.arch`, that is exactly the order — and the node shapes — the old
 * `emitRegion` produced.
 */

import { chargeDraw } from "./draw-meter.js";
import type { Point } from "./ast.js";
import type { CompileWork } from "./compile-work.js";
import type { Opening, RWall } from "./ir.js";
import type { RenderCtx } from "./registry.js";
import type { LineType, PathLoop, Scene, SceneNode, ScenePrim, SceneWall } from "./scene.js";
import { hasClosingSegment } from "./geometry.js";
import { AREA_BASIS_NOTE, MITER_LIMIT } from "./scene.js";
import type { HatchSpec } from "./hatches.js";
import { hatchedWalls, hatchesUsed, hatchKey, hatchOf, isNewWork, NEW_WORK_FILL, patternId } from "./hatches.js";
import { PointInterner, SNAP_MM, blockCut, loopBBox, loopWinding, openingCut, wallBand } from "./geometry/band.js";
import { costedOverlapIndex, overlapIndex } from "./geometry/grid-index.js";
import type { EdgeLoop } from "./geometry/band.js";
import { wallCorners } from "./geometry/corners.js";
import { carryWallEnds, wallEndsOf } from "./ir/side-tables.js";
import type { GridBox } from "./geometry/grid-index.js";
import type { JoineryCut, JoineryResult, JoineryWall } from "./geometry/joinery.js";
import { RETRACE_PRECISION, bandBBox, emitLoops, joinWalls, loopsToPolygons, toPathLoop } from "./geometry/joinery.js";
import { maxOf } from "./many.js";

/** What the joinery reads of a wall: its band, its hatch and the openings cut through it.
 *  `id` is optional because the joinery only ever prints it in a diagnostic. */
export type JoinableWall = Pick<
  RWall,
  "thickness" | "points" | "arcs" | "closed" | "material" | "hatchScale" | "hatchAngle" | "openings" | "_derived"
> & { id?: string };

/** A resolved wall as {@link Scene.walls} carries it: the joinery's inputs plus `category`;
 *  an opening is only the `at`/`width` it cuts (and its `seg`, where it has one). Arrays are shared with the wall, not copied. */
function sceneWall(w: RWall): SceneWall {
  return {
    category: w.category,
    ...(w.status !== undefined ? { status: w.status } : {}),
    // The derived facts the joinery reads, with none of the names (`freeCrossingCuts`).
    ...(w._derived
      ? {
          _derived: {
            from: w._derived.from,
            ...(w._derived.open ? { open: w._derived.open.freed ? { freed: true } : {} } : {}),
          },
        }
      : {}),
    thickness: w.thickness,
    points: w.points,
    ...(w.arcs ? { arcs: w.arcs } : {}),
    closed: w.closed,
    material: w.material,
    hatchScale: w.hatchScale,
    hatchAngle: w.hatchAngle,
    openings: w.openings.map((o) => ({ at: o.at, width: o.width, ...(o.seg !== undefined ? { seg: o.seg } : {}) })),
  };
}

/**
 * Give `scene` its {@link Scene.walls}: the walls `lowerWallSet` was handed, in THAT order —
 * the drawing's own order, which is the joinery's tie-break index, so a re-join of the list
 * reproduces the drawn wall nodes by construction.
 *
 * LAZY: an enumerable getter that projects on first read and keeps the result, so a compile
 * that never exports a DXF pays one closure and no per-wall work. A getter rather than a
 * method because a Scene is plain data — `structuredClone`, `JSON.stringify` and a spread
 * all read it as an ordinary array property. A plan with no walls gets no property at all.
 *
 * And WRITABLE, as the type says: assigning it (say `scene.walls = undefined`, to export the
 * wall nodes unsplit on `A-WALL` as a hand-built Scene would) replaces the getter with a plain
 * data property holding the new value. `delete scene.walls` works too.
 */
export function attachSceneWalls(scene: Scene, walls: readonly RWall[]): void {
  // Structured cloning drops symbols. A named array property survives node
  // edits and is absent from JSON. A wall-free page can still need the note
  // when lower levels used up the stamp allowance. Its hatch list is page-local.
  const keepNote = (projection: unknown[]): void => {
    const note = scene[AREA_BASIS_NOTE];
    if (note !== undefined) Object.assign(projection, { areaBasisNote: note });
  };
  if (walls.length === 0) {
    keepNote(scene.hatches);
    return;
  }
  let projected: SceneWall[] | undefined;
  Object.defineProperty(scene, "walls", {
    enumerable: true,
    configurable: true,
    get: (): SceneWall[] => {
      if (!projected) {
        projected = walls.map(sceneWall);
        keepNote(projected);
      }
      return projected;
    },
    set: (value: readonly SceneWall[] | undefined): void => {
      Object.defineProperty(scene, "walls", { value, enumerable: true, configurable: true, writable: true });
    },
  });
}

/** One opening's cut volume, joined back to the wall it was cut from. */
export interface JoinedCut {
  /** Index into the `walls` array {@link joinWallSet} was given. */
  wall: number;
  /** The resolved opening, so a consumer can read its `kind`/`sill`/`head`. */
  opening: Opening;
  /** The plan footprint the opening removes — `openingCut`'s loop. */
  loop: EdgeLoop;
}

/** What {@link joinWallSet} produces: the joinery result, plus the cuts that made it. */
export interface JoinedWallSet {
  result: JoineryResult;
  /** Every opening's cut, in the order they were cut (the `JoineryCut.index` order). */
  cuts: JoinedCut[];
}

/** One derived run's end at a crossing. */
interface CrossingArm {
  /** Index into the wall list. */
  wall: number;
  /** Unit vector from the crossing along the run. */
  away: Point;
  /** How far from the crossing its opening's jamb stands, on a run whose one opening is the
   *  `open between` clause's; `null` on a run with anything else to carry. */
  jamb: number | null;
}

/**
 * The cuts that clear a crossing of `open between` runs (issue #368).
 *
 * A jamb stops at the face of what it meets, and a band runs half its thickness past its end
 * (the square cap, `band.ts`), so where such runs end at one point the openings leave a block of
 * wall a full thickness across, the size of the thickest run there. Nothing asked for it (a
 * `column` is how a plan asks for a pier). What becomes of it depends on what is left standing:
 *
 *  - **Every run there is open** (four at a crossing, three at a tee): the whole block goes.
 *  - **One run stands**, at least two being open: the block goes except that run's own width on
 *    its own side of the point, so the run ends flush on the crossing, its square cap gone,
 *    whether it is thicker or thinner than the open runs: thicker, the block is its width; thinner,
 *    the block's sides beside it go too. A run stands when it has any other opening to carry, or a
 *    `width` that stops short of the crossing: that run is the wall the clause left.
 *  - **Two or more stand**: they meet as walls do, so nothing is cut.
 *  - **One open run ends there alone**, where the wall that met it comes out (`status demolish`,
 *    `_derived.open.freed`, RM9.571): the block goes, which here is the run's square cap.
 *
 * An open run reaches the crossing when its jamb is on the face of the thickest run across its
 * end, which is where `faceAt` (`src/room-tiling.ts`) put it.
 *
 * An authored wall keeps what it draws, whatever is cut through it, so only derived runs are arms:
 * a crossing another wall's band touches stays as it is, authored or the ring (read off edge boxes,
 * so a near miss keeps the block), because the cut would take that wall's material too. Each block
 * is an ordinary cut of an arm, so it rides `place`, and it is absent from a wall set whose
 * openings were stripped, which is what keeps `describe()` off it: `gross-area.ts` and
 * `wall-faces.ts` read the solid.
 */
function freeCrossingCuts(
  walls: readonly JoinableWall[],
  bands: readonly JoineryWall[],
  intern: PointInterner,
): EdgeLoop[] {
  if (!walls.some((w) => w._derived?.open)) return [];
  const armsAt = new Map<Point, CrossingArm[]>();
  walls.forEach((w, i) => {
    if (!w._derived || w.closed || w.points.length !== 2) return;
    const [a, b] = w.points as [Point, Point];
    const opening = w._derived.open && w.openings.length === 1 ? w.openings[0]! : null;
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    for (const [end, far] of [
      [a, b],
      [b, a],
    ] as const) {
      const away = { x: (far.x - end.x) / length, y: (far.y - end.y) / length };
      const jamb = opening
        ? (opening.at.x - end.x) * away.x + (opening.at.y - end.y) * away.y - opening.width / 2
        : null;
      const at = intern.get(end);
      armsAt.set(at, [...(armsAt.get(at) ?? []), { wall: i, away, jamb }]);
    }
  });
  const half = (a: CrossingArm): number => walls[a.wall]!.thickness / 2;
  const out: EdgeLoop[] = [];
  for (const [at, arms] of armsAt) {
    // The thickest run across each arm's end: the face its jamb stops at.
    const face = (a: CrossingArm): number =>
      Math.max(0, maxOf(arms.filter((b) => Math.abs(b.away.x * a.away.x + b.away.y * a.away.y) < 0.5).map(half)));
    const open = arms.filter((a) => a.jamb !== null && a.jamb <= face(a) + SNAP_MM);
    const standing = arms.filter((a) => !open.includes(a));
    if (standing.length > 1 || (open.length < 2 && (standing.length || !walls[open[0]!.wall]!._derived!.open!.freed)))
      continue;
    const reach = maxOf(arms.map(half));
    const stood = standing[0];
    const host = walls[(stood ?? open[0]!).wall]!;
    const block = blockCut({ ...host, thickness: 2 * reach }, { at, width: 2 * reach }, intern);
    if (!block) continue;
    const box = loopBBox(block);
    if (bands.some((w) => !arms.some((a) => a.wall === w.index) && bandTouches(w, box, at))) continue;
    if (!stood) {
      out.push(block);
      continue;
    }
    // `along` runs with the standing wall and `across` over it, in its frame from the crossing.
    const piece = (along: number, across: number, length: number, breadth: number): EdgeLoop | null => {
      const { x: ux, y: uy } = stood.away;
      const centre = { x: at.x + ux * along - uy * across, y: at.y + uy * along + ux * across };
      return blockCut({ ...host, thickness: breadth }, { at: centre, width: length }, intern);
    };
    const own = half(stood);
    const beside = reach - own;
    const pieces = [
      piece(-reach / 2, 0, reach, 2 * reach),
      ...(beside > SNAP_MM
        ? [piece(reach / 2, (own + reach) / 2, reach, beside), piece(reach / 2, -(own + reach) / 2, reach, beside)]
        : []),
    ];
    for (const p of pieces) if (p) out.push(p);
  }
  return out;
}

const boxesOverlap = (a: GridBox, b: GridBox): boolean =>
  a.minX <= b.maxX && b.minX <= a.maxX && a.minY <= b.maxY && b.minY <= a.maxY;

/** Does a wall's band cover `p`, or have an edge whose box overlaps `box`, which holds `p`? */
function bandTouches(w: JoineryWall, box: GridBox, p: Point): boolean {
  if (!boxesOverlap(w.bbox, box)) return false;
  // Summed over the loops: a ring's band is an outer loop and a hole, and only together do they
  // leave the floor they enclose out of the wall.
  if (w.loops.reduce((n, l) => n + loopWinding(l, p), 0) !== 0) return true;
  return w.loops.some((l) => l.some((e) => boxesOverlap(loopBBox([e]), box)));
}

/**
 * **Wall set → joined geometry.** `wallBand` → `openingCut` → `joinWalls`, and nothing
 * else: no theme, no paint, no Scene.
 *
 * Split out of {@link lowerWallSet} so the axonometric view (`src/view/`) can
 * consume {@link JoineryResult.outline} — the exact `EdgeLoop[]` the plan view lowers —
 * *before* `emitLoops` narrows it to a `region`/`path`. A 3D extrusion needs the edges,
 * not the primitive: it lifts each one to a side quad and caps the whole loop set at the
 * wall's height, so the third dimension computes no new footprint. Re-deriving the
 * footprint in the view would be a second joinery, and two of those is exactly how a
 * drawing and its own extrusion come to disagree.
 *
 * `groupKeys` fixes which fills are produced and in what order; pass `[]` when only the
 * outline is wanted. Returns `null` for a set with no bandable wall, which is what
 * `lowerWallSet` has always treated as "draw nothing".
 *
 * Pure and deterministic: one {@link PointInterner} for the whole call (see `joinWalls`
 * for why that matters), no clock, no randomness, no Map-order dependence.
 *
 * Public from the package root (ADR 0031), with the `split` argument that yields one
 * ownership polygon per wall; its numeric tolerances are not part of the promise.
 *
 * A resolved wall has the corners of its own plan (`geometry/corners.ts`), so a subset joins with
 * the solid the whole plan draws. Of walls built by hand, or cloned, nothing is known: their corners
 * are read off the set given here.
 */
export function joinWallSet<W extends JoinableWall>(
  walls: readonly W[],
  groupKeys: readonly string[],
  split?: { faceOf: (w: W) => string; faces: readonly string[] },
): JoinedWallSet | null {
  return joinCounted(walls, groupKeys, split, undefined, materialGroupOf);
}

/** The joinery group a wall's fill joins by its hatch alone: {@link joinWallSet}'s, the public one. */
const materialGroupOf = (w: JoinableWall): string => hatchKey(hatchOf(w));

/**
 * The joinery group of every `status new` wall's fill. Not a {@link hatchKey} (those are
 * `material|scale|angle`), so no hatched wall can join it.
 */
export const NEW_WORK_GROUP = "status:new";

/** The joinery group of a wall's fill as the drawing draws it: {@link NEW_WORK_GROUP} for a
 *  `status new` wall, its hatch's key for every other one. */
const drawnGroupOf = (w: JoinableWall & { status?: string }): string =>
  isNewWork(w) ? NEW_WORK_GROUP : hatchKey(hatchOf(w));

/**
 * The joints between a `status new` wall and an existing one, settled by the walls' geometry
 * (card SR7.32, review M1): the two take different fills, so where their bands overlap one of them
 * must own the overlap, and the joinery's tie-break (the lower index) knows nothing of the plan.
 *
 * - **A square T: the wall that runs THROUGH the junction owns it, whatever its status.** A wall of
 *   the other status and the same thickness that ENDS on the through wall's centreline, at right
 *   angles to it, has that end cut
 *   back to the through wall's near face (its square cap and the overlap removed, both inside the
 *   through wall's band), so the through wall draws whole across the junction. "Through" is read
 *   off the walls that run on along one line past the end, by at least the ending wall's half
 *   thickness each way: a run that `walls from rooms` split at the junction still runs through.
 * - **An in-line joint: each wall draws exactly its own length.** Two collinear walls of different
 *   status and the same thickness that end on one point both lose their square cap, so their fills
 *   meet on that point.
 *
 * Every cut lies inside another wall's band, so the union (the outline) is the same solid; only
 * which fill owns it changes. A joint that is neither (an L, a T at any angle but a right angle, a
 * curved end, an end too short to cut, an end with an opening within the cut) keeps the joinery's
 * tie-break. Walls of one status
 * are never cut against each other, and a set with no new wall is returned as it is, so every other
 * plan joins exactly as it always did. Returns copies of the cut walls only; the list's order (the
 * joinery's tie-break) is the caller's.
 */
export function remodelJoints<W extends JoinableWall & { status?: string }>(walls: readonly W[]): readonly W[] {
  if (!walls.some(isNewWork) || walls.every(isNewWork)) return walls;
  // Every straight segment of every open or closed wall, as a candidate run for a T or an in-line end.
  interface Seg {
    wall: number;
    a: Point;
    b: Point;
  }
  const segs: Seg[] = [];
  let extraEnds = false;
  walls.forEach((w, i) => {
    const n = w.points.length;
    extraEnds ||= w.closed && n === 2;
    const count = hasClosingSegment(w) ? n : n - 1;
    for (let k = 0; k < count; k++) {
      if (w.arcs?.[k]) continue;
      const a = w.points[k]!;
      const b = w.points[(k + 1) % n]!;
      if (a.x !== b.x || a.y !== b.y) segs.push({ wall: i, a, b });
    }
  });
  const boxes = segs.map((s) => ({
    minX: Math.min(s.a.x, s.b.x),
    minY: Math.min(s.a.y, s.b.y),
    maxX: Math.max(s.a.x, s.b.x),
    maxY: Math.max(s.a.y, s.b.y),
  }));
  const near = extraEnds ? costedOverlapIndex(boxes, (reads) => chargeDraw(0, reads)) : overlapIndex(boxes);
  const out = [...walls];
  walls.forEach((w, i) => {
    if (hasClosingSegment(w) || w.points.length < 2 || w._derived?.open) return;
    if (w.closed) chargeDraw(0, 2 * (1 + w.openings.length));
    const h = w.thickness / 2;
    if (!(h > 0)) return;
    const last = w.points.length - 1;
    let pts: Point[] | undefined;
    for (const end of [0, last] as const) {
      const segIndex = end === 0 ? 0 : last - 1;
      if (w.arcs?.[segIndex]) continue;
      const e = w.points[end]!;
      const from = w.points[end === 0 ? 1 : last - 1]!;
      const len = Math.hypot(e.x - from.x, e.y - from.y);
      if (!(len > 0)) continue;
      // `d`: the unit direction of the run arriving at the end.
      const d = { x: (e.x - from.x) / len, y: (e.y - from.y) / len };
      const hits = near({ minX: e.x - SNAP_MM, minY: e.y - SNAP_MM, maxX: e.x + SNAP_MM, maxY: e.y + SNAP_MM });
      // At both newly visited ends pay for filtering, testing and sorting the runs.
      if (w.closed) chargeDraw(0, hits.length * (6 + Math.ceil(Math.log2(hits.length + 1))));
      const others = hits
        .map((j) => segs[j]!)
        .filter((s) => {
          const v = walls[s.wall]!;
          return s.wall !== i && isNewWork(v) !== isNewWork(w) && v.thickness === w.thickness;
        });
      const cut = throughAt(e, d, h, others) ? 2 * h : inLineAt(e, d, others, walls) ? h : 0;
      if (cut === 0 || !(len - cut > SNAP_MM)) continue;
      // An opening within the cut (its centre and half its width, measured back from the end) keeps the end.
      if (w.openings.some((o) => (e.x - o.at.x) * d.x + (e.y - o.at.y) * d.y - o.width / 2 < cut + SNAP_MM)) continue;
      pts ??= [...w.points];
      pts[end] = { x: e.x - d.x * cut, y: e.y - d.y * cut };
    }
    if (!pts) return;
    // An end cut here meets a run going through it or on in line, never a two-end corner, so the
    // other end's corner, if it has one, still stands.
    carryWallEnds(w.points, pts);
    out[i] = { ...w, points: pts };
  });
  return out;
}

/** |cos| of the angle between two walls under which {@link throughAt} reads them as perpendicular:
 *  the cut then strays from the through wall's band by at most 2h·1e-9, far below `SNAP_MM`. */
const PERPENDICULAR_COS = 1e-9;

/** Does a run of `others` pass through `e` square to the direction `d`, by at least `h` each way? */
function throughAt(e: Point, d: Point, h: number, others: readonly { a: Point; b: Point }[]): boolean {
  // Per line through `e` (keyed by its direction, sign-normalised), the stretches the runs cover, in
  // millimetres from `e` along that direction.
  const lines = new Map<string, Array<[number, number]>>();
  for (const s of others) {
    const len = Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y);
    let u = { x: (s.b.x - s.a.x) / len, y: (s.b.y - s.a.y) / len };
    // A SQUARE T only: the cut (2h back from the centreline) lies inside the through wall's band
    // only when the two are perpendicular. At any other angle the cut would leave the band and
    // notch the outline, so such a joint keeps the joinery's tie-break (review round 2, M1).
    if (Math.abs(u.x * d.x + u.y * d.y) > PERPENDICULAR_COS) continue;
    if (Math.abs((e.x - s.a.x) * u.y - (e.y - s.a.y) * u.x) > SNAP_MM) continue; // `e` is off its centreline
    if (u.x < 0 || (u.x === 0 && u.y < 0)) u = { x: -u.x, y: -u.y };
    const ta = (s.a.x - e.x) * u.x + (s.a.y - e.y) * u.y;
    const tb = (s.b.x - e.x) * u.x + (s.b.y - e.y) * u.y;
    const key = `${u.x.toFixed(9)},${u.y.toFixed(9)}`;
    const list = lines.get(key) ?? [];
    list.push([Math.min(ta, tb), Math.max(ta, tb)]);
    lines.set(key, list);
  }
  for (const list of lines.values()) {
    list.sort((p, q) => p[0] - q[0]);
    let reach = Number.NEGATIVE_INFINITY;
    let start = Number.NaN;
    for (const [lo, hi] of list) {
      if (lo > reach + SNAP_MM) start = lo;
      reach = Math.max(reach, hi);
      if (start <= -h + SNAP_MM && reach >= h - SNAP_MM) return true;
    }
  }
  return false;
}

/** Does a wall of `others` end on `e`, running on along `d` (an in-line joint)? */
function inLineAt(
  e: Point,
  d: Point,
  others: readonly { wall: number; a: Point; b: Point }[],
  walls: readonly { points: Point[]; closed: boolean }[],
): boolean {
  return others.some((s) => {
    const v = walls[s.wall]!;
    if (hasClosingSegment(v)) return false;
    const first = v.points[0]!;
    const last = v.points[v.points.length - 1]!;
    // The segment must be the wall's end segment, ending on `e`, and point away from it along `d`.
    const at = (p: Point) => Math.abs(p.x - e.x) <= SNAP_MM && Math.abs(p.y - e.y) <= SNAP_MM;
    const startHere = at(s.a) && s.a === first;
    const endHere = at(s.b) && s.b === last;
    if (!startHere && !endHere) return false;
    const away = startHere ? { x: s.b.x - s.a.x, y: s.b.y - s.a.y } : { x: s.a.x - s.b.x, y: s.a.y - s.b.y };
    const len = Math.hypot(away.x, away.y);
    return Math.abs(away.x * d.y - away.y * d.x) / len < 1e-9 && (away.x * d.x + away.y * d.y) / len > 0;
  });
}

/**
 * A second trace can give two closed outlines, which repairing open chains
 * cannot fix. Recognise a circuit of repeated straight sides, whether written
 * as rings or as individual walls. Keep both bands and every opening.
 *
 * Pair endpoints within a probe's reach (four snaps), irrespective of
 * direction. Join paired edges by component size. A second path between
 * connected ends closes a circuit. Exact copies alone need no finer split.
 */
function retracedRing(walls: readonly JoinableWall[]): boolean {
  interface Vertex {
    id: number;
    parent?: Vertex;
    size: number;
    distinct: boolean;
    closed: boolean;
  }
  const points = new PointInterner(1 / 4);
  const vertices = new Map<Point, Vertex>();
  const vertex = (p: Point): Vertex => {
    const at = points.get(p);
    const held = vertices.get(at);
    if (held) return held;
    const v = { id: vertices.size, size: 1, distinct: false, closed: false };
    vertices.set(at, v);
    return v;
  };
  const root = (v: Vertex): Vertex => {
    while (v.parent) {
      chargeDraw(0, 1);
      v = v.parent;
    }
    return v;
  };
  // Compare the span of *all* copies in each coordinate. A last-bit difference
  // below even the finer snap must not switch an unrelated arc to finer keys.
  const fineSnap = SNAP_MM / RETRACE_PRECISION;
  const range = (p: Point) => ({ minX: p.x, maxX: p.x, minY: p.y, maxY: p.y });
  type Range = ReturnType<typeof range>;
  const displaced = (r: Range, p: Point): boolean => {
    r.minX = Math.min(r.minX, p.x);
    r.maxX = Math.max(r.maxX, p.x);
    r.minY = Math.min(r.minY, p.y);
    r.maxY = Math.max(r.maxY, p.y);
    return r.maxX - r.minX > fineSnap || r.maxY - r.minY > fineSnap;
  };
  const edges = new Map<string, { a: Range; b: Range }>();
  const paired = new Map<string, { x: Vertex; y: Vertex; distinct: boolean }>();
  chargeDraw(0, walls.length);
  for (const w of walls) {
    const ps = w.points;
    const n = hasClosingSegment(w) ? ps.length : ps.length - 1;
    chargeDraw(0, n);
    let u = vertex(ps[0]!);
    for (let i = 0; i < n; i++) {
      let a = ps[i]!;
      let b = ps[(i + 1) % ps.length]!;
      let x = u;
      let y = vertex(b);
      u = y;
      if (x === y) continue;
      if (x.id > y.id) {
        [x, y] = [y, x];
        [a, b] = [b, a];
      }
      // Match thickness within a pair. Several such pairs on the same
      // segment still contribute only one edge to the circuit.
      const side = `${x.id}|${y.id}`;
      const key = `${side}|${w.thickness}`;
      const prev = edges.get(key);
      if (!prev) {
        edges.set(key, { a: range(a), b: range(b) });
        continue;
      }
      const pair = paired.get(side) ?? { x, y, distinct: false };
      pair.distinct ||= displaced(prev.a, a) || displaced(prev.b, b);
      paired.set(side, pair);
    }
  }

  // The displaced copy may arrive after two identical rings have closed.
  // Join each repeated side once, carrying both facts across component joins.
  chargeDraw(0, paired.size);
  for (const pair of paired.values()) {
    let x = root(pair.x);
    let y = root(pair.y);
    if (x.size < y.size) [x, y] = [y, x];
    x.distinct ||= y.distinct || pair.distinct;
    x.closed ||= y.closed || x === y;
    if (x.closed && x.distinct) return true;
    if (x !== y) {
      y.parent = x;
      x.size += y.size;
    }
  }
  return false;
}

/** {@link joinWallSet}, counting the joinery's work into `work` when given (`src/compile-work.ts`). */
function joinCounted<W extends JoinableWall>(
  walls: readonly W[],
  groupKeys: readonly string[],
  split: { faceOf: (w: W) => string; faces: readonly string[] } | undefined,
  work: CompileWork | undefined,
  groupOf: (w: W) => string,
): JoinedWallSet | null {
  if (walls.length === 0) return null;
  const intern = new PointInterner();
  const corners = walls.some((w) => wallEndsOf(w) !== undefined) ? null : wallCorners(walls);
  const jwalls: JoineryWall[] = [];
  const cuts: JoineryCut[] = [];
  const joined: JoinedCut[] = [];
  const straight: W[] = [];
  let heading: Point | undefined;
  let turns = false;
  for (let i = 0; i < walls.length; i++) {
    const w = walls[i]!;
    const loops = wallBand(w, intern, undefined, corners ? corners[i] : wallEndsOf(w));
    if (loops.length > 0) {
      // Parallel runs cannot enclose anything. Check the first two
      // directions here and leave longer polylines to the metered scan.
      if (!w.arcs && w.points.length >= 2) {
        straight.push(w);
        if (!turns) {
          const [a, b, c] = w.points as [Point, Point, Point?];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          heading ??= { x: dx, y: dy };
          turns =
            w.points.length > 3 ||
            (dx === 0 && dy === 0) ||
            dx * heading.y !== dy * heading.x ||
            (!!c && dx * (c.y - a.y) !== dy * (c.x - a.x));
        }
      }
      jwalls.push({
        index: i,
        id: w.id ?? "",
        thickness: w.thickness,
        group: groupOf(w),
        ...(split ? { face: split.faceOf(w) } : {}),
        loops,
        bbox: bandBBox(loops),
      });
    }
    // Doors/windows/openings void the wall solid (IFC-style opening subtraction). The
    // cut's index only has to be stable, and the wall list is in source order, so a
    // running counter is canonical.
    for (const op of w.openings) {
      const loop = openingCut(w, op, intern);
      if (loop) {
        cuts.push({ index: cuts.length, loop, bbox: loopBBox(loop) });
        joined.push({ wall: i, opening: op, loop });
      }
    }
  }
  if (jwalls.length === 0) return null;
  // Not in `joined`: a cleared crossing is no opening, so a consumer counting openings sees none.
  for (const loop of freeCrossingCuts(walls, jwalls, intern)) {
    cuts.push({ index: cuts.length, loop, bbox: loopBBox(loop) });
  }
  const retraced = turns && straight.length > 1 && retracedRing(straight);
  return { result: joinWalls(jwalls, cuts, groupKeys, split?.faces, work, retraced), cuts: joined };
}

/**
 * A wall set's drawing, partitioned by a per-wall CLASS — for an export that files walls on
 * separate layers (the DXF's exterior and interior wall layers). Never on the drawing path:
 * the Scene is drawn by {@link lowerWallSet} alone.
 *
 * `outline` and each `fills[].region` are exactly what {@link lowerWallSet} puts on its
 * nodes (same join, same emission), so a caller can recognise the nodes it is refining by
 * equality and leave anything else alone. `byClass` and `faces` partition those two: one
 * joinery call, read off the same ownership (`JoinerySplit`), so the split can only ever
 * re-file what is drawn, never draw something else.
 *
 * `walls` must be in the order the drawing lowered them (`Scene.walls` is), since that order
 * breaks the joinery's thickness ties. `classes` is a PRIORITY: where two walls of equal
 * thickness and the same hatch (material, scale AND angle — `hatchKey`) share a point, it is
 * filed under the class listed first —
 * which cannot move a fill, because both walls are in the same one. A tie between DIFFERENT
 * hatches stays the drawing's (the earlier wall in `walls`): re-deciding it would move a fill.
 */
export interface ClassedWallSet {
  outline: ScenePrim | null;
  fills: Array<{
    hatch: HatchSpec;
    region: Point[][];
    byClass: Array<{ cls: string; region: Point[][] }>;
    /**
     * Only on the `status new` walls' solid fill ({@link NEW_WORK_FILL}): the same region split by
     * the new walls' own hatches (card SR7.32, ruling m3), so a CAD file keeps each new wall's
     * material while the drawing paints them one solid ink. The parts tile `byClass`, class by class.
     */
    materials?: Array<{ hatch: HatchSpec; byClass: Array<{ cls: string; region: Point[][] }> }>;
  }>;
  /** Per class, in `classes` order: the outline's runs whose solid that class owns. */
  faces: Array<{ cls: string; runs: PathLoop[] }>;
}

export function classifyWallSet(
  walls: readonly SceneWall[],
  classOf: (w: SceneWall) => string,
  classes: readonly string[],
): ClassedWallSet | null {
  // A class `classes` does not list would have nowhere to go: its faces and fills would
  // vanish from the split. That is a caller's bug, not a plan's, so it is thrown.
  for (const w of walls) {
    const cls = classOf(w);
    if (!classes.includes(cls))
      throw new RangeError(`classifyWallSet: class "${cls}" is not in [${classes.join(", ")}]`);
  }
  // Grouped as {@link lowerWallSet} draws them: a `status new` wall's fill is the solid
  // NEW_WORK_FILL, after the hatched walls' (card SR7.32). With no new wall, exactly the hatches.
  const hatches = hatchesUsed(hatchedWalls(walls));
  const groups: Array<{ hatch: HatchSpec; key: string }> = hatches.map((hatch) => ({ hatch, key: hatchKey(hatch) }));
  const fresh = walls.some(isNewWork);
  if (fresh) groups.push({ hatch: NEW_WORK_FILL, key: NEW_WORK_GROUP });
  const jointed = fresh ? remodelJoints(walls) : walls;
  const faces = { faceOf: classOf, faces: classes };
  const joined = joinCounted(
    jointed,
    groups.map((g) => g.key),
    faces,
    undefined,
    drawnGroupOf,
  );
  const split = joined?.result.split;
  if (!joined || !split) return null;
  const result = joined.result;
  const byClassOf = (s: NonNullable<JoineryResult["split"]>, k: string) =>
    classes.map((cls) => ({
      cls,
      region: loopsToPolygons(s.fills.find((f) => f.group === k && f.face === cls)?.loops ?? []),
    }));
  // The new walls' region again, by their own hatches: the same bands in the same order, so the
  // same ownership, grouped finer (DXF only; the drawing paints the one solid region).
  let materials: NonNullable<ClassedWallSet["fills"][number]["materials"]> | undefined;
  if (fresh) {
    const newHatches = hatchesUsed(walls.filter(isNewWork));
    const newKey = (h: HatchSpec) => `${NEW_WORK_GROUP}|${hatchKey(h)}`;
    const byMaterial = joinCounted(
      jointed,
      [...groups.slice(0, -1).map((g) => g.key), ...newHatches.map(newKey)],
      faces,
      undefined,
      (w) => (isNewWork(w) ? newKey(hatchOf(w)) : hatchKey(hatchOf(w))),
    )?.result.split;
    if (byMaterial) materials = newHatches.map((hatch) => ({ hatch, byClass: byClassOf(byMaterial, newKey(hatch)) }));
  }
  return {
    outline: result.outline.length > 0 ? emitLoops(result.outline) : null,
    fills: groups.map(({ hatch, key: k }) => {
      const fill = result.fills.find((f) => f.group === k);
      return {
        hatch,
        region: loopsToPolygons(fill?.loops ?? []),
        byClass: byClassOf(split, k),
        ...(k === NEW_WORK_GROUP && materials ? { materials } : {}),
      };
    }),
    faces: split.faces.map((f) => ({ cls: f.face, runs: f.runs.map(toPathLoop) })),
  };
}

/**
 * Wall fill + outline for a whole set of walls, joined.
 *
 * `walls` is the plan's wall list in source order — that index is `joinWalls`'s canonical
 * tie-break, so it must be the caller's own and stable. `hatches` is
 * `hatchesUsed(hatchedWalls(walls))`: it fixes both which fills are produced and the order they
 * are emitted in. The `status new` walls' solid fill ({@link NEW_WORK_FILL}) follows them.
 *
 * Every opening on every wall is cut, on a straight, angled or curved host alike — which
 * is why `RenderCtx.openingsVoided` is now unconditionally true and no element paints an
 * opaque cover any more.
 *
 * `lineType` marks the outline node with a named line type (`dashed` for the walls a remodel
 * demolishes, which `toScene` lowers in a call of their own with no hatches, so they draw as a
 * dashed outline with no poché). Absent, the node carries no `lineType` key at all, so every
 * other caller's nodes are what they always were.
 *
 * Pure and deterministic: one {@link PointInterner} for the whole call (see `joinWalls`
 * for why that matters), no clock, no randomness, no Map-order dependence. `work`, when given,
 * counts the joinery's work (`src/compile-work.ts`); an out-parameter only.
 */
export function lowerWallSet(
  walls: readonly RWall[],
  hatches: readonly HatchSpec[],
  ctx: RenderCtx,
  lineType?: LineType,
  work?: CompileWork,
): SceneNode[] {
  // A `status new` wall's fill is its own group, drawn solid in the wall pen after the hatched
  // walls' fills (card SR7.32): a group of the joinery, so where a new wall meets an existing one
  // the two fills tile the junction under ONE outline, with no seam and nothing painted twice; who
  // owns the junction is the walls' geometry ({@link remodelJoints}). A set with no new wall adds
  // no group and cuts no wall.
  const fresh = walls.some(isNewWork);
  const keys = hatches.map(hatchKey);
  const joined = joinCounted(
    fresh ? remodelJoints(walls) : walls,
    fresh ? [...keys, NEW_WORK_GROUP] : keys,
    undefined,
    work,
    drawnGroupOf,
  );
  if (!joined) return [];
  const result = joined.result;
  const nodes: SceneNode[] = [];
  for (const h of hatches) {
    const k = hatchKey(h);
    const fill = result.fills.find((f) => f.group === k);
    if (!fill || fill.loops.length === 0) continue;
    nodes.push({
      layer: "wallFill",
      prim: {
        t: "hatch",
        region: loopsToPolygons(fill.loops),
        material: h.material,
        scale: h.scale,
        angle: h.angle,
      },
      paint: { fill: `url(#${patternId(h.material, h.scale, h.angle)})`, fillRule: "nonzero" },
    });
  }
  const freshFill = fresh ? result.fills.find((f) => f.group === NEW_WORK_GROUP) : undefined;
  if (freshFill && freshFill.loops.length > 0) {
    nodes.push({
      layer: "wallFill",
      // A `hatch` of the solid material, which the DXF re-files per new wall material
      // (`classifyWallSet`'s `materials`); painted in the wall pen itself, never through a
      // `<pattern>`, so every backend (the PDF too, which has no patterns) draws the one solid ink.
      prim: {
        t: "hatch",
        region: loopsToPolygons(freshFill.loops),
        material: NEW_WORK_FILL.material,
        scale: NEW_WORK_FILL.scale,
        angle: NEW_WORK_FILL.angle,
      },
      paint: { fill: ctx.theme.wallStroke, fillRule: "nonzero" },
    });
  }
  if (result.outline.length > 0) {
    nodes.push({
      layer: "wallFace",
      // `region` while every edge is straight — the primitive every backend
      // serializes, and what keeps a rectilinear plan's bytes independent of curves.
      // `path` as soon as one edge curves, so a face is never faceted.
      prim: emitLoops(result.outline),
      paint: {
        fill: "none",
        stroke: ctx.theme.wallStroke,
        width: ctx.sizes.wallStroke,
        linejoin: "miter",
        miterLimit: MITER_LIMIT,
      },
      ...(lineType !== undefined ? { lineType } : {}),
    });
  }
  return nodes;
}
