/** A sufficient test for a stair that cannot contribute a cell to this view (RM9.655). */
import type { Solid } from "../mesh/solids.js";
import type { Pt } from "../scene3d/types.js";
import { byText, NEARER_UM, toView, type View } from "./envelope.js";
import { leans, type LeftOut, phasesOf, phaseWork } from "./foot.js";

interface Projection {
  u0: number;
  u1: number;
  z0: number;
  z1: number;
  /** Nearest depth of a stair, farthest depth of a covering face. */
  depth: number;
}

type Charge = (n: number) => boolean;

/**
 * Faces in left-to-right order. At z, take a contiguous cover from the left edge of the stair to its
 * right. The same faces cover it all the way to the lowest of their tops. Start again there. Each pass
 * reaches another distinct top or stops at a gap. No sampling or tolerance across gaps.
 */
function covered(
  stair: Projection,
  faces: readonly Projection[],
  visits: { left: number },
  charge: Charge,
): boolean | undefined {
  for (let z = stair.z0; z < stair.z1; ) {
    if (!charge(1)) return undefined;
    let u = stair.u0;
    let top = stair.z1;
    for (const f of faces) {
      if (visits.left === 0) return false;
      visits.left--;
      if (!charge(1)) return undefined;
      if (f.u0 > u) break;
      if (f.u1 <= u || f.z0 > z || f.z1 <= z) continue;
      u = f.u1;
      top = Math.min(top, f.z1);
      if (u >= stair.u1) break;
    }
    if (u < stair.u1) return false;
    z = top;
  }
  return true;
}

/**
 * Run AFTER leftOutOf so a broken stair still has its ledger entry. Only real vertical faces count,
 * including the glass that these drawings show as opaque (section-glass-opaque). No opening outline,
 * skylight, door or rail. A face must lie wholly beyond the cut and strictly nearer than the whole
 * stair. A stair touching or crossing the plane, or sharing volume with another slope, stays.
 * No new ledger entry: nothing was visible. Count and draw use the same test and the same solids.
 */
export function hideStairs(solids: readonly Solid[], view: View, left: LeftOut, charge: Charge): number[] | undefined {
  const marks: number[] = [];
  if (!left.hasStair) return marks;
  if (!charge(solids.length + left.crossed.length)) return undefined;
  const project = toView(view);
  const stairs = new Map<string, Projection>();
  const faces: Projection[] = [];
  for (const s of solids) {
    if (left.out.has(s)) continue;
    const { kind, z0, z1 } = s;
    if (kind === "stair") {
      if (!charge(s.rings.length)) return undefined;
      const stair = stairs.get(s.key) ?? { u0: Infinity, u1: -Infinity, z0, z1, depth: Infinity };
      for (const ring of s.rings) {
        if (!charge(ring.length)) return undefined;
        for (const p of ring) {
          const [u, d] = project(p);
          stair.u0 = Math.min(stair.u0, u);
          stair.u1 = Math.max(stair.u1, u);
          stair.depth = Math.min(stair.depth, d);
        }
      }
      stair.z0 = Math.min(stair.z0, z0);
      stair.z1 = Math.max(stair.z1, z1);
      stairs.set(s.key, stair);
    } else if (
      !leans(s) &&
      s.whole === undefined &&
      (kind === "wall" || kind === "slab" || (kind === "window" && s.key.endsWith(":glass")))
    ) {
      // Only the outer ring is needed. Its actual edges survive holes, unlike a filled bounding box.
      const ring = s.rings[0];
      if (!ring) continue;
      if (!charge(ring.length)) return undefined;
      for (let i = 0; i < ring.length; i++) {
        const [a, d] = project(ring[i] as Pt);
        const [b, e] = project(ring[(i + 1) % ring.length] as Pt);
        if (a === b || (view.kind === "section" && Math.min(d, e) < 0)) continue;
        faces.push({ u0: Math.min(a, b), u1: Math.max(a, b), depth: Math.max(d, e), z0, z1 });
      }
    }
  }
  for (const [a, b] of left.crossed) {
    stairs.delete(a.key);
    stairs.delete(b.key);
  }
  if (!charge(stairs.size + faces.length)) return undefined;
  faces.sort((a, b) => a.u0 - b.u0 || b.u1 - a.u1 || b.z1 - a.z1 || a.z0 - b.z0 || a.depth - b.depth);
  // Discard unrelated faces once per flight, before walking up the screen. A window
  // across the house or on another storey must not spend a visit at every sill.
  // Prepay the filters separately. Bound repeated visits to a stack of strips
  // across all flights, in key order so a permutation cannot change the result.
  const visits = { left: solids.length + faces.length };
  for (const [key, stair] of [...stairs].sort(([a], [b]) => byText(a, b))) {
    if ((view.kind === "section" && stair.depth <= 0) || visits.left === 0) {
      stairs.delete(key);
      continue;
    }
    if (!charge(faces.length)) return undefined;
    const near = faces.filter(
      (f) =>
        f.z0 < stair.z1 && f.z1 > stair.z0 && f.u0 < stair.u1 && f.u1 > stair.u0 && f.depth < stair.depth - NEARER_UM,
    );
    const hidden = covered(stair, near, visits, charge);
    if (hidden === undefined) return undefined;
    if (!hidden) stairs.delete(key);
  }
  if (stairs.size) {
    if (!charge(solids.length)) return undefined;
    for (const s of solids) {
      if (s.kind !== "stair" || !stairs.has(s.key) || left.out.has(s)) continue;
      left.out.add(s);
      // A whole phase also leaves horizontal marks on the grid used by ALL bands. A nearby
      // corner can round to one even where the stair is invisible. Keep just those marks.
      if (leans(s)) {
        if (!charge(phaseWork(s, view))) return undefined;
        if (!phasesOf(s, view).some((ph) => ph.whole)) continue;
      }
      if (!charge(s.rings.length)) return undefined;
      for (const ring of s.rings) {
        if (!charge(ring.length)) return undefined;
        for (const p of ring) marks.push(project(p)[0]);
      }
    }
  }
  return marks;
}
