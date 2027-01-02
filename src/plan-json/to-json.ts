/**
 * `planToJson` — parse + resolve a plan, then project it OUT to the wire shape with the
 * output-only enrichments (areas, `edges`, `input_graph`, `dropped`) (moved verbatim from
 * `src/plan-json.ts`, which re-exports every name it exported).
 *
 * Invariant: `planToJson` resolves the source once and projects that one result. It charges
 * nothing to the step meter itself; the resolve it calls (`resolvePlan`) does.
 */

import { seatingOf } from "../elements/seating.js";
import { checkedOptions } from "../plugin-input.js";
import { resolvePlan } from "../resolve-full.js";
import { fmtMm, roundArea, snapToGrid } from "../num-format.js";
import { outlineRoomTotal } from "../analyze/room-union.js";
import type { TitleNode } from "../ast.js";
import { CLEAR_ZONES, TITLE_FIELD_KEY } from "../ast.js";
import type {
  RRoom,
  RDoor,
  RWindow,
  ROpening,
  OpeningRelation,
  RFurniture,
  RSeating,
  RDim,
  RColumn,
  RWall,
  RWallsFromRooms,
  ROutdoor,
  RFence,
  ResolvedPlan,
  ResolvedElement,
} from "../ir.js";
import { drawnView } from "../ir.js";
import { hasZoneBlock } from "../ir/expand.js";
import { instanceBodiesOf, keepResultsOf } from "../ir/side-table-reads.js";
import { expectedWarnings, yieldedWalls } from "../ir/side-tables.js";
import { BUILTIN_REGISTRY, createRegistry, type Registry } from "../registry.js";
import type { Diagnostic } from "../diagnostics.js";
import { DOOR_KIND_CLAUSES, TITLE_FIELDS } from "../grammar/tokens.js";
import { edgeRoomName } from "../attach.js";
import { roomAreaMm2, DEFAULT_TOL, type AccessGraph, type AnalyzeOptions } from "../analyze.js";
import { dimKey } from "../analyze/dim-reports.js";
import { buildDoorAccessGraph } from "../analyze/access-graph.js";
import { roomUses } from "../analyze/room-uses.js";
import { atMicron, hostWallHeight } from "../datum.js";
import { SHEET_DECIMAL_KEY, sheetText } from "../sheet-text.js";
import { diameterText } from "../geometry/arc.js";
import { DEFAULT_MATERIAL } from "../hatches.js";
import { openRunsOf } from "../analyze/access-graph.js";
import { storeyGroundOf } from "../analyze/ground-walk.js";
import { openRunsStop } from "../analyze/storey-walk.js";
import { facetsOf, type KindsWith, kindsWith } from "../elements/facets.js";
import { arcJson } from "./arc-json.js";
import { WallGrid, type WallSegment } from "../geometry.js";
import { edgeStart } from "../geometry/band.js";
import { rectRing } from "../geometry/polygon.js";
import { roomRing } from "../geometry/room-ring.js";
import type { ResolvedSheet } from "../sheet.js";
import type { RoomType } from "./room-types.js";
import { roomTypeForUses } from "./room-types.js";
import type {
  PointJson,
  PaperJson,
  InstanceMark,
  RoomJson,
  WallsFromRoomsJson,
  WallJson,
  OpeningJson,
  OpeningRelationJson,
  FurnitureJson,
  SeatingJson,
  DimJson,
  ColumnJson,
  OutdoorJson,
  FenceJson,
  KeepJson,
  TitleJson,
  EdgeJson,
  PlanBodyJson,
  ComponentJson,
  InstanceJson,
  PlanJson,
} from "./types.js";
import { keepToJson } from "./keep-json.js";
import { num, q } from "./source-tokens.js";
import { buildInputGraph } from "./input-graph.js";
import { verticalsJson, voidsJson } from "./footprints.js";
import { siteBlock } from "../site-block.js";
import { hasColumnBox } from "../plugin-shape.js";
import { synthCurveDims } from "../elements/dim.js";
import { statementNumbers } from "./shared-dims.js";
import { placeOrder } from "./place-order.js";

/** The pair clauses of a `walls from rooms` statement, as Plan JSON (absent when none). */
function pairsJson(stmt: RWallsFromRooms): Pick<WallsFromRoomsJson, "open" | "between"> {
  const open: NonNullable<WallsFromRoomsJson["open"]> = [];
  const between: NonNullable<WallsFromRoomsJson["between"]> = [];
  for (const c of stmt.pairs ?? []) {
    if (c.kind === "open")
      open.push({
        between: [c.between[0], c.between[1]],
        ...(c.id !== undefined ? { id: c.id } : {}),
        ...(c.width !== undefined ? { width: c.width } : {}),
      });
    else between.push({ between: [c.between[0], c.between[1]], thickness: c.thickness });
  }
  return { ...(open.length > 0 ? { open } : {}), ...(between.length > 0 ? { between } : {}) };
}

/** Rectangle corners of a resolved sized element, clockwise from top-left. */
export function rectPolygon(x: number, y: number, w: number, h: number): PointJson[] {
  return rectRing({ x, y, w, h });
}

/** A piece's declared clear zones: every depth, then what may stand in each. */
function clearJson(c: NonNullable<RFurniture["_clear"]>): Partial<FurnitureJson> {
  const out: Partial<FurnitureJson> = {};
  const allow: NonNullable<FurnitureJson["clear_allow"]> = {};
  for (const zone of CLEAR_ZONES) {
    if (c[zone] !== undefined) out[`clear_${zone}`] = c[zone];
    const list = c[`${zone}Allow`];
    if (list) allow[zone] = list.map((x) => ({ ...x }));
  }
  if (c.corners) out.clear_corners = true;
  if (c.cornersAllow) allow.corners = c.cornersAllow.map(({ kind }) => ({ kind }));
  if (Object.keys(allow).length > 0) out.clear_allow = allow;
  return out;
}

function seatingJson(f: RFurniture, s: RSeating): SeatingJson {
  const { from, to } = seatingOf(f)!;
  return {
    ...(typeof s.edge === "string" ? { side: s.edge } : { from: { ...from }, to: { ...to } }),
    stools: s.stools,
    overhang: s.overhang,
    ...(s.behind !== undefined ? { clear_behind: s.behind } : {}),
  };
}

/**
 * A relational placement as {@link OpeningRelationJson}. Its `at` is the text as written, unless
 * that reads a name the document does not carry (a `let`, a loop variable, a component's
 * parameter): then the number it came to, so it reads back where it stood (RM9.563).
 */
function relationJson({ _atValue, ...written }: OpeningRelation): OpeningRelationJson {
  return _atValue === undefined ? written : { ...written, at: _atValue };
}

/** The sheet as {@link PaperJson}. */
function paperJson(s: ResolvedSheet): PaperJson {
  return { size: s.size, orientation: s.orientation, ...(s.auto ? { scale_auto: true } : {}) };
}

/** Project the modeled access graph to output-only connector {@link EdgeJson}s. */
function buildEdges(access: AccessGraph): EdgeJson[] {
  const edges: EdgeJson[] = [];
  for (const e of access.edges) {
    if (e.ambiguous || e.between[0] === "" || e.between[1] === "") continue;
    edges.push({
      from: e.exterior ? "exterior" : e.between[0],
      to: e.between[1],
      via: e.kind,
      type: e.exterior ? "front" : "interior",
    });
  }
  return edges;
}

/**
 * Is this opening written by its relation? Plan JSON carries no `axes`, so one positioned `at axis
 * <label>` could not be re-imported (E_OPENING_DATUM): it is exported by its coordinates instead,
 * lossy the way axes already are, never a compile error.
 */
function relationTravels(e: RDoor | RWindow | ROpening): boolean {
  if (!e._relation || e._instance !== undefined) return false;
  return e._relation.at === undefined || !/^axis\s/.test(e._relation.at);
}

/** A point on a second wall of the same category may come back on a different segment. */
function losesSegment(grid: WallGrid, e: RDoor | RWindow | ROpening, category: string): boolean {
  const back = grid.hostInfo(e._written ?? e.at, category).host;
  return back?.wallId !== e.host?.wallId || back?.index !== e.host?.index;
}

type Cut = RDoor | RWindow | ROpening;

/** The walls `on <id>` can name on the way back: each has a written id that picks it alone. A
 *  demolished wall is left out, since an opening that names it is refused, and so is an id over 80 characters,
 *  as in what `src/opening-measure.ts` prints: a loop's every row would repeat it. */
function namedWalls(elements: readonly ResolvedElement[], walls: readonly RWall[]): Set<string> {
  const names = (w: RWall) => w._idAuthored && !w._derived && w.status !== "demolish" && w.id.length <= 80;
  const ids = new Set(walls.filter(names).map((w) => w.id));
  // `on` reads a category too, so a word that is also another wall's category names both. So does
  // `i.top` where an instance `i` has a wall `top` and the plan a room `i`.
  for (const w of walls) if (w.category !== w.id) ids.delete(w.category);
  const rooms = new Set(elements.filter((e) => e.kind === "room").map((e) => e.id));
  for (const id of ids) if (rooms.has(edgeRoomName(id))) ids.delete(id);
  return ids;
}

/** A `to jamb` measure as its `at` text, the gap as the millimetres it came to. */
const jambAt = ({ gap, face, word }: NonNullable<Cut["_jamb"]>): string =>
  `${num(gap)} from ${face ? "face " : ""}${word} to jamb`;

/** The longest wall name an `on` repeats: a loop's every row would repeat it, as `namedWalls` says. */
const ON_NAME_MAX = 80;

/**
 * The `on <wall> at <pos>` an opening of this frame wrote, where the document can say it again
 * (RM9.995): the wall by the name the statement gave it, which reads one wall on the way back as it
 * did in the source (the document writes every wall's id and category), and the position with its
 * number evaluated. Not one measured `to jamb`, which {@link placements} writes by its wall's id.
 */
function writtenOn(e: Cut): OpeningJson["on"] | undefined {
  if (!e._on || !e.host || e._relation || e._jamb || e._instance !== undefined) return undefined;
  return e._on.wall.length <= ON_NAME_MAX ? { wall: e._on.wall, at: e._on.at } : undefined;
}

/**
 * How one frame's openings are written: by `relation`, by `on` (the statement's own `on <wall> at
 * <pos>`, RM9.995, or a `to jamb` measure on a wall with a written id, RM9.867) or, where neither
 * comes back, by their point. A point puts the centre back: a later change of `width` would then
 * move the jamb that was measured, and a wall that moves leaves the opening behind.
 *
 * `walls` are all that stood in the frame, the derived ones too. Linear in them and in the
 * elements, both read only when an opening measures to a jamb.
 */
function placements(elements: readonly ResolvedElement[], walls: readonly RWall[]) {
  let named: Set<string> | undefined;
  let lost: Set<string> | undefined;
  const onWall = (e: Cut): string | undefined => {
    if (!e._jamb || !e.host || e._relation || e._instance !== undefined) return undefined;
    named ??= namedWalls(elements, walls);
    return named.has(e.host.wallId) ? e.host.wallId : undefined;
  };
  /** Keep a measured gap only if its anchor will still cut this wall. Walk the three placement
   *  passes once, so a point fallback can itself be checked before the next reference. The host
   *  loss is reported by {@link rehosted}. */
  const lostAnchors = (): Set<string> => {
    const out = new Set<string>();
    let grid: WallGrid | undefined;
    for (const kind of ["door", "window", "opening"])
      for (const e of elements) {
        if (e.kind !== kind || !isOpening(e) || !e._jambAnchor || !e.host || e._instance !== undefined) continue;
        if ((relationTravels(e) || onWall(e) || writtenOn(e)) && !(e._jamb?.opening && out.has(e._jamb.opening)))
          continue;
        grid ??= new WallGrid([...walls]);
        if (losesSegment(grid, e, e.host.category)) out.add(e.id);
      }
    return out;
  };
  return (e: Cut): Pick<OpeningJson, "relation" | "on"> | undefined => {
    const wall = onWall(e);
    if (wall === undefined && !relationTravels(e)) {
      const on = writtenOn(e);
      return on && { on };
    }
    if (e._jamb?.opening) {
      lost ??= lostAnchors();
      if (lost.has(e._jamb.opening)) return undefined;
    }
    return wall === undefined ? { relation: relationJson(e._relation!) } : { on: { wall, at: jambAt(e._jamb!) } };
  };
}

/** The walls of a component's body: those it writes, then those it derives. */
const bodyWalls = (local: readonly ResolvedElement[], registry: Registry): RWall[] => [
  ...local.filter((e): e is RWall => e.kind === "wall" && e.points.length > 0),
  ...local.flatMap((e) => yieldedWalls(registry.byKind.get(e.kind), e)),
];

/**
 * Openings that would move to another wall or be rejected on import. The document writes an
 * opening's point and its wall's category. If the category names a demolished wall by id, the
 * compiler rejects the opening. Where two walls of one category pass the point (a drum touching
 * a straight wall), the nearest wins, with ties broken in resolver order.
 *
 * Use the resolver's lookup at the point the row writes, before `settleOnLine` projects it onto
 * the wall. Build one index per frame. Check the plan's own openings against the storey's walls
 * as drawn and a carried instance's openings against its body's walls. The `place` row covers
 * flattened instances.
 */
function rehosted(storey: ResolvedPlan, carried: boolean, registry: Registry): string[] {
  const { elements, walls } = drawnView(storey);
  // A root row writes the standing host's category. The drawing and a component body's row
  // still use the original host. Keep both the category and the identity of the standing wall.
  const after = new Map<string, WallSegment>();
  if (storey.drawn) for (const e of storey.elements) if (isOpening(e) && e.host) after.set(e.id, e.host);
  const out: string[] = [];
  const check = (
    list: readonly ResolvedElement[],
    among: RWall[],
    travels: ReturnType<typeof placements>,
    prefix = "",
  ): void => {
    let grid: WallGrid | undefined;
    for (const e of list) {
      if (!isOpening(e) || e._instance !== undefined || travels(e)) continue;
      if (e.kind === "opening" && e._derived) continue;
      const id = prefix + e.id;
      grid ??= new WallGrid(among);
      if (!e.host) {
        // An unsatisfied pin leaves no category to emit. Even an off-wall point
        // can gain a nearest segment while keeping its warning.
        if (grid.hostInfo(e._written ?? e.at).host) out.push(id);
        continue;
      }
      const standing = after.get(id);
      const category = standing?.category ?? e.host.category;
      const says = prefix ? e.host.category : category;
      // Even if the lookup finds the drawn wall again, resolve refuses a reference naming a
      // demolished wall by id (including a placed wall's local name, e.g. `u.exterior`).
      const namesDemolished =
        standing !== undefined &&
        standing.wallId !== prefix + e.host.wallId &&
        (says === e.host.wallId || e.host.wallId.endsWith(`.${says}`));
      if (namesDemolished || says !== category || losesSegment(grid, e, says)) out.push(id);
    }
  };
  if (carried)
    for (const [name, { local }] of instanceBodiesOf(storey)) {
      const among = bodyWalls(local, registry);
      check(local, among, placements(local, among), `${name}.`);
    }
  check(elements, [...walls], placements(storey.elements, walls));
  return out;
}

/**
 * The openings written `on <wall> at <pos>` that the document states by their point alone
 * (RM9.995): a position read off an axis, which the document does not carry, a `to jamb` measure on
 * a wall with no id of its own, a name or a number the written form cannot repeat. Such an opening
 * comes back `at (x,y)`, so it no longer follows its wall. One pass over each frame's elements.
 */
function pointed(storey: ResolvedPlan, carried: boolean, registry: Registry): string[] {
  const { elements, walls } = drawnView(storey);
  const out: string[] = [];
  const check = (list: readonly ResolvedElement[], travels: ReturnType<typeof placements>, prefix = ""): void => {
    for (const e of list)
      if (
        isOpening(e) &&
        e._instance === undefined &&
        e._placement === "attached" &&
        e.host &&
        !e._relation &&
        !travels(e)
      )
        out.push(prefix + e.id);
  };
  if (carried)
    for (const [name, { local }] of instanceBodiesOf(storey))
      check(local, placements(local, bodyWalls(local, registry)), `${name}.`);
  check(elements, placements(storey.elements, walls));
  return out;
}

/**
 * Is this circular room written as its `circle` (RM9.989)? Where the plan's `grid` would move a
 * vertex of its 48-gon: written back as a polygon, each vertex would snap again, and the outline
 * and its area with it. On a plan with no `grid`, or a circle whose every vertex is on it, the
 * polygon comes back as it is, and the document is what it always was. 48 vertices a room.
 */
function circleTravels(r: RRoom, grid: number): boolean {
  if (!r.circle || !r.poly || !(grid > 0)) return false;
  return r.poly.some((p) => snapToGrid(p.x, grid) !== p.x || snapToGrid(p.y, grid) !== p.y);
}

/** An opening an `open between` clause derived: the clause is its row, so `openings` has none. */
const derivedOpening = (e: ResolvedElement): boolean =>
  e.kind === "opening" && "_derived" in e && e._derived !== undefined;

/**
 * How many openings a frame writes before its `walls from rooms`, where that order is read: only
 * when an `open` clause derives an opening, which stands among them where the statement does
 * (RM9.595). 0 on a storey that places an instance: its `place`s are printed round the statement, so
 * there the order is still reported (`opening order`). One pass over the elements.
 */
function openingsBefore(frame: ResolvedPlan, stmt: RWallsFromRooms): number {
  // The statement's own list, since a component's body holds the statement and not yet what it derives.
  if (stmt._derivedOpenings.length === 0 || instanceBodiesOf(frame).size > 0) return 0;
  let n = 0;
  for (const e of frame.elements) {
    if (e === stmt) return n;
    if (isOpening(e) && !derivedOpening(e)) n++;
  }
  return 0;
}

const isOpening = (e: ResolvedElement): e is RDoor | RWindow | ROpening =>
  e.kind === "door" || e.kind === "window" || e.kind === "opening";

/**
 * Project a resolved plan to {@link PlanJson}. Exposed so `describe()`-style callers
 * that already hold IR can reuse it; {@link planToJson} is the source-string entry.
 */
export function resolvedToJson(
  ir: ResolvedPlan,
  tol: number = DEFAULT_TOL,
  carried?: CarriedInstances,
  keeps: readonly KeepJson[] = [],
): PlanJson {
  return frameJson(ir, drawnView(ir).walls, tol, carried, keeps);
}

/** {@link resolvedToJson} of one frame. `among` are all the walls an opening could stand on there:
 *  a component's body lists in `ir` only the ones it writes, and `storey` is the plan it stands in. */
function frameJson(
  ir: ResolvedPlan,
  among: readonly RWall[],
  tol: number = DEFAULT_TOL,
  carried?: CarriedInstances,
  keeps: readonly KeepJson[] = [],
  storey: ResolvedPlan = ir,
): PlanJson {
  // A row born in a `place`d instance names it, but only in a payload that carries the
  // instances (PS3.9): everywhere else the key is absent, so those payloads are unchanged.
  const mark = (e: { _instance?: string }): InstanceMark =>
    carried && e._instance !== undefined ? { instance: e._instance } : {};
  const roomEls = ir.elements.filter((e): e is RRoom => e.kind === "room");
  const doorEls = ir.elements.filter((e): e is RDoor => e.kind === "door");
  const windowEls = ir.elements.filter((e): e is RWindow => e.kind === "window");
  const openingEls = ir.elements.filter((e): e is ROpening => e.kind === "opening");
  const furnEls = ir.elements.filter((e): e is RFurniture => e.kind === "furniture");
  const dimEls = ir.elements.filter((e): e is RDim => e.kind === "dim");
  const columnEls = ir.elements.filter((e): e is RColumn => e.kind === "column" && hasColumnBox(e));

  const rooms = roomEls.map((r): RoomJson & { id: string } => {
    const uses = [...roomUses(r)];
    const area = roundArea(roomAreaMm2(r));
    return {
      id: r.id,
      ...(r.label !== undefined ? { label: r.label } : {}),
      room_type: roomTypeForUses(uses),
      // Explicit authored uses only — an untagged room omits `uses` (its room_type is
      // still derived above), so round-trip regeneration stays byte-identical.
      ...(r.uses && r.uses.length > 0 ? { uses: [...r.uses] } : {}),
      // As written (RM3.1): the key exists only on a room that writes `floor`, so every other
      // payload is unchanged.
      ...(r.floor !== undefined ? { floor: r.floor } : {}),
      ...(r.floorOffset !== undefined ? { floor_offset: r.floorOffset } : {}),
      ...(r.boards
        ? {
            floor_boards: {
              width: r.boards.width,
              length: r.boards.length,
              joint: r.boards.joint,
              along: r.boards.angle,
              origin: { x: r.boards.origin.x, y: r.boards.origin.y },
            },
          }
        : {}),
      x: r.at.x,
      y: r.at.y,
      width: r.size.w,
      height: r.size.h,
      // An arc-edged ring (card ARC2) lists its authored vertices, never its tessellation, each
      // carrying the edge ARRIVING at it as a wall point does (the first vertex the closing edge's).
      ...(r.edges
        ? {
            polygon: r.edges.map((e) => ({ x: edgeStart(e).x, y: edgeStart(e).y })),
            arcs: r.edges.map((e) => (e.t === "arc" ? arcJson(e.arc) : null)),
          }
        : r.poly
          ? { polygon: r.poly.map((pt) => ({ x: pt.x, y: pt.y })) }
          : {}),
      area,
      ...(circleTravels(r, ir.grid) ? { circle: { x: r.circle!.c.x, y: r.circle!.c.y, radius: r.circle!.r } } : {}),
      // The discretised ring (`src/geometry/room-ring.ts`): a circle's 48-gon, as before.
      floor_polygon: roomRing(r).map((pt) => ({ x: pt.x, y: pt.y })),
      ...mark(r),
    };
  });

  // Same gate as opening heights in `describe()`. A ground level alone only opens its summary block.
  const heights = ir._heightsAuthored;

  // Authored walls only: a derived wall is exported as the statement that derives it.
  // The walls as drawn (B3a): a `status demolish` wall is listed with its status, though no
  // analysis below reads it.
  const walls: WallJson[] = drawnView(ir)
    .walls.filter((w) => w._derived === undefined)
    .map((w: RWall) => ({
      id: w.id,
      category: w.category,
      // `arcs[k]` is the edge from point k to point k+1: the point it arrives at carries it.
      points: w.points.map((p, i) => {
        const arc = i > 0 ? w.arcs?.[i - 1] : undefined;
        return arc ? { x: p.x, y: p.y, arc: arcJson(arc) } : { x: p.x, y: p.y };
      }),
      thickness: w.thickness,
      // Its own `height`, or the storey's it inherits, which is then named as not written (RM9.995).
      ...(heights ? { height: w.height, ...(w._heightAuthored ? {} : { defaults: ["height" as const] }) } : {}),
      ...(w.status !== undefined ? { status: w.status } : {}),
      // In the frame that wrote it. A placed row has none: a carried instance has it on its component's
      // body, and one that is only flattened (an import, a nested `place`) has it nowhere, like its way back.
      ...(w._face && w._instance === undefined
        ? {
            face: {
              side: w._face.side,
              points: w._face.points.map(({ x, y }) => ({ x, y })) as [PointJson, PointJson],
            },
          }
        : {}),
      closed: w.closed,
      ...(w.material !== DEFAULT_MATERIAL ? { material: w.material } : {}),
      ...(w.material !== DEFAULT_MATERIAL && w.hatchScale !== 1 ? { material_scale: w.hatchScale } : {}),
      ...(w.material !== DEFAULT_MATERIAL && w.hatchAngle !== 0 ? { material_angle: w.hatchAngle } : {}),
      ...mark(w),
    }));

  const stmt = ir.elements.find((e): e is RWallsFromRooms => e.kind === "walls" && e._instance === undefined);
  const after = stmt ? openingsBefore(ir, stmt) : 0;
  const derivesWalls: WallsFromRoomsJson | undefined = stmt
    ? {
        exterior: stmt.exterior,
        partition: stmt.partition,
        ...(stmt.except.length > 0 ? { except: [...stmt.except] } : {}),
        ...pairsJson(stmt),
        ...(stmt.status !== undefined ? { status: stmt.status } : {}),
        ...(after > 0 ? { after_openings: after } : {}),
      }
    : undefined;

  // Doors, windows and cased openings in a single array **in source order** — they
  // share render layers, so preserving their interleaving keeps draw order stable.
  // An opening an `open between` clause derived is exported as the clause, never as a row.
  const written = placements(ir.elements, among);
  const openings: OpeningJson[] = ir.elements
    .filter(
      (e): e is RDoor | RWindow | ROpening =>
        e.kind === "door" || e.kind === "window" || (e.kind === "opening" && e._derived === undefined),
    )
    .map((e) => {
      const base: OpeningJson = { kind: e.kind, id: e.id, ...(e._written ?? e.at), width: e.width };
      const by = written(e);
      Object.assign(base, by);
      // In a component's body, an opening that has left its walls keeps the `wall` word it wrote (a
      // category, or a name no wall of the component answers to), never its far host's category.
      if ((e._hostLeft || e._wallWord !== undefined) && e._instance === undefined) {
        if (e._wallWord !== undefined) base.wall = e._wallWord;
      } else if (!by?.relation && e.host?.category !== undefined) base.wall = e.host.category;
      if (e.kind === "door") {
        // A door's clauses are emitted only when its KIND accepts them, because
        // `emitOpening` below turns this payload back into source: writing `hinge` on
        // a pocket door would round-trip into an `E_DOOR_KIND_CLAUSE`. For the default
        // hinged door the table says yes to both, so every existing payload — where
        // `doorKind` is absent by construction — is byte-identical.
        const allowed = DOOR_KIND_CLAUSES[e.doorKind ?? "hinged"];
        if (allowed.hinge) base.hinge = e.hinge;
        if (allowed.swing) base.swing = e.swing;
        if (allowed.swing && e._swingBuilding && e._instance === undefined) base.swing_building = e._swingBuilding;
        if (e.doorKind !== undefined) {
          base.door_kind = e.doorKind;
          if (allowed.slide && e.slide !== undefined) base.slide = e.slide;
          if (allowed.open && e.open !== undefined) base.open = e.open;
        }
        if (e.leaf !== undefined) base.leaf = e.leaf;
        if (e.clearOpening !== undefined) base.clear_opening = e.clearOpening;
        // The reflecting `place` frame this door crossed (`_mirror`); `swing` above is
        // already the reflected one, so the flag adds only what it cannot say.
        if (e._mirror) base.mirror = true;
      }
      if (e.kind === "window") {
        if (e.windowKind !== undefined) base.window_kind = e.windowKind;
        if (e.hinge !== undefined) base.hinge = e.hinge;
        if (e._reveal?.from !== undefined) base.reveal = { from: e._reveal.from, mm: e._reveal.mm! };
        if (e._reveal?.drawn) base.frame = e._reveal.frame;
      }
      // The vertical datum, under the one gate. `sill` is a window's alone — a
      // door's and a cased opening's sill is the floor, and emitting `sill: 0` for them
      // would round-trip into a clause the grammar does not offer. And only the sill the
      // statement wrote (J16): a default sill written back would come home authored
      // (`_sillAuthored`, which a lint rule reads), while left out it is the same default again.
      if (heights) {
        if (e.kind === "window" && e._sillAuthored) base.sill = e.sill;
        // The document stands a door on a landing on the floor, so it keeps its own height, up to the
        // host wall's: a `head` may pass its wall only from a landing.
        // The opening's own height: a landing door's is measured from its landing, not from the floor.
        const own = e.kind === "door" && e.sill !== undefined ? atMicron(e.head - e.sill) : e.head;
        base.head =
          e.kind === "door" && e.sill !== undefined
            ? Math.min(own, hostWallHeight(e.host, ir.walls, ir.storeyHeight))
            : e.head;
        // A `lift vertical` or an `opening` that writes no `head` stays so: written back, the default would come home
        // as the author's, and an opening's, the top of its wall, would be measured from a room's own floor.
        if (e._head === undefined && (e.kind === "opening" || (e.kind === "door" && e.lift))) delete base.head;
        // Any other default is reported, and named as not written (RM9.995). Not one this document
        // changed: a landing door's height cut to its wall is no longer the default, and left unwritten
        // it would come back as the default, above the wall.
        else if (e._head === undefined && base.head === own) base.defaults = ["head"];
      }
      // Always beside its `head`, which `lift` needs. A door on a landing whose own height was cut to the wall's
      // just above would come home with another depth, so it goes without: `on` is in `dropped` there already.
      if (e.kind === "door" && e.lift && (e.lift.kind === "vertical" || base.head === e._head)) {
        base.lift = e.lift.kind;
        if (e.lift.kind === "high") base.lift_high = e.lift.rises;
      }
      return { ...base, ...mark(e) };
    });

  // The resolved footprint, PLUS the placement clause the author wrote when there was
  // one. Emitting only the coordinate made this projection lossy in a way nothing
  // reported: `grid` snaps the numbers an author writes, so a position the resolver
  // DERIVED from wall geometry — `anchor … flush`, `against wall …` — came back on the
  // grid instead of on the wall (docs/backlog.md G.4). The clause keys appear only for a
  // piece that was authored with one, so an absolute `at (x,y)` fixture's payload is
  // byte-identical, key order included.
  const furniture: FurnitureJson[] = furnEls.map((f) => {
    const a = f._authored;
    // Only a default footprint against a wall or edge may resolve to zero.
    // Let that clause derive both the footprint and the turn again. An explicit
    // zero size is invalid, and a turn without dimensions cannot unswap a size.
    const defaulted = (a?.mode === "against" || a?.mode === "against-edge") && zeroSide(f);
    // A written zero can override an anchor in the root or a local component body.
    // A flattened instance has plan coordinates. Its local turn can cancel against
    // the frame, so its source span says nothing about a zero in plan coordinates.
    const turned = f._instance === undefined && f._rotateSpan && f._rotateSpan.start !== f._rotateSpan.end;
    return {
      category: f.category,
      id: f.id,
      x: f.at.x,
      y: f.at.y,
      ...(defaulted ? {} : { width: f.size.w, height: f.size.h }),
      ...(f.poly ? { polygon: f.poly.map((p) => ({ ...p })) } : {}),
      ...(f._back ? { back: f._back.points.map((p) => ({ ...p })), depth: f._back.depth, side: f._back.side } : {}),
      ...(!defaulted && (f.rotate || turned) ? { rotate: f.rotate ?? 0 } : {}),
      // The reflecting `place` frame this piece crossed (`_mirror`, set by the furniture
      // element's `transform` on every piece in the instance, symmetric or not); the
      // quarter-turn above cannot say so.
      ...(f._mirror && !f._back ? { mirror: true } : {}),
      ...(f.room !== undefined ? { room: f.room } : {}),
      ...(a?.mode === "centered" ? { centered: true } : {}),
      ...(a?.mode === "anchor"
        ? {
            anchor: a.anchor,
            ...(f.flush ? { flush: true } : {}),
            ...(a.inset !== undefined ? { inset: a.inset } : {}),
          }
        : {}),
      ...(a?.mode === "against"
        ? {
            against_wall: a.wall,
            ...(a.segment !== undefined ? { segment: a.segment } : {}),
            ...(a.segmentSelect !== undefined ? { segment_select: a.segmentSelect } : {}),
            ...(a.offset !== undefined ? { offset: a.offset } : {}),
            ...(a.side !== undefined ? { side: a.side } : {}),
          }
        : {}),
      ...(a?.mode === "against-edge"
        ? { against_edge: a.edge, ...(a.offset !== undefined ? { offset: a.offset } : {}) }
        : {}),
      ...(f._facing !== undefined && f._instance === undefined ? { facing: f._facing } : {}),
      ...(f._clear ? clearJson(f._clear) : {}),
      ...(f._seating ? { seating: [seatingJson(f, f._seating)] } : {}),
      ...(f._drain
        ? { drain: { kind: "channel" as const, edge: f._drain.edge, offset: f._drain.offset, length: f._drain.length } }
        : {}),
      ...(f.sections
        ? {
            sections: {
              height: f.sections.height,
              items: f.sections.items.map(({ kind, height }) => ({ kind, height })),
            },
          }
        : {}),
      ...(f.label !== undefined ? { label: f.label } : {}),
      ...mark(f),
    };
  });

  // One number a statement that draws several rows, and the run as written of each `dim faces|clear` whose
  // statement left an end without a wall (RM9.953).
  const ownDims = dimEls.filter((d) => d._instance === undefined);
  const open = new Set(ownDims.filter((d) => d._measure?.open).map(dimKey));
  const statements = statementNumbers(ownDims, storey);
  const shared = (d: RDim): Pick<DimJson, "statement" | "measure"> => {
    if (d._instance !== undefined) return {};
    const key = dimKey(d);
    const statement = statements.get(key);
    const m = d._measure;
    return {
      ...(statement !== undefined ? { statement } : {}),
      ...(m && open.has(key) ? { measure: { kind: m.kind, from: { ...m.from }, to: { ...m.to } } } : {}),
    };
  };
  // A `dim diameter` of a room that travels as its `circle` names it (RM9.989): the room comes back a
  // circle, which `dims auto` letters itself unless the call-out is known to measure it.
  const round = new Map(roomEls.filter((r) => circleTravels(r, ir.grid)).map((r) => [r.id, r]));
  const wording = sheetText(ir.sheetText?.entries);
  const diameterOf = (d: RDim): string | undefined => {
    const room = d._curve && d._curve.segment === undefined ? round.get(d._curve.target) : undefined;
    if (!room?.circle || room._instance !== d._instance || d.offset !== 0) return undefined;
    // `dim diameter <room>` is all that is written back. One with an `offset` or a `text` of its own
    // keeps them as its two points and its text, as before the link. But a written text that is the
    // figure the circle gives is the call-out `dims auto` would draw, and the plan draws the two as
    // one: it is named too, where the sheet prints that figure as it is written (no decimal mark
    // changes it), so the statement without its text draws the same.
    if (!(d as RDim & { _curveTextOverride?: true })._curveTextOverride) return room.id;
    const derived = diameterText(room.circle.r, fmtMm);
    return d.text === derived && wording.num(derived) === derived ? room.id : undefined;
  };
  const dims: DimJson[] = dimEls.map((d) => ({
    from: { x: d.from.x, y: d.from.y },
    to: { x: d.to.x, y: d.to.y },
    offset: d.offset,
    ...(d.text !== undefined ? { text: d.text } : {}),
    ...(diameterOf(d) !== undefined ? { diameter: diameterOf(d) } : {}),
    // The reflecting `place` frame this dimension crossed (`_mirror`); `offset` above is
    // already the reflected one.
    ...(d._mirror ? { mirror: true } : {}),
    ...shared(d),
    ...mark(d),
  }));

  const columns: ColumnJson[] = columnEls.map((c) => ({
    id: c.id,
    x: c.at.x,
    y: c.at.y,
    width: c.size.w,
    height: c.size.h,
    ...mark(c),
  }));

  // The ground (RM3.1, PS0.21): each surface as written, in source order. The resolved extent
  // stands beside a polygon's ring, as on a room; a balcony's rail only when the source wrote
  // the clause (`railDerived` is the resolver's word for a rail it derived from the walls).
  const outdoor: OutdoorJson[] = ir.elements
    .filter((e): e is ROutdoor => e.kind === "outdoor")
    .map((o) => ({
      id: o.id,
      kind: o.surface,
      x: o.at.x,
      y: o.at.y,
      width: o.size.w,
      height: o.size.h,
      ...(o.poly ? { polygon: o.poly.map((pt) => ({ x: pt.x, y: pt.y })) } : {}),
      ...(o.label !== undefined ? { label: o.label } : {}),
      ...(o.rail !== undefined && !o.railDerived ? { rail: [...o.rail] } : {}),
      ...(o.steps ? { steps: { ...o.steps } } : {}),
      ...mark(o),
    }));

  const fences: FenceJson[] = ir.elements
    .filter((e): e is RFence => e.kind === "fence")
    .map((f) => ({
      id: f.id,
      style: f.style,
      points: f.points.map((p) => ({ x: p.x, y: p.y })),
      closed: f.closed,
      ...mark(f),
    }));

  // Output-only (RM9.12): what stands on, and what is cut out of, this storey's floor.
  const verticals = verticalsJson(ir);
  const voids = voidsJson(ir);

  const roomTypes: RoomType[] = [];
  for (const rm of rooms) if (!roomTypes.includes(rm.room_type)) roomTypes.push(rm.room_type);
  const totalArea = outlineRoomTotal(rooms, (rm) => rm.area ?? 0, ir._roomUnions?.all);
  const access = buildDoorAccessGraph(
    roomEls,
    doorEls,
    tol,
    undefined,
    openingEls,
    openRunsOf(ir, tol),
    storeyGroundOf(ir),
  );

  // ir.scale is the rounded title-block stamp. A sheet must read back at its exact scale.
  const scale = ir.sheet ? `1:${num(ir.sheet.denom)}` : ir.scale;
  const out: PlanJson = {
    version: 1,
    plan: ir.name,
    units: "mm",
    ...(ir.grid > 0 ? { grid: ir.grid } : {}),
    ...(scale !== undefined ? { scale } : {}),
    ...(ir.sheet ? { paper: paperJson(ir.sheet) } : {}),
    ...(ir.northSpan || ir.north !== "up" ? { north: ir.north } : {}),
    // Emitted only when declared, so every payload a pre-site plan produced is unchanged.
    // A `site` with no `street` (RM-D144) is `siteWithoutStreet`, left out: version 1's `site`
    // requires `street` (the schema is kept), and what the block holds is reported in `dropped`
    // (`site boundary`, `site ground`, `site datum`, `site terrain`, `site hemisphere`), never lost
    // silently.
    ...(ir.site ? { site: { street: ir.site.street, hemisphere: ir.site.hemisphere } } : {}),
    // Same rule as `site`: emitted only when declared, so a plan that never asked for
    // automatic dimensioning produces exactly the payload it always did.
    ...(ir.autoDims !== undefined ? { dims_auto: ir.autoDims } : {}),
    ...(ir.fixtureTable ? { schedule_fixtures: true } : {}),
    // Same rule again for the vertical datum: emitted only under the one gate, so
    // a plan that declares no height produces exactly the payload it always did.
    // The default is named as not written (RM9.995).
    ...(heights
      ? { storey_height: ir.storeyHeight, ...(ir._heightWritten ? {} : { defaults: ["storey_height" as const] }) }
      : {}),
    room_count: rooms.length,
    total_area: totalArea,
    room_types: roomTypes,
    rooms,
    walls,
    // Emitted only when the plan has the statement, so every other payload is unchanged.
    ...(derivesWalls ? { walls_from_rooms: derivesWalls } : {}),
    openings,
    furniture,
    ...(dims.length > 0 ? { dims } : {}),
    ...(columns.length > 0 ? { columns } : {}),
    // Emitted only when the plan has one, so every other payload is unchanged (RM3.1).
    ...(outdoor.length > 0 ? { outdoor } : {}),
    ...(fences.length > 0 ? { fences } : {}),
    // Emitted only when the storey declares one the document can hold (PS4.10).
    ...(keeps.length > 0 ? { keeps: [...keeps] } : {}),
    ...(carried ? { components: carried.components, instances: carried.instances } : {}),
    ...(ir.title ? { title: titleToJson(ir.title) } : {}),
    ...(verticals.length > 0 ? { verticals } : {}),
    ...(voids.length > 0 ? { voids } : {}),
    ...(openRunsStop(ir, tol)
      ? {}
      : { edges: buildEdges(access), input_graph: buildInputGraph(roomEls, doorEls, openingEls, tol, access) }),
  };
  // `windowEls` intentionally unused beyond its inclusion in `openings`; keep the
  // binding for symmetry with the resolved-element filters above.
  void windowEls;
  // An id the plan did not write is named as not written (RM9.1024): a statement of this frame that
  // writes no `id=`. One pass over the elements and one over the rows.
  const unwritten = new Set(ir.elements.filter(idUnwritten).map((e) => e.id));
  if (unwritten.size > 0)
    for (const rows of [rooms, walls, openings, furniture, outdoor] as Array<Array<IdRow>>)
      for (const row of rows)
        if (row.instance === undefined && row.id !== undefined && unwritten.has(row.id))
          row.defaults = [...(row.defaults ?? []), "id"];
  return out;
}

/** A row of a list whose `defaults` may name `id`. */
interface IdRow {
  id?: string;
  instance?: string;
  defaults?: string[];
}

/** Did the plan's own statement for this element write no id (RM9.1024)? Not a derived element, and
 *  not one a `place` made, whose id is its instance's name and the body's. */
function idUnwritten(e: ResolvedElement): boolean {
  const facets = facetsOf(e.kind);
  if (!facets?.tracksId || facets.unprojected) return false;
  if ("_derived" in e && e._derived !== undefined) return false;
  if ("_instance" in e && e._instance !== undefined) return false;
  return !("_idAuthored" in e && e._idAuthored === true);
}

/** The title block, one JSON key per `TITLE_FIELDS` word (`drawn_by`, not `drawnBy`). */
function titleToJson(t: TitleNode): TitleJson {
  const out: TitleJson = {};
  for (const word of TITLE_FIELDS) {
    const v = t[TITLE_FIELD_KEY[word]];
    if (v !== undefined) out[word] = v;
  }
  return out;
}

/** The element kinds Plan JSON cannot write back (`KIND_FACETS.unprojected`), in registration order:
 *  no input row, so each is a dropped clause. The vertical runs and `void` among them are listed
 *  output-only (`verticals`, `voids`). Every other kind is projected. */
export const UNPROJECTED_KINDS: readonly KindsWith<"unprojected">[] = kindsWith("unprojected");

/**
 * A clause of a plan that its Plan JSON does not carry, spelled as the language spells it. `circle`
 * is the one that changes shape: the document keeps the 48-gon.
 *
 * `floor`, `outdoor` and `fence` are carried since RM3.1 and never reported now; they stay members
 * because this public union is append-only (the release-compat gate's `public-types`,
 * `GOVERNANCE.md` § Compatibility), so a reader's `switch` over an older report still compiles.
 */
export type PlanJsonDroppedClause =
  | "keep"
  | "poche hatch"
  | "wall retaining"
  | "wall load_bearing"
  | "door landing"
  | "opening host"
  /** An opening written `on <wall> at <pos>` that the document states by its point alone. */
  | "opening on"
  | "dim radius"
  | "circle"
  | "label at"
  | "floor"
  | "outdoor"
  | "fence"
  | "column order"
  | "opening order"
  | "outdoor order"
  | "fence order"
  | "auto id"
  | (typeof UNPROJECTED_KINDS)[number]
  | "place"
  | "place order"
  | "component arguments"
  | "zone"
  | "level"
  | "axes"
  | "site boundary"
  | "site ground"
  | "site datum"
  | "site terrain"
  | "site hemisphere"
  | "datum"
  | "schedule rooms"
  | "schedule openings"
  | "schedule outdoor"
  | "legend"
  | "show route"
  | "hidden"
  | "notes"
  | "sheet text"
  | "clear height"
  | "decimal mark"
  | "theme"
  | "style"
  | "accTitle"
  | "accDescr"
  /** The compile's `W_GRID_SNAPPED` warnings: the document holds sizes and positions as drawn. */
  | "snap warnings"
  /** A wall `material` or room `floor` the language does not know (`W_UNKNOWN_MATERIAL`). */
  | "unknown materials"
  /** A plugin's own element kind (`opts.plugins`), one row per kind; `text` is its keyword. */
  | "extension";

/** One line of what a Plan JSON export left out (see {@link planToJson}). */
export interface PlanJsonDropped {
  clause: PlanJsonDroppedClause;
  /** Source-only annotation reported as an extension to the v1 vocabulary. */
  annotation?: "expect";
  /** How many: axes, notes, the elements of a kind. */
  count: number;
  /** Who carries it, each once: the elements of a kind, the zones. */
  ids?: string[];
  /** The clause as the source means it (`level 1 "Ground floor"`, `schedule rooms net`). */
  text?: string;
  /** The storey it sits on, on a multi-storey plan; absent on a plan-wide clause, and on every
   *  row of a single-storey plan. */
  level?: number;
}

const zeroSide = (f: RFurniture): boolean => f.size.w === 0 || f.size.h === 0;

// The warning for a default size spans the furniture statement. A component
// can repeat that statement in several storeys with different export records.
const snapSite = (level: number | undefined, start: number, file?: string): string => `${level}:${start}:${file ?? ""}`;

/** What one storey holds and its document cannot carry. `level` is absent on a single-storey plan. */
function droppedFromStorey(
  storey: ResolvedPlan,
  level: number | undefined,
  record: CarriedInstances | undefined,
  registry: Registry,
  replayedSnaps: Set<string>,
  ordered = true,
): PlanJsonDropped[] {
  const carried = record !== undefined;
  const rows: PlanJsonDropped[] = [];
  const on = level !== undefined ? { level } : {};
  const add = (clause: PlanJsonDroppedClause, count: number, ids: string[], text?: string): void => {
    if (count > 0) rows.push({ clause, count, ids: [...new Set(ids)], ...(text !== undefined ? { text } : {}), ...on });
  };
  const predicted = expectedWarnings.get(storey);
  if (predicted)
    rows.push({
      clause: "extension",
      annotation: "expect",
      text: "expect",
      count: predicted.length,
      ids: [...new Set(predicted.map(({ element }) => element.id))],
      ...on,
    });
  // The walls and elements `resolvedToJson` lists, a demolished wall among them.
  const { walls, elements } = drawnView(storey);
  // `material_scale`/`material_angle` are written only beside a `material`, and the default
  // material writes none, so `material poche scale 2` is the one hatch that does not travel.
  const hatched = walls
    .filter(
      (w) => w._derived === undefined && w.material === DEFAULT_MATERIAL && (w.hatchScale !== 1 || w.hatchAngle !== 0),
    )
    .map((w) => w.id);
  add("poche hatch", hatched.length, hatched);
  // `retaining left|right` (BW15.4): an annotation the document has no field for.
  const retained = walls.filter((w) => w.retaining !== undefined).map((w) => w.id);
  add("wall retaining", retained.length, retained);
  // `load_bearing` (RM9.63): the same, an annotation the document has no field for.
  const marked = walls.filter((w) => w.loadBearing).map((w) => w.id);
  add("wall load_bearing", marked.length, marked);
  // A door `on <stair>.landing`: the document lists the stair's landings (`verticals`), and has no
  // field for the door's link to one, so the door comes back on the floor.
  const raised = elements.filter((e) => e.kind === "door" && e.on !== undefined).map((e) => e.id);
  add("door landing", raised.length, raised);
  const moved = rehosted(storey, carried, registry);
  add("opening host", moved.length, moved);
  const byPoint = pointed(storey, carried, registry);
  add("opening on", byPoint.length, byPoint);
  // `dims auto` draws one leader for an arc a `dim radius` already measures. The document writes the
  // call-out as two points and a text, with no arc to match, so both leaders come back. A `dim
  // diameter` is not one of these: its circle comes back a polygon, which `dims auto` gives no `φ`,
  // or a circle beside the call-out that names it (`DimJson.diameter`, RM9.989).
  if (storey.autoDims && storey.autoDims !== "walls") {
    const auto: RDim[] = [];
    synthCurveDims({ ...storey, walls, elements }, auto, true);
    const shared = auto.flatMap((d) => (d._curve?.segment !== undefined ? [d._curve.target] : []));
    add("dim radius", shared.length, shared);
  }
  const rooms = elements.filter((e): e is RRoom => e.kind === "room");
  // One written as its `circle` comes back a circle (RM9.989): nothing of it is left out.
  const circles = rooms
    .filter((r) => r.circle !== undefined && !((carried || r._instance === undefined) && circleTravels(r, storey.grid)))
    .map((r) => r.id);
  add("circle", circles.length, circles);
  const anchored = rooms.filter((r) => r.labelAt !== undefined).map((r) => r.id);
  add("label at", anchored.length, anchored);
  // The document holds furniture and columns in two arrays, furniture first, and they draw on one
  // pass, so a column written before a piece comes back after it: the same shapes, in another order.
  // Each frame is printed in that order on its own: the root's rows, and the body of each instance
  // the document carries (`components`). So an order is lost within a frame, and what a `place`
  // stands between is the `place order` row's to say. A flattened storey is one frame.
  const frames = new Map<string, ResolvedElement[]>();
  for (const e of elements) {
    // Each such default raised one warning. A carried body repeats its local
    // clause once per placement, even though its transformed row has no clause.
    const frame = carried ? (e._instance ?? "") : "";
    if (e.kind === "furniture" && zeroSide(e) && e.span && (frame || e._authored))
      replayedSnaps.add(snapSite(level, e.span.start, e._file));
    const list = frames.get(frame);
    if (list) list.push(e);
    else frames.set(frame, [e]);
  }
  const early = new Set<ResolvedElement>();
  const earlyGround = new Set<ResolvedElement>();
  const earlyFences = new Set<ResolvedElement>();
  const earlyOpenings = new Set<ResolvedElement>();
  // A frame whose document says where its `walls from rooms` stands among its openings
  // (`openingsBefore`): the body of a carried instance, and the root of a storey that places none.
  const placesNone = instanceBodiesOf(storey).size === 0;
  for (const [frame, list] of frames) {
    const kinds = list.map((e) => e.kind);
    // Round a `place` the way back writes the root's `walls from rooms` before its openings, and the
    // opening an `open between` clause derives stands where the statement does. So a door, a window or
    // an opening written before a statement that derives one comes back after the derived one.
    const kept = placesNone || (carried && frame !== "");
    const statement = !kept && list.some(derivedOpening) ? kinds.indexOf("walls") : -1;
    for (const [i, e] of list.entries())
      if (i < statement && (e.kind === "door" || e.kind === "window" || (e.kind === "opening" && !derivedOpening(e))))
        earlyOpenings.add(e);
    const lastPiece = kinds.lastIndexOf("furniture");
    const lastRoom = kinds.lastIndexOf("room");
    const lastFixed = Math.max(lastPiece, kinds.lastIndexOf("column"));
    for (const [i, e] of list.entries()) {
      if (e.kind === "column" && i < lastPiece) early.add(e);
      if (e.kind === "outdoor" && i < lastRoom) earlyGround.add(e);
      if (e.kind === "fence" && i < lastFixed) earlyFences.add(e);
    }
  }
  const idsOf = (set: ReadonlySet<ResolvedElement>): string[] => elements.filter((e) => set.has(e)).map((e) => e.id);
  add("column order", early.size, idsOf(early));
  add("opening order", earlyOpenings.size, idsOf(earlyOpenings));
  // The same for the ground (RM3.1). The document writes the rooms, then `outdoor`, then the
  // furniture, the columns and the fences, and the scene keeps source order within a pass. An
  // `outdoor` shares the `floor` and `labels` passes with the rooms, so one written before a room
  // comes back after it; a fence shares the `furniture` pass with the pieces and columns, so one
  // written before them comes back after them. A balcony's rail is on the `furniture` pass too,
  // but in its own CAD layer (`A-FLOR-BALC`), whose group the SVG opens at the balcony's tint on
  // the `floor` pass, before any piece's: its order against a piece or a fence moves no byte
  // (pinned by `test/plan-json-roundtrip-law.test.ts`), so it is not reported.
  add("outdoor order", earlyGround.size, idsOf(earlyGround));
  add("fence order", earlyFences.size, idsOf(earlyFences));
  // An id the resolver made up and the document writes as `id=…` comes back an authored one
  // (`_idAuthored`, which a lint hint reads to name an element by its id): written, it claims an author
  // who did not write it. That is now only the flattened row of an element a `place` made where its
  // component is not carried. Every other such id is named in its row's `defaults` and comes back
  // unwritten (RM9.1024), in the root or in the body of a carried component, so it is not reported.
  // An opening's `on <wall> at <pos>` travels as `on`, or is reported as `opening on` (RM9.995), and a
  // wall the point no longer finds as `opening host`; neither is this row's.
  const autoIds = elements
    .filter((e) => {
      const facets = facetsOf(e.kind);
      if (!facets?.tracksId || facets.unprojected) return false;
      if ("_derived" in e && e._derived !== undefined) return false;
      if (idUnwritten(e) || carried) return false;
      return !("_idAuthored" in e && e._idAuthored === true);
    })
    .map((e) => e.id);
  add("auto id", autoIds.length, autoIds);
  for (const kind of UNPROJECTED_KINDS) {
    // Named as the author names them: the id, or a kind's own name (a `section` mark's `A`), by the
    // plan's own registry, so a plugin that replaces the kind names its elements its own way
    // (RM6.1d item 6).
    const nameOf = registry.byKind.get(kind)?.nameOf;
    const ids = elements.filter((e) => e.kind === kind).map((e) => nameOf?.(e) ?? e.id);
    add(kind, ids.length, ids);
  }
  // A plugin's own kind (AF28): `KIND_FACETS` has no row for it, so `resolvedToJson` writes no row
  // or statement for it. One `extension` row per kind, in registry order, its `text` the keyword the
  // source writes; never folded into `furniture` or any other built-in row. A plugin that replaces
  // a built-in kind is not one of these: an unprojected kind is reported above, and a projected one
  // goes through that kind's projection, which reads the built-in's resolved shape (right for a
  // wrapper that keeps the built-in `resolve`; an opaque replacement is the AF28 card's leftover).
  for (const def of registry.order) {
    if (facetsOf(def.kind) !== undefined) continue;
    const ids = elements.filter((e) => e.kind === def.kind).map((e) => def.nameOf?.(e) ?? e.id);
    add("extension", ids.length, ids, def.keyword);
  }
  // A column a plugin resolved to a shape of its own (a round one) has no rectangle to write (RM9.311).
  const boxless = elements.filter((e) => e.kind === "column" && !hasColumnBox(e)).map((e) => e.id);
  add("extension", boxless.length, boxless, registry.byKind.get("column")?.keyword);
  // A `place` the document does not carry as `components`/`instances` (a nested one, an imported
  // component) is exported flattened, its rows under dotted ids that no source can declare, so the
  // composition does not come back.
  // Plan JSON lists geometry in the order of each frame's first direct element.
  // The source-ordered summary also has wrappers and empty placements.
  const placed = [...instanceBodiesOf(storey).keys()];
  // A `place` whose component drew nothing (an empty body, an `if` that was false) leaves no
  // geometry row, only its implicit zone, so the document cannot say it was written.
  // An instance's name is its zone's path less the author's own `zone` blocks round it; an outer
  // instance that holds only a nested one drew through that one.
  const drew = new Set(placed.flatMap((name) => name.split(".").map((_, i, segs) => segs.slice(0, i + 1).join("."))));
  const zoned = new Map((storey.zones ?? []).map((z) => [z.path, z]));
  const nameOf = (path: string): string =>
    path
      .split(".")
      .filter((_, i, segs) => zoned.get(segs.slice(0, i + 1).join("."))?.instance)
      .join(".");
  const empty = (storey.zones ?? [])
    .filter((z) => z.instance)
    .map((z) => nameOf(z.path))
    .filter((name) => !drew.has(name));
  const gone = carried ? empty : [...placed, ...empty];
  add("place", gone.length, gone);
  // Carried, but no one position among the root statements restates the order of its rows
  // (`place-order.ts`): the root is written in another order than the document prints it, round a
  // `place`. The same shapes, in another order within a pass, as `column order` is.
  if (carried && !ordered) add("place order", placed.length, placed);
  // A component placed with different arguments is carried as the bodies they made (`variants`),
  // and comes back as one component that selects a body, not as the parameters it was written
  // with. The drawing and the facts are those bodies'; a rule that reads whether two elements come
  // from ONE statement (a `dim` that two instances repeat) now reads two.
  const varied = new Set((record?.components ?? []).filter((c) => c.variants).map((c) => c.name));
  const split = (record?.instances ?? []).filter((p) => varied.has(p.component)).map((p) => p.name);
  add("component arguments", split.length, split);
  const zones = (storey.zones ?? []).filter(hasZoneBlock).map((z) => z.path);
  add("zone", zones.length, zones);
  return rows;
}

/** A storey's written header clauses after its name, as its dropped `level` row says them on a plan
 *  that writes a `slab` or a `clear` (design §3.4): `height`, `slab`, `clear`, in the grammar's
 *  order. The document has no field for the last two yet (RM3.1). Empty on a plan that writes
 *  neither, so its rows read as they always did. */
function ceilingText(c: ResolvedPlan["_ceiling"]): string {
  if (!c) return "";
  // Only a height the storey's own header wrote: a plan-level `height` is no clause of the row.
  const height = c.ownHeight ? ` height ${num(c.height!)}` : "";
  const slab = c.slab !== undefined ? ` slab ${num(c.slab)}` : "";
  const clear = c.source === "authored" ? ` clear ${num(c.clearHeight!)}` : "";
  return height + slab + clear;
}

/**
 * The warnings a compile of the way back no longer gives (RM9.595): a size or position `grid` moved is in the
 * document as it is drawn, so nothing moves again, and a material the language does not know draws as
 * none, so the document has none. A row per code and storey, counting the warnings themselves: one may be of a
 * catalogued size nobody wrote, or of two numbers, and past `MAX_DIAGNOSTICS` a compile lists no more of them.
 */
function droppedWithWarning(diagnostics: readonly Diagnostic[], replayedSnaps: ReadonlySet<string>): PlanJsonDropped[] {
  return (
    [
      ["snap warnings", "W_GRID_SNAPPED"],
      ["unknown materials", "W_UNKNOWN_MATERIAL"],
    ] as const
  ).flatMap(([clause, code]) => {
    const byLevel = new Map<number | undefined, number>();
    for (const d of diagnostics) {
      if (d.code !== code) continue;
      if (code === "W_GRID_SNAPPED" && d.span && replayedSnaps.has(snapSite(d.level, d.span.start, d.file))) continue;
      byLevel.set(d.level, (byLevel.get(d.level) ?? 0) + 1);
    }
    return [...byLevel].map(([level, count]) => ({ clause, count, ...(level !== undefined ? { level } : {}) }));
  });
}

/** The plan-wide clauses, which every storey's document leaves out alike. */
function droppedFromPlan(ir: ResolvedPlan): PlanJsonDropped[] {
  const rows: PlanJsonDropped[] = [];
  if (ir.axes && ir.axes.length > 0) rows.push({ clause: "axes", count: ir.axes.length });
  if (ir.siteBoundary) rows.push({ clause: "site boundary", count: 1 });
  // The site's constant ground level (BW11): the document's `site` carries its street and
  // hemisphere only.
  const ground = siteBlock(ir)?.ground;
  if (ground !== undefined) rows.push({ clause: "site ground", count: 1, text: `ground ${num(ground)}` });
  // ±0's absolute elevation and its vertical datum (BW15.1): the document has no field for it.
  const siteDatum = siteBlock(ir)?.datum;
  if (siteDatum !== undefined)
    rows.push({ clause: "site datum", count: 1, text: `datum ${num(siteDatum.mm)} ${q(siteDatum.system)}` });
  // The ground's triangles (BW15.2): the document has no field for them; counted, not printed.
  const terrain = siteBlock(ir)?.terrain;
  if (terrain !== undefined) rows.push({ clause: "site terrain", count: terrain.tris.length });
  // A `site` with no `street` (RM-D144) is left out of the document (version 1's `site` requires
  // one), so a `hemisphere` it writes goes with it.
  if (ir.siteWithoutStreet?.hemisphere !== undefined)
    rows.push({ clause: "site hemisphere", count: 1, text: `hemisphere ${ir.siteWithoutStreet.hemisphere}` });
  if (ir.schedule)
    rows.push({
      clause: "schedule rooms",
      count: 1,
      ...(ir.scheduleNet ? { text: "schedule rooms net" } : {}),
    });
  if (ir.openingSchedule) {
    rows.push({
      clause: "schedule openings",
      count: 1,
      ...(ir.openingScheduleSizes ? { text: "schedule openings sizes" } : {}),
    });
  }
  if (ir.outdoorSchedule) rows.push({ clause: "schedule outdoor", count: 1 });
  if (ir.legend) rows.push({ clause: "legend", count: 1, ...(ir.legendAll ? { text: "legend all" } : {}) });
  const marks = Object.keys(ir.hide ?? {});
  if (marks.length > 0) rows.push({ clause: "hidden", count: marks.length, ids: marks });
  if (ir.notes && ir.notes.length > 0) rows.push({ clause: "notes", count: ir.notes.length });
  // `decimal` sets a mark and is no word of the sheet, so it is said on a row of its own.
  const wording = ir.sheetText?.entries ?? [];
  const words = wording.filter((e) => e.key !== SHEET_DECIMAL_KEY).length;
  if (words > 0) rows.push({ clause: "sheet text", count: words });
  const mark = wording.find((e) => e.key === SHEET_DECIMAL_KEY);
  if (mark) rows.push({ clause: "decimal mark", count: 1, text: `decimal ${JSON.stringify(mark.value)}` });
  const themed = ir.themeBase !== undefined || ir.themeFrom !== undefined || Object.keys(ir.theme ?? {}).length > 0;
  if (themed) rows.push({ clause: "theme", count: 1 });
  const styled = Object.entries(ir.styles ?? {}).filter(([, over]) => Object.keys(over).length > 0);
  if (styled.length > 0) rows.push({ clause: "style", count: styled.length, ids: styled.map(([kind]) => kind) });
  if (ir.accTitle !== undefined) rows.push({ clause: "accTitle", count: 1 });
  if (ir.accDescr !== undefined) rows.push({ clause: "accDescr", count: 1 });
  return rows;
}

/** One storey of a multi-storey plan, projected on its own (see {@link planToJson}). */
export interface PlanJsonPage {
  level: number;
  name?: string;
  json: PlanJson;
}

/**
 * Parse + resolve `source` and project it to {@link PlanJson} with output-only
 * enrichments. On a fatal user-source error, `json` is absent and `diagnostics`
 * carries the problems.
 *
 * Plan JSON is single-storey, so `json` is the LOWEST storey of a multi-storey plan (the
 * page `compile().svg` draws). `pages` carries every storey, each projected alone in
 * ascending level order, exactly as `compile().pages` carries one drawing per storey; it is
 * absent for a single-storey plan, so that result is unchanged.
 *
 * A storey's `keep`s are carried (`keeps`, PS4.10), one row for each as measured (a keep a `for` loop
 * repeats once per pass, its length evaluated), but for those that read what the document does not
 * hold: a positioning axis, another storey, the lot, an instance exported flattened. `droppedKeeps`
 * counts these, present only when there is one (PS4.11), and `compile -f json` prints it as a note
 * on stderr. The loss is visible, never silent.
 *
 * `dropped` is the same report for every clause the format has no field for (issue #366): one
 * {@link PlanJsonDropped} per clause, the keeps among them, over the whole plan; a row held by one
 * storey says which, so a caller exporting one storey keeps that storey's rows and the plan-wide
 * ones. Absent when nothing was dropped. What the document restates in another form is not
 * dropped: a loop is exported as what it made, a relational position by its result. A stair, a
 * lift, an escalator and a `void` are reported though the document lists them (`verticals`, `voids`):
 * it lists them to be read and cannot write them back. A `place`d
 * element is exported by its plan coordinates under its dotted id, and the storey carries its
 * `place` as `components`/`instances`; one it cannot carry (a nested `place`, an imported component)
 * is reported (`place`), and so is an order of `place`s the way back cannot restate (`place order`).
 */
export function planToJson(
  source: string,
  opts: AnalyzeOptions = {},
): {
  json?: PlanJson;
  pages?: PlanJsonPage[];
  diagnostics: Diagnostic[];
  droppedKeeps?: number;
  dropped?: PlanJsonDropped[];
} {
  opts = checkedOptions(opts);
  const { ir, diagnostics, levels, plan } = resolvePlan(source, opts);
  if (!ir) return { diagnostics };
  // The registry `resolvePlan` resolved with (the built-ins, or the built-ins and `opts.plugins`),
  // so a plugin's elements are named and reported by their own defs (AF28).
  const registry = opts.plugins?.length ? createRegistry(opts.plugins) : BUILTIN_REGISTRY;
  // A storey that places an instance carries its components and instances (PS3.9, RM3.1). A
  // `walls from rooms` of a component sits in the component's body, never the walls it derives
  // (ADR 0028 §3). What the record cannot carry (a nested `place`, an imported component) is
  // exported flattened and reported; where such an instance derives walls, which no flattened
  // row holds, the export is refused, naming the instance.
  const carriedOf = new Map<ResolvedPlan, CarriedInstances | undefined>();
  for (const s of levels.length > 0 ? [ir, ...levels.map((l) => l.ir)] : [ir]) {
    if (carriedOf.has(s)) continue;
    const c = carryInstances(s, registry);
    if (c && "refusal" in c) return { diagnostics: [...diagnostics, c.refusal] };
    carriedOf.set(s, c);
  }
  // The keeps each storey's document holds, one row for each one measured there.
  let carriedKeeps = 0;
  const keepsOf = (s: ResolvedPlan): KeepJson[] => {
    const c = carriedOf.get(s);
    const rows = (keepResultsOf(s, []) ?? []).flatMap((r) =>
      r.instance === undefined ? (keepToJson(r, c !== undefined) ?? []) : [],
    );
    // A component's keeps are in the body of the instance they were measured in.
    carriedKeeps += c?.keeps ?? 0;
    carriedKeeps += rows.length;
    return rows;
  };
  // Each storey's document, built once: the report reads where its `place`s print.
  const docOf = new Map<ResolvedPlan, PlanJson>();
  const project = (s: ResolvedPlan): PlanJson => {
    let doc = docOf.get(s);
    if (!doc) {
      doc = resolvedToJson(s, DEFAULT_TOL, carriedOf.get(s), keepsOf(s));
      docOf.set(s, doc);
    }
    return doc;
  };
  const ordered = (s: ResolvedPlan): boolean => {
    const doc = project(s);
    if (!doc.instances) return true;
    // Where each row stood among the storey's elements: the order of two kinds that share a pass,
    // which the document's arrays do not hold.
    const at = new Map(s.elements.map((e, i) => [e.id, i]));
    const position = (row: object): number => at.get((row as { id?: string }).id ?? "") ?? 0;
    // The opening an instance's own `open between` derives is drawn where its `place` stands, and
    // the document has no row for it (the clause is in the body). So the order is read with it:
    // every door, window and opening of the storey in source order, an instance's derived ones
    // as its entries. The way back sees only the rows, so its position has to be the same one.
    const openings = s.elements.flatMap((e) =>
      e.kind === "door" || e.kind === "window" || e.kind === "opening"
        ? e._instance !== undefined
          ? [{ id: e.id, instance: e._instance }]
          : "_derived" in e && e._derived !== undefined
            ? []
            : [{ id: e.id }]
        : [],
    );
    const written = placeOrder(doc, doc.instances);
    const held = placeOrder({ ...doc, openings: openings as unknown as PlanJson["openings"] }, doc.instances, position);
    if (!held.exact || held.slots.some((slot, i) => slot !== written.slots[i])) return false;
    // The way back writes the root's `walls from rooms` before every `place`. What the statement
    // derives stands where it is written: its walls in `describe().derived_walls`, among those an
    // instance derives, and the opening of an `open` clause among the plan's openings. So a
    // `place` written before it, with a statement of its own or an opening, is not restated.
    const statement = s.elements.findIndex((e) => e.kind === "walls" && e._instance === undefined);
    if (statement >= 0) {
      const opens = s.elements.some(
        (e) => e.kind === "opening" && e._derived !== undefined && e._instance === undefined,
      );
      for (let i = 0; i < statement; i++) {
        const e = s.elements[i]!;
        if (e._instance === undefined) continue;
        if (e.kind === "walls") return false;
        if (opens && (e.kind === "door" || e.kind === "window" || e.kind === "opening")) return false;
      }
    }
    // The way back writes the components first, in the document's order, and the root's
    // dimensions after them. A rule that names one of two dimensions by which statement stands
    // first in the source (`W_DIM_OVERLAP`) reads that order, so it has to be the source's: each
    // component's dimensions before the next one's, and the root's last.
    const owner = new Map((doc.components ?? []).map((c, i) => [c.name, i]));
    const dims = s.elements
      .filter((e) => e.kind === "dim" && e.span !== undefined)
      .map((e) => ({
        start: e.span!.start,
        owner: e._component === undefined ? Infinity : (owner.get(e._component) ?? 0),
      }))
      .sort((a, b) => a.start - b.start);
    return dims.every((d, i) => i === 0 || dims[i - 1]!.owner <= d.owner);
  };
  // Every document first: what each one holds of the keeps is what the report leaves out.
  for (const s of levels.length > 0 ? levels.map((l) => l.ir) : [ir]) project(s);
  const replayedSnaps = new Set<string>();
  const lostKeeps = (keepResultsOf(ir, levels)?.length ?? 0) - carriedKeeps;
  const rows: PlanJsonDropped[] = [
    ...(lostKeeps > 0 ? [{ clause: "keep" as const, count: lostKeeps }] : []),
    ...(levels.length > 0
      ? levels.flatMap((l) => [
          {
            clause: "level" as const,
            count: 1,
            text: `level ${num(l.level)}${l.name !== undefined ? ` ${q(l.name)}` : ""}${ceilingText(l.ir._ceiling)}`,
            level: l.level,
          },
          ...droppedFromStorey(l.ir, l.level, carriedOf.get(l.ir), registry, replayedSnaps, ordered(l.ir)),
        ])
      : droppedFromStorey(ir, undefined, carriedOf.get(ir), registry, replayedSnaps, ordered(ir))),
    // A single-storey plan's `height … clear <mm>` (RM-D17): no field carries it yet (RM3.1).
    ...(levels.length === 0 && ir._ceiling?.source === "authored"
      ? [{ clause: "clear height" as const, count: 1, text: `clear ${num(ir._ceiling.clearHeight!)}` }]
      : []),
    // The plan's `datum level <n>` (BW11): a storey's document is one storey, with no datum to name.
    ...(plan?.datum ? [{ clause: "datum" as const, count: 1, text: `datum level ${num(plan.datum.level)}` }] : []),
    // The kinds the plan's `show route <kind>` lines show (RM9.79; the parser keeps a repeated kind
    // once), a drawing switch the document has no field for: reported whether or not the plan has a
    // route of that kind (RM9.103), in the order first written. Read off the linked plan, like the
    // `datum` row above: the resolved plan keeps no record of the switch, only each route's `_shown`.
    ...(plan?.showRoutes && plan.showRoutes.length > 0
      ? [{ clause: "show route" as const, count: plan.showRoutes.length, ids: [...plan.showRoutes] }]
      : []),
    ...droppedFromPlan(ir),
    ...droppedWithWarning(diagnostics, replayedSnaps),
  ];
  const dropped = {
    ...(lostKeeps > 0 ? { droppedKeeps: lostKeeps } : {}),
    ...(rows.length > 0 ? { dropped: rows } : {}),
  };
  if (levels.length === 0) return { json: project(ir), diagnostics, ...dropped };
  const pages = levels.map((l) => ({
    level: l.level,
    ...(l.name !== undefined ? { name: l.name } : {}),
    json: project(l.ir),
  }));
  return { json: project(ir), pages, diagnostics, ...dropped };
}

/** {@link PlanJson.components} and {@link PlanJson.instances}, as one storey carries them. */
export interface CarriedInstances {
  components: ComponentJson[];
  instances: InstanceJson[];
  /** How many measured keeps the bodies hold, one per instance they were measured in. */
  keeps: number;
}

/**
 * The components and instances of a storey that places any (RM3.1; nothing for a storey with no
 * `place`, so its payload is unchanged). What the record cannot carry (a nested `place`, an
 * imported component) leaves the storey flattened, its `place`s reported in `dropped`; where an
 * instance derives its walls, which no flattened row holds, it is the refusal instead (PS3.9).
 * Each body is the instance's own resolution in its LOCAL frame ({@link instanceBodiesOf}),
 * projected by the very code that projects the root.
 */
function carryInstances(ir: ResolvedPlan, registry: Registry): CarriedInstances | { refusal: Diagnostic } | undefined {
  const bodies = instanceBodiesOf(ir);
  if (bodies.size === 0) return undefined;
  const statements = ir.elements.filter((e) => e.kind === "walls" && e._instance !== undefined);
  const deriving = [...new Set(statements.map((e) => e._instance!))];
  // Spanned on the first deriving statement itself (inside the component body, and in the
  // file that body was written in), the line the author would have to change.
  const first = statements[0];
  // Where no instance derives its walls, the flattened rows hold the whole drawing, so what the
  // record cannot carry is exported flattened and reported (`dropped`: `place`), not refused.
  const refuse = (why: string): { refusal: Diagnostic } | undefined =>
    first && {
      refusal: {
        severity: "error",
        message: `Plan JSON cannot carry the walls \`walls from rooms\` derives inside the placed instance${
          deriving.length > 1 ? "s" : ""
        } ${deriving.map((i) => `"${i}"`).join(", ")}: ${why}, so the projection is refused rather than drop them`,
        code: "E_JSON_DERIVED_IN_INSTANCE",
        ...(first.span ? { span: first.span } : {}),
        ...(first._file !== undefined ? { file: first._file } : {}),
      },
    };
  const nested = [...bodies.keys()].find((name) => name.includes("."));
  if (nested)
    return refuse(
      `the plan nests a \`place\` ("${nested}"), and Plan JSON's component record holds one level of instances`,
    );
  // The keeps a component's body wrote, as each instance measured them (PS4.8).
  const keepsIn = new Map<string, KeepJson[]>();
  let kept = 0;
  for (const r of keepResultsOf(ir, []) ?? []) {
    const k = r.instance === undefined ? undefined : keepToJson(r, false);
    if (!k) continue;
    const list = keepsIn.get(r.instance!);
    if (list) list.push(k);
    else keepsIn.set(r.instance!, [k]);
  }
  // One record per component, in the order first placed. Instances that resolve to other bodies
  // (other arguments) are its `variants`, in the order first placed, and each such instance says
  // which (`variant`, counted from 1); the first body needs no number.
  const components: ComponentJson[] = [];
  const keysOf = new Map<string, { record: ComponentJson; keys: Map<string, number> }>();
  const instances: InstanceJson[] = [];
  // With nesting ruled out, the placements with a body are in geometry order.
  for (const p of ir.instances ?? []) {
    const own = bodies.get(p.name);
    if (!own) continue;
    if (own.imported)
      return refuse(
        `component "${p.component}" comes in through an \`import\`, and Plan JSON carries only a component written in the compiled file`,
      );
    const keeps = keepsIn.get(p.name) ?? [];
    kept += keeps.length;
    const body = bodyJson(ir, own.local, keeps, registry);
    const key = placedKey(body);
    let seen = keysOf.get(p.component);
    if (seen === undefined) {
      seen = { record: { name: p.component, body }, keys: new Map([[key, 0]]) };
      keysOf.set(p.component, seen);
      components.push(seen.record);
    }
    let variant = seen.keys.get(key);
    if (variant === undefined) {
      variant = seen.keys.size;
      seen.keys.set(key, variant);
      seen.record.variants ??= [];
      seen.record.variants.push(body);
    }
    instances.push({
      name: p.name,
      component: p.component,
      ...(variant > 0 ? { variant } : {}),
      at: { x: p.at.x, y: p.at.y },
      ...(p.rotate !== 0 ? { rotate: p.rotate } : {}),
      ...(p.mirror ? { mirror: p.mirror } : {}),
    });
  }
  return { components, instances, keeps: kept };
}

/**
 * What two instances' bodies must agree on to be one component: everything but the text of a relational
 * position or of an `on` position (RM9.995). That may now be a number read off the instance's own arguments, and two numbers
 * can snap to one place on the `grid`; the resolved `x`/`y` beside it say whether they did (RM9.563).
 */
function placedKey(body: PlanBodyJson): string {
  const openings = body.openings.map((o) => {
    if (o.relation) return { ...o, relation: { ...o.relation, at: undefined } };
    return o.on ? { ...o, on: { ...o.on, at: undefined } } : o;
  });
  return JSON.stringify({ ...body, openings });
}

/** One instance's LOCAL elements as a {@link PlanBodyJson}: projected exactly as the root is
 *  (they carry no `_instance`, so their relational clauses are kept as written). */
function bodyJson(
  ir: ResolvedPlan,
  local: readonly ResolvedElement[],
  keeps: KeepJson[],
  registry: Registry,
): PlanBodyJson {
  const walls = local.filter((e): e is RWall => e.kind === "wall" && e.points.length > 0);
  const body = { ...ir, elements: [...local], walls, drawn: undefined, instances: undefined };
  const j = frameJson(body, bodyWalls(local, registry), DEFAULT_TOL, undefined, [], ir);
  return {
    rooms: j.rooms,
    walls: j.walls,
    ...(j.walls_from_rooms ? { walls_from_rooms: j.walls_from_rooms } : {}),
    openings: j.openings,
    furniture: j.furniture,
    ...(j.dims ? { dims: j.dims } : {}),
    ...(j.columns ? { columns: j.columns } : {}),
    ...(j.outdoor ? { outdoor: j.outdoor } : {}),
    ...(j.fences ? { fences: j.fences } : {}),
    ...(keeps.length > 0 ? { keeps } : {}),
  };
}
