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

/** Two edges this near (µm) one line are on it: each end was rounded to the micrometre. */
const LEVEL_UM = 3;

/** An edge of a wall's piece that lies on the face of another wall: from its corner `k` to the next. */
interface Contact {
  k: number;
  a: Pt;
  b: Pt;
  on: Wall;
}

/** The fewest corners of a piece that goes round anything: a straight wall has 4, and is never asked further. */
const BENT = 6;

const faceOff = (a: Pt, b: Pt, p: Pt): number =>
  Math.abs((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / Math.hypot(b[0] - a[0], b[1] - a[1]);

/** Where the piece `ring` of `w` runs along a face of an exterior wall, or else of another wall with a written height. */
function contactsOf(w: Wall, ring: readonly Pt[], exterior: boolean, lv: Level, cuts: Meter): Contact[] | undefined {
  if (!cuts.charge(lv.walls.length + ring.length)) return;
  const [x0, y0, x1, y1] = boxOf(ring);
  const out: Contact[] = [];
  for (const on of lv.walls) {
    if (on === w || (on.category === "exterior") !== exterior || !(exterior || on.heightAuthored)) continue;
    for (const p of on.footprint) {
      if (!cuts.charge(1 + (p.holes?.length ?? 0))) return;
      for (const face of [p.outer, ...(p.holes ?? [])]) {
        if (!cuts.charge(face.length)) return;
        // A shell's box holds all of the house, so its edges are asked one at a time.
        for (const [i, c] of face.entries()) {
          const d = face[(i + 1) % face.length] as Pt;
          if (!boxesNear(boxOf([c, d]), [x0, y0, x1, y1], LEVEL_UM)) continue;
          if (!cuts.charge(ring.length)) return;
          for (const [k, a] of ring.entries()) {
            const b = ring[(k + 1) % ring.length] as Pt;
            const [dx, dy] = [d[0] - c[0], d[1] - c[1]];
            const len = Math.hypot(dx, dy);
            const run = ([x, y]: Pt): number => ((x - c[0]) * dx + (y - c[1]) * dy) / len;
            const along = (q: Pt): boolean =>
              faceOff(c, d, q) <= LEVEL_UM && run(q) >= -LEVEL_UM && run(q) <= len + LEVEL_UM;
            if (len > 0 && Math.abs(run(b) - run(a)) > LEVEL_UM && along(a) && along(b)) out.push({ k, a, b, on });
          }
        }
      }
    }
  }
  return out;
}

/** `from` moved on from `back` until it is `depth` past the line through `a` and `b`. */
function onPast(back: Pt, from: Pt, a: Pt, b: Pt, depth: number): Pt | undefined {
  const [dx, dy] = [from[0] - back[0], from[1] - back[1]];
  const across = faceOff(a, b, back);
  // A leg that runs along the wall never gets past it.
  if (across < Math.hypot(dx, dy) / 10) return;
  return [from[0] + Math.round((dx * depth) / across), from[1] + Math.round((dy * depth) / across)];
}

/**
 * The whole outline of a chimney built on an exterior wall (card RM9.321). The house owns the side the two share, so
 * the chimney's own piece is open there: its two ends lie on one face of the house wall. Its fourth side runs along
 * the wall's centreline, or reaches as far as the chimney's own brick beyond the wall. No chimney where the house wall
 * has an opening into it, or it goes round a room.
 */
function onHouseWall(w: Wall, lv: Level, cuts: Meter): { plan: Polygon; house: string } | undefined {
  if (!cuts.charge(w.footprint.length)) return;
  for (const { outer: ring, holes } of w.footprint) {
    if (holes?.length) return;
    if (ring.length < BENT) continue;
    const found = contactsOf(w, ring, true, lv, cuts);
    if (!found) return;
    const [c, d] = found;
    if (found.length !== 2 || !c || !d || c.k === d.k || c.on !== d.on || c.on.category !== "exterior") continue;
    if (Math.max(faceOff(c.a, c.b, d.a), faceOff(c.a, c.b, d.b)) > LEVEL_UM) continue;
    const loop = outsideChain(ring, c.k, d.k)?.outer;
    if (!loop) continue;
    const rest = w.footprint.filter((p) => p.outer !== ring);
    if (!cuts.charge(ring.length + rest.reduce((n, p) => n + p.outer.length, 0))) return;
    const [first, last] = [loop[0] as Pt, loop[loop.length - 1] as Pt];
    const depth = rest.length
      ? Math.max(...rest.map((p) => p.outer.reduce((m, q) => Math.max(m, faceOff(first, last, q)), 0)))
      : (w.thickness + c.on.thickness) / 2;
    const end = onPast(loop[loop.length - 2] as Pt, last, first, last, depth);
    const start = onPast(loop[1] as Pt, first, first, last, depth);
    if (!start || !end) return;
    const plan: Polygon = { outer: [...loop, end, start] };
    for (const p of rest) if (!stackCovers(p.outer, plan, cuts)) return;
    if (!cuts.charge(lv.openings.length + lv.floors.length + plan.outer.length)) return;
    const box = boxOf(plan.outer);
    if (lv.openings.some((o) => o.host === c.on.id && boxesNear(boxOf(o.cut), box, 0))) return;
    for (const f of lv.floors) if (stackCovers(f.polygon.outer, plan, cuts) !== false) return;
    return { plan, house: c.on.id };
  }
  return;
}

/** {@link onHouseWall}, or why a flue beside one along the wall opens no roof: the first one owns the side they share. */
export function houseStack(
  w: Wall,
  lv: Level,
  cuts: Meter,
): { plan: Polygon; house?: string; on?: string; reason?: string } | undefined {
  // An exterior ring on the house is a part of the building.
  if (w.category === "exterior") return;
  const own = onHouseWall(w, lv, cuts);
  if (own) return own;
  const seen = new Set<Wall>();
  let first: { plan: Polygon; on: string; reason: string } | undefined;
  for (let next = w; !seen.has(next); ) {
    seen.add(next);
    const ring = next.footprint.length === 1 ? (next.footprint[0]?.outer ?? []) : [];
    if (ring.length < BENT || next.footprint[0]?.holes?.length) return;
    const [house, more] = contactsOf(next, ring, true, lv, cuts) ?? [];
    if (!house || more) return;
    const [side, other] = contactsOf(next, ring, false, lv, cuts) ?? [];
    if (!side || other || side.k === house.k || side.on.cuts.length) return;
    if (!first) {
      const plan = cornered(ring, house, side);
      if (!plan || !cuts.charge(lv.floors.length)) return;
      for (const f of lv.floors) if (stackCovers(f.polygon.outer, plan, cuts) !== false) return;
      first = { plan, on: side.on.id, reason: "shared wall leaves no independent loop" };
    }
    if (onHouseWall(side.on, lv, cuts)) return first;
    next = side.on;
  }
  return;
}

/** The enclosure of a flue in the corner between a house wall and the flue beside it. */
function cornered(ring: readonly Pt[], c: Contact, d: Contact): Polygon | undefined {
  const [ux, uy] = [c.b[0] - c.a[0], c.b[1] - c.a[1]];
  const [vx, vy] = [d.b[0] - d.a[0], d.b[1] - d.a[1]];
  const turn = ux * vy - uy * vx;
  if (Math.abs(turn) < Math.hypot(ux, uy) * Math.hypot(vx, vy) * 0.1) return;
  const t = ((d.a[0] - c.a[0]) * vy - (d.a[1] - c.a[1]) * vx) / turn;
  const at: Pt = [Math.round(c.a[0] + t * ux), Math.round(c.a[1] + t * uy)];
  const chain = (i: number, j: number): Polygon => ({
    outer: [...ring.concat(ring).slice(i + 1, (j > i ? j : j + ring.length) + 1), at],
  });
  const [a, b] = [chain(c.k, d.k), chain(d.k, c.k)];
  const plan = planArea([a]) > planArea([b]) ? a : b;
  return plan.outer.length > 3 ? plan : undefined;
}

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
    // The row can end at a flue that a house wall closes.
    if (!owner) return first && onHouseWall(next, lv, cuts) ? first : undefined;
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
