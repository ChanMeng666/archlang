/**
 * The plan's `site { terrain }` in the Scene3D (card RM9.428): the author's triangles as written, on the levels'
 * z, with the storeys that stand at them. Nothing is triangulated again, snapped or extrapolated. A leaf with no
 * core value import; the core's terrain is read by its shape, so a core without one reads as a plan without one.
 *
 * The work a terrain asks of the mesh is counted here, before anything is cut: a box read against a box is one
 * look, a triangle and an outline whose boxes meet {@link PAIR_LOOKS} more and the outline's own points. Over
 * {@link MAX_TERRAIN_LOOKS} the terrain is left out whole, with a row and a warning that say so.
 */
import { outdoorReach } from "./steps.js";
import { um } from "../units.js";
import { spotOf } from "../mesh/outline.js";
import { storeysAt } from "./ground.js";
import type { Assumption, Level, Pt, Terrain, TerrainCorner, Um } from "./types.js";
import { maxOf, minOf } from "../many.js";

/**
 * The most looks a terrain may ask for: some 3 s of cutting, measured on 200 to 9800 triangles under 5 to 400
 * surfaces. A survey of 271 triangles round a house takes under 20,000.
 */
export const MAX_TERRAIN_LOOKS = 5_000_000;
/** What one triangle and one outline whose boxes meet count for: the cut, against the look at two boxes. */
export const PAIR_LOOKS = 200;
export const TERRAIN_TOO_LARGE_RULE = "terrain-too-large";
/** The kinds built over the ground, not laid on it: they stay at their storey's floor. */
export const FLOOR_SURFACES: ReadonlySet<string> = new Set(["deck", "balcony"]);

/** The core's `site.terrain`, as this package reads it. */
interface SiteLike {
  terrain?: { tris: ReadonlyArray<{ pts: ReadonlyArray<{ x: number; y: number; z: number }> }> };
}

/** The mesh's row for a terrain that is not built, or not all of it. */
export const TERRAIN_INCOMPLETE_RULE = "terrain-cut-unresolved";

export interface TerrainIncomplete {
  code: "W3D_TERRAIN_INCOMPLETE";
  /** The lowest storey, where the ground is shown. */
  level: number;
  message: string;
}

export interface TerrainTooLarge {
  code: "W3D_TERRAIN_TOO_LARGE";
  triangles: number;
  message: string;
}

export type Box = readonly [number, number, number, number];
export const boxOf = (ps: ReadonlyArray<readonly number[]>): Box => {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of ps as ReadonlyArray<readonly [number, number]>) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  return [x0, y0, x1, y1];
};
export const meet = (a: Box, b: Box): boolean => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];

/** Every outline the mesh reads the triangles against, as its box and its points. */
function outlines(levels: readonly Level[]): Array<{ box: Box; points: number }> {
  const of = (ps: ReadonlyArray<readonly number[]>) => ({ box: boxOf(ps), points: ps.length });
  return levels.flatMap((lv) => [
    ...lv.outdoor.map((o) => of(o.polygon.outer)),
    // Steps: read once more, by themselves or with the flat surface they are part of.
    ...lv.outdoor.flatMap((o) => (o.steps ? [of(outdoorReach(o).outer)] : [])),
    ...lv.footprint.flatMap((r) => [of(r), ...r.map((p, i) => of([p, r[(i + 1) % r.length] as Pt]))]),
    ...lv.floors.map((f) => of(f.polygon.outer)),
    ...lv.fences.flatMap((f) => f.points.map((p, i) => of([p, f.points[(i + 1) % f.points.length] as Pt]))),
    ...lv.columns.map((c) => of([c.at])),
    ...lv.furniture.map((f) => of([spotOf(f)])),
  ]);
}

/** The looks `triangles` ask for, counted no further than past `most`. */
export function terrainLooks(triangles: Terrain["triangles"], levels: readonly Level[], most: number): number {
  const read = outlines(levels);
  let looks = triangles.length * read.length;
  if (looks > most) return looks;
  for (const t of triangles) {
    const box = boxOf(t);
    for (const o of read) if (meet(box, o.box)) looks += PAIR_LOOKS + o.points;
    if (looks > most) return looks;
  }
  return looks;
}

/** The stretch of `a`→`b` inside the triangle `t`, as shares of it; `undefined` where there is none. */
export function insideTriangle(
  a: Pt,
  b: Pt,
  t: ReadonlyArray<readonly number[]>,
): readonly [number, number] | undefined {
  const [p, q, r] = t as readonly [Pt, Pt, Pt];
  const turn = Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  let [from, to] = [0, 1];
  for (const [u, v] of [
    [p, q],
    [q, r],
    [r, p],
  ] as const) {
    const side = (s: Pt): number => turn * ((v[0] - u[0]) * (s[1] - u[1]) - (v[1] - u[1]) * (s[0] - u[0]));
    const [sa, sb] = [side(a), side(b)];
    if (sa < 0 && sb < 0) return undefined;
    if (sa < 0) from = Math.max(from, sa / (sa - sb));
    if (sb < 0) to = Math.min(to, sa / (sa - sb));
  }
  return from <= to ? [from, to] : undefined;
}

/** The height of the plane of `t` at the plan point `p`, no higher or lower than its corners. */
export function heightIn(t: Terrain["triangles"][number], p: readonly number[]): number {
  const [a, b, c] = t;
  const [ux, uy, vx, vy] = [b[0] - a[0], b[1] - a[1], c[0] - a[0], c[1] - a[1]];
  const [px, py] = [(p[0] as number) - a[0], (p[1] as number) - a[1]];
  const den = ux * vy - uy * vx;
  const z = a[2] + ((px * vy - py * vx) * (b[2] - a[2]) + (ux * py - uy * px) * (c[2] - a[2])) / den;
  return Math.max(Math.min(a[2], b[2], c[2]), Math.min(Math.max(a[2], b[2], c[2]), z));
}

/** The lowest and the highest ground along the outer walls, and whether some of them is off the triangles. */
function alongWalls(triangles: Terrain["triangles"], levels: readonly Level[]): { walls?: [Um, Um]; off: boolean } {
  const boxes = triangles.map(boxOf);
  let [lo, hi, off] = [Infinity, -Infinity, false];
  for (const ring of levels.flatMap((l) => l.house ?? l.footprint))
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length] as Pt;
      const box = boxOf([a, b]);
      const on: Array<readonly [number, number]> = [];
      triangles.forEach((t, k) => {
        const s = meet(box, boxes[k] as Box) ? insideTriangle(a, b, t) : undefined;
        if (!s) return;
        on.push(s);
        for (const f of s) {
          const z = Math.round(heightIn(t, [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]));
          lo = Math.min(lo, z);
          hi = Math.max(hi, z);
        }
      });
      let reached = 0;
      for (const [from, to] of on.sort((p, q) => p[0] - q[0]))
        if (from <= reached + 1e-9) reached = Math.max(reached, to);
      if (reached < 1 - 1e-9) off = true;
    });
  return { ...(lo <= hi ? { walls: [lo, hi] as [Um, Um] } : {}), off };
}

/**
 * `meta.terrain`, or `undefined` for a plan that writes none or one too large (then the row in `ledger` says so).
 * `ground`: the plan's flat ground on the levels' z, `written` when the plan writes it: it counts beside the
 * triangles where some of the walls are off them. `zero`: ±0, which the triangles' heights are measured from.
 */
export function terrainOf(
  site: object | undefined,
  levels: readonly Level[],
  datumLevel: number | undefined,
  { zero, ground, written }: { zero: Um; ground: Um; written: boolean },
  ledger: Assumption[],
): Terrain | undefined {
  const tris = (site as SiteLike | undefined)?.terrain?.tris;
  if (!tris?.length) return undefined;
  const triangles = tris.map(
    ({ pts }) => pts.map((p): TerrainCorner => [um(p.x), um(p.y), um(p.z) + zero]) as Terrain["triangles"][number],
  );
  const looks = terrainLooks(triangles, levels, MAX_TERRAIN_LOOKS);
  if (looks > MAX_TERRAIN_LOOKS) {
    ledger.push({
      kind: "site",
      field: "terrain",
      value: { built: false, triangles: triangles.length, looks_at_least: looks, limit: MAX_TERRAIN_LOOKS },
      provenance: "default",
      rule: TERRAIN_TOO_LARGE_RULE,
    });
    return undefined;
  }
  const { walls, off } = alongWalls(triangles, levels);
  const heights = [...(walls ?? []), ...(!walls || (off && written) ? [ground] : [])];
  return {
    triangles,
    levels: storeysAt(levels, datumLevel, minOf(heights), maxOf(heights)),
    ...(walls ? { walls } : {}),
  };
}

/** The warning a reader is shown for a terrain that was too large, read back from the scene's ledger. */
export function terrainTooLarge(assumptions: readonly Assumption[]): TerrainTooLarge[] {
  return assumptions
    .filter((a) => a.rule === TERRAIN_TOO_LARGE_RULE)
    .map((a) => {
      const { triangles, looks_at_least: looks } = a.value as { triangles: number; looks_at_least: number };
      return {
        code: "W3D_TERRAIN_TOO_LARGE",
        triangles,
        message: `The terrain is not built in 3D: its ${triangles} triangles against the plan's outdoor surfaces, walls and fences take at least ${looks} looks, over the limit of ${MAX_TERRAIN_LOOKS}. Outdoor surfaces stay as without it. Fewer triangles make it smaller.`,
      };
    });
}

/**
 * What a reader is told of a built Mesh3D: today, a terrain that is missing or has parts missing. It is known only
 * once the mesh is built, so it is read beside `adaptPlan`'s own warnings.
 */
export function meshWarnings(mesh: {
  assumptions: readonly Assumption[];
  nodes: ReadonlyArray<{ level: number }>;
}): TerrainIncomplete[] {
  const rows = mesh.assumptions.filter((a) => a.rule === TERRAIN_INCOMPLETE_RULE);
  if (rows.length === 0) return [];
  const whole = rows.find((a) => typeof a.value === "string");
  const level = mesh.nodes.reduce((low, n) => Math.min(low, n.level), Infinity);
  const message = whole
    ? `The terrain is not built in 3D (${whole.value}). Outdoor surfaces stay as without it. Fewer triangles, or outdoor surfaces with fewer corners, make it smaller.`
    : `Parts of the terrain are missing in 3D: ${rows
        .flatMap((a) => Object.entries(a.value as Record<string, number>))
        .map(([k, n]) => `${n} ${k.split("_")[0]}`)
        .join(", ")} could not be cut round the building and the outdoor surfaces.`;
  return [{ code: "W3D_TERRAIN_INCOMPLETE", level: Number.isFinite(level) ? level : 0, message }];
}
