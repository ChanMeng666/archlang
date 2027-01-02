/**
 * What stands fixed in the way of a hinged leaf (card RM9.1014): the walls of the room it opens into, and the track and
 * panels of a `barn`, `sliding` or `glazed_sliding` door. Held once per storey, with the counts that bound the reads.
 *
 * A leaf hangs at the face of its wall it opens towards, so here its sector starts at that face, not at the wall's
 * centreline where it is drawn: a hall 850 mm between its faces takes an 850 mm leaf, and one of 800 mm does not.
 * Contact is clear, and so is anything up to {@link GRAZE_MM}. The ruleset's swing clearance is not asked: a leaf
 * stands open against the wall beside it.
 */

import { nearby } from "../analyze/room-index.js";
import { panelReach } from "../elements/door-panels.js";
import { type DoorSwing, segmentDirAt, segmentSolid, type WallSegment } from "../geometry.js";
import { standingPoint } from "../geometry/band.js";
import type { GridBox } from "../geometry/grid-index.js";
import { swingGapToPolygon } from "../geometry/swing-overlap.js";
import type { Point } from "../ast.js";
import type { RDoor } from "../ir.js";
import { maxOf, minOf } from "../many.js";
import { cutSegments } from "./clearance-measure.js";
import type { LintContext } from "./context.js";
import { pairReads } from "./pair-steps.js";
import { sameStanding } from "./run-standing.js";
import { pairAllowance } from "./storey-allowance.js";

/** What a leaf may share with a wall or a track and still clear it (mm): a grid's or a foot's rounding. */
const GRAZE_MM = 1;
/** Dust on the corners of a turned plan (mm). */
const EXACT_MM = 0.01;
/** Reads one leaf against one side of an outline costs, as the pieces' outlines are charged. */
const SIDE_STEPS = 12;

interface Barrier {
  ring: Point[];
  /** The wall segment it is, or is a piece of, as drawn: before the doorways in it are cut out. */
  wall?: WallSegment;
  door?: RDoor;
}

/** The nearest thing that stops a leaf. */
export interface BarrierHit {
  wall?: WallSegment;
  door?: RDoor;
  /** How long a leaf hung there could be and clear it, whole mm; 0 where it stands at the hinge. */
  room: number;
}

export interface LeafBarriers {
  /** What stops the leaf `s` of `d` soonest, or null. Nothing once the allowance is short. */
  hit(d: RDoor, s: DoorSwing): BarrierHit | null;
  /** Does the leaf miss everything, by the same measure or, `exact`, with no graze? False once the allowance is short. */
  clears(d: RDoor, s: DoorSwing, exact?: boolean): boolean;
  /** Is the allowance short, so that a leaf {@link clears} refuses may be clear all the same? */
  short(): boolean;
  /** File what went unread. Call it when the rule is done. */
  file(): void;
}

const READ = new WeakMap<LintContext, LeafBarriers>();

/** The storey's barriers, for every leaf its rules ask about: one allowance, and the walls read once. */
export function leafBarriers(ctx: LintContext): LeafBarriers {
  const read = READ.get(ctx) ?? readBarriers(ctx);
  READ.set(ctx, read);
  return read;
}

/** The track and the closed panels of a door that slides, as one rectangle along its wall. */
function runOf(d: RDoor): Point[] | null {
  if (!d.host || d.host.arc) return null;
  const dir = segmentDirAt(d.host, d.at);
  let pts = panelReach({ ...d, at: standingPoint(d) }, dir, d.host.thickness);
  // The arrows of a glazed door are ink: each leaf's two panels come first.
  if (d.doorKind === "glazed_sliding") {
    const each = pts.length / (d.slide === "both" ? 2 : 1);
    pts = pts.filter((_, i) => i % each < 8);
  }
  if (pts.length === 0) return null;
  const along = pts.map((p) => p.x * dir.x + p.y * dir.y);
  const across = pts.map((p) => p.y * dir.x - p.x * dir.y);
  const [s0, s1, t0, t1] = [minOf(along), maxOf(along), minOf(across), maxOf(across)];
  return [
    [s0, t0],
    [s1, t0],
    [s1, t1],
    [s0, t1],
  ].map(([s, t]) => ({ x: s! * dir.x - t! * dir.y, y: s! * dir.y + t! * dir.x }));
}

/** The leaf of `d` hung at the face it opens towards, less the `graze` all round it. */
function hung(d: RDoor, s: DoorSwing, radius: number, graze: number): DoorSwing {
  const u = { x: (s.leafEnd.x - s.hinge.x) / s.radius, y: (s.leafEnd.y - s.hinge.y) / s.radius };
  const v = { x: (s.farJamb.x - s.hinge.x) / s.radius, y: (s.farJamb.y - s.hinge.y) / s.radius };
  const out = d.host!.thickness / 2 + graze;
  const hinge = { x: s.hinge.x + u.x * out + v.x * graze, y: s.hinge.y + u.y * out + v.y * graze };
  // In by the graze from both straight sides, and from the arc at every angle: √2 + 1 times it off the radius.
  const r = Math.max(EXACT_MM, radius - 2.5 * graze);
  const tip = (w: Point): Point => ({ x: hinge.x + w.x * r, y: hinge.y + w.y * r });
  return { ...s, hinge, radius: r, leafEnd: tip(u), farJamb: tip(v) };
}

const segmentKey = (s: WallSegment): string => `${s.index}|${s.wallId}`;

const boxOf = (ring: readonly Point[]): GridBox => ({
  minX: minOf(ring.map((p) => p.x)),
  minY: minOf(ring.map((p) => p.y)),
  maxX: maxOf(ring.map((p) => p.x)),
  maxY: maxOf(ring.map((p) => p.y)),
});

/** Does this wall come to the doorway itself, or cross it? It is then a corner or a junction there, and
 *  `W_OPENING_AT_JUNCTION` and `W_DOOR_NEAR_CORNER` judge those. */
function atDoorway(d: RDoor, w: WallSegment): boolean {
  const dir = segmentDirAt(d.host!, d.at);
  const reach = (d.host!.thickness + w.thickness) / 2 + GRAZE_MM;
  const [a, b] = [w.a, w.b].map((p) => {
    const [x, y] = [p.x - d.at.x, p.y - d.at.y];
    return { s: x * dir.x + y * dir.y, t: y * dir.x - x * dir.y };
  }) as [{ s: number; t: number }, { s: number; t: number }];
  // The part of its line within the doorway's depth: in the doorway's width?
  let [lo, hi] = [0, 1];
  if (a.t !== b.t) {
    const at = [(-reach - a.t) / (b.t - a.t), (reach - a.t) / (b.t - a.t)];
    [lo, hi] = [Math.max(0, Math.min(at[0]!, at[1]!)), Math.min(1, Math.max(at[0]!, at[1]!))];
  } else if (Math.abs(a.t) > reach) return false;
  if (lo > hi) return false;
  const [p, q] = [a.s + lo * (b.s - a.s), a.s + hi * (b.s - a.s)];
  const wide = (d.width + w.thickness) / 2 + GRAZE_MM;
  return Math.min(p, q) <= wide && Math.max(p, q) >= -wide;
}

function readBarriers(ctx: LintContext): LeafBarriers {
  const allowance = pairAllowance(ctx.building.planSteps);
  let index: { all: Barrier[]; near: (q: GridBox) => number[] } | null | undefined;
  const build = () => {
    if (!allowance.take(pairReads(8 * (ctx.wallSegs.length + ctx.connectors.length)))) return null;
    let paid = true;
    const walls = cutSegments(ctx, (steps) => {
      paid &&= allowance.take(steps);
    });
    if (!paid) return null;
    const all: Barrier[] = [];
    // A curved wall with a door in it is not cut here, and is not read.
    const open = new Set(ctx.connectors.flatMap(({ host }) => (host ? [`${host.index}|${host.wallId}`] : [])));
    for (const s of ctx.wallSegs)
      if (s.arc && !s.openRun && !open.has(segmentKey(s))) all.push({ ring: segmentSolid(s, s.thickness), wall: s });
    const whole = new Map(ctx.wallSegs.map((s) => [segmentKey(s), s] as const));
    for (const s of walls) {
      const wall = whole.get(segmentKey(s))!;
      if (!wall.openRun) all.push({ ring: segmentSolid(s, s.thickness), wall });
    }
    for (const d of ctx.doors) {
      if (d.doorKind !== "barn" && d.doorKind !== "sliding" && d.doorKind !== "glazed_sliding") continue;
      const ring = runOf(d);
      if (ring) all.push({ ring, door: d });
    }
    return { all, near: nearby(all.map(({ ring }) => boxOf(ring))) };
  };
  /** The barriers the leaf could meet; `null` when short. */
  const beside = (d: RDoor, s: DoorSwing, tries: number): Barrier[] | null => {
    if (!d.host) return [];
    if (allowance.refused.size > 0) return null;
    index ??= build();
    if (index === null) return null;
    // The square the leaf sweeps a quarter circle in.
    const { hinge: h, leafEnd: a, farJamb: b } = hung(d, s, s.radius, EXACT_MM);
    const found = index
      .near(boxOf([h, a, b, { x: a.x + b.x - h.x, y: a.y + b.y - h.y }]))
      .map((i) => index!.all[i]!)
      .filter(({ wall, door }) =>
        wall
          ? !(wall.wallId === d.host!.wallId && wall.index === d.host!.index) && !atDoorway(d, wall)
          : door !== d && door!.id !== d.id && sameStanding(door!, d),
      );
    return allowance.take(tries * SIDE_STEPS * found.reduce((n, b) => n + b.ring.length, 1)) ? found : null;
  };
  const meets = (d: RDoor, s: DoorSwing, b: Barrier, radius = s.radius, graze = GRAZE_MM): boolean =>
    swingGapToPolygon(hung(d, s, radius, graze), b.ring) === 0;
  return {
    hit(d, s) {
      let worst: BarrierHit | null = null;
      for (const b of beside(d, s, 1) ?? []) {
        if (!meets(d, s, b)) continue;
        if (!allowance.take(16 * SIDE_STEPS * b.ring.length)) break;
        // A shorter leaf at the same hinge lies inside a longer one: the longest that clears, by halving.
        let [room, hi] = [0, Math.ceil(s.radius)];
        while (hi - room > 1) {
          const mid = Math.floor((room + hi) / 2);
          if (meets(d, s, b, mid, EXACT_MM)) hi = mid;
          else room = mid;
        }
        if (!worst || room < worst.room) worst = { room, ...(b.wall ? { wall: b.wall } : { door: b.door! }) };
      }
      return worst;
    },
    clears(d, s, exact) {
      const close = beside(d, s, 1);
      return close !== null && !close.some((b) => meets(d, s, b, s.radius, exact ? EXACT_MM : GRAZE_MM));
    },
    short: () => allowance.refused.size > 0,
    file() {
      for (const stop of allowance.refused) ctx.skip(stop === "budget" ? "column-budget" : stop);
    },
  };
}
