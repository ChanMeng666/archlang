/**
 * Which walls of a storey run round no room (card RM9.557): a garden wall, a retaining wall, a screen. One small
 * test for every reader that asks what is the house and what stands in its garden: the slab and the ground
 * (`mesh/wall-on-ground.ts`), a lawn over the house (`mesh/over-rooms.ts`), the roof that is assumed.
 *
 * It is read off the plan as built, never off a name: a wall is the house's where one side of a room runs along it,
 * on its centreline or on its face, or where it stands in a room. A wall that only ends at the house touches a room's
 * side across its own thickness, which is no run.
 */
import type { SlabCuts } from "../mesh/slab-cuts.js";
import { boxOf, meet } from "./terrain.js";
import type { Level, Polygon, Pt, Wall } from "./types.js";

/** How far (µm) off a wall a room's side may be and still run along it. */
const ALONG_UM = 50_000;
/** A run is longer than this many thicknesses: a wall that ends there at 45° reads 1.42. */
const RUN = 1.5;
/** Of a wall's own thickness squared, what it may have in a room where it only ends at the house: at most a half. */
const END = 0.6;

/** The box (µm wide on each side of it) round the side `a`→`b`. */
function strip(a: Pt, b: Pt): Polygon | undefined {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const len = Math.hypot(dx, dy);
  if (len === 0) return undefined;
  const [nx, ny] = [Math.round((-dy / len) * ALONG_UM), Math.round((dx / len) * ALONG_UM)];
  return {
    outer: [
      [a[0] + nx, a[1] + ny],
      [b[0] + nx, b[1] + ny],
      [b[0] - nx, b[1] - ny],
      [a[0] - nx, a[1] - ny],
    ],
  };
}

const ringArea = (r: readonly Pt[]): number =>
  Math.abs(
    r.reduce((s, p, i) => s + p[0] * (r[(i + 1) % r.length] as Pt)[1] - (r[(i + 1) % r.length] as Pt)[0] * p[1], 0),
  ) / 2;
export const wallArea = (w: Pick<Wall, "footprint">): number =>
  w.footprint.reduce((s, p) => s + ringArea(p.outer) - (p.holes ?? []).reduce((t, h) => t + ringArea(h), 0), 0);

/**
 * The walls of `lv`, standing and demolished, that run round no room. None on a storey with no rooms: nothing there
 * says which walls are the house. Every comparison is paid for in `cuts` first; a wall it does not reach is the house's.
 */
export function freeWalls(lv: Pick<Level, "walls" | "demolished" | "floors">, cuts: SlabCuts): Set<Wall> {
  const out = new Set<Wall>();
  if (lv.floors.length === 0) return out;
  const rooms = lv.floors.map(({ polygon }) => ({ polygon, box: boxOf(polygon.outer) }));
  const ofRoom = (w: Wall): boolean => {
    if (!cuts.charge(rooms.length)) return true;
    const [x0, y0, x1, y1] = boxOf(w.footprint.flatMap((p) => p.outer));
    const near = [x0 - ALONG_UM, y0 - ALONG_UM, x1 + ALONG_UM, y1 + ALONG_UM] as const;
    const area = wallArea(w);
    const shared = (q: Polygon): number =>
      w.footprint.reduce((s, p) => s + (cuts.shared(p, q) ?? Number.POSITIVE_INFINITY), 0);
    return rooms.some(({ polygon, box }) => {
      if (!meet(near, box)) return false;
      const within = shared(polygon);
      if (within > END * w.thickness ** 2 || within > area / 4) return true;
      const ring = polygon.outer;
      if (!cuts.charge(ring.length)) return true;
      let run = 0;
      return ring.some((a, i) => {
        const b = ring[(i + 1) % ring.length] as Pt;
        const side = meet(near, boxOf([a, b])) ? strip(a, b) : undefined;
        if (side) run += shared(side) / (2 * ALONG_UM);
        return run > RUN * w.thickness || run * w.thickness > area / 2;
      });
    });
  };
  for (const w of [...lv.walls, ...(lv.demolished ?? [])]) if (w.footprint.length > 0 && !ofRoom(w)) out.add(w);
  return out;
}
