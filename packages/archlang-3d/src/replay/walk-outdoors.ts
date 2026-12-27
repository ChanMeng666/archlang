/**
 * Where a visitor can step out onto an `outdoor` surface (card RM9.584): a terrace, a balcony, a landing before the
 * door, level with the storey's floor as the displayed mesh builds it. The mesh is asked, not the plan, because only it
 * says what of a surface is at the floor and what went down to the ground, along a terrain or was not built.
 *
 * Left out, so that the walk stops at the door or at the edge: whatever lies lower or on a slope; the treads of a
 * flight of steps, the place of one that leads up over another surface, and that of one whose height the plan does not
 * give, which the mesh draws flat; a landing whose own level the core does not know; and water. No height is made up here.
 */
import { openToSky } from "../mesh/build.js";
import { where } from "../mesh/extrude.js";
import { SlabCuts } from "../mesh/slab-cuts.js";
import { triangles } from "../scene3d/overlap.js";
import { balconyRailPieces, fenceRuns } from "../mesh/outdoor.js";
import { maxOf, minOf } from "../many.js";
import type { Mesh3D } from "../mesh/types.js";
import type { Level, Polygon, Pt, Ring3 } from "../scene3d/types.js";

/** How far (µm) over the floor a surface's top may be: it is lifted half a millimetre over each it lies on. */
const LEVEL_UM = 10_000;
/** Half the thickness (µm) a fence stops the visitor's body at. */
const FENCE_HALF_UM = 25_000;

interface Face {
  order: number;
  ring: [Pt, Pt, Pt];
  /** Its height at a point of the plan. */
  height: (p: Pt) => number;
  /** Whether it lies at the storey's floor, at a level the core knows. */
  level: boolean;
  wet: boolean;
  left: number;
  right: number;
  near: number;
  far: number;
}
export interface OutdoorFloor {
  /** Extent of all candidate dry tops in µm if any cut could not be read. */
  omitted: () => { left: number; right: number; near: number; far: number } | undefined;
  /** Dry top triangles at floor height. Only the locator asks for them. */
  faces: () => Iterable<Ring3>;
  /** Whether what lies on top at `p` is level with the floor: it stops a climb from below, water or not. */
  laid: (p: Pt) => boolean;
  /** Whether a visitor can stand there: laid, not water, and no place of steps. */
  under: (p: Pt) => boolean;
  /**
   * Whether water, at whatever level, or a place of steps is there: it stops the visitor within the walls too. Water
   * does not where the mesh has a roof or a storey's slab over the place, and the assumed roof reads no yard or pool
   * there: that is a floor of the house, whatever the site has below it, and a corridor with no `room` is walked as its
   * rooms are (card RM9.608).
   */
  shut: (p: Pt) => boolean;
  /** What a visitor out there cannot pass: fences and a balcony's railing. */
  guards: Polygon[];
}

const within = (p: Pt, poly: Polygon): boolean =>
  where(p, poly.outer) !== false && !poly.holes?.some((h) => where(p, h) === true);

/** Where the water is above this particular dry face. The difference of
 * the two planes is linear on each edge. Ties go to the first face, as in topAt. */
function above(water: Face, dry: Face): Ring3 {
  const delta = (p: Pt) => water.height(p) - dry.height(p);
  const outer: Ring3 = [];
  let higher = water.order < dry.order;
  let a = water.ring[2];
  let h = delta(a);
  for (const b of water.ring) {
    const k = delta(b);
    if ((h < 0 && k > 0) || (h > 0 && k < 0)) {
      const t = h / (h - k);
      outer.push([Math.round(a[0] + t * (b[0] - a[0])), Math.round(a[1] + t * (b[1] - a[1]))]);
    }
    if (k > 0) higher = true;
    if (k >= 0) outer.push(b);
    a = b;
    h = k;
  }
  return higher ? outer : [];
}

/** What `mesh` builds of `level`'s surfaces, with the fences, or nothing where the storey has neither. */
export function outdoorFloor(level: Level, mesh: Mesh3D): OutdoorFloor | undefined {
  if (!level.outdoor.length && !level.fences.length) return undefined;
  const surfaces = new Map(level.outdoor.map((o) => [o.id, o]));
  const faces: Face[] = [];
  const bounds = { left: Infinity, right: -Infinity, near: Infinity, far: -Infinity };
  for (const n of mesh.nodes) {
    if (n.kind !== "outdoor" || n.level !== level.level || n.part) continue;
    const o = surfaces.get(n.id);
    if (!o) continue;
    const unknown = o.steps?.startUnknown || o.steps?.omitted === "start-unknown";
    for (const { positions: q, indices } of n.shells)
      for (let t = 0; t < indices.length; t += 3) {
        const at = [0, 1, 2].map((k) => 3 * (indices[t + k] as number));
        const up = at.map((i) => q[i + 1] as number) as [number, number, number];
        const ring = at.map((i): Pt => [q[i] as number, q[i + 2] as number]) as Face["ring"];
        const [a, b, c] = ring;
        // The shells are wound outward: this is over 0 on a face that looks up.
        const turn = (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]);
        if (turn <= 0) continue;
        const face: Face = {
          order: faces.length,
          ring,
          height: (p) => {
            const [x, y] = [p[0] - a[0], p[1] - a[1]];
            const v = (y * (c[0] - a[0]) - x * (c[1] - a[1])) / turn;
            const w = ((b[1] - a[1]) * x - (b[0] - a[0]) * y) / turn;
            return up[0] + v * (up[1] - up[0]) + w * (up[2] - up[0]);
          },
          level: !unknown && up.every((y) => y >= level.elevation && y <= level.elevation + LEVEL_UM),
          wet: o.surface === "water",
          left: Math.min(a[0], b[0], c[0]),
          right: Math.max(a[0], b[0], c[0]),
          near: Math.min(a[1], b[1], c[1]),
          far: Math.max(a[1], b[1], c[1]),
        };
        faces.push(face);
        if (face.level && !face.wet) {
          bounds.left = Math.min(bounds.left, face.left);
          bounds.right = Math.max(bounds.right, face.right);
          bounds.near = Math.min(bounds.near, face.near);
          bounds.far = Math.max(bounds.far, face.far);
        }
      }
  }
  /** The places of flights that lead up, through whatever is laid under them, and of those the mesh drew flat. */
  const flights = level.outdoor.flatMap(({ steps, polygon }) => {
    if (!steps || (steps.drop && steps.dir !== "up")) return [];
    const [xs, ys] = [polygon.outer.map((q) => q[0]), polygon.outer.map((q) => q[1])];
    const { side, run } = steps;
    const [x0, x1, y0, y1] = [minOf(xs), maxOf(xs), minOf(ys), maxOf(ys)];
    // Where the surface ends the visitor still stands on it.
    if (side === "left") return [{ x0: x0 - run, x1: x0 - 1, y0, y1 }];
    if (side === "right") return [{ x0: x1 + 1, x1: x1 + run, y0, y1 }];
    if (side === "top") return [{ x0, x1, y0: y0 - run, y1: y0 - 1 }];
    return [{ x0, x1, y0: y1 + 1, y1: y1 + run }];
  });
  const topAt = (p: Pt): Face | undefined => {
    let found: Face | undefined;
    let top = -Infinity;
    for (const f of faces) {
      if (p[0] < f.left || p[0] > f.right || p[1] < f.near || p[1] > f.far || where(p, f.ring) === false) continue;
      const h = f.height(p);
      if (h > top) [found, top] = [f, h];
    }
    return found;
  };
  const onFlight = (p: Pt): boolean =>
    flights.some((b) => p[0] >= b.x0 && p[0] <= b.x1 && p[1] >= b.y0 && p[1] <= b.y1);
  /** The roofs and slabs over the storey's floor, by their upward faces. Read once, as {@link open} is. */
  let lids: Lid[] | undefined;
  /** Whether the mesh has a roof or a slab over `p`: with none drawn or assumed there, the sky is. */
  const covered = (p: Pt): boolean => {
    lids = lids ?? lidsOver(level, mesh);
    return lids.some(
      (t) => p[0] >= t.left && p[0] <= t.right && p[1] >= t.near && p[1] <= t.far && where(p, t.ring) !== false,
    );
  };
  // Read once, and only when the visitor comes to water where no room is.
  let sky: { roofed?: readonly Polygon[] } | undefined;
  /** Whether `p` is open to the sky. Where the reading does not resolve it is taken to be: water stops the visitor. */
  const open = (p: Pt): boolean => {
    sky = sky ?? openToSky(level) ?? { roofed: [] };
    const { roofed } = sky;
    return roofed !== undefined && !roofed.some((r) => within(p, r));
  };
  // The locator can revisit a storey. Spend its allowance only on first use,
  // retaining even a partial result and never filling across unresolved water.
  let rings: Ring3[] | undefined;
  let incomplete = false;
  function clip(result: Ring3[]): boolean {
    let complete = true;
    if (bounds.left === Infinity) return true;
    const cuts = new SlabCuts();
    if (!cuts.charge(faces.length * 2)) return false;
    const water = faces.filter((f) => f.wet);
    for (const f of faces) {
      if (!f.level || f.wet) continue;
      // One allowance per map, including candidates and their three edges.
      if (!cuts.charge(4 * water.length)) return false;
      const masks: Polygon[] = [];
      for (const w of water) {
        if (w.left >= f.right || w.right <= f.left || w.near >= f.far || w.far <= f.near) continue;
        const outer = above(w, f);
        if (outer.length >= 3) masks.push({ outer });
      }
      if (!masks.length) {
        result.push(f.ring);
        continue;
      }
      // Omit unresolved cuts. Never paint the whole terrace over a pool.
      const split = cuts.cut({ outer: f.ring }, masks, "roof");
      if (cuts.refused) return false;
      if (!split) {
        complete = false;
        continue;
      }
      for (const p of split.clear) {
        const corners = (p.holes ?? []).reduce((n, h) => n + h.length, p.outer.length);
        if (!cuts.charge(corners ** 2)) return false;
        // Earcut's winding is opposite to the mesh tops. Keep overlaps filled.
        for (const [a, b, c] of triangles(p)) result.push([a, c, b]);
      }
    }
    return complete;
  }
  function read(): Ring3[] {
    if (!rings) {
      rings = [];
      incomplete = !clip(rings);
    }
    return rings;
  }
  return {
    faces: () => read().values(),
    omitted: () => {
      read();
      return incomplete ? { ...bounds } : undefined;
    },
    laid: (p) => topAt(p)?.level === true,
    under: (p) => {
      const f = topAt(p);
      return f?.level === true && !f.wet && !onFlight(p);
    },
    shut: (p) => onFlight(p) || (topAt(p)?.wet === true && (!covered(p) || open(p))),
    guards: [
      ...level.fences.flatMap((f) => fenceRuns(f).runs.map(([a, b]) => band(a, b))),
      ...level.outdoor.flatMap((o) => (o.rail?.length ? railOf(o.polygon, o.rail) : [])),
    ],
  };
}

/** A face over the storey, on the plan. */
interface Lid {
  ring: [Pt, Pt, Pt];
  left: number;
  right: number;
  near: number;
  far: number;
}

/** What `mesh` built of roofs and of storeys' slabs above `level`'s floor: each solid by the faces that look up. */
function lidsOver(level: Level, mesh: Mesh3D): Lid[] {
  const lids: Lid[] = [];
  for (const n of mesh.nodes) {
    if (n.kind !== "roof" && n.kind !== "slab") continue;
    for (const { positions: q, indices } of n.shells)
      for (let t = 0; t < indices.length; t += 3) {
        const at = [0, 1, 2].map((k) => 3 * (indices[t + k] as number));
        if (at.some((i) => (q[i + 1] as number) <= level.elevation + LEVEL_UM)) continue;
        const ring = at.map((i): Pt => [q[i] as number, q[i + 2] as number]) as Lid["ring"];
        const [a, b, c] = ring;
        if ((b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]) <= 0) continue;
        lids.push({
          ring,
          left: Math.min(a[0], b[0], c[0]),
          right: Math.max(a[0], b[0], c[0]),
          near: Math.min(a[1], b[1], c[1]),
          far: Math.max(a[1], b[1], c[1]),
        });
      }
  }
  return lids;
}

/** The run `a`-`b` of a fence as a strip. */
function band(a: Pt, b: Pt): Polygon {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const [nx, ny] = [((b[1] - a[1]) / len) * FENCE_HALF_UM, (-(b[0] - a[0]) / len) * FENCE_HALF_UM];
  const outer: Ring3 = [
    [a[0] + nx, a[1] + ny],
    [b[0] + nx, b[1] + ny],
    [b[0] - nx, b[1] - ny],
    [a[0] - nx, a[1] - ny],
  ];
  return { outer };
}

/** The pieces of a balcony's railing that reach its top: its rail, and the posts. */
function railOf(polygon: Polygon, sides: readonly string[]): Polygon[] {
  const pieces = balconyRailPieces(polygon, sides);
  const top = pieces.reduce((m, p) => Math.max(m, p.z[1]), 0);
  return pieces.filter((p) => p.z[1] === top).map((p) => p.poly);
}
