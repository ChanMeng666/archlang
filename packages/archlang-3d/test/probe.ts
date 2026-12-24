/** A point-in-closed-shell probe the mesh tests share. */
import type { Shell } from "../src/index.js";

export type V3 = [number, number, number];

const vert = (s: Shell, i: number): V3 => [
  s.positions[3 * i] as number,
  s.positions[3 * i + 1] as number,
  s.positions[3 * i + 2] as number,
];

/**
 * Whether `p` lies inside the closed shell: parity of a +X ray's crossings. `p` is offset by a
 * fraction of a micrometre in Y and Z, so on an all-integer mesh the ray never grazes an edge.
 */
export function inside(s: Shell, p: V3): boolean {
  const o: V3 = [p[0], p[1] + 0.37, p[2] + 0.61];
  let hits = 0;
  for (let t = 0; t < s.indices.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => vert(s, s.indices[t + k] as number)) as [V3, V3, V3];
    // Möller–Trumbore against direction (1, 0, 0).
    const e1: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const e2: V3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const pv: V3 = [0, -e2[2], e2[1]];
    const det = e1[0] * pv[0] + e1[1] * pv[1] + e1[2] * pv[2];
    if (det === 0) continue;
    const tv: V3 = [o[0] - a[0], o[1] - a[1], o[2] - a[2]];
    const u = (tv[0] * pv[0] + tv[1] * pv[1] + tv[2] * pv[2]) / det;
    if (u < 0 || u > 1) continue;
    const q: V3 = [tv[1] * e1[2] - tv[2] * e1[1], tv[2] * e1[0] - tv[0] * e1[2], tv[0] * e1[1] - tv[1] * e1[0]];
    const v = q[0] / det;
    if (v < 0 || u + v > 1) continue;
    const dist = (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) / det;
    if (dist > 0) hits++;
  }
  return hits % 2 === 1;
}

type P2 = [number, number];

/** A shell's faces that look up (or down), as plan triangles wound one way, with their corners. */
export const facing = (s: Shell, up: boolean): Array<{ at: V3[]; plan: P2[] }> => {
  const out: Array<{ at: V3[]; plan: P2[] }> = [];
  for (let t = 0; t < s.indices.length; t += 3) {
    const at = [0, 1, 2].map((k) => vert(s, s.indices[t + k] as number));
    const plan = at.map((p): P2 => [p[0], p[2]]);
    // With y up and plan (x, z), a face wound counter-clockwise in plan numbers looks down.
    const a = area(plan);
    if (up ? a < 0 : a > 0) out.push(a < 0 ? { at: at.reverse(), plan: plan.reverse() } : { at, plan });
  }
  return out;
};
export const area = (r: readonly P2[]): number =>
  r.reduce((s, [x, y], i) => {
    const [ox, oy] = r[0] as P2;
    const [u, v] = r[(i + 1) % r.length] as P2;
    return s + (x - ox) * (v - oy) - (u - ox) * (y - oy);
  }, 0) / 2;
/** The height of the plane over `p`, or only the face itself when tracing a vertical ray. */
export const heightAt = ({ at, plan }: { at: V3[]; plan: P2[] }, p: P2, ray = false): number => {
  const [a, b, c] = plan as [P2, P2, P2];
  const w = [area([p, b, c]), area([a, p, c]), area([a, b, p])].map((x) => x / area(plan));
  if (ray && w.some((x) => x < 0)) return -Infinity;
  return at.reduce((s, q, k) => s + q[1] * (w[k] as number), 0);
};
/** Clip a convex face by one affine half-plane. */
function clip(poly: readonly P2[], side: (p: P2) => number): P2[] {
  return poly.flatMap((r, i) => {
    const n = poly[(i + 1) % poly.length] as P2;
    const [x, y] = [side(r), side(n)];
    const t = x / (x - y);
    return [
      ...(x >= 0 ? [r] : []),
      ...(x >= 0 !== y >= 0 ? [[r[0] + (n[0] - r[0]) * t, r[1] + (n[1] - r[1]) * t] as P2] : []),
    ];
  });
}

/** Two plan triangles' common part (Sutherland–Hodgman; both counter-clockwise). */
function common(a: readonly P2[], b: readonly P2[]): P2[] {
  let poly = [...a];
  for (let k = 0; k < 3 && poly.length > 0; k++) {
    const [p, q] = [b[k] as P2, b[(k + 1) % 3] as P2];
    const side = (r: P2): number => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
    poly = clip(poly, side);
  }
  return poly;
}

/**
 * The volume (cm³) two solids of one node share, each pair of them that shares any: a wall is built
 * as several solids (its body pieces, a sill and a lintel per opening), and `checkShells` looks at
 * each alone, so a sill that runs up into its lintel is closed and passes it. Every solid here is a
 * column over its plan, so over each piece of plan two of them share, the one's faces are the heights
 * it stands between. Pieces that meet along a cut rounded to the micrometre share less than 1 mm² of
 * plan, which is not counted.
 */
export function sharedVolumes(shells: readonly Shell[]): number[] {
  const solids = shells.map((s) => {
    const xs = s.positions.filter((_, i) => i % 3 === 0);
    const zs = s.positions.filter((_, i) => i % 3 === 2);
    const box = [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)] as const;
    const bottom = Math.min(...facing(s, false).flatMap((f) => f.at.map((p) => p[1])));
    return { box, up: facing(s, true), bottom };
  });
  const out: number[] = [];
  solids.forEach((a, i) => {
    for (const b of solids.slice(i + 1)) {
      if (a.box[0] >= b.box[2] || b.box[0] >= a.box[2] || a.box[1] >= b.box[3] || b.box[1] >= a.box[3]) continue;
      let plan = 0;
      let volume = 0;
      for (const [ua, ub] of a.up.flatMap((x) => b.up.map((y) => [x, y] as const))) {
        const r = common(ua.plan, ub.plan);
        if (r.length < 3) continue;
        // Both floors are level. Clip to where BOTH tops clear the higher floor,
        // then split at their intersection. Each resulting depth is affine, so
        // its exact integral over a triangle uses the mean of the three depths.
        const low = Math.max(a.bottom, b.bottom);
        const da = (p: P2) => heightAt(ua, p) - low;
        const db = (p: P2) => heightAt(ub, p) - low;
        const above = clip(clip(r, da), db);
        if (above.length < 3) continue;
        const diff = (p: P2) => da(p) - db(p);
        const add = (poly: P2[], depth: (p: P2) => number) => {
          if (poly.length < 3 || poly.every((p) => depth(p) < 1)) return;
          const first = poly[0]!;
          for (let j = 2; j < poly.length; j++) {
            const next = poly[j - 1]!;
            const last = poly[j]!;
            const size = area([first, next, last]);
            plan += size;
            volume += size * ((depth(first) + depth(next) + depth(last)) / 3);
          }
        };
        if (above.every((p) => diff(p) <= 0)) add(above, da);
        else if (above.every((p) => diff(p) >= 0)) add(above, db);
        else {
          add(clip(above, diff), db);
          add(
            clip(above, (p) => -diff(p)),
            da,
          );
        }
      }
      if (plan > 1e6) out.push(volume / 1e12);
    }
  });
  return out;
}
