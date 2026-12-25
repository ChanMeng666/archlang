/**
 * Which walls of a storey run round no room (card RM9.557): a garden wall, a retaining wall, a screen. One small
 * test for every reader that asks what is the house and what stands in its garden: the outline of the slab
 * (`Level.house`), the walls on the ground (`mesh/wall-on-ground.ts`), a lawn over the house (`mesh/over-rooms.ts`),
 * and, on a storey such a wall leaves, the flat roof that is assumed.
 *
 * It is read off the plan as built, never off a name: a wall is the house's where its face runs along one side of a
 * room, no further off it than the core lets a wall stand off the room it bounds, or where it stands in a room. A wall
 * that only ends at the house turns no more than its own end to the room, which is no run. A chimney that a house wall
 * closes (`mesh/stack.ts`) is the house's too, however thick that wall is.
 */
import type { SlabCuts } from "../mesh/slab-cuts.js";
import { houseStack } from "../mesh/stack.js";
import { boxOf, meet } from "./terrain.js";
import type { Level, Pt, Wall } from "./types.js";

/** How far (µm) off a room's side the face of a wall along it may be: the core's own tolerance (`DEFAULT_TOL`). */
const OFF_UM = 200_000;
/** Rounded corners move a face by about this much (µm). */
const ROUND_UM = 2;
/** The least cosine between a face and the side it runs along: 10°. A face at more of an angle only passes by. */
const ALONG = 0.985;
/** A run is longer than this many thicknesses: a wall that ends there at 45° reads 1.42. */
const RUN = 1.5;
/** Of a wall's own thickness squared, what it may have in a room where it only ends at the house: at most a half. */
const END = 0.6;

const signed = (r: readonly Pt[]): number =>
  r.reduce((s, p, i) => s + p[0] * (r[(i + 1) % r.length] as Pt)[1] - (r[(i + 1) % r.length] as Pt)[0] * p[1], 0) / 2;
const ringArea = (r: readonly Pt[]): number => Math.abs(signed(r));
export const wallArea = (w: Pick<Wall, "footprint">): number =>
  w.footprint.reduce((s, p) => s + ringArea(p.outer) - (p.holes ?? []).reduce((t, h) => t + ringArea(h), 0), 0);

type Side = readonly [Pt, Pt];
/** The sides of a ring so that what it bounds is on their left; `hole`: it bounds what is outside it. */
function sidesOf(ring: readonly Pt[], hole = false): Side[] {
  const forth = signed(ring) > 0 !== hole;
  return ring.map((p, i) => {
    const q = ring[(i + 1) % ring.length] as Pt;
    return forth ? [p, q] : [q, p];
  });
}

/**
 * How much (µm) of the wall's side `c`→`d` is a face towards the room along the room's side `a`→`b`. Both have their own
 * inside on the left, so a face towards the room runs against the room's side. It may be off the room by `OFF_UM`, and
 * in it by as much as half a wall drawn on the side (`into`).
 */
function faced([a, b]: Side, [c, d]: Side, into: number): number {
  const [ux, uy] = [b[0] - a[0], b[1] - a[1]];
  const [vx, vy] = [d[0] - c[0], d[1] - c[1]];
  const [len, own] = [Math.hypot(ux, uy), Math.hypot(vx, vy)];
  if (len === 0 || own === 0) return 0;
  // The far face of a wall that stands off the room runs with the side, the near one against it.
  if ((ux * vx + uy * vy) / (len * own) > -ALONG) return 0;
  const along = (p: Pt): number => ((p[0] - a[0]) * ux + (p[1] - a[1]) * uy) / len;
  const off = (p: Pt): number => ((p[0] - a[0]) * -uy + (p[1] - a[1]) * ux) / len;
  // The stretch of it, as shares of its length, at a distance the room's side reaches.
  let [t0, t1] = [0, 1];
  const keep = (from: number, to: number, least: number, most: number): void => {
    if (from === to) {
      if (from < least || from > most) t1 = -1;
      return;
    }
    const [p, q] = [(least - from) / (to - from), (most - from) / (to - from)];
    [t0, t1] = [Math.max(t0, Math.min(p, q)), Math.min(t1, Math.max(p, q))];
  };
  keep(off(c), off(d), -OFF_UM - ROUND_UM, into + ROUND_UM);
  keep(along(c), along(d), 0, len);
  return Math.max(0, t1 - t0) * own;
}

/**
 * The walls of `lv`, standing and demolished, that run round no room. None on a storey with no rooms: nothing there
 * says which walls are the house. Every comparison is paid for in `cuts` first; a wall it does not reach is taken as
 * the house's, and is put in `unread`.
 */
export function freeWalls(lv: Level, cuts: SlabCuts, unread: Wall[] = []): Set<Wall> {
  const out = new Set<Wall>();
  if (lv.floors.length === 0) return out;
  const rooms = lv.floors.map(({ polygon }) => ({
    polygon,
    box: boxOf(polygon.outer),
    sides: [...sidesOf(polygon.outer), ...(polygon.holes ?? []).flatMap((h) => sidesOf(h, true))],
  }));
  /** `undefined`: the allowance does not reach. */
  const ofRoom = (w: Wall): boolean | undefined => {
    if (!cuts.charge(rooms.length)) return undefined;
    const [x0, y0, x1, y1] = boxOf(w.footprint.flatMap((p) => p.outer));
    const far = OFF_UM + ROUND_UM;
    const near = [x0 - far, y0 - far, x1 + far, y1 + far] as const;
    const area = wallArea(w);
    const faces = w.footprint.flatMap((p) => [
      ...sidesOf(p.outer),
      ...(p.holes ?? []).flatMap((h) => sidesOf(h, true)),
    ]);
    for (const { polygon, box, sides } of rooms) {
      if (!meet(near, box)) continue;
      let run = 0;
      let within = 0;
      for (const p of w.footprint) {
        const shared = cuts.shared(p, polygon);
        if (shared === undefined) return undefined;
        within += shared;
      }
      if (within > END * w.thickness ** 2 || within > area / 4) return true;
      if (!cuts.charge(sides.length)) return undefined;
      for (const side of sides) {
        if (!meet(near, boxOf(side))) continue;
        if (!cuts.charge(faces.length)) return undefined;
        for (const f of faces) run += faced(side, f, w.thickness);
        if (run > RUN * w.thickness || run * w.thickness > area / 2) return true;
      }
    }
    if (!w.heightAuthored || w.cuts.length > 0) return false;
    const before = cuts.refused;
    const stack = houseStack(w, lv, cuts);
    return cuts.refused > before ? undefined : !!stack && !stack.annexe;
  };
  for (const w of [...lv.walls, ...(lv.demolished ?? [])]) {
    if (w.footprint.length === 0) continue;
    const house = ofRoom(w);
    if (house === undefined) unread.push(w);
    else if (!house) out.add(w);
  }
  return out;
}
