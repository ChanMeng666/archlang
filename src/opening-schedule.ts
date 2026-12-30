/**
 * **`schedule openings`** — the door and window TAGS drawn beside each opening, and the rows
 * of the DOOR & WINDOW SCHEDULE table the sheet carries (`sheet-tables.ts` lays the table
 * out and lowers it; this module derives what it says and where each tag sits).
 *
 * Opt-in like every sheet table: a plan that does not write `schedule openings` never calls
 * anything here, so its drawing is byte-identical. Sheet fit measures the sized frames;
 * every fact the table prints is already in `describe().doors[]` /
 * `windows[]` (the rooms, by the same derivation) or in the source (width, kind).
 *
 * **Rows are derived, never authored** (ADR 0005). Doors are tagged `D01, D02, …` and
 * windows `W01, W02, …` in element order, per storey (each page tabulates its own openings,
 * as `schedule rooms` does); the number is zero-padded to a uniform width.
 *
 * **A tag's position comes from the opening's shape and its host wall** — never a bounding
 * box or a centroid. Each side of the wall is probed one wall thickness off the centreline
 * (`wallFaceProbes`) and asked whether it is floor (the room/void rings, `pointInRoomBox`):
 *
 * - A **window** tag's first place is centred on the window, just off the face that HAS floor
 *   — inside the building, clear of the `dims auto` chains (every chain is outside) and of the
 *   sill nose (drawn on the face with no floor). Only when every inside place is taken may it
 *   take the outside face, and then only where that is clear of the chains too (below).
 * - A **door** tag sits BESIDE the doorway, never in front of it: past one jamb, just off a
 *   wall face. That keeps it out of the passage (the doorway's clear zone) on both sides and
 *   clear of the leaf's quarter-disc by construction — the disc is centred on the hinge with
 *   the opening's width as radius, so it reaches along the wall exactly to the far jamb and
 *   never behind the hinge. The face is one with floor that the door does not draw into
 *   (a hinged leaf, a barn panel, a bifold, a garage projection all occupy the `swing` face);
 *   the jamb is the hinge jamb, or for a non-hinged kind the jamb opposite where the panel
 *   parks.
 *
 * Those are the FIRST choices. A tag must also be clear of everything else on its storey —
 * every opening as far as it draws (a leaf's quarter-disc, a panel, a sill nose; the passage
 * itself only to the faces), every straight wall's poché, everything already drawn (furniture,
 * stairs, dimension and axis lines and numbers) and every tag already placed — so each tag
 * tries its candidates in order (a door: both jambs on its preferred face, then on the other
 * face, then one tag-depth further out on the preferred face; a window: centred, beside each
 * jamb, the other face, then the preferred face one tag-depth further out) and takes the
 * first that is clear — so a tag reaches the outside face of an exterior wall only when that
 * place is clear of the dimension chains and everything else.
 * When none is, two tags must still never overlap: it takes the first candidate clear of every
 * other tag — which may be over other ink — and only when none is, its first choice. So a tag
 * moves off ink only to a place free of everything, and off another tag to a place free of
 * tags. The work is bounded (a grid of obstacles, a capped probe per candidate), so it is
 * linear in the tags. The resolver uses the evaluation step meter to prepay each grid
 * insertion, query footprint and entry probe during sheet-fit placement.
 * The scene uses the drawing budget for the obstacles it draws.
 *
 * What it does not do: step past a room's name (the label pass moves the name instead, once
 * it is buried far enough), or find room where every candidate is taken — the corpus guard
 * (`test/opening-tags-corpus.test.ts`) pins each such tag.
 *
 * Text is ASCII (`D01`, `hinged`, `left`, a dash for "none"), so the PNG backend's bundled
 * font draws all of it, unless the plan's `sheet text` writes its own words, which the table lays
 * out; numbers print through {@link fmt2}.
 */

import { chargeDraw } from "./draw-meter.js";
import type { Point } from "./ast.js";
import type { RDoor, ResolvedElement, ROpening, RRoom, RVoid, RWall, RWindow } from "./ir.js";
import type { RenderSizes, SceneNode } from "./scene.js";
import type { Theme } from "./theme.js";
import type { Bounds, WallSegment } from "./geometry.js";
import {
  add,
  distPointToWallSegment,
  doorSwing,
  mul,
  normal,
  segmentDirAt,
  segmentsOfWall,
  sub,
  wallFaceProbes,
} from "./geometry.js";
import { connectorConnection, EXTERIOR_NODE } from "./analyze/connectors.js";
import { DEFAULT_TOL, pointInRoomBox, type RoomBox, roomBox } from "./analyze/rooms.js";
import { textWidth } from "./text-metrics.js";
import { primBBox } from "./label-placement.js";
import { BARN_LAP } from "./elements/door-panels.js";
import { ROOF_LAYER } from "./elements/roof.js";
import { OUTDOOR_LAYERS } from "./elements/outdoor.js";
import { SILL_PROJECTION } from "./elements/window.js";
import { fmt2, fmtWidthCm } from "./num-format.js";
import { chargeSteps, MAX_EVAL_STEPS, tryChargeSteps, withStepMeter } from "./expr.js";
import { RING_READS_PER_STEP } from "./geometry/polygon.js";
import { PLAIN_SHEET_TEXT, type SheetText } from "./sheet-text.js";
import { maxOf, minOf } from "./many.js";
import { nameOrId } from "./element-name.js";

/** One DOOR & WINDOW SCHEDULE line. Every cell is the string drawn, in English; `sheet-tables.ts`
 *  words `width`, `type` and `hand` for a plan with `sheet text`, as it lays them out. */
export interface OpeningRow {
  /** `D01…` / `W01…` — the tag drawn beside the opening. */
  tag: string;
  kind: "door" | "window";
  /** The opening's resolved id (not drawn; the handle back to `describe()`). */
  id: string;
  /** The room(s) it opens onto, by name (`label`, else id), joined by ` / `; `exterior`
   *  for the outside; `-` when it sits on no room edge. */
  rooms: string;
  /** Nominal width in mm, through {@link fmt2}. */
  width: string;
  /** A door's kind (`hinged` when none was written); a window's, or `window` when none was. */
  type: string;
  /** A hinged door's hand (`left`/`right`, see {@link doorHand}); `-` otherwise. */
  hand: string;
}

/** The doors and windows a storey tags, each list in element order. */
function taggable(elements: readonly ResolvedElement[]): { doors: RDoor[]; windows: RWindow[] } {
  return {
    doors: elements.filter((e): e is RDoor => e.kind === "door"),
    windows: elements.filter((e): e is RWindow => e.kind === "window"),
  };
}

export { openingCount, TAG_PRIMITIVES } from "./opening-schedule-hook.js";

/** `prefix` + 1-based index, zero-padded to the list's uniform width (`D01 … D09`, `D001 …`). */
const tagOf = (prefix: string, i: number, count: number): string =>
  prefix + String(i + 1).padStart(Math.max(2, String(count).length), "0");

/**
 * A hinged door's HAND, read off the leaf's own geometry: stand on the side the door opens
 * INTO, face the door, and the hinge is on your `left` or your `right` (EN 12519 / DIN 107,
 * read from the pull side; North American ANSI/BHMA handing reads from the push side, so an
 * inswing door's hand is the other word there). It is NOT the `hinge left|right` clause, which is measured along the
 * host wall's traversal and so flips with the order a wall's points were written in; this
 * reads the drawn leaf, so it changes exactly when the drawing does — a mirrored `place`
 * swaps it, a rotation does not. `null` for a door with no swing (unhosted, or a non-hinged
 * kind).
 */
export function doorHand(d: RDoor): "left" | "right" | null {
  const s = doorSwing(d);
  if (!s) return null;
  // Facing the door from the swing side is facing -leaf; on a y-down page the viewer's
  // right of a facing `f` is `(-f.y, f.x)`.
  const leaf = sub(s.leafEnd, s.hinge);
  const right = { x: leaf.y, y: -leaf.x };
  const h = sub(s.hinge, d.at);
  return h.x * right.x + h.y * right.y > 0 ? "right" : "left";
}

/** The rooms (and voids) whose floors the probes test, in element order. */
function floorBoxes(elements: readonly ResolvedElement[]): RoomBox[] {
  return elements.filter((e): e is RRoom | RVoid => e.kind === "room" || e.kind === "void").map(roomBox);
}

/** Index of the first floor ring holding `p`, or -1 when `p` is on no floor. */
function floorIndex(p: Point, boxes: readonly RoomBox[]): number {
  for (let i = 0; i < boxes.length; i++) if (pointInRoomBox(p, boxes[i]!)) return i;
  return -1;
}

/** The rooms a ROOM(S) cell is probed against, and how it names the spaces an opening joins. */
function cellNamer(elements: readonly ResolvedElement[], text: SheetText) {
  const rooms = elements.filter((e): e is RRoom => e.kind === "room");
  const roomRects = new Map<string, RoomBox>(rooms.map((r) => [r.id, roomBox(r)]));
  const nameOf = new Map(rooms.map((r) => [r.id, nameOrId(r)]));
  const named = (ids: readonly string[]): string =>
    ids.length === 0
      ? "-"
      : ids.map((id) => nameOf.get(id) ?? (id === EXTERIOR_NODE ? text.word("exterior") : id)).join(" / ");
  return { roomRects, named };
}

/** Derive the schedule rows for one storey: doors first, then windows, each in element order. */
export function openingRows(elements: readonly ResolvedElement[], text: SheetText = PLAIN_SHEET_TEXT): OpeningRow[] {
  const { doors, windows } = taggable(elements);
  const { roomRects, named } = cellNamer(elements, text);
  const rows: OpeningRow[] = doors.map((d, i) => ({
    tag: tagOf("D", i, doors.length),
    kind: "door",
    id: d.id,
    rooms: named(connectorConnection(d, roomRects, DEFAULT_TOL).between),
    width: fmt2(d.width),
    type: openingType(d),
    hand: doorHand(d) ?? "-",
  }));
  windows.forEach((w, i) => {
    // The rooms either side, by the doors' own derivation: an exterior window lists its one
    // room (the outside is not a room it serves), an interior window on a shared wall both.
    // The first is `describe().windows[].room`, except where three or more rooms meet at the
    // window and the face probe decides which two it joins.
    const between = connectorConnection(w, roomRects, DEFAULT_TOL).between.filter((id) => id !== EXTERIOR_NODE);
    rows.push({
      tag: tagOf("W", i, windows.length),
      kind: "window",
      id: w.id,
      rooms: named(between),
      width: fmt2(w.width),
      type: openingType(w),
      hand: "-",
    });
  });
  return rows;
}

/** A row's TYPE word: a door's kind (`hinged` when none was written); a window's, or `window`. */
function openingType(e: RDoor | RWindow): string {
  return e.kind === "door" ? (e.doorKind ?? "hinged") : (e.windowKind ?? "window");
}

/**
 * The schedule rows with only what the table's WIDTH can read without a probe: each row's TYPE
 * word, which may widen its column (`planTableWidth`, `src/sheet-tables.ts`). The ROOM(S) cells are
 * left empty; no room is probed, so no geometry runs. Doors first, then windows, as
 * {@link openingRows} lists them.
 */
export function openingTypeRows(elements: readonly ResolvedElement[]): OpeningRow[] {
  const { doors, windows } = taggable(elements);
  return [...doors, ...windows].map((e) => ({
    tag: "",
    kind: e.kind,
    id: e.id,
    rooms: "",
    width: "",
    type: openingType(e),
    hand: "-",
  }));
}

/**
 * The steps {@link exteriorDoorCells} charges before it probes: an upper bound on the ring reads
 * `connectorConnection` makes for each door on an exterior wall, at {@link RING_READS_PER_STEP}, plus
 * one scan of the storey. Per room of `e` ring points and per door: the centre edge test and
 * at most one crossing scan per side (`firstFloor`), `3e`, and two containment tests
 * at the original tolerance, `4e`; on each of the two
 * faces a containment test (`2e`), the ring (`e`) and, on each leg of the face path, `e` crossing
 * tests, a sort of at most `2e + 2` cuts (counted as their square) and a containment test (`2e`)
 * per piece between cuts, at most `2e + 1` of them: `2(16e² + 25e + 8)`; and the face bookkeeping, `4`.
 * Over `r` rooms, a face's holders each look up their cover among the rest, `r²` per face. Quadratic
 * in a room's points, so a comb-shaped room makes the charge large, as the work is. It is loose: on
 * the plans measured it charged 47 to 6,437 times the reads made, the price of a bound for any ring.
 */
export function exteriorDoorCellSteps(elements: readonly ResolvedElement[]): number {
  let reads = 0;
  let rooms = 0;
  let doors = 0;
  for (const e of elements) {
    if (e.kind === "room") {
      const n = e.poly?.length ?? 4;
      reads += 32 * n * n + 57 * n + 20;
      rooms++;
    } else if (e.kind === "door" && e.host?.category === "exterior") doors++;
  }
  return elements.length + doors * (1 + Math.ceil((reads + 2 * rooms * rooms) / RING_READS_PER_STEP));
}

/** The steps a building may spend on {@link exteriorDoorCells}, shared by its storeys. */
export const EXTERIOR_CELL_STEPS = MAX_EVAL_STEPS / 10;

/**
 * The ROOM(S) cell of each door on an exterior wall, the only doors whose cell can name the outside
 * (`connectorConnection` reads the outside only behind an exterior host), by {@link openingRows}' own
 * derivation, so the cells are the ones drawn. Only for a storey with `schedule openings` under the
 * plan's own word for the outside, where they can widen the column (`planTableWidth`,
 * `src/sheet-tables.ts`); `undefined` otherwise.
 *
 * Optional work, metered on its own: run under a fresh meter holding `allowance` steps (by default
 * this storey's share of {@link EXTERIOR_CELL_STEPS} among `storeys`), the
 * {@link exteriorDoorCellSteps} charge taken before any probe. When it cannot pay, `undefined`, and the
 * column falls back to its bound from the room names. It never charges the resolution's meter, so
 * no plan's step count moves and none is refused for it.
 */
export function exteriorDoorCells(
  {
    openingSchedule,
    elements = [],
    text,
  }: { openingSchedule?: unknown; elements?: readonly ResolvedElement[]; text?: SheetText },
  storeys: number,
  allowance = Math.floor(EXTERIOR_CELL_STEPS / storeys),
): string[] | undefined {
  if (!openingSchedule || !text?.has("exterior")) return undefined;
  const run = withStepMeter(MAX_EVAL_STEPS - allowance, () => {
    if (!tryChargeSteps(exteriorDoorCellSteps(elements))) return undefined;
    const { roomRects, named } = cellNamer(elements, text);
    return elements
      .filter((e): e is RDoor => e.kind === "door" && e.host?.category === "exterior")
      .map((d) => named(connectorConnection(d, roomRects, DEFAULT_TOL).between));
  });
  return "value" in run ? run.value : undefined;
}

/** Primitives one tag draws: its frame (a door's circle, a window's box) and its text. */

/** A tag's text size: the dimension font, so a tag reads at the weight a dimension does. */
const tagFont = (sizes: RenderSizes): number => sizes.dimFont;

const sizedTag = (id: string, width: number, wording: SheetText): string => `${id} ${wording.num(fmtWidthCm(width))}`;

/** The tag frame's half-extents: a door's circle radius / a window's box half-width and
 *  half-height, sized to the text so it never crosses it. */
function tagFrame(id: string, value: string, fs: number, circle: boolean): Omit<TagFrame, "at"> {
  const half = textWidth(value, fs) / 2 + fs * 0.35;
  const hw = circle ? Math.max(half, fs * 0.9) : half;
  return { id, value, hw, hh: circle ? hw : fs * 0.8, circle };
}

/**
 * Something a tag must not cover, as a box in its OWN frame: `u` along `dir` from `at`
 * spanning `[lo, hi]`, `v` across it (along `n`, the left normal) reaching `plus` on the `+n`
 * side and `minus` on the `-n` side. Three kinds share the shape:
 *
 * - an **opening**: its span along the wall (and, for a `barn` door, the panel parked beside
 *   it on the `slide` side). Past each face it reaches only as far as it DRAWS: a hinged leaf,
 *   a bifold or a garage projection its own width on the face it opens into; a barn panel a
 *   wall thickness there; a window its sill nose on the face with no floor; everything else —
 *   the passage itself, a sliding, glazed or pocket panel inside the wall, a cased opening — stops
 *   half a stand-off past the face, so a tag standing off that face beside it is clear;
 * - a straight **wall segment**: its centreline band, half its thickness each side — the
 *   poché a tag must not sit in (a perpendicular wall at a jamb, a party wall);
 * - a placed **tag**: its bounding box, so no two tags overlap.
 */
interface Obstacle {
  at: Point;
  dir: Point;
  n: Point;
  lo: number;
  hi: number;
  plus: number;
  minus: number;
  /** Set on a curved wall segment, which is tested by distance instead of by its frame. */
  arc?: WallSegment;
  half?: number;
  /** De-duplicates an obstacle met in several grid cells of one query. */
  seen: number;
}

/** The axis-aligned bounds of an obstacle, for the grid. */
function obstacleBounds(o: Obstacle): { minX: number; minY: number; maxX: number; maxY: number } {
  if (o.arc) {
    const r = o.arc.arc!.r + (o.half ?? 0);
    const c = o.arc.arc!.center;
    return { minX: c.x - r, minY: c.y - r, maxX: c.x + r, maxY: c.y + r };
  }
  const xs: number[] = [];
  const ys: number[] = [];
  for (const u of [o.lo, o.hi])
    for (const v of [o.plus, -o.minus]) {
      xs.push(o.at.x + o.dir.x * u + o.n.x * v);
      ys.push(o.at.y + o.dir.y * u + o.n.y * v);
    }
  return { minX: minOf(xs), minY: minOf(ys), maxX: maxOf(xs), maxY: maxOf(ys) };
}

/** An opening's obstacle; `floorSide` is the face with floor (`0` for both or neither). */
function openingObstacle(o: RDoor | RWindow | ROpening, floorSide: 1 | -1 | 0, gap: number): Obstacle | null {
  const seg = o.host;
  if (!seg) return null;
  const dir = segmentDirAt(seg, o.at);
  const h = seg.thickness / 2;
  const passage = h + gap / 2;
  let lo = -o.width / 2;
  let hi = o.width / 2;
  let plus = passage;
  let minus = passage;
  if (o.kind === "door") {
    const kind = o.doorKind ?? "hinged";
    const face: 1 | -1 = o.swing === "in" ? 1 : -1;
    let reach = 0;
    if (kind === "hinged" || kind === "bifold") reach = h + o.width;
    else if (kind === "garage") reach = h + (o.lift ? o.lift.depth : o.width);
    else if (kind === "double") reach = h + o.width / 2;
    else if (kind === "barn") {
      reach = h + seg.thickness;
      // A `slide both` pair parks a leaf of `width/2` past each jamb. A panel is longer than its leaf, and ends
      // `BARN_LAP` of the opening further out: one end's share of a whole leaf, or both ends' of half a one.
      const past = (o.slide === "both" ? o.width / 2 : o.width) + BARN_LAP * o.width;
      if (o.slide !== "right") lo -= past;
      if (o.slide === "right" || o.slide === "both") hi += past;
      // Shut, one leaf ends as far past the other jamb, until it has slid that far. A shut pair meets at the centre.
      const back = o.slide === "both" ? 0 : Math.max(0, BARN_LAP - (o.open ?? 0.5)) * o.width;
      if (o.slide === "right") lo -= back;
      else hi += back;
    }
    if (reach > 0) {
      if (face === 1) plus = Math.max(plus, reach);
      else minus = Math.max(minus, reach);
    }
  } else if (o.kind === "window" && floorSide !== 0) {
    // The sill nose stands proud of the face with no floor, by `SILL_PROJECTION` of the wall.
    const sill = h + seg.thickness * SILL_PROJECTION;
    if (floorSide === 1) minus = Math.max(minus, sill);
    else plus = Math.max(plus, sill);
  }
  return { at: o.at, dir, n: normal(dir), lo, hi, plus, minus, seen: 0 };
}

/** A straight band `half` either side of `a`→`b` (a wall's poché, a drawn line's stroke). */
function bandObstacle(a: Point, b: Point, half: number): Obstacle | null {
  const d = sub(b, a);
  const len = Math.hypot(d.x, d.y);
  if (!(len > 0)) return null;
  const dir = { x: d.x / len, y: d.y / len };
  return { at: a, dir, n: normal(dir), lo: 0, hi: len, plus: half, minus: half, seen: 0 };
}

/** A wall segment's obstacle: its poché band (a curved one by distance, see {@link covers}). */
function wallObstacle(s: WallSegment): Obstacle | null {
  const half = s.thickness / 2;
  if (s.arc)
    return { at: s.a, dir: { x: 1, y: 0 }, n: { x: 0, y: 1 }, lo: 0, hi: 0, plus: 0, minus: 0, arc: s, half, seen: 0 };
  return bandObstacle(s.a, s.b, half);
}

/** Does a tag centred at `c`, reaching `ext(u)` along any unit `u` (and `radius` at most),
 *  cover the obstacle? Exact for a box in a straight frame; a curved wall by distance. */
function covers(c: Point, ext: (u: Point) => number, radius: number, o: Obstacle): boolean {
  if (o.arc) return distPointToWallSegment(c, o.arc) < (o.half ?? 0) + radius;
  const d = sub(c, o.at);
  const u = d.x * o.dir.x + d.y * o.dir.y;
  const v = d.x * o.n.x + d.y * o.n.y;
  const eu = ext(o.dir);
  const ev = ext(o.n);
  return u + eu > o.lo && u - eu < o.hi && v - ev < o.plus && -v - ev < o.minus;
}

/**
 * A uniform grid of obstacles: a query visits only the cells its box touches. Bounded by
 * construction — an obstacle spanning more than {@link MAX_CELLS} cells goes on a shared list
 * every query visits, and a query that would examine more than {@link MAX_PROBE} entries
 * stops and answers "not clear" — so placing every tag is linear in the tags, however the
 * openings are stacked, and the answer is the same on every run (the order is fixed).
 */
const MAX_CELLS = 256;
const MAX_PROBE = 4096;

/** Prepay the scans, wall segments, floor probes and frames for one nominal placement. */
export function chargeOpeningTagSetup(elements: readonly ResolvedElement[], walls: readonly RWall[]): void {
  chargeSteps(elements.length + walls.length);
  let floorEdges = 0;
  let tags = 0;
  for (const e of elements) {
    if (e.kind === "room" || e.kind === "void") floorEdges += e.poly?.length ?? 4;
    if (e.kind === "door" || e.kind === "window") tags++;
  }
  chargeSteps(2 * elements.length); // taggable scans once for doors and once for windows
  if (!tags) return;
  let wallPoints = 0;
  for (const w of walls) wallPoints += w.points.length;
  chargeSteps(3 * elements.length + wallPoints + tags * (1 + 4 * floorEdges));
}

interface GridWork {
  charge: (steps: number) => void;
  /** Optional instrumentation of actual loop visits, independent of prepaid bounds. */
  visits?: { cells: number; entries: number };
}

function cellCount(x0: number, x1: number, y0: number, y1: number): number {
  // A grid loop must be able to advance its integer index by one.
  if (!Number.isSafeInteger(x0) || !Number.isSafeInteger(x1) || !Number.isSafeInteger(y0) || !Number.isSafeInteger(y1))
    return Infinity;
  return (x1 - x0 + 1) * (y1 - y0 + 1);
}

class ObstacleGrid {
  private readonly cells = new Map<number, Map<number, Obstacle[]>>();
  private readonly wide: Obstacle[] = [];
  private stamp = 0;
  constructor(
    private readonly cell: number,
    private readonly work?: GridWork,
  ) {}
  private at(v: number): number {
    return Math.floor(v / this.cell);
  }
  add(o: Obstacle): void {
    const b = obstacleBounds(o);
    const x0 = this.at(b.minX);
    const x1 = this.at(b.maxX);
    const y0 = this.at(b.minY);
    const y1 = this.at(b.maxY);
    if (!(Number.isFinite(x0) && Number.isFinite(x1) && Number.isFinite(y0) && Number.isFinite(y1))) return;
    const count = cellCount(x0, x1, y0, y1);
    if (count > MAX_CELLS) {
      this.work?.charge(1);
      if (this.work?.visits) this.work.visits.entries++;
      this.wide.push(o);
      return;
    }
    this.work?.charge(count);
    for (let cx = x0; cx <= x1; cx++) {
      let col = this.cells.get(cx);
      if (!col) {
        col = new Map();
        this.cells.set(cx, col);
      }
      for (let cy = y0; cy <= y1; cy++) {
        if (this.work?.visits) this.work.visits.cells++;
        const list = col.get(cy);
        if (list) list.push(o);
        else col.set(cy, [o]);
      }
    }
  }
  /** True when nothing in the grid is covered by a tag at `c` (see {@link covers}). */
  clear(c: Point, ext: (u: Point) => number, halfX: number, halfY: number, radius: number): boolean {
    const stamp = ++this.stamp;
    let probes = 0;
    const hit = (o: Obstacle): boolean => {
      if (o.seen === stamp) return false;
      o.seen = stamp;
      return covers(c, ext, radius, o);
    };
    const blocked = (list: readonly Obstacle[]): boolean => {
      for (let i = 0; i < list.length; i++) {
        this.work?.charge(1);
        if (this.work?.visits) this.work.visits.entries++;
        if (++probes > MAX_PROBE || hit(list[i]!)) return true;
      }
      return false;
    };
    if (blocked(this.wide)) return false;
    const x0 = this.at(c.x - halfX);
    const x1 = this.at(c.x + halfX);
    const y0 = this.at(c.y - halfY);
    const y1 = this.at(c.y + halfY);
    const count = cellCount(x0, x1, y0, y1);
    if (count > MAX_CELLS) return false;
    this.work?.charge(count);
    for (let cx = x0; cx <= x1; cx++) {
      const col = this.cells.get(cx);
      if (!col) {
        if (this.work?.visits) this.work.visits.cells++;
        continue;
      }
      for (let cy = y0; cy <= y1; cy++) {
        if (this.work?.visits) this.work.visits.cells++;
        const list = col.get(cy);
        if (list && blocked(list)) return false;
      }
    }
    return true;
  }
}

/**
 * The candidate centres for one tag, in preference order — see the module header for the
 * rule that orders them. A window: centred on its floor face, then beside each jamb on that
 * face, then centred on the other face. A door: beside its preferred jamb on its preferred
 * face, then the other jamb, then the same two on the other face. `ext(u)` is how far the
 * tag's frame reaches along the unit `u`, so every stand-off is exact at any wall angle.
 */
function tagCandidates(o: RDoor | RWindow, boxes: readonly RoomBox[], ext: (u: Point) => number, gap: number): Point[] {
  const seg = o.host;
  if (!seg) return [o.at];
  const dir = segmentDirAt(seg, o.at);
  const n = normal(dir);
  const h = seg.thickness / 2;
  const { plus, minus } = wallFaceProbes(seg, o.at, Math.max(seg.thickness, 1));
  const fPlus = floorIndex(plus, boxes);
  const fMinus = floorIndex(minus, boxes);
  // Sides as signs of `n`. The floor side: the one with floor, or — floor on both — the one
  // whose room comes first in element order (a fact `place` carries unchanged); `-n` when
  // neither has floor or both are the same room.
  const hasFloor = (s: 1 | -1): boolean => (s > 0 ? fPlus : fMinus) >= 0;
  const floorSide: 1 | -1 = fPlus >= 0 && (fMinus < 0 || fPlus < fMinus) ? 1 : -1;
  // `ring` 1 stands one more tag-depth off the face: the second row a tag tries, on the
  // face it prefers only, after every first-row place is taken.
  const standOff = (s: 1 | -1, ring = 0): Point => {
    const e = ext(mul(n, s));
    return mul(n, s * (h + gap + e + ring * (2 * e + gap)));
  };
  const beside = (a: 1 | -1): Point => mul(dir, a * (o.width / 2 + gap + ext(dir)));

  if (o.kind === "window") {
    const off = standOff(floorSide);
    const off2 = standOff(floorSide, 1);
    return [
      add(o.at, off),
      add(add(o.at, beside(-1)), off),
      add(add(o.at, beside(1)), off),
      add(o.at, standOff(floorSide === 1 ? -1 : 1)),
      add(o.at, off2),
      add(add(o.at, beside(-1)), off2),
      add(add(o.at, beside(1)), off2),
    ];
  }

  // A door: the face it draws INTO (a hinged leaf, a barn panel, a bifold, a garage
  // projection — all on the `swing` face, as `door.render` draws them), if any. Prefer a
  // floor face it leaves free, then the floor face it occupies, then the free face.
  const kind = o.doorKind ?? "hinged";
  const inWall = kind === "sliding" || kind === "pocket" || kind === "glazed_sliding";
  const occupied: 1 | -1 | 0 = inWall ? 0 : o.swing === "in" ? 1 : -1;
  let side: 1 | -1;
  if (occupied === 0) side = floorSide;
  else {
    const free = occupied === 1 ? -1 : 1;
    side = hasFloor(free) ? free : hasFloor(occupied) ? occupied : free;
  }
  // The jamb: the hinge jamb, or for a non-hinged kind the one opposite where its panel
  // parks (`slide`, measured along the traversal exactly as `hinge` is).
  const along: 1 | -1 = kind === "hinged" ? (o.hinge === "left" ? -1 : 1) : o.slide === "right" ? -1 : 1;
  const flip: 1 | -1 = along === 1 ? -1 : 1;
  const other: 1 | -1 = side === 1 ? -1 : 1;
  return [
    add(add(o.at, beside(along)), standOff(side)),
    add(add(o.at, beside(flip)), standOff(side)),
    add(add(o.at, beside(along)), standOff(other)),
    add(add(o.at, beside(flip)), standOff(other)),
    add(add(o.at, beside(along)), standOff(side, 1)),
    add(add(o.at, beside(flip)), standOff(side, 1)),
  ];
}

interface TagFrame {
  id: string;
  at: Point;
  value: string;
  hw: number;
  hh: number;
  circle: boolean;
}

type DerivedWalls = (e: ResolvedElement) => readonly RWall[] | undefined;

export interface PaperOpeningTags {
  bounds: Bounds;
  frames: readonly TagFrame[];
}

/** The frame can slide along a face or across the interior without changing the four
 * outer reaches the resolver measured. The drawing can then avoid its additional ink
 * without making a different sheet-fit decision. */
function sameReach(a: Point, b: Point, hw: number, hh: number, bounds: Bounds): boolean {
  const same = (x: number, y: number, half: number, lo: number, hi: number): boolean =>
    x === y || (Math.min(x, y) - half >= lo && Math.max(x, y) + half <= hi);
  return same(a.x, b.x, hw, bounds.minX, bounds.maxX) && same(a.y, b.y, hh, bounds.minY, bounds.maxY);
}

/**
 * Place the frames for one storey. Sheet fit uses the walls, openings and preceding frames;
 * the drawing also sees the ink on the page and the immovable room names.
 *
 * Each tag takes its FIRST candidate (see {@link tagCandidates}) when that is clear of every
 * obstacle of the storey — every opening as far as it draws, every straight wall's poché,
 * everything already drawn, every tag already placed — and otherwise the first candidate that
 * is. When none is clear, the first candidate clear of the other TAGS (two tags never overlap,
 * though that place may be over other ink), and only when none is, the first. Tags are placed
 * doors first, then windows, each in element order.
 */
export function openingTagFrames(
  elements: readonly ResolvedElement[],
  sizes: RenderSizes,
  derivedWallsOf: DerivedWalls,
  widthText?: SheetText,
  {
    drawn = [],
    pinned,
    sheet,
    work,
  }: {
    drawn?: readonly SceneNode[];
    pinned?: ReadonlySet<SceneNode>;
    sheet?: PaperOpeningTags;
    work?: GridWork;
  } = {},
): TagFrame[] {
  const { doors, windows } = taggable(elements);
  if (doors.length + windows.length === 0) return [];
  const boxes = floorBoxes(elements);
  const fs = tagFont(sizes);
  const gap = fs * 0.4;
  const out: TagFrame[] = [];

  // The storey's obstacles, in one grid whose cell is a few tags wide.
  const grid = new ObstacleGrid(fs * 6, work);
  const tags = new ObstacleGrid(fs * 6, work);
  for (const e of elements) {
    // A wall-deriving statement's walls (`walls from rooms`) are walls here too (never elements).
    const walls = e.kind === "wall" ? [e as RWall] : (derivedWallsOf(e) ?? []);
    if (walls.length > 0) {
      for (const w of walls) {
        for (const s of segmentsOfWall(w)) {
          const o = wallObstacle(s);
          if (o) grid.add(o);
        }
      }
      continue;
    }
    if (e.kind !== "door" && e.kind !== "window" && e.kind !== "opening") continue;
    const o = e as RDoor | RWindow | ROpening;
    let floorSide: 1 | -1 | 0 = 0;
    if (o.kind === "window" && o.host) {
      const { plus, minus } = wallFaceProbes(o.host, o.at, Math.max(o.host.thickness, 1));
      const p = floorIndex(plus, boxes) >= 0;
      const m = floorIndex(minus, boxes) >= 0;
      floorSide = p === m ? 0 : p ? 1 : -1;
    }
    const z = openingObstacle(o, floorSide, gap);
    if (z) grid.add(z);
  }
  // Everything already drawn that a tag could print over — furniture, stairs, door leaves and
  // panels, dimension lines and numbers, axis lines and bubbles — by each primitive's box (a
  // line by its stroke),
  // filtered the way the room-label pass filters its obstacles: never the floor or the wall
  // fills (the walls are in by segment above), a roof outline or the ground (each boxes the
  // whole site), and never a room's name, which moves off a tag after this pass — unless the
  // author pinned it with `label … at`, which the label pass will not move.
  for (const n of drawn) {
    if (n.layer === "floor" || n.layer === "wallFill" || n.layer === "wallFace") continue;
    if (n.layer === "labels" && !pinned?.has(n)) continue;
    // The annotations pass holds only the lot line here (the tables come after the tags).
    if (n.layer === "annotations") continue;
    if (n.layerName === ROOF_LAYER) continue;
    // The one word the ground draws among the symbols, the `DN` of an `outdoor` surface's steps, is read as a stair's.
    const word = n.layer === "furniture" && n.prim.t === "text";
    if (!word && n.layerName !== undefined && OUTDOOR_LAYERS.includes(n.layerName)) continue;
    if (n.prim.t === "line") {
      // A line is its stroke, not its box: a dimension or an axis line crosses a whole room.
      const l = bandObstacle(n.prim.a, n.prim.b, (n.paint.width ?? 0) / 2);
      if (l) grid.add(l);
      continue;
    }
    const b = primBBox(n.prim);
    if (!b) continue;
    grid.add({
      at: { x: b.x, y: b.y },
      dir: { x: 1, y: 0 },
      n: { x: 0, y: 1 },
      lo: 0,
      hi: b.w,
      plus: b.h,
      minus: 0,
      seen: 0,
    });
  }

  const place = (
    o: RDoor | RWindow,
    ext: (u: Point) => number,
    halfX: number,
    halfY: number,
    nominal?: TagFrame,
  ): Point => {
    const radius = Math.hypot(halfX, halfY);
    const sites = tagCandidates(o, boxes, ext, gap);
    // With no host there is no jamb to try. Keep the authored point first, then
    // try one frame depth above or below it if the page's ink covers that point.
    if (nominal && !o.host) {
      const dy = 2 * halfY + gap;
      sites.push({ x: o.at.x, y: o.at.y - dy }, { x: o.at.x, y: o.at.y + dy });
    }
    const candidates =
      sheet && nominal ? sites.filter((p) => sameReach(p, nominal.at, halfX, halfY, sheet.bounds)) : sites;
    // Strictly clear of everything, else at least clear of every tag already placed (two tags
    // on top of each other read as neither), else the first choice.
    const c =
      candidates.find((p) => grid.clear(p, ext, halfX, halfY, radius)) ??
      candidates.find((p) => tags.clear(p, ext, halfX, halfY, radius)) ??
      candidates[0] ??
      nominal!.at;
    const box = (): Obstacle => ({
      at: c,
      dir: { x: 1, y: 0 },
      n: { x: 0, y: 1 },
      lo: -halfX,
      hi: halfX,
      plus: halfY,
      minus: halfY,
      seen: 0,
    });
    grid.add(box());
    tags.add(box());
    return c;
  };

  let nominalFrames = sheet?.frames;
  const addFrame = (o: RDoor | RWindow, tag: string): void => {
    // A nominal position depends on earlier tags. Rebuild the storey's reservations
    // once if the drawing's opening order differs from the geometry probe's.
    if (sheet && nominalFrames?.[out.length]?.id !== o.id)
      nominalFrames = openingTagFrames(elements, sizes, derivedWallsOf, widthText, { work });
    const nominal = nominalFrames?.[out.length];
    const frame =
      nominal ??
      tagFrame(o.id, widthText ? sizedTag(tag, o.width, widthText) : tag, fs, o.kind === "door" && !widthText);
    const { hw, hh } = frame;
    const at = place(o, frame.circle ? () => hw : (u) => Math.abs(u.x) * hw + Math.abs(u.y) * hh, hw, hh, nominal);
    out.push({ ...frame, at });
  };
  doors.forEach((d, i) => {
    addFrame(d, tagOf("D", i, doors.length));
  });
  windows.forEach((w, i) => {
    addFrame(w, tagOf("W", i, windows.length));
  });
  return out;
}

/** Each measured frame draws two primitives. A sized door uses a shallow box so its
 * longer text does not extend a circle into the doorway. */
export function openingTagNodes(
  elements: readonly ResolvedElement[],
  theme: Theme,
  sizes: RenderSizes,
  drawn: readonly SceneNode[] = [],
  derivedWallsOf: DerivedWalls = () => undefined,
  pinned: ReadonlySet<SceneNode> = new Set(),
  widthText?: SheetText,
  paper?: { bounds: Bounds; frames?: readonly TagFrame[] },
): SceneNode[] {
  // The drawing's placements are charged to its meter (`src/draw-meter.ts`) before each test.
  const work = { charge: (n: number) => chargeDraw(1, n) };
  const sheet =
    widthText && paper
      ? {
          bounds: paper.bounds,
          frames: paper.frames ?? openingTagFrames(elements, sizes, derivedWallsOf, widthText, { work }),
        }
      : undefined;
  const frames = openingTagFrames(elements, sizes, derivedWallsOf, widthText, { drawn, pinned, sheet, work });
  const out: SceneNode[] = [];
  for (const { at, hw, hh, value, circle } of frames) {
    out.push({
      layer: "annotations",
      ...(widthText ? { sizedTagFrame: true as const } : {}),
      prim: circle
        ? { t: "circle", center: at, r: hw }
        : {
            t: "polygon",
            pts: [
              { x: at.x - hw, y: at.y - hh },
              { x: at.x + hw, y: at.y - hh },
              { x: at.x + hw, y: at.y + hh },
              { x: at.x - hw, y: at.y + hh },
            ],
          },
      paint: { fill: theme.bg, stroke: theme.annotation, width: sizes.thin },
      lineWeight: "thin",
    });
    out.push({
      layer: "annotations",
      prim: { t: "text", at, value, size: tagFont(sizes), anchor: "middle", baseline: "central" },
      paint: { fill: theme.annotation },
    });
  }
  return out;
}

/** The functions `compile()` hands the pipeline, so the compiler chunk need not import this file. */
export const OPENING_SCHEDULE = {
  openingRows,
  openingTypeRows,
  openingTagFrames,
  openingTagNodes,
  chargeOpeningTagSetup,
  exteriorDoorCells,
};
