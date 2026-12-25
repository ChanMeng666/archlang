/**
 * The outside of a dormered roof and its height at a point, for `lint()`.
 * Apart because the playground's compiler chunk takes whole files (`src/compile-path.ts`), and no compile reads this.
 *
 * Step meter: `dormered` asks its caller to charge every dormer's read of every vertex so far, and
 * `exteriorPieces` charges one per piece so far for each dormer.
 */
import type { Point } from "../ast.js";
import { chargeSteps } from "../expr.js";
import { clipHalfPlane, effectiveVertices, polygonSignedArea2 } from "../geometry/polygon.js";
import { axisRectangle, planeOf, zAt } from "../geometry/roof-plane.js";
import type { RRoof, RRoofDormer, RRoofSurface } from "../ir.js";
import { atDblDig } from "../num-format.js";
import { maxOf, minOf } from "../many.js";
import { NOISE, reachOf, on } from "./roof-dormers.js";
import type { Axis } from "./roof-dormers.js";

/** The way in from the dormer's front, an axis unit. */
export function wayIn({ cheeks: [{ line }] }: RRoofDormer): Point {
  const [p, q] = line;
  return { x: Math.sign(q.x - p.x), y: Math.sign(q.y - p.y) };
}

/** The highest the dormer changes the roof (`kind` roof) or the lining, mm: above it both are as declared. */
export const dormerTop = (d: RRoofDormer, kind: RRoofSurface["kind"]): number =>
  kind === "roof"
    ? d.cheeks[0].main[1]
    : Math.max(
        d.lining?.top ?? Number.NEGATIVE_INFINITY,
        maxOf(d.surfaces.flatMap((s) => (s.kind === "ceiling" ? s.z : []))),
      );

/** Is `p` under the dormer's own roof? */
export function inDormer(d: RRoofDormer, p: Point): boolean {
  const [a, b] = [d.surfaces[0]!.ring[0]!, d.surfaces[0]!.ring[2]!];
  return a.x < p.x && p.x < b.x && a.y < p.y && p.y < b.y;
}

/** A patch's height at a point of it, a rectangle's the same to the last bit along its level line. */
function heightOn(s: RRoofSurface): ((p: Point) => number) | undefined {
  const plane = planeOf(s);
  if (!plane) return undefined;
  if (!axisRectangle(s.ring) || s.ring.length !== 4) {
    return (p) => {
      const z = atDblDig(zAt(plane, p));
      return s.z.find((h) => Math.abs(h - z) <= NOISE) ?? z;
    };
  }
  const c: Axis = s.z[0] === s.z[1] ? "y" : "x";
  const run = reachOf(s, c);
  return (p) => (p[c] === run.c0 || p[c] === run.c1 ? on(run, p[c]) : atDblDig(on(run, p[c])));
}

/** `s` less the rectangle `ring` that `d` takes from it: what lies past it, whole, then what lies on either side of it. */
function less(s: RRoofSurface, d: RRoofDormer, ring: readonly Point[]): RRoofSurface[] {
  const e = wayIn(d);
  const dot = (p: Point): number => p.x * e.x + p.y * e.y;
  const side = (p: Point): number => (e.x === 0 ? p.x : p.y);
  const far = maxOf(ring.map(dot));
  const [b0, b1] = [minOf(ring.map(side)), maxOf(ring.map(side))];
  const near = clipHalfPlane(s.ring, (p) => far - dot(p));
  const taken = clipHalfPlane(
    clipHalfPlane(near, (p) => side(p) - b0),
    (p) => b1 - side(p),
  );
  if (taken.length < 3 || Math.abs(polygonSignedArea2(taken)) <= NOISE) return [s];
  const z = heightOn(s);
  if (!z) return [s];
  const { ridge: _, ...rest } = s;
  // A corner on a cut line is on it exactly: two patches meet where their edges are the same number.
  const exact = (p: Point): Point => {
    const [u, v] = [dot(p), side(p)];
    const w = Math.abs(v - b0) <= NOISE ? b0 : Math.abs(v - b1) <= NOISE ? b1 : v;
    const f = Math.abs(u - far) <= NOISE ? far : u;
    return e.x === 0 ? { x: w, y: f * e.y } : { x: f * e.x, y: w };
  };
  return [
    clipHalfPlane(s.ring, (p) => dot(p) - far),
    clipHalfPlane(near, (p) => b0 - side(p)),
    clipHalfPlane(near, (p) => side(p) - b1),
  ].flatMap((part) => {
    const v = effectiveVertices(part.map(exact));
    if (v.length < 3 || Math.abs(polygonSignedArea2(v)) <= NOISE) return [];
    const first = v.reduce((m, p, i) => (p.y < v[m]!.y || (p.y === v[m]!.y && p.x < v[m]!.x) ? i : m), 0);
    const turned = [...v.slice(first), ...v.slice(0, first)];
    return [{ ...rest, ring: turned, z: turned.map(z) }];
  });
}

/**
 * `surfaces`, a roof's own as declared or as a wing leaves them, as its `dormers` leave them: each main plane with a
 * notch where a dormer stands, the main lining cut, and after them the dormers' surfaces. `charge` is asked for the
 * reads of each step before it.
 */
export function dormered(
  surfaces: readonly RRoofSurface[],
  dormers: readonly RRoofDormer[],
  charge: (reads: number) => void,
  notch: (face: RRoofSurface, d: RRoofDormer) => RRoofSurface | undefined,
): RRoofSurface[] {
  let out = [...surfaces];
  for (const d of dormers) {
    charge(16 * out.reduce((k, s) => k + s.ring.length + 1, 0));
    let cut = false;
    out = out.flatMap((s) => {
      if (s.kind === "ceiling") return d.lining ? less(s, d, d.lining.ring) : [s];
      const f = cut ? undefined : notch(s, d);
      cut ||= f !== undefined;
      return [f ?? s];
    });
  }
  return [...out, ...dormers.flatMap((d) => d.surfaces)];
}

/**
 * The exterior of a roof with dormers as rectangles that overlap nowhere: the main planes round the dormers, then the
 * dormers' own. A notched face shares its cheek lines with the dormer, at another height; a rectangle's inside does not.
 */
export function exteriorPieces(r: RRoof): RRoofSurface[] {
  let out = r.surfaces!.filter((s) => s.kind === "roof");
  for (const d of r.dormers!) {
    chargeSteps(out.length);
    out = out.flatMap((s) => less(s, d, d.surfaces[0]!.ring));
  }
  return [...out, ...r.dormers!.map((d) => d.surfaces[0]!)];
}
