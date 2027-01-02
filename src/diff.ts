/**
 * `diffPlans(sourceA, sourceB)` — a pure, structural semantic diff of two plans.
 *
 * Where {@link import("./describe-full.js").describe} turns one source into *facts*, this
 * turns two sources into the *delta* between them: which rooms were added, removed,
 * resized, moved or relabeled; which doors/windows/openings appeared, vanished, changed
 * width, changed placement rule or were re-hosted; which walls (authored or derived) came, went, moved, resized or
 * changed thickness; which furniture came and went; which roofs and roof windows changed, on every
 * storey (`src/diff-roofs.ts`); and the before/after plan totals. It
 * runs on top of `describe()` plus the walls and opening hosts of the same resolve
 * (`describeWithAutoIds`'s `fabric`), so it inherits the same purity, determinism and
 * never-throw contract. Every loop is one pass per element list with map lookups.
 * Before reading a changed room's outline for the text, charge its curve count to the
 * active step meter. Each side of a pair contributes at most one outline.
 *
 * Pure, synchronous, deterministic. It never throws on bad input: a side that fails
 * to resolve yields `{ ok: false, …empty… }`.
 *
 * Task 4 layers circulation deltas and human-readable summary sentences on top of the
 * {@link PlanDiff} returned here; those fields (`circulation`, `summary`) are present
 * but stay empty in this task. **The exported type shapes are frozen API** — ArchCanvas
 * consumes `PlanDiff` verbatim.
 */

import { outsideConnectors } from "../site-shared/outside-connectors.js";
import { wallCentrelineLength } from "./analyze/quantities.js";
import { hasClosingSegment } from "./geometry.js";
import { failedBodyWidth } from "./analyze/circulation.js";
import { reportedSpaces } from "./analyze/access-graph.js";
import { EXTERIOR_NODE } from "./analyze/rooms.js";
import { roomAreaMm2, roomCurveCount } from "./geometry/room-ring.js";
import { chargeSteps } from "./expr.js";
import { fmtMessage, roundArea, roundAway, roundHundredths } from "./num-format.js";
import type { RRoom } from "./ir.js";
import type {
  DescribeOptions,
  DiffHostFact,
  DiffWallFact,
  RoomSummary,
  SceneSummary,
  WindowSummary,
} from "./describe.js";
import { diffRoomsOf, describeWithAutoIds } from "./describe/diff-summary.js";
import { checkedOptions } from "./plugin-input.js";
import { indexStatements } from "./analyze/depends.js";
import { PlacementRules, type RuleChange, ruleDetail, type RuleSide } from "./analyze/placement-rule.js";
import type { Diagnostic } from "./diagnostics.js";
import { type DiffFabric, diffFabricOf } from "./describe/fabric.js";
import { REVEAL_FACES, revealChange, revealText } from "./elements/reveal.js";
import {
  diffRoofs,
  type RoofChange,
  type RoofDiff,
  roofDetail,
  roofName,
  type RoofWindowChange,
  roofWindowDetail,
} from "./diff-roofs.js";
import {
  EDGE_EPS_MM,
  isMove,
  offsetPhrase,
  plainRing,
  ringTranslationOf,
  sameCoordinate,
  sameRingInPlace,
  translationOf,
} from "./diff-shape.js";
import { keepHalfOf } from "./keep-summary.js";
import { pushAll } from "./many.js";
import { numberedNote, placedOpenings } from "./pair-openings.js";
import { nameOrId } from "./element-name.js";

/** A room's area may drift by this much (m²) before it counts as resized. */
const AREA_EPS_M2 = 0.05;
/** A walk may drift by this much (mm) before it counts as a circulation change. */
const WALK_EPS_MM = 250;
/** A clear width (a pinch, or a blocked room's widest way in) may drift by this much (mm). */
const PINCH_EPS_MM = 50;

export interface RoomChange {
  id: string;
  label?: string;
  /** `moved`: the same shape at another position (appended; it used to read "resized").
   *  `reshaped` (appended, PS0.22): the same area inside the same bounding box, another outline (an L
   *  turned inside its box); it used to be no change at all.
   *  `changed` (appended, RM9.917): it stands where it stood and another rule puts it there. */
  change: "added" | "removed" | "resized" | "relabeled" | "moved" | "reshaped" | "changed";
  areaBeforeM2?: number;
  areaAfterM2?: number;
  /** Signed mm delta of each bbox edge in plan coordinates (after − before); "resized" only. */
  edges?: { top: number; bottom: number; left: number; right: number };
  /** "moved" only: the translation (mm, after − before, +y down) that carries the room's shape
   *  onto its new one, read off the shape's own vertices (or a circle's centre). */
  offset?: { dx: number; dy: number };
  /** "changed", and "relabeled" when the rule changed too: the clause that places it on each side, as
   *  written (`at (4000, 0)`, `right-of a`), at most 80 characters. */
  placementBefore?: string;
  placementAfter?: string;
}
export interface OpeningChange {
  id: string;
  kind: "door" | "window" | "opening";
  /** With unchanged width, `rehosted` means another wall or joined spaces, `changed` another placement rule,
   *  another `reveal` or `frame`, or another `leaf` or `clear opening`. */
  change: "added" | "removed" | "resized" | "rehosted" | "changed";
  /** The placement rule changed on the same wall and between the same spaces, also on a resize. */
  placementChanged?: true;
  widthBeforeMm?: number;
  widthAfterMm?: number;
  /** The spaces it joins (a window: the room it serves), on the side the change reports. */
  between?: string[];
  /** When the wall or placement rule changed, including on a resize: the wall
   *  it stood in before and after, named as a person would (`wall "p"`, `the partition between
   *  "a" and "b"`, `the exterior wall derived from the rooms`; `no wall`), and its relational
   *  placement as written (`between a and b`, `on r.top`) when it has one. Where that reads the same on both
   *  sides and the rule changed, the whole clause that changed, at most 80 characters (`on w at center`). */
  hostBefore?: string;
  hostAfter?: string;
  relationBefore?: string;
  relationAfter?: string;
  /** Present when the spaces it joins changed: {@link between} before the edit. */
  betweenBefore?: string[];
  /** Present when a window's `reveal` or `frame` changed (`change` is `changed` where nothing else did): the clauses
   *  on each side (`reveal outside 100 frame 70`), or `none`. */
  revealBefore?: string;
  revealAfter?: string;
  /** The same of a door's own sizes (`leaf 826 clear opening 765`), or `none`. */
  sizesBefore?: string;
  sizesAfter?: string;
  /** Appended (RM9.575), as on a row of `impact`: no `id=` is written and nothing else tells it apart, so only
   *  the order written pairs it, and the row may compare two different openings. */
  by_number?: true;
}
/**
 * One wall's change (appended section). Authored walls carry their `id`; a wall `walls from
 * rooms` derived has none an author can type, so it is named by its relation (`name`).
 */
export interface WallChange {
  /** How a person names it: `wall "<id>"`, `the partition between "a" and "b"`, … */
  name: string;
  /** The authored id; absent on a derived wall. */
  id?: string;
  /** True on a wall `walls from rooms` derived. */
  derived?: true;
  category: string;
  /** `rethickened`: same line, new thickness. A moved or resized wall whose thickness also
   *  changed carries both thickness fields under its geometric change. */
  change: "added" | "removed" | "moved" | "resized" | "rethickened";
  /** "moved" only: the translation (mm, +y down) carrying its centreline onto the new one. */
  offset?: { dx: number; dy: number };
  /** Centreline length (mm; a closed wall's perimeter, an arc measured on the arc). */
  lengthBeforeMm?: number;
  lengthAfterMm?: number;
  thicknessBeforeMm?: number;
  thicknessAfterMm?: number;
  /** A wall placed by relation that moved or resized because these rooms (after-side ids)
   *  moved or resized: it followed them. */
  follows?: string[];
}
export interface FurnitureChange {
  id: string;
  category: string;
  change: "added" | "removed";
}
export interface CirculationChange {
  roomId: string;
  walkDistanceBeforeMm: number;
  walkDistanceAfterMm: number;
  bottleneckBeforeMm: number;
  bottleneckAfterMm: number;
}
export interface PlanDiff {
  ok: boolean;
  diagnostics: Diagnostic[];
  rooms: RoomChange[];
  openings: OpeningChange[];
  furniture: FurnitureChange[];
  totals: { floorAreaBeforeM2: number; floorAreaAfterM2: number; roomsBefore: number; roomsAfter: number };
  circulation: CirculationChange[]; // populated in Task 4
  summary: string[]; // populated in Task 4
  /** Walls added, removed, moved, resized or re-thickened (appended; authored and derived). */
  walls: WallChange[];
  /** Roofs added, removed, moved, resized or re-pitched, on EVERY storey (appended, RM9.308): roofs
   *  mostly stand above the lowest storey, the only one the lists above cover. */
  roofs: RoofChange[];
  /** Roof windows added, removed, moved, resized or re-hosted, on every storey (appended). */
  roofWindows: RoofWindowChange[];
  /** Present only when the comparison ran out of its step budget: `roofs` and `roofWindows` are then
   *  empty because they were not compared, not because nothing changed. */
  roofsOmitted?: "budget";
}

/** Adapt here (only here) if BBox is min/max-shaped — see plan Task 3 Step 2.
 *  The real `BBox` (src/geometry/rect.ts) is `{ x, y, w, h }` in mm, so this is a
 *  straight edge derivation. */
function edgesOf(b: RoomSummary["bbox"]): { top: number; bottom: number; left: number; right: number } {
  return { top: b.y, bottom: b.y + b.h, left: b.x, right: b.x + b.w };
}

/** The labels that name exactly one room of `rooms` — ALL of them, authored ids included.
 *  An empty label is "no label" (see the rescue below) and never counts. */
function uniqueLabels(rooms: RoomSummary[]): Set<string> {
  const count = new Map<string, number>();
  for (const r of rooms) if (r.label) count.set(r.label, (count.get(r.label) ?? 0) + 1);
  return new Set([...count].filter(([, n]) => n === 1).map(([l]) => l));
}

function matchRooms(
  before: RoomSummary[],
  after: RoomSummary[],
  roomsBefore: StoreySide["rooms"],
  roomsAfter: StoreySide["rooms"],
): Array<[RoomSummary | null, RoomSummary | null]> {
  const pairs: Array<[RoomSummary | null, RoomSummary | null]> = [];
  const unmatchedAfter = new Map(after.map((r) => [r.id, r]));
  // Pass 0 — an id AUTHORED on both sides is the author's own stable key: it pairs first,
  // whatever the labels say (relabelling `id=room_3` from "Bedroom" to "Study" while adding
  // a new "Bedroom" is a relabel plus an add, not a swap). Authored-on-both is a property of
  // the pair, read identically from either side.
  const authoredAfter = new Map<string, RoomSummary>();
  for (const b of after) if (roomsAfter.get(b.id)?._idAuthored) authoredAfter.set(b.id, b);
  const partner = new Map<RoomSummary, RoomSummary>();
  const claimed = new Set<RoomSummary>();
  for (const a of before) {
    const b = roomsBefore.get(a.id)?._idAuthored ? authoredAfter.get(a.id) : undefined;
    if (!b) continue;
    partner.set(a, b);
    claimed.add(b);
  }
  // Pass 1 — every other id may be a false key. An auto-id is POSITIONAL (`room_<n>` numbers
  // rooms in source order), so it shifts the moment a room is inserted or removed ahead of
  // it; and an id authored on ONE side only says nothing about which room it was before
  // (adding `id=hall` to "Hall" while inserting "Kitchen" ahead of it gave the old room_1
  // to Kitchen). So a room left by pass 0 whose non-empty label names exactly one room among
  // ALL rooms on EACH side pairs by that label before any id is consulted — auto or authored.
  // Both conditions read both sides identically, so swapping "before" and "after" yields the
  // same pairs — the antisymmetry law's precondition.
  const uniqBefore = uniqueLabels(before);
  const uniqAfter = uniqueLabels(after);
  const byLabelAfter = new Map<string, RoomSummary>();
  for (const b of after) if (b.label && uniqAfter.has(b.label) && !claimed.has(b)) byLabelAfter.set(b.label, b);
  for (const a of before) {
    if (partner.has(a) || !a.label || !uniqBefore.has(a.label)) continue;
    const b = byLabelAfter.get(a.label);
    if (!b) continue;
    partner.set(a, b);
    claimed.add(b);
  }
  // Both passes claim up front (so no id match below can take an after-room a pair needs),
  // but pairs are EMITTED in the id loop below, in `before` order — a plan whose pairing
  // these passes do not change keeps the change order it had.
  for (const b of claimed) unmatchedAfter.delete(b.id);
  const leftoverBefore: RoomSummary[] = [];
  for (const a of before) {
    const p = partner.get(a);
    if (p) {
      pairs.push([a, p]);
      continue;
    }
    const hit = unmatchedAfter.get(a.id);
    if (hit) {
      pairs.push([a, hit]);
      unmatchedAfter.delete(a.id);
    } else leftoverBefore.push(a);
  }
  // Fallback: positional auto-ids can shift; rescue pairs whose label matches uniquely —
  // on BOTH sides. Checking only the after side made this order-dependent (and so not
  // antisymmetric: `diffPlans(A, B)` could rescue a pair that `diffPlans(B, A)` could
  // not, purely because `leftoverBefore`'s OTHER entries differ by direction). Two
  // same-labelled rooms on either side are an equally real ambiguity — the label alone
  // does not say which pairs with which — so neither side rescues, and every one of them
  // reports as a separate add/remove instead of a guessed match.
  for (const a of leftoverBefore) {
    // `a.label` (not `!== undefined`): an EMPTY label is "no label" everywhere else in
    // this file (the relabel check below reads both sides through `?? ""`), so it must
    // not become a rescue key here either — that would be a second, inconsistent
    // definition of "no label" for the one type this module treats as frozen API.
    const uniqueBefore = !!a.label && leftoverBefore.filter((r) => r.label === a.label).length === 1;
    const byLabel = uniqueBefore ? [...unmatchedAfter.values()].filter((r) => r.label === a.label) : [];
    if (byLabel.length === 1) {
      const b = byLabel[0]!;
      pairs.push([a, b]);
      unmatchedAfter.delete(b.id);
    } else pairs.push([a, null]);
  }
  for (const b of unmatchedAfter.values()) pairs.push([null, b]);
  return pairs;
}

/** One room's circulation verdict, named by the `describe().circulation` key it comes from:
 *  measured (`rooms[]`), blocked by furniture (`blocked[]`) or not measured, with the
 *  model's own reason code (`unmeasured[]`) — or, when that side's `circulation` is null
 *  (no modeled entrance), no model at all. */
type CirculationState =
  | { kind: "measured"; walkMm: number; pinchMm: number }
  | { kind: "blocked"; wayInMm: number; failedWidth?: number }
  | { kind: "unmeasured"; reason: string }
  | { kind: "none" };

const NO_MODEL: CirculationState = { kind: "none" };

/** Every room's verdict on one side; `null` when that side has no circulation model, so
 *  each room reads {@link NO_MODEL}. */
function circulationStates(c: SceneSummary["circulation"]): Map<string, CirculationState> | null {
  if (!c) return null;
  const out = new Map<string, CirculationState>();
  for (const r of c.rooms)
    out.set(r.roomId, { kind: "measured", walkMm: r.walkDistanceMm, pinchMm: r.bottleneckClearWidthMm });
  for (const r of c.blocked ?? []) {
    const failedWidth = failedBodyWidth(r.widestWayInMm, c);
    out.set(r.roomId, { kind: "blocked", wayInMm: r.widestWayInMm, ...(failedWidth ? { failedWidth } : {}) });
  }
  for (const r of c.unmeasured ?? []) out.set(r.roomId, { kind: "unmeasured", reason: r.reason });
  return out;
}

/** Same verdict: both measured (their numbers are `CirculationChange`'s business), both
 *  blocked with the widest way in within the pinch noise floor, both unmeasured for the
 *  same reason, or both without a model. */
function sameVerdict(a: CirculationState, b: CirculationState): boolean {
  if (a.kind === "unmeasured" && b.kind === "unmeasured") return a.reason === b.reason;
  if (a.kind === "blocked" && b.kind === "blocked")
    return a.failedWidth === b.failedWidth && Math.abs(b.wayInMm - a.wayInMm) <= PINCH_EPS_MM;
  return a.kind === b.kind;
}

function statePhrase(s: CirculationState, mm: (v: number) => string): string {
  if (s.kind === "measured") return `${mm(s.walkMm)} (pinch ${mm(s.pinchMm)})`;
  if (s.kind === "blocked")
    return s.failedWidth
      ? `blocked (a body ${mm(s.failedWidth)} wide cannot pass on the grid. Only a point gets through)`
      : `blocked (widest way in ${mm(s.wayInMm)})`;
  if (s.kind === "unmeasured") return `unmeasured (${s.reason})`;
  return "no circulation model";
}

/** A room's move: the same shape (and area) translated, from its floor ring or circle. */
function roomOffset(a: RoomSummary, b: RoomSummary): { dx: number; dy: number } | null {
  if (Math.abs(b.area_m2 - a.area_m2) > AREA_EPS_M2) return null;
  if (a.floor_circle || b.floor_circle) {
    const ca = a.floor_circle;
    const cb = b.floor_circle;
    if (!ca || !cb || Math.abs(cb.r - ca.r) > EDGE_EPS_MM) return null;
    return { dx: cb.cx - ca.cx, dy: cb.cy - ca.cy };
  }
  // Without a vertex written twice or a point on a straight edge: a room moved and written another way moved.
  return ringTranslationOf(
    plainRing(a.floor_polygon, a.floor_arcs ?? []),
    plainRing(b.floor_polygon, b.floor_arcs ?? []),
  );
}

/** Whether a room whose area and bounding box held has another outline (PS0.22). A circle is its
 *  centre and radius, which the box already reads. */
function roomReshaped(a: RoomSummary, b: RoomSummary): boolean {
  if (a.floor_circle || b.floor_circle) return !a.floor_circle !== !b.floor_circle;
  return !sameRingInPlace(a.floor_polygon, b.floor_polygon, a.floor_arcs, b.floor_arcs);
}

/** A wall's move: same closure, same arcs, same points translated. */
function wallOffset({ wall: a }: DiffWallFact, { wall: b }: DiffWallFact): { dx: number; dy: number } | null {
  const arcs = a.arcs?.length ?? 0;
  if (hasClosingSegment(a) !== hasClosingSegment(b) || arcs !== (b.arcs?.length ?? 0)) return null;
  for (let i = 0; i < arcs; i++) {
    const p = a.arcs?.[i];
    const q = b.arcs?.[i];
    if (!p !== !q) return null;
    if (p && q && (Math.abs(p.r - q.r) > EDGE_EPS_MM || Math.abs(p.sweep - q.sweep) > 1e-9)) return null;
  }
  return translationOf(a.points, b.points);
}

/** Centreline length in millimetres. Measure each arc along its curve, not across its chord. */
function wallLength({ wall }: DiffWallFact): number {
  chargeSteps(wall.points.length); // Reserve the segment list before measuring.
  return Math.round(wallCentrelineLength(wall));
}

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** @internal Both diff and impact spell the outside as usual and qualify a room of the same name. */
export function spacesPhrase(s: readonly string[] | undefined): string {
  if (!s?.length) return "nothing";
  const name = (id: string) => (id === EXTERIOR_NODE ? "exterior" : id === "exterior" ? 'room "exterior"' : id);
  return s.map(name).join(" and ");
}

/** `A`, `A and B`, `A, B and C`. */
const listPhrase = (s: readonly string[]) =>
  s.length <= 2 ? s.join(" and ") : `${s.slice(0, -1).join(", ")} and ${s[s.length - 1]}`;

/** A derived wall's centreline as text, whichever end (or, closed, vertex) it is read from, each
 *  coordinate on the 0.001 mm lattice so a sum's last bit decides nothing. It holds no arc:
 *  `walls from rooms` derives straight runs only. */
function centrelineKey({ wall: w }: DiffWallFact): string {
  const closed = hasClosingSegment(w);
  const pts = w.points.map((p) => [keepHalfOf(p.x), keepHalfOf(p.y)] as const);
  const read = (ps: typeof pts): string => {
    let k = 0;
    if (closed)
      ps.forEach(([x, y], i) => {
        if (x < ps[k]![0] || (x === ps[k]![0] && y < ps[k]![1])) k = i;
      });
    return JSON.stringify([w.category, closed, ...ps.slice(k), ...ps.slice(0, k)]);
  };
  const [f, b] = [read(pts), read([...pts].reverse())];
  return f < b ? f : b;
}

/**
 * The before-side walls whose partner has another key, before key to after key. A wall `walls from
 * rooms` derived is named by its rooms, so a renamed, split or merged room renames a wall that
 * stands where it stood. Those no name pairs, pair by the same centreline in the same
 * category, when it is the only one on each side. A wall both renamed and moved stays removed and
 * added. An authored wall with no `id=` is only numbered: {@link renumberedWalls}. A wall whose id
 * is written pairs by it alone. Linear in the walls' points.
 */
function renamedWalls(
  before: readonly DiffWallFact[],
  after: readonly DiffWallFact[],
  numbered: ReadonlyMap<string, string | null>,
): Map<string, string> {
  // Reserve both ends of a confirmed pairing before considering centreline matches.
  const alone = (
    ws: readonly DiffWallFact[],
    others: readonly DiffWallFact[],
    paired: ReadonlySet<string | null> | ReadonlyMap<string, string | null>,
  ): Map<string, string | null> => {
    const named = new Set(others.map((w) => w.key));
    const out = new Map<string, string | null>();
    for (const w of ws) {
      if (w.id !== undefined || named.has(w.key) || paired.has(w.key)) continue;
      const k = centrelineKey(w);
      out.set(k, out.has(k) ? null : w.key);
    }
    return out;
  };
  chargeSteps(numbered.size);
  const b = alone(after, before, new Set(numbered.values()));
  const out = new Map<string, string>();
  for (const [k, from] of alone(before, after, numbered)) {
    const to = b.get(k);
    if (from !== null && to) out.set(from, to);
  }
  return out;
}

/**
 * The before-side walls written without an `id=` whose number says nothing, because one was written
 * ahead of them or taken away (RM9.470): before id to after id, or to `null` for one that is gone.
 * Read only where the two sides use other numbers for a category (within one instance), and only
 * when every wall of the smaller side stands exactly where one alone stands on the other: a row moved
 * by its own pitch while it grew overlaps in part, and keeps pairing by number. A wall whose written
 * id one of them took (`id=partition_1` deleted) is gone too. Linear in the points.
 */
function renumberedWalls(
  before: readonly DiffWallFact[],
  after: readonly DiffWallFact[],
  shiftedRooms?: ReadonlyMap<string, string | null>,
): Map<string, string | null> {
  const groups = new Map<string, [DiffWallFact[], DiffWallFact[]]>();
  for (const [k, ws] of [before, after].entries())
    for (const w of ws) {
      if (!w.auto) continue;
      const series = w.key.replace(/\d+$/, "");
      const g = groups.get(series) ?? [[], []];
      groups.set(series, g);
      g[k]!.push(w);
    }
  // As written: a number shifts without turning the wall round. An arc by its radius and signed length: `cw`
  // and `cw major` share both ends and the radius.
  const at = ({ wall: w }: DiffWallFact): string =>
    JSON.stringify([
      hasClosingSegment(w),
      w.points.map((p) => [keepHalfOf(p.x), keepHalfOf(p.y)]),
      (w.arcs ?? []).map((a) => a && [keepHalfOf(a.r), keepHalfOf(a.r * a.sweep)]),
    ]);
  const out = new Map<string, string | null>();
  for (const [a, b] of groups.values()) {
    if (a.length === 0 || b.length === 0) continue;
    const numbers = new Set(b.map((w) => w.key));
    if (a.length === b.length && a.every((w) => numbers.has(w.key))) {
      reordered(a, b, at, out);
      continue;
    }
    const fewer = new Map((a.length < b.length ? a : b).map((w) => [at(w), w]));
    const more = new Map((a.length < b.length ? b : a).map((w) => [at(w), w]));
    if (fewer.size < Math.min(a.length, b.length) || more.size < Math.max(a.length, b.length)) continue;
    if (![...fewer.keys()].every((k) => more.has(k))) continue;
    const now = a.length < b.length ? more : fewer;
    for (const w of a) out.set(w.key, now.get(at(w))?.key ?? null);
  }
  renumberedRings(before, after, out);
  if (shiftedRooms) renumberedPartitions(before, after, shiftedRooms, out);
  const taken = new Set(out.values());
  for (const w of before) if (!out.has(w.key) && taken.has(w.key)) out.set(w.key, null);
  return out;
}

/** A partition belongs to the unordered pair of rooms, even if another pair now
 *  has its old numbers. Keep the suffix distinguishing runs, splits and duplicate ids.
 *  Read the room ids from follows, since a component qualifies both ids there. */
function renumberedPartitions(
  before: readonly DiffWallFact[],
  after: readonly DiffWallFact[],
  rooms: ReadonlyMap<string, string | null>,
  out: Map<string, string | null>,
): void {
  const pair = (w: DiffWallFact, translate: boolean): string | undefined => {
    if (w.id !== undefined || !Array.isArray(w.follows)) return undefined;
    const [a, b] = w.follows;
    const x = translate ? rooms.get(a!) : a;
    const y = translate ? rooms.get(b!) : b;
    if (x == null || y == null) return undefined;
    return JSON.stringify([w.instance, x < y ? x : y, x < y ? y : x, w.key.match(/[#~@].*$/)?.[0]]);
  };
  chargeSteps(before.length + 2 * after.length);
  const byPair = new Map<string, string>();
  const keys = new Set<string>();
  for (const w of after) {
    const k = pair(w, false);
    if (k !== undefined) {
      byPair.set(k, w.key);
      keys.add(w.key);
    }
  }
  for (const w of before) {
    if (w.id !== undefined || !Array.isArray(w.follows)) continue;
    const k = pair(w, true);
    const to = k === undefined ? undefined : byPair.get(k);
    if (to !== undefined && to !== w.key) out.set(w.key, to);
    else if (to === undefined && keys.has(w.key)) out.set(w.key, null);
  }
}

/**
 * The rings `walls from rooms` derived are numbered in the order derived, so a courtyard that appears or
 * goes gives the others another number (PS0.23). A ring, or a run of one, that does not stand where the
 * wall of its own number stands on the other side is the one wall of its category standing exactly there,
 * when there is one alone on each side; then by its number, as before. Read only within one instance and
 * only where its rings have other numbers on the two sides: an instance placed where another stood has
 * the same numbers, and its rings moved. Linear in the points.
 */
function renumberedRings(
  before: readonly DiffWallFact[],
  after: readonly DiffWallFact[],
  out: Map<string, string | null>,
): void {
  const ring = (w: DiffWallFact): boolean => w.id === undefined && w.follows === "rooms";
  // Instance by instance: a ring is never another instance's, wherever that one stood.
  const groups = new Map<string, [DiffWallFact[], DiffWallFact[]]>();
  for (const [k, ws] of [before, after].entries())
    for (const w of ws) {
      if (!ring(w)) continue;
      const g = groups.get(w.instance ?? "") ?? [[], []];
      groups.set(w.instance ?? "", g);
      g[k]!.push(w);
    }
  for (const [a, b] of groups.values()) {
    // Only where the numbers differ: the same rings that all moved (an instance placed elsewhere) moved.
    const numbers = new Set(b.map((w) => w.key));
    if (a.length === b.length && a.every((w) => numbers.has(w.key))) continue;
    const where = (ws: readonly DiffWallFact[]) => new Map(ws.map((w) => [w.key, centrelineKey(w)]));
    const [wa, wb] = [where(a), where(b)];
    /** The rings of one side that their number does not pair, by where they stand; `null` for two in one place. */
    const loose = (mine: Map<string, string>, theirs: Map<string, string>): Map<string, string | null> => {
      const m = new Map<string, string | null>();
      for (const [key, at] of mine) if (theirs.get(key) !== at) m.set(at, m.has(at) ? null : key);
      return m;
    };
    const now = loose(wb, wa);
    for (const [at, from] of loose(wa, wb)) {
      const to = now.get(at);
      if (from !== null && to) out.set(from, to);
    }
  }
}

/**
 * The same numbers on both sides, written in another order (PS0.23): two declarations exchanged give
 * each wall the other's number. A wall standing exactly where one alone stood is that wall, when the
 * walls so paired hold the same numbers on both sides, so the others keep theirs and a wall that
 * really moved still reads as moved. A row moved by its own pitch pairs numbers the after side lacks
 * among those pairs, and keeps pairing by number. Linear in the points.
 */
function reordered(
  a: readonly DiffWallFact[],
  b: readonly DiffWallFact[],
  at: (w: DiffWallFact) => string,
  out: Map<string, string | null>,
): void {
  const alone = (ws: readonly DiffWallFact[]): Map<string, DiffWallFact | null> => {
    const m = new Map<string, DiffWallFact | null>();
    for (const w of ws) {
      const k = at(w);
      m.set(k, m.has(k) ? null : w);
    }
    return m;
  };
  const now = alone(b);
  const pairs: Array<[string, string]> = [];
  for (const [k, w] of alone(a)) {
    const to = now.get(k);
    if (w && to) pairs.push([w.key, to.key]);
  }
  if (pairs.every(([from, to]) => from === to)) return;
  const from = new Set(pairs.map((p) => p[0]));
  if (!pairs.every((p) => from.has(p[1]))) return;
  for (const [f, t] of pairs) if (f !== t) out.set(f, t);
}

/** The key of a removed wall's row in {@link DiffAreas.wallRows}. */
export const removedWallKey = (id: string): string => `removed\u0000${id}`;

/** The wall key no wall has: what became of a numbered wall that is gone, whose number another took. */
const goneWall = (key: string): string => `${key} (removed)`;

/**
 * The openings an `open between` derived whose rooms were renamed, before id to after id (RM9.470).
 * Such an opening's id is made of its rooms' ids. One no id pairs, pairs with the one that joins the
 * same two rooms as the room pairing reads them, else with the one alone on the same place.
 */
function renamedOpenings(
  before: readonly OpeningLike[],
  after: readonly OpeningLike[],
  hosts: HostSides,
): Map<string, string> {
  const out = new Map<string, string>();
  const alone = (
    os: readonly OpeningLike[],
    others: readonly OpeningLike[],
    side: ReadonlyMap<string, DiffHostFact>,
  ) => {
    const ids = new Set(others.map((o) => o.id));
    return os.filter((o) => side.get(o.id)?.name !== undefined && !ids.has(o.id));
  };
  let a = alone(before, after, hosts.before);
  let b = alone(after, before, hosts.after);
  const pair = (keyA: (o: OpeningLike) => string | undefined, keyB: (o: OpeningLike) => string | undefined): void => {
    const index = (os: readonly OpeningLike[], key: typeof keyA): Map<string | undefined, OpeningLike | null> => {
      const m = new Map<string | undefined, OpeningLike | null>();
      for (const o of os) m.set(key(o), m.has(key(o)) ? null : o);
      return m;
    };
    const [from, to] = [index(a, keyA), index(b, keyB)];
    for (const [k, o] of from) {
      const other = to.get(k);
      if (o && other) out.set(o.id, other.id);
    }
    const taken = new Set(out.values());
    a = a.filter((o) => !out.has(o.id));
    b = b.filter((o) => !taken.has(o.id));
  };
  const joins = (ids: readonly string[]): string => JSON.stringify([...ids].sort());
  pair(
    (o) => joins(pairedSpaces(hosts.spaces.before(o), hosts)),
    (o) => joins(hosts.spaces.after(o)),
  );
  pair(
    (o) => hosts.before.get(o.id)?.place,
    (o) => hosts.after.get(o.id)?.place,
  );
  return out;
}

/**
 * The wall section. Walls pair by their resolved id (a derived wall's internal name is
 * stable while its rooms keep their ids), then as {@link renamedWalls} says; one map lookup per
 * wall, so linear in the wall count. A wall placed by relation that moved or resized while one of its rooms did is
 * listed as FOLLOWING those rooms: `changedRooms` holds every room that moved, resized,
 * appeared or vanished, and a derived ring (which follows the whole room union) lists all of
 * them — at most rings × rooms entries, rings being a handful.
 */
function diffWalls(
  before: readonly DiffWallFact[],
  after: readonly DiffWallFact[],
  changedRooms: ReadonlyMap<string, string>,
  geometricRooms: ReadonlySet<string>,
  wallAfter: HostSides["wallAfter"],
  byLine: ReadonlyMap<string, string>,
  rowOf?: Map<string, WallChange>,
): WallChange[] {
  const out: WallChange[] = [];
  // The key without the `@n` of a repeated id: the id a caller holding the resolved walls has.
  // A removed wall's row has a key of its own: its number can be another wall's on the after side.
  const push = (w: DiffWallFact, row: WallChange): void => {
    out.push(row);
    const id = w.key.replace(/@\d+$/, "");
    rowOf?.set(row.change === "removed" ? removedWallKey(id) : id, row);
  };
  const afterByKey = new Map(after.map((w) => [w.key, w]));
  const head = (w: DiffWallFact): Pick<WallChange, "name" | "id" | "derived" | "category"> => ({
    name: w.name,
    ...(w.id !== undefined ? { id: w.id } : { derived: true as const }),
    category: w.wall.category,
  });
  const followsOf = (w: DiffWallFact): string[] | undefined => {
    if (w.follows === undefined) return undefined;
    const ids = w.follows === "rooms" ? [...changedRooms.keys()] : w.follows.filter((id) => geometricRooms.has(id));
    return ids.length > 0 ? ids : undefined;
  };
  for (const a of before) {
    const key = wallAfter(a.key);
    const b = afterByKey.get(key);
    if (!b) {
      push(a, { ...head(a), change: "removed", lengthBeforeMm: wallLength(a), thicknessBeforeMm: a.wall.thickness });
      continue;
    }
    afterByKey.delete(key);
    const thick =
      a.wall.thickness !== b.wall.thickness
        ? { thicknessBeforeMm: a.wall.thickness, thicknessAfterMm: b.wall.thickness }
        : undefined;
    // A centreline match may start at either end. A room-paired partition can actually move.
    const pairedPartition = Array.isArray(a.follows) && !byLine.has(a.key);
    const off = key === a.key || pairedPartition ? wallOffset(a, b) : { dx: 0, dy: 0 };
    const follows = followsOf(b);
    const tail = { ...(thick ?? {}), ...(follows ? { follows } : {}) };
    if (off && !isMove(off)) {
      if (thick) push(b, { ...head(b), change: "rethickened", ...thick });
    } else if (off) push(b, { ...head(b), change: "moved", offset: off, ...tail });
    else
      push(b, { ...head(b), change: "resized", lengthBeforeMm: wallLength(a), lengthAfterMm: wallLength(b), ...tail });
  }
  for (const b of afterByKey.values())
    push(b, { ...head(b), change: "added", lengthAfterMm: wallLength(b), thicknessAfterMm: b.wall.thickness });
  return out;
}

/** Read the outside as a private node on each side, before pairing rooms or opening ids.
 * A window names only its room. Only a storey with a room named exterior needs the edge index. */
function spacesOf(s: StoreySide["summary"]): (o: OpeningLike) => string[] {
  const outside = Object.hasOwn(s.input_graph, "exterior") ? outsideConnectors(s.access.edges) : undefined;
  return (o) => {
    if (!o.between) return o.room ? [o.room] : [];
    if (o.between[0] !== "exterior" || (outside && !outside.has(o.id))) return o.between;
    return o.between.length === 1 ? [EXTERIOR_NODE] : [EXTERIOR_NODE, o.between[1]!];
  };
}

const pairedSpaces = (spaces: string[], hosts: HostSides) =>
  spaces.map((id) => (id === EXTERIOR_NODE ? id : hosts.roomAfter(id)));

const sameSpaces = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());

/** Structural superset of {@link import("./describe.js").DoorSummary},
 *  `WindowSummary` and `OpeningSummary` — enough to diff any of the three by id. */
interface OpeningLike {
  id: string;
  width: number;
  between?: string[];
  room?: string | null;
  reveal?: WindowSummary["reveal"];
  leaf?: number;
  clear_opening?: number;
}

/** A door's `leaf` and `clear opening` as its statement writes them; `none` with neither. */
const ownSizes = (o: OpeningLike): string =>
  [o.leaf ? `leaf ${fmtMessage(o.leaf)}` : "", o.clear_opening ? `clear opening ${fmtMessage(o.clear_opening)}` : ""]
    .filter(Boolean)
    .join(" ") || "none";

/** A window's `reveal` and `frame` as its statement writes them, each number as it prints; `none` with neither. */
function framePlace(r: WindowSummary["reveal"], room: (id: string) => string): string {
  if (!r) return "none";
  const from = r.from === undefined || REVEAL_FACES.includes(r.from) ? r.from : room(r.from);
  return revealText({ from, mm: r.mm, frame: r.frame_mm, drawn: r.frame_default ? undefined : true });
}

/** Both sides' opening hosts, and how each side names a wall key. */
interface HostSides {
  spaces: { before: (o: OpeningLike) => string[]; after: (o: OpeningLike) => string[] };
  before: ReadonlyMap<string, DiffHostFact>;
  after: ReadonlyMap<string, DiffHostFact>;
  wallName: { before: (key: string | null) => string; after: (key: string | null) => string };
  /** A before-side room id as the after side names the room it paired with (itself when unpaired). */
  roomAfter: (id: string) => string;
  /** A before-side wall key as the after side keys the wall it paired with (itself when unpaired). */
  wallAfter: (key: string) => string;
}

/** The change of an opening's placement rule; not one of its numbers alone where it slid, which is a move. */
function openingRule(
  rules: PlacementRules,
  a: DiffHostFact["element"],
  b: DiffHostFact["element"],
): RuleChange | undefined {
  const rule = rules.changed(a, b);
  const moved = !sameCoordinate(a.at.x, b.at.x) || !sameCoordinate(a.at.y, b.at.y);
  return rule?.numbers && moved ? undefined : rule;
}

function diffOpenings(
  kind: "door" | "window" | "opening",
  before: OpeningLike[],
  after: OpeningLike[],
  hosts: HostSides,
  rules: PlacementRules,
  renames: ReadonlyMap<string, string> = new Map(),
  moves: ReadonlyMap<string, string | null> = new Map(),
): OpeningChange[] {
  const out: OpeningChange[] = [];
  const afterById = new Map(after.map((o) => [o.id, o]));
  for (const a of before) {
    const renamed = renames.get(a.id);
    const to = moves.get(a.id);
    const id = renamed ?? to ?? a.id;
    const b = to === null ? undefined : afterById.get(id);
    if (!b) {
      out.push({ id: a.id, kind, change: "removed", widthBeforeMm: a.width, between: a.between });
      continue;
    }
    afterById.delete(id);
    // The host: the wall it stands in (paired by key, like the wall section) and the host
    // part of a relational placement as written; and the spaces it joins.
    const ha = hosts.before.get(a.id);
    const hb = hosts.after.get(b.id);
    const wallA = ha?.wall ?? null;
    const wallB = hb?.wall ?? null;
    // A renamed `open between` still stands on the boundary its rooms share, which has their names.
    const wallMoved = renamed === undefined && (wallA === null ? null : hosts.wallAfter(wallA)) !== wallB;
    const rule = renamed === undefined && ha && hb ? openingRule(rules, ha.element, hb.element) : undefined;
    const sa = hosts.spaces.before(a);
    const sb = hosts.spaces.after(b);
    // Compared through the room pairing: under a shifted auto-id the same id names another
    // room, so a before-side room id is read as its after-side partner's.
    const spacesMoved = !sameSpaces(pairedSpaces(sa, hosts), sb);
    const placementChanged = rule !== undefined && !wallMoved && !spacesMoved;
    const relations = [ha?.relation, hb?.relation];
    const written = renamed === undefined && rule && relations[0] !== relations[1];
    const [wasPlaced, isPlaced] = placementChanged && !written ? [rule.before, rule.after] : relations;
    const now = framePlace(b.reveal, (id) => id);
    const revealMoved = framePlace(a.reveal, hosts.roomAfter) !== now;
    const sizes = [ownSizes(a), ownSizes(b)] as const;
    const resized = sizes[0] !== sizes[1];
    const extra: Partial<OpeningChange> = {
      ...(placementChanged ? { placementChanged: true as const } : {}),
      ...(wallMoved || placementChanged || written
        ? {
            hostBefore: hosts.wallName.before(wallA),
            hostAfter: hosts.wallName.after(wallB),
            ...(wasPlaced !== undefined ? { relationBefore: wasPlaced } : {}),
            ...(isPlaced !== undefined ? { relationAfter: isPlaced } : {}),
          }
        : {}),
      ...(spacesMoved ? { betweenBefore: sa } : {}),
      ...(revealMoved ? { revealBefore: framePlace(a.reveal, (id) => id), revealAfter: now } : {}),
      ...(resized ? { sizesBefore: sizes[0], sizesAfter: sizes[1] } : {}),
    };
    if (a.width !== b.width)
      out.push({
        id,
        kind,
        change: "resized",
        widthBeforeMm: a.width,
        widthAfterMm: b.width,
        between: b.between ? sb : undefined,
        ...extra,
      });
    else if (wallMoved || placementChanged || spacesMoved || revealMoved || resized)
      out.push({
        id,
        kind,
        change: wallMoved || spacesMoved ? "rehosted" : "changed",
        widthBeforeMm: a.width,
        widthAfterMm: b.width,
        between: sb,
        ...extra,
      });
  }
  for (const b of afterById.values())
    out.push({ id: b.id, kind, change: "added", widthAfterMm: b.width, between: b.between });
  return out;
}

/**
 * Diff two ArchLang sources into a {@link PlanDiff}. Never throws: if either side
 * fails to resolve, returns `{ ok: false, …empty arrays… }` with the collected
 * error diagnostics.
 *
 * @example
 * const d = diffPlans(oldSrc, newSrc);
 * if (d.ok) for (const r of d.rooms) console.log(r.id, r.change);
 */
export function diffPlans(sourceA: string, sourceB: string, opts: DescribeOptions = {}): PlanDiff {
  return diffSides(sourceA, sourceB, opts, opts);
}

/** A room's (or the plan's) area and net area on one side, as `describe()` gives them (m²). */
export interface AreaFact {
  area_m2: number;
  net_area_m2?: number;
}

/** @internal A change keeps the measurements of the actual pair, even if its ids shifted.
 *  Only the published hundredths enter the structured report. */
export interface RoomPair {
  before?: AreaFact;
  after?: AreaFact;
  beforeMm2?: number;
  afterMm2?: number;
  relabeled?: true;
  /** The two rooms' `floor_offset`, when it changed. */
  floor?: FloorChange;
}

/** @internal A `floor_offset` before and after, 0 where none is written. */
export type FloorChange = readonly [before: number, after: number];

/** @internal */
export function floorChange(a: RRoom | undefined, b: RRoom | undefined): { floor?: FloorChange } {
  const [before, after] = [a?.floorOffset ?? 0, b?.floorOffset ?? 0];
  return before === after ? {} : { floor: [before, after] };
}

/**
 * @internal The areas behind a diff (RM9.46), for `impact --json`, all `describe()`'s own figures
 * (rounded to 0.01 m²) off the lowest storey, as `changed[]` reads it:
 * - `pairs`: for each {@link RoomChange} this diff reports (by the object itself), the two rooms
 *   {@link matchRooms} paired for it. A room row `impact` takes from the diff reads these, so its
 *   areas are the very rooms its `detail` describes, however assigned ids shifted. `relabeled` when
 *   those two rooms have different labels.
 * - `rooms`: each side's rooms by id (the first of a repeated id, as `impact` reads elements), for
 *   a room row `impact` classifies itself (added or removed by id, or changed in another field).
 * - `totals`: each side's floor area and net floor area.
 * - `wallRows`: each wall row by the resolved id it stands for; a removed wall's by {@link removedWallKey}
 *   of its before-side id, which can be another wall's id on the after side.
 *   A derived wall's name does not tell two instances of a component apart; its id does.
 * - `renames`: the rooms ({@link matchRooms}), numbered walls ({@link renumberedWalls}) and the openings ({@link renamedOpenings}) paired
 *   by something else than their id.
 * - `openings`: the opening rows again, with some paired as the caller says (RM9.509): before id to after
 *   id, or to `null` for one that is gone.
 * - `roofs`: the roof comparison behind `roofs` and `roofWindows` (RM9.308), with its pairs.
 * - `storey`: the same for one level, on demand (RM9.504).
 */
export interface DiffAreas {
  pairs: Map<RoomChange, RoomPair>;
  rooms: { before: Map<string, AreaFact>; after: Map<string, AreaFact> };
  totals: { before: AreaFact; after: AreaFact };
  wallRows: Map<string, WallChange>;
  renames?: {
    rooms: ReadonlyMap<string, string | null>;
    walls: ReadonlyMap<string, string | null>;
    openings: ReadonlyMap<string, string>;
  };
  openings?: (moves: ReadonlyMap<string, string | null>) => OpeningChange[];
  /** The placement rules of the storey on both sides, for the kinds this diff has no row for (RM9.917). */
  rules?: PlacementRules;
  roofs?: RoofDiff;
  /** The same comparison of one level both sides have (RM9.504): roofs and further storeys left out. */
  storey?: (level: number) => { diff: StoreyDiff; areas: DiffAreas } | undefined;
}

/** @internal The lists of a {@link PlanDiff} `impact` reads. */
export type StoreyDiff = Pick<PlanDiff, "rooms" | "openings" | "walls">;

/** @internal A {@link DiffAreas} for the diff to fill in. */
export const emptyAreas = (): DiffAreas => ({
  pairs: new Map(),
  rooms: { before: new Map(), after: new Map() },
  totals: { before: { area_m2: 0 }, after: { area_m2: 0 } },
  wallRows: new Map(),
});

const roomArea = (r: RoomSummary): AreaFact => ({
  area_m2: r.area_m2,
  ...(r.net_area_m2 !== undefined ? { net_area_m2: r.net_area_m2 } : {}),
});
const totalArea = (s: Pick<SceneSummary, "totals">): AreaFact => ({
  area_m2: s.totals?.floor_area_m2 ?? 0,
  ...(s.totals?.net_floor_area_m2 !== undefined ? { net_area_m2: s.totals.net_floor_area_m2 } : {}),
});

/** `after − before`, rounded as `describe()` rounds an area, so `0.1 + 0.2` reads `0.3`. */
export const areaDelta = (before: number, after: number): number => roundHundredths(after - before);

/** What {@link diffStorey} reads of one storey of one side. */
interface StoreySide {
  summary: Pick<SceneSummary, "rooms" | "doors" | "windows" | "openings" | "totals" | "input_graph" | "access">;
  rooms: ReturnType<typeof diffRoomsOf>;
  fabric: DiffFabric;
  rule: RuleSide;
}

/** The rooms, openings and walls of one storey, written into `base`; returns the rooms it paired, and
 *  the names of those that changed other than in label.
 *  With `areas`, also fills in the areas and pairs behind them ({@link DiffAreas}). */
function diffStorey(
  base: Pick<PlanDiff, "rooms" | "openings" | "walls">,
  { summary: before, rooms: roomsBefore, fabric: fabricBefore, rule: ruleBefore }: StoreySide,
  { summary: after, rooms: roomsAfter, fabric: fabricAfter, rule: ruleAfter }: StoreySide,
  areas?: DiffAreas,
): { pairs: ReturnType<typeof matchRooms>; changedRooms: ReadonlyMap<string, string> } {
  const pairs = matchRooms(before.rooms, after.rooms, roomsBefore, roomsAfter);
  const pairedAfter = new Map<string, string | null>();
  // A before room with no partner maps to a name no after-side room can carry, so a door
  // into a removed room never reads as joining an added one that reused its id.
  let shifted = false;
  for (const [a, b] of pairs) {
    if (!a) continue;
    pairedAfter.set(a.id, b?.id ?? null);
    if (b && a.id !== b.id) shifted = true;
  }
  const renumbered = renumberedWalls(fabricBefore.walls, fabricAfter.walls, shifted ? pairedAfter : undefined);
  const rules = new PlacementRules([ruleBefore, ruleAfter], pairedAfter, renumbered);
  if (areas) {
    areas.rules = rules;
    areas.totals = { before: totalArea(before), after: totalArea(after) };
    for (const [side, rooms] of [
      [areas.rooms.before, before.rooms],
      [areas.rooms.after, after.rooms],
    ] as const)
      for (const r of rooms) if (!side.has(r.id)) side.set(r.id, roomArea(r));
  }
  function measured(rooms: StoreySide["rooms"], id: string): number {
    const room = rooms.get(id)!;
    chargeSteps(roomCurveCount(room));
    return roomAreaMm2(room);
  }
  for (const [a, b] of pairs) {
    const pushed = base.rooms.length;
    pushRoomChange(a, b);
    const row = base.rooms[pushed];
    if (areas && row)
      areas.pairs.set(row, {
        ...(a ? { before: roomArea(a) } : {}),
        ...(b ? { after: roomArea(b) } : {}),
        ...(a && row.areaBeforeM2 !== undefined ? { beforeMm2: measured(roomsBefore, a.id) } : {}),
        ...(b && row.areaAfterM2 !== undefined ? { afterMm2: measured(roomsAfter, b.id) } : {}),
        ...(a && b && (a.label ?? "") !== (b.label ?? "") ? { relabeled: true as const } : {}),
        ...(a && b ? floorChange(roomsBefore.get(a.id), roomsAfter.get(b.id)) : {}),
      });
  }
  function pushRoomChange(a: RoomSummary | null, b: RoomSummary | null): void {
    if (a && !b) base.rooms.push({ id: a.id, label: a.label, change: "removed", areaBeforeM2: a.area_m2 });
    else if (!a && b) base.rooms.push({ id: b.id, label: b.label, change: "added", areaAfterM2: b.area_m2 });
    else if (a && b) {
      const ea = edgesOf(a.bbox);
      const eb = edgesOf(b.bbox);
      const edges = {
        top: eb.top - ea.top,
        bottom: eb.bottom - ea.bottom,
        left: eb.left - ea.left,
        right: eb.right - ea.right,
      };
      const geometryChanged =
        Math.abs(b.area_m2 - a.area_m2) > AREA_EPS_M2 || Object.values(edges).some((v) => Math.abs(v) > EDGE_EPS_MM);
      // A pure move — the same shape translated — is a move, not a "+0.0 m²" resize. The
      // offset comes from the floor ring's (or circle's) own vertices, never the bbox.
      const offset = geometryChanged ? roomOffset(a, b) : null;
      if (offset && isMove(offset)) base.rooms.push({ id: b.id, label: b.label, change: "moved", offset });
      else if (geometryChanged)
        base.rooms.push({
          id: b.id,
          label: b.label,
          change: "resized",
          areaBeforeM2: a.area_m2,
          areaAfterM2: b.area_m2,
          edges,
        });
      // Same area, same box, another outline (PS0.22): read off the floor ring's own vertices.
      else if (roomReshaped(a, b)) base.rooms.push({ id: b.id, label: b.label, change: "reshaped" });
      else {
        const [ra, rb] = [roomsBefore.get(a.id), roomsAfter.get(b.id)];
        const rule = ra && rb && rules.changed(ra, rb);
        const change = (a.label ?? "") !== (b.label ?? "") ? "relabeled" : "changed";
        const placed = rule ? { placementBefore: rule.before, placementAfter: rule.after } : {};
        if (rule || change === "relabeled") base.rooms.push({ id: b.id, label: b.label, change, ...placed });
      }
    }
  }

  const wallsByKey = (ws: readonly DiffWallFact[]) => new Map(ws.map((w) => [w.key, w.name]));
  const namesBefore = wallsByKey(fabricBefore.walls);
  const namesAfter = wallsByKey(fabricAfter.walls);
  const byLine = renamedWalls(fabricBefore.walls, fabricAfter.walls, renumbered);
  const hosts: HostSides = {
    spaces: { before: spacesOf(before), after: spacesOf(after) },
    wallAfter: (key) => renumbered.get(key) ?? (renumbered.has(key) ? goneWall(key) : (byLine.get(key) ?? key)),
    roomAfter: (id) => pairedAfter.get(id) ?? (pairedAfter.has(id) ? `${id} (removed)` : id),
    before: fabricBefore.hosts,
    after: fabricAfter.hosts,
    wallName: {
      before: (k) => (k === null ? "no wall" : (namesBefore.get(k) ?? `wall "${k}"`)),
      after: (k) => (k === null ? "no wall" : (namesAfter.get(k) ?? `wall "${k}"`)),
    },
  };
  const openRenames = renamedOpenings(before.openings, after.openings, hosts);
  const openings = (moves?: ReadonlyMap<string, string | null>): OpeningChange[] => [
    ...diffOpenings("door", before.doors, after.doors, hosts, rules, undefined, moves),
    ...diffOpenings("window", before.windows, after.windows, hosts, rules, undefined, moves),
    ...diffOpenings("opening", before.openings, after.openings, hosts, rules, openRenames, moves),
  ];
  if (areas) {
    areas.renames = { rooms: pairedAfter, walls: renumbered, openings: openRenames };
    areas.openings = openings;
  }
  base.openings = openings();

  // Rooms whose geometry changed, by after-side id (a removed room by its before id), with
  // the name a sentence gives them; the wall section lists a relational wall as following them.
  const changedRooms = new Map<string, string>();
  const geometricRooms = new Set<string>();
  for (const r of base.rooms) {
    if (r.change === "relabeled" || r.change === "changed") continue;
    changedRooms.set(r.id, nameOrId(r));
    if (r.change === "moved" || r.change === "resized" || r.change === "reshaped") geometricRooms.add(r.id);
  }
  base.walls = diffWalls(
    fabricBefore.walls,
    fabricAfter.walls,
    changedRooms,
    geometricRooms,
    hosts.wallAfter,
    byLine,
    areas?.wallRows,
  );
  return { pairs, changedRooms };
}

/** One side of a diff, resolved. */
type Resolved = ReturnType<typeof describeWithAutoIds> & Pick<StoreySide, "rule">;

function resolvedSide(source: string, opts: DescribeOptions): Resolved {
  opts = checkedOptions(opts);
  const side = describeWithAutoIds(source, opts);
  const { plan, ir } = side.resolved;
  return { ...side, rule: { plan, ir, index: plan && indexStatements(plan, opts.plugins) } };
}

/**
 * The comparison of level `n` with level `n`, for `impact`'s storeys above the lowest (RM9.504), or
 * undefined where a side has no such level. Both resolves are the ones the diff was made from.
 */
function storeyDiffs(a: Resolved, b: Resolved): NonNullable<DiffAreas["storey"]> {
  const read = (s: typeof a, level: number): StoreySide | undefined => {
    const summary = s.summary.levels?.find((l) => l.level === level);
    const ir = s.resolved.levels.find((l) => l.level === level)?.ir;
    return summary && ir && { summary, rooms: diffRoomsOf(ir), fabric: diffFabricOf(ir), rule: { ...s.rule, ir } };
  };
  return (level) => {
    const [sa, sb] = [read(a, level), read(b, level)];
    if (!sa || !sb) return undefined;
    const diff: StoreyDiff = { rooms: [], openings: [], walls: [] };
    const areas = emptyAreas();
    diffStorey(diff, sa, sb, areas);
    return { diff, areas };
  };
}

/**
 * @internal {@link diffPlans} with each side read under its own options: `arch impact --against`
 * resolves each file's `import`s against its own directory. With `areas`, also fills in the
 * areas behind the diff ({@link DiffAreas}) when both sides resolve and retains EXTERIOR_NODE
 * on paired openings for impact's dependency walk. Not public API.
 */
export function diffSides(
  sourceA: string,
  sourceB: string,
  optsA: DescribeOptions,
  optsB: DescribeOptions,
  areas?: DiffAreas,
): PlanDiff {
  const same = optsA === optsB;
  optsA = checkedOptions(optsA);
  optsB = same ? optsA : checkedOptions(optsB);
  const sideA = resolvedSide(sourceA, optsA);
  const sideB = resolvedSide(sourceB, optsB);
  const { summary: before, fabric: fabricBefore } = sideA;
  const { summary: after, fabric: fabricAfter } = sideB;
  const base: PlanDiff = {
    ok: before.ok && after.ok,
    diagnostics: [...before.diagnostics, ...after.diagnostics].filter((d) => d.severity === "error"),
    rooms: [],
    openings: [],
    furniture: [],
    totals: {
      floorAreaBeforeM2: before.totals?.floor_area_m2 ?? 0,
      floorAreaAfterM2: after.totals?.floor_area_m2 ?? 0,
      roomsBefore: before.totals?.rooms ?? 0,
      roomsAfter: after.totals?.rooms ?? 0,
    },
    circulation: [],
    summary: [],
    walls: [],
    roofs: [],
    roofWindows: [],
  };
  if (!base.ok) return base;

  const own: DiffAreas = areas ?? emptyAreas();
  const { pairs, changedRooms } = diffStorey(base, sideA, sideB, own);
  if (areas) areas.storey = storeyDiffs(sideA, sideB);
  else {
    // `impact` pairs these itself, beside the elements it re-keys.
    const placed = placedOpenings(sideA.resolved, sideB.resolved, (side) =>
      side === sideA.resolved ? sideA.rule.index : sideB.rule.index,
    );
    if (placed?.moves.size) base.openings = own.openings!(placed.moves);
    placed?.mark(base.openings);
  }

  const afterFurn = new Map(after.furniture.map((f) => [f.id, f]));
  for (const f of before.furniture) {
    if (!afterFurn.delete(f.id)) base.furniture.push({ id: f.id, category: f.category, change: "removed" });
  }
  for (const f of afterFurn.values()) base.furniture.push({ id: f.id, category: f.category, change: "added" });

  const roofs = diffRoofs({ ...sideA.resolved, plugins: optsA.plugins }, { ...sideB.resolved, plugins: optsB.plugins });
  base.roofs = roofs.roofs;
  base.roofWindows = roofs.windows;
  if (roofs.omitted) base.roofsOmitted = roofs.omitted;
  if (areas) areas.roofs = roofs;

  const name = (id: string, label?: string) => nameOrId({ id, label });
  const mm = (v: number) => `${roundAway(v)} mm`;
  const m2 = (mm2: number) => `${roundArea(mm2, 10).toFixed(1)} m²`;

  // A room's circulation is compared against its MATCHED room (the pairing above), not
  // whatever room holds the same id on the other side: under a shifted auto-id the same id
  // names a different room, and comparing by id reported one room's walk against another's.
  const partnerOf = new Map<string, RoomSummary>();
  for (const [a, b] of pairs) if (a && b) partnerOf.set(a.id, b);
  const stateSentences: string[] = [];

  if (before.circulation && after.circulation) {
    const afterByRoom = new Map(after.circulation.rooms.map((r) => [r.roomId, r]));
    for (const a of before.circulation.rooms) {
      const partner = partnerOf.get(a.roomId);
      const b = partner ? afterByRoom.get(partner.id) : undefined;
      // Not measured on the after side: a state change (blocked/unmeasured), reported below.
      if (!partner || !b) continue;
      if (
        Math.abs(b.walkDistanceMm - a.walkDistanceMm) > WALK_EPS_MM ||
        Math.abs(b.bottleneckClearWidthMm - a.bottleneckClearWidthMm) > PINCH_EPS_MM
      ) {
        base.circulation.push({
          roomId: partner.id,
          walkDistanceBeforeMm: a.walkDistanceMm,
          walkDistanceAfterMm: b.walkDistanceMm,
          bottleneckBeforeMm: a.bottleneckClearWidthMm,
          bottleneckAfterMm: b.bottleneckClearWidthMm,
        });
      }
    }
  }

  // A matched room whose verdict differs — measured on one side and blocked/unmeasured on
  // the other, unmeasured for a different reason, blocked on both with a different widest
  // way in, or with no circulation model at all on one side (an entrance added or removed)
  // — has no `CirculationChange`: that shape is frozen API and carries two walks, which such
  // a room does not have. It used to vanish from the diff entirely; it is reported here as a
  // sentence built from each side's own verdict (`rooms[]`, `blocked[]` or `unmeasured[]`,
  // which are total over the plan's rooms whenever `circulation` is non-null).
  const beforeState = circulationStates(before.circulation);
  const afterState = circulationStates(after.circulation);
  if (beforeState || afterState) {
    for (const [a, b] of pairs) {
      if (!a || !b) continue;
      const sa = beforeState ? beforeState.get(a.id) : NO_MODEL;
      const sb = afterState ? afterState.get(b.id) : NO_MODEL;
      if (!sa || !sb || sameVerdict(sa, sb)) continue;
      stateSentences.push(`Walk to ${b.id}: ${statePhrase(sa, mm)} → ${statePhrase(sb, mm)}`);
    }
  }

  for (const r of base.rooms) {
    const pair = own.pairs.get(r)!;
    if (r.change === "added") base.summary.push(`Added ${name(r.id, r.label)} (${m2(pair.afterMm2!)})`);
    else if (r.change === "removed") base.summary.push(`Removed ${name(r.id, r.label)} (${m2(pair.beforeMm2!)})`);
    else if (r.change === "relabeled") base.summary.push(`Relabeled ${r.id} to "${r.label ?? ""}"`);
    else if (r.change === "changed")
      base.summary.push(
        `${name(r.id, r.label)} ${ruleDetail({ before: r.placementBefore!, after: r.placementAfter! })}`,
      );
    else if (r.change === "moved") base.summary.push(`Moved ${name(r.id, r.label)} ${offsetPhrase(r.offset!)}`);
    else if (r.change === "reshaped") base.summary.push(`Reshaped ${name(r.id, r.label)} (same area, same extent)`);
    else {
      const delta = pair.afterMm2! - pair.beforeMm2!;
      const edge = Object.entries(r.edges!).reduce((m, e) => (Math.abs(e[1]) > Math.abs(m[1]) ? e : m));
      const edgeNote =
        Math.abs(edge[1]) > EDGE_EPS_MM ? `; ${edge[0]} edge ${edge[1] > 0 ? "+" : ""}${mm(edge[1])}` : "";
      base.summary.push(`${name(r.id, r.label)} ${delta >= 0 ? "+" : "-"}${m2(Math.abs(delta))}${edgeNote}`);
    }
  }
  for (const o of base.openings) {
    // Named as written: a derived `open between` opening by its clause, never its internal id
    // (`A|B:open`); every other opening by kind and id, as these sentences always did.
    const side = o.change === "removed" ? fabricBefore : fabricAfter;
    const who = side.hosts.get(o.id)?.name ?? `${o.kind} ${o.id}`;
    if (o.change === "added") base.summary.push(`Added ${who} (${mm(o.widthAfterMm!)})`);
    else if (o.change === "removed") base.summary.push(`Removed ${who}`);
    else {
      if (o.change === "resized") base.summary.push(`${who} width ${mm(o.widthBeforeMm!)} → ${mm(o.widthAfterMm!)}`);
      // Appended after the entry's own width line: its host and the spaces it joins.
      if (o.hostBefore !== undefined) {
        const was = o.relationBefore ?? o.hostBefore;
        const now = o.relationAfter ?? o.hostAfter!;
        const host = was !== now ? `${was} → ${now}` : `${o.hostBefore} → ${o.hostAfter}`;
        base.summary.push(`${who} ${o.placementChanged ? "placement rule changed" : "re-hosted"}: ${host}`);
      }
      if (o.betweenBefore !== undefined)
        base.summary.push(`${who} joins ${spacesPhrase(o.betweenBefore)} → ${spacesPhrase(o.between)}`);
      if (o.revealBefore !== undefined) base.summary.push(`${who} ${revealChange(o.revealBefore, o.revealAfter!)}`);
      if (o.sizesBefore !== undefined) base.summary.push(`${who} leaf sizes: ${o.sizesBefore} → ${o.sizesAfter}`);
      // Only diffPlans publishes these arrays. Added and removed rows already have the wire spelling.
      if (!areas) {
        if (o.betweenBefore) o.betweenBefore = reportedSpaces(o.betweenBefore);
        if (o.between) o.between = reportedSpaces(o.between);
      }
    }
  }
  const numbered = numberedNote(base.openings);
  if (numbered) base.summary.push(numbered);
  for (const f of base.furniture)
    base.summary.push(`${f.change === "added" ? "Added" : "Removed"} ${f.category} ${f.id}`);
  // The wall section's sentences, appended after every existing block and before the
  // trailing "Walk to" block. A wall that followed a room says so, naming the room as the
  // room sentence above does.
  for (const w of base.walls) {
    const following = w.follows ? `, following ${listPhrase(w.follows.map((id) => changedRooms.get(id) ?? id))}` : "";
    const thick =
      w.thicknessBeforeMm !== undefined && w.thicknessAfterMm !== undefined
        ? `; thickness ${mm(w.thicknessBeforeMm)} → ${mm(w.thicknessAfterMm)}`
        : "";
    if (w.change === "added")
      base.summary.push(
        `Added ${w.name} (${w.category}, ${mm(w.lengthAfterMm!)} long, ${mm(w.thicknessAfterMm!)} thick)`,
      );
    else if (w.change === "removed") base.summary.push(`Removed ${w.name}`);
    else if (w.change === "moved") base.summary.push(`Moved ${w.name} ${offsetPhrase(w.offset!)}${following}${thick}`);
    else if (w.change === "resized")
      base.summary.push(
        `${capitalise(w.name)} ${mm(w.lengthBeforeMm!)} → ${mm(w.lengthAfterMm!)} long${following}${thick}`,
      );
    else base.summary.push(`${capitalise(w.name)} thickness ${mm(w.thicknessBeforeMm!)} → ${mm(w.thicknessAfterMm!)}`);
  }
  // The roof sections' sentences, appended after the walls' the same way.
  for (const r of base.roofs) base.summary.push(`${capitalise(roofName("roof", r))}: ${roofDetail(r, roofs)}`);
  for (const w of base.roofWindows)
    base.summary.push(`${capitalise(roofName("roof window", w))}: ${roofWindowDetail(w, roofs)}`);
  if (base.roofsOmitted) base.summary.push("Roofs and roof windows not compared (comparison budget exhausted)");
  for (const c of base.circulation) {
    base.summary.push(
      `Walk to ${c.roomId}: ${mm(c.walkDistanceBeforeMm)} → ${mm(c.walkDistanceAfterMm)} (pinch ${mm(c.bottleneckBeforeMm)} → ${mm(c.bottleneckAfterMm)})`,
    );
  }
  // After the measured deltas, still inside the trailing "Walk to" block.
  pushAll(base.summary, stateSentences);

  return base;
}
