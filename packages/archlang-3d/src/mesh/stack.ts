/** Chimney enclosures and coverage, charged to the calling roof or slab. */
import type { Level, Polygon, Pt, Wall } from "../scene3d/types.js";
import { where } from "./extrude.js";
import { boxOf, boxesNear, coveredBy, inRing, planArea } from "./slab.js";
import { maxOf, minOf } from "../many.js";
import { roundUm } from "../units.js";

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
    x + roundUm((dy * thickness) / (2 * len)),
    y - roundUm((dx * thickness) / (2 * len)),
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

/**
 * The widest that a ring built on a house wall may be (µm), across the shorter side of its outside, to be a chimney
 * (the coordinator's decision, in review). A wider one is a porch, a store or an annexe: a wall like any other. One that stands free is
 * not asked.
 */
const HOUSE_STACK_MAX_UM = 1_200_000;
/** Why such a ring is no chimney, as the ledger gives it. */
export const ANNEXE_REASON = `built on a house wall and more than ${HOUSE_STACK_MAX_UM / 1000} mm wide`;

/** The fewest corners of a piece that goes round anything: a straight wall has 4, and is never asked further. */
const BENT = 6;

/** An edge of a wall's piece that lies on a face of another wall: from its corner `k` to the next. */
interface Contact {
  k: number;
  a: Pt;
  b: Pt;
  on: Wall;
  face: readonly [Pt, Pt];
}

/** A ring built on a house wall. `annexe`: too wide to be a chimney. */
export interface HouseStack {
  plan: Polygon;
  house: string;
  on?: string;
  reason?: string;
  annexe?: true;
}

/** What was worked out under one allowance, so that a row of flues does not pay for its start once for each. */
interface Known {
  boxes: Map<readonly Pt[], ReturnType<typeof boxOf>>;
  /** Separate from contactsOf, whose charge depends on whether it has read the ring before. */
  stackBoxes: Map<readonly Pt[], ReturnType<typeof boxOf>>;
  contacts: [Map<readonly Pt[], Contact[]>, Map<readonly Pt[], Contact[]>];
  own: Map<Wall, HouseStack | undefined>;
  /** Whether the row that a flue is in begins at one built on the house. */
  row: Map<Wall, boolean>;
}
const KNOWN = new WeakMap<Meter, Known>();
function knownOf(cuts: Meter): Known {
  let known = KNOWN.get(cuts);
  if (!known) {
    known = {
      boxes: new Map(),
      stackBoxes: new Map(),
      contacts: [new Map(), new Map()],
      own: new Map(),
      row: new Map(),
    };
    KNOWN.set(cuts, known);
  }
  return known;
}

/** How far `p` lies off the line from `a` to `b`, to its left positive. */
const off = ([a, b]: readonly [Pt, Pt], p: Pt): number =>
  ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / Math.hypot(b[0] - a[0], b[1] - a[1]);
/** How far along that line. */
const run = ([a, b]: readonly [Pt, Pt], p: Pt): number =>
  ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / Math.hypot(b[0] - a[0], b[1] - a[1]);

/** Where two lines meet, `undefined` where they are within 6° of parallel. */
function crossing(p: readonly [Pt, Pt], q: readonly [Pt, Pt]): Pt | undefined {
  const [ux, uy] = [p[1][0] - p[0][0], p[1][1] - p[0][1]];
  const [vx, vy] = [q[1][0] - q[0][0], q[1][1] - q[0][1]];
  const turn = ux * vy - uy * vx;
  if (Math.abs(turn) < Math.hypot(ux, uy) * Math.hypot(vx, vy) * 0.1) return;
  const t = ((q[0][0] - p[0][0]) * vy - (q[0][1] - p[0][1]) * vx) / turn;
  return [roundUm(p[0][0] + t * ux), roundUm(p[0][1] + t * uy)];
}

/**
 * The edges of the piece `ring` of `w` that lie on faces of exterior walls, or else of other walls with a written
 * height. One lies there also where two walls that meet carry a part of it each. `undefined` past the allowance.
 */
function contactsOf(w: Wall, ring: readonly Pt[], exterior: boolean, lv: Level, cuts: Meter): Contact[] | undefined {
  const { boxes, contacts } = knownOf(cuts);
  const memo = contacts[exterior ? 0 : 1];
  const known = memo.get(ring);
  if (known) return cuts.charge(1) ? known : undefined;
  if (!cuts.charge(lv.walls.length + ring.length)) return;
  const [x0, y0, x1, y1] = boxOf(ring);
  /** What of each edge lies on a face: from and to, along the edge. */
  const parts = new Map<number, Array<{ from: number; to: number; on: Wall; face: readonly [Pt, Pt] }>>();
  for (const on of lv.walls) {
    if (on === w || (on.category === "exterior") !== exterior || !(exterior || on.heightAuthored)) continue;
    for (const p of on.footprint) {
      let box = boxes.get(p.outer);
      if (!cuts.charge(box ? 1 : p.outer.length)) return;
      if (!box) {
        box = boxOf(p.outer);
        boxes.set(p.outer, box);
      }
      if (!boxesNear(box, [x0, y0, x1, y1], LEVEL_UM)) continue;
      for (const loop of [p.outer, ...(p.holes ?? [])]) {
        if (!cuts.charge(loop.length)) return;
        // A shell's box holds all of the house, so its edges are asked one at a time.
        for (const [i, c] of loop.entries()) {
          const d = loop[(i + 1) % loop.length] as Pt;
          if ((c[0] === d[0] && c[1] === d[1]) || !boxesNear(boxOf([c, d]), [x0, y0, x1, y1], LEVEL_UM)) continue;
          if (!cuts.charge(ring.length)) return;
          const face = [c, d] as const;
          for (const [k, a] of ring.entries()) {
            const b = ring[(k + 1) % ring.length] as Pt;
            if (Math.abs(off(face, a)) > LEVEL_UM || Math.abs(off(face, b)) > LEVEL_UM) continue;
            const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
            const ends = len > LEVEL_UM ? [run([a, b], c), run([a, b], d)] : [0, 0];
            const [from, to] = [Math.max(0, minOf(ends)), Math.min(len, maxOf(ends))];
            if (to - from > LEVEL_UM) parts.set(k, [...(parts.get(k) ?? []), { from, to, on, face }]);
          }
        }
      }
    }
  }
  const out: Contact[] = [];
  for (const [k, on] of [...parts].sort((p, q) => p[0] - q[0])) {
    const [a, b] = [ring[k] as Pt, ring[(k + 1) % ring.length] as Pt];
    let reached = 0;
    for (const p of [...on].sort((p, q) => p.from - q.from))
      if (p.from <= reached + LEVEL_UM) reached = Math.max(reached, p.to);
    if (reached < Math.hypot(b[0] - a[0], b[1] - a[1]) - LEVEL_UM) continue;
    const longest = on.reduce((m, p) => (p.to - p.from > m.to - m.from ? p : m));
    out.push({ k, a, b, on: longest.on, face: longest.face });
  }
  memo.set(ring, out);
  return out;
}

/** The enclosure of a piece that two contacts leave open: its outside, and where that goes on to past the faces. */
interface Enclosure {
  /** Its outside from the face `from` to the face `to`. */
  chain: Pt[];
  from: Contact;
  to: Contact;
  /** The corner of the two faces; none where they lie on one line. */
  corner?: Pt;
}

function enclosed(ring: readonly Pt[], c: Contact, d: Contact): Enclosure | undefined {
  const corner = crossing(c.face, d.face);
  if (!corner) {
    // Two faces on one line. The longer one tells it better.
    const long = (f: Contact["face"]): number => Math.hypot(f[1][0] - f[0][0], f[1][1] - f[0][1]);
    const [line, o] = long(c.face) >= long(d.face) ? [c.face, d] : [d.face, c];
    if (Math.max(Math.abs(off(line, o.a)), Math.abs(off(line, o.b))) > LEVEL_UM) return;
  }
  const chain = (i: Contact, j: Contact): Enclosure => ({
    chain: ring.concat(ring).slice(i.k + 1, (j.k > i.k ? j.k : j.k + ring.length) + 1),
    from: i,
    to: j,
    ...(corner ? { corner } : {}),
  });
  const area = (e: Enclosure): number => planArea([{ outer: corner ? [...e.chain, corner] : e.chain }]);
  const [p, q] = [chain(c, d), chain(d, c)];
  const outside = area(p) > area(q) ? p : q;
  return outside.chain.length > 2 && area(outside) > planArea([{ outer: [...ring] }]) ? outside : undefined;
}

/**
 * The whole outline of a piece built on two faces. Each leg goes on past its face, to as far as the wall's own brick
 * shows beyond (`rest`), else to half its thickness past the centreline of the wall it meets.
 */
function outlineOf({ chain, from, to, corner }: Enclosure, thickness: number, rest: readonly Polygon[]) {
  const past = (back: Pt, end: Pt, { face, on }: Contact): { end: Pt; line: readonly [Pt, Pt] } | undefined => {
    const side = off(face, back);
    // A leg that runs along the wall never gets past it.
    if (Math.abs(side) < Math.hypot(end[0] - back[0], end[1] - back[1]) / 10) return;
    let depth = (thickness + on.thickness) / 2;
    const beyond = rest.reduce((m, p) => p.outer.reduce((n, q) => Math.max(n, -Math.sign(side) * off(face, q)), m), 0);
    if (beyond > on.thickness - LEVEL_UM) depth = beyond;
    const t = depth / Math.abs(side);
    const at: Pt = [end[0] + roundUm((end[0] - back[0]) * t), end[1] + roundUm((end[1] - back[1]) * t)];
    return { end: at, line: [at, [at[0] + face[1][0] - face[0][0], at[1] + face[1][1] - face[0][1]]] };
  };
  const last = past(chain[chain.length - 2] as Pt, chain[chain.length - 1] as Pt, to);
  const first = past(chain[1] as Pt, chain[0] as Pt, from);
  if (!first || !last) return;
  const far = corner && crossing(first.line, last.line);
  if (corner && !far) return;
  return { outer: [...chain, last.end, ...(far ? [far] : []), first.end] };
}

/** The least width of an outline, measured across each of its edges. `undefined` past the allowance. */
function widthOf(ring: readonly Pt[], cuts: Meter): number | undefined {
  if (!cuts.charge(ring.length ** 2)) return;
  let least = Infinity;
  for (const [i, a] of ring.entries()) {
    const b = ring[(i + 1) % ring.length] as Pt;
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) <= LEVEL_UM) continue;
    let [low, high] = [0, 0];
    for (const p of ring) {
      const d = off([a, b], p);
      [low, high] = [Math.min(low, d), Math.max(high, d)];
    }
    least = Math.min(least, high - low);
  }
  return least;
}

/**
 * Whether an opening of the house walls leads into the enclosure: its cut, on the wall's centreline, reaches into the
 * stretch of the face between the two legs. A window beside the chimney does not.
 */
function openedInto(e: Enclosure, lv: Level): boolean {
  const { from, to, corner } = e;
  const back = e.chain[1] as Pt;
  const last = e.chain[e.chain.length - 2] as Pt;
  const into = (c: Contact, inside: Pt, hosts: readonly Wall[], other: readonly Pt[]): boolean => {
    const [p, q] = [run(c.face, c.a), run(c.face, c.b)];
    const others = other.map((o) => run(c.face, o));
    const [lo, hi] = [minOf(others), maxOf(others)];
    const gap = lo >= (p + q) / 2 ? [Math.max(p, q), lo] : [hi, Math.min(p, q)];
    const side = -Math.sign(off(c.face, inside));
    return hosts.some((host) =>
      lv.openings.some((o) => {
        if (o.host !== host.id) return false;
        const at = o.cut.map((x) => ({ s: side * off(c.face, x) - host.thickness / 2, t: run(c.face, x) }));
        const met = at.flatMap((u, i) => {
          const v = at[(i + 1) % at.length] as (typeof at)[number];
          return u.s > 0 === v.s > 0 ? [] : [u.t + ((v.t - u.t) * u.s) / (u.s - v.s)];
        });
        return met.length > 1 && Math.min(maxOf(met), gap[1]!) - Math.max(minOf(met), gap[0]!) > LEVEL_UM;
      }),
    );
  };
  if (corner) return into(from, back, [from.on], [corner]) || into(to, last, [to.on], [corner]);
  return into(from, back, [from.on, to.on], [to.a, to.b]);
}

/** Whether `ring` lies in `plan`, each corner within rounding. `undefined` past the allowance. */
function within(ring: readonly Pt[], plan: readonly Pt[], cuts: Meter): boolean | undefined {
  if (!cuts.charge(ring.length * plan.length)) return;
  return ring.every(
    (p) =>
      inRing(p, plan) ||
      plan.some((a, i) => {
        const edge = [a, plan[(i + 1) % plan.length] as Pt] as const;
        const len = Math.hypot(edge[1][0] - a[0], edge[1][1] - a[1]);
        if (len <= LEVEL_UM) return Math.hypot(p[0] - a[0], p[1] - a[1]) <= LEVEL_UM;
        const along = run(edge, p);
        return Math.abs(off(edge, p)) <= LEVEL_UM && along >= -LEVEL_UM && along <= len + LEVEL_UM;
      }),
  );
}

/** Whether a room lies in `plan`: none does (`false`), or the check ran out (`undefined`). */
function roomIn(plan: Polygon, lv: Level, cuts: Meter): boolean | undefined {
  if (!cuts.charge(lv.floors.length)) return;
  for (const f of lv.floors) {
    const room = stackCovers(f.polygon.outer, plan, cuts);
    if (room !== false) return room;
  }
  return false;
}
const ROOM_UNREAD = "room check exceeds geometry budget";

/**
 * The whole outline of a chimney built on the house (card RM9.321). The house owns the sides the two share, so the
 * chimney's own piece is open there: its two ends lie on the face of a house wall, on those of two that meet behind it,
 * or in an inner corner. The Scene3D has the line drawn (`Wall.line`) on some storeys only, so the outline goes by the
 * brick ({@link outlineOf}). No chimney where a house wall has an opening into it, or it goes round a room. `null` past
 * the allowance.
 */
function onHouseWall(w: Wall, lv: Level, cuts: Meter): HouseStack | null | undefined {
  const { own } = knownOf(cuts);
  if (!cuts.charge(w.footprint.length)) return null;
  if (own.has(w)) return own.get(w);
  const made = ((): HouseStack | null | undefined => {
    for (const { outer: ring, holes } of w.footprint) {
      if (holes?.length) {
        // A strip of its own brick on the face closes it. It is a chimney by itself, unless it is too wide.
        if (holes.length > 1 || w.footprint.length > 1) return;
        const [on] = contactsOf(w, ring, true, lv, cuts) ?? [null];
        const width = on && widthOf(ring, cuts);
        if (on === null || (on && width === undefined)) return null;
        if (!on || !width || width <= HOUSE_STACK_MAX_UM + LEVEL_UM) return;
        return { plan: { outer: ring }, house: on.on.id, annexe: true };
      }
      if (ring.length < BENT) continue;
      const found = contactsOf(w, ring, true, lv, cuts);
      if (!found) return null;
      const [c, d] = found;
      const open = found.length === 2 && c && d && enclosed(ring, c, d);
      if (!open) continue;
      const rest = w.footprint.filter((p) => p.outer !== ring);
      if (!cuts.charge(ring.length + rest.reduce((n, p) => n + p.outer.length, 0))) return null;
      const plan = outlineOf(open, w.thickness, rest);
      if (!plan) return;
      for (const p of rest) {
        const inside = within(p.outer, plan.outer, cuts);
        if (!inside) return inside === undefined ? null : undefined;
      }
      if (!cuts.charge(lv.openings.length + 1)) return null;
      const hosts = lv.openings.filter((o) => o.host === open.from.on.id || o.host === open.to.on.id);
      if (!cuts.charge(2 * hosts.reduce((n, o) => n + o.cut.length, 0))) return null;
      if (openedInto(open, lv)) return;
      const width = widthOf(plan.outer, cuts);
      if (width === undefined) return null;
      const stack = { plan, house: open.from.on.id };
      if (width > HOUSE_STACK_MAX_UM + LEVEL_UM) return { ...stack, annexe: true };
      const room = roomIn(plan, lv, cuts);
      // The outline is known, so the ledger can name what was not.
      if (room === undefined) return { ...stack, reason: ROOM_UNREAD };
      return room ? undefined : stack;
    }
    return;
  })();
  if (made !== null) own.set(w, made);
  return made;
}

/**
 * {@link onHouseWall}, or why a flue beside one opens no roof: the one before it in the row owns the side they share.
 * A ring too wide for a chimney comes back as an `annexe`.
 */
export function houseStack(w: Wall, lv: Level, cuts: Meter): HouseStack | undefined {
  // An exterior ring on the house is a part of the building.
  if (w.category === "exterior") return;
  const own = onHouseWall(w, lv, cuts);
  if (own !== undefined) return own ?? undefined;
  const { row } = knownOf(cuts);
  /** Its place in a row: the one contact with the house, and the one with the flue before it. */
  const link = (o: Wall): { house: Contact; side: Contact; ring: Pt[] } | null | undefined => {
    const ring = o.footprint.length === 1 ? (o.footprint[0]?.outer ?? []) : [];
    if (ring.length < BENT || o.footprint[0]?.holes?.length) return;
    const onHouse = contactsOf(o, ring, true, lv, cuts);
    const beside = onHouse?.length === 1 ? contactsOf(o, ring, false, lv, cuts) : [];
    if (!onHouse || !beside) return null;
    const [house, side] = [onHouse[0], beside[0]];
    if (!house || !side || beside.length > 1 || side.k === house.k || side.on.cuts.length) return;
    return { house, side, ring };
  };
  const first = link(w);
  const open = first && enclosed(first.ring, first.house, first.side);
  if (!first || !open?.corner) return;
  const seen = new Set<Wall>([w]);
  let begins: boolean | undefined;
  for (let next = first.side.on; begins === undefined; ) {
    if (!cuts.charge(1)) return;
    begins = seen.has(next) ? false : row.get(next);
    if (begins !== undefined) break;
    const here = onHouseWall(next, lv, cuts);
    if (here === null) return;
    if (here) {
      begins = true;
      break;
    }
    const before = link(next);
    if (before === null) return;
    seen.add(next);
    if (before) next = before.side.on;
    else begins = false;
  }
  for (const o of seen) row.set(o, begins);
  if (!begins) return;
  const whole = outlineOf(open, w.thickness, []);
  if (!whole || !cuts.charge(open.chain.length)) return;
  const width = widthOf(whole.outer, cuts);
  if (width === undefined) return;
  const stack = { plan: { outer: [...open.chain, open.corner] }, house: first.house.on.id, on: first.side.on.id };
  if (width > HOUSE_STACK_MAX_UM + LEVEL_UM) return { ...stack, annexe: true };
  const room = roomIn(whole, lv, cuts);
  if (room) return;
  return { ...stack, reason: room === undefined ? ROOM_UNREAD : "shared wall leaves no independent loop" };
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
  // Keep the original ring charges on hits too, so later roof and slab decisions have the same allowance.
  const { stackBoxes } = knownOf(cuts);
  const boundsOf = (ring: readonly Pt[]) => {
    const known = stackBoxes.get(ring);
    if (known) return known;
    const box = boxOf(ring);
    stackBoxes.set(ring, box);
    return box;
  };
  let next = w;
  const seen = new Set<Wall>();
  let first: { plan: Polygon; on: string; reason: string } | undefined;
  while (cuts.charge(1 + lv.walls.length) && !seen.has(next)) {
    seen.add(next);
    const piece = next.footprint[0];
    if (!piece) return;
    if (piece.holes?.length === 1) {
      if (!first || !onHouseWall(next, lv, cuts)?.annexe) return first;
      // Beside an annexe, one as wide is another.
      const width = widthOf(first.plan.outer, cuts);
      return width !== undefined && width <= HOUSE_STACK_MAX_UM + LEVEL_UM ? first : undefined;
    }
    if (!cuts.charge(piece.outer.length)) return;
    const bounds = boundsOf(piece.outer);
    let owner: Wall | undefined;
    for (const other of lv.walls) {
      const p = other.footprint[0];
      if (seen.has(other) || !other.heightAuthored || other.cuts.length || other.footprint.length !== 1 || !p) continue;
      if ((p.holes?.length ?? 0) > 1) continue;
      // Sharing a side requires touching boxes. Distant low partitions
      // should cost a scan, never a full comparison of their edges.
      if (!cuts.charge(p.outer.length)) return;
      if (!boxesNear(bounds, boundsOf(p.outer), 0)) continue;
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
    if (!owner) {
      const here = first && onHouseWall(next, lv, cuts);
      return here && !here.annexe ? first : undefined;
    }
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
