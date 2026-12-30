/**
 * **Sheet tables** — the ROOM SCHEDULE and the derived LEGEND, and beside them the DOOR &
 * WINDOW SCHEDULE (`schedule openings`, rows from `opening-schedule.ts`), the OUTDOOR SCHEDULE
 * (`schedule outdoor`), FIXTURE SCHEDULE (`schedule fixtures`) and NOTES (`notes "…"`), each drawn only when the plan writes it.
 * The step meter bounds the room union and zone membership work for schedule totals.
 *
 * A professional floor-plan sheet is not just the drawing: it carries tabular blocks in
 * the margin that let a reader audit the plan without measuring it. GB/T 50104 sheets
 * pair the plan with a room schedule (房间明细表 — number, name, area) and a legend of the
 * hatches and symbols actually used. Both are **opt-in plan settings** (`schedule rooms`,
 * `legend`); a plan that sets neither renders byte-identically to before.
 *
 * Two halves, split the same way {@link import("./axes.js")} splits positions from labels:
 *
 * - **The rows are DERIVED, closed-form, from what the plan already contains** — never
 *   authored, never guessed (ADR 0005: facts, no invisible architect). Schedule rows are
 *   the rooms in source order; legend rows are exactly the hatch specs the walls use and
 *   exactly the fixture categories the furniture draws a symbol for. Nothing appears in a
 *   table that is not in the drawing, and nothing in the drawing is silently left out.
 * - **The opt-in is authored.** The compiler never decides a sheet wants a schedule.
 *
 * Everything is emitted as ordinary Scene primitives on the `annotations` pass, so all
 * four backends (SVG, PNG, PDF, DXF) draw the tables from the one implementation here
 * rather than each re-deriving the geometry the way the title block still is. The ASCII
 * backend reads only the fabric layers, so `-f txt` stays chrome-free.
 *
 * Pure and deterministic: sizes all step off {@link RenderSizes}, so a future
 * paper/scale-driven `sizes` flows through unchanged, and numbers route through
 * {@link fmt2}. Text is drawn in ASCII + `m²` only — the PNG backend rasterizes with a
 * bundled Roboto that carries no CJK, the same portability constraint that keeps the axis
 * bubbles off `①`/`Ⓐ` — unless the plan's `sheet text` writes its own words
 * (`src/sheet-text.ts`). Those reach the drawing here, in layout and lowering, never in
 * {@link roomScheduleFromAreas}, which `describe()` also reads: the rows stay the plan's facts.
 */

import { pointAt } from "./algebra/coordinates.js";
import { chargeSteps, MAX_EVAL_STEPS, tryChargeSteps, withStepMeter } from "./expr.js";
import {
  inZone,
  netRoomTotal,
  outlineRoomTotal,
  roomUnion,
  unionBands,
  type MeasuredRooms,
  type StoreyRoomUnions,
  type UnionArea,
} from "./analyze/room-union.js";
import type { ResolvedElement } from "./ir/types.js";
import type { FixtureSchedule } from "./fixture-schedule.js";
import { plainText } from "./text-safe.js";
import { OUTDOOR_KINDS, type OutdoorKind, type Point } from "./ast.js";
import type { Bounds } from "./geometry.js";
import type { BandWall } from "./geometry/band.js";
import type { BoardsLegendField, HatchSpec } from "./hatches.js";
import {
  BOARDS_MATERIAL,
  boardsLegendFields,
  boardsPatternId,
  floorMaterialsUsed,
  groundSwatchFrame,
  hatchedWalls,
  hatchesUsed,
  hatchId,
  NEW_WORK_FILL,
} from "./hatches.js";
import type { ROutdoor, RFurniture, RRoom } from "./ir.js";
import type { ZoneFillRow, ZoneFills } from "./zone-fill.js";
import { LOAD_BEARING, WINDOW_KINDS, type WindowKind } from "./grammar/tokens.js";
import { ROUTE_KINDS, type RouteKind } from "./ast.js";
import { ROUTE_STYLES, routeSegmentNodes, swatchArrow } from "./elements/route.js";
import { groundMaterialsUsed, groundTintUnder, outdoorAreaMm2 } from "./elements/outdoor.js";
import { floorWash } from "./elements/room.js";
import { doorSwatch } from "./elements/door-panels.js";
import { windowSwatch } from "./elements/window.js";
import { weightWidth } from "./scene.js";
import { dashedPattern } from "./elements/glyph-lib.js";
import type { RenderSizes, SceneNode } from "./scene.js";
import type { Theme } from "./theme.js";
import { FAMILY_OF, FIXTURE_CATEGORIES, fixtureGlyph, hasFixtureGlyph } from "./elements/fixtures-glyphs.js";
import { fmt2, plainDigits, roundArea } from "./num-format.js";
import { roomAreaMm2 } from "./analyze/rooms.js";
import { memoRoomNetAreaMm2, storeyNetAreaBands } from "./analyze/net-area-memo.js";
import { r2 } from "./describe/shared.js";
import { openingCount, openingTypeRows, type OpeningRow } from "./opening-schedule.js";
import { PLAIN_SHEET_TEXT, type SheetText } from "./sheet-text.js";
import { CORE_RATIO, drawsCoreBand } from "./elements/wall-core-band.js";
import { cellCount, fitEnd, hasWide, inkWidth, JOINS, textWidth } from "./text-metrics.js";
import { rectRing } from "./geometry/polygon.js";
import { pushAll } from "./many.js";
import { nameOrId, writtenLabel } from "./element-name.js";

// ---- schedule data -----------------------------------------------------------

/** One ROOM SCHEDULE line: the drawn number, the room it names, and its area. */
export interface ScheduleRow {
  /**
   * The schedule number as drawn — 1-based source position, zero-padded to a uniform
   * width across the whole table (`01 … 09`, `001 … 100`), so the column reads as a
   * column. Level-prefixed numbers (`1-01`) belong with the levels feature; when it
   * lands, prefix here rather than renumbering.
   */
  no: string;
  /** The room's resolved id (the handle every other `describe()` fact keys off). */
  id: string;
  /** The printed name: the room's `label`, falling back to its id when unlabelled. */
  name: string;
  /** Floor area in m², rounded to 2dp — byte-identical to `describe().rooms[].area_m2`. */
  area_m2: number;
  /**
   * Net internal area in m², rounded to 2dp — byte-identical to `describe().rooms[].net_area_m2`,
   * and absent exactly when that is (the drawn cell then reads `-`).
   */
  net_area_m2?: number;
  /**
   * Dotted path of the **innermost** `zone` the room was declared in, when the
   * plan declares zones. Absent for an unzoned room and for every plan that declares no
   * zone at all, so an existing schedule is unchanged.
   */
  zone?: string;
}

/**
 * One group of a zone-grouped ROOM SCHEDULE: a run of consecutive {@link ScheduleRow}s
 * that share an innermost zone, plus the subtotal row that closes it.
 *
 * Groups **partition** the rooms — every room is in exactly one, keyed on its innermost
 * zone. Floor shared across groups counts once in the TOTAL. (`describe().zones` is the other
 * view: a rollup where a nested zone's rooms count toward its ancestors too.)
 */
export interface ScheduleGroup {
  /** The zone path this group is, or absent for the trailing un-zoned rooms. */
  path?: string;
  /** The printed heading: the zone's label, else its path (else "(no zone)"). */
  name: string;
  /** How many consecutive rows belong to it (they start where the previous group ended). */
  count: number;
  /** Union on the same outline basis as {@link RoomSchedule.total_m2}. */
  subtotal_m2: number;
  /** Group net floor, absent when a net measurement is omitted. */
  net_subtotal_m2?: number;
}

/** The whole ROOM SCHEDULE as data: its rows plus the total that closes it. */
export interface RoomSchedule {
  rows: ScheduleRow[];
  /**
   * Outline area covered once, with row rounding for disjoint rooms, just as
   * `describe().totals.floor_area_m2` is, so the drawn TOTAL and the JSON total can
   * agree. A component past the measurement allowance contributes its rounded rows.
   */
  total_m2: number;
  /**
   * Net floor covered once, as in `describe().totals.net_floor_area_m2`.
   * Absent when any row's net area is, never a sum over a subset.
   */
  net_total_m2?: number;
  /**
   * Zone groups, when the plan declares zones AND at least one room sits in one. Empty
   * otherwise — which is what keeps an unzoned plan's table (and its bytes) unchanged.
   */
  groups: ScheduleGroup[];
}

/** Each storey receives its share of the building allowance. Net sweeps
 * spend a separate share so they cannot displace an outline or zone. */
export function measureRoomUnions(
  elements: readonly ResolvedElement[],
  zones: readonly ZoneRef[] | undefined,
  walls: readonly BandWall[],
  storeys: number,
  graphOf: (rooms: readonly RRoom[]) => ((subset: readonly RRoom[]) => RRoom[][]) | undefined,
): StoreyRoomUnions | undefined {
  const limit = Math.floor(MAX_EVAL_STEPS / storeys);
  const measured = withStepMeter(MAX_EVAL_STEPS - limit, () => {
    if (!tryChargeSteps(elements.length)) return undefined;
    const rooms = elements.filter((r): r is RRoom => r.kind === "room");
    const clusters = graphOf(rooms);
    if (!clusters) return undefined;
    let netLeft = limit;
    const admitNet = (n: number) => {
      if (n > netLeft) return false;
      netLeft -= n;
      return true;
    };
    const bands = unionBands(walls, admitNet);
    const byComponent = new Map<string, UnionArea | undefined>();
    const result: StoreyRoomUnions = { zones: new Map(), groups: new Map() };
    // Only graph components can change a row sum. A zone may remove the
    // room connecting two others, so find components again on each subset.
    const add = (cluster: readonly RRoom[], total?: MeasuredRooms) => {
      if (!tryChargeSteps(3 * cluster.length)) return total;
      const key = JSON.stringify(cluster.map((r) => r.id));
      if (!byComponent.has(key)) byComponent.set(key, roomUnion(cluster, bands, admitNet));
      const area = byComponent.get(key);
      if (!area) return total;
      total ??= { outline: 0, net: 0, covered: new Map() };
      total.outline += area.outline;
      total.net = total.net !== undefined && area.net !== undefined ? total.net + area.net : undefined;
      for (const r of cluster) total.covered.set(r.id, area);
      return total;
    };
    for (const cluster of clusters(rooms)) {
      result.all = add(cluster, result.all);
      if (!zones?.length || !tryChargeSteps(2 * zones.length * (1 + cluster.length) + 3 * cluster.length)) continue;
      function addSubset<K>(map: Map<K, MeasuredRooms>, key: K, members: readonly RRoom[]) {
        if (members.length < 2) return;
        const parts = members.length === cluster.length ? [cluster] : clusters!(members);
        let total = map.get(key);
        for (const part of parts) total = add(part, total);
        if (total) map.set(key, total);
      }
      for (const zone of zones) {
        addSubset(
          result.zones,
          zone.path,
          cluster.filter((r) => inZone(r._zone, zone.path)),
        );
      }
      // Instance-only and unzoned clusters still belong to the table's loose group.
      const groups = groupRoomsByZone(cluster, zones);
      if (groups) {
        for (const group of groups) addSubset(result.groups, group.path, group.rooms);
      } else addSubset(result.groups, undefined, cluster);
    }
    return result.all || result.zones.size || result.groups.size ? result : undefined;
  });
  return "value" in measured ? measured.value : undefined;
}

/** Exact mm² in source order, shared by stamps and schedule cells under the storey's meter. */
export function measureRoomAreas(rooms: readonly RRoom[], walls?: readonly BandWall[]): Map<RRoom, number | undefined> {
  const bands = walls && rooms.length ? storeyNetAreaBands(walls) : null;
  // Measured in element order, before the zones reorder the rows: under a per-call net-area total
  // (U.22, `net-area-memo.ts`) the rooms are charged in the order `describe().rooms[]` reads them.
  return new Map(bands ? rooms.map((r) => [r, memoRoomNetAreaMm2(r, bands)]) : []);
}

/** Render the table from the storey's exact areas (mm²), rounding only its own cells. */
export function roomScheduleFromAreas(
  rooms: readonly RRoom[],
  zones: readonly ZoneRef[] | undefined,
  areas: ReadonlyMap<RRoom, number | undefined>,
  unions?: StoreyRoomUnions,
): RoomSchedule {
  const grouped = groupRoomsByZone(rooms, zones);
  const ordered = grouped ? grouped.flatMap((g) => g.rooms) : rooms;
  const width = Math.max(2, String(ordered.length).length);
  const rows: ScheduleRow[] = ordered.map((r, i) => {
    const net = areas.get(r);
    return {
      no: String(i + 1).padStart(width, "0"),
      id: r.id,
      name: nameOrId(r),
      area_m2: roundArea(roomAreaMm2(r)),
      ...(net !== undefined ? { net_area_m2: roundArea(net) } : {}),
      ...(r._zone !== undefined ? { zone: r._zone } : {}),
    };
  });
  const total_m2 = outlineRoomTotal(rows, (r) => r.area_m2, unions?.all);
  const net = netRoomTotal(rows, (r) => r.net_area_m2, unions?.all);
  const schedule: RoomSchedule = {
    rows,
    total_m2,
    ...(net === undefined ? {} : { net_total_m2: net }),
    groups: [],
  };
  if (!grouped) return schedule;

  let at = 0;
  for (const g of grouped) {
    const slice = rows.slice(at, at + g.rooms.length);
    const union = unions?.groups.get(g.path);
    const subtotal = netRoomTotal(slice, (r) => r.net_area_m2, union);
    schedule.groups.push({
      ...(g.path !== undefined ? { path: g.path } : {}),
      name: g.name,
      count: slice.length,
      subtotal_m2: outlineRoomTotal(slice, (r) => r.area_m2, union),
      ...(subtotal === undefined ? {} : { net_subtotal_m2: subtotal }),
    });
    at += g.rooms.length;
  }
  return schedule;
}

/** The zone facts the schedule needs — structurally `RZone` from the IR, restated here so
 *  this module keeps depending only on data it actually reads. */
export interface ZoneRef {
  path: string;
  label?: string;
  /** A `place`d instance's implicit namespace, not an author-written `zone` block. */
  instance?: boolean;
}

/**
 * The zone a room is GROUPED under: the innermost one its author actually declared.
 *
 * A `place`d instance is a zone (that is how `describe --zone c4` addresses its contents),
 * but it is not a heading anybody wants in a table. Six placed consult rooms produced six
 * one-row groups with six subtotals, and `examples/clinic.arch` shipped a `legend` instead
 * of a `schedule` because of it. So an instance segment is TRANSPARENT here: walk out
 * through them to the nearest written `zone`, and return undefined when there is none —
 * which drops the instance's rooms into the un-zoned tail, where a reader expects rooms
 * nobody grouped.
 *
 * Only the TABLE is affected. `describe().zones` still reports every instance zone with its
 * rolled-up rooms and areas, and `--zone` still filters by them.
 */
function groupingZone(zone: string | undefined, declared: ReadonlyMap<string, ZoneRef>): string | undefined {
  let path = zone;
  while (path !== undefined) {
    if (declared.get(path)?.instance !== true) return path;
    const cut = path.lastIndexOf(".");
    path = cut < 0 ? undefined : path.slice(0, cut);
  }
  return undefined;
}

/**
 * Partition the rooms by their innermost AUTHOR-DECLARED zone (see {@link groupingZone}),
 * in the plan's zone-declaration order, with un-zoned rooms in a final block. Returns null
 * when there is nothing to group (no zones declared, no room inside one, or every zone a
 * `place` instance) — the signal that keeps the ungrouped table byte-identical. Rooms stay
 * in source order within their block. The OUTDOOR SCHEDULE groups its surfaces by this very
 * function ({@link outdoorSchedule}), so the two tables share one rule.
 */
function groupRoomsByZone<T extends { _zone?: string }>(
  rooms: readonly T[],
  zones: readonly ZoneRef[] | undefined,
): { path?: string; name: string; rooms: T[] }[] | null {
  if (!zones || zones.length === 0) return null;
  const declared = new Map(zones.map((z) => [z.path, z]));
  const groupOf = new Map(rooms.map((r) => [r, groupingZone(r._zone, declared)]));
  if (![...groupOf.values()].some((g) => g !== undefined)) return null;
  // One pass buckets the rooms by grouping zone, in source order; the headings then follow the
  // zone-declaration order. Linear in rooms + zones: a filter per zone was zones × rooms.
  const buckets = new Map<string | undefined, T[]>();
  for (const r of rooms) {
    const g = groupOf.get(r);
    const bucket = buckets.get(g);
    if (bucket) bucket.push(r);
    else buckets.set(g, [r]);
  }
  const out: { path?: string; name: string; rooms: T[] }[] = [];
  for (const z of zones) {
    if (z.instance === true) continue; // never its own heading — its rooms sit in an ancestor
    const members = buckets.get(z.path);
    if (members) out.push({ path: z.path, name: writtenLabel(z) ?? z.path, rooms: [...members] });
  }
  // A room whose declared zone is not in `zones` cannot exist (the ledger is filled by the
  // very expansion that stamps membership), so the remainder is exactly the rooms no
  // written `zone` encloses — un-zoned, or inside nothing but instances.
  const loose = buckets.get(undefined);
  if (loose) out.push({ name: "(no zone)", rooms: loose });
  return out;
}

// ---- outdoor schedule data ---------------------------------------------------

/** One OUTDOOR SCHEDULE line (`schedule outdoor`): a ground surface the author named. */
export interface OutdoorScheduleRow {
  /** The surface's resolved id, the handle `describe().outdoor[]` keys off (an auto id when only a label was written). */
  id: string;
  /** The printed name: the surface's `label`, else its written id. */
  name: string;
  /** The `outdoor` kind word. */
  kind: OutdoorKind;
  /** The surface's own area in m², rounded to 2dp: byte-identical to `describe().outdoor[].area_m2`. */
  area_m2: number;
  /** Dotted path of the innermost `zone` the surface was declared in, as {@link ScheduleRow.zone}. */
  zone?: string;
}

/** The whole OUTDOOR SCHEDULE as data: its rows, its zone groups and the total that closes it. */
export interface OutdoorSchedule {
  rows: OutdoorScheduleRow[];
  /**
   * The rows' areas summed and rounded to 2dp, as `describe().totals.outdoor_area_m2` sums its rows. A
   * surface's area is its own (RM-D191), so two that overlap are not unioned. Only the listed surfaces
   * count, and none of it enters a floor area.
   */
  total_m2: number;
  /** Zone groups, as {@link RoomSchedule.groups}: empty unless a listed surface sits in a written zone. */
  groups: ScheduleGroup[];
}

/** A surface the schedule lists: one whose id the author wrote, or that carries a label. An auto id
 *  names nothing a reader wrote, so a surface with only that is left out. `label ""` counts, as it does for
 *  the drawing, which prints that surface's area figure (`src/elements/outdoor.ts`): what the sheet measures,
 *  the schedule lists, by its id. */
const listedOutdoor = (e: { kind: string }): e is ROutdoor =>
  e.kind === "outdoor" && ((e as ROutdoor)._idAuthored === true || (e as ROutdoor).label !== undefined);

/** A sum of rounded rows, rounded again: the figure a reader can add up from the drawn cells. */
const rowSum = (rows: readonly OutdoorScheduleRow[]): number => r2(rows.reduce((s, r) => s + r.area_m2, 0));

/**
 * The work {@link outdoorSchedule} does on a storey, as a step count: a pass over the elements, the
 * rings it measures, and the zone grouping ({@link groupRoomsByZone}): one pass over the zones, and per
 * listed surface its walk out through the zone path's segments plus its bucket. Linear, never zones ×
 * surfaces. `resolve()` charges it to the step meter BEFORE any of it runs, once per storey: one
 * derivation's work. The table is derived again a fixed number of times per storey (the sheet fit's
 * row depth, {@link planTableRows}, and row width, {@link planTableWidth}; the drawing budget;
 * `toScene`; `describe()`), so the work is a constant multiple of the charge, never a larger order.
 */
export function outdoorScheduleSteps(
  elements: readonly { kind: string }[],
  zones: readonly ZoneRef[] | undefined,
): number {
  let listed = 0;
  let vertices = 0;
  let segments = 0;
  for (const e of elements) {
    if (!listedOutdoor(e)) continue;
    listed++;
    vertices += e.poly?.length ?? 4;
    if (e._zone === undefined) continue;
    segments++;
    for (let i = e._zone.indexOf("."); i >= 0; i = e._zone.indexOf(".", i + 1)) segments++;
  }
  return elements.length + vertices + 2 * (zones?.length ?? 0) + 3 * listed + segments;
}

/** Charge {@link outdoorScheduleSteps} to the active step meter (a no-op outside one). */
export function chargeOutdoorSchedule(
  elements: readonly { kind: string }[],
  zones: readonly ZoneRef[] | undefined,
): void {
  chargeSteps(outdoorScheduleSteps(elements, zones));
}

/**
 * The OUTDOOR SCHEDULE: one row per listed surface ({@link listedOutdoor}), grouped by the innermost
 * zone the author wrote, exactly as the ROOM SCHEDULE groups rooms, each group closed by a SUBTOTAL and
 * the table by a TOTAL. Derived, closed-form, from the resolved storey; nothing is inferred from a kind
 * (no parking count, no use).
 */
export function outdoorSchedule(
  elements: readonly { kind: string }[],
  zones: readonly ZoneRef[] | undefined,
): OutdoorSchedule {
  const listed = elements.filter(listedOutdoor);
  const grouped = groupRoomsByZone(listed, zones);
  const ordered = grouped ? grouped.flatMap((g) => g.rooms) : listed;
  const rows: OutdoorScheduleRow[] = ordered.map((o) => ({
    id: o.id,
    name: nameOrId(o),
    kind: o.surface,
    area_m2: roundArea(outdoorAreaMm2(o)),
    ...(o._zone !== undefined ? { zone: o._zone } : {}),
  }));
  const groups: ScheduleGroup[] = [];
  let at = 0;
  for (const g of grouped ?? []) {
    const slice = rows.slice(at, at + g.rooms.length);
    groups.push({
      ...(g.path !== undefined ? { path: g.path } : {}),
      name: g.name,
      count: slice.length,
      subtotal_m2: rowSum(slice),
    });
    at += g.rooms.length;
  }
  return { rows, total_m2: rowSum(rows), groups };
}

// ---- legend data -------------------------------------------------------------

/** One LEGEND line: a drawn swatch plus what it means. */
export interface LegendEntry {
  /** `material` draws the wall hatch pattern; `fixture` draws the fixture plan symbol;
   *  `demolished` draws a dashed wall outline (a `status demolish` wall, as the plan draws it);
   *  `new` a solid swatch in the wall pen (a `status new` wall, as the plan draws it);
   *  `load_bearing` the core band of a wall annotated `load_bearing` (RM9.63), as the plan draws it;
   *  `opening` draws a window kind's or a `glazed_sliding` door's own symbol;
   *  `route` draws a shown route kind's line, as the plan draws it (RM9.79);
   *  `boards` draws a `floor boards` field's seams, as the plan lays them;
   *  `zone` a flat swatch in the colour a `zone … fill` paints its ground surfaces (RM9.80b). */
  kind:
    | "material"
    | "fixture"
    | "demolished"
    | "new"
    | "opening"
    | "route"
    | "boards"
    | "roof_window"
    | "load_bearing"
    | "zone";
  /** Stable identity within its {@link LegendEntry.kind} (the hatch pattern id, the fixture category, `demolish`,
   *  `new`, the kind word, or the zone's dotted path, which can spell any of the others). */
  key: string;
  /** The printed name. */
  name: string;
  /** The hatch to fill the swatch with (`material` entries only). */
  hatch?: HatchSpec;
  /** The board field whose seams fill the swatch (`boards` entries only). */
  boards?: BoardsLegendField;
  /** The fixture category whose glyph fills the swatch (`fixture` entries only). */
  category?: string;
  /** The window kind whose symbol fills the swatch; absent on the door's row (`opening` entries). */
  windowKind?: WindowKind;
  /** The route kind whose line fills the swatch (`route` entries only). */
  routeKind?: RouteKind;
  /** The colour that fills the swatch, `#rrggbb` (`zone` entries only). */
  fill?: string;
  /**
   * The pen a `demolished`, `new` or `load_bearing` swatch is drawn in, when the walls are drawn in a pen other than
   * the drawing's (`style wall { stroke }`), so the swatch is the wall as drawn. Absent, the
   * theme's `wallStroke`.
   */
  pen?: string;
}

/** A board row's printed name: `boards 240x7000, joint 1, along y`, the joint left out at 0. */
function boardsName(b: BoardsLegendField, text: SheetText): string {
  const { width, joint, angle } = b.field;
  const mm = (n: number) => text.num(fmt2(n));
  let s = `${text.word(BOARDS_MATERIAL)} ${mm(width)}x${mm(b.length)}`;
  if (joint !== 0) s += `, joint ${mm(joint)}`;
  s += `, along ${angle === 0 ? "x" : angle === 90 ? "y" : `${text.num(fmt2(angle))}°`}`;
  return s;
}

/** A hatch spec's printed name: the material, qualified only when it is not the default
 *  scale/angle or is a floor's (so two specs of one material never collapse to the same label). */
function hatchName(h: HatchSpec, text: SheetText, fmt = fmt2): string {
  let s = text.word(h.material);
  if (h.bare) s += ` ${text.word("floor")}`;
  if (h.scale !== 1) s += ` x${text.num(fmt(h.scale))}`;
  if (h.angle !== 0) s += ` @${text.num(fmt(h.angle))}°`;
  return s;
}

/**
 * Derive the legend from what the drawing actually contains:
 *
 * 1. **Materials** — one row per distinct hatch spec in use, in the Scene's own stable
 *    (key-sorted) `hatches` order, so the swatch can reuse the very `<pattern>` the walls
 *    are filled with. A plan with one poché gets one row.
 * 2. **Fixtures** — one row per distinct furniture category present that
 *    {@link fixtureGlyph} draws a dedicated symbol for, in {@link FIXTURE_CATEGORIES}
 *    (catalog) order — NOT source order, so the legend reads as a stable reference list
 *    while the schedule reads as the plan. A category with no symbol draws a plain
 *    labelled rectangle in the plan, which needs no legend row, so it gets none; a plan
 *    with no fixtures at all yields no fixture rows.
 *
 * That last rule is why the filter is `hasFixtureGlyph` and not membership of
 * `FIXTURE_CATEGORIES`. The two used to be the same set — every catalogued category drew a
 * symbol — and they no longer are: a category can be catalogued (a footprint, a wall
 * requirement, lint semantics) with its symbol not written yet. Keying the legend off
 * membership would print a row with an empty swatch beside a piece the drawing renders as a
 * labelled box, which is exactly the "needs no legend row" case this rule already excluded.
 *
 * 3. **Demolition and new work** — one `demolished` row after the materials when the storey
 *    draws a `status demolish` wall (`demolished`), then one `new` row when it draws a
 *    `status new` wall (`newWalls`, card SR7.32), and neither otherwise, so a plan that writes no
 *    status keeps its legend. `hatches` are then the hatched walls' alone: a demolished wall draws
 *    no poché, and a new wall draws the solid wall pen in place of its material's. Then one
 *    `load_bearing` row when the storey draws a wall annotated `load_bearing` (`loadBearing`,
 *    RM9.63), worded as an annotation (`load-bearing (annotation only)`): the row explains the
 *    core band and claims nothing about the wall. A plan that writes no such wall has no such row.
 * 4. **Opening kinds** — one row per window kind present, in {@link WINDOW_KINDS} order, then one
 *    for a `glazed_sliding` door, each with its own symbol: those marks say nothing to a reader
 *    who has no row for them. A plan that writes none has no such row, and the older door kinds
 *    have none, which keeps their legends where they are.
 *
 * 5. **Routes** — one row per route kind the storey draws (a `route` whose kind the plan shows,
 *    RM9.79), in {@link ROUTE_KINDS} order, after the opening rows, each worded by its `sheet text`
 *    key (`route_ped`, `route_veh`, `route_fire`, `route_service`). A plan that shows none has no
 *    such row.
 *
 * 6. **Roof windows** — one `roof_window` row after the routes when the storey draws one (RM9.146),
 *    its swatch the dashed footprint the plan draws. A plan that writes none has no such row.
 *
 * 7. **Zone colours** — last, one `zone` row per zone whose `fill` colours a ground surface on the storey
 *    (`zones`, `src/zone-fill.ts`, RM9.80b), in zone declaration order, named by the zone's own label.
 *    Equal colours or names never merge two zones. A plan that writes no `fill` has no such row.
 *
 * `text` words each row. An opening row with an authored kind is that word alone: German compounds,
 * so a word + ` window` would be wrong, and the row's swatch already shows which it is.
 *
 * `fixtures` is `legend all` (card SR7.34). A plain `legend` lists what the drawing needs
 * explained (1, 3 and 4) and leaves the furniture to its symbols, which read on a plan without a
 * key: its rows are `legend all`'s, in the same order, less the fixture rows. The default, true,
 * keeps a caller that passes nothing on the full list.
 */
export function legendEntries(
  hatches: readonly HatchSpec[],
  furniture: readonly RFurniture[],
  demolished = false,
  openings: readonly { kind: string; windowKind?: string; doorKind?: string; routeKind?: string; _shown?: true }[] = [],
  text: SheetText = PLAIN_SHEET_TEXT,
  newWalls = false,
  fixtures = true,
  boards: readonly BoardsLegendField[] = [],
  loadBearing = false,
  zones: readonly ZoneFillRow[] = [],
): LegendEntry[] {
  const out: LegendEntry[] = [];
  // No two distinct numbers can collapse unless at least one lost digits.
  let rounded = false;
  const short = (n: number) => {
    const s = fmt2(n);
    if (Number(s) !== n) rounded = true;
    return s;
  };
  for (const h of hatches) {
    out.push({ kind: "material", key: hatchId(h), name: hatchName(h, text, short), hatch: h });
  }
  if (rounded && out.length > 1) {
    chargeSteps(out.length);
    // Keep the original key even after expanding the first of three or more matches.
    const first = new Map<string, LegendEntry>();
    for (const row of out) {
      const prior = first.get(row.name);
      if (prior) {
        prior.name = hatchName(prior.hatch!, text, plainDigits);
        row.name = hatchName(row.hatch!, text, plainDigits);
      } else first.set(row.name, row);
    }
  }
  // After the patterns: one row per board size, joint and direction.
  for (const b of boards) {
    const { width, joint, angle } = b.field;
    out.push({
      kind: "boards",
      key: `boards-${width}-${b.length}-${joint}-${angle}`,
      name: boardsName(b, text),
      boards: b,
    });
  }
  if (demolished) out.push({ kind: "demolished", key: "demolish", name: text.word("demolished") });
  if (newWalls) out.push({ kind: "new", key: "new", name: text.word("new") });
  if (loadBearing) out.push({ kind: "load_bearing", key: LOAD_BEARING, name: text.word(LOAD_BEARING) });
  const present = new Set(fixtures ? furniture.map((f) => f.category) : []);
  for (const cat of FIXTURE_CATEGORIES) {
    if (present.has(cat) && hasFixtureGlyph(cat)) {
      out.push({ kind: "fixture", key: cat, name: text.word(cat), category: cat });
    }
  }
  const windows = new Set(openings.map((o) => o.windowKind));
  for (const k of WINDOW_KINDS) {
    if (windows.has(k)) {
      out.push({ kind: "opening", key: k, name: text.has(k) ? text.word(k) : `${k} window`, windowKind: k });
    }
  }
  if (openings.some((o) => o.doorKind === "glazed_sliding")) {
    const name = text.has("glazed_sliding") ? text.word("glazed_sliding") : "glazed_sliding door";
    out.push({ kind: "opening", key: "glazed_sliding", name });
  }
  const routes = new Set(openings.filter((o) => o.kind === "route" && o._shown).map((o) => o.routeKind));
  for (const k of ROUTE_KINDS) {
    const key = ROUTE_STYLES[k].legendKey;
    if (routes.has(k)) out.push({ kind: "route", key, name: text.word(key), routeKind: k });
  }
  if (openings.some((o) => o.kind === "roof_window" && (o as { footprint?: unknown[] }).footprint?.length))
    out.push({ kind: "roof_window", key: "roof_window", name: text.word("roof_window") });
  // Charged for the sheet fit, which derives the rows while the plan resolves.
  if (zones.length > 0) chargeSteps(zones.length);
  for (const z of zones) out.push({ kind: "zone", key: z.path, name: z.name, fill: z.fill });
  return out;
}

/**
 * The rows a `legend` draws, or null for no table. `legend all` draws its table whatever it lists
 * (with no row, its caption alone, as it always has). A plain `legend` with nothing to explain
 * draws no table: a caption over no row explains nothing. `toScene`, the sheet fit
 * ({@link planTableRows}) and the drawing budget all decide it here, so they cannot disagree.
 */
export function drawnLegend<E>(entries: E[], all: boolean): E[] | null {
  return all || entries.length > 0 ? entries : null;
}

// ---- layout ------------------------------------------------------------------

/** One schedule column: its heading, width in mm, and how its cells are aligned. */
export interface TableColumn {
  heading: string;
  w: number;
  align: "start" | "middle" | "end";
}

/** Geometry shared by both tables (a framed, ruled box of uniform rows). */
export interface TableBox {
  x0: number;
  y0: number;
  w: number;
  h: number;
  /** Uniform row height (the caption, headings, every data row and the total row). */
  rowH: number;
  /** Body text size; headings render at 0.8× (matching the title block). */
  fs: number;
  /** Horizontal cell padding. */
  pad: number;
  /** The all-caps caption drawn in the merged first row. */
  caption: string;
}

export interface ScheduleTableBox extends TableBox {
  cols: TableColumn[];
  rows: ScheduleRow[];
  total_m2: number;
  net_total_m2?: number;
  /** Zone groups, in row order; empty for an unzoned plan (which draws the flat table). */
  groups: ScheduleGroup[];
}

export interface LegendTableBox extends TableBox {
  entries: LegendEntry[];
  /** Width of the swatch column; the swatch itself is inset within it. */
  swatchW: number;
}

/** The DOOR & WINDOW SCHEDULE (`schedule openings`): one row per tagged opening. */
export interface OpeningTableBox extends TableBox {
  cols: TableColumn[];
  rows: OpeningRow[];
}

/**
 * The OUTDOOR SCHEDULE (`schedule outdoor`): NAME, KIND and AREA. One block per zone group, each under a
 * merged heading and closed by a SUBTOTAL, or one headless block when the table is not grouped; a TOTAL
 * closes the table. Every cell is already a drawn string.
 */
export interface OutdoorTableBox extends TableBox {
  cols: TableColumn[];
  blocks: { heading?: string; cells: string[][]; subtotal?: string }[];
  total: string;
}

/** The NOTES table (`notes "…"`): a number column and the note text, one drawn line per row. */
export interface NotesTableBox extends TableBox {
  /** Width of the number column (`1.`, `2.`, …). */
  noW: number;
  /** One entry per drawn line: the number on a note's first line (empty on a continuation
   *  line of a note written with `\n`), then the text. */
  lines: { no: string; text: string }[];
}

/** The laid-out sheet tables, plus the box they occupy (what the margins must contain). */
export interface SheetTables {
  schedule: ScheduleTableBox | null;
  /** Present only when the plan wrote `schedule openings`, so an existing layout's object
   *  (and the bytes drawn from it) is unchanged. */
  openings?: OpeningTableBox;
  /** Present only when the plan wrote `schedule outdoor`. */
  outdoor?: OutdoorTableBox;
  /** Same ruled blocks and merged total as the outdoor table, with a count in the last column. */
  fixtures?: OutdoorTableBox;
  legend: LegendTableBox | null;
  /** Present only when the plan wrote `notes`. */
  notes?: NotesTableBox;
  /** Left-most x any table starts at (both share it — they sit in one row). */
  left: number;
  /** Top y of the row (both tables share it). */
  top: number;
  /** Bottom-most y any table reaches. */
  bottom: number;
  /** Right-most x any table reaches. */
  right: number;
}

export interface SheetTablesInput {
  bounds: Bounds;
  refDim: number;
  /** Top of the table row — below the scale bar / title block band. */
  top: number;
  schedule?: RoomSchedule | null;
  legend?: readonly LegendEntry[] | null;
  /** The DOOR & WINDOW SCHEDULE rows when the plan set `schedule openings`. */
  openings?: readonly OpeningRow[] | null;
  /** The OUTDOOR SCHEDULE when the plan set `schedule outdoor`. */
  outdoor?: OutdoorSchedule | null;
  fixtures?: FixtureSchedule;
  /** The plan's `notes`, when it wrote any. */
  notes?: readonly string[] | null;
  /** The plan's `sheet text`, absent for the English. */
  text?: SheetText;
  /**
   * Measure the DOOR & WINDOW SCHEDULE's ROOM(S) column from these instead of from the rows' cells,
   * which are then not read: an upper bound for a fit that probes no opening ({@link planTableWidth}).
   * `toScene()` never passes it, so what is drawn is read from the cells, as it always was.
   */
  roomNames?: RoomCellNames;
}

/** What bounds the ROOM(S) cells without probing an opening: the storey's room names, and whether a
 *  door stands on an exterior wall (only such a door can open onto the outside). */
export interface RoomCellNames {
  names: readonly string[];
  exteriorDoor: boolean;
  /** The cells of the doors on exterior walls, as drawn (`exteriorDoorCells`), when the storey could
   *  pay for them; read in place of every room beside the outside. */
  exteriorCells?: readonly string[];
}

/** Table metrics as fractions of the drawing's reference dimension (see `RenderSizes`). */
export const ROW_H = 0.034;
/** Body font — the title block's, so the two blocks read as one sheet. */
export const FONT = 0.019;
const COL_NO = 0.055;
export const COL_NAME = 0.2;
/**
 * The two value columns are sized to their headings (0.8× the font): `AREA (CENTRELINE, m²)`
 * is 21 characters, `NET AREA (m²)` 13. The labels are the owner's (agent-reach decision 2):
 * one column says it runs to wall centrelines, the other that it is the floor inside them.
 */
const COL_AREA = 0.22;
export const COL_NET = 0.14;
/**
 * The AREA column's width when the table's cell padding was fixed (it was 0.105 before the
 * centreline heading widened it). The padding stays 2% of NO. + NAME + this width, so
 * widening a value column never moves the NO. and NAME cells.
 */
const PAD_AREA_W = 0.105;
/** Index of the ROOM SCHEDULE's first value column (AREA); NET AREA follows it. */
const AREA_COL = 2;
const LEGEND_SWATCH = 0.05;
export const LEGEND_NAME = 0.22;
/** DOOR & WINDOW SCHEDULE columns, every one a FIXED width: authored text (a room's name)
 *  is clipped to its column, never allowed to widen the table — or the page. */
const COL_TAG = 0.055;
const COL_ROOMS = 0.3;
const COL_WIDTH = 0.07;
const COL_TYPE = 0.08;
/** The longest word that column has held: `sliding`. A longer one widens it, below. */
const COL_TYPE_CHARS = 7;
const COL_HAND = 0.06;
/** OUTDOOR SCHEDULE columns, FIXED: an authored name is clipped to NAME, as a room is to ROOM(S). AREA is
 *  sized to its heading as NET AREA is; KIND holds the longest kind word (`COL_KIND`, below). */
const COL_OUT_NAME = 0.2;
const COL_OUT_AREA = 0.14;
/** NOTES: the number column and the text column, both FIXED; a note wraps to the column. */
const NOTES_NO = 0.035;
const NOTES_TEXT = 0.7;

/**
 * How many Latin characters fit a column `colFrac` of the reference dimension wide, at the table
 * font, leaving one font of padding — by the one shared width estimate (`textWidth` is
 * `characters × font × EM_PER_CHAR`; a CJK character takes more of that count, {@link fitEnd}). Both fractions scale with the sheet, so the answer is
 * the same at every paper, scale and theme: it is a fact of the text, which is what lets the
 * resolver's sheet fit and the drawing budget count wrapped NOTES lines with no drawing.
 */
export const charsIn = (colFrac: number): number => Math.max(1, Math.floor((colFrac - FONT) / textWidth("x", FONT)));

/**
 * The DOOR & WINDOW SCHEDULE's TYPE column. Fixed, as every column of that table is, unless a
 * row's word would run into HAND. Those words are the closed kind vocabulary, never authored
 * text, so the table stays bounded, and a table of the older words keeps its width.
 */
function typeColumn(rows: readonly OpeningRow[]): number {
  const longest = rows.reduce((n, r) => Math.max(n, r.type.length), 0);
  return longest <= COL_TYPE_CHARS ? COL_TYPE : wordsColumn(longest);
}

/** The column a word of `chars` characters fills, with one font of padding: {@link charsIn} undone. */
const wordsColumn = (chars: number): number => FONT + chars * textWidth("x", FONT);

/** The LEGEND's name column. An opening or route row's name comes from a closed kind vocabulary,
 *  so it may widen the column, as a long TYPE word does; no other row's does, so a legend with
 *  neither keeps its width. */
function legendNameColumn(entries: readonly LegendEntry[]): number {
  // A board row's name is built from its numbers (bounded by the modelling range), so it widens too.
  const longest = entries.reduce(
    (n, e) =>
      e.kind === "opening" ||
      e.kind === "route" ||
      e.kind === "boards" ||
      e.kind === "roof_window" ||
      e.kind === "load_bearing"
        ? Math.max(n, e.name.length)
        : n,
    0,
  );
  return Math.max(LEGEND_NAME, wordsColumn(longest));
}

/** Measure authored words and expanded hatch labels. A zone path can spell a word key. */
const legendWorded = (e: LegendEntry, text: SheetText): boolean =>
  e.kind !== "zone" &&
  (text.has(e.kind === "demolished" ? "demolished" : e.kind === "material" ? e.hatch!.material : e.key) ||
    (e.kind === "material" && e.name !== hatchName(e.hatch!, text)));

/** Latin characters per NOTES line, and per ROOM(S) cell. */
export const NOTE_LINE_CHARS = charsIn(NOTES_TEXT);
const ROOMS_CELL_CHARS = charsIn(COL_ROOMS);
/** The same for a ROOM SCHEDULE's NAME cell, and for its zone heading, which spans the table. */
const NAME_CHARS = charsIn(COL_NAME);
const ZONE_HEADING_CHARS = charsIn(COL_NO + COL_NAME + COL_AREA + COL_NET);
/** The OUTDOOR SCHEDULE's KIND column holds the longest `outdoor` kind word, so no kind is cut. */
const COL_KIND = wordsColumn(OUTDOOR_KINDS.reduce((n, k) => Math.max(n, k.length), 0));
/** Characters per OUTDOOR SCHEDULE name cell, and per zone heading (which spans the table). */
const OUT_NAME_CHARS = charsIn(COL_OUT_NAME);
const OUT_HEADING_CHARS = charsIn(COL_OUT_NAME + COL_KIND + COL_OUT_AREA);

/**
 * The most wrapped NOTES lines a sheet may carry — about one A0 sheet's height of table.
 * Past it the plan is refused with `E_DRAWING_LIMIT` (`draw-budget.ts`), never drawn: a
 * NOTES table is bounded in width by its column and in height by this, so every coordinate
 * it draws stays a bounded multiple of the drawing's reference dimension. The lines are counted by
 * characters ({@link notesRefused}): notes in Chinese at the cap draw up to about twice as many.
 */
export const MAX_NOTE_LINES = 200;

/** A combining mark: it belongs to the letter before it. The common blocks — Combining
 *  Diacritical Marks and their Extended and Supplement blocks, those for symbols, half marks, and
 *  the parts of a decomposed Hangul syllable or kana ({@link JOINS}). */
const isMark = (c: string): boolean =>
  /[\u0300-\u036f\u1ab0-\u1aff\u1dc0-\u1dff\u20d0-\u20ff\ufe20-\ufe2f]/.test(c) || JOINS.test(c);

/** How far back from the width a cut may look for a better place: a few units, never more. */
const CUT_LOOKBACK = 4;

/**
 * Where to cut `s` near `i` (strictly after `from`). Preferred: the last place in the few units
 * at or before `i` ({@link CUT_LOOKBACK}) where the next piece does not start with a combining
 * mark and no surrogate PAIR is split. Failing that — a long run of marks, say — the cut is made
 * at `i` anyway (a mark split from its letter is better than an unbounded line), except that a
 * real surrogate pair is never split: it moves one unit back, or forward when it cannot go back.
 * A run of LONE low surrogates is no pair, so it is cut like any other text. The result is
 * always in `(from, i + 1]`, so a cut always advances and a piece is never longer than the width
 * (bar the one-unit width that cannot hold a pair).
 */
export const cutAt = (s: string, i: number, from = 0): number => {
  if (i <= from || i >= s.length) return i;
  const splitsPair = (c: number): boolean => /^[\ud800-\udbff][\udc00-\udfff]/.test(s.slice(c - 1, c + 1));
  for (let c = i; c > from && c >= i - CUT_LOOKBACK; c--) if (!isMark(s[c]!) && !splitsPair(c)) return c;
  if (!splitsPair(i)) return i;
  return i - 1 > from ? i - 1 : i + 1;
};

/** `s` cut to the width of `max` Latin characters ({@link fitEnd}), the cut marked with `...` (ASCII,
 *  like every table cell). */
export const clip = (s: string, max: number): string =>
  fitEnd(s, 0, max) >= s.length ? s : `${s.slice(0, cutAt(s, fitEnd(s, 0, max - 3)))}...`;

/** {@link clip}, for the ROOM SCHEDULE, which has never cut a name: only one holding a wide character
 *  is cut, so a sheet in Latin letters keeps its bytes. */
const clipWide = <T extends { name: string }>(row: T, max: number): T =>
  hasWide(row.name) ? { ...row, name: clip(row.name, max) } : row;

/**
 * Walk a note's wrapped lines WITHOUT building them: `line(ranges)` is called once per drawn
 * line with the `[start, end)` ranges of its words in `note` (absent, nothing is collected),
 * and the walk stops as soon as `limit` lines have been counted. A `\n` always breaks; otherwise
 * lines break at spaces (U+0020), runs of spaces collapse, and a word longer than a whole line is
 * cut into pieces the width of `width` Latin characters ({@link fitEnd}, {@link cutAt}: never splitting
 * a surrogate pair, a mark kept with its letter when that costs a few units at most). Returns the
 * count, so a note past the cap costs the cap, not its length (bar the one search for a wide
 * character); it is the count of lines {@link wrapNote} returns.
 */
function scanNote(note: string, width: number, limit: number, line?: (ranges: [number, number][]) => void): number {
  const wide = hasWide(note);
  let count = 0;
  let words: [number, number][] = [];
  // One less than nothing, so each word adds its width and the space before it, the first one free.
  let len = -1;
  const flush = (): boolean => {
    count++;
    line?.(words);
    words = [];
    len = -1;
    return count >= limit;
  };
  let p = 0;
  while (p <= note.length) {
    const nl = note.indexOf("\n", p);
    const end = nl < 0 ? note.length : nl;
    const before = count;
    let i = p;
    while (i < end) {
      if (note.charCodeAt(i) === 0x20) {
        i++;
        continue;
      }
      let we = note.indexOf(" ", i);
      if (we < 0 || we > end) we = end;
      let ws = i;
      i = we;
      for (let fit = fitEnd(note, ws, width, wide); fit < we; fit = fitEnd(note, ws, width, wide)) {
        if (len > 0 && flush()) return count;
        const cut = cutAt(note, Math.max(fit, ws + 1), ws);
        words = [[ws, cut]];
        if (flush()) return count;
        ws = cut;
      }
      if (we === ws) continue;
      const word = 1 + cellCount(note.slice(ws, we), wide);
      if (len > 0 && len + word > width && flush()) return count;
      len += word;
      words.push([ws, we]);
    }
    // Close the paragraph's open line — or draw it empty when it drew nothing at all (an empty
    // note, a blank line between two `\n`). A paragraph whose last word was cut exactly at the
    // width has no open line, and no phantom empty one.
    if ((len > 0 || count === before) && flush()) return count;
    if (nl < 0) break;
    p = nl + 1;
  }
  return count;
}

/** One note word-wrapped to {@link NOTE_LINE_CHARS} (see {@link scanNote}). */
export function wrapNote(note: string, width = NOTE_LINE_CHARS): string[] {
  const out: string[] = [];
  scanNote(note, width, Number.POSITIVE_INFINITY, (ranges) =>
    out.push(ranges.map(([a, b]) => note.slice(a, b)).join(" ")),
  );
  return out;
}
/** Gap between the two tables when both are drawn. */
export const TABLE_GAP = 0.03;

/**
 * How many ROWS each table draws — the schedule's caption, its column headings, one per
 * room and the TOTAL that closes it (plus a heading and a subtotal per zone group); the
 * legend's caption and one per entry.
 *
 * These are the two numbers {@link layoutSheetTables} multiplies by the row height to get
 * a table's drawn height, and the two the **sheet fit rule** must reserve — see
 * {@link tableRowsHeight} and `usablePlanMm` in `src/sheet.ts`. They live here, once,
 * because the fit rule reserving a different number of rows than the layout draws is
 * exactly the bug: a page can otherwise be issued taller than the paper it declares while
 * `sheet.fits` says `true`.
 */
export const scheduleRowCount = (s: RoomSchedule): number => 3 + s.rows.length + 2 * s.groups.length;
export const legendRowCount = (entries: number): number => 1 + entries;
/** The DOOR & WINDOW SCHEDULE: caption, column headings, one row per tagged opening. */
export const openingRowCount = (openings: number): number => 2 + openings;
/** The OUTDOOR SCHEDULE: as the ROOM SCHEDULE, caption, headings, a row per surface, a heading and a
 *  SUBTOTAL per zone group, and the TOTAL. */
export const outdoorRowCount = (s: OutdoorSchedule): number => 3 + s.rows.length + 2 * s.groups.length;
/** Caption, headings, one line per group of pieces and the total. */
const fixtureRowCount = (s: FixtureSchedule): number => 3 + s.rows.length;
/** The NOTES table's drawn lines, per note, as {@link wrapNote} wraps them. */
const noteLines = (notes: readonly string[]): string[][] => notes.map((s) => wrapNote(s));
/**
 * How many wrapped lines the NOTES draw, counted without building a line, and only up to `limit` (one
 * past {@link MAX_NOTE_LINES} by default): a note past the limit costs the limit to count, not its
 * length (bar one search for a wide character).
 */
export function noteLineCount(notes: readonly string[], limit = MAX_NOTE_LINES + 1): number {
  let n = 0;
  for (const s of notes) {
    n += scanNote(s, NOTE_LINE_CHARS, limit - n);
    if (n >= limit) return n;
  }
  return n;
}
/** Only the refusal counts one Latin cell per code point. Preserve word and line breaks.
 *  The sheet still wraps and measures the original text at its drawn width. */
export const notesRefused = (notes: readonly string[]): boolean =>
  noteLineCount(notes.map((s) => s.replaceAll(/[^ \n]/gu, "x"))) > MAX_NOTE_LINES;
/** The NOTES table: caption plus one row per drawn line (counted to one past the cap when refused). */
export const notesRowCount = (notes: readonly string[]): number =>
  1 + noteLineCount(notes, notesRefused(notes) ? undefined : Number.POSITIVE_INFINITY);

/**
 * How deep the table ROW is, for the tables a plan actually opted into: the tallest of
 * them, or `0` when it opted into none (which is what keeps an opted-out plan's margins,
 * and therefore its bytes, unchanged). `extraRows` is the tallest of the DOOR & WINDOW
 * SCHEDULE, OUTDOOR SCHEDULE and NOTES tables (`0` when none is drawn).
 */
export function tableBandRows(
  schedule: RoomSchedule | null,
  legend: readonly LegendEntry[] | null,
  extraRows = 0,
): number {
  return Math.max(schedule ? scheduleRowCount(schedule) : 0, legend ? legendRowCount(legend.length) : 0, extraRows);
}

/** That row count as a height, in the same units as `refDim`. */
export const tableRowsHeight = (refDim: number, rows: number): number => refDim * ROW_H * rows;

/**
 * The margin-table row count a resolved plan will draw, derived from the IR alone.
 *
 * `toScene()` builds the tables it draws from exactly these four inputs; the **sheet fit
 * rule runs in `resolve()`, before any Scene exists**, and needs the same answer. Deriving
 * it once here is what keeps the two from disagreeing — the disagreement being the bug this
 * function was written for, a page taller than its declared paper with `sheet.fits === true`.
 */
export function planTableRows(input: {
  schedule?: "rooms" | undefined;
  legend?: boolean | undefined;
  /** `legend all`: the legend's fixture rows are reserved too, and an empty legend keeps its caption row. */
  legendAll?: boolean | undefined;
  rooms: readonly RRoom[];
  zones?: readonly ZoneRef[] | undefined;
  walls: readonly (BandWall & LegendWall)[];
  furniture: readonly RFurniture[];
  /**
   * The ground surfaces, whose materials add legend rows exactly as a wall's do.
   *
   * Optional and defaulting to none, because that is what keeps every caller that passes
   * none — and every plan with no `outdoor` — reserving the identical number of rows. It is NOT
   * optional in effect: the fit rule reserving fewer rows than the layout draws is the
   * precise bug this whole function exists to prevent (a page issued taller than its
   * declared paper while `sheet.fits` says `true`), and a lawn adds a row.
   */
  outdoor?: readonly ROutdoor[];
  /**
   * `schedule openings`, and the storey's elements it tabulates (only doors and windows are
   * counted). Optional for the same reason `outdoor` is, and as binding: the table is a row
   * of the band, so the fit rule must reserve it.
   */
  openingSchedule?: boolean | undefined;
  /** `schedule outdoor`: its table is a row of the band too, counted from the same `elements`. */
  outdoorSchedule?: boolean | undefined;
  fixtureTable?: FixtureSchedule | undefined;
  elements?: readonly { kind: string; windowKind?: string; doorKind?: string }[];
  /** The plan's `notes`, which draw a table in the same band. */
  notes?: readonly string[] | undefined;
  /** The storey's zone colours, whose zones add legend rows. */
  _zoneFills?: ZoneFills | undefined;
}): number {
  // The schedule's rows, counted without measuring a net area (no walls): the row count never
  // depended on one, and the sheet fit runs in `resolve()`, under no net-area total (U.22).
  const schedule = input.schedule === "rooms" ? roomScheduleFromAreas(input.rooms, input.zones, new Map()) : null;
  const legend = input.legend ? planLegend(input) : null;
  const openings = input.openingSchedule ? openingRowCount(openingCount(input.elements ?? [])) : 0;
  const notes = input.notes && input.notes.length > 0 ? notesRowCount(input.notes) : 0;
  const extra = Math.max(openings, notes, input.fixtureTable ? fixtureRowCount(input.fixtureTable) : 0);
  if (!input.outdoorSchedule) return tableBandRows(schedule, legend, extra);
  const outdoor = outdoorRowCount(outdoorSchedule(input.elements ?? [], input.zones));
  return tableBandRows(schedule, legend, Math.max(extra, outdoor));
}

/** What the legend reads of a wall: its hatch, its `status` and its `load_bearing` annotation. */
type LegendWall = {
  material: string;
  hatchScale: number;
  hatchAngle: number;
  status?: string;
  loadBearing?: true;
};

/**
 * The LEGEND rows a resolved storey draws under `legend` (`legendAll`: `legend all`), from the IR
 * alone, or null when it draws no legend table ({@link drawnLegend}). {@link planTableRows} counts
 * them for the sheet fit, and `finish` asks it whether a `legend` it would add draws anything.
 */
export function planLegend(input: {
  legendAll?: boolean | undefined;
  rooms: readonly RRoom[];
  walls: readonly (BandWall & LegendWall)[];
  furniture: readonly RFurniture[];
  outdoor?: readonly ROutdoor[];
  elements?: readonly { kind: string; windowKind?: string; doorKind?: string; routeKind?: string; _shown?: true }[];
  /** The plan's `sheet text`, which words the rows' names ({@link planTableWidth} reads them). */
  text?: SheetText;
  _zoneFills?: ZoneFills | undefined;
}): LegendEntry[] | null {
  // The storey as drawn (B3b): a `status demolish` wall draws no poché, and adds the legend's
  // `demolished` row; a `status new` one draws the solid wall pen and adds the `new` row
  // (SR7.32) — exactly the inputs `toScene` builds the legend from.
  const standing = input.walls.filter((w) => w.status !== "demolish");
  const hatched = hatchedWalls(standing);
  const all = input.legendAll === true;
  return drawnLegend(
    legendEntries(
      hatchesUsed(hatched, groundMaterialsUsed(input.outdoor ?? []), floorMaterialsUsed(input.rooms)),
      input.furniture,
      standing.length < input.walls.length,
      input.elements,
      input.text ?? PLAIN_SHEET_TEXT,
      hatched.length < standing.length,
      all,
      boardsLegendFields(input.rooms),
      drawsCoreBand(input.walls),
      input._zoneFills?.rows,
    ),
    all,
  );
}

/**
 * How wide the margin-table ROW a resolved storey draws is, at the reference dimension `refDim`:
 * the tables side by side, as {@link layoutSheetTables} lays them out, from its first table's left
 * edge to its last table's right one. `0` when the plan draws none.
 *
 * {@link planTableRows} is how deep the row is; this is how wide, and the sheet fit needs both
 * (`DrawnExtent.tableWidth`, `src/sheet.ts`). The row starts at the drawing's left edge and the
 * page's right margin grows to hold it (`layoutChrome`), so a row wider than the paper leaves it
 * issues a page wider than the paper while `sheet.fits` says `true`, which is the bug this exists
 * for. It is the LAYOUT's own arithmetic, on the inputs `toScene()` hands it, so the two cannot
 * disagree; only the inputs a width never reads are left out. A table's rows add height, never
 * width, except the words a column holds: the DOOR & WINDOW SCHEDULE's TYPE words
 * ({@link openingTypeRows}); the OUTDOOR SCHEDULE's KIND words; the LEGEND's names. The NOTES column
 * is FIXED (each note wraps to it), so one empty note stands for them all and no note is wrapped
 * here. The one column read otherwise is ROOM(S) under the plan's own word for the outside, whose
 * cells name the rooms each opening serves. Only a door on an exterior wall can name the outside,
 * and those doors' cells are read as drawn (`exteriorCells`, from `exteriorDoorCells`, which the
 * caller derives once per storey under its own step allowance). The other cells are bounded from the
 * room names (`roomsColumnBound`), which reads every cell that can hold the word, so it is never
 * narrower than drawn: exact unless a room's name holds the word, or the word holds a slash, a dot
 * or an end space. Without `exteriorCells` (the allowance could not pay) every room is read as one an
 * exterior door may open from, which can only over-report. Every other column is exact.
 */
export function planTableWidth(
  input: Omit<Parameters<typeof planTableRows>[0], "elements"> & {
    elements?: readonly ResolvedElement[];
    text?: SheetText;
    exteriorCells?: readonly string[];
  },
  refDim: number,
): number {
  const text = input.text ?? PLAIN_SHEET_TEXT;
  const t = layoutSheetTables({
    bounds: { minX: 0, minY: 0, maxX: 0, maxY: 0 },
    refDim,
    top: 0,
    schedule: input.schedule === "rooms" ? roomScheduleFromAreas(input.rooms, input.zones, new Map()) : null,
    legend: input.legend ? planLegend({ ...input, text }) : null,
    openings: input.openingSchedule ? openingTypeRows(input.elements ?? []) : null,
    outdoor: input.outdoorSchedule ? outdoorSchedule(input.elements ?? [], input.zones) : null,
    ...(input.fixtureTable ? { fixtures: input.fixtureTable } : {}),
    notes: input.notes && input.notes.length > 0 ? [""] : null,
    text,
    roomNames: {
      names: input.rooms.map((r) => nameOrId(r)),
      exteriorDoor: (input.elements ?? []).some((e) => e.kind === "door" && e.host?.category === "exterior"),
      exteriorCells: input.exteriorCells,
    },
  });
  return t ? t.right - t.left : 0;
}

/** Past this many name pairs a ROOM(S) column's bound is not read cell by cell ({@link roomsColumnBound}). */
const MAX_ROOM_PAIRS = 4096;

/**
 * An upper bound on the ROOM(S) column `layoutSheetTables` draws under the plan's own word for the
 * outside, from the storey's room names and the exterior doors' own cells: no other opening is probed.
 * A cell names the one or two spaces an opening joins, joined by ` / `, the outside first; it holds
 * the word only as a door's outside (a door on an exterior wall), inside a room's name, across the
 * join (a word with a slash or an end space), or across the `...` a clipped cell ends with (a word
 * with a dot). An exterior door's cell is read as drawn when the
 * storey paid for it (`exteriorCells`); otherwise every room is read as one such a door may open
 * from, which over-reports by up to the widest of those cells less the widest drawn. Each cell that
 * can hold the word is measured as `at` measures a drawn one (the same clip), both orders of a pair,
 * so the bound is the column drawn whenever the cells it reads are the cells drawn. Past
 * {@link MAX_ROOM_PAIRS} pairs it is the two widest names joined and clipped instead (a clip never
 * widens a cell by more than its `...`), still never narrower.
 */
function roomsColumnBound(
  b: RoomCellNames,
  outside: string,
  at: (n: number, raw: string) => number,
  plain: number,
  fs: number,
): number {
  let n = plain;
  if (b.exteriorCells) for (const c of b.exteriorCells) n = at(n, c);
  else if (b.exteriorDoor) {
    n = at(n, outside);
    for (const r of b.names) n = at(n, `${outside} / ${r}`);
  }
  const held = /[/.]|^ | $/.test(outside) ? b.names : b.names.filter((r) => r.includes(outside));
  if (held.length * b.names.length > MAX_ROOM_PAIRS) {
    const widest = b.names.reduce((m, r) => Math.max(m, inkWidth(r, fs)), inkWidth(outside, fs));
    return Math.max(n, 2 * widest + inkWidth(" / ...", fs) + fs);
  }
  for (const h of held) {
    n = at(n, h);
    for (const r of b.names) n = at(at(n, `${h} / ${r}`), `${r} / ${h}`);
  }
  return n;
}

/**
 * Lay the tables out side by side in a row starting at `top`: the schedule at the sheet's
 * left edge, the legend to its right. Returns null when neither is requested, which is
 * what keeps an opted-out plan's margins (and therefore its bytes) unchanged.
 */
export function layoutSheetTables(input: SheetTablesInput): SheetTables | null {
  const { bounds: b, refDim, top } = input;
  const sched = input.schedule ?? null;
  const legendRows = input.legend ?? null;
  const openingData = input.openings ?? null;
  const outdoorData = input.outdoor ?? null;
  const notesData = input.notes && input.notes.length > 0 ? input.notes : null;
  if (!sched && !legendRows && !openingData && !outdoorData && !input.fixtures && !notesData) return null;
  const text = input.text ?? PLAIN_SHEET_TEXT;

  const rowH = refDim * ROW_H;
  const fs = refDim * FONT;
  /**
   * `w`, widened to hold each of `keys`, with one font of padding: only ever for a word the plan
   * wrote, so a default table keeps its float operations and its bytes. By the faces' advances, at the
   * body font, because a column of capitals runs wider than the estimate. {@link MAX_SHEET_WORD} bounds it.
   */
  const holds = (w: number, keys: readonly string[]): number =>
    keys.reduce((n, k) => (text.has(k) ? Math.max(n, inkWidth(text.word(k), fs) + fs) : n), w);
  /** The column headed `key`, `frac` of the reference dimension wide, holding its heading and `more`. */
  const col = (key: string, frac: number, align: TableColumn["align"], more: readonly string[] = []): TableColumn => ({
    heading: text.word(key),
    w: holds(refDim * frac, [key, ...more]),
    align,
  });
  /** The last column, widened so a table's merged caption stays inside its frame (authored only). */
  const captionHeld = (cols: TableColumn[], key: string): void => {
    if (!text.has(key)) return;
    const others = cols.slice(0, -1).reduce((s, c) => s + c.w, 0);
    const last = cols[cols.length - 1]!;
    last.w = Math.max(last.w, inkWidth(text.word(key), fs) + fs - others);
  };
  let x = b.minX;
  let bottom = top;
  /** The next table of the row, `rows` deep, with `gap` after it. */
  const placed = (cols: readonly { w: number }[], rows: number, key: string, gap: number, pad?: number): TableBox => {
    const w = cols.reduce((s, c) => s + c.w, 0);
    const h = tableRowsHeight(refDim, rows);
    const box = { x0: x, y0: top, w, h, rowH, fs, pad: pad ?? w * 0.02, caption: text.word(key) };
    x += w + gap;
    bottom = Math.max(bottom, top + h);
    return box;
  };
  const gap = refDim * TABLE_GAP;

  let schedule: ScheduleTableBox | null = null;
  if (sched) {
    const cols: TableColumn[] = [
      col("no", COL_NO, "middle"),
      // The merged SUBTOTAL, TOTAL and zone rows read over NO. and NAME, and clear AREA here.
      col("name", COL_NAME, "start", ["subtotal", "total", "no_zone"]),
      col("area", COL_AREA, "end"),
      col("net_area", COL_NET, "end"),
    ];
    captionHeld(cols, "room_schedule");
    // Rows: caption + column headings + one per room + the TOTAL that closes the table.
    // Each zone group adds two more: its heading and its subtotal (none when unzoned, so
    // the height — and therefore the whole sheet's layout — is unchanged). Counted by
    // `scheduleRowCount`, which the sheet fit rule reserves with.
    schedule = {
      // The padding the three-column table had (2% of NO. + NAME + the old AREA width), in
      // the same float order, so the NO. and NAME cells keep their place (see PAD_AREA_W).
      ...placed(
        cols,
        scheduleRowCount(sched),
        "room_schedule",
        gap,
        (refDim * COL_NO + refDim * COL_NAME + refDim * PAD_AREA_W) * 0.02,
      ),
      cols,
      rows: sched.rows.map((r) => clipWide(r, NAME_CHARS)),
      total_m2: sched.total_m2,
      ...(sched.net_total_m2 !== undefined ? { net_total_m2: sched.net_total_m2 } : {}),
      groups: sched.groups.map((g) => clipWide(g, ZONE_HEADING_CHARS)),
    };
  }

  // The DOOR & WINDOW SCHEDULE sits between the room schedule and the legend: the two
  // schedules read together. Absent → `x` is untouched, so the legend lands where it always did.
  let openings: OpeningTableBox | undefined;
  if (openingData) {
    // The plan's word for the outside is never cut, as a heading is not: a row gains what the word
    // gained on the English, so the room beside it keeps the characters it had, and the column holds
    // the cell. A row that reads no authored word keeps its clip and leaves the column alone.
    const outside = text.word("exterior");
    const gained = Math.max(0, Math.ceil(cellCount(outside)) - PLAIN_SHEET_TEXT.word("exterior").length);
    const cell = (rooms: string): string => clip(rooms, ROOMS_CELL_CHARS + gained * (rooms.split(outside).length - 1));
    const roomCells = openingData.map((r) => cell(r.rooms));
    const at = (n: number, c: string): number =>
      text.has("exterior") && c.includes(outside) ? Math.max(n, inkWidth(c, fs) + fs) : n;
    const plain = holds(refDim * COL_ROOMS, ["rooms"]);
    const roomsW =
      input.roomNames && text.has("exterior")
        ? roomsColumnBound(input.roomNames, outside, (n, raw) => at(n, cell(raw)), plain, fs)
        : roomCells.reduce(at, plain);
    const cols: TableColumn[] = [
      col("tag", COL_TAG, "middle"),
      { heading: text.word("rooms"), w: roomsW, align: "start" },
      col("width", COL_WIDTH, "end"),
      col(
        "type",
        typeColumn(openingData),
        "start",
        openingData.map((r) => r.type),
      ),
      col("hand", COL_HAND, "start", ["left", "right"]),
    ];
    captionHeld(cols, "opening_schedule");
    openings = {
      ...placed(cols, openingRowCount(openingData.length), "opening_schedule", gap),
      cols,
      rows: openingData.map((r, i) => ({
        ...r,
        rooms: roomCells[i]!,
        width: text.num(r.width),
        type: text.word(r.type),
        hand: text.word(r.hand),
      })),
    };
  }

  // The OUTDOOR SCHEDULE follows the other schedules, before the legend. Absent → `x` is untouched.
  let outdoor: OutdoorTableBox | undefined;
  if (outdoorData) {
    const areaCell = cellOf(text);
    const cols: TableColumn[] = [
      // The merged SUBTOTAL, TOTAL and zone rows read over NAME and KIND, as over NO. and NAME.
      col("name", COL_OUT_NAME, "start", ["subtotal", "total", "no_zone"]),
      col(
        "kind",
        COL_KIND,
        "start",
        outdoorData.rows.map((r) => r.kind),
      ),
      col("outdoor_area", COL_OUT_AREA, "end"),
    ];
    captionHeld(cols, "outdoor_schedule");
    const cells = (r: OutdoorScheduleRow): string[] => [
      clip(r.name, OUT_NAME_CHARS),
      text.word(r.kind),
      areaCell(r.area_m2),
    ];
    let at = 0;
    const blocks: OutdoorTableBox["blocks"] =
      outdoorData.groups.length > 0
        ? outdoorData.groups.map((g) => {
            const slice = outdoorData.rows.slice(at, at + g.count);
            at += g.count;
            return {
              heading: g.path === undefined ? text.word("no_zone") : clip(g.name, OUT_HEADING_CHARS),
              cells: slice.map(cells),
              subtotal: areaCell(g.subtotal_m2),
            };
          })
        : [{ cells: outdoorData.rows.map(cells) }];
    outdoor = {
      ...placed(cols, outdoorRowCount(outdoorData), "outdoor_schedule", gap),
      cols,
      blocks,
      total: areaCell(outdoorData.total_m2),
    };
  }

  let fixtures: OutdoorTableBox | undefined;
  if (input.fixtures) {
    const cols = [
      col("fixture_room", COL_NAME, "start", ["total"]),
      col("family", COL_NAME, "start"),
      col("label", COL_NAME, "start"),
      col("count", 0.09, "end"),
    ];
    // As in the room schedule, shorten only the printed cells. Measure the strings actually
    // drawn, including wide glyphs and translated family names. Unknown categories are literal
    // identifiers even if they happen to be a sheet key such as "title" or "total".
    // Clipping checks the whole string for wide characters. Do it once per listed room,
    // even if one long name heads thousands of rows. Keep the ID outside the clipped name.
    const names = new Map<string, string>();
    for (const [id, owner] of input.fixtures.roomNames) {
      const name = plainText(clip(owner.name, NAME_CHARS));
      names.set(id, owner.shared ? `${name} (${clip(id, NAME_CHARS)})` : name);
    }
    const cells = input.fixtures.rows.map((piece) => {
      const { room, family, count } = piece;
      const row = [
        room === undefined ? "-" : (names.get(room) ?? clip(room, NAME_CHARS)),
        FAMILY_OF.has(family) ? text.word(family) : clip(family, NAME_CHARS),
        clip(plainText(writtenLabel(piece) ?? "-"), NAME_CHARS),
        String(count),
      ];
      cols.forEach((c, i) => {
        c.w = Math.max(c.w, inkWidth(row[i]!, fs) + fs);
      });
      return row;
    });
    captionHeld(cols, "fixture_schedule");
    fixtures = {
      ...placed(cols, fixtureRowCount(input.fixtures), "fixture_schedule", gap, fs / 2),
      cols,
      blocks: [{ cells }],
      total: String(input.fixtures.total),
    };
  }

  let legend: LegendTableBox | null = null;
  if (legendRows) {
    // A name with a wide character is held whatever key wrote it: a floor row's second word, `floor`,
    // and a board row's are not the row's own key.
    const swatchW = refDim * LEGEND_SWATCH;
    const nameW = legendRows.reduce(
      (n, e) => (legendWorded(e, text) || hasWide(e.name) ? Math.max(n, inkWidth(e.name, fs) + fs) : n),
      holds(refDim * legendNameColumn(legendRows), ["legend"]),
    );
    legend = {
      ...placed([{ w: swatchW }, { w: nameW }], legendRowCount(legendRows.length), "legend", 0),
      entries: [...legendRows],
      swatchW,
    };
  }

  // NOTES close the row on the right, in a FIXED-width column: each note is word-wrapped to
  // it (`wrapNote`), so authored text adds rows — which the sheet fit and the drawing budget
  // count — and never width. The drawn lines are the notes in source order, numbered.
  let notes: NotesTableBox | undefined;
  if (notesData) {
    // The schedules leave a gap after themselves; the legend does not, so add one after it.
    if (legend) x += gap;
    const lines = noteLines(notesData).flatMap((parts, i) =>
      parts.map((text, k) => ({ no: k === 0 ? `${i + 1}.` : "", text })),
    );
    const noW = refDim * NOTES_NO;
    notes = { ...placed([{ w: noW }, { w: refDim * NOTES_TEXT }], 1 + lines.length, "notes", 0), noW, lines };
  }

  return {
    schedule,
    ...(openings ? { openings } : {}),
    ...(outdoor ? { outdoor } : {}),
    ...(fixtures ? { fixtures } : {}),
    legend,
    ...(notes ? { notes } : {}),
    left: b.minX,
    top,
    bottom,
    right: x,
  };
}

/**
 * Translate the whole laid-out row by `(dx, dy)`, rigidly. The paper layer uses this to
 * re-anchor the tables onto a sheet's margin once the bottom band moves to the sheet's
 * corners (`anchorChromeToSheet`) — a pure move, so every rule and glyph stays in
 * register with its box and no metric is recomputed.
 */
export function translateSheetTables(t: SheetTables, dx: number, dy: number): SheetTables {
  const move = <T extends { x0: number; y0: number }>(box: T): T => ({ ...box, x0: box.x0 + dx, y0: box.y0 + dy });
  return {
    schedule: t.schedule ? move(t.schedule) : null,
    ...(t.openings ? { openings: move(t.openings) } : {}),
    ...(t.outdoor ? { outdoor: move(t.outdoor) } : {}),
    ...(t.fixtures ? { fixtures: move(t.fixtures) } : {}),
    legend: t.legend ? move(t.legend) : null,
    ...(t.notes ? { notes: move(t.notes) } : {}),
    left: t.left + dx,
    top: t.top + dy,
    bottom: t.bottom + dy,
    right: t.right + dx,
  };
}

// ---- lowering to Scene nodes -------------------------------------------------

/** A table cell's text anchor x within `[x0, x0+w]` for the given alignment. */
export function anchorX(x0: number, w: number, pad: number, align: TableColumn["align"]): number {
  if (align === "start") return x0 + pad;
  if (align === "end") return x0 + w - pad;
  return x0 + w / 2;
}

/** Scene-node helpers bound to one table's paint, so both tables draw identically. */
type Drawer = ReturnType<typeof drawer>;
export function drawer(theme: Theme, sizes: RenderSizes, out: SceneNode[]) {
  const ink = theme.annotation;
  const muted = theme.annotationMuted;
  return {
    /** The table frame (a closed loop — one DXF polyline, one SVG polygon), filled when given a `fill`. */
    frame(x0: number, y0: number, w: number, h: number, fill = "none"): void {
      out.push({
        layer: "annotations",
        prim: {
          t: "polygon",
          pts: rectRing({ x: x0, y: y0, w: w, h: h }),
        },
        paint: { fill, stroke: ink, width: sizes.thin },
        lineWeight: "thin",
      });
    },
    rule(a: Point, b: Point, hairline = false): void {
      out.push({
        layer: "annotations",
        prim: { t: "line", a, b },
        paint: { stroke: ink, width: weightWidth(hairline ? "extraThin" : "thin", sizes) },
        lineWeight: hairline ? "extraThin" : "thin",
      });
    },
    text(
      at: Point,
      value: string,
      size: number,
      anchor: "start" | "middle" | "end",
      opts: { weight?: number; muted?: boolean } = {},
    ): void {
      out.push({
        layer: "annotations",
        prim: {
          t: "text",
          at,
          value,
          size,
          anchor,
          baseline: "central",
          ...(opts.weight !== undefined ? { weight: opts.weight } : {}),
        },
        paint: { fill: opts.muted ? muted : ink },
      });
    },
  };
}

/** Weight for a caption / heading / total row (matching the room-name label weight). */
export const BOLD = 600;

/**
 * An area cell: always two decimal places, so the column reads as a column
 * (`12.00`, not `12`). Deterministic — the input is the row's already rounded
 * number, so fixing it to the same 2dp cannot drift (the idiom the in-plan area label
 * uses at 1dp). {@link fmt2} stays the formatter for every *geometric* number here. An
 * omitted net area (see `analyze/net-area.ts`) draws `-`, the table's ASCII "no value"
 * (the DOOR & WINDOW SCHEDULE's HAND column uses the same mark).
 */
export const cellOf =
  (text: SheetText) =>
  (m2: number | undefined): string =>
    m2 === undefined ? "-" : text.num(m2.toFixed(2));

/**
 * Left edge of the schedule's column `i`: `x0` plus the widths up to and including `i`, less
 * column `i`'s own — the float order the table used for its one AREA column when that was the
 * last, kept so the TOTAL and SUBTOTAL cells sit exactly on their column's data cells.
 */
const colLeft = (t: ScheduleTableBox, i: number): number =>
  t.x0 + t.cols.slice(0, i + 1).reduce((s, c) => s + c.w, 0) - t.cols[i]!.w;

type ColumnTable = TableBox & { cols: TableColumn[] };

/** A rule across the table at `y`. */
const across = ({ x0, w }: TableBox, d: Drawer, y: number, hairline = false): void =>
  d.rule(pointAt(x0, y), pointAt(x0 + w, y), hairline);

/** A table begun: its frame, its caption merged across the first row, and the rule under it. */
function opened(t: TableBox, d: Drawer): Drawer {
  const { x0, y0, w, h, rowH, fs, pad } = t;
  d.frame(x0, y0, w, h);
  d.text(pointAt(x0 + pad, y0 + rowH * 0.5), t.caption, fs, "start", { weight: BOLD });
  across(t, d, y0 + rowH);
  return d;
}

/** A schedule's column headings and the rule under them. With `end`, each column but the first has its
 *  rule too, drawn after its heading, from the caption down to `end` of its index. */
function headingNodes(t: ColumnTable, d: Drawer, end?: (i: number) => number): void {
  const { x0, y0, rowH } = t;
  let x = x0;
  t.cols.forEach((c, i) => {
    const at = pointAt(anchorX(x, c.w, t.pad, c.align), y0 + rowH * 1.5);
    d.text(at, c.heading, t.fs * 0.8, c.align, { weight: BOLD, muted: true });
    if (end && i > 0) d.rule(pointAt(x, y0 + rowH), pointAt(x, end(i)), true);
    x += c.w;
  });
  across(t, d, y0 + rowH * 2);
}

/** A data row's cells, one a column, on the centre line `y`. */
function cellNodes(t: ColumnTable, d: Drawer, y: number, cells: readonly string[]): void {
  let x = t.x0;
  t.cols.forEach((c, i) => {
    d.text(pointAt(anchorX(x, c.w, t.pad, c.align), y), cells[i]!, t.fs, c.align);
    x += c.w;
  });
}

/** A room's cells, left to right. */
const roomCells = (r: ScheduleRow, text: SheetText): string[] => [
  r.no,
  r.name,
  cellOf(text)(r.area_m2),
  cellOf(text)(r.net_area_m2),
];

/**
 * A SUBTOTAL or TOTAL row on the centre line `y`: its word spans the NO. + NAME columns, the values
 * sit under AREA and NET AREA.
 */
function totalNodes(
  t: ScheduleTableBox,
  d: Drawer,
  text: SheetText,
  key: string,
  y: number,
  values: readonly (number | undefined)[],
  opts: { weight: number; muted?: boolean } = { weight: BOLD },
): void {
  d.text(pointAt(t.x0 + t.pad, y), text.word(key), t.fs, "start", opts);
  values.forEach((m2, k) => {
    const col = t.cols[AREA_COL + k]!;
    const x = anchorX(colLeft(t, AREA_COL + k), col.w, t.pad, col.align);
    d.text({ x, y }, cellOf(text)(m2), t.fs, col.align, opts);
  });
}

/**
 * The ROOM SCHEDULE table's primitives.
 *
 * Two shapes, one number set. With no zone groups this is the flat table, emitted exactly
 * as it always was (the ungrouped path below is untouched, which is what makes an unzoned
 * plan byte-identical); with groups it delegates to {@link groupedScheduleNodes}, whose
 * merged heading rows need column rules segmented per block rather than run full height.
 */
function scheduleNodes(t: ScheduleTableBox, theme: Theme, sizes: RenderSizes, text: SheetText, out: SceneNode[]): void {
  if (t.groups.length > 0) {
    groupedScheduleNodes(t, theme, sizes, text, out);
    return;
  }
  const d = opened(t, drawer(theme, sizes, out));
  const { y0, h, rowH } = t;

  // Row 0 caption (merged across all columns), row 1 the column headings.
  const rowMid = (i: number): number => y0 + rowH * (i + 0.5);

  // The TOTAL row is the last one; the merged caption row is the first. Column rules run
  // between the two so neither merged cell is cut in half — except the rules bounding the
  // AREA and NET AREA columns, which carry the totals' values and so run to the frame.
  const totalTop = y0 + h - rowH;
  headingNodes(t, d, (i) => (i >= AREA_COL ? y0 + h : totalTop));

  t.rows.forEach((r, i) => {
    cellNodes(t, d, rowMid(2 + i), roomCells(r, text));
    if (i > 0) across(t, d, y0 + rowH * (2 + i), true);
  });

  // TOTAL closes the table: the same numbers as `describe().totals.floor_area_m2` and
  // `.net_floor_area_m2`.
  across(t, d, totalTop);
  totalNodes(t, d, text, "total", totalTop + rowH / 2, [t.total_m2, t.net_total_m2]);
}

/**
 * The ZONE-GROUPED ROOM SCHEDULE: the same table, with each zone's rooms under a
 * merged heading row and closed by a SUBTOTAL row, before the TOTAL that closes the table.
 *
 * The subtotals **partition** the rooms (each room sits under its innermost zone exactly
 * once). Floor shared across wings counts once in the TOTAL.
 * Column rules are drawn per data block rather than full height, so no merged cell (the
 * caption, a group heading, a subtotal label) is ever cut in half.
 */
function groupedScheduleNodes(
  t: ScheduleTableBox,
  theme: Theme,
  sizes: RenderSizes,
  text: SheetText,
  out: SceneNode[],
): void {
  const d = opened(t, drawer(theme, sizes, out));
  const { x0, y0, h, rowH, fs, pad } = t;

  const rowTop = (i: number): number => y0 + rowH * i;
  const rowMid = (i: number): number => y0 + rowH * (i + 0.5);

  // Rows 0/1: the merged caption and the column headings (identical to the flat table).
  headingNodes(t, d);

  // One block per group: heading, its rows, its subtotal.
  let row = 2;
  let firstRow = 0;
  for (const g of t.groups) {
    if (row > 2) across(t, d, rowTop(row));
    const heading = g.path === undefined ? text.word("no_zone") : g.name;
    d.text(pointAt(x0 + pad, rowMid(row)), heading, fs, "start", { weight: BOLD, muted: true });
    row++;

    const dataTop = rowTop(row);
    for (let i = 0; i < g.count; i++) {
      const r = t.rows[firstRow + i]!;
      if (i > 0) across(t, d, rowTop(row), true);
      cellNodes(t, d, rowMid(row), roomCells(r, text));
      row++;
    }
    firstRow += g.count;

    // Column rules span only this block's data rows, so the merged heading/subtotal
    // rows above and below stay whole.
    const dataBottom = rowTop(row);
    let vx = x0;
    t.cols.forEach((c, i) => {
      if (i > 0) d.rule(pointAt(vx, dataTop), pointAt(vx, dataBottom), true);
      vx += c.w;
    });

    across(t, d, dataBottom, true);
    const sums = [g.subtotal_m2, g.net_subtotal_m2];
    totalNodes(t, d, text, "subtotal", rowMid(row), sums, { weight: BOLD, muted: true });
    row++;
  }

  // TOTAL closes the table — the same numbers as `describe().totals.floor_area_m2` and
  // `.net_floor_area_m2`, including floor shared between different groups.
  const totalTop = y0 + h - rowH;
  across(t, d, totalTop);
  totalNodes(t, d, text, "total", totalTop + rowH / 2, [t.total_m2, t.net_total_m2]);
}

/**
 * The themes the elements a legend swatch stands for are drawn in: a `style room { … }` or
 * `style outdoor { … }` block gives rooms or grounds a theme of their own (`scene-build.ts`), and a
 * swatch's tint is read with the very theme its element is painted with.
 */
export interface SwatchThemes {
  room: Theme;
  outdoor: Theme;
}

/**
 * The colour a flat stand-in for the pattern `material` shows instead of the pattern (card RM8.7b),
 * or `undefined` to draw it as before. Read from the element that paints the colour under the
 * pattern, never from a table here: a room's real wash (`floorWash`: under `rendered`, the three
 * floor-only words) or a ground's tint where its kind keeps it (`groundTintUnder`: `sand` and
 * `soil`, under every theme). The legend swatch is drawn on that colour, in every backend. The PDF
 * (`src/export/pdf.ts`) draws every `floor`-pass pattern and every legend swatch as the SVG's own;
 * where it falls back to a flat stand-in (a pattern it cannot read back) it reads this too, and draws
 * no fill for the pattern rather than flattening it to `pocheBase` over the colour.
 */
export function tintUnderPattern(material: string, themes: SwatchThemes): string | undefined {
  return floorWash(themes.room, material) ?? groundTintUnder(themes.outdoor, material);
}

/**
 * The swatch box of the LEGEND's row `i` (0 = the first entry, under the caption): inset inside the
 * swatch column so adjacent rows never touch. Every swatch draws inside it.
 */
export function legendSwatchBox(t: LegendTableBox, i: number): { x: number; y: number; w: number; h: number } {
  const { x0, y0, rowH, pad, swatchW } = t;
  const inset = rowH * 0.2;
  const top = y0 + rowH * (1 + i);
  return { x: x0 + pad, y: top + inset, w: swatchW - pad * 2, h: rowH - inset * 2 };
}

/** The LEGEND table's primitives — each row a real swatch beside its name. */
function legendNodes(
  t: LegendTableBox,
  theme: Theme,
  sizes: RenderSizes,
  out: SceneNode[],
  themes: SwatchThemes,
): void {
  const d = opened(t, drawer(theme, sizes, out));
  const { x0, y0, rowH, fs, pad, swatchW } = t;
  const retagged = (glyph: readonly SceneNode[]): void => {
    pushAll(
      out,
      glyph.map((n) => ({ ...n, layer: "annotations" as const })),
    );
  };

  t.entries.forEach((e, i) => {
    const top = y0 + rowH * (1 + i);
    if (i > 0) across(t, d, top, true);
    const box = legendSwatchBox(t, i);
    const loop: Point[] = rectRing(box);
    if (e.kind === "material" && e.hatch) {
      // Fill with the very pattern the walls use (the id is already in `scene.hatches`,
      // so the SVG `<defs>` carries it and the DXF gets a real HATCH entity).
      const hp = e.hatch;
      // A GROUND pattern's tile is bigger than the swatch, so the swatch re-frames it to show
      // the pattern's own marks (`groundSwatchFrame`); a wall material keeps the drawing's
      // anchoring, byte for byte.
      const frame = groundSwatchFrame(hp, sizes.hatchGap, pointAt(box.x + box.w / 2, box.y + box.h / 2));
      // Under the pattern, the colour its element is drawn on (`tintUnderPattern`): the swatch's
      // frame takes it as its fill and is drawn first, so the swatch stays one loop in a DXF.
      const tint = tintUnderPattern(hp.material, themes);
      if (tint !== undefined) d.frame(box.x, box.y, box.w, box.h, tint);
      out.push({
        layer: "annotations",
        prim: {
          t: "hatch",
          region: [loop],
          material: hp.material,
          scale: hp.scale,
          angle: hp.angle,
          ...(frame ? { origin: frame.origin, zoom: frame.zoom } : {}),
        },
        paint: { fill: `url(#${hatchId(hp)})`, fillRule: "nonzero" },
      });
      if (tint === undefined) d.frame(box.x, box.y, box.w, box.h);
    } else if (e.kind === "boards" && e.boards) {
      // The seams of the pattern a room of this field draws with, re-framed (as a ground swatch is)
      // so a board is centred in the swatch and three boards span it, never magnified: no second
      // pattern is made. The frame's origin `o` and zoom `z` put the field's origin on the centre.
      const f = e.boards.field;
      const z = Math.min(1, box.w / (3 * (f.width + f.joint)));
      out.push({
        layer: "annotations",
        prim: {
          t: "hatch",
          region: [loop],
          material: BOARDS_MATERIAL,
          scale: 1,
          angle: f.angle,
          origin: pointAt(box.x + box.w / 2 - z * f.origin.x, box.y + box.h / 2 - z * f.origin.y),
          ...(z !== 1 ? { zoom: z } : {}),
          boards: f,
        },
        paint: { fill: `url(#${boardsPatternId(f)})`, fillRule: "nonzero" },
      });
      d.frame(box.x, box.y, box.w, box.h);
    } else if (e.kind === "fixture" && e.category) {
      // The real plan symbol, drawn into the swatch box and re-tagged onto the annotation
      // pass — so the legend can never drift from what the drawing actually paints.
      const glyph = fixtureGlyph(e.category, box, theme, sizes);
      if (glyph) retagged(glyph);
      else d.frame(box.x, box.y, box.w, box.h);
    } else if (e.kind === "opening") {
      // As a fixture's: the drawing's own symbol, re-tagged onto the annotation pass.
      const glyph = e.windowKind ? windowSwatch(e.windowKind, box, theme, sizes) : doorSwatch(box, theme, sizes);
      retagged(glyph);
    } else if (e.kind === "route" && e.routeKind) {
      // The route's own line across the swatch, as `route.render` draws a segment: the pen, the
      // dash, and for a kind that carries one an arrowhead, sized down to fit the swatch
      // (`swatchArrow`). On the annotation layer, like the table.
      const y = box.y + box.h / 2;
      const arrow = swatchArrow(sizes, box.w, box.h);
      pushAll(out, routeSegmentNodes(e.routeKind, pointAt(box.x, y), pointAt(box.x + box.w, y), theme, sizes, arrow));
    } else if (e.kind === "roof_window") {
      // The footprint the plan draws (`roof-window.ts`): a thin dashed rectangle in the roof's ink,
      // set in from the swatch's edges.
      const ix = box.w / 4;
      const iy = box.h / 6;
      out.push({
        layer: "annotations",
        prim: {
          t: "polygon",
          pts: [
            pointAt(box.x + ix, box.y + iy),
            pointAt(box.x + box.w - ix, box.y + iy),
            pointAt(box.x + box.w - ix, box.y + box.h - iy),
            pointAt(box.x + ix, box.y + box.h - iy),
          ],
        },
        lineType: "dashed",
        lineWeight: "thin",
        paint: {
          fill: "none",
          stroke: theme.annotationMuted,
          width: weightWidth("thin", sizes),
          dash: dashedPattern(sizes),
        },
      });
    } else if (e.kind === "demolished") {
      // A wall drawn as the plan draws a demolished one: its outline in the wall pen, dashed,
      // with no poché (`toScene`'s second `lowerWallSet` call).
      out.push({
        layer: "annotations",
        prim: { t: "polygon", pts: loop },
        paint: { fill: "none", stroke: e.pen ?? theme.wallStroke, width: sizes.wallStroke },
        lineType: "dashed",
      });
    } else if (e.kind === "load_bearing") {
      // A wall as the plan draws an annotated one: its outline, and the core band along its middle.
      const half = (box.h * CORE_RATIO) / 2;
      const mid = box.y + box.h / 2;
      d.frame(box.x, box.y, box.w, box.h);
      out.push({
        layer: "annotations",
        prim: {
          t: "polygon",
          pts: [
            pointAt(box.x, mid - half),
            pointAt(box.x + box.w, mid - half),
            pointAt(box.x + box.w, mid + half),
            pointAt(box.x, mid + half),
          ],
        },
        paint: { fill: e.pen ?? theme.wallStroke },
      });
    } else if (e.kind === "new") {
      // A wall drawn as the plan draws a new one: filled solid in the wall pen, outlined in it
      // (`lowerWallSet`'s new-work fill); in a DXF, a SOLID HATCH on the annotation layer.
      out.push({
        layer: "annotations",
        prim: { t: "hatch", region: [loop], material: NEW_WORK_FILL.material, scale: 1, angle: 0 },
        paint: { fill: e.pen ?? theme.wallStroke, fillRule: "nonzero" },
      });
      d.frame(box.x, box.y, box.w, box.h);
    } else if (e.kind === "zone") {
      // The colour alone: the pattern over it on the plan has a row of its own.
      d.frame(box.x, box.y, box.w, box.h, e.fill);
    }
    d.text(pointAt(x0 + swatchW + pad, top + rowH * 0.5), e.name, fs, "start");
  });
}

/**
 * The DOOR & WINDOW SCHEDULE's primitives: frame, caption, column headings, then one row per
 * tagged opening. Column rules run from the headings to the frame (no merged row below them).
 * At most `13 + 6 × rows` primitives — the drawing budget's count.
 */
function openingTableNodes(t: OpeningTableBox, theme: Theme, sizes: RenderSizes, out: SceneNode[]): void {
  const d = opened(t, drawer(theme, sizes, out));
  const { y0, h, rowH } = t;
  const rowMid = (i: number): number => y0 + rowH * (i + 0.5);
  headingNodes(t, d, () => y0 + h);
  t.rows.forEach((r, i) => {
    cellNodes(t, d, rowMid(2 + i), [r.tag, r.rooms, r.width, r.type, r.hand]);
    if (i > 0) across(t, d, y0 + rowH * (2 + i), true);
  });
}

/**
 * The outdoor and fixture schedules share a last-column total. Column rules run per block so no
 * merged cell (the caption, a zone heading, a SUBTOTAL or the TOTAL label) is cut; the AREA rule runs on
 * through each SUBTOTAL and the TOTAL, whose values sit under it. At most `15 + 4 × rows + 7 × groups`
 * primitives for outdoor, 18 + 5 per row for fixtures (one extra column and no groups).
 */
function blockTableNodes(
  t: OutdoorTableBox,
  theme: Theme,
  sizes: RenderSizes,
  text: SheetText,
  out: SceneNode[],
): void {
  const d = opened(t, drawer(theme, sizes, out));
  const { x0, y0, h, rowH, fs, pad } = t;
  const rowTop = (i: number): number => y0 + rowH * i;
  const rowMid = (i: number): number => y0 + rowH * (i + 0.5);
  const lefts: number[] = [];
  let cx = x0;
  for (const c of t.cols) {
    lefts.push(cx);
    d.text(pointAt(anchorX(cx, c.w, pad, c.align), rowMid(1)), c.heading, fs * 0.8, c.align, {
      weight: BOLD,
      muted: true,
    });
    cx += c.w;
  }
  for (let i = 1; i < lefts.length; i++) d.rule(pointAt(lefts[i]!, rowTop(1)), pointAt(lefts[i]!, rowTop(2)), true);
  across(t, d, rowTop(2));

  const areaCol = t.cols.length - 1;
  const area = t.cols[areaCol]!;
  const areaX = anchorX(lefts[areaCol]!, area.w, pad, area.align);
  let row = 2;
  t.blocks.forEach((b, bi) => {
    if (bi > 0) across(t, d, rowTop(row));
    if (b.heading !== undefined) {
      d.text(pointAt(x0 + pad, rowMid(row)), b.heading, fs, "start", { weight: BOLD, muted: true });
      row++;
    }
    const dataTop = rowTop(row);
    b.cells.forEach((cells, i) => {
      if (i > 0) across(t, d, rowTop(row), true);
      cellNodes(t, d, rowMid(row), cells);
      row++;
    });
    const dataBottom = rowTop(row);
    if (b.cells.length > 0) {
      for (let i = 1; i < areaCol; i++) d.rule(pointAt(lefts[i]!, dataTop), pointAt(lefts[i]!, dataBottom), true);
      const areaBottom = b.subtotal !== undefined ? rowTop(row + 1) : dataBottom;
      d.rule(pointAt(lefts[areaCol]!, dataTop), pointAt(lefts[areaCol]!, areaBottom), true);
    }
    if (b.subtotal !== undefined) {
      across(t, d, dataBottom, true);
      d.text(pointAt(x0 + pad, rowMid(row)), text.word("subtotal"), fs, "start", { weight: BOLD, muted: true });
      d.text(pointAt(areaX, rowMid(row)), b.subtotal, fs, area.align, { weight: BOLD, muted: true });
      row++;
    }
  });

  // TOTAL closes the table: the label over NAME and KIND, the sum under AREA.
  const totalTop = y0 + h - rowH;
  across(t, d, totalTop);
  d.rule(pointAt(lefts[areaCol]!, totalTop), pointAt(lefts[areaCol]!, y0 + h), true);
  d.text(pointAt(x0 + pad, totalTop + rowH / 2), text.word("total"), fs, "start", { weight: BOLD });
  d.text(pointAt(areaX, totalTop + rowH / 2), t.total, fs, area.align, { weight: BOLD });
}

/** The NOTES table's primitives: frame, caption, a rule, then each line's number and text.
 *  At most `3 + 2 × lines`. */
function notesNodes(t: NotesTableBox, theme: Theme, sizes: RenderSizes, out: SceneNode[]): void {
  const d = opened(t, drawer(theme, sizes, out));
  const { x0, y0, rowH, fs, pad, noW } = t;
  t.lines.forEach((l, i) => {
    const y = y0 + rowH * (1.5 + i);
    if (l.no !== "") d.text(pointAt(x0 + noW - pad, y), l.no, fs, "end");
    d.text(pointAt(x0 + noW, y), l.text, fs, "start");
  });
}

/**
 * Lower the laid-out tables to Scene primitives on the `annotations` pass (the last pass,
 * so a table always reads on top). Every backend that walks `RENDER_PASSES` gets them for
 * free; nothing is emitted when no table is present. Emitted left to right, as laid out.
 */
export function sheetTableNodes(
  t: SheetTables,
  theme: Theme,
  sizes: RenderSizes,
  text: SheetText = PLAIN_SHEET_TEXT,
  swatchThemes: SwatchThemes = { room: theme, outdoor: theme },
): SceneNode[] {
  const out: SceneNode[] = [];
  if (t.schedule) scheduleNodes(t.schedule, theme, sizes, text, out);
  if (t.openings) openingTableNodes(t.openings, theme, sizes, out);
  if (t.outdoor) blockTableNodes(t.outdoor, theme, sizes, text, out);
  if (t.fixtures) blockTableNodes(t.fixtures, theme, sizes, text, out);
  if (t.legend) legendNodes(t.legend, theme, sizes, out, swatchThemes);
  if (t.notes) notesNodes(t.notes, theme, sizes, out);
  return out;
}
