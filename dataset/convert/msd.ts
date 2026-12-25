/**
 * Swiss Dwellings geometry table → ArchLang source (RM9.29).
 *
 * Reads the vector table the Swiss Dwellings family of datasets ships (one row per entity: an
 * `entity_type`, an `entity_subtype`, and a WKT polygon in metres, y up) and writes one `.arch`
 * plan per floor: `room … polygon` on wall centrelines, one `wall` per centreline run, and each
 * door or window hosted `at (x,y) … wall <id>`. It is a CONVERSION, not a survey.
 *
 * What is counted and what is not. A row or entity that is dropped, moved, re-shaped or written
 * as something else is counted by name in the result's `issues` and `left_out`. The changes
 * that apply to every floor because they ARE the conversion are not counted: the unit change,
 * the move to centrelines, ring cleaning, the 3 mm snap, thickness to 10 mm, short or unsteady
 * pieces of an edge taking their neighbours' reading, joined wall runs, and where an opening is
 * placed. `dataset/convert/README.md` lists every one.
 *
 * How a room becomes a centreline polygon: the source draws each room as its clear floor, so two
 * rooms either side of a wall are a wall's thickness apart. Each edge is cut wherever what it
 * faces changes (another room begins, a wall ends or changes thickness), and each piece is pushed
 * out to the middle of what it faces: half the gap to the room across when a wall fills it, else
 * half the wall drawn on it, else nothing. The corners are re-cut from the moved pieces, and
 * near-equal coordinates are snapped together so both rooms share the centreline. Walls are then
 * read back off the finished rings, piece by piece, and a wall polygon no room edge runs along is
 * added from its own outline.
 *
 * Pure: no I/O, no clock, no randomness; the same rows give the same text. Every loop over the
 * geometry is charged to a work meter BEFORE it runs, and a floor that would exceed
 * {@link MAX_WORK} is skipped by name. Imports nothing but its own helpers, so the core gains no
 * dependency.
 */

import {
  type Pt,
  type Ring,
  add,
  area2,
  circumcentre,
  cleanRing,
  cross,
  dist,
  distPointSeg,
  dot,
  isSimple,
  lerp,
  lineHitsSeg,
  lineInsideRing,
  lineLine,
  median,
  mergeIntervals,
  mul,
  orient,
  outward,
  pointInRing,
  ringArea,
  ringDistance,
  sub,
  unit,
} from "./geom.js";
import {
  MAX_PLAN_ENTITIES,
  MAX_PLAN_POLYGONS,
  MAX_PLAN_VERTICES,
  type SourceInfo,
  type SourceRow,
  readWkt,
  safeName,
  sourceHeader,
} from "./table.js";

export * from "./table.js";

/** Bumped whenever the emitted text can change for the same rows. */
export const CONVERTER_VERSION = "msd-arch/3";

// ---------------------------------------------------------------------------
// Tolerances, all in millimetres. Counts and lengths only: never time.
// ---------------------------------------------------------------------------

/** Two room faces nearer than this are one edge: no wall between them. */
const TOUCH_MM = 5;
/** The widest gap between two room faces still read as one wall. */
const MAX_WALL_MM = 1000;
/** A gap with no wall drawn in it is closed up only when it is at most this wide. */
const MAX_BARE_GAP_MM = 100;
/** Coordinates nearer than this on one axis become the same coordinate. */
const SNAP_MM = 3;
/** A wall whose near face is at most this far off a room's edge is still the wall on that edge. */
const FACE_GAP_MM = 25;
/** A wall thinner than this after measuring is treated as no wall. */
const MIN_WALL_MM = 30;
/** An edge is never cut into a piece shorter than this. */
const MIN_PIECE_MM = 20;
/**
 * A stretch of an edge at most this long is not measured on its own: it takes the value of the
 * stretches either side. Where two walls meet, what a line across the edge passes through says
 * nothing about the wall along the edge.
 */
const MIN_STRETCH_MM = 150;
/** A room smaller than this is a sliver of bad data. */
const MIN_ROOM_M2 = 0.05;
/** An opening narrower than this is dropped. */
const MIN_OPENING_MM = 300;
/** How far past a wall face an opening's centre may sit and still belong to that wall. */
const OPENING_REACH_MM = 100;
/** The areas' top-left corner sits this far in from the origin, so wall faces stay positive. */
const ORIGIN_MARGIN_MM = 1000;
/** The largest plan extent accepted (2 km): beyond it the units are not metres. */
const MAX_EXTENT_MM = 2_000_000;
/**
 * The most work one floor may cost, in charged steps (one step is one vertex or edge looked at
 * by one loop). The largest regular floor the entity cap admits (992 rooms, 4,962 rows) costs
 * 102 million; a floor built to be slow reaches the limit and is skipped as `work_limit`.
 */
export const MAX_WORK = 300_000_000;
/** Fractions along a chord where its wall is measured. */
const SAMPLES = [0.1, 0.3, 0.5, 0.7, 0.9];
/** An arc is recovered from at least this many consecutive chords. */
const ARC_MIN_CHORDS = 4;
/** The largest turn between two chords of one arc, in radians (20°: a regular polygon of up to 17 sides stays a polygon). */
const ARC_MAX_TURN = (20 * Math.PI) / 180;
/** The smallest turn that still counts as curving (0.5°). */
const ARC_MIN_TURN = (0.5 * Math.PI) / 180;
/** Chords of one arc differ in length by at most this factor. */
const ARC_CHORD_RATIO = 3;
/**
 * The largest radius written as `arc`. Past it the compiler's own tessellation of a room's arc
 * stands more than its 100 mm allowance off the curve (`E_ROOM_ARC_SAG`), so the chords stay.
 * The compiler's `ROOM_ARC_FULL_STEP_RADIUS_MM`; a test keeps the two equal.
 */
export const ARC_MAX_RADIUS_MM = 46_705;
/** One emitted arc sweeps at most this much, so `major` is never needed (170°). */
const ARC_MAX_SWEEP = (170 * Math.PI) / 180;

// ---------------------------------------------------------------------------
// Subtype mapping
// ---------------------------------------------------------------------------

type AreaKind = "room" | "outdoor" | "structure";
interface AreaMap {
  kind: AreaKind;
  label: string;
  uses?: string;
  /** The `outdoor` surface kind. */
  surface?: string;
}

/**
 * What each source area becomes. A subtype missing from this table is still a room, labelled
 * with its own name and carrying no `uses` (counted as `unmapped_subtype`), so an unfamiliar
 * table loses no floor area. `structure` areas (shafts, voids) shape the walls around them and
 * are otherwise left out: they are not rooms.
 */
export const AREA_MAP: Readonly<Record<string, AreaMap>> = Object.freeze({
  ROOM: { kind: "room", label: "Room" },
  BEDROOM: { kind: "room", label: "Bedroom", uses: "bedroom" },
  LIVING_ROOM: { kind: "room", label: "Living room", uses: "living" },
  LIVINGROOM: { kind: "room", label: "Living room", uses: "living" },
  LIVING_DINING: { kind: "room", label: "Living and dining", uses: "living dining" },
  KITCHEN: { kind: "room", label: "Kitchen", uses: "kitchen" },
  KITCHEN_DINING: { kind: "room", label: "Kitchen and dining", uses: "kitchen dining" },
  DINING: { kind: "room", label: "Dining", uses: "dining" },
  BATHROOM: { kind: "room", label: "Bathroom", uses: "bath" },
  CORRIDOR: { kind: "room", label: "Corridor", uses: "hall" },
  CORRIDORS_AND_HALLS: { kind: "room", label: "Corridor", uses: "hall" },
  STOREROOM: { kind: "room", label: "Storeroom", uses: "storage" },
  STAIRCASE: { kind: "room", label: "Staircase", uses: "circulation" },
  STAIRS: { kind: "room", label: "Staircase", uses: "circulation" },
  WINTERGARTEN: { kind: "room", label: "Winter garden" },
  BALCONY: { kind: "outdoor", label: "Balcony", surface: "balcony" },
  LOGGIA: { kind: "outdoor", label: "Loggia", surface: "balcony" },
  TERRACE: { kind: "outdoor", label: "Terrace", surface: "balcony" },
  PATIO: { kind: "outdoor", label: "Patio", surface: "patio" },
  GARDEN: { kind: "outdoor", label: "Garden", surface: "lawn" },
  SHAFT: { kind: "structure", label: "Shaft" },
  TRANSPORT_SHAFT: { kind: "structure", label: "Shaft" },
  ELEVATOR: { kind: "structure", label: "Elevator" },
  VOID: { kind: "structure", label: "Void" },
  OUTDOOR_VOID: { kind: "structure", label: "Void" },
  LIGHTWELL: { kind: "structure", label: "Lightwell" },
  AIR: { kind: "structure", label: "Air" },
  STRUCTURE: { kind: "structure", label: "Structure" },
});

const DOOR_SUBTYPES = new Set(["DOOR", "ENTRANCE_DOOR"]);
const WALL_SUBTYPES = new Set(["WALL"]);
const isRoomRow = (row: SourceRow): boolean =>
  row.type === "area" && (AREA_MAP[row.subtype]?.kind ?? "room") === "room";

// ---------------------------------------------------------------------------
// Result
// ---------------------------------------------------------------------------

/** A room row of the table that no room of the output stands for. */
export interface DroppedRoom {
  /** 0-based position among the floor's rows. */
  row: number;
  subtype: string;
  reason: string;
}

/**
 * What the table says about a floor, for comparing with the output.
 *
 * `room_rows`, `door_rows` and `window_rows` are counted from the RAW rows before any geometry
 * is read, so a row the converter cannot use still counts. `rooms`, `door_pairs` and
 * `wall_pairs` cover only the rooms the converter kept: they share its parsing, unit change and
 * ring cleaning, and differ from it in reading adjacency off the clear-floor rings as drawn
 * (`sourceFacts`), never off the centreline rings or the emitted walls.
 */
export interface SourceFacts {
  room_rows: number;
  door_rows: number;
  window_rows: number;
  rooms: { id: string; subtype: string; area_m2: number }[];
  dropped_rooms: DroppedRoom[];
  /** Sorted `a|b` pairs of rooms a door joins; `exterior` stands for no room. */
  door_pairs: string[];
  /** Sorted `a|b` pairs of rooms that face each other across at most one wall. */
  wall_pairs: string[];
}

export interface Conversion {
  id: string;
  /** The plan, or null when the floor was skipped. */
  arch: string | null;
  /** Why the floor was skipped. */
  skipped?: string;
  /** Every counted change the conversion made to the source, by name → count. */
  issues: Record<string, number>;
  /** Source entities that have no counterpart in the output, by name → count. */
  left_out: Record<string, number>;
  source: SourceFacts;
  /** Charged steps this floor cost (see {@link MAX_WORK}). */
  work: number;
}

interface Area {
  id: string;
  subtype: string;
  map: AreaMap;
  /** The clear-floor ring as the source drew it, in page millimetres. */
  net: Ring;
  /** The centreline ring. */
  ring: Ring;
}

/** A source polygon with its holes. */
interface Poly {
  outer: Ring;
  holes: Ring[];
  box: Box;
}

export interface Run {
  a: Pt;
  b: Pt;
  thickness: number;
  category: "exterior" | "partition";
  /**
   * Vertices a straight run passes through between `a` and `b`: corners of the rooms along it
   * that whole millimetres leave a hair off the line (an oblique wall).
   */
  mid?: Pt[];
  /** A curve: one circle from `a` to `b`, written as arcs through `via` (each under a half turn). */
  arc?: { radius: number; cw: boolean; centre: Pt; via: Pt[] };
}

/** One stretch of an edge and the value measured on it. */
interface Stretch {
  s0: number;
  s1: number;
  v: number;
}

const WORK_LIMIT = Symbol("work limit");

// ---------------------------------------------------------------------------
// Conversion
// ---------------------------------------------------------------------------

/**
 * Convert one floor. Never throws on bad rows: it reports them. `source` is copied into the plan.
 * `limits.maxWork` lowers the work limit (a test reaches a small limit quickly); it cannot raise it.
 */
export function convertPlan(
  id: string,
  rows: readonly SourceRow[],
  source: SourceInfo,
  limits: { maxWork?: number } = {},
): Conversion {
  const maxWork = Math.min(MAX_WORK, limits.maxWork ?? MAX_WORK);
  const issues: Record<string, number> = {};
  const leftOut: Record<string, number> = {};
  const facts: SourceFacts = {
    room_rows: 0,
    door_rows: 0,
    window_rows: 0,
    rooms: [],
    dropped_rooms: [],
    door_pairs: [],
    wall_pairs: [],
  };
  const meter = { used: 0 };
  const charge = (n: number): void => {
    meter.used += n;
    if (meter.used > maxWork) throw WORK_LIMIT;
  };
  const skip = (reason: string): Conversion => ({
    id,
    arch: null,
    skipped: reason,
    issues,
    left_out: leftOut,
    source: facts,
    work: meter.used,
  });
  // Counted from the rows as they came, before any geometry is read and before any reason to skip.
  for (const row of rows) {
    if (isRoomRow(row)) facts.room_rows++;
    else if (row.type === "opening" && DOOR_SUBTYPES.has(row.subtype)) facts.door_rows++;
    else if (row.type === "opening" && row.subtype === "WINDOW") facts.window_rows++;
  }
  if (id === "") return skip("no_floor_id");
  if (rows.length > MAX_PLAN_ENTITIES) return skip("too_many_entities");
  try {
    const out = convert(id, rows, source, issues, leftOut, facts, charge);
    return typeof out === "string"
      ? skip(out)
      : { id, arch: out.arch, issues, left_out: leftOut, source: facts, work: meter.used };
  } catch (e) {
    if (e === WORK_LIMIT) return skip("work_limit");
    throw e;
  }
}

/** The body of {@link convertPlan}: the plan text, or the reason the floor is skipped. */
function convert(
  id: string,
  rows: readonly SourceRow[],
  source: SourceInfo,
  issues: Record<string, number>,
  leftOut: Record<string, number>,
  facts: SourceFacts,
  charge: (n: number) => void,
): { arch: string } | string {
  const note = (bag: Record<string, number>, key: string, n = 1): void => {
    bag[key] = (bag[key] ?? 0) + n;
  };

  // 1. Parse every polygon, in source units, against the floor's budget.
  interface Raw {
    index: number;
    row: SourceRow;
    polys: Pt[][][];
  }
  const raw: Raw[] = [];
  const budget = { polygons: MAX_PLAN_POLYGONS, vertices: MAX_PLAN_VERTICES };
  for (let index = 0; index < rows.length; index++) {
    const row = rows[index]!;
    charge(1);
    const read = row.overlong ? ({ error: "geometry_too_long" } as const) : readWkt(row.wkt, budget);
    if ("error" in read) {
      if (read.error === "too_many_polygons" || read.error === "too_many_vertices") return read.error;
      note(issues, read.error);
      if (isRoomRow(row)) facts.dropped_rooms.push({ row: index, subtype: row.subtype, reason: read.error });
      continue;
    }
    raw.push({ index, row, polys: read.polys });
  }
  const areaRaw = raw.filter((r) => r.row.type === "area");
  if (areaRaw.length === 0) return "no_areas";

  // 2. Metres, y up → whole millimetres, y down, origin at the areas' top-left corner.
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const r of areaRaw) {
    for (const poly of r.polys) {
      for (const p of poly[0]!) {
        minX = Math.min(minX, p.x);
        maxX = Math.max(maxX, p.x);
        minY = Math.min(minY, p.y);
        maxY = Math.max(maxY, p.y);
      }
    }
  }
  const extent = Math.max(maxX - minX, maxY - minY) * 1000;
  if (!(extent > 0)) return "no_extent";
  if (extent > MAX_EXTENT_MM) return "out_of_range";
  const toPage = (p: Pt): Pt => ({
    x: Math.round((p.x - minX) * 1000) + ORIGIN_MARGIN_MM,
    y: Math.round((maxY - p.y) * 1000) + ORIGIN_MARGIN_MM,
  });
  const pageRing = (pts: Pt[]): Ring => orient(cleanRing(pts.map(toPage)));
  const inReach = (ring: Ring): boolean =>
    ring.every((p) => Math.abs(p.x) <= MAX_EXTENT_MM * 2 && Math.abs(p.y) <= MAX_EXTENT_MM * 2);

  // 3. Areas.
  const areas: Area[] = [];
  let roomN = 0;
  let outdoorN = 0;
  let structN = 0;
  for (const r of areaRaw) {
    if (r.polys.length > 1) note(issues, "multipolygon_split", r.polys.length - 1);
    const known = AREA_MAP[r.row.subtype];
    if (!known) note(issues, "unmapped_subtype");
    const map: AreaMap = known ?? { kind: "room", label: titleCase(r.row.subtype) };
    const drop = (reason: string): void => {
      note(issues, reason);
      if (map.kind === "room") facts.dropped_rooms.push({ row: r.index, subtype: r.row.subtype, reason });
    };
    for (const poly of r.polys) {
      const net = pageRing(poly[0]!);
      charge(net.length * net.length);
      if (net.length >= 4 && !isSimple(net)) {
        drop("self_intersecting_area");
        continue;
      }
      if (net.length < 3 || ringArea(net) / 1e6 < MIN_ROOM_M2) {
        drop("sliver_area");
        continue;
      }
      let area = ringArea(net);
      for (const h of poly.slice(1)) {
        // The language's room ring has no hole: the outline is kept and the loss is counted.
        const hole = pageRing(h);
        note(issues, "hole_dropped");
        note(issues, "hole_dropped_mm2", Math.round(ringArea(hole)));
        area -= ringArea(hole);
      }
      const aid = map.kind === "room" ? `r${++roomN}` : map.kind === "outdoor" ? `o${++outdoorN}` : `s${++structN}`;
      areas.push({ id: aid, subtype: r.row.subtype, map, net, ring: net });
      if (map.kind === "room")
        facts.rooms.push({ id: aid, subtype: r.row.subtype, area_m2: Math.round(area / 1e4) / 100 });
      else if (map.kind === "structure") note(leftOut, `area_${map.label.toLowerCase()}`);
    }
  }
  const rooms = areas.filter((a) => a.map.kind === "room");
  if (rooms.length === 0) return "no_rooms";

  // 4. Separators and openings.
  const wallPolys: Poly[] = [];
  const columns: Ring[] = [];
  interface OpeningSrc {
    door: boolean;
    ring: Ring;
  }
  const openings: OpeningSrc[] = [];
  for (const r of raw) {
    if (r.row.type === "area") continue;
    for (const poly of r.polys) {
      const ring = pageRing(poly[0]!);
      if (ring.length < 3 || !inReach(ring)) {
        note(issues, "sliver_entity");
        continue;
      }
      if (r.row.type === "separator" && WALL_SUBTYPES.has(r.row.subtype)) {
        // A wall drawn as an outline with holes (one ring of wall round a room) is solid only between them.
        const holes = poly
          .slice(1)
          .map(pageRing)
          .filter((h) => h.length >= 3);
        wallPolys.push({ outer: ring, holes, box: bbox(ring) });
      } else if (r.row.type === "separator" && r.row.subtype === "COLUMN") columns.push(ring);
      else if (r.row.type === "opening" && (DOOR_SUBTYPES.has(r.row.subtype) || r.row.subtype === "WINDOW"))
        openings.push({ door: r.row.subtype !== "WINDOW", ring });
      else note(leftOut, `${r.row.type || "untyped"}_${r.row.subtype.toLowerCase() || "unnamed"}`);
    }
  }
  // A wall cut at its openings and a wall drawn through them both read as solid here.
  const solid: Poly[] = [...wallPolys, ...openings.map((o) => ({ outer: o.ring, holes: [], box: bbox(o.ring) }))];

  /** The solid stretch of the line `o + s·n` that holds `s = at`, or null. */
  // The per-point loops below read only what lies near the edge in hand: `focus` picks that out
  // once per edge (one pass over everything), so a point costs what is near it, not the floor.
  let solidPool: Poly[] = solid;
  const reachOf = (pts: readonly Pt[], pad: number): Box => {
    const b = bbox(pts as Ring);
    return { minX: b.minX - pad, maxX: b.maxX + pad, minY: b.minY - pad, maxY: b.maxY + pad };
  };
  const meets = (a: Box, b: Box): boolean =>
    a.minX <= b.maxX && b.minX <= a.maxX && a.minY <= b.maxY && b.minY <= a.maxY;
  const focus = (pts: readonly Pt[]): Box => {
    const reach = reachOf(pts, MAX_WALL_MM * 2);
    charge(solid.length);
    solidPool = solid.filter((poly) => meets(poly.box, reach));
    return reach;
  };
  const solidAt = (o: Pt, n: Pt, at: number, slack = TOUCH_MM): [number, number] | null => {
    const iv: [number, number][] = [];
    charge(solidPool.length);
    for (const poly of solidPool) {
      const b = poly.box;
      // Every stretch that can matter lies within twice a wall's reach of `o`.
      if (o.x < b.minX - MAX_WALL_MM * 2 || o.x > b.maxX + MAX_WALL_MM * 2) continue;
      if (o.y < b.minY - MAX_WALL_MM * 2 || o.y > b.maxY + MAX_WALL_MM * 2) continue;
      charge(poly.outer.length);
      let inside = lineInsideRing(o, n, poly.outer);
      for (const hole of poly.holes) {
        charge(hole.length);
        for (const [h0, h1] of lineInsideRing(o, n, hole)) {
          inside = inside.flatMap(([a, b2]): [number, number][] =>
            h1 <= a || h0 >= b2
              ? [[a, b2]]
              : [...(h0 > a ? [[a, h0] as [number, number]] : []), ...(h1 < b2 ? [[h1, b2] as [number, number]] : [])],
          );
        }
      }
      for (const s of inside) iv.push(s);
    }
    for (const s of mergeIntervals(iv, 2)) {
      if (s[0] <= at + slack && s[1] >= at - TOUCH_MM) return s;
    }
    return null;
  };

  /**
   * Where along the edge p→q what it faces can change: the foot of every nearby vertex, and every
   * place a nearby outline crosses a line drawn `front` millimetres off the edge. `rings` are the
   * outlines to read; `near` and `far` bound the off-edge distance (outward positive) of a vertex.
   */
  const cutsFor = (
    p: Pt,
    q: Pt,
    rings: readonly { ring: Ring; box: Box }[],
    near: number,
    far: number,
    front: readonly number[],
  ): number[] => {
    const l = dist(p, q);
    if (l < MIN_PIECE_MM * 2) return [];
    const u = unit(sub(q, p));
    const out = outward(u);
    const lo = { x: Math.min(p.x, q.x) - MAX_WALL_MM, y: Math.min(p.y, q.y) - MAX_WALL_MM };
    const hi = { x: Math.max(p.x, q.x) + MAX_WALL_MM, y: Math.max(p.y, q.y) + MAX_WALL_MM };
    const found: number[] = [];
    charge(rings.length);
    for (const { ring, box } of rings) {
      if (box.maxX < lo.x || box.minX > hi.x || box.maxY < lo.y || box.minY > hi.y) continue;
      charge(ring.length * (1 + front.length));
      for (let k = 0; k < ring.length; k++) {
        const v = ring[k]!;
        const w = ring[(k + 1) % ring.length]!;
        const d = dot(sub(v, p), out);
        if (d >= near && d <= far) found.push(dot(sub(v, p), u));
        for (const f of front) {
          const s = lineHitsSeg(add(p, mul(out, f)), u, v, w);
          if (s !== null) found.push(s);
        }
      }
    }
    // Cuts nearer than MIN_PIECE_MM are one cut. Which one is chosen walking the edge in ONE
    // direction whichever way this ring runs, so the two rooms at a wall cut it at the same place.
    const flip = q.x < p.x || (q.x === p.x && q.y < p.y);
    const along = (flip ? found.map((s) => l - s) : found).sort((a, b) => a - b);
    const cuts: number[] = [];
    for (const s of along) {
      if (s < MIN_PIECE_MM || s > l - MIN_PIECE_MM) continue;
      if (cuts.length === 0 || s - cuts[cuts.length - 1]! >= MIN_PIECE_MM) cuts.push(s);
    }
    return flip ? cuts.map((s) => l - s).reverse() : cuts;
  };

  /**
   * Measure the edge p→q stretch by stretch. `measure` reads one point and may answer NaN for
   * "this point is inside a wall running along the line of sight" (a junction): such a stretch
   * takes its neighbours' values, half each. Neighbouring stretches that agree are joined.
   */
  const stretches = (p: Pt, q: Pt, cuts: readonly number[], measure: (o: Pt) => number, joinWithin = 1): Stretch[] => {
    const l = dist(p, q);
    const whole = (): Stretch[] => [
      { s0: 0, s1: l, v: median(SAMPLES.map((f) => measure(lerp(p, q, f))).map((v) => (Number.isNaN(v) ? 0 : v))) },
    ];
    if (cuts.length === 0 || l < MIN_STRETCH_MM * 2) return whole();
    const bounds = [0, ...cuts, l];
    const raw2: Stretch[] = [];
    for (let k = 0; k + 1 < bounds.length; k++) {
      const s0 = bounds[k]!;
      const s1 = bounds[k + 1]!;
      if (s1 - s0 <= MIN_STRETCH_MM) {
        raw2.push({ s0, s1, v: Number.NaN });
        continue;
      }
      const vals = [0.2, 0.5, 0.8].map((f) => measure(lerp(p, q, (s0 + (s1 - s0) * f) / l)));
      const mid = median(vals.filter((v) => !Number.isNaN(v)));
      // The same reading along the whole stretch, or it is not a wall running along this edge.
      const steady = vals.every((v) => !Number.isNaN(v) && Math.abs(v - mid) <= Math.max(2, mid * 0.02));
      raw2.push({ s0, s1, v: steady ? mid : Number.NaN });
    }
    if (raw2.every((r) => Number.isNaN(r.v))) return whole();
    const settled: Stretch[] = [];
    for (let k = 0; k < raw2.length; ) {
      if (!Number.isNaN(raw2[k]!.v)) {
        settled.push(raw2[k]!);
        k++;
        continue;
      }
      let j = k;
      while (j < raw2.length && Number.isNaN(raw2[j]!.v)) j++;
      const before = k > 0 ? raw2[k - 1]!.v : Number.NaN;
      const after = j < raw2.length ? raw2[j]!.v : Number.NaN;
      const s0 = raw2[k]!.s0;
      const s1 = raw2[j - 1]!.s1;
      if (Number.isNaN(before) && Number.isNaN(after)) settled.push({ s0, s1, v: 0 });
      else if (Number.isNaN(after)) settled.push({ s0, s1, v: before });
      else if (Number.isNaN(before)) settled.push({ s0, s1, v: after });
      else settled.push({ s0, s1: (s0 + s1) / 2, v: before }, { s0: (s0 + s1) / 2, s1, v: after });
      k = j;
    }
    const joined: Stretch[] = [];
    for (const s of settled) {
      const last = joined[joined.length - 1];
      if (last && Math.abs(last.v - s.v) <= joinWithin) last.s1 = s.s1;
      else joined.push({ ...s });
    }
    return joined;
  };

  // 5. Push each stretch of each edge out to the middle of what it faces.
  const netRings = areas.map((a) => ({ ring: a.net, box: bbox(a.net) }));
  const solidRings = solid.flatMap((s) => [s.outer, ...s.holes].map((ring) => ({ ring, box: bbox(ring) })));
  for (let ai = 0; ai < areas.length; ai++) {
    const a = areas[ai]!;
    const n = a.net.length;
    const others = [...netRings.filter((_, k) => k !== ai), ...solidRings];
    const otherAreas = netRings.filter((_, k) => k !== ai);
    interface Sub {
      a: Pt;
      b: Pt;
      off: number;
      edge: number;
    }
    const subs: Sub[] = [];
    for (let i = 0; i < n; i++) {
      const p = a.net[i]!;
      const q = a.net[(i + 1) % n]!;
      const l = dist(p, q);
      const out = outward(unit(sub(q, p)));
      let bareGap = false;
      let faceGap = false;
      const reach = focus([p, q]);
      charge(otherAreas.length);
      const areaPool = otherAreas.filter((o) => meets(o.box, reach));
      const measure = (o: Pt): number => {
        // Nearest face of another area straight ahead.
        let ahead = Number.POSITIVE_INFINITY;
        charge(areaPool.length);
        for (const { ring, box } of areaPool) {
          if (o.x < box.minX - MAX_WALL_MM || o.x > box.maxX + MAX_WALL_MM) continue;
          if (o.y < box.minY - MAX_WALL_MM || o.y > box.maxY + MAX_WALL_MM) continue;
          charge(ring.length);
          for (let j = 0; j < ring.length; j++) {
            const s = lineHitsSeg(o, out, ring[j]!, ring[(j + 1) % ring.length]!);
            if (s !== null && s > -TOUCH_MM && s < ahead) ahead = Math.max(0, s);
          }
        }
        if (ahead <= TOUCH_MM) return 0;
        // The wall on this edge: drawn from the edge, or from a hair off it.
        const wall = solidAt(o, out, 0, FACE_GAP_MM);
        const wallEnd = wall ? wall[1] : 0;
        const gap = wall && wall[0] > TOUCH_MM ? wall[0] : 0;
        if (wallEnd > MAX_WALL_MM) return Number.NaN; // looking along a wall: a junction
        if (gap > 0 && wallEnd > 0) faceGap = true;
        if (ahead <= MAX_WALL_MM && wallEnd >= ahead - FACE_GAP_MM - TOUCH_MM) return ahead / 2;
        if (wallEnd > 0) return (gap + wallEnd) / 2;
        if (ahead <= MAX_BARE_GAP_MM) {
          bareGap = true;
          return ahead / 2;
        }
        return 0;
      };
      const cuts = cutsFor(p, q, others, -TOUCH_MM, MAX_WALL_MM, [TOUCH_MM + 1, FACE_GAP_MM + TOUCH_MM + 1]);
      for (const s of stretches(p, q, cuts, measure)) {
        subs.push({ a: lerp(p, q, l === 0 ? 0 : s.s0 / l), b: lerp(p, q, l === 0 ? 1 : s.s1 / l), off: s.v, edge: i });
      }
      if (bareGap) note(issues, "bare_gap_closed");
      if (faceGap) note(issues, "face_gap_closed");
    }
    const grown: Ring = [];
    for (let k = 0; k < subs.length; k++) {
      const cur = subs[k]!;
      const prev = subs[(k - 1 + subs.length) % subs.length]!;
      const v = cur.a;
      const d0 = unit(sub(prev.b, prev.a));
      const d1 = unit(sub(cur.b, cur.a));
      if (prev.edge === cur.edge && subs.length > 1 && k > 0) {
        // Two stretches of one edge: step from one offset to the other at the cut.
        grown.push(add(v, mul(outward(d1), prev.off)), add(v, mul(outward(d1), cur.off)));
        continue;
      }
      const p0 = add(prev.a, mul(outward(d0), prev.off));
      const p1 = add(v, mul(outward(d1), cur.off));
      const hit = lineLine(p0, d0, p1, d1);
      const limit = 3 * Math.max(prev.off, cur.off) + 1;
      // A needle-sharp corner would throw the mitre far away: move the vertex by both offsets instead.
      grown.push(
        hit && dist(hit, v) <= limit ? hit : add(v, add(mul(outward(d0), prev.off), mul(outward(d1), cur.off))),
      );
    }
    a.ring = grown.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) }));
  }

  // 6. Snap near-equal coordinates together, so both rooms at a wall share its centreline.
  const snapX = snapper(areas.flatMap((a) => a.ring.map((p) => p.x)));
  const snapY = snapper(areas.flatMap((a) => a.ring.map((p) => p.y)));
  for (const a of areas) {
    const ring = orient(cleanRing(a.ring.map((p) => ({ x: snapX(p.x), y: snapY(p.y) }))));
    charge(ring.length * ring.length);
    if (ring.length >= 3 && isSimple(ring)) a.ring = ring;
    else {
      note(issues, "centreline_failed");
      a.ring = a.net;
    }
  }

  // A corner that lands on another ring's edge becomes a vertex of that edge too. On an oblique
  // wall whole millimetres cannot put it exactly on the line, and two rooms that disagree by a
  // millimetre overlap; sharing the vertex makes the two edges the same edge.
  const corners = areas.map((a) => a.ring);
  const cornerBoxes = corners.map(bbox);
  for (let ai = 0; ai < areas.length; ai++) {
    const ring = corners[ai]!;
    const out: Ring = [];
    for (let i = 0; i < ring.length; i++) {
      const p = ring[i]!;
      const q = ring[(i + 1) % ring.length]!;
      const l = dist(p, q);
      const u = unit(sub(q, p));
      const on: { s: number; v: Pt }[] = [];
      charge(areas.length);
      for (let bi = 0; bi < areas.length; bi++) {
        if (bi === ai) continue;
        const bb = cornerBoxes[bi]!;
        if (Math.max(p.x, q.x) < bb.minX - SNAP_MM || Math.min(p.x, q.x) > bb.maxX + SNAP_MM) continue;
        if (Math.max(p.y, q.y) < bb.minY - SNAP_MM || Math.min(p.y, q.y) > bb.maxY + SNAP_MM) continue;
        charge(corners[bi]!.length);
        for (const v of corners[bi]!) {
          const s = dot(sub(v, p), u);
          const off = cross(sub(q, p), sub(v, p));
          // Exactly on the edge already (an axis-aligned T): nothing to share.
          if (off !== 0 && s > SNAP_MM && s < l - SNAP_MM && Math.abs(off) / l <= SNAP_MM) on.push({ s, v });
        }
      }
      on.sort((a, b) => a.s - b.s);
      out.push(p);
      for (const o of on) {
        if (dist(out[out.length - 1]!, o.v) > 0) out.push(o.v);
      }
    }
    if (out.length !== ring.length) {
      charge(out.length * out.length);
      if (isSimple(out)) areas[ai]!.ring = out;
    }
  }

  // 7. Read the walls back off the finished rings, stretch by stretch.
  const roomBoxes = rooms.map((r) => bbox(r.ring));
  let roomPool: number[] = rooms.map((_, k) => k);
  const focusRooms = (pts: readonly Pt[]): void => {
    const reach = focus(pts);
    charge(rooms.length);
    roomPool = [];
    for (let k = 0; k < rooms.length; k++) if (meets(roomBoxes[k]!, reach)) roomPool.push(k);
  };
  const insideRoom = (p: Pt): boolean => {
    charge(roomPool.length);
    return roomPool.some((k) => {
      const r = rooms[k]!;
      const b = roomBoxes[k]!;
      if (p.x < b.minX || p.x > b.maxX || p.y < b.minY || p.y > b.maxY) return false;
      charge(r.ring.length);
      return pointInRing(p, r.ring);
    });
  };
  /** The wall's thickness across the centreline at `o`; NaN inside a wall that runs across the edge. */
  const thicknessAt = (o: Pt, out: Pt): number => {
    const s = solidAt(o, out, 0);
    const w = s ? s[1] - s[0] : 0;
    if (w > MAX_WALL_MM) return Number.NaN;
    // A wall along this edge is centred on it; anything lopsided is another wall crossing here.
    if (s && Math.abs(s[0] + s[1]) > Math.max(20, w * 0.15)) return Number.NaN;
    return w < MIN_WALL_MM ? 0 : Math.max(50, Math.round(w / 10) * 10);
  };
  const categoryAt = (mid: Pt, out: Pt, thickness: number): Run["category"] => {
    const reach = thickness / 2 + 40;
    return insideRoom(add(mid, mul(out, reach))) && insideRoom(add(mid, mul(out, -reach))) ? "partition" : "exterior";
  };
  const chordThickness = (p: Pt, q: Pt): number => {
    const out = outward(unit(sub(q, p)));
    return median(SAMPLES.map((f) => thicknessAt(lerp(p, q, f), out)).map((v) => (Number.isNaN(v) ? 0 : v)));
  };

  const finalRings = areas.map((a) => ({ ring: a.ring, box: bbox(a.ring) }));
  const straight: Run[] = [];
  const curved: Run[] = [];
  const roomText: string[] = [];
  const outdoorText: string[] = [];
  for (let ai = 0; ai < areas.length; ai++) {
    const a = areas[ai]!;
    const pieces = findArcs(a.ring, charge);
    const n = a.ring.length;
    const others = [...finalRings.filter((_, k) => k !== ai), ...solidRings];
    // Start the listing where no arc is under way, so only the last clause can close the ring.
    const first = pieces.find((pc) => pc.arc === undefined)?.from ?? pieces[0]!.from;
    const order = [...pieces.filter((pc) => pc.from >= first), ...pieces.filter((pc) => pc.from < first)];
    const words: string[] = [pt(a.ring[first]!)];
    let lastCurve = -1;
    for (const pc of order) {
      const from = a.ring[pc.from]!;
      const to = a.ring[pc.to % n]!;
      const closing = pc.to % n === first;
      focusRooms(pc.arc ? a.ring : [from, to]);
      if (pc.arc) {
        words.push(`arc ${pt(to)} radius ${pc.arc.radius} ${pc.arc.cw ? "cw" : "ccw"}`);
        if (a.map.kind === "room" && lastCurve !== pc.arc.curve) note(issues, "arc_recovered");
        const widths: number[] = [];
        for (let k = pc.from; k < pc.to; k++) widths.push(chordThickness(a.ring[k % n]!, a.ring[(k + 1) % n]!));
        const thickness = median(widths);
        const midK = Math.floor((pc.from + pc.to) / 2);
        const m0 = a.ring[midK % n]!;
        const m1 = a.ring[(midK + 1) % n]!;
        const category = categoryAt(lerp(m0, m1, 0.5), outward(unit(sub(m1, m0))), thickness);
        // The parts of one curve (cut so none needs `major`) are one wall, so an opening may sit on a cut.
        const last = curved[curved.length - 1];
        const sameCurve = lastCurve === pc.arc.curve;
        lastCurve = pc.arc.curve;
        if (thickness === 0) continue;
        if (last?.arc && sameCurve && last.b === from && last.thickness === thickness) {
          last.arc.via.push(from);
          last.b = to;
        } else {
          curved.push({ a: from, b: to, thickness, category, arc: { ...pc.arc, via: [] } });
        }
      } else {
        lastCurve = -1;
        const l = dist(from, to);
        const u = unit(sub(to, from));
        const out = outward(u);
        const cuts = cutsFor(from, to, others, -MAX_WALL_MM, MAX_WALL_MM, [MIN_WALL_MM, -MIN_WALL_MM]);
        // A stretch is one thickness AND one kind: the half added to a partition's reading keeps a
        // wall with a room behind it apart from the same wall where the room has ended.
        const parts = stretches(
          from,
          to,
          cuts,
          (o) => {
            const t = thicknessAt(o, out);
            return Number.isNaN(t) || t === 0 || categoryAt(o, out, t) === "exterior" ? t : t + 0.5;
          },
          0.1,
        );
        let start = from;
        for (let k = 0; k < parts.length; k++) {
          const part = parts[k]!;
          const lastPart = k === parts.length - 1;
          const cut = lerp(from, to, l === 0 ? 1 : part.s1 / l);
          const end = lastPart ? to : { x: Math.round(cut.x), y: Math.round(cut.y) };
          if (!lastPart && (dist(end, start) < 1 || dist(end, to) < 1)) continue;
          if (part.v > 0)
            straight.push({
              a: start,
              b: end,
              thickness: Math.floor(part.v),
              category: part.v % 1 === 0 ? "exterior" : "partition",
            });
          start = end;
        }
        if (!closing) {
          words.push(pt(to));
        }
      }
    }
    if (a.map.kind === "room") {
      const uses = a.map.uses ? ` uses ${a.map.uses}` : "";
      roomText.push(`  room id=${a.id} polygon ${words.join(" ")} label "${a.map.label}"${uses}`);
    } else if (a.map.kind === "outdoor") {
      // `outdoor … polygon` takes no arc clause, so a curved edge stays as its chords.
      if (pieces.some((pc) => pc.arc)) note(issues, "outdoor_arc_as_chords");
      const b = bbox(a.ring);
      const isRect = Math.abs(ringArea(a.ring) - (b.maxX - b.minX) * (b.maxY - b.minY)) < 1;
      let surface = a.map.surface ?? "paving";
      if (isRect) {
        outdoorText.push(
          `  outdoor id=${a.id} ${surface} at (${b.minX},${b.minY}) size ${b.maxX - b.minX}x${b.maxY - b.minY} label "${a.map.label}"`,
        );
      } else {
        if (surface === "balcony") {
          // A balcony is rectangle-only in the language: keep the outline, as paving.
          note(issues, "balcony_polygon_as_paving");
          surface = "paving";
        }
        outdoorText.push(`  outdoor id=${a.id} ${surface} polygon ${a.ring.map(pt).join(" ")} label "${a.map.label}"`);
      }
    }
  }

  // 8. A wall polygon no room edge runs along (a spur into a room, a wall out in the open): a
  // plain rectangle is written from its own outline; any other shape is left out by name.
  const onEdges: Run[] = [...straight, ...curved];
  const runBoxes = onEdges.map((r) => {
    const b = bbox(r.arc ? [r.a, r.b, ...r.arc.via] : [r.a, r.b]);
    const pad = r.thickness + 20 + (r.arc ? r.arc.radius : 0);
    return { minX: b.minX - pad, maxX: b.maxX + pad, minY: b.minY - pad, maxY: b.maxY + pad };
  });
  /**
   * Whether a wall already written accounts for the point `v` of a wall polygon's edge running
   * along `u`: the point lies in that wall's own body, or beside it with the wall running the
   * same way. A wall merely passing near (the wall this one butts into) accounts for nothing.
   */
  let runPool: number[] = [];
  const covered = (v: Pt, u: Pt): boolean => {
    charge(runPool.length);
    return runPool.some((k) => {
      const r = onEdges[k]!;
      const b = runBoxes[k]!;
      if (v.x < b.minX || v.x > b.maxX || v.y < b.minY || v.y > b.maxY) return false;
      const d = distToRun(v, r);
      if (d <= r.thickness / 2 + TOUCH_MM) return true;
      if (d > r.thickness * 0.75 + 20) return false;
      const along = r.arc ? outward(unit(sub(v, r.arc.centre))) : unit(sub(r.b, r.a));
      return Math.abs(cross(along, u)) <= 0.3;
    });
  };
  /** Every edge of the polygon, walked along its own length, is accounted for. */
  const polyCovered = (poly: Poly): boolean =>
    [poly.outer, ...poly.holes].every((ring) =>
      ring.every((v, k) => {
        const w = ring[(k + 1) % ring.length]!;
        const len = dist(v, w);
        const u = unit(sub(w, v));
        // One look per 200 mm, at most 16 an edge.
        const looks = Math.max(1, Math.min(16, Math.ceil(len / 200)));
        for (let m = 0; m < looks; m++) {
          if (!covered(lerp(v, w, (m + 0.5) / looks), u)) return false;
        }
        return true;
      }),
    );
  for (const poly of wallPolys) {
    charge(onEdges.length);
    runPool = [];
    for (let k = 0; k < onEdges.length; k++) if (meets(runBoxes[k]!, poly.box)) runPool.push(k);
    if (polyCovered(poly)) continue;
    const r = poly.outer;
    const e0 = r.length === 4 ? dist(r[0]!, r[1]!) : 0;
    const e1 = r.length === 4 ? dist(r[1]!, r[2]!) : 0;
    const thickness = Math.max(50, Math.round(Math.min(e0, e1) / 10) * 10);
    if (poly.holes.length > 0 || r.length !== 4 || ringArea(r) < e0 * e1 * 0.98 || Math.min(e0, e1) < MIN_WALL_MM) {
      note(leftOut, "wall_not_on_room_edge");
      continue;
    }
    // The centreline joins the middles of the two short sides.
    const k = e0 <= e1 ? 0 : 1;
    let a = lerp(r[k]!, r[k + 1]!, 0.5);
    let b = lerp(r[(k + 2) % 4]!, r[(k + 3) % 4]!, 0.5);
    // An end that stops at the face of a wall already written runs on to that wall's centreline.
    const meet = (end: Pt, other: Pt): Pt => {
      const d = unit(sub(end, other));
      charge(straight.length);
      for (const run of straight) {
        if (distPointSeg(end, run.a, run.b) > run.thickness / 2 + TOUCH_MM) continue;
        const hit = lineLine(end, d, run.a, sub(run.b, run.a));
        if (hit && dist(hit, end) <= run.thickness && distPointSeg(hit, run.a, run.b) <= 1) return hit;
      }
      return end;
    };
    [a, b] = [meet(a, b), meet(b, a)];
    a = { x: Math.round(a.x), y: Math.round(a.y) };
    b = { x: Math.round(b.x), y: Math.round(b.y) };
    if (dist(a, b) < MIN_PIECE_MM) {
      note(leftOut, "wall_not_on_room_edge");
      continue;
    }
    note(issues, "wall_off_room_edge_kept");
    focusRooms([a, b]);
    straight.push({ a, b, thickness, category: categoryAt(lerp(a, b, 0.5), outward(unit(sub(b, a))), thickness) });
  }

  const walls: (Run & { id: string; taken: [number, number][] })[] = [
    ...mergeCollinear(straight, charge),
    ...dedupeArcs(curved),
  ].map((w, i) => ({ ...w, id: `w${i + 1}`, taken: [] }));

  // 9. Host each opening on the wall it sits in.
  const openingText: string[] = [];
  for (const o of openings) {
    const c = centroid(o.ring);
    let best: { wall: (typeof walls)[number]; d: number } | null = null;
    charge(walls.length);
    for (const w of walls) {
      const d = distToRun(c, w);
      if (d <= w.thickness / 2 + OPENING_REACH_MM && (best === null || d < best.d)) best = { wall: w, d };
    }
    const what = o.door ? "door" : "window";
    if (best === null) {
      note(issues, `${what}_off_wall`);
      continue;
    }
    const w = best.wall;
    let at: Pt;
    let width: number;
    let from: number;
    let runLength: number;
    if (w.arc) {
      const r = unit(sub(c, w.arc.centre));
      at = add(w.arc.centre, mul(r, w.arc.radius));
      const tangent = { x: -r.y, y: r.x };
      width = spanAlong(o.ring, tangent);
      const a0 = Math.atan2(w.a.y - w.arc.centre.y, w.a.x - w.arc.centre.x);
      const a1 = Math.atan2(at.y - w.arc.centre.y, at.x - w.arc.centre.x);
      const a2 = Math.atan2(w.b.y - w.arc.centre.y, w.b.x - w.arc.centre.x);
      const turn = (x: number): number => ((w.arc?.cw ? x : -x) + Math.PI * 4) % (Math.PI * 2);
      from = turn(a1 - a0) * w.arc.radius;
      runLength = (dist(w.a, w.b) < 1 ? Math.PI * 2 : turn(a2 - a0)) * w.arc.radius;
    } else {
      const u = unit(sub(w.b, w.a));
      width = spanAlong(o.ring, u);
      from = dot(sub(c, w.a), u);
      runLength = dist(w.a, w.b);
      at = alongRun(w, from);
    }
    width = Math.round(width / 10) * 10;
    if (width < MIN_OPENING_MM) {
      note(issues, `${what}_too_narrow`);
      continue;
    }
    if (width > runLength) {
      note(issues, `${what}_wider_than_wall`);
      continue;
    }
    const clamped = Math.min(Math.max(from, width / 2), runLength - width / 2);
    if (Math.abs(clamped - from) > 1) {
      if (w.arc) {
        note(issues, `${what}_off_wall`);
        continue;
      }
      note(issues, `${what}_moved_onto_wall`);
      at = alongRun(w, clamped);
      from = clamped;
    }
    if (w.taken.some(([s, e]) => from - width / 2 < e - 1 && from + width / 2 > s + 1)) {
      note(issues, `${what}_overlaps_another`);
      continue;
    }
    w.taken.push([from - width / 2, from + width / 2]);
    openingText.push(`  ${what} at ${pt({ x: Math.round(at.x), y: Math.round(at.y) })} width ${width} wall ${w.id}`);
  }

  // 10. Columns: the language draws an axis-aligned rectangle and nothing else.
  const columnText: string[] = [];
  for (const ring of columns) {
    const b = bbox(ring);
    const rect = ring.length === 4 && Math.abs(ringArea(ring) - (b.maxX - b.minX) * (b.maxY - b.minY)) < 1;
    if (rect) columnText.push(`  column at (${b.minX},${b.minY}) size ${b.maxX - b.minX}x${b.maxY - b.minY}`);
    else note(leftOut, "column_not_a_rectangle");
  }

  const wallText = walls.map((w) => {
    const dir = w.arc?.cw ? "cw" : "ccw";
    const body = w.arc
      ? `${pt(w.a)} ${[...w.arc.via, w.b].map((v) => `arc ${pt(v)} radius ${w.arc?.radius} ${dir}`).join(" ")}`
      : [w.a, ...(w.mid ?? []), w.b].map(pt).join(" ");
    return `  wall id=${w.id} ${w.category} thickness ${w.thickness} { ${body} }`;
  });

  sourceFacts(areas, openings, facts, charge);
  facts.dropped_rooms.sort((p, q) => p.row - q.row);
  const arch = [
    ...sourceHeader(source, CONVERTER_VERSION),
    `plan "Floor ${safeName(id)}" {`,
    "  units mm",
    ...roomText,
    ...outdoorText,
    ...wallText,
    ...openingText,
    ...columnText,
    "}",
    "",
  ].join("\n");
  return { arch };
}

// ---------------------------------------------------------------------------
// Adjacency read from the source's own clear-floor rings
// ---------------------------------------------------------------------------

/** A door within this distance of a room's clear floor opens onto it. */
const DOOR_TOUCH_MM = 250;
/** Two facing edges must overlap by this much to count as sharing a wall. */
const FACING_OVERLAP_MM = 300;

/**
 * Fill in `door_pairs` and `wall_pairs` from the clear-floor rings as the source drew them. It
 * reads the rooms the conversion kept (same parsing and cleaning) and none of its later steps:
 * not the centreline rings, not the walls, not where an opening was hosted.
 */
function sourceFacts(
  areas: readonly Area[],
  openings: readonly { door: boolean; ring: Ring }[],
  facts: SourceFacts,
  charge: (n: number) => void,
): void {
  const rs = areas.filter((a) => a.map.kind === "room");
  const boxes = rs.map((r) => bbox(r.net));
  const apart = (a: Box, b: Box, gap: number): boolean =>
    a.minX > b.maxX + gap || b.minX > a.maxX + gap || a.minY > b.maxY + gap || b.minY > a.maxY + gap;
  const doorPairs = new Set<string>();
  for (const o of openings) {
    if (!o.door) continue;
    const ob = bbox(o.ring);
    charge(rs.length);
    const near = rs
      .filter((_, k) => !apart(ob, boxes[k]!, DOOR_TOUCH_MM))
      .map((r) => {
        charge(o.ring.length * r.net.length);
        return { id: r.id, d: ringDistance(o.ring, r.net) };
      })
      .filter((x) => x.d <= DOOR_TOUCH_MM)
      .sort((p, q) => p.d - q.d || (p.id < q.id ? -1 : 1));
    if (near.length === 0) continue;
    doorPairs.add(pairKey(near[0]!.id, near.length > 1 ? near[1]!.id : "exterior"));
  }
  const wallPairs = new Set<string>();
  for (let i = 0; i < rs.length; i++) {
    charge(rs.length - i);
    for (let j = i + 1; j < rs.length; j++) {
      if (apart(boxes[i]!, boxes[j]!, MAX_WALL_MM)) continue;
      charge(rs[i]!.net.length * rs[j]!.net.length);
      if (facing(rs[i]!.net, rs[j]!.net)) wallPairs.add(pairKey(rs[i]!.id, rs[j]!.id));
    }
  }
  facts.door_pairs = [...doorPairs].sort();
  facts.wall_pairs = [...wallPairs].sort();
}

/** Two rings have a pair of opposed parallel edges within a wall's width that overlap. */
function facing(r1: Ring, r2: Ring): boolean {
  for (let i = 0; i < r1.length; i++) {
    const a = r1[i]!;
    const b = r1[(i + 1) % r1.length]!;
    const u = unit(sub(b, a));
    const l = dist(a, b);
    for (let j = 0; j < r2.length; j++) {
      const c = r2[j]!;
      const d = r2[(j + 1) % r2.length]!;
      const v = unit(sub(d, c));
      if (dot(u, v) > -0.996) continue; // opposed within 5°
      const off = Math.abs(cross(u, sub(c, a)));
      if (off > MAX_WALL_MM) continue;
      const s0 = dot(sub(c, a), u);
      const s1 = dot(sub(d, a), u);
      const overlap = Math.min(l, Math.max(s0, s1)) - Math.max(0, Math.min(s0, s1));
      if (overlap >= FACING_OVERLAP_MM) return true;
    }
  }
  return false;
}

export const pairKey = (a: string, b: string): string => (a < b ? `${a}|${b}` : `${b}|${a}`);

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const pt = (p: Pt): string => `(${p.x},${p.y})`;

function titleCase(subtype: string): string {
  const words = subtype
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  return words === "" ? "Room" : words[0]!.toUpperCase() + words.slice(1);
}

interface Box {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}
function bbox(ring: Ring): Box {
  const b: Box = {
    minX: Number.POSITIVE_INFINITY,
    maxX: Number.NEGATIVE_INFINITY,
    minY: Number.POSITIVE_INFINITY,
    maxY: Number.NEGATIVE_INFINITY,
  };
  for (const p of ring) {
    b.minX = Math.min(b.minX, p.x);
    b.maxX = Math.max(b.maxX, p.x);
    b.minY = Math.min(b.minY, p.y);
    b.maxY = Math.max(b.maxY, p.y);
  }
  return b;
}

/** Area centroid of a ring (its vertex mean when the ring has no area). */
function centroid(ring: Ring): Pt {
  const a = area2(ring);
  if (Math.abs(a) < 1e-9) {
    const s = ring.reduce((acc, p) => add(acc, p), { x: 0, y: 0 });
    return mul(s, 1 / ring.length);
  }
  let x = 0;
  let y = 0;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i]!;
    const q = ring[(i + 1) % ring.length]!;
    const k = p.x * q.y - q.x * p.y;
    x += (p.x + q.x) * k;
    y += (p.y + q.y) * k;
  }
  return { x: x / (3 * a), y: y / (3 * a) };
}

/** Extent of a ring measured along a unit direction. */
function spanAlong(ring: Ring, u: Pt): number {
  let lo = Number.POSITIVE_INFINITY;
  let hi = Number.NEGATIVE_INFINITY;
  for (const p of ring) {
    const s = dot(p, u);
    lo = Math.min(lo, s);
    hi = Math.max(hi, s);
  }
  return hi - lo;
}

/** The point `s` millimetres along a straight run, measured on a→b and placed on the run's own path. */
function alongRun(w: Run, s: number): Pt {
  const u = unit(sub(w.b, w.a));
  const path = [w.a, ...(w.mid ?? []), w.b];
  for (let i = 0; i + 1 < path.length; i++) {
    const s0 = dot(sub(path[i]!, w.a), u);
    const s1 = dot(sub(path[i + 1]!, w.a), u);
    if (s <= s1 || i + 2 === path.length) return lerp(path[i]!, path[i + 1]!, s1 === s0 ? 0 : (s - s0) / (s1 - s0));
  }
  return w.b;
}

/** Distance from a point to a wall run's centreline (straight or arc). */
function distToRun(p: Pt, w: Run): number {
  if (!w.arc) {
    const path = [w.a, ...(w.mid ?? []), w.b];
    let best = Number.POSITIVE_INFINITY;
    for (let i = 0; i + 1 < path.length; i++) best = Math.min(best, distPointSeg(p, path[i]!, path[i + 1]!));
    return best;
  }
  const c = w.arc.centre;
  const ang = (q: Pt): number => Math.atan2(q.y - c.y, q.x - c.x);
  const turn = (x: number): number => ((w.arc?.cw ? x : -x) + Math.PI * 4) % (Math.PI * 2);
  const within = dist(w.a, w.b) < 1 || turn(ang(p) - ang(w.a)) <= turn(ang(w.b) - ang(w.a));
  return within ? Math.abs(dist(p, c) - w.arc.radius) : Math.min(dist(p, w.a), dist(p, w.b));
}

/**
 * Map each value to its cluster's most common member: values are sorted and a cluster takes
 * every value within {@link SNAP_MM} of its first, so a chain of near values cannot drift.
 */
function snapper(values: number[]): (v: number) => number {
  const count = new Map<number, number>();
  for (const v of values) count.set(v, (count.get(v) ?? 0) + 1);
  const sorted = [...count.keys()].sort((p, q) => p - q);
  const to = new Map<number, number>();
  for (let i = 0; i < sorted.length; ) {
    let j = i;
    let best = sorted[i]!;
    while (j < sorted.length && sorted[j]! - sorted[i]! <= SNAP_MM) {
      if ((count.get(sorted[j]!) ?? 0) > (count.get(best) ?? 0)) best = sorted[j]!;
      j++;
    }
    for (let k = i; k < j; k++) to.set(sorted[k]!, best);
    i = j;
  }
  return (v) => to.get(v) ?? v;
}

interface Piece {
  /** Index of the first vertex; `to` may exceed the ring length (wraps). */
  from: number;
  to: number;
  /** `curve` numbers the circle the arc was cut from: parts of one curve share it. */
  arc?: { radius: number; cw: boolean; centre: Pt; curve: number };
}

/**
 * Split a ring into straight edges and recovered arcs. The source has no arcs: a curved wall is
 * a run of short chords. A run of at least {@link ARC_MIN_CHORDS} chords that turn the same way,
 * by similar amounts, with every vertex on one circle, is written as an arc (cut so no arc
 * sweeps more than {@link ARC_MAX_SWEEP}).
 */
export function findArcs(ring: Ring, charge: (n: number) => void = () => {}): Piece[] {
  const n = ring.length;
  const turnAt = (i: number): number => {
    const a = ring[(i - 1 + n) % n]!;
    const b = ring[i % n]!;
    const c = ring[(i + 1) % n]!;
    const d0 = sub(b, a);
    const d1 = sub(c, b);
    return Math.atan2(cross(d0, d1), dot(d0, d1));
  };
  const chordAt = (i: number): number => dist(ring[i % n]!, ring[(i + 1) % n]!);
  const curving = (i: number, sign: number): boolean => {
    const t = turnAt(i);
    return Math.sign(t) === sign && Math.abs(t) >= ARC_MIN_TURN && Math.abs(t) <= ARC_MAX_TURN;
  };
  // Begin at a corner (a vertex no arc could pass through), so no run straddles index 0.
  let start = 0;
  for (let i = 0; i < n; i++) {
    const t = Math.abs(turnAt(i));
    if (t > ARC_MAX_TURN || t < ARC_MIN_TURN) {
      start = i;
      break;
    }
  }
  const pieces: Piece[] = [];
  let i = start;
  const end = start + n;
  while (i < end) {
    // Try to grow a run of chords i→i+1→…→j whose inner vertices all curve one way.
    let j = i + 1;
    const sign = Math.sign(turnAt(i + 1));
    let lo = chordAt(i);
    let hi = lo;
    while (j < end && sign !== 0 && curving(j, sign)) {
      // A chord far longer or shorter than the run's others is a straight wall meeting the curve.
      const c = chordAt(j);
      if (Math.max(hi, c) > Math.min(lo, c) * ARC_CHORD_RATIO) break;
      lo = Math.min(lo, c);
      hi = Math.max(hi, c);
      j++;
    }
    let made = false;
    // One retry a chord shorter: the last chord may be a straight edge of a similar length.
    for (let tries = 0; tries < 2 && !made && j - i >= ARC_MIN_CHORDS; tries++, j--) {
      charge(j - i + 1);
      const fit = fitCircle(ring, i, j);
      if (fit) {
        const total = fit.sweep;
        const parts = Math.max(1, Math.ceil(total / ARC_MAX_SWEEP));
        const chords = j - i;
        if (chords >= parts) {
          for (let k = 0; k < parts; k++) {
            const a = i + Math.round((chords * k) / parts);
            const b = i + Math.round((chords * (k + 1)) / parts);
            const chord = dist(ring[a % n]!, ring[b % n]!);
            pieces.push({
              from: a % n,
              to: (a % n) + (b - a),
              arc: {
                radius: Math.max(Math.round(fit.radius), Math.ceil(chord / 2)),
                cw: sign > 0,
                centre: fit.centre,
                curve: pieces.length - k,
              },
            });
          }
          made = true;
          break;
        }
      }
    }
    if (made) i = j;
    else {
      pieces.push({ from: i % n, to: (i % n) + 1 });
      i++;
    }
  }
  return pieces;
}

/** The circle through a run's ends and middle, when every vertex of the run lies on it. */
function fitCircle(ring: Ring, i: number, j: number): { centre: Pt; radius: number; sweep: number } | null {
  const n = ring.length;
  const at = (k: number): Pt => ring[k % n]!;
  // The two ends and the middle span the run best; a full circle ends where it began, so it takes thirds.
  const closed = dist(at(i), at(j)) < 1;
  const centre = closed
    ? circumcentre(at(i), at(i + Math.floor((j - i) / 3)), at(i + Math.floor(((j - i) * 2) / 3)))
    : circumcentre(at(i), at(Math.floor((i + j) / 2)), at(j));
  if (!centre) return null;
  const radius = dist(centre, at(i));
  const tol = 3 + radius * 0.002;
  let longest = 0;
  let shortest = Number.POSITIVE_INFINITY;
  let sweep = 0;
  for (let k = i; k <= j; k++) {
    if (Math.abs(dist(centre, at(k)) - radius) > tol) return null;
    if (k < j) {
      const c = dist(at(k), at(k + 1));
      longest = Math.max(longest, c);
      shortest = Math.min(shortest, c);
      sweep += 2 * Math.asin(Math.min(1, c / (2 * radius)));
    }
  }
  // Chords of very different lengths are a polygon that happens to be cyclic, not a curve.
  if (radius > ARC_MAX_RADIUS_MM) return null;
  return longest <= shortest * ARC_CHORD_RATIO ? { centre, radius, sweep } : null;
}

/** Join wall runs that lie on one line and overlap, or touch with the same thickness and category. */
function mergeCollinear(runs: Run[], charge: (n: number) => void): Run[] {
  interface Item {
    s0: number;
    s1: number;
    a: Pt;
    b: Pt;
    run: Run;
  }
  interface Line {
    o: Pt;
    u: Pt;
    items: Item[];
  }
  const lines: Line[] = [];
  // Longest first, so each line is the one its longest run defines.
  const byLength = runs
    .map((run, i) => ({ run, i, l: dist(run.a, run.b) }))
    .sort((p, q) => q.l - p.l || p.i - q.i)
    .map((x) => x.run);
  for (const run of byLength) {
    charge(lines.length);
    let u = unit(sub(run.b, run.a));
    if (u.x < -1e-9 || (Math.abs(u.x) <= 1e-9 && u.y < 0)) u = mul(u, -1);
    let line = lines.find(
      (l) =>
        Math.abs(cross(l.u, u)) < 0.05 &&
        Math.abs(cross(l.u, sub(run.a, l.o))) <= 2 &&
        Math.abs(cross(l.u, sub(run.b, l.o))) <= 2,
    );
    if (!line) {
      line = { o: run.a, u, items: [] };
      lines.push(line);
    }
    const sa = dot(sub(run.a, line.o), line.u);
    const sb = dot(sub(run.b, line.o), line.u);
    line.items.push(
      sa <= sb ? { s0: sa, s1: sb, a: run.a, b: run.b, run } : { s0: sb, s1: sa, a: run.b, b: run.a, run },
    );
  }
  const out: Run[] = [];
  for (const line of lines) {
    // Every place a run begins or ends, once (ends within 1 mm are one place).
    const ends = line.items.flatMap((it) => [
      { s: it.s0, v: it.a },
      { s: it.s1, v: it.b },
    ]);
    ends.sort((p, q) => p.s - q.s);
    const breaks: { s: number; v: Pt }[] = [];
    for (const e of ends) {
      if (breaks.length === 0 || e.s - breaks[breaks.length - 1]!.s > 1) breaks.push(e);
    }
    charge(breaks.length * line.items.length);
    // Between two neighbouring places every run that covers the piece gets a vote. The piece is
    // what most of them say; on a tie the thinner, so a thick run never swallows a thin one.
    interface Open {
      from: number;
      to: number;
      thickness: number;
      category: Run["category"];
    }
    const open: Open[] = [];
    for (let k = 0; k + 1 < breaks.length; k++) {
      const m = (breaks[k]!.s + breaks[k + 1]!.s) / 2;
      const votes = new Map<string, { n: number; thickness: number; category: Run["category"] }>();
      for (const it of line.items) {
        if (it.s0 > m || it.s1 < m) continue;
        const key = `${it.run.thickness}/${it.run.category}`;
        const v = votes.get(key);
        if (v) v.n++;
        else votes.set(key, { n: 1, thickness: it.run.thickness, category: it.run.category });
      }
      const best = [...votes.values()].sort(
        (p, q) => q.n - p.n || p.thickness - q.thickness || (p.category < q.category ? -1 : 1),
      )[0];
      if (!best) continue; // a gap in the wall
      const last = open[open.length - 1];
      if (last && last.to === k && last.thickness === best.thickness && last.category === best.category)
        last.to = k + 1;
      else open.push({ from: k, to: k + 1, thickness: best.thickness, category: best.category });
    }
    for (const c of open) {
      // Every place strictly inside the run, minus those exactly on the line of their neighbours.
      const path = breaks.slice(c.from, c.to + 1).map((b) => b.v);
      for (let i = 1; i < path.length - 1; ) {
        if (cross(sub(path[i]!, path[i - 1]!), sub(path[i + 1]!, path[i - 1]!)) === 0) path.splice(i, 1);
        else i++;
      }
      const mid = path.slice(1, -1);
      out.push({
        a: path[0]!,
        b: path[path.length - 1]!,
        thickness: c.thickness,
        category: c.category,
        ...(mid.length > 0 ? { mid } : {}),
      });
    }
  }
  return out;
}

/**
 * Two rooms either side of a curved wall both report it, and may cut it differently (one whole,
 * one in halves): the longest is kept, and any other that lies wholly on a kept one is dropped.
 */
export function dedupeArcs(runs: Run[]): Run[] {
  const length = (r: Run): number => {
    if (!r.arc) return 0;
    const c = r.arc.centre;
    const ang = (q: Pt): number => Math.atan2(q.y - c.y, q.x - c.x);
    const turn = ((r.arc.cw ? 1 : -1) * (ang(r.b) - ang(r.a)) + Math.PI * 4) % (Math.PI * 2);
    return (dist(r.a, r.b) < 1 ? Math.PI * 2 : turn) * r.arc.radius;
  };
  const byLength = runs.map((run, i) => ({ run, i, l: length(run) })).sort((p, q) => q.l - p.l || p.i - q.i);
  const kept: { run: Run; i: number }[] = [];
  for (const { run, i } of byLength) {
    const on = kept.some(
      (o) =>
        o.run.arc !== undefined &&
        run.arc !== undefined &&
        Math.abs(o.run.arc.radius - run.arc.radius) <= 5 &&
        dist(o.run.arc.centre, run.arc.centre) <= 5 &&
        [run.a, run.b, ...run.arc.via].every((v) => distToRun(v, o.run) <= 5),
    );
    if (!on) kept.push({ run, i });
  }
  return kept.sort((p, q) => p.i - q.i).map((x) => x.run);
}
