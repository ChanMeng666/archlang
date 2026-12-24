/** Chimney enclosures and coverage, charged to the calling roof or slab. */
import type { Level, Polygon, Pt, Wall } from "../scene3d/types.js";
import { where } from "./extrude.js";
import { boxOf, boxesNear, coveredBy, planArea } from "./slab.js";

/** A neighbour can own the common side of a flue. The two contacts
 * leave two chains. Only the larger enclosure is the outside, even when
 * the empty middle has more area than the masonry. */
export function outsideChain(ring: readonly Pt[], first: number, last: number): Polygon | undefined {
  const chain = (i: number, j: number) => ({
    outer: ring.concat(ring).slice(i + 1, (j > i ? j : j + ring.length) + 1),
  });
  const a = chain(first, last);
  const b = chain(last, first);
  const outer = planArea([a]) > planArea([b]) ? a : b;
  if (outer.outer.length >= 3 && planArea([outer]) > planArea([{ outer: [...ring] }])) return outer;
  return;
}

/** A room can be drawn to the centreline of the common wall. Extend
 * just the missing side to it for the room test, never for a roof cut. */
export function toCentre({ outer }: Polygon, thickness: number): Polygon {
  const a = outer[0] as Pt;
  const b = outer[outer.length - 1] as Pt;
  const [dx, dy] = [a[0] - b[0], a[1] - b[1]];
  const len = Math.hypot(dx, dy);
  if (!len) return { outer };
  const along = ([x, y]: Pt): Pt => [
    x + Math.round((dy * thickness) / (2 * len)),
    y - Math.round((dx * thickness) / (2 * len)),
  ];
  return { outer: [...outer, along(b), along(a)] };
}

function sharedLoop(ring: Pt[], neighbour: Pt[]): Polygon | undefined {
  for (const [i, a] of neighbour.entries()) {
    const edge = [a, neighbour[(i + 1) % neighbour.length] as Pt];
    const on = ring.map((p) => where(p, edge) === null);
    const contacts = on.flatMap((touch, k) => (touch && on[(k + 1) % ring.length] ? [k] : []));
    if (contacts.length !== 2) continue;
    const loop = outsideChain(ring, contacts[0] as number, contacts[1] as number);
    if (loop) return loop;
  }
  return;
}

type Meter = { charge(n: number): boolean };

/** An exterior flue has another exterior ring around it. The building
 * shell itself cannot supply the missing side of a flue. */
export function nestedExterior(w: Wall, lv: Level, cuts: Meter): boolean | undefined {
  const piece = w.footprint[0];
  if (!piece || !cuts.charge(lv.walls.length)) return;
  for (const other of lv.walls) {
    const p = other.footprint[0];
    if (other === w || other.category !== "exterior" || p?.holes?.length !== 1) continue;
    const nested = stackCovers(piece.outer, { outer: p.holes[0] as Pt[] }, cuts);
    if (nested !== false) return nested;
  }
  return false;
}

/** Follow the missing sides back to a closed stack. Two open walls
 * alone cannot establish a chimney. No recursion on the length of a row. */
export function sharedStack(
  w: Wall,
  lv: Level,
  cuts: Meter,
): { plan: Polygon; on: string; reason: string } | undefined {
  let next = w;
  const seen = new Set<Wall>();
  let first: { plan: Polygon; on: string; reason: string } | undefined;
  while (cuts.charge(1 + lv.walls.length) && !seen.has(next)) {
    seen.add(next);
    const piece = next.footprint[0];
    if (!piece) return;
    if (piece.holes?.length === 1) return first;
    if (!cuts.charge(piece.outer.length)) return;
    const bounds = boxOf(piece.outer);
    let owner: Wall | undefined;
    for (const other of lv.walls) {
      const p = other.footprint[0];
      if (seen.has(other) || !other.heightAuthored || other.cuts.length || other.footprint.length !== 1 || !p) continue;
      if ((p.holes?.length ?? 0) > 1) continue;
      // Sharing a side requires touching boxes. Distant low partitions
      // should cost a scan, never a full comparison of their edges.
      if (!cuts.charge(p.outer.length)) return;
      if (!boxesNear(bounds, boxOf(p.outer), 0)) continue;
      if (!cuts.charge((piece.outer.length + p.outer.length) ** 2)) return;
      const loop = sharedLoop(piece.outer, p.outer);
      if (!loop) continue;
      if (other.category === "exterior") {
        const nested = nestedExterior(other, lv, cuts);
        if (nested === undefined) return;
        if (!nested) continue;
      }
      if (!cuts.charge(lv.floors.length + loop.outer.length)) return;
      const enclosure = toCentre(loop, other.thickness);
      first ??= { plan: loop, on: other.id, reason: "shared wall leaves no independent loop" };
      for (const f of lv.floors) {
        const room = stackCovers(f.polygon.outer, enclosure, cuts);
        if (room === undefined) return { ...first, reason: "room check exceeds geometry budget" };
        if (room) return;
      }
      owner = other;
      break;
    }
    if (!owner) return;
    next = owner;
  }
  return;
}

/** Keep the original edge-pair reservation for a stack check. A comb can need
 * more than that: pay for every further stretch before asking about it. */
export function stackCovers(ring: Pt[], plan: Polygon, cuts: Meter): boolean | undefined {
  const edges = ring.length + plan.outer.length;
  if (!cuts.charge(edges ** 2)) return;
  let left = edges ** 2 - edges;
  let paid = true;
  const covered = coveredBy(ring, [plan], (n) => {
    if (left < n) paid = cuts.charge(n - left);
    left = Math.max(0, left - n);
    return paid;
  });
  return paid ? covered : undefined;
}
