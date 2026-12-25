/**
 * A plan polygon in triangles, also where its rings touch: a hole that meets another, or the outer ring, in one
 * point (card RM9.428). `prism` refuses such a polygon, since the upright edge at that point would be four faces';
 * `drape` gives each side of the point an edge of its own.
 */
import earcut from "earcut";
import type { Polygon, Pt } from "../scene3d/types.js";
import { prism, splitTJunctions } from "./extrude.js";
import { planArea } from "./slab.js";
import { pushAll } from "../many.js";

/** Three plan points, counter-clockwise seen from above in the exporters' axes, as `prism` turns its top. */
export type Cap = [Pt, Pt, Pt];

const same = (a: Pt, b: Pt): boolean => a[0] === b[0] && a[1] === b[1];
const twice = ([a, b, c]: readonly Pt[]): number =>
  (b![0] - a![0]) * (c![1] - a![1]) - (b![1] - a![1]) * (c![0] - a![0]);
const area2 = (r: readonly Pt[]): number =>
  r.reduce((s, a, i) => {
    const b = r[(i + 1) % r.length] as Pt;
    return s + (a[0] * b[1] - b[0] * a[1]);
  }, 0);

/** A ring that comes back to a point, as the loops it is made of. */
function loops(ring: readonly Pt[]): Pt[][] {
  const out: Pt[][] = [];
  const path: Pt[] = [];
  for (const p of ring) {
    const back = path.findIndex((q) => same(p, q));
    if (back >= 0) out.push(path.splice(back));
    path.push(p);
  }
  return [...out, path].filter((l) => l.length >= 3 && area2(l) !== 0);
}

/** `rings` (outer first) in triangles; `undefined` when they do not cover `area` once, every one turned one way. */
function covering(rings: readonly Pt[][], area: number): Cap[] | undefined {
  const holes: number[] = [];
  const pts: Pt[] = [];
  rings.forEach((r, i) => {
    if (i > 0) holes.push(pts.length);
    pushAll(pts, r);
  });
  const flat = pts.flat();
  const tris = splitTJunctions(earcut(flat, holes, 2), flat);
  if (!tris) return undefined;
  const out: Cap[] = [];
  let sum = 0;
  for (let i = 0; i < tris.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => pts[tris[i + k] as number] as Pt) as Cap;
    if (same(a, b) || same(b, c) || same(c, a)) continue;
    // earcut turns all of them one way, those of no area too: an odd one adds with the wrong sign and shows below.
    sum += twice([a, b, c]) / 2;
    out.push([a, b, c]);
  }
  if (Math.abs(Math.abs(sum) - area) > 1e-9 * area) return undefined;
  if (out.some((t) => Math.sign(twice(t)) === -Math.sign(sum))) return undefined;
  return sum > 0 ? out.map(([a, b, c]) => [a, c, b]) : out;
}

/** `poly`'s top in triangles; `undefined` when it has none or they do not cover it. */
export function capsOf(poly: Polygon): Cap[] | undefined {
  const s = prism(poly, 0, 1);
  if (s) {
    const at = (v: number): Pt => [s.positions[3 * v] as number, s.positions[3 * v + 2] as number];
    const out: Cap[] = [];
    for (let i = 0; i < s.indices.length; i += 3) {
      const t = s.indices.slice(i, i + 3) as [number, number, number];
      if (t.every((v) => s.positions[3 * v + 1] === 1)) out.push([at(t[0]), at(t[1]), at(t[2])]);
    }
    return out;
  }
  const area = planArea([poly]);
  if (!(area > 0)) return undefined;
  const rings = [poly.outer, ...(poly.holes ?? [])].map((r) => [...r]);
  const whole = covering(rings, area);
  if (whole) return whole;
  // The outer ring's own loop is the largest; every other is a hole in it.
  const parts = rings.flatMap(loops).sort((a, b) => Math.abs(area2(b)) - Math.abs(area2(a)));
  return covering(parts, area);
}
