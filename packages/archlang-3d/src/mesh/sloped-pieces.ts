/**
 * The convex pieces a sloped solid is read as by a section (card RM9.452): the cells the mesh cut a wall's top or a
 * roof's plane into, joined back wherever two of one plane make a convex one, and the plane over them. The mesh's own
 * shells are built from the same cells (`roof.ts`), so a drawing and the 3D preview cannot differ in where a top is.
 */
import type { Polygon, Pt, RoofPlane } from "../scene3d/types.js";
import { type Cell, cellsOf, heightOf, Points, ROOF_BUILDUP_MM } from "./roof.js";
import type { Foot } from "./solids.js";
import type { Shell } from "./types.js";
import { maxOf, minOf } from "../many.js";

/** A plane over the plan: level across the line from `from` to `to` (`Foot`). */
export type Slope = Extract<Foot, { kind: "plane" }>;

/** One convex piece of a top: up to `z1`, and no higher than `head` where that is given. */
export interface TopPiece {
  ring: Pt[];
  z1: number;
  head?: Slope;
}

/** How far apart (µm) a plane's two points are taken: the rounding of the second turns it by less than one part in ten million. */
const REACH_UM = 1e7;

/** A rise of less than one micrometre in ten metres is level, along either axis or the whole slope. */
export const isLevelSlope = (gradient: number): boolean => Math.abs(gradient) < 1 / REACH_UM;

/**
 * A window's width is level and its length runs uphill. A clipped roof's rounded heights can tilt
 * its fitted plane across the width. Take the two directions between opposite edge midpoints from
 * the four projected corners, and keep the signed rise per unit run along the steeper one.
 */
export function windowGradient(ring: readonly Pt[], z: (p: Pt) => number): [number, number] {
  const [a, b, c, d] = ring as readonly [Pt, Pt, Pt, Pt];
  const [za, zb, zc, zd] = [z(a), z(b), z(c), z(d)];
  const axis = (p: Pt, q: Pt, rise: number) => {
    // Twice the vector from the midpoint of aq to that of pc.
    const x = p[0] - a[0] + (c[0] - q[0]);
    const y = p[1] - a[1] + (c[1] - q[1]);
    const run = Math.hypot(x, y);
    return { x, y, run, slope: rise / run };
  };
  const u = axis(b, d, zb - za + (zc - zd));
  const v = axis(d, b, zd - za + (zc - zb));
  const { x, y, run, slope } = Math.abs(u.slope) > Math.abs(v.slope) ? u : v;
  const component = (delta: number) => {
    const g = (delta / run) * slope;
    return isLevelSlope(g) ? 0 : g;
  };
  return [component(x), component(y)];
}

/**
 * The plane whose height over `ring[0]` and round it is `z`, raised by `e`; `undefined` where it is level. Read off
 * the ring's first corner alone, so a roof's underside and the wall that ends at it get the very same plane.
 */
export function slopeOf(ring: readonly Pt[], z: (p: Pt) => number, e: number): Slope | undefined {
  const o = ring[0] as Pt;
  const z0 = z(o);
  const [gx, gy] = [z([o[0] + REACH_UM, o[1]]) - z0, z([o[0], o[1] + REACH_UM]) - z0];
  const g = Math.sqrt(gx * gx + gy * gy);
  if (isLevelSlope(g / REACH_UM)) return undefined;
  const to: Pt = [Math.round(o[0] + (gx / g) * REACH_UM), Math.round(o[1] + (gy / g) * REACH_UM)];
  return { kind: "plane", from: [o[0], o[1]], to, z0: e + Math.round(z0), z1: e + Math.round(z(to)) };
}

const turn = (a: Pt, b: Pt, c: Pt): number => (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);

/**
 * `cells`, convex and counter-clockwise, joined two by two across the edges they share wherever the two make a convex
 * piece; corners on a straight side are dropped. Each shared edge is asked once, at a step a corner of its two pieces.
 */
export function joinConvex(cells: readonly Cell[], pts: Points): Pt[][] {
  const at = (i: number): Pt => pts.at[i] as Pt;
  const pieces: Array<Cell | undefined> = cells.map((c) => [...c]);
  const into = cells.map((_, k) => k);
  const find = (k: number): number => {
    let r = k;
    while (into[r] !== r) r = into[r] as number;
    into[k] = r;
    return r;
  };
  const owner = new Map<string, number>();
  cells.forEach((c, k) => {
    c.forEach((i, n) => {
      owner.set(`${i},${c[(n + 1) % c.length]}`, k);
    });
  });
  for (const [edge, k] of owner) {
    const [i, j] = edge.split(",").map(Number) as [number, number];
    const other = i < j ? owner.get(`${j},${i}`) : undefined;
    if (other === undefined) continue;
    const [p, q] = [find(k), find(other)];
    const [a, b] = [pieces[p] as Cell, pieces[q] as Cell];
    // An edge already inside a piece, or gone from it with the stretch of side it was part of.
    if (p === q || !a.includes(i) || !b.includes(j)) continue;
    // The whole stretch the two share, from `s` to `t` as `a` goes: more corners than two where others lie on it.
    let [s, t] = [a.indexOf(i), a.indexOf(j)];
    let [u, v] = [b.indexOf(i), b.indexOf(j)];
    const [m, n] = [a.length, b.length];
    let shared = 1;
    while (shared < Math.min(m, n) - 1 && a[(t + 1) % m] === b[(v + n - 1) % n])
      [t, v, shared] = [(t + 1) % m, (v + n - 1) % n, shared + 1];
    while (shared < Math.min(m, n) - 1 && a[(s + m - 1) % m] === b[(u + 1) % n])
      [s, u, shared] = [(s + m - 1) % m, (u + 1) % n, shared + 1];
    const ring: Cell = [];
    for (let x = t; x !== s; x = (x + 1) % m) ring.push(a[x] as number);
    for (let x = u; x !== v; x = (x + 1) % n) ring.push(b[x] as number);
    const len = ring.length;
    if (len < 3 || new Set(ring).size !== len) continue;
    if (!ring.every((x, y) => turn(at(x), at(ring[(y + 1) % len] as number), at(ring[(y + 2) % len] as number)) >= 0))
      continue;
    pieces[p] = ring;
    pieces[q] = undefined;
    into[q] = p;
  }
  return pieces.flatMap((c) => {
    if (!c) return [];
    const ring = c.map(at).filter((p, k, all) => {
      const [o, q] = [all[(k + all.length - 1) % all.length] as Pt, all[(k + 1) % all.length] as Pt];
      return turn(o, p, q) !== 0;
    });
    return ring.length >= 3 ? [ring] : [];
  });
}

/** One convex piece of a roof's plane, its slab from `foot` up to `head` (both left out: level from `z0` to `z1`). */
export interface PlanePiece {
  ring: Pt[];
  z0: number;
  z1: number;
  foot?: Slope;
  head?: Slope;
}

/**
 * What a shell that is no upright prism is drawn as (card RM9.453): the convex pieces it is made of, kept beside it as
 * it is built. The first shell of one body carries all of its pieces, any other of the same body none.
 */
export type DrawnAs = Map<Shell, readonly PlanePiece[]>;

/** `shells`, one body, are drawn as `pieces`. */
export function drawAs(into: DrawnAs, shells: readonly Shell[], pieces: readonly PlanePiece[]): void {
  shells.forEach((s, k) => {
    into.set(s, k === 0 ? pieces : []);
  });
}

/**
 * The slab of roof plane `p` over `polys` (its ring, less its openings), at its storey's elevation `e`; `deep` µm
 * measured upright, the roof's build-up unless another is given (a roof window's pane).
 */
export function planePieces(
  p: RoofPlane,
  polys: readonly Polygon[],
  e: number,
  name: string,
  deep = ROOF_BUILDUP_MM * 1000,
): PlanePiece[] {
  const z = heightOf(p.ring, p.z);
  const top = slopeOf(p.ring, z, e);
  const head = top && { ...top, stair: name };
  const foot = top && { ...top, z0: top.z0 - deep, z1: top.z1 - deep, stair: name };
  return polys.flatMap((poly) => {
    const pts = new Points();
    // Past the cap's allowance the solid is not built (and ledgered), so nothing is drawn of it either.
    return joinConvex(cellsOf(poly, pts) ?? [], pts).map((ring): PlanePiece => {
      const zs = ring.map((q) => e + Math.round(z(q)));
      const [lo, hi] = [minOf(zs), maxOf(zs)];
      return { ring, z0: (head ? lo : hi) - deep, z1: hi, ...(foot && head ? { foot, head } : {}) };
    });
  });
}
