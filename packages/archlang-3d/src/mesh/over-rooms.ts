/**
 * What of a lawn is drawn where the plan draws it over the house (card RM9.557). Grass, planting, soil, gravel, sand
 * and water are ground: over the rooms and the walls round them there is a floor instead, so that part is not built,
 * and none of it shows on a doorstep. A paved surface, a deck and a balcony are built on a slab and stay whole.
 *
 * Only the storey's own rooms and walls count, not the slab in between: a lawn in a courtyard, and one on a roof over
 * the rooms of the storey below, are drawn. So is one that lies in the rooms whole: a plan that writes an indoor pool
 * or a planter means it.
 */
import type { Assumption, Level, Outdoor, Polygon, Wall } from "../scene3d/types.js";
import { boxOf, meet } from "../scene3d/terrain.js";
import { prism } from "./extrude.js";
import { cutUnder, planArea } from "./slab.js";
import type { SlabCuts } from "./slab-cuts.js";
import { isNothing, perimeter } from "./terrain.js";

/** The surfaces that are ground itself, not something built on it. */
export const EARTH_SURFACES: ReadonlySet<string> = new Set(["lawn", "planting", "soil", "gravel", "sand", "water"]);

/** What of one storey's surfaces is built. */
export interface OffRooms {
  /** The surfaces that lose a part over the rooms, and what is left of each. */
  left: ReadonlyMap<string, Polygon[]>;
  /** `polys`, parts of the surface `id`, less the rooms; the same where it loses nothing. */
  less(id: string, polys: Polygon[]): Polygon[];
}

/** `free`: the storey's walls that run round no room; a lawn lies under them as before. */
export function offRooms(
  lv: Level,
  free: ReadonlySet<Wall>,
  cuts: SlabCuts,
  ledger: Assumption[],
): OffRooms | undefined {
  const earth = lv.outdoor.filter((o) => EARTH_SURFACES.has(o.surface));
  if (earth.length === 0) return undefined;
  const house = [
    ...lv.walls.filter((w) => !free.has(w)).flatMap((w) => w.footprint),
    ...lv.floors.map((f) => f.polygon),
  ].map((polygon) => ({ polygon, box: boxOf(polygon.outer) }));
  const arcs = lv.wallArcPoints && new Set(lv.wallArcPoints.map((p) => `${p[0]},${p[1]}`));
  const corners = (p: Polygon): number => p.outer.length + (p.holes ?? []).reduce((n, h) => n + h.length, 0);
  const cut = (p: Polygon): { under: Polygon[]; clear: Polygon[] } | null => {
    if (!cuts.charge(house.length)) return null;
    const box = boxOf(p.outer);
    const near = house.filter((h) => meet(box, h.box)).map((h) => h.polygon);
    if (near.length === 0) return { under: [], clear: [p] };
    if (!cuts.charge(near.reduce((n, q) => n + corners(q), corners(p)) ** 2)) return null;
    return cutUnder(p, near, "slab", cuts.curveTolMm, arcs, "region");
  };
  // Along a curved wall a lawn drawn to the arc shows past the chords by up to their tolerance: it is not on the house.
  const wide = (p: Polygon): boolean => 2 * planArea([p]) > cuts.curveTolMm * 1000 * perimeter(p);
  const left = new Map<string, Polygon[]>();
  const row = (o: Outdoor, value: string, provenance: Assumption["provenance"]): Assumption => ({
    kind: "outdoor",
    id: o.id,
    field: `over_the_rooms(L${lv.level})`,
    value,
    provenance,
    rule: "outdoor-not-over-rooms",
  });
  for (const o of earth) {
    const whole = cut(o.polygon);
    if (whole && !whole.under.some(wide)) continue;
    const clear = whole?.clear.filter((p) => !isNothing(p));
    if (clear?.length === 0) continue;
    if (!clear || clear.some((p) => !prism(p, 0, 1))) {
      ledger.push(row(o, "drawn: it could not be cut at the walls", "default"));
      continue;
    }
    left.set(o.id, clear);
    ledger.push(row(o, "not drawn", "derived"));
  }
  if (left.size === 0) return undefined;
  const less = (id: string, polys: Polygon[]): Polygon[] =>
    left.has(id) ? polys.flatMap((p) => cut(p)?.clear.filter((q) => !isNothing(q)) ?? [p]) : polys;
  return { left, less };
}
