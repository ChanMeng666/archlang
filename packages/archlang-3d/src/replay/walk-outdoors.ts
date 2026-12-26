/**
 * Where a visitor can step out onto an `outdoor` surface (card RM9.584): a terrace, a balcony, a landing before the
 * door, level with the storey's floor as the displayed mesh builds it. The mesh is asked, not the plan, because only it
 * says what of a surface is at the floor and what went down to the ground, along a terrain or was not built.
 *
 * Left out, so that the walk stops at the door or at the edge: whatever lies lower or on a slope; the treads of a
 * flight of steps, the place of one that leads up over another surface, and that of one whose height the plan does not
 * give, which the mesh draws flat; a landing whose own level the core does not know; and water. No height is made up here.
 */
import { where } from "../mesh/extrude.js";
import { balconyRailPieces, fenceRuns } from "../mesh/outdoor.js";
import { maxOf, minOf } from "../many.js";
import type { Mesh3D } from "../mesh/types.js";
import type { Level, Polygon, Pt, Ring3 } from "../scene3d/types.js";

/** How far (µm) over the floor a surface's top may be: it is lifted half a millimetre over each it lies on. */
const LEVEL_UM = 10_000;
/** Water with more than this share of it outside the walls is the site's, not a yard's; so is what a room has half of it in. */
const OUTSIDE = 0.1;
const HALF = 0.5;
/** A share is read at the points of a grid of this many a side: a count, whatever the size of the plan. */
const SAMPLES = 9;
/** The most corners read for all of a storey's water. What is left past it stops the visitor, as a yard's does. */
const MAX_SITE_READS = 10_000_000;
/** Half the thickness (µm) a fence stops the visitor's body at. */
const FENCE_HALF_UM = 25_000;

interface Face {
  ring: [Pt, Pt, Pt];
  /** Its height at a point of the plan. */
  height: (p: Pt) => number;
  /** Whether it lies at the storey's floor, at a level the core knows. */
  level: boolean;
  wet: boolean;
  /** Water of the site that the storey stands over ({@link siteWater}). */
  site: boolean;
  left: number;
  right: number;
  near: number;
  far: number;
}
export interface OutdoorFloor {
  /** Dry top triangles at floor height. Only the locator asks for them. */
  faces: () => Iterable<Ring3>;
  /** Whether what lies on top at `p` is level with the floor: it stops a climb from below, water or not. */
  laid: (p: Pt) => boolean;
  /** Whether a visitor can stand there: laid, not water, and no place of steps. */
  under: (p: Pt) => boolean;
  /**
   * Whether water, at whatever level, or a place of steps is there: it stops the visitor within the walls too. Not the
   * site's own water, which a house stands over (card RM9.608): a corridor with no `room` is walked, as its rooms are.
   */
  shut: (p: Pt) => boolean;
  /** What a visitor out there cannot pass: fences and a balcony's railing. */
  guards: Polygon[];
}

const within = (p: Pt, poly: Polygon): boolean =>
  where(p, poly.outer) !== false && !poly.holes?.some((h) => where(p, h) === true);

/** The share of `of` that `there` holds for, read at points of it. */
function share(of: Polygon, there: (p: Pt) => boolean): number {
  const [xs, ys] = [of.outer.map((q) => q[0]), of.outer.map((q) => q[1])];
  const [x0, x1, y0, y1] = [minOf(xs), maxOf(xs), minOf(ys), maxOf(ys)];
  let [all, held] = [0, 0];
  for (let i = 0; i < SAMPLES; i++)
    for (let j = 0; j < SAMPLES; j++) {
      const p: Pt = [x0 + ((x1 - x0) * (i + 0.5)) / SAMPLES, y0 + ((y1 - y0) * (j + 0.5)) / SAMPLES];
      if (!within(p, of)) continue;
      all++;
      if (there(p)) held++;
    }
  return all === 0 ? 0 : held / all;
}

/**
 * The water that is the site's, which goes on under the house or past its walls: a lake a house stands in, a stream
 * under it. By the signs the assumed roof reads (`markedOpen`, `mesh/open-air.ts`): it lies outside the walls for more
 * than a tenth, under half of a room, or for the most part under rooms. Such a surface marks no yard, and what is
 * between the walls there is indoors. `slab`: the storey's outline.
 */
function siteWater(level: Level, slab: readonly Ring3[]): Set<string> {
  const site = new Set<string>();
  const sizeOf = (p: Polygon): number => (p.holes ?? []).reduce((n, h) => n + h.length, p.outer.length);
  const outline = slab.map((outer): Polygon => ({ outer }));
  const rooms = level.floors.map((f) => f.polygon);
  const under = rooms.length ? rooms : outline;
  let left = MAX_SITE_READS;
  const pay = (corners: number): boolean => {
    left -= SAMPLES ** 2 * corners;
    return left >= 0;
  };
  const all = (ps: readonly Polygon[]): number => ps.reduce((n, p) => n + sizeOf(p), 0);
  const [inOutline, inRooms] = [all(outline), all(rooms)];
  for (const { id, surface, polygon } of level.outdoor) {
    if (surface !== "water") continue;
    const own = sizeOf(polygon);
    if (!pay(own + inOutline)) break;
    const past = share(polygon, (p) => !outline.some((r) => within(p, r))) > OUTSIDE;
    if (past || (pay(own + inRooms) && share(polygon, (p) => rooms.some((r) => within(p, r))) > HALF)) site.add(id);
    else if (under.some((r) => pay(own + sizeOf(r)) && share(r, (p) => within(p, polygon)) >= HALF)) site.add(id);
  }
  return site;
}

/**
 * What `mesh` builds of `level`'s surfaces, with the fences, or nothing where the storey has neither. `slab`: the
 * storey's outline ({@link siteWater}).
 */
export function outdoorFloor(level: Level, mesh: Mesh3D, slab: readonly Ring3[]): OutdoorFloor | undefined {
  if (!level.outdoor.length && !level.fences.length) return undefined;
  const surfaces = new Map(level.outdoor.map((o) => [o.id, o]));
  const site = siteWater(level, slab);
  const faces: Face[] = [];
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
        faces.push({
          ring,
          height: (p) => {
            const [x, y] = [p[0] - a[0], p[1] - a[1]];
            const v = (y * (c[0] - a[0]) - x * (c[1] - a[1])) / turn;
            const w = ((b[1] - a[1]) * x - (b[0] - a[0]) * y) / turn;
            return up[0] + v * (up[1] - up[0]) + w * (up[2] - up[0]);
          },
          level: !unknown && up.every((y) => y >= level.elevation && y <= level.elevation + LEVEL_UM),
          wet: o.surface === "water",
          site: site.has(o.id),
          left: Math.min(a[0], b[0], c[0]),
          right: Math.max(a[0], b[0], c[0]),
          near: Math.min(a[1], b[1], c[1]),
          far: Math.max(a[1], b[1], c[1]),
        });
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
  return {
    *faces() {
      for (const f of faces) if (f.level && !f.wet) yield f.ring;
    },
    laid: (p) => topAt(p)?.level === true,
    under: (p) => {
      const f = topAt(p);
      return f?.level === true && !f.wet && !onFlight(p);
    },
    shut: (p) => {
      if (onFlight(p)) return true;
      const f = topAt(p);
      return f?.wet === true && !f.site;
    },
    guards: [
      ...level.fences.flatMap((f) => fenceRuns(f).runs.map(([a, b]) => band(a, b))),
      ...level.outdoor.flatMap((o) => (o.rail?.length ? railOf(o.polygon, o.rail) : [])),
    ],
  };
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
