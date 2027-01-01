/**
 * Where a wall dormer of the main roof ends under, crosses or stands in the part of that roof a wing takes away
 * (card RM9.461): three planes over one floor, and the highest of them is the roof. {@link dormersAtWings} works out,
 * for one face of the main roof, what each of the three keeps. Pure geometry: `./roof-valleys.ts` finds the
 * meetings, names the lines and puts the pieces back in the roofs.
 *
 * The frame. `v` runs in from the face's eaves and `u` along them. A dormer stands on a wall along that eave, so
 * its sides are lines of one `u`, its plane is level along `u`, and so is the main one. Between two neighbouring
 * {@link breaks} the planes that show, from the eaves in, are the same ones in the same order; each boundary between
 * two of them is one straight line there.
 */

import type { Point } from "../ast.js";
import type { RRoofDormer, RRoofSurface } from "../ir.js";
import { faceOrder } from "../elements/roof-edges.js";
import { effectiveVertices, polygonSignedArea2 } from "../geometry/polygon.js";
import { planeOf, zAt } from "../geometry/roof-plane.js";
import { atDblDig } from "../num-format.js";
import { charge } from "./ring-charge.js";
import { pushAll } from "../many.js";

type Plane = NonNullable<ReturnType<typeof planeOf>>;

/** Float noise on a coordinate or a height, mm. */
const NOISE = 1e-6;

/** A wing's end as it meets the main face with no dormer there: one stretch of its valley per face of the wing. */
export interface WingEnd {
  faces: { plane: Plane; to: readonly [Point, Point] }[];
}

/** One line the wing's surface ends in, the wing on one side of it and `other` on the other. */
export interface EndLine {
  line: [Point, Point];
  wing: Plane;
  other: Plane;
  /** The way from the wing to the other across it: an axis unit. */
  to: Point;
  /** The two have the same height along it. */
  level: boolean;
}

/** What {@link dormersAtWings} gives one wing's end. */
export interface CutEnd {
  /** For each of its faces, the line it ends in, from the lesser `u`, instead of one stretch of valley. */
  ends: Point[][];
  /** What comes out of the dormer again further in: a wing that rises more steeply than the dormer. */
  beyond: { face: number; ring: Point[] }[];
  lines: EndLine[];
}

/** What {@link dormersAtWings} gives one face of the main roof. */
export interface CutFace {
  /** What it loses, each part from its eaves in and back out to them. */
  notches: Point[][];
  /** Each dormer's roof where nothing stands above it, in pieces; its own plane when no wing reaches it. */
  dormers: Map<RRoofDormer, RRoofSurface[]>;
  wings: CutEnd[];
}

/** A boundary over one stretch: its `v` at the two ends. */
type Edge = [number, number];

/** One stretch of `u` over which nothing changes. */
interface Stretch {
  u: Edge;
  wing?: { end: number; face: number };
  dormer?: RRoofDormer;
  /** The wing shows from the eaves, and beyond them, to here; and again in `beyond`. */
  reach?: Edge;
  /** What the wing ends against at {@link reach}. */
  against?: "main" | "dormer" | "eaves";
  beyond?: [Edge, Edge];
  /** The dormer shows between these two. */
  shed?: [Edge, Edge];
  /** The main plane shows from here in. */
  main: Edge;
}

const pairs = <T>(xs: readonly T[]): [T, T][] => xs.slice(1).map((x, i) => [xs[i]!, x]);
const mid = ([a, b]: Edge): number => (a + b) / 2;

/**
 * One face of the main roof, `plane`, rising along the axis unit `e` from its eaves at `near`, with the wall `dormers`
 * on it (at least one) and the `wings` that run into it. Charged for every stretch looked up among them.
 */
export function dormersAtWings(
  plane: Plane,
  e: Point,
  near: number,
  dormers: readonly RRoofDormer[],
  wings: readonly WingEnd[],
): CutFace {
  const a = { x: -e.y || 0, y: e.x || 0 };
  const U = (p: Point): number => p.x * a.x + p.y * a.y;
  const V = (p: Point): number => p.x * e.x + p.y * e.y;
  const at = (u: number, v: number): Point => ({ x: u * a.x + v * e.x || 0, y: u * a.y + v * e.y || 0 });
  /** A plane as `c + u · gu + v · gv`. */
  const flat = (p: Plane) => ({ c: zAt(p, { x: 0, y: 0 }), gu: p.gx * a.x + p.gy * a.y, gv: p.gx * e.x + p.gy * e.y });

  const sheds = dormers.map((d) => {
    const s = d.surfaces[0]!;
    const us = d.valley.map(U).sort((p, q) => p - q) as Edge;
    return { d, us, foot: V(d.valley[0]), plane: planeOf(s)!, ...flat(planeOf(s)!) };
  });
  const faces = wings.flatMap((w, end) =>
    w.faces.map((f, face) => {
      const to = [...f.to].sort((p, q) => U(p) - U(q));
      return { end, face, plane: f.plane, us: to.map(U) as Edge, vs: to.map(V) as Edge, ...flat(f.plane) };
    }),
  );
  charge(8 * (sheds.length + 1) * (faces.length + 1));

  /** Where the wing's plane and the dormer's are level, as a line in `u`: `v = k + m · u`. */
  const crossing = (w: (typeof faces)[number], d: (typeof sheds)[number]) => {
    const by = d.gv - w.gv;
    return Math.abs(by) <= 1e-9 ? undefined : { k: (w.c - d.c) / by, m: (w.gu - d.gu) / by };
  };
  /** Where the wing's valley with the main roof would be. */
  const valley = (w: (typeof faces)[number], u: number): number =>
    u === w.us[0]
      ? w.vs[0]
      : u === w.us[1]
        ? w.vs[1]
        : w.vs[0] + ((w.vs[1] - w.vs[0]) * (u - w.us[0])) / (w.us[1] - w.us[0]);

  const cuts = [...sheds.flatMap((d) => d.us), ...faces.flatMap((w) => w.us)];
  for (const w of faces)
    for (const d of sheds) {
      const [lo, hi] = [Math.max(w.us[0], d.us[0]), Math.min(w.us[1], d.us[1])];
      if (hi - lo <= NOISE) continue;
      const x = crossing(w, d);
      const inner = [
        ...(x && Math.abs(x.m) > 1e-9 ? [(near - x.k) / x.m] : []),
        ...(Math.abs(w.vs[1] - w.vs[0]) > NOISE
          ? [w.us[0] + ((d.foot - w.vs[0]) * (w.us[1] - w.us[0])) / (w.vs[1] - w.vs[0])]
          : []),
      ];
      pushAll(cuts, inner.filter((u) => u - lo > NOISE && hi - u > NOISE).map(atDblDig));
    }
  cuts.sort((p, q) => p - q);
  const breaks = cuts.filter((u, i) => i === 0 || u - cuts[i - 1]! > NOISE);
  charge(16 * breaks.length * (sheds.length + faces.length));

  const stretches = pairs(breaks).flatMap((u): Stretch[] => {
    const m = mid(u);
    const w = faces.find((f) => f.us[0] < m && m < f.us[1]);
    const d = sheds.find((s) => s.us[0] < m && m < s.us[1]);
    const over = (f: (x: number) => number): Edge => [f(u[0]), f(u[1])];
    if (!w)
      return d
        ? [
            {
              u,
              dormer: d.d,
              shed: [
                [near, near],
                [d.foot, d.foot],
              ],
              main: [d.foot, d.foot],
            },
          ]
        : [];
    const wing = { end: w.end, face: w.face };
    const to = over((x) => valley(w, x));
    if (!d) return [{ u, wing, reach: to, against: "main", main: to }];
    // A corner where all three meet is one number.
    const snap = (v: number): number =>
      Math.abs(v - near) <= NOISE ? near : Math.abs(v - d.foot) <= NOISE ? d.foot : atDblDig(v);
    const own = to.map(snap) as Edge;
    const foot: Edge = [d.foot, d.foot];
    const eaves: Edge = [near, near];
    const both = { u, wing, dormer: d.d };
    const x = crossing(w, d);
    const level = x && over((t) => snap(x.k + x.m * t));
    // Side by side with no crossing, one of them is the higher all along.
    const wingFirst = x ? d.gv > w.gv : w.c + w.gu * m > d.c + d.gu * m;
    if (wingFirst) {
      if (!level || mid(own) >= d.foot) return [{ ...both, reach: own, against: "main", main: own }];
      return mid(level) > near
        ? [{ ...both, reach: level, against: "dormer", shed: [level, foot], main: foot }]
        : [{ ...both, reach: eaves, against: "eaves", shed: [eaves, foot], main: foot }];
    }
    if (!level || mid(level) >= d.foot)
      return [{ ...both, reach: eaves, against: "eaves", shed: [eaves, foot], main: foot }];
    return mid(level) <= near
      ? [{ ...both, reach: own, against: "main", main: own }]
      : [{ ...both, reach: eaves, against: "eaves", shed: [eaves, level], beyond: [level, own], main: own }];
  });

  /** The outline of what lies between two boundaries over stretches side by side: out along `lo`, back along `hi`. */
  const outline = (run: readonly { u: Edge; lo: Edge; hi: Edge }[]): Point[] => [
    ...run.flatMap(({ u, lo }) => [at(u[0], lo[0]), at(u[1], lo[1])]),
    ...[...run].reverse().flatMap(({ u, hi }) => [at(u[1], hi[1]), at(u[0], hi[0])]),
  ];
  /** Neighbours in one run while they share more than a corner of the line between them. */
  const runs = <T extends { u: Edge; lo: Edge; hi: Edge }>(xs: readonly T[], one: (p: T, q: T) => boolean): T[][] => {
    const out: T[][] = [];
    for (const x of xs) {
      const last = out.at(-1)?.at(-1);
      const joins =
        last &&
        last.u[1] === x.u[0] &&
        one(last, x) &&
        Math.min(last.hi[1], x.hi[0]) - Math.max(last.lo[1], x.lo[0]) > NOISE;
      if (joins) out.at(-1)!.push(x);
      else out.push([x]);
    }
    return out;
  };
  const clean = (ring: Point[]): Point[] | undefined => {
    const v = effectiveVertices(ring.filter((p, i) => !near2(p, ring[(i + 1) % ring.length]!)));
    return v.length >= 3 && Math.abs(polygonSignedArea2(v)) > NOISE ? faceOrder(v).map((i) => v[i]!) : undefined;
  };

  const notches = runs(
    stretches.map((s) => ({ u: s.u, lo: [near, near] as Edge, hi: s.main })),
    () => true,
  ).map((run) => {
    const [first, last] = [run[0]!, run[run.length - 1]!];
    return line([
      at(first.u[0], near),
      ...run.flatMap(({ u, hi }) => [at(u[0], hi[0]), at(u[1], hi[1])]),
      at(last.u[1], near),
    ]);
  });

  const pieces = new Map<RRoofDormer, RRoofSurface[]>();
  for (const { d, plane: own } of sheds) {
    const s = d.surfaces[0]!;
    const mine = stretches.filter((x) => x.dormer === d);
    if (mine.every((x) => !x.wing)) {
      pieces.set(d, [s]);
      continue;
    }
    const shown = mine.flatMap((x) => (x.shed ? [{ u: x.u, lo: x.shed[0], hi: x.shed[1] }] : []));
    pieces.set(
      d,
      runs(shown, () => true).flatMap((run) => {
        const ring = clean(outline(run));
        return ring ? [{ ...s, ring, z: ring.map((p) => atDblDig(zAt(own, p))) }] : [];
      }),
    );
  }

  /** What shows over the main roof and its dormers on one side of a line of one `u`, from the eaves in. */
  const beside = (s: Stretch | undefined, k: 0 | 1): { lo: number; hi: number; plane: Plane }[] => [
    ...(s?.shed ? [{ lo: s.shed[0][k], hi: s.shed[1][k], plane: sheds.find((x) => x.d === s.dormer)!.plane }] : []),
    { lo: s ? s.main[k] : near, hi: Number.POSITIVE_INFINITY, plane },
  ];
  const shows = (s: Stretch | undefined, k: 0 | 1): { lo: number; hi: number }[] =>
    s?.wing ? [{ lo: near, hi: s.reach![k] }, ...(s.beyond ? [{ lo: s.beyond[0][k], hi: s.beyond[1][k] }] : [])] : [];

  const ended = wings.map((w, end): CutEnd => {
    const mine = stretches.filter((s) => s.wing?.end === end);
    const lines: EndLine[] = [];
    const add = (p: Point, q: Point, to: Point, wing: Plane, other: Plane, level: boolean): void => {
      if (near2(p, q)) return;
      // Two that cross on a side line stand one above the other the one way before it and the other way after.
      const [f, g] = [p, q].map((c) => zAt(wing, c) - zAt(other, c)) as Edge;
      if (!level && Math.min(f, g) < -NOISE && Math.max(f, g) > NOISE) {
        const t = f / (f - g);
        const c = { x: atDblDig(p.x + (q.x - p.x) * t), y: atDblDig(p.y + (q.y - p.y) * t) };
        lines.push({ line: [p, c], to, wing, other, level }, { line: [c, q], to, wing, other, level });
        return;
      }
      // A break where nothing changes for these two, a dormer they both cover, is no corner of theirs.
      const last = lines.filter((x) => x.to === to && x.level === level).at(-1);
      const one = last && last.wing === wing && last.other === other && near2(last.line[1], p);
      const whole = one ? line([...last.line, q]) : [];
      if (whole.length === 2) last!.line = [whole[0]!, whole[1]!];
      else lines.push({ line: [p, q], to, wing, other, level });
    };
    const back = { x: -e.x || 0, y: -e.y || 0 };
    for (const s of mine) {
      const own = w.faces[s.wing!.face]!.plane;
      const shed = sheds.find((x) => x.d === s.dormer)?.plane;
      const [l, r] = [at(s.u[0], s.reach![0]), at(s.u[1], s.reach![1])];
      add(l, r, e, own, s.against === "main" ? plane : shed!, s.against !== "eaves");
      if (s.beyond)
        for (const [edge, to, other] of [
          [s.beyond[0], back, shed!],
          [s.beyond[1], e, plane],
        ] as const)
          add(at(s.u[0], edge[0]), at(s.u[1], edge[1]), to, own, other, true);
    }
    // Upright lines: the wing's own sides, and a dormer's where it stands in the strip.
    for (const u of new Set(mine.flatMap((s) => s.u))) {
      const [before, after] = [stretches.find((s) => s.u[1] === u), stretches.find((s) => s.u[0] === u)];
      for (const [own, k, next, j] of [
        [before, 1, after, 0],
        [after, 0, before, 1],
      ] as const) {
        const to = k === 1 ? a : { x: -a.x || 0, y: -a.y || 0 };
        if (own?.wing?.end !== end) continue;
        const wing = w.faces[own.wing.face]!.plane;
        const theirs = shows(next, j);
        for (const x of shows(own, k))
          for (const y of beside(next, j)) {
            // Not where the wing runs on past the line.
            let open: Edge[] = [[Math.max(x.lo, y.lo), Math.min(x.hi, y.hi)]];
            for (const t of theirs)
              open = open.flatMap(([lo, hi]): Edge[] => [
                [lo, Math.min(hi, t.lo)],
                [Math.max(lo, t.hi), hi],
              ]);
            for (const [lo, hi] of open) if (hi - lo > NOISE) add(at(u, lo), at(u, hi), to, wing, y.plane, false);
          }
      }
    }
    return {
      ends: w.faces.map((_, face) =>
        line(
          mine.filter((s) => s.wing!.face === face).flatMap((s) => [at(s.u[0], s.reach![0]), at(s.u[1], s.reach![1])]),
        ),
      ),
      beyond: mine.flatMap((s) => {
        const ring = s.beyond && clean(outline([{ u: s.u, lo: s.beyond[0], hi: s.beyond[1] }]));
        return ring ? [{ face: s.wing!.face, ring }] : [];
      }),
      lines,
    };
  });
  return { notches, dormers: pieces, wings: ended };
}

/** `points` with each corner of the line once: no point repeated, none in the middle of a straight run. */
function line(points: readonly Point[]): Point[] {
  const out: Point[] = [];
  for (const p of points) {
    if (out.length > 0 && near2(p, out[out.length - 1]!)) continue;
    const [a, b] = out.slice(-2);
    if (a && b) {
      const [d, f] = [
        { x: b.x - a.x, y: b.y - a.y },
        { x: p.x - b.x, y: p.y - b.y },
      ];
      const off = Math.abs(d.x * f.y - d.y * f.x) / Math.hypot(d.x, d.y);
      if (off <= NOISE && d.x * f.x + d.y * f.y > 0) out.pop();
    }
    out.push(p);
  }
  return out;
}

const near2 = (p: Point, q: Point): boolean => Math.abs(p.x - q.x) <= NOISE && Math.abs(p.y - q.y) <= NOISE;
