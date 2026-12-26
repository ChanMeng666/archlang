/**
 * Where a visitor can step out onto an `outdoor` surface (card RM9.584): a terrace, a balcony, a landing before the
 * door, level with the storey's floor as the displayed mesh builds it. The mesh is asked, not the plan, because only it
 * says what of a surface is at the floor and what went down to the ground, along a terrain or was not built.
 *
 * Left out, so that the walk stops at the door or at the edge: whatever lies lower or on a slope; the treads of a
 * flight of steps, and the place of a flight whose height the plan does not give, which the mesh draws flat; a landing
 * whose own level the core does not know; and water. No height is made up here.
 */
import { where } from "../mesh/extrude.js";
import { balconyRailPieces, fenceRuns } from "../mesh/outdoor.js";
import { maxOf, minOf } from "../many.js";
import type { Mesh3D } from "../mesh/types.js";
import type { Level, Polygon, Pt, Ring3, Um } from "../scene3d/types.js";

/** How far (µm) over the floor a surface's top may be: it is lifted half a millimetre over each it lies on. */
const LEVEL_UM = 10_000;
/** Half the thickness (µm) a fence stops the visitor's body at. */
const FENCE_HALF_UM = 25_000;

interface Face {
  ring: [Pt, Pt, Pt];
  top: Um;
  left: number;
  right: number;
  near: number;
  far: number;
}
export interface OutdoorFloor {
  /** Whether a surface level with the floor is under `p`, on top of whatever else lies there. */
  under: (p: Pt) => boolean;
  /** What a visitor out there cannot pass: fences and a balcony's railing. */
  guards: Polygon[];
}

/** The level faces of `level`'s surfaces in `mesh`, or nothing where there is none to walk on. */
export function outdoorFloor(level: Level, mesh: Mesh3D): OutdoorFloor | undefined {
  if (!level.outdoor.length) return undefined;
  const surfaces = new Map(level.outdoor.map((o) => [o.id, o]));
  const faces: Face[] = [];
  /** Water that lies at the floor, over a surface or under one. */
  const wet: Face[] = [];
  for (const n of mesh.nodes) {
    if (n.kind !== "outdoor" || n.level !== level.level || n.part) continue;
    const o = surfaces.get(n.id);
    if (!o || o.steps?.startUnknown || o.steps?.omitted === "start-unknown") continue;
    for (const { positions: q, indices } of n.shells)
      for (let t = 0; t < indices.length; t += 3) {
        const at = [0, 1, 2].map((k) => 3 * (indices[t + k] as number));
        const up = at.map((i) => q[i + 1] as number);
        if (up.some((y) => y < level.elevation || y > level.elevation + LEVEL_UM)) continue;
        const ring = at.map((i): Pt => [q[i] as number, q[i + 2] as number]) as Face["ring"];
        const [a, b, c] = ring;
        if ((b[0] - a[0]) * (c[1] - a[1]) === (b[1] - a[1]) * (c[0] - a[0])) continue;
        (o.surface === "water" ? wet : faces).push({
          ring,
          top: maxOf(up),
          left: Math.min(a[0], b[0], c[0]),
          right: Math.max(a[0], b[0], c[0]),
          near: Math.min(a[1], b[1], c[1]),
          far: Math.max(a[1], b[1], c[1]),
        });
      }
  }
  if (!faces.length) return undefined;
  /** The places of flights that were built flat: the mesh gave them their surface's level. */
  const flat = level.outdoor.filter((o) => o.steps && !o.steps.drop);
  const highest = (p: Pt, of: readonly Face[]): number => {
    let top = -Infinity;
    for (const f of of)
      if (
        f.top > top &&
        p[0] >= f.left &&
        p[0] <= f.right &&
        p[1] >= f.near &&
        p[1] <= f.far &&
        where(p, f.ring) !== false
      )
        top = f.top;
    return top;
  };
  const onFlight = (p: Pt): boolean =>
    flat.some((o) => {
      const { side, run } = o.steps as NonNullable<typeof o.steps>;
      const [xs, ys] = [o.polygon.outer.map((q) => q[0]), o.polygon.outer.map((q) => q[1])];
      const [x0, x1, y0, y1] = [minOf(xs), maxOf(xs), minOf(ys), maxOf(ys)];
      const out = { left: x0 - p[0], right: p[0] - x1, top: y0 - p[1], bottom: p[1] - y1 }[side];
      const beside = side === "left" || side === "right" ? p[1] >= y0 && p[1] <= y1 : p[0] >= x0 && p[0] <= x1;
      return beside && out > 0 && out <= run;
    });
  return {
    under: (p) => {
      const top = highest(p, faces);
      return top > highest(p, wet) && !onFlight(p);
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
