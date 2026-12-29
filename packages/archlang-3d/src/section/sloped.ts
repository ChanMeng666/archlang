/**
 * The band envelope where some solids have a sloping foot (card DS15; `docs/plans/drawing-set/design/section.md`
 * § 9). `envelope.ts` hands a view here when any solid has a `foot`; a view with none never comes here.
 *
 * A footed solid is read in phases (`foot.ts`): between two of its reading heights its section's corners go
 * straight. So a band in which one moves is still one plan problem, whose corners move on straight lines in
 * the view. The band splits again wherever the order of what is in it can change: where a moving corner
 * passes another corner's place along the view, crosses the plane, or meets an edge, or a moving edge meets a
 * corner; and the point where two moving edges of solids that share a volume cross is looked for as a corner is
 * (`crossingsOf`). Corners that stand still are a face's or a cut's ends and the corners of what stands still as it is
 * seen, two still faces' crossings among them, found only within the sweeps of what moves (`seenIn`), from the
 * band's own still faces. Each such height is a root of a polynomial of degree one or two
 * in the band's own share of height, written out: nothing is bisected or iterated. Not looked for: two moving
 * edges of solids that share none crossing on the plane, or a moving edge passing where two others cross (a cubic).
 * Footed solids that do
 * not overlap (`Foot`) give none: their faces that move meet only along their shared sides.
 *
 * Each piece is solved once at its middle height, as a band of prisms is, then every boundary between its
 * cells is read at both ends: a corner where it is, the plane where an edge crosses it, two faces where they
 * cross. A cell is then a trapezoid (`RawBand.top`).
 *
 * The work is counted before any of it is done (`footedLooks`): which stairs the view leaves out (`leftOutOf`: each
 * footed solid's conditions, each pair that moves at once, and the test of each such pair whose boxes overlap);
 * the stair coverage proof and retained snap marks (hideStairs), the footed solids' phases,
 * the still solve and saved cells outside a stair sweep (reuseOutside), the bands of prisms as
 * `viewLooks` counts them; the walk through the bands, which keeps each band's own solids as it goes and never
 * looks through the view for them; for a band that moves, its setup, its phases read and their corners placed,
 * its still faces read once a sweep and its still part worked out over each sweep,
 * every pair the split heights are looked for in, every piece's corners placed, then every piece the split makes,
 * each with the breakpoints and faces it adds. The counting charges each of those steps before it takes it, and
 * stops past the limit. What is read once a solid in about its own size is not counted, as `viewLooks` does not
 * count its own: ranking it, its faces, its bands, the conditions of its foot and its reading heights (`footFault`
 * and `readings`, run by `setupWork` before its charge), the sorts of `walk` and of the movers, and the reading of
 * each ring in `leftOutOf` before it charges those reads.
 */
import { isLevelSlope } from "../mesh/sloped-pieces.js";
import type { Foot, Solid } from "../mesh/solids.js";
import type { Pt, Um } from "../scene3d/types.js";
import {
  account,
  type Band,
  byText,
  classOf,
  crossing,
  depthAt,
  envelopeOver,
  type Face,
  indexOf,
  type Piece,
  type PreparedView,
  type RawBand,
  type RawEnvelope,
  SNAP_UM,
  SOLID_CLASSES,
  type SolidClass,
  toView,
  type View,
  type ViewCosts,
} from "./envelope.js";
import { cornersAt, footFault, leans, type LeftOut, leftOutOf, type Phase, phasesOf, phaseWork } from "./foot.js";
import { hideStairs } from "./hidden.js";
import { maxOf, minOf } from "../many.js";

/** Where the plane cuts a solid between two of its crossings: grid indices, and the crossings' own places. */
export interface Span {
  i0: number;
  i1: number;
  u0: Um;
  u1: Um;
  solid: number;
}

/** What stands still over some heights: a solid, or a footed solid where it is whole. */
export interface Still {
  solid: number;
  z0: Um;
  z1: Um;
  faces: Face[];
  spans: Span[];
}

/** A footed solid's phase that moves, and its solid's rank. */
export interface Moving {
  solid: number;
  phase: Phase;
  stair: string | undefined;
  /** The plane its head names (card RM9.452). */
  plane: string | undefined;
}

const byNumbers = (a: readonly number[], b: readonly number[]): number => {
  for (let i = 0; i < a.length && i < b.length; i++) {
    const d = (a[i] as number) - (b[i] as number);
    if (d !== 0) return d;
  }
  return a.length - b.length;
};

const footNumbers = (f: Foot | undefined): number[] =>
  f === undefined ? [] : [...(f.kind === "fan" ? [1, ...f.apex] : [0]), ...f.from, ...f.to, f.z0, f.z1];

/** The solids a view shows in the one order every tie is settled by: `envelope.ts`'s, a foot's numbers last. */
function ranked(solids: readonly Solid[]): Array<{ s: Solid; cls: SolidClass }> {
  return solids
    .flatMap((s) => {
      const cls = classOf(s.kind);
      const points = [...s.rings.flat(2), ...footNumbers(s.foot), ...footNumbers(s.head)];
      return cls === null ? [] : [{ s, cls, order: SOLID_CLASSES.indexOf(cls), points }];
    })
    .sort(
      (a, b) =>
        a.order - b.order ||
        byText(a.s.key, b.s.key) ||
        a.s.z0 - b.s.z0 ||
        a.s.z1 - b.s.z1 ||
        byNumbers(a.points, b.points),
    );
}

/** The faces beyond the plane and the plane's crossings of rings already in the view: as `envelope.ts` reads a prism. */
function edgesOf(rings: readonly Pt[][], solid: number, section: boolean): { faces: Face[]; spans: Span[] } {
  const faces: Face[] = [];
  const through: number[] = [];
  for (const pts of rings)
    pts.forEach((p, k) => {
      const q = pts[(k + 1) % pts.length] as Pt;
      const [a, b] = p[0] < q[0] || (p[0] === q[0] && p[1] <= q[1]) ? [p, q] : [q, p];
      let [u0, u1] = [a[0], b[0]];
      if (section) {
        const [fore, aft] = [a[1] < 0, b[1] < 0];
        if (fore !== aft) {
          const u = Math.round(a[0] + ((b[0] - a[0]) * -a[1]) / (b[1] - a[1]));
          through.push(u);
          if (fore) u0 = u;
          else u1 = u;
        } else if (fore) return;
      }
      if (u0 < u1) faces.push({ a, b, i0: 0, i1: 0, u0, u1, solid });
    });
  through.sort((x, y) => x - y);
  const spans: Span[] = [];
  for (let i = 0; i + 1 < through.length; i += 2) {
    const [u0, u1] = [through[i] as number, through[i + 1] as number];
    spans.push({ i0: 0, i1: 0, u0, u1, solid });
  }
  return { faces, spans };
}

/** Breakpoints this near are one, read at the first of a run (`envelope.ts`). */
function gridOf(marks: number[]): { grid: number[]; ends: number[] } {
  marks.sort((x, y) => x - y);
  const grid: number[] = [];
  const ends: number[] = [];
  for (const u of marks) {
    if (grid.length === 0 || u - (ends[ends.length - 1] as number) > SNAP_UM) grid.push(u);
    ends[grid.length - 1] = u;
  }
  return { grid, ends };
}

/** `u` on the breakpoints: the one whose run it is in or next to, else itself. */
export function snapper(grid: readonly number[], ends: readonly number[]): (u: number) => number {
  return (u) => {
    if (grid.length === 0 || u < (grid[0] as number) - SNAP_UM) return u;
    if (u < (grid[0] as number)) return grid[0] as number;
    const i = indexOf(grid, u);
    const [lo, hi] = [grid[i] as number, grid[i + 1]];
    return u - (ends[i] as number) <= SNAP_UM ? lo : hi !== undefined && hi - u <= SNAP_UM ? hi : u;
  };
}

/** How many of the sorted `xs` are under `v` (`below`), or at most `v` (`upTo`). */
export function below(xs: readonly number[], v: number): number {
  let [lo, hi] = [0, xs.length];
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((xs[mid] as number) < v) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
export function upTo(xs: readonly number[], v: number): number {
  let [lo, hi] = [0, xs.length];
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((xs[mid] as number) <= v) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
/** How many of the sorted `xs` lie in `[lo, hi]`. */
const countIn = (xs: readonly number[], lo: number, hi: number): number => Math.max(0, upTo(xs, hi) - below(xs, lo));

/** The view's plan polygon of a footed solid, corners as tracks: where each is at the band's foot and top. */
export interface Track {
  p0: Pt;
  p1: Pt;
}
export interface Poly {
  m: Moving;
  at: Track[];
}

/** What a band that moves holds of what stands still, sorted for the questions asked of it. */
interface Context {
  faces: Face[];
  spans: Span[];
  /** One mark per corner, including repeats where several have the same u. */
  corners: Pt[];
  marks: number[];
  /** Faces by `u0`, and the most `u1` over each block of them (an interval tree laid flat). */
  byStart: Face[];
  starts: number[];
  ends: number[];
  maxEnd: number[];
}

export const fold = (xs: readonly number[]): number[] => {
  // maxEnd as a binary heap over the faces in `byStart` order: node k covers its leaves.
  let n = 1;
  while (n < xs.length) n *= 2;
  const tree = new Array<number>(2 * n).fill(Number.NEGATIVE_INFINITY);
  xs.forEach((x, i) => {
    tree[n + i] = x;
  });
  for (let k = n - 1; k >= 1; k--) tree[k] = Math.max(tree[2 * k] as number, tree[2 * k + 1] as number);
  return tree;
};

/** `seen`: the corners of what stands still as it is seen, where it changes from one face to another. */
function contextOf(faces: Face[], spans: Span[], seen: readonly Pt[]): Context {
  const corners: Pt[] = [...seen];
  for (const f of faces) corners.push([f.u0, depthOf(f, f.u0)], [f.u1, depthOf(f, f.u1)]);
  for (const c of spans) corners.push([c.u0, 0], [c.u1, 0]);
  corners.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const byStart = [...faces].sort((f, g) => f.u0 - g.u0 || f.u1 - g.u1);
  const ends = faces.map((f) => f.u1);
  for (const c of spans) ends.push(c.u1);
  ends.sort((x, y) => x - y);
  const starts = [...faces.map((f) => f.u0), ...spans.map((c) => c.u0)].sort((x, y) => x - y);
  const marks = corners.map((c) => c[0]);
  return { faces, spans, marks, corners, byStart, starts, ends, maxEnd: fold(byStart.map((f) => f.u1)) };
}

/** A face's depth at `u` on its own line, not rounded and not held at its ends. */
export function depthOf(f: Face, u: number): number {
  const slope = f.b[1] - f.a[1];
  return slope === 0 || f.b[0] === f.a[0] ? f.a[1] : f.a[1] + (slope * (u - f.a[0])) / (f.b[0] - f.a[0]);
}

/** The faces of `ctx` whose stretch meets `[lo, hi]`, each once. */
function facesOver(ctx: Context, lo: number, hi: number, out: (f: Face) => void): void {
  const n = ctx.maxEnd.length / 2;
  const last = ctx.byStart.length === 0 || hi < (ctx.byStart[0] as Face).u0 ? -1 : indexOfStart(ctx.byStart, hi);
  const walk = (k: number, from: number, to: number): void => {
    if (from > last || (ctx.maxEnd[k] as number) < lo) return;
    if (to - from === 1) {
      out(ctx.byStart[from] as Face);
      return;
    }
    const mid = (from + to) >> 1;
    walk(2 * k, from, mid);
    walk(2 * k + 1, mid, to);
  };
  if (last >= 0) walk(1, 0, n);
}
function indexOfStart(fs: readonly Face[], v: number): number {
  let lo = 0;
  let hi = fs.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if ((fs[mid] as Face).u0 <= v) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

export const at = (t: Track, s: number): Pt => [t.p0[0] + (t.p1[0] - t.p0[0]) * s, t.p0[1] + (t.p1[1] - t.p0[1]) * s];
export const moves = (t: Track): boolean => t.p0[0] !== t.p1[0] || t.p0[1] !== t.p1[1];
export const spread = (ts: readonly Track[]): [number, number] => {
  const us = ts.flatMap((t) => [t.p0[0], t.p1[0]]);
  return [minOf(us), maxOf(us)];
};

/** The roots in (0, 1) of `a t² + b t + c`. */
function roots(a: number, b: number, c: number, out: (t: number) => void): void {
  const put = (t: number): void => {
    if (t > 0 && t < 1) out(t);
  };
  if (a === 0) {
    if (b !== 0) put(-c / b);
    return;
  }
  const disc = b * b - 4 * a * c;
  if (disc < 0) return;
  const r = Math.sqrt(disc);
  const q = -(b + (b < 0 ? -r : r)) / 2;
  if (q === 0) {
    put(0);
    return;
  }
  put(q / a);
  put(c / q);
}

/** Where on `(0, 1)` point track `q` lies on the line of edge `e0`–`e1` (all tracks), with `ok` asked at each. */
export function onLine(e0: Track, e1: Track, q: Track, ok: (t: number) => boolean, out: (t: number) => void): void {
  const d0: Pt = [e1.p0[0] - e0.p0[0], e1.p0[1] - e0.p0[1]];
  const dv: Pt = [e1.p1[0] - e0.p1[0] - d0[0], e1.p1[1] - e0.p1[1] - d0[1]];
  const r0: Pt = [q.p0[0] - e0.p0[0], q.p0[1] - e0.p0[1]];
  const rv: Pt = [q.p1[0] - e0.p1[0] - r0[0], q.p1[1] - e0.p1[1] - r0[1]];
  const x = (p: Pt, r: Pt): number => p[0] * r[1] - p[1] * r[0];
  roots(x(dv, rv), x(d0, rv) + x(dv, r0), x(d0, r0), (t) => {
    if (ok(t)) out(t);
  });
}

export const still = (p: Pt): Track => ({ p0: p, p1: p });

/** A point where two edges cross, and the two: each its polygon's place in the band and its own place round it. */
export interface Crossing {
  t: Track;
  of: [[k: number, i: number], [k: number, i: number]];
}

/**
 * Where the edges of two solids that share a volume cross (`LeftOut.crossed`, card RM9.452), as tracks: two edges that
 * each go straight without turning meet at a point that does too. Each is looked for as a corner is (`events`). Two
 * edges in line, or that meet beyond both of them at the band's foot and top alike, give none; `charge` is asked first,
 * an edge against an edge.
 */
export function crossingsOf(
  plan: Plan,
  polys: readonly Poly[],
  charge: (n: number) => boolean,
): Crossing[] | undefined {
  if (plan.crossed.size === 0) return [];
  if (!charge(polys.length)) return undefined;
  const bySolid = new Map(polys.map((p, k) => [p.m.solid, k] as const));
  const long = (p: Pt): number => Math.sqrt(p[0] * p[0] + p[1] * p[1]);
  const meet = (a: Pt, b: Pt, c: Pt, d: Pt): { at: Pt; on: boolean } | undefined => {
    const [r, s]: [Pt, Pt] = [
      [b[0] - a[0], b[1] - a[1]],
      [d[0] - c[0], d[1] - c[1]],
    ];
    const den = r[0] * s[1] - r[1] * s[0];
    // Turned by less than about a thousandth: where they meet is not worth looking for.
    if (Math.abs(den) <= 1e-3 * long(r) * long(s)) return undefined;
    const w: Pt = [c[0] - a[0], c[1] - a[1]];
    const [t, v] = [(w[0] * s[1] - w[1] * s[0]) / den, (w[0] * r[1] - w[1] * r[0]) / den];
    return { at: [a[0] + r[0] * t, a[1] + r[1] * t], on: t >= 0 && t <= 1 && v >= 0 && v <= 1 };
  };
  const out: Crossing[] = [];
  for (const [kp, p] of polys.entries())
    for (const other of plan.crossed.get(p.m.solid) ?? []) {
      if (!charge(1)) return undefined;
      const kq = bySolid.get(other);
      if (kq === undefined) continue;
      const q = polys[kq] as Poly;
      if (!charge(p.at.length * q.at.length)) return undefined;
      p.at.forEach((a, i) => {
        const b = p.at[(i + 1) % p.at.length] as Track;
        q.at.forEach((c, j) => {
          const d = q.at[(j + 1) % q.at.length] as Track;
          const lo = meet(a.p0, b.p0, c.p0, d.p0) ?? meet(at(a, 1e-3), at(b, 1e-3), at(c, 1e-3), at(d, 1e-3));
          const hi = meet(a.p1, b.p1, c.p1, d.p1) ?? meet(at(a, 0.999), at(b, 0.999), at(c, 0.999), at(d, 0.999));
          const mid = meet(at(a, 0.5), at(b, 0.5), at(c, 0.5), at(d, 0.5));
          if (lo && hi && (lo.on || hi.on || mid?.on)) {
            const of: Crossing["of"] = [
              [kp, i],
              [kq, j],
            ];
            out.push({ t: { p0: lo.at, p1: hi.at }, of });
          }
        });
      });
    }
  return out;
}

/** The pairs the split heights of a band are looked for in, counted without looking (`events` looks at each). */
function pairsOf(ctx: Context, polys: readonly Poly[], section: boolean, crossings: readonly Crossing[] = []): number {
  const all = [...polys.flatMap((p) => p.at), ...crossings.map((c) => c.t)];
  let n = all.length * (all.length - 1) + all.length;
  const edges = polys.flatMap((p) => p.at.map((t, i) => [t, p.at[(i + 1) % p.at.length] as Track] as const));
  const movingEdges = edges.filter(([a, b]) => moves(a) || moves(b));
  for (const t of all) {
    if (!moves(t)) continue;
    const [lo, hi] = spread([t]);
    // Its marks, and the faces whose stretch meets its own: begun by `hi` less those over before `lo`.
    n += countIn(ctx.marks, lo, hi) + upTo(ctx.starts, hi) - below(ctx.ends, lo);
  }
  for (const [a, b] of movingEdges) {
    const [lo, hi] = spread([a, b]);
    n += countIn(ctx.marks, lo, hi) * (section ? 2 : 1);
  }
  // Every edge is walked against every corner, moving or not.
  return n + all.length * edges.length * (section ? 2 : 1);
}

/** The heights strictly inside `(z0, z1)` at which the order of what is in the band can change. */
function events(
  z0: Um,
  z1: Um,
  ctx: Context,
  polys: readonly Poly[],
  section: boolean,
  tally: Meter,
  crossings: readonly Crossing[] = [],
): number[] {
  const out = new Set<number>();
  const put = (t: number): void => {
    const z = Math.round(z0 + (z1 - z0) * t);
    if (z > z0 && z < z1) out.add(z);
  };
  const tracks: Array<{ t: Track; k: number; i: number; of?: Crossing["of"] }> = [
    ...polys.flatMap((p, k) => p.at.map((t, i) => ({ t, k, i }))),
    ...crossings.map(({ t, of }, i) => ({ t, k: polys.length, i, of })),
  ];
  const edges = polys.flatMap((p, k) =>
    p.at.map((t, i) => ({ a: t, b: p.at[(i + 1) % p.at.length] as Track, k, i, j: (i + 1) % p.at.length })),
  );
  const within = (e: { a: Track; b: Track }, u: (t: number) => number) => (t: number) => {
    const [ua, ub, v] = [at(e.a, t)[0], at(e.b, t)[0], u(t)];
    return v >= Math.min(ua, ub) && v <= Math.max(ua, ub);
  };
  for (const { t: p, k, i } of tracks) {
    // Along the view: against every mark that stands still and every other corner.
    if (moves(p)) {
      const [lo, hi] = spread([p]);
      const du = p.p1[0] - p.p0[0];
      if (du !== 0)
        for (let n = below(ctx.marks, lo); n < ctx.marks.length; n++) {
          const m = ctx.marks[n] as number;
          if (m > hi) break;
          tally.work++;
          const t = (m - p.p0[0]) / du;
          if (t > 0 && t < 1) put(t);
        }
      if (section) {
        const [d0, d1] = [p.p0[1], p.p1[1]];
        if (d0 !== d1) {
          const t = -d0 / (d1 - d0);
          if (t > 0 && t < 1) put(t);
        }
      }
      // A moving corner on an edge that stands still, within the edge's stretch beyond the plane.
      facesOver(ctx, lo, hi, (f) => {
        tally.work++;
        const e = { a: still(f.a), b: still(f.b) };
        onLine(
          e.a,
          e.b,
          p,
          (t) => {
            const u = at(p, t)[0];
            return u >= f.u0 && u <= f.u1;
          },
          put,
        );
      });
    }
    for (const { t: q, k: kq, i: iq } of tracks) {
      tally.work++;
      if (kq < k || (kq === k && iq <= i) || (!moves(p) && !moves(q))) continue;
      const [a, b] = [p.p0[0] - q.p0[0], p.p1[0] - q.p1[0] - (p.p0[0] - q.p0[0])];
      if (b !== 0) {
        const t = -a / b;
        if (t > 0 && t < 1) put(t);
      }
    }
  }
  for (const e of edges) {
    const moving = moves(e.a) || moves(e.b);
    const [lo, hi] = spread([e.a, e.b]);
    if (moving) {
      // A corner that stands still on a moving edge; in a section, the edge's crossing of the plane passing a mark.
      for (let n = below(ctx.marks, lo); n < ctx.corners.length; n++) {
        const c = ctx.corners[n] as Pt;
        if (c[0] > hi) break;
        tally.work++;
        onLine(
          e.a,
          e.b,
          still(c),
          within(e, () => c[0]),
          put,
        );
      }
      if (section) {
        const ds = [e.a.p0[1], e.a.p1[1], e.b.p0[1], e.b.p1[1]];
        if (minOf(ds) <= 0 && maxOf(ds) >= 0)
          for (let n = below(ctx.marks, lo); n < ctx.marks.length; n++) {
            const m = ctx.marks[n] as number;
            if (m > hi) break;
            tally.work++;
            onLine(
              e.a,
              e.b,
              still([m, 0]),
              within(e, () => m),
              put,
            );
          }
      }
    }
    // Every corner of the footed solids on this edge, and (in a section) under its crossing of the plane.
    for (const { t: p, k, i, of } of tracks) {
      tally.work += section ? 2 : 1;
      if (!moving && !moves(p)) continue;
      if (k === e.k && (i === e.i || i === e.j)) continue;
      // Nor the point where two edges cross on either of the two: it is on them all the way.
      if (of?.some(([ek, ei]) => ek === e.k && ei === e.i)) continue;
      if (k !== e.k)
        onLine(
          e.a,
          e.b,
          p,
          within(e, (t) => at(p, t)[0]),
          put,
        );
      if (section) {
        const under: Track = { p0: [p.p0[0], 0], p1: [p.p1[0], 0] };
        onLine(
          e.a,
          e.b,
          under,
          within(e, (t) => at(p, t)[0]),
          put,
        );
      }
    }
  }
  return [...out].sort((x, y) => x - y);
}

/** A face of a footed solid's section at mid-height, and the same edge at the piece's two ends. */
export interface Edge extends Face {
  /** Its two ends as faces, at the foot and at the top of the piece. */
  end: [Face, Face];
  /** Which edge of its section it is: from corner `side` to the next. */
  side: number;
}
export interface Cut extends Span {
  end: [[Um, Um], [Um, Um]];
}

/** `a`–`b` (view) where it crosses the plane. */
const planeU = (a: Pt, b: Pt): number =>
  b[1] === a[1] ? a[0] : Math.round(a[0] + ((b[0] - a[0]) * -a[1]) / (b[1] - a[1]));

/**
 * The faces and cuts of a section polygon whose corners are `mid` at mid-height and `lo`, `hi` at the ends
 * (view, one for one). Its edges are read at mid-height as a prism's are, and each keeps its ends.
 */
function movingEdges(
  mid: readonly Pt[],
  lo: readonly Pt[],
  hi: readonly Pt[],
  { soffit, slope }: Phase,
  { stair, plane, solid }: Moving,
  section: boolean,
): { faces: Edge[]; spans: Cut[] } {
  const faces: Edge[] = [];
  const through: Array<{ u: number; end: [Um, Um] }> = [];
  mid.forEach((p, k) => {
    const j = (k + 1) % mid.length;
    const q = mid[j] as Pt;
    const flip = !(p[0] < q[0] || (p[0] === q[0] && p[1] <= q[1]));
    const [a, b] = flip ? [q, p] : [p, q];
    const [ia, ib] = flip ? [j, k] : [k, j];
    let [u0, u1] = [a[0], b[0]];
    let fore = false;
    let crossed = false;
    if (section) {
      const aft = b[1] < 0;
      fore = a[1] < 0;
      if (fore !== aft) {
        crossed = true;
        const u = planeU(a, b);
        const ends = [lo, hi].map((c) => planeU(c[ia] as Pt, c[ib] as Pt)) as [Um, Um];
        through.push({ u, end: ends });
        if (fore) u0 = u;
        else u1 = u;
      } else if (fore) return;
    }
    if (!(u0 < u1)) return;
    const foot = {
      ...(soffit[k] ? { soffit: stair === undefined ? {} : { stair } } : {}),
      ...(slope?.[k] ? { slope: plane === undefined ? {} : { of: plane } } : {}),
    };
    const end = [lo, hi].map((c): Face => {
      const [ea, eb] = [c[ia] as Pt, c[ib] as Pt];
      const cut = crossed ? planeU(ea, eb) : 0;
      let [v0, v1] = [crossed && fore ? cut : ea[0], crossed && !fore ? cut : eb[0]];
      // Gone to a point along the view at this end: the nearer of its ends, facing as it does at mid-height (a
      // face's depth is read within its own stretch, so only which way it turns sees the direction).
      if (!(ea[0] < eb[0])) {
        const near: Pt = ea[1] <= eb[1] ? ea : eb;
        v0 = v1 = crossed ? cut : near[0];
        const toward: Pt = [near[0] + b[0] - a[0], near[1] + b[1] - a[1]];
        return { a: near, b: toward, i0: 0, i1: 0, u0: v0, u1: v1, solid, ...foot };
      }
      if (v1 < v0) v1 = v0;
      return { a: ea, b: eb, i0: 0, i1: 0, u0: v0, u1: v1, solid, ...foot };
    }) as [Face, Face];
    faces.push({ a, b, i0: 0, i1: 0, u0, u1, solid, ...foot, end, side: k });
  });
  through.sort((x, y) => x.u - y.u);
  const spans: Cut[] = [];
  for (let i = 0; i + 1 < through.length; i += 2) {
    const [x, y] = [through[i] as (typeof through)[number], through[i + 1] as (typeof through)[number]];
    spans.push({
      i0: 0,
      i1: 0,
      u0: x.u,
      u1: y.u,
      solid,
      end: [
        [x.end[0], y.end[0]],
        [x.end[1], y.end[1]],
      ],
    });
  }
  return { faces, spans };
}

/** A cell while a piece is worked on: what it shows, and, cut, the cut that decides it. */
export interface Mid {
  u0: Um;
  u1: Um;
  solid: number;
  face: (Face & { src?: Face }) | null;
  span: (Span & { src?: Span }) | null;
}

/** The pieces of one height's plan problem, solved as `envelope.ts` solves a band, over the breakpoints `grid`. */
function solve(
  grid: readonly number[],
  ends: readonly number[],
  here: Array<Face & { src?: Face }>,
  cut: Array<Span & { src?: Span }>,
  snap: (u: number) => number = snapper(grid, ends),
  range?: { start: number; stop: number; before: Mid[]; after: Mid[]; still: number[] },
): Mid[] {
  const used = new Uint8Array(grid.length);
  for (const x of here) used[x.i0] = used[x.i1] = 1;
  for (const x of cut) used[x.i0] = used[x.i1] = 1;
  here.sort((x, y) => x.i0 - y.i0 || x.solid - y.solid);
  cut.sort((x, y) => x.i0 - y.i0 || x.solid - y.solid);
  const pieces: Mid[] = [];
  // Joined as `envelope.ts` joins them: one solid and one face (none, cut); a cut keeps the first of its spans.
  const push = (u0: Um, u1: Um, solid: number, face: Mid["face"], span: Mid["span"]): void => {
    const last = pieces[pieces.length - 1];
    if (last && last.u1 === u0 && last.solid === solid && (last.face?.src ?? last.face) === (face?.src ?? face))
      last.u1 = u1;
    else pieces.push({ u0, u1, solid, face, span });
  };
  let [over, inside]: [Array<Face & { src?: Face }>, Array<Span & { src?: Span }>] = [[], []];
  let [f, c] = [0, 0];
  // A saved cell refers to the same source, with its indices on this piece's grid.
  const replay = (cells: Mid[], still: number[]): void => {
    const remap = <T extends Face | Span>(src: T) => ({
      ...src,
      src,
      i0: still[src.i0] as number,
      i1: still[src.i1] as number,
    });
    for (const m of cells) push(m.u0, m.u1, m.solid, m.face && remap(m.face), m.span && remap(m.span));
  };
  const stop = range?.stop ?? grid.length - 1;
  if (range) {
    replay(range.before, range.still);
    used[stop] = 1;
  }
  for (let i = range?.start ?? 0; i < stop; ) {
    let j = i + 1;
    while (j <= stop && used[j] === 0) j++;
    if (j > stop) break;
    if (over.some((x) => x.i1 <= i)) over = over.filter((x) => x.i1 > i);
    if (inside.some((x) => x.i1 <= i)) inside = inside.filter((x) => x.i1 > i);
    while (f < here.length && (here[f] as Face).i0 <= i) over.push(here[f++] as Face);
    while (c < cut.length && (cut[c] as Span).i0 <= i) inside.push(cut[c++] as Span);
    const [a, b] = [grid[i] as number, grid[j] as number];
    if (inside.length > 0) {
      const first = inside.reduce((m, x) => (x.solid < m.solid ? x : m));
      push(a, b, first.solid, null, first);
    } else envelopeOver(over, a, b, snap, (u0, u1, face) => push(u0, u1, face.solid, face, null));
    i = j;
  }
  if (range) replay(range.after, range.still);
  return pieces;
}

/** Where a footed view's every solid stands, in the view, before any band is worked out. */
export interface Plan {
  all: ReadonlyArray<{ s: Solid; cls: SolidClass }>;
  section: boolean;
  stills: Still[];
  moving: Moving[];
  grid: number[];
  ends: number[];
  zs: number[];
  toPlanView: (p: Pt) => Pt;
  /** Per band: whether anything moves in it, and how many corners do (made once, by differences over the bands). */
  moves: boolean[];
  /** Number of still bands below each height, for attributing their stretches without walking them. */
  stillBefore: number[];
  tracksIn: number[];
  /** The ranks of the solids each leaning solid crosses (`LeftOut.crossed`), the lower rank's list alone. */
  crossed: ReadonlyMap<number, readonly number[]>;
}

/** What `planOf` does with the footed solids of `solids` (`phasesOf`, `foot.ts`), counted without doing it. */
export function setupWork(solids: readonly Solid[], view: View): number {
  let n = 0;
  for (const s of solids) if (leans(s) && footFault(s) === undefined) n += phaseWork(s, view);
  return n;
}

export function planOf(
  solids: readonly Solid[],
  view: View,
  tally?: Meter,
  pairs: ReadonlyArray<readonly [Solid, Solid]> = [],
  marks: number[] = [],
): Plan {
  // A footed solid that breaks a condition of its foot is left out, and its stair with it (`leftOutOf`).
  const all = ranked(solids.filter((s) => footFault(s) === undefined));
  const to = toView(view);
  const section = view.kind === "section";
  const stills: Still[] = [];
  const moving: Moving[] = [];
  all.forEach(({ s }, solid) => {
    if (!leans(s)) {
      stills.push({
        solid,
        z0: s.z0,
        z1: s.z1,
        ...edgesOf(
          s.rings.map((r) => r.map(to)),
          solid,
          section,
        ),
      });
      return;
    }
    for (const phase of phasesOf(s, view, tally)) {
      if (phase.whole)
        stills.push({ solid, z0: phase.z0, z1: phase.z1, ...edgesOf([phase.lo.map(to)], solid, section) });
      else moving.push({ solid, phase, stair: s.foot?.stair, plane: s.head?.stair });
    }
  });
  for (const x of stills) {
    for (const f of x.faces) marks.push(f.u0, f.u1);
    for (const c of x.spans) marks.push(c.u0, c.u1);
  }
  const { grid, ends } = gridOf(marks);
  for (const x of stills) {
    for (const f of x.faces) [f.i0, f.i1] = [indexOf(grid, f.u0), indexOf(grid, f.u1)];
    for (const c of x.spans) [c.i0, c.i1] = [indexOf(grid, c.u0), indexOf(grid, c.u1)];
  }
  const zs = [
    ...new Set([...stills.flatMap((x) => [x.z0, x.z1]), ...moving.flatMap((m) => [m.phase.z0, m.phase.z1])]),
  ].sort((x, y) => x - y);
  const bands = Math.max(0, zs.length - 1);
  const [movingIn, tracksIn] = [new Array<number>(bands + 1).fill(0), new Array<number>(bands + 1).fill(0)];
  for (const m of moving) {
    const [b0, b1] = [indexOf(zs, m.phase.z0), indexOf(zs, m.phase.z1)];
    movingIn[b0] = (movingIn[b0] as number) + 1;
    movingIn[b1] = (movingIn[b1] as number) - 1;
    tracksIn[b0] = (tracksIn[b0] as number) + m.phase.lo.length;
    tracksIn[b1] = (tracksIn[b1] as number) - m.phase.lo.length;
  }
  const moves: boolean[] = [];
  // Reuse the difference array once each entry has been consumed.
  const stillBefore = movingIn;
  let stillCount = 0;
  let [a, t] = [0, 0];
  for (let k = 0; k < bands; k++) {
    [a, t] = [a + (movingIn[k] as number), t + (tracksIn[k] as number)];
    moves[k] = a > 0;
    stillBefore[k] = stillCount;
    if (a === 0) stillCount++;
    tracksIn[k] = t;
  }
  stillBefore[bands] = stillCount;
  tracksIn.length = bands;
  const crossed = new Map<number, number[]>();
  if (pairs.length > 0) {
    const rank = new Map(all.map(({ s }, i) => [s, i] as const));
    for (const pair of pairs) {
      const [i, j] = pair.map((s) => rank.get(s) as number).sort((x, y) => x - y) as [number, number];
      const known = crossed.get(i);
      if (known) known.push(j);
      else crossed.set(i, [j]);
    }
  }
  return { all, section, stills, moving, grid, ends, zs, toPlanView: to, moves, stillBefore, tracksIn, crossed };
}

/** A band as the walk reads it: its heights, what stands still in it and what moves. */
interface BandAt {
  z0: Um;
  z1: Um;
  stills: Still[];
  moving: Moving[];
}

/** What a `walk` of the bands takes beyond the bands themselves: each still and each phase taken in, and let go. */
const walkWork = (plan: Plan): number => 2 * (plan.stills.length + plan.moving.length);

/**
 * The bands read low to high, each one asked for at most once: what stands still in it and what moves, kept as the
 * walk goes, never found by looking through the whole view. Each still and each phase is taken in once and let go
 * once (`walkWork`); what a band keeps is its own, which its count already charges (`sizes`, `tracksIn`). The order
 * a band gets them in is not the view's, and changes nothing: `solve` orders faces by place and then by solid, and
 * in one band each solid's faces are of one still or one phase.
 */
function walk(plan: Plan, tally: Meter): (k: number) => BandAt {
  const take = <T>(xs: readonly T[], zOf: (x: T) => [Um, Um]) => {
    const order = xs
      .map((x) => {
        const [z0, z1] = zOf(x);
        return { x, b0: indexOf(plan.zs, z0), b1: indexOf(plan.zs, z1) };
      })
      .filter((o) => o.b0 < o.b1)
      .sort((p, q) => p.b0 - q.b0);
    let next = 0;
    let now: typeof order = [];
    return (k: number): T[] => {
      while (next < order.length && (order[next] as (typeof order)[number]).b0 <= k) {
        now.push(order[next++] as (typeof order)[number]);
        tally.work++;
      }
      const had = now.length;
      now = now.filter((o) => o.b1 > k);
      // What it lets go; reading what it keeps is the band's own setup.
      tally.work += had - now.length;
      return now.map((o) => o.x);
    };
  };
  // A still with no face and no cut beyond the plane shows nothing: no band reads it.
  const stills = take(
    plan.stills.filter((x) => x.faces.length + x.spans.length > 0),
    (x) => [x.z0, x.z1],
  );
  const moving = take(plan.moving, (m) => [m.phase.z0, m.phase.z1]);
  return (k) => ({ z0: plan.zs[k] as number, z1: plan.zs[k + 1] as number, stills: stills(k), moving: moving(k) });
}

export const polysAt = (plan: Plan, moving: readonly Moving[], z0: Um, z1: Um): Poly[] =>
  moving.map((m) => {
    const [lo, hi] = [cornersAt(m.phase, z0), cornersAt(m.phase, z1)].map((c) => c.map(plan.toPlanView));
    return { m, at: (lo as Pt[]).map((p0, i) => ({ p0, p1: (hi as Pt[])[i] as Pt })) };
  });

/**
 * The still part of a band that moves, sorted for the questions asked of it. A face that moves changes the order
 * where it passes a corner of what stands still as it is seen: a face's end, a cut's, and where two still faces
 * cross. The last are `seen` (`seenIn`); a crossing hidden behind something nearer changes nothing, since the
 * moving face is behind that too when it passes it.
 */
function stillContext(
  band: BandAt,
  seen: readonly Pt[],
  plan: Plan,
  costs?: ViewCosts,
): Context & { stretches: number } {
  let stretches = 0;
  const active = (x: Face | Span): boolean => {
    stretches += x.i1 - x.i0;
    account(costs, plan.all[x.solid]?.s.kind, x.i1 - x.i0);
    return x.i0 < x.i1;
  };
  const faces = band.stills.flatMap((x) => x.faces.filter(active));
  const spans = band.stills.flatMap((x) => x.spans.filter(active));
  return { ...contextOf(faces, spans, seen), stretches };
}

/**
 * The u-sweeps of a band's moving solids: for each, the least and most `u` its section's corners reach over the
 * band, which (going straight) they reach at its foot or top; sweeps that meet are one.
 */
export function sweepsOf(polys: readonly Poly[]): Array<[number, number]> {
  const all = polys.filter((p) => p.at.length > 0).map((p) => spread(p.at));
  all.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  const out: Array<[number, number]> = [];
  for (const [lo, hi] of all) {
    const last = out[out.length - 1];
    if (last && lo <= last[1]) last[1] = Math.max(last[1], hi);
    else out.push([lo, hi]);
  }
  return out;
}

/**
 * The corners of what stands still in a band that moves as it is seen, within the u-sweeps of what moves in it:
 * where it changes from one face to another, two still faces' crossings among them. Only there can a split be
 * looked for (`events` asks a moving corner of the marks in its own sweep, and a moving edge of the corners in its
 * own), so the still part is worked out, as a band of prisms is, over each sweep alone (with a breakpoint more on
 * either side), from the band's own faces and cuts over it: each sweep reads them all once. Every step is charged
 * (`charge`, `false`: stop) before it is taken; the answer is then `undefined`.
 */
function seenIn(plan: Plan, band: BandAt, polys: readonly Poly[], charge: (n: number) => boolean): Pt[] | undefined {
  if (!charge(polys.reduce((n, p) => n + p.at.length, 0))) return undefined;
  const sweeps = sweepsOf(polys);
  // The band's faces and cuts, each with its place among its still's own: in one band a solid is one still.
  const items: Array<{ x: Face | Span; face: boolean; ord: number }> = [];
  for (const still of band.stills) {
    still.faces.forEach((x, ord) => {
      items.push({ x, face: true, ord });
    });
    still.spans.forEach((x, ord) => {
      items.push({ x, face: false, ord });
    });
  }
  if (!charge(sweeps.length * items.length)) return undefined;
  const snap = snapper(plan.grid, plan.ends);
  const seen: Pt[] = [];
  for (const [lo, hi] of sweeps) {
    const ia = Math.max(0, indexOf(plan.grid, lo) - 1);
    const ib = Math.min(plan.grid.length - 1, indexOf(plan.grid, hi) + 2);
    const [from, to] = [plan.grid[ia] as number, plan.grid[ib] as number];
    const here = items.filter((t) => t.x.u0 <= to && t.x.u1 >= from && t.x.i0 < t.x.i1 && t.x.i0 < ib && t.x.i1 > ia);
    let work = ib - ia + 1;
    for (const t of here) work += Math.min(t.x.i1, ib) - Math.max(t.x.i0, ia);
    if (!charge(work)) return undefined;
    // As the whole band orders them (`solve`): by where they start, then by solid, then as its still lists them.
    here.sort((a, b) => a.x.i0 - b.x.i0 || a.x.solid - b.x.solid || a.ord - b.ord);
    const clip = <T extends Face | Span>(x: T): T => ({
      ...x,
      i0: Math.max(x.i0, ia) - ia,
      i1: Math.min(x.i1, ib) - ia,
    });
    const mids = solve(
      plan.grid.slice(ia, ib + 1),
      plan.ends.slice(ia, ib + 1),
      here.filter((t) => t.face).map((t) => clip(t.x as Face)),
      here.filter((t) => !t.face).map((t) => clip(t.x as Span)),
      snap,
    );
    mids.forEach((m, n) => {
      const q = mids[n + 1];
      if (!q || q.u0 !== m.u1 || m.u1 < lo || m.u1 > hi) return;
      for (const x of [m, q]) if (x.face) seen.push([m.u1, depthOf(x.face, m.u1)]);
    });
  }
  return seen;
}

/** A plane that falls along the view has the same depth at every u at height z. */
function levelDepth(f: Foot | undefined, z: number, view: (p: Pt) => Pt): number | undefined {
  if (f?.kind !== "plane" || f.z0 === f.z1) return undefined;
  const [a, b] = [view(f.from), view(f.to)];
  const [du, dd, dz] = [b[0] - a[0], b[1] - a[1], f.z1 - f.z0];
  // Project the plane's gradient onto u. Its rounded direction can be a micrometre off axis.
  if (dd === 0 || !isLevelSlope((du * dz) / (du * du + dd * dd))) return undefined;
  return a[1] + (dd * (z - f.z0)) / dz;
}

/** One piece of a band that moves: its section polygons at mid-height and both ends, as faces and cuts. */
export function pieceEdges(plan: Plan, moving: readonly Moving[], z0: Um, z1: Um) {
  return moving.map((m) => {
    const [lo, hi] = [cornersAt(m.phase, z0), cornersAt(m.phase, z1)].map((c) => c.map(plan.toPlanView)) as [
      Pt[],
      Pt[],
    ];
    // The wall head and roof foot share a plane but their corners round independently.
    // In a slit-height band they can put the same level edge on opposite sides of the cut.
    // Settle the sign from the plane itself, keeping the original ends for drawing.
    const { slope, soffit } = m.phase;
    const thin = plan.section && slope && z1 - z0 <= SLIT_UM;
    const s = plan.all[m.solid]!.s;
    const head = thin ? levelDepth(s.head, (z0 + z1) / 2, plan.toPlanView) : undefined;
    const foot = thin ? levelDepth(s.foot, (z0 + z1) / 2, plan.toPlanView) : undefined;
    const mid = lo.map((p, i): Pt => {
      const q = hi[i] as Pt;
      const d = Math.round((p[1] + q[1]) / 2);
      const prev = (i + lo.length - 1) % lo.length;
      const depth = slope?.[i] || slope?.[prev] ? head : soffit[i] || soffit[prev] ? foot : undefined;
      // Floor preserves d < 0 even for a fraction of a micrometre toward the viewer.
      return [Math.round((p[0] + q[0]) / 2), depth !== undefined && depth < 0 !== d < 0 ? Math.floor(depth) : d];
    });
    return movingEdges(mid, lo, hi, m.phase, m, plan.section);
  });
}

/**
 * The breakpoints of a piece: the still ones and those of what moves at mid-height. A mark that moves joins the
 * still breakpoint it is next to (as a still one would), or makes its own; still breakpoints keep their places.
 */
function piecesGrid(
  grid: readonly number[],
  ends: readonly number[],
  marks: readonly number[],
): { grid: number[]; ends: number[]; still: number[]; of: Map<number, number> } {
  const ms = [...new Set(marks)].sort((x, y) => x - y);
  const join = new Map<number, number>();
  const fresh: number[] = [];
  for (const m of ms) {
    if (grid.length > 0 && m >= (grid[0] as number) - SNAP_UM) {
      const i = m < (grid[0] as number) ? -1 : indexOf(grid, m);
      if (i >= 0 && m - (ends[i] as number) <= SNAP_UM) {
        join.set(m, i);
        continue;
      }
      const hi = grid[i + 1];
      if (hi !== undefined && hi - m <= SNAP_UM) {
        join.set(m, i + 1);
        continue;
      }
    }
    fresh.push(m);
  }
  const runs: Array<{ first: number; last: number; members: number[] }> = [];
  for (const m of fresh) {
    const r = runs[runs.length - 1];
    if (r && m - r.last <= SNAP_UM) {
      r.last = m;
      r.members.push(m);
    } else runs.push({ first: m, last: m, members: [m] });
  }
  const out: number[] = [];
  const outEnds: number[] = [];
  const still: number[] = [];
  const of = new Map<number, number>();
  let r = 0;
  grid.forEach((g, i) => {
    while (r < runs.length && (runs[r] as (typeof runs)[number]).first < g) {
      const run = runs[r++] as (typeof runs)[number];
      for (const m of run.members) of.set(m, out.length);
      out.push(run.first);
      outEnds.push(run.last);
    }
    still[i] = out.length;
    out.push(g);
    outEnds.push(ends[i] as number);
  });
  while (r < runs.length) {
    const run = runs[r++] as (typeof runs)[number];
    for (const m of run.members) of.set(m, out.length);
    out.push(run.first);
    outEnds.push(run.last);
  }
  for (const [m, i] of join) of.set(m, still[i] as number);
  return { grid: out, ends: outEnds, still, of };
}

/**
 * Parts of a still envelope outside the sweep of a stair band, reusable across its event heights.
 * Start and stop only at breakpoints solve already visits, outside even the snap run of every
 * moving mark. Across those boundaries keep the original faces and cuts (and their full indices):
 * ties, the joining of adjacent cells, boundary tracking and slit closing remain whole-band decisions.
 */
interface Reuse {
  price: number;
  start: number;
  stop: number;
  before: Mid[];
  after: Mid[];
  faces: Face[];
  spans: Span[];
  perPiece: number;
}

function reuseOutside(plan: Plan, ctx: Context, polys: Poly[], price: number, costs?: ViewCosts): Reuse {
  const [lo, hi] = spread(polys.flatMap((p) => p.at));
  let start = -1;
  let stop = plan.grid.length;
  for (const x of [...ctx.faces, ...ctx.spans]) {
    for (const i of [x.i0, x.i1]) {
      if ((plan.ends[i] as number) + SNAP_UM < lo) start = Math.max(start, i);
      if ((plan.grid[i] as number) - SNAP_UM > hi) stop = Math.min(stop, i);
    }
  }
  // prepareBand prepaid this solve. Each saved mid consumes at least one
  // stretch and is charged again for every piece that reads it back.
  const still = solve(plan.grid, plan.ends, [...ctx.faces], [...ctx.spans]);
  const before: Mid[] = [];
  const after: Mid[] = [];
  const a = plan.grid[start] ?? -Infinity;
  const b = plan.grid[stop] ?? Infinity;
  for (const m of still) {
    account(costs, plan.all[m.solid]?.s.kind, Number(m.u0 < a) + Number(m.u1 > b));
    if (m.u0 < a) before.push({ ...m, u1: Math.min(a, m.u1) });
    if (m.u1 > b) after.push({ ...m, u0: Math.max(b, m.u0) });
  }
  let perPiece = before.length + after.length;
  const within = (x: Face | Span): boolean => {
    const stretches = Math.min(stop, x.i1) - Math.max(start, x.i0);
    if (stretches <= 0) return false;
    account(costs, plan.all[x.solid]?.s.kind, stretches);
    perPiece += stretches;
    return true;
  };
  return {
    price,
    start,
    stop,
    before,
    after,
    faces: ctx.faces.filter(within),
    spans: ctx.spans.filter(within),
    perPiece,
  };
}

/** The work of one piece of a band that moves, counted as `viewLooks` counts a band (an upper bound). */
function pieceLooks(plan: Plan, ctx: Context, statics: number, moving: readonly Moving[], z0: Um, z1: Um): number {
  const edges = pieceEdges(plan, moving, z0, z1);
  const marks: number[] = [];
  for (const e of edges) {
    for (const f of e.faces) marks.push(f.u0, f.u1);
    for (const c of e.spans) marks.push(c.u0, c.u1);
  }
  marks.sort((x, y) => x - y);
  let n = plan.grid.length + marks.length + statics;
  // A moving breakpoint splits the stretch of every still face and cut over it.
  for (const m of marks) n += upTo(ctx.starts, m) - below(ctx.ends, m);
  for (const e of edges)
    for (const x of [...e.faces, ...e.spans])
      n += countIn(plan.grid, x.u0 - SNAP_UM, x.u1 + SNAP_UM) + countIn(marks, x.u0, x.u1) + 1;
  return n;
}

/**
 * A piece of a band that moves, its cells `mids` read at both its ends and its slits closed. `over`: the faces and cuts
 * it was worked out over, in the order `solve` has them. Their places (`i0`, `i1`) are the caller's own, and
 * `indexAt` gives a breakpoint's (none for a place between two).
 */
export function readBand(
  plan: Plan,
  z0: Um,
  z1: Um,
  mids: readonly Mid[],
  over: ReadonlyArray<(Face & { src: Face }) | (Span & { src: Span })>,
  snapStill: (u: number) => number,
  indexAt: (u: number) => number | undefined,
): RawBand {
  // At each breakpoint, the first face or cut that moves and starts or ends there: what a boundary with no
  // face of its own is read off. Made once a piece, from the faces and cuts the piece is worked out over.
  const third = new Map<number, { x: Face | Span; right: boolean }>();
  for (const x of over) {
    if (!("end" in x.src)) continue;
    for (const i of [x.i0, x.i1]) if (!third.has(i)) third.set(i, { x: x.src, right: x.i1 === i });
  }

  /** A face as it is at end `e`: one that stands still is itself. */
  const faceAt = (f: Face & { src?: Face }, e: 0 | 1): Face => {
    const src = f.src as Face;
    return "end" in src ? (src as Edge).end[e] : src;
  };
  /** Where boundary `u` between `p` and `q` (either may be none) is at end `e`. */
  const boundary = (p: Mid | undefined, q: Mid | undefined, u: number, e: 0 | 1): number => {
    const i = indexAt(u);
    const place = (x: Face | Span, right: boolean): number => {
      if ("end" in x && Array.isArray((x as Cut).end[0])) return snapStill((x as Cut).end[e][right ? 1 : 0]);
      if ("end" in x) {
        const f = (x as Edge).end[e];
        return snapStill(right ? f.u1 : f.u0);
      }
      return plan.grid[right ? x.i1 : x.i0] as number;
    };
    if (i !== undefined) {
      if (p?.face && p.face.i1 === i) return place(p.face.src as Face, true);
      if (q?.face && q.face.i0 === i) return place(q.face.src as Face, false);
      if (p?.span && p.span.i1 === i) return place(p.span.src as Span, true);
      if (q?.span && q.span.i0 === i) return place(q.span.src as Span, false);
    }
    if (p?.face && q?.face) {
      const [f, h] = [faceAt(p.face, e), faceAt(q.face, e)];
      if (Math.max(f.u0, h.u0) <= Math.min(f.u1, h.u1)) return snapStill(crossing(f, h));
    }
    // Something of a third that ends here: one that moves first, else the breakpoint, which stands still.
    const t = i !== undefined ? third.get(i) : undefined;
    return t ? place(t.x, t.right) : u;
  };
  const read = (e: 0 | 1): Piece[] => {
    const out: Piece[] = [];
    let floor = Number.NEGATIVE_INFINITY;
    mids.forEach((m, n) => {
      const [p, q] = [mids[n - 1], mids[n + 1]];
      const left = p && p.u1 === m.u0 ? boundary(p, m, m.u0, e) : boundary(undefined, m, m.u0, e);
      const right = q && q.u0 === m.u1 ? boundary(m, q, m.u1, e) : boundary(m, undefined, m.u1, e);
      const u0 = Math.max(left, floor);
      const u1 = Math.max(right, u0);
      floor = u1;
      out.push({ u0, u1, solid: m.solid, face: m.face ? faceAt(m.face, e) : null });
    });
    return out;
  };
  const [lo, hi] = [read(0), read(1)];
  // A cell gone to nothing at both ends is no cell.
  const keep = lo.map((p, i) => p.u0 < p.u1 || (hi[i] as Piece).u0 < (hi[i] as Piece).u1);
  return {
    z0,
    z1,
    ...closeSlits(
      lo.filter((_, i) => keep[i]),
      hi.filter((_, i) => keep[i]),
      z1 - z0,
    ),
  };
}

/** The pieces of band `k` that moves, low to high, each worked out and read at both ends. */
function movingBand(plan: Plan, band: BandAt, ctx: Context, heights: readonly number[], reuse?: Reuse): RawBand[] {
  const { faces: statics, spans: cuts } = reuse ?? ctx;
  const snapStill = snapper(plan.grid, plan.ends);
  const out: RawBand[] = [];
  for (let n = 0; n + 1 < heights.length; n++) {
    const [z0, z1] = [heights[n] as number, heights[n + 1] as number];
    const edges = pieceEdges(plan, band.moving, z0, z1);
    const moved = edges.flatMap((e) => e.faces);
    const movedCuts = edges.flatMap((e) => e.spans);
    const marks = [...moved.flatMap((f) => [f.u0, f.u1]), ...movedCuts.flatMap((c) => [c.u0, c.u1])];
    const g = piecesGrid(plan.grid, plan.ends, marks);
    // Only the grid indices change. Keep the end geometry on the source and build
    // each working list in one pass, in the same order for ties in solve.
    const here: Array<Face & { src: Face }> = [];
    const cut: Array<Span & { src: Span }> = [];
    const addFace = (src: Face, i0: number, i1: number): void => {
      if (i0 < i1) here.push({ a: src.a, b: src.b, u0: src.u0, u1: src.u1, solid: src.solid, i0, i1, src });
    };
    const addCut = (src: Span, i0: number, i1: number): void => {
      if (i0 < i1) cut.push({ u0: src.u0, u1: src.u1, solid: src.solid, i0, i1, src });
    };
    for (const f of statics) addFace(f, g.still[f.i0] as number, g.still[f.i1] as number);
    for (const f of moved) addFace(f, g.of.get(f.u0) as number, g.of.get(f.u1) as number);
    for (const c of cuts) addCut(c, g.still[c.i0] as number, g.still[c.i1] as number);
    for (const c of movedCuts) addCut(c, g.of.get(c.u0) as number, g.of.get(c.u1) as number);
    const range = reuse && {
      start: g.still[reuse.start] ?? 0,
      stop: g.still[reuse.stop] ?? g.grid.length - 1,
      before: reuse.before,
      after: reuse.after,
      still: g.still,
    };
    const mids = solve(g.grid, g.ends, here, cut, undefined, range);
    if (mids.length === 0) continue;
    out.push(
      readBand(plan, z0, z1, mids, [...here, ...cut], snapStill, (u) => {
        const i = indexOf(g.grid, u);
        return g.grid[i] === u ? i : undefined;
      }),
    );
  }
  return out;
}

/**
 * What shows between two cells and is no higher than this (µm) does not show: a sloping plane's corners are each a whole
 * micrometre high, so two solids that share the plane, a dormer's roof and the board that closes its side, part by the
 * two roundings. Along the view that is far more, 40 µm where the plane falls 3 degrees, and the sky in it, or the wall
 * behind it, was drawn between two lines (card RM9.608).
 */
const SLIT_UM = 2;

/**
 * Closes such slits in a band that moves, `pieces` at its foot and `top`, `rise` higher: a cell that thin goes, and the
 * cell right of a gap that thin starts where the one left of it ends. Of thin cells in a row, with the gaps before them,
 * only as many go as are that thin together, and the next cell kept starts where they did: they leave no gap of their
 * own. One pass over the cells.
 */
export function closeSlits(
  pieces: readonly Piece[],
  top: readonly Piece[],
  rise: Um,
): Required<Pick<RawBand, "pieces" | "top" | "shut">> {
  // The height of `[a, b]` at the foot and `[A, B]` at the top is its width by the slope of its left side.
  const thin = (a: Um, b: Um, A: Um, B: Um): boolean => Math.max(b - a, B - A) * rise <= SLIT_UM * Math.abs(A - a);
  const [lo, hi]: [Piece[], Piece[]] = [[], []];
  const shut: Required<RawBand>["shut"] = { foot: [], top: [] };
  /** Where the last cell ended, kept or not, and where the next one starts if it closes up to it: before those gone. */
  let [end, from]: Array<[Um, Um] | undefined> = [];
  pieces.forEach((q, n) => {
    const Q = top[n] as Piece;
    const gap = end && from && Math.max(q.u0 - end[0], Q.u0 - end[1]) > 0;
    const closes = end && from && (gap ? thin(end[0], q.u0, end[1], Q.u0) : from !== end);
    const [u, U] = closes && from ? from : [q.u0, Q.u0];
    end = [q.u1, Q.u1];
    // The first cell and the last are the view's own outline, and in a band as thin as a slit every cell is thin.
    if (lo.length && n + 1 < pieces.length && rise > SLIT_UM && thin(u, q.u1, U, Q.u1)) {
      from = [u, U];
      return;
    }
    from = end;
    if (closes) {
      shut.foot.push([u, q.u0]);
      shut.top.push([U, Q.u0]);
    }
    lo.push(closes ? { ...q, u0: u } : q);
    hi.push(closes ? { ...Q, u0: U } : Q);
  });
  return { pieces: lo, top: hi, shut };
}

/** The pieces of a band where nothing moves: `envelope.ts`'s own band, over the view's breakpoints. */
function stillBand(plan: Plan, band: BandAt): Piece[] {
  const here = band.stills.flatMap((x) => x.faces.filter((f) => f.i0 < f.i1));
  const cut = band.stills.flatMap((x) => x.spans.filter((c) => c.i0 < c.i1));
  return solve(plan.grid, plan.ends, here, cut).map(({ u0, u1, solid, face }) => ({ u0, u1, solid, face }));
}

/**
 * Per band, what stands still in it: its faces' and cuts' stretches between breakpoints (`statics`, each looked
 * at once in a band worked out), and how many faces and cuts it has (`sizes`, each set up once in a band that moves).
 */
function staticsOf(plan: Plan, costs?: ViewCosts): { statics: number[]; sizes: number[] } {
  const bands = Math.max(0, plan.zs.length - 1);
  const across = new Array<number>(bands + 1).fill(0);
  const size = new Array<number>(bands + 1).fill(0);
  for (const x of plan.stills) {
    let n = 0;
    for (const f of x.faces) n += f.i1 - f.i0;
    for (const c of x.spans) n += c.i1 - c.i0;
    const [b0, b1] = [indexOf(plan.zs, x.z0), indexOf(plan.zs, x.z1)];
    const still = (plan.stillBefore[b1] as number) - (plan.stillBefore[b0] as number);
    account(costs, plan.all[x.solid]?.s.kind, still * n + (b1 - b0 - still) * (x.faces.length + x.spans.length));
    across[b0] = (across[b0] as number) + n;
    across[b1] = (across[b1] as number) - n;
    size[b0] = (size[b0] as number) + x.faces.length + x.spans.length;
    size[b1] = (size[b1] as number) - x.faces.length - x.spans.length;
  }
  const statics: number[] = [];
  const sizes: number[] = [];
  let [a, s] = [0, 0];
  for (let k = 0; k < bands; k++) {
    [a, s] = [a + (across[k] as number), s + (size[k] as number)];
    statics[k] = a;
    sizes[k] = s;
  }
  return { statics, sizes };
}

/**
 * Work done, as the count reckons it: what a test reads to see the count charge its own work before doing it.
 * `bands`, where present, gets a row for each band that moves: the pairs `pairsOf` charged and the steps `events`
 * took, and the count and the work so far once the band is counted.
 */
export interface Meter {
  work: number;
  bands?: Array<{ z0: Um; pairs: number; events: number; counted: number; work: number }>;
}

/**
 * A band that moves made ready to be worked out: its still context and its split heights. Each step is charged
 * (`charge`; `false`: stop, and the answer is `undefined`) before it is taken.
 */
function prepareBand(
  plan: Plan,
  band: BandAt,
  charge: (n: number) => boolean,
  meter: Meter,
  costs?: ViewCosts,
  probe?: (n: number) => boolean,
):
  | {
      ctx: Context;
      heights: number[];
      tracks: number;
      pairs: number;
      events: number;
      reuse?: Reuse;
      stationary?: ViewCosts;
      mover?: Solid["kind"];
    }
  | undefined {
  const polys = polysAt(plan, band.moving, band.z0, band.z1);
  // What stands still, worked out as a band of prisms is, over the sweeps of what moves.
  const seen = seenIn(plan, band, polys, charge);
  if (!seen) return undefined;
  let stationary = costs && {};
  const ctx = stillContext(band, seen, plan, stationary);
  const crossings = crossingsOf(plan, polys, charge);
  if (!crossings) return undefined;
  const pairs = pairsOf(ctx, polys, plan.section, crossings);
  // A single kind of slope is responsible for the split and the added moving work.
  // Attribute the still stretches separately, including when they are replayed from the cache.
  let mover: Solid["kind"] | undefined = polys[0] && plan.all[polys[0].m.solid]?.s.kind;
  let stair = false;
  const tracks = polys.reduce((n, p) => {
    const kind = plan.all[p.m.solid]?.s.kind;
    if (kind !== mover) mover = undefined;
    if (kind === "stair") stair = true;
    return n + p.at.length;
  }, 0);
  account(costs, mover, pairs);
  if (!charge(pairs)) return undefined;
  // `events` tallies its own steps; the charge above is what they may come to.
  meter.work -= pairs;
  const before = meter.work;
  const at = events(band.z0, band.z1, ctx, polys, plan.section, meter, crossings);
  const steps = meter.work - before;
  let reuse: Reuse | undefined;
  if (probe && at.length >= 2 && stair) {
    const pieces = at.length + 1;
    // The setup scan, grid and every stretch of the still solve. Skip even
    // the probe if saving all the stationary work would not pay for it.
    const price = tracks + ctx.faces.length + ctx.spans.length + plan.grid.length + ctx.stretches;
    if (price < pieces * ctx.stretches && probe(price)) {
      const saved = costs && {};
      const candidate = reuseOutside(plan, ctx, polys, price, saved);
      if (price < pieces * (ctx.stretches - candidate.perPiece)) {
        reuse = candidate;
        stationary = saved;
      }
    }
  }
  return { ctx, heights: [band.z0, ...at, band.z1], tracks, pairs, events: steps, reuse, stationary, mover };
}

/**
 * How many looks a footed view takes (`viewLooks`), counted before any band is worked out; past `limit`, more than
 * it, and the counting stops there: every step of its own is charged before it is taken, but for the work once a
 * solid in about its own size the module's head names (a foot's conditions and readings, the sorts, ranking).
 * `meter` tallies that work.
 *
 * First the footed solids' phases (`setupWork`), then the bands of prisms as `viewLooks` counts them, each band that
 * moves its still faces and cuts (`sizes`), and the walk through the bands (`walkWork`); then, band by band where
 * something moves, its corners placed and its phases read (`tracksIn`), and what `prepareBand` and `pieceLooks` say.
 */
export function footedLooks(
  solids: readonly Solid[],
  view: View,
  limit: number,
  meter: Meter = { work: 0 },
  costs?: ViewCosts,
  prepared?: PreparedView,
): number {
  // The count and the drawing are two passes. Bound BOTH by the price of the
  // original drawing. Only the count's unused allowance (e.g. stretches it
  // priced arithmetically but never visited) can fund another plan. A failed
  // proof spends real steps here, never an extra charge on the original drawing.
  let common = 0;
  const left = leftOutOf(solids, (n) => {
    common += n;
    if (common > limit) return false;
    meter.work += n;
    return true;
  });
  if (!left) return common;
  // Keep reservations independent of the observed Meter. For example the
  // event loop can visit fewer pairs than it reserved, never more.
  const preflight = { paid: common };
  const ordinary = countPlan(solids, view, left, common, limit, preflight, meter, false, costs, prepared);
  if (!left.hasStair) return ordinary;
  const cap = Math.min(ordinary, limit);
  if (preflight.paid >= cap) return ordinary;
  const trial: Meter = { work: meter.work, bands: meter.bands && [] };
  const advice = costs && {};
  const choice: PreparedView = {};
  const candidate = countPlan(solids, view, left, common, cap, preflight, trial, true, advice, choice);
  meter.work = trial.work;
  if (ordinary <= limit && candidate >= ordinary) return ordinary;
  if (trial.bands) meter.bands = trial.bands;
  if (prepared) prepared.draw = choice.draw;
  if (costs) {
    for (const key of Object.keys(costs) as Array<keyof ViewCosts>) delete costs[key];
    Object.assign(costs, advice);
  }
  return candidate;
}

function countPlan(
  solids: readonly Solid[],
  view: View,
  left: LeftOut,
  common: number,
  limit: number,
  preflight: { paid: number },
  meter: Meter,
  optimise: boolean,
  costs?: ViewCosts,
  prepared?: PreparedView,
): number {
  const counted = { n: common };
  const spend = (n: number): boolean => {
    if (preflight.paid + n > limit) return false;
    preflight.paid += n;
    meter.work += n;
    return true;
  };
  const charge = (n: number, work = n): boolean => {
    counted.n += n;
    if (counted.n > limit) return false;
    if (spend(work)) return true;
    // The preflight ran out first. Report its requested charge.
    counted.n = preflight.paid + work;
    return false;
  };
  const marks = optimise ? hideStairs(solids, view, left, charge) : [];
  if (!marks) return counted.n;
  const { out, crossed } = left;
  const kept = out.size === 0 ? solids : solids.filter((s) => !out.has(s));
  const setup = setupWork(kept, view);
  if (!charge(setup)) return counted.n;
  // `phasesOf` tallies its own steps; the charge above is what they may come to.
  meter.work -= setup;
  const plan = planOf(kept, view, meter, crossed, marks);
  const bands = Math.max(0, plan.zs.length - 1);
  const { statics, sizes } = staticsOf(plan, costs);
  let first = walkWork(plan);
  let stillPrice = 0;
  for (let k = 0; k < bands; k++) {
    if (plan.moves[k]) first += sizes[k] as number;
    else stillPrice += plan.grid.length + (statics[k] as number);
  }
  if (!charge(first + stillPrice, first)) return counted.n;
  // Leave the full walk reserved while recording the steps it actually takes.
  meter.work -= walkWork(plan);
  const bandAt = walk(plan, meter);
  const cached = new Set<number>();
  for (let k = 0; k < bands; k++) {
    if (!plan.moves[k]) continue;
    // Its phases read, and their corners placed at its foot and top, before either is done.
    if (!charge(plan.tracksIn[k] as number)) return counted.n;
    const band = bandAt(k);
    const ready = prepareBand(plan, band, charge, meter, costs, optimise ? spend : undefined);
    if (!ready) return counted.n;
    if (ready.reuse) {
      // The count paid for probing even a losing cache. Only a winning
      // band will do this work again when the drawing is made.
      if (!charge(ready.reuse.price, 0)) return counted.n;
      cached.add(k);
    }
    const { ctx, heights, tracks } = ready;
    // Every piece's section is placed, corner by corner, before the piece is counted.
    if (!charge((heights.length - 1) * tracks)) return counted.n;
    const still = ready.reuse?.perPiece ?? (statics[k] as number);
    const start = counted.n;
    let pieces = 0;
    for (let n = 0; n + 1 < heights.length; n++) {
      pieces++;
      counted.n += pieceLooks(plan, ctx, still, band.moving, heights[n] as number, heights[n + 1] as number);
      if (counted.n > limit) break;
    }
    if (ready.stationary) {
      for (const k of ["stair", "fence", "wall", "roof"] as const)
        account(costs, k, (ready.stationary[k] ?? 0) * pieces);
      account(costs, ready.mover, counted.n - start - still * pieces);
    }
    if (counted.n > limit) return counted.n;
    meter.bands?.push({
      z0: band.z0,
      pairs: ready.pairs,
      events: ready.events,
      counted: Math.max(counted.n, preflight.paid),
      work: meter.work,
    });
  }
  if (prepared) prepared.draw = () => drawPlan(plan, left.left, cached);
  return Math.max(counted.n, preflight.paid);
}

/** The envelope of a view in which some solids have a sloping foot. */
export function footedEnvelope(solids: readonly Solid[], view: View): RawEnvelope {
  const checked = leftOutOf(solids) as LeftOut;
  const marks = hideStairs(solids, view, checked, () => true);
  const { out, left, crossed } = checked;
  const plan = planOf(out.size === 0 ? solids : solids.filter((s) => !out.has(s)), view, undefined, crossed, marks);
  return drawPlan(plan, left);
}

/** Where a view's bands are written, low to high: one that stands still, or a piece of one that moves. */
export function bandWriter(plan: Plan): {
  bands: RawBand[];
  still: (z0: Um, z1: Um, pieces: Piece[]) => void;
  moving: (b: RawBand) => void;
} {
  const bands: RawBand[] = [];
  /** A band where nothing that shows moves, written as a band of prisms is: one with the last if they are alike. */
  const still = (z0: Um, z1: Um, pieces: Piece[]): void => {
    if (pieces.length === 0) return;
    const last = bands[bands.length - 1];
    const same =
      last !== undefined &&
      last.top === undefined &&
      last.z1 === z0 &&
      last.pieces.length === pieces.length &&
      last.pieces.every((p, n) => {
        const q = pieces[n] as Piece;
        return p.u0 === q.u0 && p.u1 === q.u1 && p.solid === q.solid && p.face === q.face;
      });
    if (same) last.z1 = z1;
    else bands.push({ z0, z1, pieces });
  };
  const moving = (b: RawBand): void => {
    // Where nothing with a foot shows and every piece is as it was at the band's foot, the band is the band of
    // prisms there would be, and is written as one.
    const top = b.top as Piece[];
    const hidden = b.pieces.every((p, n) => {
      const q = top[n] as Piece;
      const of = plan.all[p.solid]?.s;
      const still = of !== undefined && !leans(of);
      return still && p.u0 === q.u0 && p.u1 === q.u1 && p.solid === q.solid && p.face === q.face;
    });
    if (hidden) still(b.z0, b.z1, b.pieces);
    else bands.push(b);
  };
  return { bands, still, moving };
}

/** The guarded path uses exactly the winning plan. A direct, unguarded
 * envelope still checks each cache's price before using it. */
function drawPlan(plan: Plan, left: LeftOut["left"], cached?: Set<number>): RawEnvelope {
  const meter = { work: 0 };
  const bandAt = walk(plan, meter);
  const { bands, still, moving } = bandWriter(plan);
  for (let k = 0; k + 1 < plan.zs.length; k++) {
    const band = bandAt(k);
    if (!plan.moves[k]) {
      still(band.z0, band.z1, stillBand(plan, band));
      continue;
    }
    const probe = !cached || cached.has(k) ? () => true : undefined;
    const { ctx, heights, reuse } = prepareBand(plan, band, () => true, meter, undefined, probe) as NonNullable<
      ReturnType<typeof prepareBand>
    >;
    for (const b of movingBand(plan, band, ctx, heights, reuse)) moving(b);
  }
  return { solids: plan.all, bands, left };
}

/** The bands as data, a cell that moves with its top (`Cell.top`). */
export function footedBands(raw: RawEnvelope): Band[] {
  const cell = (p: Piece) => {
    const { s, cls } = raw.solids[p.solid] as { s: Solid; cls: SolidClass };
    return {
      u0: p.u0,
      u1: p.u1,
      cut: p.face === null,
      cls,
      key: s.key,
      d0: p.face ? depthAt(p.face, p.u0) : 0,
      d1: p.face ? depthAt(p.face, p.u1) : 0,
    };
  };
  return raw.bands.map(({ z0, z1, pieces, top }) => ({
    z0,
    z1,
    cells: pieces.map((p, n) => {
      const c = cell(p);
      if (!top) return c;
      const t = cell(top[n] as Piece);
      return { ...c, top: { u0: t.u0, u1: t.u1, d0: t.d0, d1: t.d1 } };
    }),
  }));
}
