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
 * A sloping top (`Solid.head`, card RM9.452) is a plane foot turned over: at a height the solid is on the side where
 * the plane is higher. One with both, a piece of roof, is at any height the strip between two parallel lines; where the
 * two slope apart (the board at a dormer's side, card RM9.453) the lines are not parallel, and meet nowhere inside it.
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
  /** Edge `k` lies in the head: it is the solid's sloping top. Absent where the solid has none. */
  slope?: boolean[];
  /** Nothing of it moves: the whole ring. */
  whole: boolean;
}

/** A corner of a section: a corner of the ring, a point on ring edge `edge`, or where a soffit edge meets the plane. */
type Tag = { ring: number } | { edge: number } | { cut: [number, number] };

/** Whether a solid's section moves with height: it has a sloping foot, a sloping head or both. */
export const leans = (s: Solid): boolean => s.foot !== undefined || s.head !== undefined;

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
  // Under a head: every corner read for each plane, and in a phase sided for each, then at most `R + 2` corners twice.
  if (s.head) return 2 * R + (headHeights(s).length - 1) * (1 + 2 * R + 2 * (R + 2));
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
  if (s.head) return headedPhases(s, tally);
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

/** The reading heights of a solid with a head: its bottom and top, and where its planes pass the corners of its ring. */
function headHeights(s: Solid): number[] {
  const hs = new Set<number>([s.z0, s.z1]);
  for (const plane of [s.foot, s.head])
    if (plane)
      for (const p of s.rings[0] as Pt[]) {
        const z = Math.round(footHeight(plane, p));
        if (z > s.z0 && z < s.z1) hs.add(z);
      }
  return [...hs].sort((a, b) => a - b);
}

/**
 * The phases of a solid with a sloping head, its foot level or nowhere above the head (`footFault`), low to high.
 * Between two readings no level line passes a corner, and the two lines cross nowhere inside the ring, so the section
 * keeps its corners: those of the ring between the two lines, and where the lines meet its edges. `tally` counts its steps as `phaseWork` reckons them.
 */
function headedPhases(s: Solid, tally?: { work: number }): Phase[] {
  const ring = s.rings[0] as Pt[];
  const R = ring.length;
  const step = (n: number): void => {
    if (tally) tally.work += n;
  };
  const planes = [s.foot, s.head].map((plane) => {
    if (!plane) return undefined;
    const at = ring.map((p) => footHeight(plane, p));
    return { at, read: at.map(Math.round) };
  });
  step(2 * R);
  // The two planes meet along this edge: both lines pass it at one point, whichever a rounding puts first.
  const shut = ring.map((_, i) =>
    [i, (i + 1) % R].every((k) => {
      const [foot, head] = planes.map((p) => p?.at[k]);
      return foot !== undefined && head !== undefined && Math.abs(head - foot) <= SHARED_UM;
    }),
  );
  type Corner = { ring: number } | { edge: number; by: 0 | 1 };
  const heights = headHeights(s);
  const out: Phase[] = [];
  for (let n = 0; n + 1 < heights.length; n++) {
    const [z0, z1] = [heights[n] as number, heights[n + 1] as number];
    const mid = (z0 + z1) / 2;
    step(1 + 2 * R);
    // Above 0: off the solid, below its foot or over its head.
    const side = planes.map((p, by) => p?.at.map((h) => (by === 0 ? h - mid : mid - h)));
    const offs = (by: 0 | 1, i: number): number => side[by]?.[i] ?? -1;
    const corners: Corner[] = [];
    /** Per corner, whether it lies on the foot's line and on the head's. */
    const on: Array<[boolean, boolean]> = [];
    for (let i = 0; i < R; i++) {
      const j = (i + 1) % R;
      if (offs(0, i) <= 0 && offs(1, i) <= 0) {
        corners.push({ ring: i });
        on.push([offs(0, i) === 0, offs(1, i) === 0]);
      }
      // The lines the edge meets, in the order it does; one that meets it off the solid's other side is none.
      const met = ([0, 1] as const).flatMap((by) => {
        const [a, b] = [offs(by, i), offs(by, j)];
        return (a < 0 && b > 0) || (a > 0 && b < 0) ? [{ by, t: a / (a - b) }] : [];
      });
      met.sort((x, y) => x.t - y.t);
      if (shut[i] && met[0]) {
        corners.push({ edge: i, by: met[0].by });
        on.push([true, true]);
        continue;
      }
      for (const { by, t } of met) {
        const other = by === 0 ? 1 : 0;
        const off = offs(other, i) + (offs(other, j) - offs(other, i)) * t;
        if (off > 0) continue;
        corners.push({ edge: i, by });
        on.push([by === 0, by === 1]);
      }
    }
    if (corners.length < 3) continue;
    if (corners.length === R && corners.every((c) => "ring" in c)) {
      const last = out[out.length - 1];
      if (last?.whole && last.z1 === z0) last.z1 = z1;
      else out.push({ z0, z1, lo: ring, hi: ring, soffit: ring.map(() => false), whole: true });
      continue;
    }
    step(2 * corners.length);
    const placeAt = (h: number): Pt[] =>
      corners.map((c): Pt => {
        if ("ring" in c) return ring[c.ring] as Pt;
        const { at, read } = planes[c.by] as { at: number[]; read: number[] };
        const [i, j] = [c.edge, (c.edge + 1) % R];
        const [p, q] = [ring[i] as Pt, ring[j] as Pt];
        // At a corner's own reading the edge's point is that corner.
        if (read[i] === h) return p;
        if (read[j] === h) return q;
        const [a, b] = [at[i] as number, at[j] as number];
        const t = Math.min(1, Math.max(0, a === b ? 0 : (h - a) / (b - a)));
        return [Math.round(p[0] + (q[0] - p[0]) * t), Math.round(p[1] + (q[1] - p[1]) * t)];
      });
    const along = (by: 0 | 1): boolean[] =>
      on.map((f, i) => f[by] && (on[(i + 1) % on.length] as [boolean, boolean])[by]);
    out.push({ z0, z1, lo: placeAt(z0), hi: placeAt(z1), soffit: along(0), slope: along(1), whole: false });
  }
  return out;
}

/** Whether a foot and a head are one plane at two heights, told by their own numbers. */
const parallel = (foot: Foot, head: Foot): boolean =>
  foot.kind === "plane" &&
  head.kind === "plane" &&
  same(foot.from, head.from) &&
  same(foot.to, head.to) &&
  foot.z1 - foot.z0 === head.z1 - head.z0;

/**
 * Why footed solid `s` breaks one of `Foot`'s conditions, or `undefined` where it keeps them all (and where it has
 * no foot). A view leaves such a solid out (`sloped.ts`); this is where its caller reads why. It never throws.
 */
export function footFault(s: Solid): string | undefined {
  const { foot, head } = s;
  if (!foot && !head) return undefined;
  const numbers = [
    ...[foot, head].flatMap((x) => (x ? [...(x.kind === "fan" ? x.apex : []), ...x.from, ...x.to, x.z0, x.z1] : [])),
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
  if (head) {
    if (same(head.from, head.to)) return "a plane head whose from is its to";
    if (!foot) return undefined;
    if (foot.kind !== "plane") return "a fan foot under a sloping head";
    if (parallel(foot, head)) return foot.z0 < head.z0 ? undefined : "a foot that comes above its head";
    if (same(foot.from, foot.to)) return "a plane foot whose from is its to";
    // Two planes: one over the other at every corner is over it all through a convex ring. They may meet on its edge.
    const under = ring.every((p) => footHeight(foot, p) <= footHeight(head, p) + SHARED_UM);
    return under ? undefined : "a foot that comes above its head";
  }
  if (!foot) return undefined;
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
  "a plane head whose from is its to": "斜顶的起点与终点重合",
  "a fan foot under a sloping head": "扇形斜底上有斜顶",
  "a foot that comes above its head": "斜底高出斜顶",
  "a fan foot whose from or to is its apex": "扇面的起边或止边落在内角上",
  "a fan of 180° or more, or of none": "扇面的角为零或不小于 180°",
  "a fan whose apex is not a corner of its ring": "扇面的内角不是平面轮廓的角",
  "a ring that leaves its fan's wedge": "平面轮廓超出扇面",
  "a sloping part that overlaps another": "斜底的实体与另一个斜底的实体重叠",
  "it crosses another pitched roof with no valley between them": "它与另一处坡屋面相交，两者之间没有谷线",
};
const OVERLAP = "a sloping part that overlaps another";
/** The same of two pitched roofs (card RM9.452). */
const CROSSED = "it crosses another pitched roof with no valley between them";

/** A stair a view leaves out, all of it: the stair its feet name (`Foot.stair`), the node of its first solid, and why. */
export interface LeftStair {
  stair: string | undefined;
  key: string;
  level: number;
  kind: NodeKind;
  id: string;
  why: string;
  /** It is a part of a roof and none of its planes: a dormer's side, a roof window. The roof itself is drawn. */
  part?: true;
}

/** Where a footed solid moves: between the lowest and highest its foot is at its corners, within its own heights. */
function movingRange(s: Solid): [number, number] {
  let [lo, hi] = [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];
  for (const foot of [s.foot, s.head])
    for (const p of foot ? (s.rings[0] as Pt[]) : []) {
      if (foot?.kind === "fan" && same(p, foot.apex)) continue;
      const z = footHeight(foot as Foot, p);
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

/**
 * Two solids share a volume only if some of it is over this (µm) high, and as wide: what meets in a plane, a wall and
 * the roof it ends at or two planes along a valley, is rounded a few micrometres either way.
 */
const SHARED_UM = 20;

/**
 * The most steps `shareVolume` takes over rings of `m` and `n` corners: `m` sides against at most `m + n` corners, then
 * at most 16 half-planes against as many, each adding one.
 */
const volumeWork = (m: number, n: number): number => m * (m + n) + 16 * (m + n + 16);

/**
 * Whether `a` and `b`, one of them with a sloping head, share a volume. Over the plan both cover, whose corners a
 * convex clip gives, each top must stand over each foot: every such pair is one more half-plane, so what is left is
 * where both are, exact but for the arithmetic. A fan's foot is taken at its lowest, so a winder can be said to share
 * what it does not, never the other way.
 */
function shareVolume(a: Solid, b: Solid): boolean {
  type P = readonly [number, number];
  const clip = (poly: P[], f: (p: P) => number): P[] =>
    poly.flatMap((p, i) => {
      const q = poly[(i + 1) % poly.length] as P;
      const [u, v] = [f(p), f(q)];
      const out: P[] = u >= 0 ? [p] : [];
      if ((u > 0 && v < 0) || (u < 0 && v > 0)) {
        const t = u / (u - v);
        out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
      }
      return out;
    });
  const [ra, rb] = [a.rings[0] as Pt[], b.rings[0] as Pt[]];
  const way = ra.reduce((n, p, i) => n + cross(p, ra[(i + 1) % ra.length] as Pt), 0) > 0 ? 1 : -1;
  let poly: P[] = [...rb];
  ra.forEach((p, i) => {
    const q = ra[(i + 1) % ra.length] as Pt;
    const l = Math.sqrt((q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2);
    if (l > 0)
      poly = clip(poly, (c) => (way * ((q[0] - p[0]) * (c[1] - p[1]) - (q[1] - p[1]) * (c[0] - p[0]))) / l - SHARED_UM);
  });
  const plane = (f: Foot): ((p: P) => number) =>
    f.kind === "plane" ? (p) => footHeight(f, [p[0], p[1]]) : () => Math.min(f.z0, f.z1);
  const tops = [a, b].flatMap((s) => [() => s.z1, ...(s.head ? [plane(s.head)] : [])]);
  const feet = [a, b].flatMap((s) => [() => s.z0, ...(s.foot ? [plane(s.foot)] : [])]);
  for (const top of tops)
    for (const foot of feet) {
      if (poly.length < 3) return false;
      poly = clip(poly, (p) => top(p) - foot(p) - SHARED_UM);
    }
  return poly.length >= 3;
}

/** What `leftOutOf` says: the solids it leaves out, the stairs they are of, and the pairs that cross and are kept. */
export interface LeftOut {
  hasStair: boolean;
  out: Set<Solid>;
  left: LeftStair[];
  crossed: Array<[Solid, Solid]>;
}

/**
 * The footed solids a view leaves out, and the stairs they are of, each with why (card DS15). A stair is never half
 * drawn, and the plinth under it, which has no foot but the stair's key, goes with it: where one of its footed solids breaks a condition of its foot (`footFault`), or moves at heights where
 * another footed solid moves and shares more than a side with it in plan, all of its solids are left out; of two
 * that overlap, both stairs. A footed solid that names no stair is a stair of its own. A view whose bands would
 * have two moving faces cross is so never drawn (`sloped.ts` does not look for that crossing). The order of
 * `solids` changes nothing. Where one of the two has a sloping head (card RM9.452) they must share a volume, not a plan
 * alone (`shareVolume`): a roof stands over the stair that climbs under it, and two solids that share none have no
 * edges that cross at any height. Two roofs whose planes do are left out, each whole (`Solid.whole`): the plan says of
 * neither where it ends at the other. A dormer's side or a roof window (card RM9.453) goes with its roof, but its own
 * fault or crossing takes nothing else. Any other pair, a wall that stands into a stair or comes out through a roof, is as the
 * plan has it and is kept (`crossed`); `sloped.ts` looks for what its crossing edges do.
 *
 * Its steps are charged before they are taken (`charge`; `false`: stop, and the answer is `undefined`): each footed
 * solid's conditions and where it moves, each pair that moves at once, and, for a pair whose boxes overlap, the
 * test square to each side of both rings (`(Ra + Rb)²`) and, with a head, `volumeWork`. The one pass over the rings that sizes those reads, once a
 * solid in about its own size, comes before that charge (`sloped.ts`'s head).
 */
export function leftOutOf(solids: readonly Solid[], charge: (n: number) => boolean = () => true): LeftOut | undefined {
  let reads = 0;
  // Two planes at a corner, each read where it moves; where they are not parallel, `footFault` reads both as well.
  const readsOf = (s: Solid): number => (s.foot && s.head ? (parallel(s.foot, s.head) ? 3 : 5) : 2);
  let hasStair = false;
  for (const s of solids) {
    if (!leans(s)) continue;
    if (s.kind === "stair") hasStair = true;
    reads += readsOf(s) * s.rings.reduce((k, r) => k + r.length, 1);
  }
  if (!charge(reads)) return undefined;
  const partOf = (s: Solid): boolean => s.whole !== undefined && s.whole !== s.key;
  const groupOf = (s: Solid): Solid | string =>
    partOf(s) ? s : (s.whole ?? s.foot?.stair ?? (s.kind === "stair" ? s.key : s));
  const why = new Map<Solid | string, string>();
  const note = (s: Solid, reason: string): void => {
    const g = groupOf(s);
    const had = why.get(g);
    // One reason a stair, the same whatever order: a fault of its own before an overlap, and the first in words.
    const shares = (r: string): boolean => r === OVERLAP || r === CROSSED;
    if (had === undefined || (shares(had) && !shares(reason)) || (shares(had) === shares(reason) && reason < had))
      why.set(g, reason);
  };
  const box = (r: readonly Pt[]): [number, number, number, number] => {
    let [x0, y0, x1, y1] = [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY, -Infinity, -Infinity];
    for (const [x, y] of r) [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
    return [x0, y0, x1, y1];
  };
  const crossed: Array<[Solid, Solid]> = [];
  const movers: Array<{ s: Solid; lo: number; hi: number; box: [number, number, number, number] }> = [];
  for (const s of solids) {
    if (!leans(s)) continue;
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
      const headed = [m.s, n.s].some((s) => s.head !== undefined || s.whole !== undefined);
      if (headed) {
        if (!charge(volumeWork(ra.length, rb.length))) return undefined;
        if (!shareVolume(m.s, n.s)) continue;
        if (![m.s, n.s].every((s) => s.whole !== undefined && !partOf(s)) || m.s.whole === n.s.whole) {
          crossed.push([m.s, n.s]);
          continue;
        }
      }
      note(m.s, headed ? CROSSED : OVERLAP);
      note(n.s, headed ? CROSSED : OVERLAP);
    }
  }
  const goes = (s: Solid): boolean => why.has(groupOf(s)) || (s.whole !== undefined && why.has(s.whole));
  const out = new Set(
    solids.filter((s) => (leans(s) || s.whole !== undefined || s.kind === "stair" ? goes(s) : false)),
  );
  const first = new Map<Solid | string, Solid>();
  for (const s of out) {
    // Gone with its roof, which the roof's own planes name.
    if (partOf(s) && why.has(s.whole as string)) continue;
    const g = groupOf(s);
    const had = first.get(g);
    if (!had || s.key < had.key || (s.key === had.key && s.z1 < had.z1)) first.set(g, s);
  }
  const left = [...first].map(
    ([g, s]): LeftStair => ({
      stair: s.whole === undefined && typeof g === "string" ? g : undefined,
      key: s.key,
      level: s.level,
      kind: s.kind,
      id: s.id,
      why: why.get(g) as string,
      ...(partOf(s) ? { part: true as const } : {}),
    }),
  );
  const order = (x: string, y: string): number => (x < y ? -1 : x > y ? 1 : 0);
  left.sort((a, b) => order(a.key, b.key) || order(a.stair ?? "", b.stair ?? ""));
  return { hasStair, out, left, crossed: crossed.filter(([a, b]) => !out.has(a) && !out.has(b)) };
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
