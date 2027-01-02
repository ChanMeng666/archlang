/**
 * Which drawn ground is closed off from the street: whether a door onto a lawn is a way in
 * (card RM1.3e, ruling RM-D438).
 *
 * **What closes ground.** The lines of the kinds whose `barrier` facet is set (a `wall`, a `fence`)
 * and the edge of visible `water`. A fixture whose catalogue entry says `passage` (a `garden_gate`)
 * opens its full width on a fence that meets its closed leaf within 1 mm. A door or cased
 * opening with no room on either side (one in a garden wall) opens its wall. A gap narrower than a
 * body ({@link MIN_GAP_MM}) at a barrier's loose end is no way through; an end that stands on another
 * barrier is not loose. Ground nobody drew is not closed: a person may cross it.
 *
 * **When a door loses its way in.** The storey draws a street or a path (a surface whose kind is a
 * `route`: `paving`, `driveway`, `gravel`), the door opens onto drawn ground, and the barriers shut
 * that ground in, all round, in a region where no route is seen. The unbounded region is never
 * closed: past the drawing's edge nothing is known. A stair, elevator or escalator that stands on the
 * ground, in no room, leads out of it, so its region is open (a basement's sunken yard with a stair up to
 * the street). On a storey with no route drawn only its own walls close ground, drawn or not: the courts of
 * {@link walledCourts} (RM9.613), {@link StoreyGround.courts}.
 *
 * **How.** Every surface edge and barrier is cut at every other, which divides the plane into faces.
 * Faces that share a piece no barrier stands on are one region. Exact on straight edges; an arc is
 * walked as chords within a quarter of its wall's thickness. The surface seen in a face is the topmost
 * one, the reading `unwalkableGroundAt` has. The work is counted before it is done
 * ({@link MAX_GROUND_WORK}); past the cap no ground is closed, so every door is read as it always was.
 */

import type { Point } from "../ast.js";
import { backEdgeForRotate } from "../fixture-orientation.js";
import { fixtureSpec } from "../fixtures-catalog.js";
import { kindsWith } from "../elements/facets.js";
import { groundRoute, groundWalkable, outdoorRing } from "../elements/outdoor.js";
import { chargeSteps } from "../expr.js";
import { segmentLength, segmentPointAlong, segmentsOfWall, type WallLike } from "../geometry.js";
import type { BBox } from "../geometry/rect.js";
import { pointInPolygon, polygonBounds } from "../geometry/polygon.js";
import type { RDoor, RFurniture, ROpening, ROutdoor, RRoom, ResolvedElement, ResolvedPlan } from "../ir.js";
import { boardedFlight, verticalsOf } from "../vertical.js";
import { onFace } from "./connectors.js";
import { doorwaySides, outwardProbe } from "./outward-probe.js";
import { roomBox } from "./rooms.js";
import { type WalledCourts, walledCourts } from "./walled-courts.js";

/** What the access graph reads off a storey's ground. */
export interface StoreyGround {
  /** The `outdoor` surfaces, in element (draw) order. */
  readonly outdoors: readonly ROutdoor[];
  /** The storey draws no street or path, so the closed ground is the courts its walls close in
   *  ({@link walledCourts}), whose keys name a surface or `@<connector>`. No gate is off a fence there, and
   *  {@link shutBy} answers nothing. */
  readonly courts: boolean;
  /** The street reading was made and exceeded MAX_GROUND_WORK. Whoever asked first made it, so a fact about
   *  one door or one graph comes from {@link closedAt}'s `onUncertain` instead. */
  readonly closedGroundOmitted?: "budget";
  /** Ask about uncertain courts only when reporting the basis of an entrance. */
  mayClose(includeUncertain?: boolean): boolean;
  /**
   * The key of the closed ground `p` lies on, or `undefined` where the ground is open, undrawn, a
   * balcony, water, or not read (past the cap). Each closed region has a key of its own: the id of the
   * first of its surfaces in element order, and where one surface gives its name to several regions
   * (a fence cuts a lawn in two), `#1`, `#2` … after it. {@link groundName} is the id for a sentence.
   * `onUncertain` is called where `p` could lie on closed ground a work limit left unread: with `true` where
   * that is a court the storey's walls close in, which on a storey with a street only a gate onto water shuts.
   */
  closedAt(p: Point, onUncertain?: (court: boolean) => void): string | undefined;
  /**
   * Which stretches of the straight line `a`–`b` lie in a closed region: `[from, to]` as parameters on
   * it, and the region's key. For a hint that sites a door nobody drew. Read only where the cap also
   * pays for {@link SITE_LINES} such lines a room edge, so the answer never depends on what was asked
   * before; else empty, and `onUnread` is called where a stretch may be missing for it.
   */
  closedAlong(
    a: Point,
    b: Point,
    pay?: (n: number) => void,
    onUnread?: () => void,
  ): ReadonlyArray<{ from: number; to: number; key: string }>;
  /** The gates beside the closed ground `key` that open nothing, for they stand off its fence. */
  gatesOff(key: string): readonly GateOff[];
  /** What stands between the closed ground `key` and the ground a street or path reaches; `undefined`
   *  where the cap does not pay for reading it. */
  shutBy(key: string): ShutBy | undefined;
  /** Does a gate in a garden wall open onto water, so that it opens nothing (RM9.777)? */
  readonly wetGate?: boolean;
  /** On a storey that draws a street: is `key` a court its walls close in, whose only gates open onto water? */
  wetCourt(key: string): boolean;
}

/** What a hint can open a closed ground through, on the side of the street or path. */
export interface ShutBy {
  fence: boolean;
  /** A garden wall: one with no room behind the stretch that stands there. */
  wall: boolean;
  water: boolean;
  /** Other closed ground lies past a fence or garden wall of it. */
  behind: boolean;
}

/** The surface's id a region's key ({@link StoreyGround.closedAt}) names it by; no id holds a `#`. */
export const groundName = (key: string): string => key.split("#")[0]!;

/** A gate (`passage`) drawn near a fence and not on it. */
export interface GateOff {
  gate: RFurniture;
  /** How far its leaf, the back edge, stands off the fence's line (mm). */
  mm: number;
}

const NOT_SHUT: ShutBy = { fence: false, wall: false, water: false, behind: false };

export const NO_GROUND: StoreyGround = {
  outdoors: [],
  courts: false,
  mayClose: () => false,
  closedAt: () => undefined,
  closedAlong: () => [],
  gatesOff: () => [],
  shutBy: () => undefined,
  wetCourt: () => false,
};

/** A gap a body does not fit through (mm): twice `DEFAULT_BODY_RADIUS_MM`, the body the circulation
 *  walk uses (`src/analyze/nav-grid.ts`, not imported: it reads the access graph's own module). */
export const MIN_GAP_MM = 600;

/**
 * The most work (pair tests, side probes, room and surface corners and ray reads, counted) spent on
 * reading one storey's regions, and on two questions for each of its connectors. A question about a
 * place no connector stands at (`W_OPENING_STRADDLES` tries a door further along its wall) costs one
 * ray and one look over the surfaces more, on top of this; how many are asked is that rule's own bound.
 */
export const MAX_GROUND_WORK = 1_000_000;

/** Lines reserved per room edge for suggestions and front-door hints in privacy.ts.
 *  A search trying multiple wall thicknesses also pays per line from its own step meter. */
const SITE_LINES = 2;

/** Two points this near (mm) are one corner. */
const SNAP_MM = 0.01;
/** How far (mm) off a piece its two sides are probed. */
const SIDE_MM = 0.05;

interface Seg {
  a: Point;
  b: Point;
  /** A person cannot cross it. */
  bar: boolean;
  /** A wall's half thickness, which its face stands off this line; 0 for the rest. */
  half: number;
  /** The wall it is part of, which a door in it opens. */
  wallId?: string;
  /** What it is to a person who would open it ({@link ShutBy}). */
  is: number;
}

const [FENCE, WALL, WATER] = [1, 2, 4];

const memo = new WeakMap<ResolvedPlan, StoreyGround>();
const uses = { work: 0 };

/** The work the grounds measured since the last call counted (for the bound's test). */
export function takeGroundWork(): number {
  const n = uses.work;
  uses.work = 0;
  return n;
}

/** One storey's ground, measured on the first question that needs it. */
export function storeyGroundOf(ir: ResolvedPlan): StoreyGround {
  let g = memo.get(ir);
  if (g) return g;
  const outdoors = ir.elements.filter((e): e is ROutdoor => e.kind === "outdoor");
  const surfaces = outdoors.map((o) => {
    const ring = outdoorRing(o);
    return { o, ring, box: polygonBounds(ring) };
  });
  if (!outdoors.some((o) => groundRoute(o.surface))) {
    let courts: WalledCourts | undefined;
    const read = (): WalledCourts => (courts ??= walledCourts(ir, outdoors, floorOf(ir), MAX_GROUND_WORK));
    g = {
      ...NO_GROUND,
      outdoors,
      courts: true,
      get wetGate() {
        return read().wetGate;
      },
      mayClose: (includeUncertain) => read().any || (includeUncertain === true && !!read().uncertainAt),
      closedAt: (p, onUncertain) => {
        const top = topmost(surfaces, p);
        // Onto a balcony or water another rule reads the door, as below.
        if (top !== undefined && !isPlainGround(surfaces[top]!.o)) return undefined;
        if (onUncertain && read().uncertainAt?.(p, chargeSteps)) onUncertain(true);
        return read().at(p);
      },
      closedAlong: (a, b, pay, onUnread) => {
        if (onUnread && read().uncertainAt?.({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, pay)) onUnread();
        return read().along(a, b, pay, onUnread);
      },
    };
  } else {
    let regions: Regions | undefined;
    const read = (): Regions => (regions ??= closedRegions(ir, surfaces));
    // A court whose only gates open onto water is shut, whatever is drawn in it, as `egress` reads it (RM9.777).
    const anyWater = outdoors.some((o) => !groundWalkable(o.surface));
    let courts: WalledCourts | undefined;
    const readCourts = (): WalledCourts | undefined => {
      if (anyWater) courts ??= walledCourts(ir, outdoors, floorOf(ir), MAX_GROUND_WORK);
      return courts;
    };
    const wetCourts = (): WalledCourts | undefined => (readCourts()?.wetKeys?.size ? courts : undefined);
    const wetCourt = (key: string): boolean => wetCourts()?.wetKeys?.has(key) === true;
    const wetAt = (p: Point): string | undefined => {
      const key = wetCourts()?.at(p);
      return key !== undefined && wetCourt(key) ? key : undefined;
    };
    /** The closed ground at `p`, and whether a walled court may be it there. */
    const closedOn = (p: Point): { id: string | undefined; court: boolean } => {
      const top = topmost(surfaces, p);
      const on = top === undefined ? undefined : surfaces[top]!.o;
      // A door onto a route is on the way in; onto a balcony or water, another rule reads it.
      const court = !on || isPlainGround(on) || groundRoute(on.surface);
      return { id: (on && isPlainGround(on) ? read().at(p) : undefined) ?? (court ? wetAt(p) : undefined), court };
    };
    const known = new Map<string, { id: string | undefined; court: boolean }>();
    const closedAt = (p: Point, onUncertain?: (court: boolean) => void): string | undefined => {
      const key = `${p.x},${p.y}`;
      if (onUncertain && read() === NO_REGIONS) {
        const top = topmost(surfaces, p);
        if (top !== undefined && isPlainGround(surfaces[top]!.o)) onUncertain(false);
      }
      const had = known.get(key) ?? closedOn(p);
      known.set(key, had);
      // A court left unread may be one a gate onto water shuts (RM9.1017).
      if (onUncertain && had.court && had.id === undefined && readCourts()?.uncertainAt?.(p, chargeSteps))
        onUncertain(true);
      return had.id;
    };
    g = {
      outdoors,
      courts: false,
      get wetGate() {
        return read().wetGate || !!wetCourts();
      },
      wetCourt,
      get closedGroundOmitted() {
        return regions === NO_REGIONS ? ("budget" as const) : undefined;
      },
      mayClose: () => true,
      closedAt,
      closedAlong: (a, b, pay, onUnread) => {
        const spans = read().along(a, b, pay, onUnread);
        if (onUnread && readCourts()?.uncertainAt?.({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, pay)) onUnread();
        const wet = wetCourts();
        if (!wet) return spans;
        const more = wet.along(a, b, pay, onUnread).filter((s) => wetCourt(s.key));
        pay?.(spans.length * more.length);
        return [...spans, ...more.flatMap((s) => outsideSpans(s, spans))];
      },
      gatesOff: (key) => read().gatesOff(key),
      shutBy: (key) => (wetCourt(key) ? { fence: false, wall: true, water: false, behind: false } : read().shutBy(key)),
    };
  }
  memo.set(ir, g);
  return g;
}

/** What of `s` none of `taken` covers. */
function outsideSpans<T extends { from: number; to: number }>(
  s: T,
  taken: ReadonlyArray<{ from: number; to: number }>,
): T[] {
  let left = [s];
  for (const t of taken)
    left = left.flatMap((x) =>
      t.to <= x.from || t.from >= x.to
        ? [x]
        : [
            { ...x, to: t.from },
            { ...x, from: t.to },
          ].filter((y) => y.to - y.from > 1e-9),
    );
  return left;
}

/** What {@link closedRegions} read. */
interface Regions {
  /** The closed ground `p` lies in, on plain ground. */
  at(p: Point): string | undefined;
  along: StoreyGround["closedAlong"];
  gatesOff: StoreyGround["gatesOff"];
  shutBy: StoreyGround["shutBy"];
  wetGate?: boolean;
}

const NO_REGIONS: Regions = {
  at: () => undefined,
  along: (_a, _b, _pay, onUnread) => {
    onUnread?.();
    return [];
  },
  gatesOff: NO_GROUND.gatesOff,
  shutBy: NO_GROUND.shutBy,
};

interface Surface {
  o: ROutdoor;
  ring: Point[];
  box: BBox;
}

const isPlainGround = (o: ROutdoor): boolean =>
  groundWalkable(o.surface) && !groundRoute(o.surface) && o.surface !== "balcony";

/** The index of the last-drawn surface that holds `p`. */
function topmost(surfaces: readonly Surface[], p: Point): number | undefined {
  for (let i = surfaces.length - 1; i >= 0; i--) {
    const { box, ring } = surfaces[i]!;
    if (p.x < box.x || p.x > box.x + box.w || p.y < box.y || p.y > box.y + box.h) continue;
    if (pointInPolygon(p.x, p.y, ring)) return i;
  }
  return undefined;
}

/** The kinds a person cannot cross the line of (`KIND_FACETS.barrier`); each is a run of points. */
const BARRIERS: ReadonlySet<string> = /* @__PURE__ */ new Set(kindsWith("barrier"));
const lineOf = (e: ResolvedElement): WallLike => e as unknown as WallLike;

/**
 * The storey's barriers, after its garden-wall doors opened them, the doors as discs (`ways`) and the
 * corners they left (`jambs`); `null` when `spend` refuses. Every chord of an arc is one line to pay
 * for, and every door in a garden wall reads them all.
 */
function barriers(
  ir: ResolvedPlan,
  spend: (n: number) => boolean,
  onWater: (p: Point) => boolean,
): { segs: Seg[]; jambs: Set<string>; ways: Array<{ at: Point; r: number }>; wetGate: boolean } | null {
  const lines: Array<{ el: WallLike; thickness: number; wall: boolean }> = ir.walls.map((w) => ({
    el: w,
    thickness: w.thickness,
    wall: true,
  }));
  for (const e of ir.elements)
    if (e.kind !== "wall" && BARRIERS.has(e.kind)) lines.push({ el: lineOf(e), thickness: 0, wall: false });
  let segs: Seg[] = [];
  for (const { el, thickness, wall } of lines)
    for (const s of segmentsOfWall(el)) {
      const seg = (a: Point, b: Point): Seg => ({
        a,
        b,
        bar: true,
        half: thickness / 2,
        ...(wall ? { wallId: el.id } : {}),
        is: wall ? WALL : FENCE,
      });
      if (!s.arc) {
        if (!spend(1)) return null;
        segs.push(seg(s.a, s.b));
        continue;
      }
      // Chords whose sagitta stays inside the wall, so a probe one thickness off never crosses one.
      const step = 2 * Math.acos(Math.max(0, 1 - Math.max(thickness, 1) / 4 / s.arc.r));
      const n = Math.min(MAX_CHORDS, Math.max(1, Math.ceil(Math.abs(s.arc.sweep) / step)));
      if (!spend(n)) return null;
      const len = segmentLength(s);
      let a = s.a;
      for (let k = 1; k <= n; k++) {
        const b = k === n ? s.b : segmentPointAlong(s, (len * k) / n);
        segs.push(seg(a, b));
        a = b;
      }
    }
  const jambs = new Set<string>();
  const ways: Array<{ at: Point; r: number }> = [];
  const onFloor = floorOf(ir);
  let wetGate = false;
  for (const e of ir.elements) {
    if (e.kind !== "door" && e.kind !== "opening") continue;
    const c = e as RDoor | ROpening;
    if (!c.host) continue;
    const { onPlus, onMinus, plus, minus } = doorwaySides(c, onFloor);
    if (onPlus || onMinus) continue;
    // A gate onto water leads nowhere, so the wall stands shut there, as `egress` reads it (RM9.777).
    if (onWater(plus) || onWater(minus)) {
      wetGate = true;
      continue;
    }
    if (!spend(segs.length)) return null;
    ways.push({ at: c.at, r: c.width / 2 });
    const host = c.host.wallId;
    segs = segs.flatMap((s) => {
      if (s.wallId !== host) return [s];
      return outsideDisc(s, c.at, c.width / 2, jambs);
    });
  }
  return { segs, jambs, ways, wetGate };
}

/** Is a point on the floor of any of the storey's rooms? */
function floorOf(ir: ResolvedPlan): (p: Point, exact?: boolean) => boolean {
  const boxes = ir.elements.filter((e): e is RRoom => e.kind === "room").map(roomBox);
  return (p, exact = false) => boxes.some((b) => onFace(p, b, exact));
}

/** The most chords one arc is walked as. */
const MAX_CHORDS = 64;

/** What of `s` stands outside the disc. */
function outsideDisc(s: Seg, c: Point, r: number, jambs?: Set<string>): Seg[] {
  const [dx, dy, fx, fy] = [s.b.x - s.a.x, s.b.y - s.a.y, s.a.x - c.x, s.a.y - c.y];
  const A = dx * dx + dy * dy;
  const B = fx * dx + fy * dy;
  const D = B * B - A * (fx * fx + fy * fy - r * r);
  if (!(A > 0) || D <= 0) return [s];
  const q = Math.sqrt(D);
  return without(s, (-B - q) / A, (-B + q) / A, jambs);
}

/** `s` without the part between the parameters `t0` and `t1`; no stub shorter than a corner is left. */
function without(s: Seg, t0: number, t1: number, jambs?: Set<string>): Seg[] {
  const stub = SNAP_MM / Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y);
  if (t1 <= 0 || t0 >= 1 || t1 <= t0) return [s];
  const at = (t: number): Point => ({ x: s.a.x + (s.b.x - s.a.x) * t, y: s.a.y + (s.b.y - s.a.y) * t });
  // A door or gate leaves a jamb at each cut, or at the corner if it reaches the end.
  const left = t0 > stub ? at(t0) : s.a;
  const right = t1 < 1 - stub ? at(t1) : s.b;
  jambs?.add(cornerKey(left));
  jambs?.add(cornerKey(right));
  return [...(left !== s.a ? [{ ...s, b: left }] : []), ...(right !== s.b ? [{ ...s, a: right }] : [])];
}

/** Cut the full leaf width if the fence within that width meets the leaf to within 1 mm. */
function outsideGate(s: Seg, gate: RFurniture, jambs?: Set<string>): Seg[] {
  if (s.wallId !== undefined) return [s];
  const [dx, dy] = [s.b.x - s.a.x, s.b.y - s.a.y];
  const { p, into } = leafOf(gate);
  const alongX = into.x === 0;
  if (alongX ? Math.abs(dx) <= Math.abs(dy) : Math.abs(dy) <= Math.abs(dx)) return [s];
  // Project the leaf ends onto the fence along its dominant axis.
  const start = alongX ? gate.at.x - s.a.x : gate.at.y - s.a.y;
  const width = alongX ? gate.size.w : gate.size.h;
  const along = alongX ? dx : dy;
  const u = start / along;
  const v = (start + width) / along;
  const t0 = Math.max(0, Math.min(u, v));
  const t1 = Math.min(1, Math.max(u, v));
  if (t0 >= t1) return [s];
  // A slant can cross the leaf even when both jambs are far from it.
  const offset = (t: number) => (alongX ? s.a.y + dy * t - p.y : s.a.x + dx * t - p.x);
  const a = offset(t0);
  const b = offset(t1);
  if (Math.min(a, b) > 1 || Math.max(a, b) < -1) return [s];
  return without(s, t0, t1, jambs);
}

/** The middle of a gate's leaf (its back edge) and the unit direction from it into the footprint. */
function leafOf(gate: RFurniture): { p: Point; into: Point } {
  const { at, size } = gate;
  const back = backEdgeForRotate(gate.rotate);
  if (back === "top" || back === "bottom")
    return {
      p: { x: at.x + size.w / 2, y: back === "top" ? at.y : at.y + size.h },
      into: { x: 0, y: back === "top" ? 1 : -1 },
    };
  return {
    p: { x: back === "left" ? at.x : at.x + size.w, y: at.y + size.h / 2 },
    into: { x: back === "left" ? 1 : -1, y: 0 },
  };
}

/** Signed distance along the gate normal to the nearest fence its leaf could stand on: one that
 *  crosses the normal within {@link MIN_GAP_MM} or runs through the swing. */
function offFence(gate: RFurniture, bars: readonly Seg[]): number | undefined {
  const { p, into } = leafOf(gate);
  let best: number | undefined;
  for (const s of bars) {
    if (s.wallId !== undefined) continue;
    const [dx, dy] = [s.b.x - s.a.x, s.b.y - s.a.y];
    if (into.x === 0 ? Math.abs(dx) <= Math.abs(dy) : Math.abs(dy) <= Math.abs(dx)) continue;
    const t = into.x === 0 ? (p.x - s.a.x) / dx : (p.y - s.a.y) / dy;
    if (t < 0 || t > 1) continue;
    const offset = into.x === 0 ? (s.a.y + dy * t - p.y) * into.y : (s.a.x + dx * t - p.x) * into.x;
    const d = Math.abs(offset);
    const inSwing = offset > 0 && offset <= (into.x === 0 ? gate.size.h : gate.size.w);
    if ((d < MIN_GAP_MM || inSwing) && (best === undefined || d < Math.abs(best))) best = offset;
  }
  return best;
}

/** The point of `s` nearest `p`. */
function nearestOn(s: Seg, p: Point): Point {
  const [dx, dy] = [s.b.x - s.a.x, s.b.y - s.a.y];
  const l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? Math.min(1, Math.max(0, ((p.x - s.a.x) * dx + (p.y - s.a.y) * dy) / l2)) : 0;
  return { x: s.a.x + dx * t, y: s.a.y + dy * t };
}

const cornerKey = (p: Point): string => `${Math.round(p.x / SNAP_MM)},${Math.round(p.y / SNAP_MM)}`;

/** The regions of the storey, as the answers {@link StoreyGround} gives on plain ground. */
function closedRegions(ir: ResolvedPlan, surfaces: readonly Surface[]): Regions {
  const none = NO_REGIONS;
  let left = MAX_GROUND_WORK;
  const spend = (n: number): boolean => {
    left -= n;
    if (left < 0) return false;
    uses.work += n;
    return true;
  };
  const edges = surfaces.reduce((n, s) => n + s.ring.length, 0);
  const lines =
    ir.walls.reduce((n, w) => n + w.points.length, 0) +
    ir.elements.reduce((n, e) => n + (e.kind !== "wall" && BARRIERS.has(e.kind) ? lineOf(e).points.length : 0), 0);
  const gates = ir.elements.filter(
    (e): e is RFurniture => e.kind === "furniture" && fixtureSpec(e.category)?.passage === true,
  );
  const ways = ir.elements.filter((e) => e.kind === "door" || e.kind === "opening").length;
  /** The corners of every room: what one look over the floors reads. */
  const corners = ir.elements.reduce((n, e) => n + (e.kind === "room" ? (e.poly?.length ?? 4) : 0), 0);
  const verticals = verticalsOf(ir);
  // Before anything is built: the lines as written, the floors every door (twice: is it a garden
  // wall's, which way is out), stair and lift reads, and the surfaces every door does.
  if (!spend(edges + lines + (4 * ways + verticals.length) * corners + 2 * ways * edges)) return none;

  const isWater = (t: number | undefined): boolean => t !== undefined && !groundWalkable(surfaces[t]!.o.surface);
  const built = barriers(ir, spend, (p) => isWater(topmost(surfaces, p)));
  if (!built) return none;
  let bars = built.segs;
  const idle: Array<{ gate: RFurniture; offset: number }> = [];
  for (const g of gates) {
    if (!spend(2 * bars.length)) return none;
    const left = bars.flatMap((s) => outsideGate(s, g, built.jambs));
    const offset = left.length === bars.length && left.every((s, i) => s === bars[i]) ? offFence(g, bars) : undefined;
    if (offset !== undefined) idle.push({ gate: g, offset });
    bars = left;
  }
  const water: Seg[] = [];
  const soft: Seg[] = [];
  for (const { o, ring } of surfaces)
    for (let i = 0; i < ring.length; i++)
      (groundWalkable(o.surface) ? soft : water).push({
        a: ring[i]!,
        b: ring[(i + 1) % ring.length]!,
        bar: false,
        half: 0,
        is: groundWalkable(o.surface) ? 0 : WATER,
      });
  // The gaps no body fits through: from each loose end of a barrier to every line within reach.
  const degree = new Map<string, number>();
  for (const s of bars) for (const p of [s.a, s.b]) degree.set(cornerKey(p), (degree.get(cornerKey(p)) ?? 0) + 1);
  const loose = (p: Point) => degree.get(cornerKey(p)) === 1 && !built.jambs.has(cornerKey(p));
  const sides = (a: Point, b: Point) => {
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const [nx, ny] = [(-(b.y - a.y) / len) * SIDE_MM, ((b.x - a.x) / len) * SIDE_MM];
    const [mx, my] = [(a.x + b.x) / 2, (a.y + b.y) / 2];
    return [topmost(surfaces, { x: mx + nx, y: my + ny }), topmost(surfaces, { x: mx - nx, y: my - ny })];
  };
  // A loose end can stand on a bank only where the faces on its two sides disagree about water.
  // Keep the original edges for the face walk. Split banks for the gap test alone, on first use.
  let stops = water.length ? undefined : bars;
  let bridges: Seg[] = [];
  for (const s of bars)
    for (const p of [s.a, s.b]) {
      if (!loose(p)) continue;
      if (!stops) {
        if (!spend(2 * bars.length)) return none;
        const ends: Array<{ p: Point; half: number }> = [];
        for (const bar of bars) for (const end of [bar.a, bar.b]) if (loose(end)) ends.push({ p: end, half: bar.half });
        const banks = visibleBanks(water, soft, ends, sides, isWater, spend);
        if (!banks || !spend(bars.length + banks.length)) return none;
        stops = [...bars, ...banks];
      }
      if (!spend(stops.length)) return none;
      // An end that stands on another barrier (on its line, or inside a wall's thickness) is joined to
      // that one and is loose to nothing else: past a wall it stands on, a fence outside is no gap of it.
      let stands = false;
      let near: Array<{ q: Point; on: boolean; apart: boolean }> = [];
      for (const t of stops) {
        if (t === s) continue;
        const q = nearestOn(t, p);
        const d = Math.hypot(q.x - p.x, q.y - p.y);
        const on = d <= t.half + SNAP_MM;
        stands ||= on;
        if (on || d - s.half - t.half < MIN_GAP_MM) near.push({ q, on, apart: d > SNAP_MM });
      }
      if (stands) near = near.filter((n) => n.on);
      for (const { q, apart } of near) if (apart) bridges.push({ a: p, b: q, bar: true, half: 0, is: s.is });
    }
  // No gap is closed across a door in a garden wall, whatever ends beside it, nor across a gate.
  for (const w of built.ways) {
    if (!spend(bridges.length)) return none;
    bridges = bridges.flatMap((s) => outsideDisc(s, w.at, w.r));
  }
  for (const g of gates) {
    if (!spend(bridges.length)) return none;
    bridges = bridges.flatMap((s) => outsideGate(s, g));
  }
  const segs = [...bars, ...water, ...soft, ...bridges];
  if (!spend((segs.length * (segs.length - 1)) / 2)) return none;

  // Cut every line at every other, and merge the pieces that lie on one another.
  const cuts = segs.map(() => [0, 1]);
  const boxes = segs.map((s) => [
    Math.min(s.a.x, s.b.x) - SNAP_MM,
    Math.min(s.a.y, s.b.y) - SNAP_MM,
    Math.max(s.a.x, s.b.x) + SNAP_MM,
    Math.max(s.a.y, s.b.y) + SNAP_MM,
  ]);
  for (let i = 0; i < segs.length; i++) {
    const A = boxes[i]!;
    for (let j = i + 1; j < segs.length; j++) {
      const B = boxes[j]!;
      if (A[0]! > B[2]! || B[0]! > A[2]! || A[1]! > B[3]! || B[1]! > A[3]!) continue;
      crossings(segs[i]!, segs[j]!, cuts[i]!, cuts[j]!);
    }
  }
  const nodes: Point[] = [];
  const nodeAt = new Map<string, number>();
  const nodeOf = (p: Point): number => {
    const k = cornerKey(p);
    let n = nodeAt.get(k);
    if (n === undefined) {
      // A corner that rounds to the next cell over is the same corner.
      const [x, y] = [Math.round(p.x / SNAP_MM), Math.round(p.y / SNAP_MM)];
      for (let i = -1; i <= 1 && n === undefined; i++)
        for (let j = -1; j <= 1 && n === undefined; j++) n = nodeAt.get(`${x + i},${y + j}`);
      if (n === undefined) n = nodes.push(p) - 1;
      nodeAt.set(k, n);
    }
    return n;
  };
  const pieces = new Map<string, { u: number; v: number; bar: boolean; is: number; half: number }>();
  segs.forEach((s, i) => {
    const ts = cuts[i]!.sort((a, b) => a - b);
    let u = nodeOf(s.a);
    for (const t of ts.slice(1)) {
      const v = t === 1 ? nodeOf(s.b) : nodeOf({ x: s.a.x + (s.b.x - s.a.x) * t, y: s.a.y + (s.b.y - s.a.y) * t });
      if (v === u) continue;
      const key = u < v ? `${u},${v}` : `${v},${u}`;
      const old = pieces.get(key);
      if (old) {
        old.bar ||= s.bar;
        old.is |= s.is;
        old.half = Math.max(old.half, s.half);
      } else pieces.set(key, { u: Math.min(u, v), v: Math.max(u, v), bar: s.bar, is: s.is, half: s.half });
      u = v;
    }
  });
  const list = [...pieces.values()];
  // Both sides of every piece against every surface edge; a ray over every piece from each
  // separate drawing and from each door.
  if (!spend(2 * list.length * edges)) return none;

  // Half-edge 2k runs u→v and 2k+1 back; its face is on the side its direction turned by +90° points to.
  const from = (h: number): number => (h % 2 === 0 ? list[h >> 1]!.u : list[h >> 1]!.v);
  const to = (h: number): number => from(h ^ 1);
  const angle = (h: number): number => {
    const [p, q] = [nodes[from(h)]!, nodes[to(h)]!];
    return Math.atan2(q.y - p.y, q.x - p.x);
  };
  const out: number[][] = nodes.map(() => []);
  for (let h = 0; h < 2 * list.length; h++) out[from(h)]!.push(h);
  const angles = new Map<number, number>();
  const next = new Array<number>(2 * list.length);
  for (const hs of out) {
    for (const h of hs) angles.set(h, angle(h));
    hs.sort((a, b) => angles.get(a)! - angles.get(b)!);
    // Arriving by the twin of `hs[k]`, the face goes on by the piece before it in angle.
    hs.forEach((h, k) => {
      next[h ^ 1] = hs[(k + hs.length - 1) % hs.length]!;
    });
  }
  const cycle = new Array<number>(2 * list.length).fill(-1);
  let cycles = 0;
  for (let h = 0; h < cycle.length; h++) {
    if (cycle[h] !== -1) continue;
    for (let k = h; cycle[k] === -1; k = next[k]!) cycle[k] = cycles;
    cycles++;
  }
  const OUTER = cycles;
  const parent = Array.from({ length: cycles + 1 }, (_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]!]!;
    return i;
  };
  const join = (a: number, b: number): void => {
    parent[find(a)] = find(b);
  };

  // The separate drawings: each one's outline faces what lies to the left of its leftmost corner.
  const part = nodes.map((_, i) => i);
  const partOf = (i: number): number => {
    while (part[i] !== i) i = part[i] = part[part[i]!]!;
    return i;
  };
  for (const e of list) part[partOf(e.u)] = partOf(e.v);
  const leftmost = new Map<number, number>();
  nodes.forEach((p, i) => {
    if (out[i]!.length === 0) return;
    const c = partOf(i);
    const m = leftmost.get(c);
    const q = m === undefined ? undefined : nodes[m]!;
    if (!q || p.x < q.x || (p.x === q.x && p.y < q.y)) leftmost.set(c, i);
  });
  if (!spend((leftmost.size + 3 * ways + verticals.length + 2 * idle.length) * list.length)) return none;
  // What a hint reads beyond the doors: the lines it sites one on (every piece, twice), and the floors
  // on either side of each stretch of wall. Its own yes or no, so no answer hangs on another question.
  const walls = list.reduce((n, e) => n + (e.is & WALL ? 1 : 0), 0);
  const hints = spend((2 * SITE_LINES * list.length + 2 * walls) * corners);
  /** The cycle a ray running left from `p` meets first, past the drawing `own`; else the outside. */
  const leftOf = (p: Point, own?: number): number => {
    let best = -1;
    let bx = Number.NEGATIVE_INFINITY;
    let lean = 0;
    list.forEach((e, k) => {
      const [a, b] = [nodes[e.u]!, nodes[e.v]!];
      if (a.y > p.y === b.y > p.y || (own !== undefined && partOf(e.u) === own)) return;
      const l = (b.x - a.x) / (b.y - a.y);
      const x = a.x + (p.y - a.y) * l;
      // Two pieces met at one corner: the ray reads just below it, so the one leaning right is nearer.
      if (x > p.x || x < bx - 1e-9 || (x <= bx + 1e-9 && l <= lean)) return;
      [best, bx, lean] = [k, x, l];
    });
    if (best < 0) return OUTER;
    // The half-edge whose face lies to its right in x is the one that runs up the page.
    const e = list[best]!;
    return cycle[nodes[e.u]!.y > nodes[e.v]!.y ? 2 * best : 2 * best + 1]!;
  };
  for (const [c, i] of leftmost) {
    // Of the pieces leaving the leftmost corner, the last by angle has the outside on its left.
    join(cycle[out[i]!.at(-1)!]!, leftOf(nodes[i]!, c));
  }

  // A face is what its pieces see on that side: the topmost surface there.
  const seen: Array<{ cycle: number; top: number | undefined }> = [];
  list.forEach((e, k) => {
    const [a, b] = [nodes[e.u]!, nodes[e.v]!];
    const side = sides(a, b);
    side.forEach((top, i) => {
      seen.push({ cycle: cycle[2 * k + i]!, top });
    });
    if (!e.bar && isWater(side[0]) === isWater(side[1])) join(cycle[2 * k]!, cycle[2 * k + 1]!);
  });
  const open = new Set<number>([find(OUTER)]);
  const name = new Map<number, number>();
  for (const { cycle: c, top } of seen) {
    if (top === undefined) continue;
    const r = find(c);
    const o = surfaces[top]!.o;
    if (groundRoute(o.surface)) open.add(r);
    else if (isPlainGround(o)) name.set(r, Math.min(name.get(r) ?? top, top));
  }
  // A stair, lift or escalator out of doors leads off the ground it is boarded on.
  const onFloor = floorOf(ir);
  for (const v of verticals) {
    const f = boardedFlight(v);
    const c = { x: f.at.x + f.size.w / 2, y: f.at.y + f.size.h / 2 };
    if (!onFloor(c)) open.add(find(leftOf(c)));
  }
  // The closed regions, each under a key of its own. Where one surface names several, they are counted
  // in the order the connectors open onto them (which no turn of the plan changes). One that no connector
  // opens onto (the lawn under a shed's floor) takes a later number and leaves a lone other its plain id.
  const closed = new Map<number, string>();
  const named = new Map<number, number[]>();
  for (const [r, first] of name) if (!open.has(r)) named.set(first, [...(named.get(first) ?? []), r]);
  let met: number[] | undefined;
  for (const [first, rs] of named) {
    const id = surfaces[first]!.o.id;
    if (rs.length === 1) {
      closed.set(rs[0]!, id);
      continue;
    }
    met ??= ir.elements.flatMap((e) => {
      if (e.kind !== "door" && e.kind !== "opening") return [];
      const p = outwardProbe(e as RDoor | ROpening, onFloor)?.p;
      return p ? [find(leftOf(p))] : [];
    });
    const onto = new Set(met.filter((r) => rs.includes(r)));
    [...new Set([...onto, ...rs])].forEach((r, k) => {
      closed.set(r, k === 0 && onto.size < 2 ? id : `${id}#${k + 1}`);
    });
  }
  const at = (p: Point): string | undefined => closed.get(find(leftOf(p)));

  // Probe 1 mm on either side of the fence, even when the leaf is far inside a shallow yard.
  const off = idle.map(({ gate, offset }) => {
    const { p, into } = leafOf(gate);
    const by = (d: number): string | undefined => at({ x: p.x + into.x * d, y: p.y + into.y * d });
    return { gate, mm: Math.abs(offset), by: [by(offset + 1), by(offset - 1)] };
  });

  const known = new Map<string, ReturnType<Regions["along"]>>();
  /** Every piece the line crosses says which face lies past it, so one ray places the line's start. */
  const along: Regions["along"] = (a, b, pay, onUnread) => {
    if (closed.size === 0) return [];
    if (!hints) {
      onUnread?.();
      return [];
    }
    // A retry can ask a different line. Pay for both the cuts and the ray.
    pay?.(2 * list.length);
    const key = `${a.x},${a.y},${b.x},${b.y}`;
    const had = known.get(key);
    if (had) return had;
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const side = (p: Point): number => dx * (p.y - a.y) - dy * (p.x - a.x);
    const turns: Array<{ t: number; to: number }> = [];
    list.forEach((e, k) => {
      const [u, v] = [nodes[e.u]!, nodes[e.v]!];
      const [su, sv] = [side(u), side(v)];
      if (su > 0 === sv > 0) return;
      const w = su / (su - sv);
      const [x, y] = [u.x + (v.x - u.x) * w, u.y + (v.y - u.y) * w];
      const t = Math.abs(dx) >= Math.abs(dy) ? (x - a.x) / dx : (y - a.y) / dy;
      // The face of half-edge 2k is on its left as drawn (+90°): entered where the line runs that way.
      if (t > 0 && t < 1) turns.push({ t, to: cycle[su > 0 ? 2 * k : 2 * k + 1]! });
    });
    turns.sort((p, q) => p.t - q.t);
    const out: Array<{ from: number; to: number; key: string }> = [];
    let from = 0;
    let now = at(a);
    for (const { t, to } of [...turns, { t: 1, to: OUTER }]) {
      const next = closed.get(find(to));
      if (t < 1 && next === now) continue;
      if (now !== undefined && t > from) out.push({ from, to: t, key: now });
      [from, now] = [t, next];
    }
    known.set(key, out);
    return out;
  };

  /** Has the stretch of wall `list[k]` no floor behind either of its faces? */
  const gardenWall = (k: number): boolean => {
    const { u, v, half } = list[k]!;
    const [a, b] = [nodes[u]!, nodes[v]!];
    const d = (half + 1) / Math.hypot(b.x - a.x, b.y - a.y);
    const [mx, my] = [(a.x + b.x) / 2, (a.y + b.y) / 2];
    const [nx, ny] = [-(b.y - a.y) * d, (b.x - a.x) * d];
    return !onFloor({ x: mx + nx, y: my + ny }) && !onFloor({ x: mx - nx, y: my - ny });
  };
  let shut: Map<string, ShutBy> | undefined;
  /** What stands on the stretches between each closed region and open ground, water counting as what it
   *  is where it lies between them. A wall with a floor behind it is the building, not a garden wall. */
  const readShut = (): Map<string, ShutBy> => {
    const by = new Map<string, ShutBy>();
    for (const key of closed.values()) by.set(key, { ...NOT_SHUT });
    const wet = new Set<number>();
    for (const { cycle: c, top } of seen)
      if (top !== undefined && !groundWalkable(surfaces[top]!.o.surface)) wet.add(find(c));
    const sides = list.map((_, k) => [find(cycle[2 * k]!), find(cycle[2 * k + 1]!)] as const);
    // The water a person on open ground stands at.
    const reached = new Set<number>();
    list.forEach((e, k) => {
      const [p, q] = sides[k]!;
      if (e.bar) return;
      if (wet.has(p) && open.has(q)) reached.add(p);
      if (wet.has(q) && open.has(p)) reached.add(q);
    });
    list.forEach((e, k) => {
      for (const [p, q] of [sides[k]!, [sides[k]![1], sides[k]![0]] as const]) {
        const mine = by.get(closed.get(p) ?? "");
        if (!mine) continue;
        if (!e.bar) {
          if (reached.has(q)) mine.water = true;
          continue;
        }
        const out = open.has(q) || reached.has(q);
        if (!out && (q === p || !closed.has(q))) continue;
        if (!(e.is & FENCE) && (out ? mine.wall : mine.behind)) continue;
        if (!(e.is & FENCE) && !gardenWall(k)) continue;
        if (!out) mine.behind = true;
        else if (e.is & FENCE) mine.fence = true;
        else mine.wall = true;
      }
    });
    return by;
  };
  return {
    at,
    along,
    wetGate: built.wetGate,
    gatesOff: (key) => off.filter((g) => g.by.includes(key)),
    shutBy: (key) => {
      if (!hints) return undefined;
      shut ??= readShut();
      return shut.get(key);
    },
  };
}

/** Only consecutive exposed intervals make up a bank. A cut that leaves both intervals exposed
 *  must not introduce a new nearest point for a fence end. */
function visibleBanks(
  water: Seg[],
  soft: Seg[],
  ends: Array<{ p: Point; half: number }>,
  sides: (a: Point, b: Point) => (number | undefined)[],
  wet: (t: number | undefined) => boolean,
  spend: (n: number) => boolean,
): Seg[] | null {
  const banks: Seg[] = [];
  const edges = water.length + soft.length;
  if (!spend(edges + water.length * ends.length)) return null;
  const boundaries = [...water, ...soft];
  for (const s of water) {
    // Hiding part of an edge cannot bring its nearest point any closer.
    const reachable = ends.some(({ p, half }) => {
      const q = nearestOn(s, p);
      return Math.hypot(q.x - p.x, q.y - p.y) - half < MIN_GAP_MM;
    });
    if (!reachable) continue;
    // The endpoints, then each pair and at most three cuts (two ends and a crossing).
    if (!spend(2 + 4 * edges)) return null;
    const cuts = [0, 1];
    for (const t of boundaries) if (s !== t) crossings(s, t, cuts);
    // Sorting, both surface probes and at most one bank per interval, before building any.
    if (!spend(cuts.length * Math.ceil(Math.log2(cuts.length)) + (cuts.length - 1) * (2 * edges + 1))) return null;
    cuts.sort((a, b) => a - b);
    let a = s.a;
    let start: Point | undefined;
    for (let i = 1; i < cuts.length; i++) {
      const t = cuts[i]!;
      if (t === cuts[i - 1]) continue;
      const b = t === 1 ? s.b : { x: s.a.x + (s.b.x - s.a.x) * t, y: s.a.y + (s.b.y - s.a.y) * t };
      if (a.x === b.x && a.y === b.y) continue;
      const [left, right] = sides(a, b);
      if (wet(left) !== wet(right)) start ??= a;
      else if (start) {
        banks.push({ ...s, a: start, b: a });
        start = undefined;
      }
      a = b;
    }
    if (start) banks.push({ ...s, a: start });
  }
  return banks;
}

/** Where `s` and `t` meet, as parameters on each: their crossing, or the ends of one on the other. */
function crossings(s: Seg, t: Seg, cs: number[], ct?: number[]): void {
  const [dx, dy, ex, ey] = [s.b.x - s.a.x, s.b.y - s.a.y, t.b.x - t.a.x, t.b.y - t.a.y];
  const [ls, lt] = [Math.hypot(dx, dy), Math.hypot(ex, ey)];
  if (!(ls > 0) || !(lt > 0)) return;
  // An end that lies on the other line cuts it there, whatever the angle between them.
  const onto = (p: Point, a: Point, x: number, y: number, l: number, cuts: number[]): void => {
    if (Math.abs((p.x - a.x) * y - (p.y - a.y) * x) / l > SNAP_MM) return;
    const u = ((p.x - a.x) * x + (p.y - a.y) * y) / (l * l);
    if (u > 0 && u < 1) cuts.push(u);
  };
  onto(t.a, s.a, dx, dy, ls, cs);
  onto(t.b, s.a, dx, dy, ls, cs);
  if (ct) {
    onto(s.a, t.a, ex, ey, lt, ct);
    onto(s.b, t.a, ex, ey, lt, ct);
  }
  const det = dx * ey - dy * ex;
  if (Math.abs(det) <= 1e-9 * ls * lt) return;
  const [fx, fy] = [t.a.x - s.a.x, t.a.y - s.a.y];
  const u = (fx * ey - fy * ex) / det;
  const v = (fx * dy - fy * dx) / det;
  if (u > 0 && u < 1 && v > 0 && v < 1) {
    cs.push(u);
    ct?.push(v);
  }
}
