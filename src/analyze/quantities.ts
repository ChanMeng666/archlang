/**
 * `describe --facts quantities` and `arch takeoff`: the geometric quantities of one storey, as an
 * estimator reads them. Geometry only, never a claim: every figure is a length, an area or a count
 * measured from the shapes, and its convention is in its field name (`_centreline_`, `_face_`,
 * `_net_`, `_before_openings_`). The definitions are `docs/analysis.md` § Quantities; in short:
 *
 * - `length_centreline_mm`: the sum of a wall's segment lengths along its centreline (an arc by
 *   its arc length; a closed run includes its closing segment).
 * - `length_face_mm`: the length of the OUTLINE of the storey's wall solid: the union of every
 *   wall's band (`wallBand()`, the solid the drawing draws before openings are cut: faces at ±
 *   half the thickness, a free end flush at its last point and a square cap at any other,
 *   mitred joints and corners of two straight walls,
 *   true arcs). Both sides of a wall count, an exposed end cap counts, and a stretch of face inside
 *   another wall's solid (a partition's end in an exterior wall, an overlap at a corner) does not. Openings
 *   do not shorten a face. Each piece of the outline is credited to the wall whose band edge it
 *   lies on; where two walls' edges coincide, to the wall first in `ir.walls` (source) order.
 * - `perimeter_centreline_mm`: the room's own shape's perimeter (a rectangle, a polygon's ring, a
 *   circle's circumference). `perimeter_net_mm`: the perimeter of the room's NET floor, the room
 *   less every wall band (ADR 0027's region), so a wall on the edge moves it to the wall's face.
 * - `face_area_before_openings_m2`: per wall, its face length times its own height; reported only
 *   when the plan authors a height (`ResolvedPlan._heightsAuthored`).
 * - `floor_area_with_waste_m2`: the storey's net floor area times `1 + waste/100`, only when the
 *   caller passes a waste percentage. Never a default.
 *
 * Exact or omitted, as net area is (ADR 0027 §2): the outline is measured by the boundary walk of
 * `net-area.ts` ({@link regionBoundary}), every crossing in closed form, no sampling and no bounding
 * box in a figure. Past {@link MAX_FACE_CURVES} band edges, or {@link MAX_NET_PROBE_WORK} counted
 * probe work, a storey's face lengths are omitted with a reason; a room's net perimeter past the
 * per-room caps is omitted (its key absent). Both are charged to the storey's net-area total
 * (`MAX_NET_PLAN_WORK`, `net-area-memo.ts`) after every room's area, the faces last; past it a
 * perimeter is omitted and the faces read `faces_omitted: "plan-budget"` (RM1.3d). Pure,
 * synchronous, deterministic; reads only.
 */

import { netRoomTotal } from "./room-union.js";
import type { Point } from "../ast.js";
import { arcLength } from "../geometry/arc.js";
import { type EdgeLoop, loopBBox, loopsContain, PointInterner, unionBBox, wallBand } from "../geometry/band.js";
import { segmentsOfWall } from "../geometry.js";
import type { RDoor, ResolvedPlan, RRoom, RWall, RWindow } from "../ir.js";
import type { WallStatus } from "../grammar/tokens.js";
import { fmt0, roundArea, roundHundredths } from "../num-format.js";
import { memoRoomNetAreaMm2, storeyNetAreaBands, withNetAreaBudget } from "./net-area-memo.js";
import { meteredRoomFigure, storeyFigureAdmit } from "./net-area-figures.js";
import {
  type BoundaryPiece,
  boxesMeet,
  type Curve,
  curvesOfLoop,
  cutCount,
  gridLine,
  MAX_NET_CURVES,
  MAX_NET_PROBE_WORK,
  type NetAreaAdmit,
  type NetAreaBand,
  netAreaPairWork,
  netAreaProbeWork,
  type Split,
  regionBoundary,
  roomRegion,
  SAME_MM,
  splitCurves,
} from "./net-area.js";

/**
 * The most band edges one storey's wall outline may read. The split is quadratic in them; past
 * it the storey's face lengths are omitted (`faces_omitted: "too-many-edges"`). The largest
 * shipped storey reads well under a tenth of it (pinned in `test/describe-quantities.test.ts`).
 */
export const MAX_FACE_CURVES = 8000;

/** One wall category on a storey. */
export interface WallQuantity {
  category: string;
  /** How many wall statements (or derived runs) of this category belong to the row. */
  count: number;
  /** Sum of centreline lengths, whole mm. */
  length_centreline_mm: number;
  /** Length of the wall solid's exposed outline credited to this category, whole mm. Absent when
   *  the wall is demolished or the storey's faces are omitted ({@link QuantityFacts.faces_omitted}). */
  length_face_mm?: number;
  /** Σ face length × the wall's own height, m², openings not deducted. Present only when the plan
   *  authors a height, and the faces are measured. */
  face_area_before_openings_m2?: number;
  /** Only takeoff splits a remodel's rows by status. */
  status?: WallStatus;
}

/** One room's perimeters. */
export interface RoomQuantity {
  id: string;
  /** The room's own shape's perimeter, whole mm. */
  perimeter_centreline_mm: number;
  /** The perimeter of its net floor (the room less every wall band), whole mm; absent when omitted. */
  perimeter_net_mm?: number;
  /** The room's net area, as `rooms[].net_area_m2` reports it; absent when omitted. */
  area_net_m2?: number;
  /** Exact directed edges in mm. Components have positive area, holes negative. */
  net_floor_rings?: EdgeLoop[];
  /** Only on request. An absent measurement is distinct from an empty floor. */
  net_floor_rings_omitted?: "net-area" | "budget" | "inconsistent";
}

/** Doors of one kind and one width, and of one `leaf` and `clear opening` where a door writes them. */
export interface DoorQuantity {
  kind: string;
  width_mm: number;
  /** The `leaf` these doors write, whole mm; on a `double` door it is one leaf. Absent where they write none. */
  leaf_mm?: number;
  /** The `clear opening` these doors write, whole mm. Absent where they write none. */
  clear_opening_mm?: number;
  count: number;
}

/** Windows of one width. */
export interface WindowQuantity {
  width_mm: number;
  count: number;
}

/** One storey's quantities (`describe().quantities`, and each `levels[].quantities`). */
export interface QuantityFacts {
  /** Per wall category, sorted by category name. */
  walls: WallQuantity[];
  /** Why no `length_face_mm` is reported on this storey; absent when the faces are measured. */
  faces_omitted?: "too-many-edges" | "too-much-work" | "plan-budget";
  /** Per room, in source order. */
  rooms: RoomQuantity[];
  /** `totals.net_floor_area_m2`; absent when that is. */
  floor_area_net_m2?: number;
  /** The waste percentage the caller passed; absent when none was. */
  waste_pct?: number;
  /** `floor_area_net_m2 × (1 + waste_pct / 100)`, rounded to 2 dp; only with a waste percentage. */
  floor_area_with_waste_m2?: number;
  /** Per door kind, width, `leaf` and `clear opening`, sorted in that order; a size that is not written comes first. */
  doors: DoorQuantity[];
  /** Per window width, ascending. */
  windows: WindowQuantity[];
}

/** Whole millimetres of a length, through the one number formatter. A half missed by up to 0.000001 mm is
 * a half, as in `roundHundredths`: 4000.5 mm measured from x = 123.4 is 4000.4999999999995. */
const mm = (n: number): number => Number(fmt0(n + 1e-6));
/** Plain code-unit order, never locale-dependent. */
const byText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** A wall's centreline length (mm): its segments, arcs by their arc length. */
export function wallCentrelineLength(w: RWall): number {
  let n = 0;
  for (const s of segmentsOfWall(w)) n += s.arc ? arcLength(s.arc) : Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y);
  return n;
}

/** Both exposed faces and net room perimeters test the same wall solid. */
function inBands(bands: readonly NetAreaBand[], p: Point): boolean {
  return bands.some(
    (b) => p.x >= b.box.minX && p.x <= b.box.maxX && p.y >= b.box.minY && p.y <= b.box.maxY && loopsContain(b.loops, p),
  );
}

/** Choose probes before splitting. A single centre and grid radii keep
 * distinct circular supports farther apart than the fixed probe. */
function outlinePolicy(curves: readonly Curve[], clip: boolean) {
  let arcs = 0;
  let centre: Point | undefined;
  let adaptive = false;
  for (const curve of curves) {
    if (curve.t === "line") {
      // Coarse keys suffice on whole-mm axes. Closer parallel lines
      // can share a key, so compare their supports in the adaptive walk.
      if (!gridLine(curve) || !Number.isInteger(curve.a.x === curve.b.x ? curve.a.x : curve.a.y)) adaptive = true;
      continue;
    }
    arcs++;
    const { center, r: radius } = curve.arc;
    centre ??= center;
    if (center.x !== centre.x || center.y !== centre.y || !Number.isInteger(radius * 1000)) adaptive = true;
  }
  // A grid line can shave a sub-micron cap from an off-grid disk.
  if (centre && arcs < curves.length && (!Number.isInteger(centre.x * 1000) || !Number.isInteger(centre.y * 1000)))
    adaptive = true;
  const neighbours = centre && adaptive && clip ? curves : undefined;
  return { arcs, neighbours };
}

/** With no splits yet, each curve contributes at least one piece. */
function outlineWork(curves: readonly Curve[], policy: ReturnType<typeof outlinePolicy>, splits?: readonly Split[][]) {
  const { neighbours } = policy;
  let pieces = curves.length;
  let arcs = policy.arcs;
  if (splits) {
    for (let i = 0; i < curves.length; i++) {
      const cuts = cutCount(splits, i);
      pieces += cuts;
      if (curves[i]!.t === "arc") arcs += cuts;
    }
  }
  // Two comparisons per candidate allow a repeated wall to match
  // behind a nearby room edge in the same bucket.
  const arcChecks = 2 * (neighbours ? pieces : arcs);
  const visits = neighbours ? pieces * neighbours.length : 0;
  return { pieces, arcChecks, neighbours, visits };
}

/**
 * Each wall's share of the storey's wall-solid outline (mm), by index into `walls`, or why it is
 * omitted. See the module header for the definition.
 */
export function wallFaceLengths(
  walls: readonly RWall[],
  admit?: NetAreaAdmit,
): { ok: true; byWall: number[] } | { ok: false; reason: "too-many-edges" | "too-much-work" | "plan-budget" } {
  const intern = new PointInterner();
  const bands: NetAreaBand[] = [];
  const curves: Curve[] = [];
  const owner: number[] = [];
  walls.forEach((w, i) => {
    const loops = wallBand(w, intern);
    if (loops.length === 0) return;
    bands.push({ loops, box: unionBBox(loops.map(loopBBox)) });
    for (const l of loops)
      for (const c of curvesOfLoop(l)) {
        curves.push(c);
        owner.push(i);
      }
  });
  const byWall = walls.map(() => 0);
  if (curves.length === 0) return { ok: true, byWall };
  if (curves.length > MAX_FACE_CURVES) return { ok: false, reason: "too-many-edges" };
  // The walk's cost at the fewest pieces the split can leave, one per curve: past the cap already, no
  // split is made and nothing is asked of the caller, so the storey is refused for its own work and
  // not for a total others spent (RM1.3f).
  const probe = bands.length + curves.length;
  const policy = outlinePolicy(curves, true);
  const workFor = (o: ReturnType<typeof outlineWork>) => netAreaProbeWork(o.pieces, probe, 0) + o.arcChecks + o.visits;
  if (workFor(outlineWork(curves, policy)) > MAX_NET_PROBE_WORK) return { ok: false, reason: "too-much-work" };
  // The caller's total (the storey's net-area meter, RM1.3d) is offered each count before the
  // work it pays for, as a room's net perimeter offers them: the split's pair tests, then the walk.
  if (admit && !admit(netAreaPairWork(curves.length))) return { ok: false, reason: "plan-budget" };
  // Distinct wall radii can leave a real gap even inside the room-to-wall
  // alignment tolerance. Split and test the same supports throughout.
  const splits = splitCurves(curves, undefined, undefined, SAME_MM);
  // Every probe may ask every band (its box, then its edges); charged before the walk.
  const outline = outlineWork(curves, policy, splits);
  const work = workFor(outline);
  if (work > MAX_NET_PROBE_WORK) return { ok: false, reason: "too-much-work" };
  if (admit && !admit(work)) return { ok: false, reason: "plan-budget" };
  const area = regionBoundary(
    curves,
    (p) => inBands(bands, p),
    { x: 0, y: 0 },
    (piece) => {
      byWall[owner[piece.curve]!]! += piece.length;
    },
    splits,
    undefined,
    { ...outline, arcMm: SAME_MM },
  );
  // A crowded bucket can exhaust the comparison pool during the walk.
  if (!Number.isFinite(area)) return { ok: false, reason: "too-much-work" };
  return { ok: true, byWall };
}

/** A room's centreline perimeter (mm): the length of its own boundary curves. */
function curvesLength(curves: readonly Curve[]): number {
  let n = 0;
  for (const c of curves) n += c.t === "line" ? Math.hypot(c.b.x - c.a.x, c.b.y - c.a.y) : arcLength(c.arc);
  return n;
}

/**
 * The perimeter (mm) of a room's net floor — the room less every wall band — or `undefined` when
 * it is omitted under net area's own caps ({@link MAX_NET_CURVES}, {@link MAX_NET_PROBE_WORK}) or
 * refused by `admit`, a caller's per-call total, offered each count before the work it pays for
 * as `netAreaDetail` offers them (U.22).
 */
export function roomNetPerimeter(
  r: RRoom,
  bands: readonly NetAreaBand[],
  admit?: NetAreaAdmit,
  visit?: (piece: BoundaryPiece, curve: Curve) => void,
): number | undefined {
  const region = roomRegion(r);
  if (!(region.gross > 0)) return 0;
  const near = bands.filter((b) => boxesMeet(b.box, region.box, 0));
  if (!visit && near.length === 0) return curvesLength(region.curves);
  const curves: Curve[] = [...region.curves, ...near.flatMap((b) => b.loops.flatMap(curvesOfLoop))];
  if (curves.length > MAX_NET_CURVES) return undefined;
  if (admit && !admit(netAreaPairWork(curves.length))) return undefined;
  const splits = splitCurves(curves);
  const bandEdges = near.reduce((n, b) => n + b.loops.reduce((m, l) => m + l.length, 0), 0);
  const outline = outlineWork(curves, outlinePolicy(curves, near.length > 0), splits);
  const { pieces, visits } = outline;
  const work = netAreaProbeWork(pieces, near.length + bandEdges, region.insideCost) + outline.arcChecks;
  if (work + visits > MAX_NET_PROBE_WORK) return undefined;
  if (admit && !admit(work)) return undefined;
  if (visits && admit && !admit(visits)) return undefined;
  if (visit && admit && !admit(pieces)) return undefined;
  let len = 0;
  const area = regionBoundary(
    curves,
    (p) => region.inside(p) && !inBands(near, p),
    { x: region.box.minX, y: region.box.minY },
    (piece) => {
      len += piece.length;
      visit?.(piece, curves[piece.curve]!);
    },
    splits,
    undefined,
    outline,
  );
  // An exhausted comparison pool stops the walk. Never publish a partial length.
  return Number.isFinite(area) && Number.isFinite(len) ? len : undefined;
}

/**
 * `floor × (1 + pct/100)` to 2 dp, decided on the floor's hundredths so an integer percentage of a
 * printed figure gives the figure a reader computes by hand.
 */
export function withWaste(floorM2: number, pct: number): number {
  return roundHundredths((Math.round(floorM2 * 100) * (100 + pct)) / 10_000);
}

/** Aggregate after measuring the standing solid once. Face credits correspond to runs by index. */
export function wallQuantities(runs: readonly RWall[], heights: boolean, faces?: readonly number[]): WallQuantity[] {
  const cats = new Map<string, { count: number; centre: number; face: number; area: number }>();
  runs.forEach((w, i) => {
    const c = cats.get(w.category) ?? { count: 0, centre: 0, face: 0, area: 0 };
    c.count++;
    c.centre += wallCentrelineLength(w);
    if (faces) {
      c.face += faces[i]!;
      c.area += faces[i]! * w.height;
    }
    cats.set(w.category, c);
  });
  return [...cats]
    .sort(([a], [b]) => byText(a, b))
    .map(([category, c]) => ({
      category,
      count: c.count,
      length_centreline_mm: mm(c.centre),
      ...(faces ? { length_face_mm: mm(c.face) } : {}),
      ...(faces && heights ? { face_area_before_openings_m2: roundArea(c.area) } : {}),
    }));
}

/** One storey's quantities. `wastePct`, when given, is a finite, non-negative percentage. */
export function quantityFacts(
  ir: ResolvedPlan,
  wastePct?: number,
  groupWalls = wallQuantities,
  rings?: (
    r: RRoom,
    bands: readonly NetAreaBand[],
    admit: NetAreaAdmit,
    net: number,
  ) => Pick<RoomQuantity, "net_floor_rings" | "net_floor_rings_omitted"> | undefined,
): QuantityFacts {
  // Rooms: the same rooms, bands and rounding `describe().rooms[]` reads, under the storey's own
  // net-area total (U.22): every room's area first, in element order, as `rooms[]` is decided,
  // so the two omit the same rooms; the net perimeters take what is left, then the wall faces
  // (RM1.3d), last, so they can never take a room's share.
  const bands = storeyNetAreaBands(ir.walls);
  const roomEls = ir.elements.filter((e): e is RRoom => e.kind === "room");
  const [nets, pers, faces, boundaries] = withNetAreaBudget(() => {
    const a = roomEls.map((r) => memoRoomNetAreaMm2(r, bands));
    const p = roomEls.map((r) =>
      meteredRoomFigure(r, bands, "perimeter", (admit) => roomNetPerimeter(r, bands, admit)),
    );
    const admit = storeyFigureAdmit()!;
    const faces = wallFaceLengths(ir.walls, admit);
    // Read rings last under the very same storey meter. They can never displace
    // any existing figure, even when a final chain would exhaust the budget.
    const extra =
      rings && admit(roomEls.length)
        ? roomEls.map((r, i) => (a[i] === undefined ? undefined : rings(r, bands, admit, a[i]!)))
        : undefined;
    return [a, p, faces, extra] as const;
  });

  const rooms: RoomQuantity[] = roomEls.map((r, i) => {
    const net = nets[i];
    const per = pers[i];
    return {
      id: r.id,
      perimeter_centreline_mm: mm(curvesLength(roomRegion(r).curves)),
      ...(per !== undefined ? { perimeter_net_mm: mm(per) } : {}),
      ...(net !== undefined ? { area_net_m2: roundArea(net) } : {}),
      ...(rings &&
        (boundaries?.[i] ?? {
          net_floor_rings_omitted: net === undefined ? ("net-area" as const) : ("budget" as const),
        })),
    };
  });
  const floor = netRoomTotal(rooms, (r) => r.area_net_m2, ir._roomUnions?.all);

  // Openings: doors by kind and width, windows by width.
  const doorRows = new Map<string, DoorQuantity>();
  const windowRows = new Map<number, WindowQuantity>();
  for (const e of ir.elements) {
    if (e.kind === "door") {
      const d = e as RDoor;
      const kind = d.doorKind ?? "hinged";
      const width_mm = mm(d.width);
      const own = {
        ...(d.leaf !== undefined ? { leaf_mm: mm(d.leaf) } : {}),
        ...(d.clearOpening !== undefined ? { clear_opening_mm: mm(d.clearOpening) } : {}),
      };
      const key = `${kind}|${width_mm}|${own.leaf_mm ?? ""}|${own.clear_opening_mm ?? ""}`;
      const row = doorRows.get(key) ?? { kind, width_mm, ...own, count: 0 };
      row.count++;
      doorRows.set(key, row);
    } else if (e.kind === "window") {
      const width_mm = mm((e as RWindow).width);
      const row = windowRows.get(width_mm) ?? { width_mm, count: 0 };
      row.count++;
      windowRows.set(width_mm, row);
    }
  }
  const doors = [...doorRows.values()].sort(
    (a, b) =>
      byText(a.kind, b.kind) ||
      a.width_mm - b.width_mm ||
      (a.leaf_mm ?? -1) - (b.leaf_mm ?? -1) ||
      (a.clear_opening_mm ?? -1) - (b.clear_opening_mm ?? -1),
  );
  const windows = [...windowRows.values()].sort((a, b) => a.width_mm - b.width_mm);

  return {
    walls: groupWalls(ir.walls, ir._heightsAuthored === true, faces.ok ? faces.byWall : undefined),
    ...(faces.ok ? {} : { faces_omitted: faces.reason }),
    rooms,
    ...(floor !== undefined ? { floor_area_net_m2: floor } : {}),
    ...(wastePct !== undefined ? { waste_pct: wastePct } : {}),
    ...(wastePct !== undefined && floor !== undefined ? { floor_area_with_waste_m2: withWaste(floor, wastePct) } : {}),
    doors,
    windows,
  };
}
