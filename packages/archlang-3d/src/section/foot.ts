/**
 * A solid with a sloping foot (`Foot`, `mesh/solids.ts`) as one view reads it (card DS15;
 * `docs/plans/drawing-set/design/section.md` § 9): phases between its reading heights. In a phase its section
 * is one polygon whose corners go straight from where they are at the lower height to where they are at the
 * upper, so a band of the envelope stays one plan problem whose corners move on straight lines.
 *
 * Reading heights: the solid's own bottom and top, and where the foot passes a corner of its ring. A fan is
 * read four times a riser as well, and, in a section, where it passes the points at which the plane crosses
 * its ring (§ 9.3: straight between the readings). A plane foot's section moves by translation, so its
 * corners and every place an edge of it meets a fixed line move straight, and nothing is lost. A fan's level
 * lines turn about its apex: in a section the point where one meets the plane is a corner of its own, read
 * at the same heights and straight between, or the cut would bend away from the readings between them.
 *
 * Whole micrometres at every reading; the four operations and `Math.sqrt` between, both exact in every engine.
 */
import type { Foot, Solid } from "../mesh/solids.js";
import type { NodeKind } from "../mesh/types.js";
import type { Pt, Um } from "../scene3d/types.js";
import type { View } from "./envelope.js";

/** One stretch of heights in which a footed solid's section keeps its corners. */
export interface Phase {
  z0: Um;
  z1: Um;
  /** The section's corners at `z0` and at `z1`, one for one, in plan (whole µm). */
  lo: Pt[];
  hi: Pt[];
  /** Edge `k`, from corner `k` to the next, lies in the foot: it is soffit. */
  soffit: boolean[];
  /** Nothing of it moves: the whole ring. */
  whole: boolean;
}

/** A corner of a section: a corner of the ring, a point on ring edge `edge`, or where a soffit edge meets the plane. */
type Tag = { ring: number } | { edge: number } | { cut: [number, number] };

const same = (p: Pt, q: Pt): boolean => p[0] === q[0] && p[1] === q[1];
const cross = (a: Pt, b: Pt): number => a[0] * b[1] - a[1] * b[0];
const unit = (from: Pt, to: Pt): Pt => {
  const [x, y] = [to[0] - from[0], to[1] - from[1]];
  const l = Math.sqrt(x * x + y * y);
  return [x / l, y / l];
};

/** The foot's height at `p` (not rounded). A fan's apex has none: it is on every one of its lines. */
export function footHeight(foot: Foot, p: Pt): number {
  if (foot.kind === "plane") {
    const d: Pt = [foot.to[0] - foot.from[0], foot.to[1] - foot.from[1]];
    const along = ((p[0] - foot.from[0]) * d[0] + (p[1] - foot.from[1]) * d[1]) / (d[0] * d[0] + d[1] * d[1]);
    return foot.z0 + (foot.z1 - foot.z0) * along;
  }
  const v: Pt = [p[0] - foot.apex[0], p[1] - foot.apex[1]];
  const [d0, d1] = [Math.abs(cross(unit(foot.apex, foot.from), v)), Math.abs(cross(unit(foot.apex, foot.to), v))];
  return foot.z0 + ((foot.z1 - foot.z0) * d0) / (d0 + d1);
}

/**
 * Where the foot is at height `h`: a function of plan points, at most 0 on the side the solid is on, and 0 on
 * the foot's level line there; `all` or `none` where the foot is wholly below or above `h`.
 */
function sideAt(foot: Foot, h: number): ((p: Pt) => number) | "all" | "none" {
  if (foot.z0 === foot.z1) return h >= foot.z0 ? "all" : "none";
  if (foot.kind === "plane") return (p) => footHeight(foot, p) - h;
  const rising = foot.z1 > foot.z0;
  const s = (h - foot.z0) / (foot.z1 - foot.z0);
  if (s <= 0) return rising ? "none" : "all";
  if (s >= 1) return rising ? "all" : "none";
  return lineAt(foot, s);
}

/** A fan's level line at its share `s` (0 along `from`, 1 along `to`) as a function of plan points, sided as `sideAt`. */
function lineAt(foot: Extract<Foot, { kind: "fan" }>, s: number): (p: Pt) => number {
  const [p, q] = [unit(foot.apex, foot.from), unit(foot.apex, foot.to)];
  const w: Pt = [(1 - s) * p[0] + s * q[0], (1 - s) * p[1] + s * q[1]];
  // Toward `from` is the side already passed: lower where the fan rises, higher where it falls.
  const sign = (cross(p, q) < 0 ? -1 : 1) * (foot.z1 > foot.z0 ? 1 : -1);
  return (x) => sign * cross(w, [x[0] - foot.apex[0], x[1] - foot.apex[1]]);
}

/** The level line at `h` as a function, never `all` or `none`: a fan's share held to 0 to 1 at its ends. */
function levelAt(foot: Foot, h: number): (p: Pt) => number {
  if (foot.kind === "plane" || foot.z0 === foot.z1) return (p) => footHeight(foot, p) - h;
  const s = (h - foot.z0) / (foot.z1 - foot.z0);
  return lineAt(foot, s < 0 ? 0 : s > 1 ? 1 : s);
}

/** The plan line a section's plane stands on: `x = at` (k 0) or `y = at` (k 1); none for an elevation. */
function planeOf(view: View): { k: 0 | 1; at: Um } | undefined {
  if (view.kind !== "section") return undefined;
  return { k: view.look === "up" || view.look === "down" ? 1 : 0, at: view.at };
}

/** `p` to `q` where it meets the plane's line, the plane's own coordinate exact; `undefined` where it does not. */
function onPlane(p: Pt, q: Pt, plane: { k: 0 | 1; at: Um }): Pt | undefined {
  const { k, at } = plane;
  const [a, b] = [p[k] - at, q[k] - at];
  if ((a < 0 && b < 0) || (a > 0 && b > 0) || a === b) return undefined;
  const t = a / (a - b);
  const o = k === 0 ? 1 : 0;
  const other = Math.round(p[o] + (q[o] - p[o]) * t);
  return k === 0 ? [at, other] : [other, at];
}

/** A footed solid's reading heights in a view, low to high, and where the plane crosses each ring edge (a fan's, in a section). */
function readings(s: Solid, view: View): { heights: number[]; crossings: Array<{ at: Pt; z: number } | undefined> } {
  const foot = s.foot as Foot;
  const ring = s.rings[0] as Pt[];
  const plane = planeOf(view);
  const isApex = (p: Pt): boolean => foot.kind === "fan" && same(p, foot.apex);
  const hs = new Set<number>([s.z0, s.z1]);
  const add = (z: number): void => {
    const r = Math.round(z);
    if (r > s.z0 && r < s.z1) hs.add(r);
  };
  for (const p of ring) if (!isApex(p)) add(footHeight(foot, p));
  add(foot.z0);
  add(foot.z1);
  const crossings: Array<{ at: Pt; z: number } | undefined> = ring.map(() => undefined);
  if (foot.kind === "fan") {
    for (let i = 1; i < 4; i++) add(foot.z0 + ((foot.z1 - foot.z0) * i) / 4);
    if (plane)
      ring.forEach((p, i) => {
        const at = onPlane(p, ring[(i + 1) % ring.length] as Pt, plane);
        if (!at || isApex(at)) return;
        crossings[i] = { at, z: Math.round(footHeight(foot, at)) };
        add(footHeight(foot, at));
      });
  }
  return { heights: [...hs].sort((a, b) => a - b), crossings };
}

/**
 * The most steps `phasesOf` takes on footed solid `s` in `view`, as it tallies them: a step for each corner read,
 * and in each phase a step, each corner sided, each corner of its section tagged and placed at both ends, and a
 * fan's cuts found and put in. A convex ring of `R` corners clipped by a line has at most `R + 1`, and its soffit
 * crosses the plane at most twice. Reckoned from its reading heights, which take a step a corner to find.
 */
export function phaseWork(s: Solid, view: View): number {
  const R = (s.rings[0] as Pt[]).length;
  const cuts = s.foot?.kind === "fan" && planeOf(view) !== undefined;
  const T = R + 3;
  const phases = Math.max(0, readings(s, view).heights.length - 1);
  return (cuts ? 2 : 1) * R + phases * (1 + 2 * R + 2 * T + (cuts ? 5 * T : 0));
}

/**
 * The phases of footed solid `s` in `view`, low to high, none where nothing of it stands. Consecutive phases
 * where it is whole are one. `tally` counts its steps as `phaseWork` reckons them.
 */
export function phasesOf(s: Solid, view: View, tally?: { work: number }): Phase[] {
  const foot = s.foot as Foot;
  const ring = s.rings[0] as Pt[];
  const plane = planeOf(view);
  const isApex = (p: Pt): boolean => foot.kind === "fan" && same(p, foot.apex);
  const reading = (z: number): number => Math.round(z);
  const step = (n: number): void => {
    if (tally) tally.work += n;
  };
  /** Where the plane crosses each ring edge, and the height it is read at (a fan's, in a section). */
  const { heights, crossings } = readings(s, view);
  step(foot.kind === "fan" && plane ? 2 * ring.length : ring.length);

  /** Where the level line `level` meets ring edge `edge`, rounded. */
  const edgeAt = (edge: number, level: (p: Pt) => number): Pt => {
    const [p, q] = [ring[edge] as Pt, ring[(edge + 1) % ring.length] as Pt];
    const [a, b] = [level(p), level(q)];
    const t = a === b ? 0 : a / (a - b);
    const u = t < 0 ? 0 : t > 1 ? 1 : t;
    return [Math.round(p[0] + (q[0] - p[0]) * u), Math.round(p[1] + (q[1] - p[1]) * u)];
  };
  /** A tagged corner's plan point at reading height `h`. */
  const placeAt = (tags: readonly Tag[], h: number): Pt[] => {
    const level = levelAt(foot, h);
    const out: Pt[] = tags.map((tag): Pt => {
      if ("ring" in tag) return ring[tag.ring] as Pt;
      if ("cut" in tag) return [0, 0];
      const [p, q] = [ring[tag.edge] as Pt, ring[(tag.edge + 1) % ring.length] as Pt];
      // At a corner's own reading the edge's point is that corner, and at a plane point's the plane point.
      if (!isApex(p) && reading(footHeight(foot, p)) === h) return p;
      if (!isApex(q) && reading(footHeight(foot, q)) === h) return q;
      const c = crossings[tag.edge];
      if (c && c.z === h) return c.at;
      return edgeAt(tag.edge, level);
    });
    // A cut corner: where the line through its two neighbours, at this height, meets the plane.
    tags.forEach((tag, i) => {
      if (!("cut" in tag) || !plane) return;
      const [p, q] = [out[tag.cut[0]] as Pt, out[tag.cut[1]] as Pt];
      out[i] = onPlane(p, q, plane) ?? (Math.abs(p[plane.k] - plane.at) <= Math.abs(q[plane.k] - plane.at) ? p : q);
    });
    return out;
  };

  const out: Phase[] = [];
  for (let n = 0; n + 1 < heights.length; n++) {
    const [z0, z1] = [heights[n] as number, heights[n + 1] as number];
    const side = sideAt(foot, (z0 + z1) / 2);
    step(1);
    if (side === "none") continue;
    const at = side === "all" ? ring.map(() => -1) : ring.map(side);
    step(ring.length);
    if (at.every((v) => v <= 0)) {
      const last = out[out.length - 1];
      if (last?.whole && last.z1 === z0) last.z1 = z1;
      else out.push({ z0, z1, lo: ring, hi: ring, soffit: ring.map(() => false), whole: true });
      continue;
    }
    // The ring clipped to the solid's side of the level line at mid-height: its corners and their tags.
    const tags: Tag[] = [];
    const onFoot: boolean[] = [];
    ring.forEach((_, i) => {
      const j = (i + 1) % ring.length;
      const [a, b] = [at[i] as number, at[j] as number];
      if (a <= 0) {
        tags.push({ ring: i });
        onFoot.push(a === 0);
      }
      if ((a < 0 && b > 0) || (a > 0 && b < 0)) {
        tags.push({ edge: i });
        onFoot.push(true);
      }
    });
    step(ring.length);
    if (tags.length < 3) continue;
    // A fan's soffit edge that the plane crosses gets the corner where it does.
    if (foot.kind === "fan" && plane) {
      step(3 * tags.length);
      const level = levelAt(foot, (z0 + z1) / 2);
      const mid = tags.map(
        (tag): Pt => ("ring" in tag ? (ring[tag.ring] as Pt) : edgeAt((tag as { edge: number }).edge, level)),
      );
      for (let i = tags.length - 1; i >= 0; i--) {
        const j = (i + 1) % tags.length;
        if (!onFoot[i] || !onFoot[j]) continue;
        const [a, b] = [(mid[i] as Pt)[plane.k] - plane.at, (mid[j] as Pt)[plane.k] - plane.at];
        if (!((a < 0 && b > 0) || (a > 0 && b < 0))) continue;
        tags.splice(i + 1, 0, { cut: [i, j] });
        onFoot.splice(i + 1, 0, true);
        step(tags.length);
      }
      // Indices of a cut's neighbours as the list now stands.
      tags.forEach((tag, i) => {
        if ("cut" in tag) tag.cut = [(i - 1 + tags.length) % tags.length, (i + 1) % tags.length];
      });
    }
    step(2 * tags.length);
    out.push({
      z0,
      z1,
      lo: placeAt(tags, z0),
      hi: placeAt(tags, z1),
      soffit: onFoot.map((f, i) => f && (onFoot[(i + 1) % onFoot.length] as boolean)),
      whole: false,
    });
  }
  return out;
}

/**
 * Why footed solid `s` breaks one of `Foot`'s conditions, or `undefined` where it keeps them all (and where it has
 * no foot). A view leaves such a solid out (`sloped.ts`); this is where its caller reads why. It never throws.
 */
export function footFault(s: Solid): string | undefined {
  const foot = s.foot;
  if (!foot) return undefined;
  const numbers = [
    ...(foot.kind === "fan" ? foot.apex : []),
    ...foot.from,
    ...foot.to,
    foot.z0,
    foot.z1,
    s.z0,
    s.z1,
    ...s.rings.flat(2),
  ];
  if (!numbers.every(Number.isFinite)) return "a number that is not finite";
  if (s.rings.length !== 1) return "a ring with holes";
  const ring = s.rings[0] as Pt[];
  if (ring.length < 3) return "a ring of fewer than three corners";
  // Convex: it turns one way at every corner, never back on itself, and once round in all. A star turns one way at
  // every corner too, but twice round or more: its edges then run left and right along x four times or more, where
  // a ring that goes round once does so twice.
  let [left, right, back] = [false, false, false];
  const along: number[] = [];
  ring.forEach((p, i) => {
    const [q, r] = [ring[(i + 1) % ring.length] as Pt, ring[(i + 2) % ring.length] as Pt];
    const a: Pt = [q[0] - p[0], q[1] - p[1]];
    const b: Pt = [r[0] - q[0], r[1] - q[1]];
    const turn = cross(a, b);
    if (turn > 0) left = true;
    if (turn < 0) right = true;
    if (turn === 0 && a[0] * b[0] + a[1] * b[1] < 0) back = true;
    if (a[0] !== 0) along.push(Math.sign(a[0]));
  });
  const turnsAlong = along.filter((sign, i) => sign !== along[(i + 1) % along.length]).length;
  if (left === right || back || turnsAlong !== 2) return "a ring that is not convex";
  if (foot.kind === "plane") return same(foot.from, foot.to) ? "a plane foot whose from is its to" : undefined;
  const { apex } = foot;
  if (same(apex, foot.from) || same(apex, foot.to)) return "a fan foot whose from or to is its apex";
  const [p, q]: Pt[] = [foot.from, foot.to].map((x): Pt => [x[0] - apex[0], x[1] - apex[1]]);
  const turn = cross(p as Pt, q as Pt);
  if (turn === 0) return "a fan of 180° or more, or of none";
  if (!ring.some((c) => same(c, apex))) return "a fan whose apex is not a corner of its ring";
  const sign = turn > 0 ? 1 : -1;
  const inside = (c: Pt): boolean => {
    const v: Pt = [c[0] - apex[0], c[1] - apex[1]];
    return sign * cross(p as Pt, v) >= 0 && sign * cross(v, q as Pt) >= 0;
  };
  return ring.every(inside) ? undefined : "a ring that leaves its fan's wedge";
}

/** `footFault`'s reasons, and the one `leftOutOf` adds, in Chinese for the sheet. */
export const FAULT_ZH: Readonly<Record<string, string>> = {
  "a number that is not finite": "有一个数不是有限值",
  "a ring with holes": "平面轮廓里有洞",
  "a ring of fewer than three corners": "平面轮廓不足三个角",
  "a ring that is not convex": "平面轮廓不是凸的",
  "a plane foot whose from is its to": "斜面的起点与终点重合",
  "a fan foot whose from or to is its apex": "扇面的起边或止边落在内角上",
  "a fan of 180° or more, or of none": "扇面的角为零或不小于 180°",
  "a fan whose apex is not a corner of its ring": "扇面的内角不是平面轮廓的角",
  "a ring that leaves its fan's wedge": "平面轮廓超出扇面",
  "a sloping part that overlaps another": "斜底的实体与另一个斜底的实体重叠",
};
const OVERLAP = "a sloping part that overlaps another";

/** A stair a view leaves out, all of it: the stair its feet name (`Foot.stair`), the node of its first solid, and why. */
export interface LeftStair {
  stair: string | undefined;
  key: string;
  level: number;
  kind: NodeKind;
  id: string;
  why: string;
}

/** Where a footed solid moves: between the lowest and highest its foot is at its corners, within its own heights. */
function movingRange(s: Solid): [number, number] {
  const foot = s.foot as Foot;
  let [lo, hi] = [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];
  for (const p of s.rings[0] as Pt[]) {
    if (foot.kind === "fan" && same(p, foot.apex)) continue;
    const z = footHeight(foot, p);
    [lo, hi] = [Math.min(lo, z), Math.max(hi, z)];
  }
  return [Math.max(lo, s.z0), Math.min(hi, s.z1)];
}

/** Whether two convex rings share more than a side or a corner: no side of either parts them (whole µm, exact). */
function overlaps(a: readonly Pt[], b: readonly Pt[]): boolean {
  const o = a[0] as Pt;
  for (const ring of [a, b])
    for (let i = 0; i < ring.length; i++) {
      const [p, q] = [ring[i] as Pt, ring[(i + 1) % ring.length] as Pt];
      const n: Pt = [p[1] - q[1], q[0] - p[0]];
      if (n[0] === 0 && n[1] === 0) continue;
      const span = (r: readonly Pt[]): [number, number] => {
        let [lo, hi] = [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];
        for (const c of r) {
          const v = n[0] * (c[0] - o[0]) + n[1] * (c[1] - o[1]);
          [lo, hi] = [Math.min(lo, v), Math.max(hi, v)];
        }
        return [lo, hi];
      };
      const [x, y] = [span(a), span(b)];
      if (Math.min(x[1], y[1]) <= Math.max(x[0], y[0])) return false;
    }
  return true;
}

/** What `leftOutOf` says: the solids it leaves out, and the stairs they are of. */
export interface LeftOut {
  out: Set<Solid>;
  left: LeftStair[];
}

/**
 * The footed solids a view leaves out, and the stairs they are of, each with why (card DS15). A stair is never half
 * drawn: where one of its footed solids breaks a condition of its foot (`footFault`), or moves at heights where
 * another footed solid moves and shares more than a side with it in plan, all of its solids are left out; of two
 * that overlap, both stairs. A footed solid that names no stair is a stair of its own. A view whose bands would
 * have two moving faces cross is so never drawn (`sloped.ts` does not look for that crossing). The order of
 * `solids` changes nothing.
 *
 * Its steps are charged before they are taken (`charge`; `false`: stop, and the answer is `undefined`): each footed
 * solid's conditions and where it moves, each pair that moves at once, and, for a pair whose boxes overlap, the
 * test square to each side of both rings (`(Ra + Rb)²`). The one pass over the rings that sizes those reads, once a
 * solid in about its own size, comes before that charge (`sloped.ts`'s head).
 */
export function leftOutOf(solids: readonly Solid[], charge: (n: number) => boolean = () => true): LeftOut | undefined {
  let reads = 0;
  for (const s of solids) if (s.foot) reads += 2 * s.rings.reduce((k, r) => k + r.length, 1);
  if (!charge(reads)) return undefined;
  const groupOf = (s: Solid): Solid | string => s.foot?.stair ?? s;
  const why = new Map<Solid | string, string>();
  const note = (s: Solid, reason: string): void => {
    const g = groupOf(s);
    const had = why.get(g);
    // One reason a stair, the same whatever order: a fault of its own before an overlap, and the first in words.
    if (had === undefined || (reason !== OVERLAP && (had === OVERLAP || reason < had))) why.set(g, reason);
  };
  const box = (r: readonly Pt[]): [number, number, number, number] => {
    let [x0, y0, x1, y1] = [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY, -Infinity, -Infinity];
    for (const [x, y] of r) [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
    return [x0, y0, x1, y1];
  };
  const movers: Array<{ s: Solid; lo: number; hi: number; box: [number, number, number, number] }> = [];
  for (const s of solids) {
    if (!s.foot) continue;
    const fault = footFault(s);
    if (fault) {
      note(s, fault);
      continue;
    }
    const [lo, hi] = movingRange(s);
    if (lo < hi) movers.push({ s, lo, hi, box: box(s.rings[0] as Pt[]) });
  }
  movers.sort((a, b) => a.lo - b.lo);
  for (let i = 0; i < movers.length; i++) {
    const m = movers[i] as (typeof movers)[number];
    // Those after it that start below where it ends: each moves at once with it, since none ends below its start.
    for (let j = i + 1; j < movers.length; j++) {
      const n = movers[j] as (typeof movers)[number];
      if (n.lo >= m.hi) break;
      if (!charge(1)) return undefined;
      const [a, b] = [m.box, n.box];
      if (Math.min(a[2], b[2]) <= Math.max(a[0], b[0]) || Math.min(a[3], b[3]) <= Math.max(a[1], b[1])) continue;
      const [ra, rb] = [m.s.rings[0] as Pt[], n.s.rings[0] as Pt[]];
      if (!charge((ra.length + rb.length) ** 2)) return undefined;
      if (!overlaps(ra, rb)) continue;
      note(m.s, OVERLAP);
      note(n.s, OVERLAP);
    }
  }
  const out = new Set(solids.filter((s) => s.foot && why.has(groupOf(s))));
  const first = new Map<Solid | string, Solid>();
  for (const s of out) {
    const g = groupOf(s);
    const had = first.get(g);
    if (!had || s.key < had.key || (s.key === had.key && s.z1 < had.z1)) first.set(g, s);
  }
  const left = [...first].map(
    ([g, s]): LeftStair => ({
      stair: typeof g === "string" ? g : undefined,
      key: s.key,
      level: s.level,
      kind: s.kind,
      id: s.id,
      why: why.get(g) as string,
    }),
  );
  const order = (x: string, y: string): number => (x < y ? -1 : x > y ? 1 : 0);
  left.sort((a, b) => order(a.key, b.key) || order(a.stair ?? "", b.stair ?? ""));
  return { out, left };
}

/** A phase's corners at height `z` within it, whole micrometres. */
export function cornersAt(ph: Phase, z: number): Pt[] {
  if (ph.whole || z <= ph.z0) return ph.lo;
  if (z >= ph.z1) return ph.hi;
  const t = (z - ph.z0) / (ph.z1 - ph.z0);
  return ph.lo.map((p, i) => {
    const q = ph.hi[i] as Pt;
    return [Math.round(p[0] + (q[0] - p[0]) * t), Math.round(p[1] + (q[1] - p[1]) * t)];
  });
}
