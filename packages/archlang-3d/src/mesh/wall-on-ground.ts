/**
 * The walls that run round no room (`freeWalls`), on a storey whose outdoor ground is not its floor (card RM9.557): a
 * garden wall and a retaining wall are no part of the house's slab, and stand on the ground they are drawn on.
 *
 * As a post outdoors does (`postOn`): the wall goes to the ground whole, its height measured from there, and one that
 * carries something keeps its top and only reaches further down. A wall has one foot, on the lowest ground under it,
 * so none of it hangs on a slope; the ground climbs along it from there. In a courtyard or on a deck it is at the floor.
 */
import { FLOOR_OVERLAP_MIN_UM2 } from "../scene3d/overlap.js";
import { insideTriangle } from "../scene3d/terrain.js";
import type { Assumption, Level, Polygon, Pt, Ring3, Um, Wall } from "../scene3d/types.js";
import { wallArea } from "../scene3d/free-walls.js";
import type { StoreyGround } from "./site-ground.js";
import type { SlabCuts } from "./slab-cuts.js";
import { outsideTerrain, type TerrainField } from "./terrain.js";

/** A storey as the mesh lays it: `footprint` is the house's outline, `walled` that of all its walls. */
export interface LaidLevel extends Level {
  walled?: Ring3[];
}

/** The storey without its free walls in the outline the slab is laid by; itself where it has none. */
export const houseLevel = (lv: Level): LaidLevel =>
  lv.house ? { ...lv, footprint: lv.house, walled: lv.footprint } : lv;

/** How one wall goes to the ground. */
export interface WallMove {
  /** How far the wall goes with what is in it, µm; 0 for one that keeps its top. */
  by: Um;
  /** What a wall that keeps its top is built down by: its plan clear of the house, down to `foot`. */
  base?: { polys: Polygon[]; foot: Um };
  /** The wall's body in parts, and those in the house's own walls, which stay: they fill the joint there. */
  body?: Polygon[];
  stay?: ReadonlySet<Polygon>;
}

/** How much of a wall lies under roofs, or under the storey above, for it to carry them. */
const CARRIES = 0.5;

const sides = ({ outer }: Polygon): Array<readonly [Pt, Pt]> =>
  outer.map((a, i) => [a, outer[(i + 1) % outer.length] as Pt] as const);
const between = (a: Pt, b: Pt, t: number): Pt => [
  Math.round(a[0] + (b[0] - a[0]) * t),
  Math.round(a[1] + (b[1] - a[1]) * t),
];

/** The lowest ground under a wall; `undefined` where none of it is on the ground, `null` where it is not paid for. */
function footOf(w: Wall, ground: StoreyGround, field: TerrainField | undefined, edges: number, cuts: SlabCuts) {
  let low: Um | undefined;
  const take = (z: Um): void => {
    low = Math.min(low ?? z, z);
  };
  for (const [a, b] of w.footprint.flatMap(sides)) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const { found, reads } = field?.along(a, b) ?? { found: [], reads: 0 };
    const looks = 3 * (found.length + 1) * (edges + (field?.deepest ?? 0));
    if (!cuts.charge(reads + looks)) return null;
    let on = 0;
    for (const tri of found) {
      const s = insideTriangle(a, b, (field as TerrainField).plans[tri] as Pt[]);
      if (!s) continue;
      const [p, q] = [between(a, b, s[0]), between(a, b, s[1])];
      on += (s[1] - s[0]) * len;
      if (![between(a, b, (s[0] + s[1]) / 2), p, q].some(ground.at)) continue;
      for (const c of [p, q]) take((field as TerrainField).height(tri, c));
    }
    // Off the triangles for no more than its own thickness, a wall stands across a gap in them: a retained edge.
    if (field && len - on <= w.thickness) continue;
    const flat = [between(a, b, 0.5), a, b].some((p) => field?.under(p) === undefined && ground.at(p));
    if (flat) take(ground.flat);
    // The flat ground is one height.
    if (flat && !field) break;
  }
  return low;
}

/**
 * How the walls `free` of `lv` go to the ground. `over`: what may lie on them, the roofs and the storey above;
 * `roofed`: the storey's assumed flat roof lies on every wall as high as the storey. Each is paid for in `cuts`: past
 * them a wall stays at the floor, and is said.
 */
export function wallMoves(
  lv: Level,
  free: ReadonlySet<Wall>,
  ground: StoreyGround,
  field: TerrainField | undefined,
  over: readonly Polygon[],
  roofed: boolean,
  cuts: SlabCuts,
  ledger: Assumption[],
): Map<Wall, WallMove> {
  const out = new Map<Wall, WallMove>();
  const e = lv.elevation;
  const house = lv.footprint.map((outer): Polygon => ({ outer: [...outer] }));
  const edges = [...house, ...lv.floors.map((f) => f.polygon), ...lv.outdoor.map((o) => o.polygon)].reduce(
    (n, p) => n + p.outer.length,
    0,
  );
  const carries = (w: Wall): boolean => {
    if (w.heightAuthored && w.height < lv.storeyHeight) return false;
    if (roofed) return true;
    const most = w.heightAuthored && w.height > lv.storeyHeight ? 0 : CARRIES * wallArea(w);
    let on = 0;
    return over.some((q) => {
      for (const p of w.footprint) on += cuts.shared(p, q) ?? Number.POSITIVE_INFINITY;
      return on > Math.max(FLOOR_OVERLAP_MIN_UM2, most);
    });
  };
  /** `polys` in the house's own walls and clear of them; `undefined` when they cannot be cut. */
  const atHouse = (polys: readonly Polygon[]) => {
    const parts = polys.map((p) =>
      house.some((h) => (cuts.shared(p, h) ?? 1) > 0) ? cuts.cut(p, house, "roof") : { under: [], clear: [p] },
    );
    return parts.includes(null)
      ? undefined
      : { under: parts.flatMap((p) => p?.under ?? []), clear: parts.flatMap((p) => p?.clear ?? []) };
  };
  for (const w of free) {
    const foot = footOf(w, ground, field, edges, cuts);
    const row = (value: unknown, provenance: Assumption["provenance"]): void => {
      ledger.push({
        kind: "wall",
        id: w.id,
        field: `foot_mm(L${lv.level})`,
        value,
        provenance,
        rule: "wall-on-ground",
      });
    };
    if (foot === null) {
      row(
        { foot: e / 1000, why: "at the floor: finding the ground under it takes more than the allowance" },
        "default",
      );
      continue;
    }
    const at = w.footprint.flatMap((p) => p.outer).find((p) => ground.past(p));
    if (field && foot === undefined && at)
      ledger.push(outsideTerrain("wall", w.id, lv.level, ground.zAt(at), !ground.at(at)));
    if (foot === undefined || foot === e) continue;
    const kept = carries(w);
    if (kept && foot > e) continue;
    const parts = atHouse(kept ? w.footprint : w.body);
    if (kept) out.set(w, { by: 0, base: { polys: parts?.clear ?? w.footprint, foot } });
    else
      out.set(w, {
        by: foot - e,
        ...(parts?.under.length ? { body: [...parts.clear, ...parts.under], stay: new Set(parts.under) } : {}),
      });
    row({ foot: foot / 1000, top: kept ? "kept" : "moved with it" }, "derived");
  }
  return out;
}

/** The move of the wall a piece hung outdoors is on: the one whose face is at its back, or 0. */
export function hungOn(
  moves: ReadonlyMap<Wall, WallMove>,
  { centre, size }: { centre: Pt; size: { w: number; d: number } },
  cuts: SlabCuts,
): Um {
  const reach = Math.max(size.w, size.d) / 2 + 50_000;
  const near = (p: Polygon): boolean =>
    cuts.charge(p.outer.length) &&
    sides(p).some(([a, b]) => {
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      const len2 = dx * dx + dy * dy;
      const t = len2 ? Math.max(0, Math.min(1, ((centre[0] - a[0]) * dx + (centre[1] - a[1]) * dy) / len2)) : 0;
      return Math.hypot(a[0] + dx * t - centre[0], a[1] + dy * t - centre[1]) <= reach;
    });
  for (const [w, { by }] of moves) if (by !== 0 && w.footprint.some(near)) return by;
  return 0;
}
