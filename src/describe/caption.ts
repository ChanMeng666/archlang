/**
 * The caption sentence: `describe()`'s `caption`, and the accessible drawing's `<desc>`, which
 * `compile()` writes from the resolved plan ({@link captionForPlan}, {@link levelCaptions}).
 *
 * Apart from `describe.ts` (card RM9.285), so `compile()` reaches the caption without the rest of
 * `describe()`: the playground's embed page draws and never describes, and loads none of it
 * (`src/compile-path.ts`; `test/compile-path-intent.test.ts` holds the import graph to that). So this
 * file must import neither `describe.ts` nor an analysis only `describe()` runs, and it computes only
 * what the sentence prints: no room adjacency (RM9.195) and no gross internal area (PS4.4).
 *
 * Pure; charges nothing to the step meter.
 */
import { type AccessGraph, DEFAULT_TOL, roomAreaMm2 } from "../analyze.js";
import { largestPerimeterGapEdges } from "../analyze/edge-cover.js";
import { buildDoorAccessGraph, openRunsOf, outdoorsOf } from "../analyze/access-graph.js";
import { storeyGroundOf } from "../analyze/ground-walk.js";
import { memoRoomNetAreaMm2, storeyNetAreaBands, withNetAreaBudget } from "../analyze/net-area-memo.js";
import type { NetAreaBand } from "../analyze/net-area.js";
import { outlineRoomTotal } from "../analyze/room-union.js";
import { roomCurveCount, roomEdges } from "../geometry/room-ring.js";
import { VERTEX_EPS } from "../geometry/polygon.js";
import { segmentsOfWall } from "../geometry.js";
import type { RDoor, ResolvedPlan, ROpening, ROutdoor, RRoom } from "../ir.js";
import { roundArea } from "../num-format.js";
import { r2 } from "./shared.js";
import type { RoomSummary, SceneSummary } from "./types.js";
import type { SceneNode } from "../scene.js";
import { nameOrId } from "../element-name.js";

/** How many rooms to name in a caption before collapsing the rest to "and N more". */
const CAPTION_ROOM_CAP = 8;

export interface CaptionAreaBasis {
  walled: Set<string>;
  allWalled: boolean;
}

/** A wall-backed outline may be named more precisely. On large inputs the general
 * outline wording is always true, even when checking every edge would cost too much. */
export function captionBasis(ir: ResolvedPlan): CaptionAreaBasis {
  const rooms = ir.elements.filter((e): e is RRoom => e.kind === "room");
  const segments = ir.walls.flatMap((w) => segmentsOfWall(w));
  const straight = segments.filter((s) => !s.arc);
  const walled = new Set<string>();
  let remaining = 100_000;
  for (const r of rooms) {
    remaining -= roomCurveCount(r) * segments.length;
    if (!segments.length || remaining < 0) break;
    if (
      roomEdges(r).every(
        (edge) =>
          largestPerimeterGapEdges([edge], edge.t === "arc" ? segments : straight, VERTEX_EPS, "centreline") <=
          VERTEX_EPS,
      )
    ) {
      walled.add(r.id);
    }
  }
  return { walled, allWalled: rooms.length > 0 && rooms.every((r) => walled.has(r.id)) };
}

/** What {@link Spoken.caption} reads beside the access graph: the storey's own elements. */
export interface SpokenInputs {
  rooms: readonly RRoom[];
  doors: readonly RDoor[];
  openings: readonly ROpening[];
  outdoors: readonly ROutdoor[];
}

/**
 * The words an accessible drawing is read aloud in, handed in from outside the compile path
 * (`src/describe/spoken.ts` holds them and says why): without one, the caption keeps
 * `describe()`'s ids and no `dims auto` figure is named.
 */
export interface Spoken {
  /** Each room's spoken name, in `rooms` order, and the ways in as a clause (`""` for none). */
  caption(graph: AccessGraph, inp: SpokenInputs): { names: string[]; entrances: string };
  /** Give each text node of `ranges` (the nodes `dims auto` drew) what its figure says aloud,
   *  as {@link SceneNode.spoken}; the nodes are replaced in `nodes`, never changed. */
  dims(nodes: SceneNode[], ranges: readonly { from: number; to: number }[]): void;
  /** The clear size printed on a room, spoken by its primary control. */
  clear(el: ResolvedPlan["elements"][number]): Pick<SceneNode, "clearSizeSpoken"> | undefined;
}

/**
 * What writes an accessible caption and names dimensions on an annotated Scene. Handed to the
 * compile from outside its path: `compile()` hands the spoken form (`src/compile-uncached.ts`), the
 * playground the same words out of `describe()`'s chunk (`src/describe-path.ts`), and
 * its embed page, which never compiles with `accessible`, loads none of this file (card RM9.510).
 */
export interface Captions {
  /** {@link captionForPlan}. */
  storey(ir: ResolvedPlan): string;
  /** {@link levelCaptions}. */
  storeys(levels: readonly { level: number; name?: string; ir: ResolvedPlan }[]): string[];
  /** {@link Spoken.dims}, when the words are spoken. */
  dims?: Spoken["dims"];
  clear?: Spoken["clear"];
}

/** The {@link Captions} in the words of `spoken`; without them, with `describe()`'s ids and no `dims auto` figure named. */
export const captionsIn = (spoken?: Spoken): Captions => ({
  storey: (ir) => captionForPlan(ir, spoken),
  storeys: (levels) => levelCaptions(levels, spoken),
  ...(spoken ? { dims: spoken.dims, clear: spoken.clear } : {}),
});

/** The totals a caption prints. */
type CaptionTotals = Pick<SceneSummary["totals"], "rooms" | "doors" | "windows" | "floor_area_m2">;

/** The minimal slice of a summary the caption is composed from. */
interface CaptionInput {
  plan: string;
  rooms: Pick<RoomSummary, "id" | "label" | "area_m2" | "net_area_m2">[];
  totals: CaptionTotals;
  /** Door/opening ids that connect the exterior to a room (from the access graph). */
  entrances: string[];
  /** The ways in, already in words ({@link spokenEntranceClause}): printed in place of the ids. */
  entranceClause?: string | undefined;
  /** On a plan of two or more storeys: this storey's level and the building's figures (RM9.2). */
  building?: CaptionBuilding;
}

/** The building a storey's caption leads with: {@link storeyCaptions}. */
interface CaptionBuilding {
  level: number;
  /** The storey's name (`level 1 "Ground floor"`), when the source gave one. */
  name?: string;
  levels: number;
  rooms: number;
  floor_area_m2: number;
}

const roomsText = (n: number): string => `${n} room${n === 1 ? "" : "s"}`;

/**
 * One deterministic caption sentence for a plan, e.g.
 * `"Two-bed" — a 4-room floor plan, 42 m² total: Living / Kitchen (24 m²),
 * Bedroom (12 m²); 3 doors, 3 windows, entrance via d_main.`
 *
 * Composed **only** from already-computed summary fields, in the summary's own
 * (source) order, so it is byte-stable. Areas use the published rows and totals. Long
 * plans list the first {@link CAPTION_ROOM_CAP} rooms then "and N more" so the
 * sentence stays bounded. `describe()` prints it as `summary.caption`; the accessible SVG's
 * `<desc>` is the same sentence with the same figures, its ids said in words
 * ({@link captionForPlan}).
 *
 * On a plan of two or more storeys the total is the building's, and every figure of the storey
 * sits inside its level's clause, before its room list (RM9.2): `"House" — a 2-level floor plan,
 * 7 rooms, 112 m² total; level 1 "Ground" (3 rooms, 56 m², 3 doors, 2 windows; entrance via
 * front): Hall (15.4 m²), …`. Nothing after the opening clause is the building's.
 */
export function buildCaption(s: CaptionInput, basis?: CaptionAreaBasis, buildingWalled = basis?.allWalled): string {
  const area = (m2: number, walled = basis?.allWalled, rooms = s.totals.rooms): string =>
    `${m2} m²${basis && rooms > 0 ? (walled ? " to wall centrelines" : " on room outlines") : ""}`;
  const named = s.plan ? `"${s.plan}" — a` : "A";
  let list = "";
  if (s.rooms.length > 0) {
    const shown = s.rooms.slice(0, CAPTION_ROOM_CAP);
    const parts = shown.map((r) => {
      const figure =
        basis && r.net_area_m2 !== undefined
          ? `${r.net_area_m2} m²${r.net_area_m2 === r.area_m2 ? "" : " net"}`
          : area(r.area_m2, basis?.walled.has(r.id));
      // `label ""` draws no name (`room.render`), so the room goes by its id here too.
      return `${nameOrId(r)} (${figure})`;
    });
    const more = s.rooms.length - shown.length;
    list = `: ${parts.join(", ")}${more > 0 ? `, and ${more} more` : ""}`;
  }

  const counts: string[] = [];
  if (s.totals.doors > 0) counts.push(`${s.totals.doors} door${s.totals.doors === 1 ? "" : "s"}`);
  if (s.totals.windows > 0) counts.push(`${s.totals.windows} window${s.totals.windows === 1 ? "" : "s"}`);

  let entrance = "";
  if (s.entranceClause !== undefined) entrance = s.entranceClause;
  else if (s.entrances.length === 1) entrance = `entrance via ${s.entrances[0]}`;
  else if (s.entrances.length > 1) {
    const first = s.entrances.slice(0, 2);
    const extra = s.entrances.length - first.length;
    entrance = `entrances via ${first.join(", ")}${extra > 0 ? `, and ${extra} more` : ""}`;
  }

  const b = s.building;
  if (b) {
    const facts = [roomsText(s.totals.rooms), area(s.totals.floor_area_m2), ...counts].join(", ");
    const level = `level ${b.level}${b.name !== undefined ? ` "${b.name}"` : ""}`;
    return `${named} ${b.levels}-level floor plan, ${roomsText(b.rooms)}, ${area(b.floor_area_m2, buildingWalled, b.rooms)} total; ${level} (${facts}${entrance ? `; ${entrance}` : ""})${list}.`;
  }

  let out = `${named} ${s.totals.rooms}-room floor plan, ${area(s.totals.floor_area_m2)} total${list}`;
  if (counts.length > 0) out += `; ${counts.join(", ")}`;
  if (entrance) out += `${counts.length > 0 ? ", " : "; "}${entrance}`;
  return `${out}.`;
}

/** Room `r`'s two area figures, as `describe()` prints them on its `rooms[]` row; no `net_area_m2`
 *  when the measurement omits it. `bands` is the storey's wall bands. */
export function roomAreaFigures(r: RRoom, bands: readonly NetAreaBand[]): Pick<RoomSummary, "area_m2" | "net_area_m2"> {
  const net = memoRoomNetAreaMm2(r, bands);
  return {
    area_m2: roundArea(roomAreaMm2(r)),
    ...(net === undefined ? {} : { net_area_m2: roundArea(net) }),
  };
}

/**
 * What a storey's caption reads, and nothing else `describe()` reports: the rooms' names and areas,
 * the counts, the outline total and the ways in, each from the function the summary takes it from,
 * under the storey's own net-area total (U.22), the rooms in element order as `summarize` reads them.
 */
function captionSource(ir: ResolvedPlan, tol: number, spoken?: Spoken): CaptionSource {
  return withNetAreaBudget(() => {
    const roomEls = ir.elements.filter((e): e is RRoom => e.kind === "room");
    const doorEls = ir.elements.filter((e): e is RDoor => e.kind === "door");
    const openingEls = ir.elements.filter((e): e is ROpening => e.kind === "opening");
    const bands = storeyNetAreaBands(ir.walls);
    const outdoors = outdoorsOf(ir);
    const graph = buildDoorAccessGraph(
      roomEls,
      doorEls,
      tol,
      undefined,
      openingEls,
      openRunsOf(ir, tol),
      storeyGroundOf(ir),
    );
    // Spoken, a room the plan never named answers to a number and a way in to its room, never to
    // an id ({@link Spoken}).
    const said = spoken?.caption(graph, { rooms: roomEls, doors: doorEls, openings: openingEls, outdoors });
    const rooms = roomEls.map((r, i) => {
      const label = said ? said.names[i] : r.label;
      return { id: r.id, ...(label !== undefined ? { label } : {}), ...roomAreaFigures(r, bands) };
    });
    const totals = {
      rooms: rooms.length,
      doors: doorEls.length,
      windows: ir.elements.filter((e) => e.kind === "window").length,
      floor_area_m2: outlineRoomTotal(rooms, (r) => r.area_m2, ir._roomUnions?.all),
    };
    return {
      plan: ir.name,
      rooms,
      totals,
      access: { entrances: graph.entrances },
      entranceClause: said?.entrances,
    };
  });
}

/**
 * The caption for an already-resolved plan (an accessible {@link compile}, which has the
 * IR but not a {@link SceneSummary}): the area-qualified `describe` caption with no re-parse, in
 * the spoken form when `spoken` is handed in, where no element is named by its id ({@link Spoken}; an
 * unnamed room is `Room 1`), and with `describe()`'s ids when it is not. The figures and the order
 * are `describe()`'s. See ADR 0007's opt-in pattern: this only runs in accessible mode.
 */
export function captionForPlan(ir: ResolvedPlan, spoken?: Spoken, tol: number = DEFAULT_TOL): string {
  const { access, ...s } = captionSource(ir, tol, spoken);
  return buildCaption({ ...s, entrances: access.entrances }, captionBasis(ir));
}

/**
 * The caption of each storey of a plan with two or more `level` blocks, lowest first, for the
 * pages' `<desc>` (the {@link compile} path): what `describe()` writes on each `levels[i]`, with
 * the building's figures first (RM9.2), in the form {@link captionForPlan} gives for `spoken`.
 */
export function levelCaptions(
  levels: readonly { level: number; name?: string; ir: ResolvedPlan }[],
  spoken?: Spoken,
  tol = DEFAULT_TOL,
): string[] {
  return storeyCaptions(
    levels.map((l) => ({
      level: l.level,
      name: l.name,
      basis: captionBasis(l.ir),
      s: captionSource(l.ir, tol, spoken),
    })),
  );
}

/** What a storey's caption is composed from. */
type CaptionSource = Omit<CaptionInput, "entrances" | "building"> & { access: { entrances: string[] } };

/**
 * The building's floor area: sum the printed storey totals, lowest first, and round once.
 */
export const buildingFloorArea = (storeys: readonly Pick<CaptionSource, "totals">[]): number =>
  r2(storeys.reduce((n, s) => n + s.totals.floor_area_m2, 0));

/** Each storey's {@link buildCaption}, led by the building's figures. */
export function storeyCaptions(
  storeys: readonly { level: number; name?: string; s: CaptionSource; basis?: CaptionAreaBasis }[],
): string[] {
  const all = storeys.map((x) => x.s);
  const building = {
    levels: storeys.length,
    rooms: all.reduce((n, s) => n + s.totals.rooms, 0),
    floor_area_m2: buildingFloorArea(all),
  };
  const buildingWalled = building.rooms > 0 && storeys.every((st) => st.s.rooms.length === 0 || st.basis?.allWalled);
  return storeys.map(({ level, name, s, basis }) =>
    buildCaption(
      {
        plan: s.plan,
        rooms: s.rooms,
        totals: s.totals,
        entrances: s.access.entrances,
        entranceClause: s.entranceClause,
        building: { ...building, level, ...(name !== undefined ? { name } : {}) },
      },
      basis,
      buildingWalled,
    ),
  );
}
