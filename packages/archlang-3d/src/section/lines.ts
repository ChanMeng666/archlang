/**
 * A band envelope's lines (card DS13): one wherever two neighbouring cells differ, left and right of
 * each other in a band or above each other in two. Two solids of one class that meet flush draw no line
 * between them, so a wall and the sill under its window, or a wall and the slab edge in its plane, read
 * as one surface; nor do the facets of one curved wall.
 */
import type { Um } from "../scene3d/types.js";
import {
  crossing,
  depthAt,
  type Face,
  type Piece,
  type RawBand,
  type RawEnvelope,
  SOLID_CLASSES,
  type SolidClass,
} from "./envelope.js";

/**
 * `cut`: the edge of what the plane cuts. `outline`: what is seen against nothing. `edge`: a step in depth, a
 * corner, or a change of class in one surface.
 */
export type LineKind = "cut" | "outline" | "edge";
export const LINE_KINDS: readonly LineKind[] = ["cut", "outline", "edge"];

/** A horizontal (`z0 === z1`) or vertical (`u0 === u1`) line, its first end the lower in u and z. */
export interface ViewLine {
  kind: LineKind;
  /** The class of the solid whose edge it is: the cut one, else the nearer. */
  cls: SolidClass;
  u0: Um;
  z0: Um;
  u1: Um;
  z1: Um;
  /** That solid's depth at each end; 0 on a `cut` line. */
  d0: Um;
  d1: Um;
  /** Its least depth along the whole line: a curved wall's nearest point is at neither end. */
  near: Um;
}

/** Two depths this near (µm) are one surface: each face's ends are rounded, so it can stand this far off its own line. */
export const FLUSH_UM = 100;
/** The facets of one solid that turn less than this are one curved surface (degrees; ledgered). */
export const SMOOTH_DEG = 12;
/** tan of {@link SMOOTH_DEG}, written out: `Math.tan` may differ between engines. */
const SMOOTH_TAN = 0.2125565616700221;
/** Two faces of different solids are in one plane when they turn less than this (the tangent, about half a degree). */
const FLAT_TAN = 0.01;

/** Whether `f` and `g`, which meet, turn by less than the angle whose tangent is `tan`. */
function turnsLess(f: Face, g: Face, tan: number): boolean {
  const [fu, fd] = [f.b[0] - f.a[0], f.b[1] - f.a[1]];
  const [gu, gd] = [g.b[0] - g.a[0], g.b[1] - g.a[1]];
  const dot = fu * gu + fd * gd;
  const cross = fu * gd - fd * gu;
  return dot > 0 && (cross < 0 ? -cross : cross) <= tan * dot;
}

type Found = Pick<ViewLine, "kind" | "cls" | "d0" | "d1">;

/** The line between two neighbours along `[a, b]` (one u for an upright one), `null` where there is none. */
function between(raw: RawEnvelope, p: Piece | undefined, q: Piece | undefined, a: Um, b: Um): Found | null {
  const order = (x: Piece): number => SOLID_CLASSES.indexOf((raw.solids[x.solid] as { cls: SolidClass }).cls);
  const line = (kind: LineKind, cls: number, d0: Um, d1: Um): Found => ({
    kind,
    cls: SOLID_CLASSES[cls] as SolidClass,
    d0,
    d1,
  });
  const [pCut, qCut] = [p?.face === null, q?.face === null];
  if (p && q && pCut && qCut) return order(p) === order(q) ? null : line("cut", Math.min(order(p), order(q)), 0, 0);
  if (p && pCut) return line("cut", order(p), 0, 0);
  if (q && qCut) return line("cut", order(q), 0, 0);
  const [f, g] = [p?.face, q?.face];
  if (!p || !q || !f || !g) {
    const one = p ?? q;
    return one?.face ? line("outline", order(one), depthAt(one.face, a), depthAt(one.face, b)) : null;
  }
  if (f === g) return null;
  const [f0, f1, g0, g1] = [depthAt(f, a), depthAt(f, b), depthAt(g, a), depthAt(g, b)];
  if (Math.abs(f0 - g0) <= FLUSH_UM && Math.abs(f1 - g1) <= FLUSH_UM) {
    const [fKey, gKey] = [p, q].map((x) => (raw.solids[x.solid] as RawEnvelope["solids"][number]).s.key);
    if (order(p) === order(q) && (a < b || turnsLess(f, g, fKey === gKey ? SMOOTH_TAN : FLAT_TAN))) return null;
    // In one surface the line is the lesser one's: a door's casing in the wall, not the wall round it.
    return line("edge", Math.max(order(p), order(q)), Math.min(f0, g0), Math.min(f1, g1));
  }
  return f0 + f1 <= g0 + g1 ? line("edge", order(p), f0, f1) : line("edge", order(q), g0, g1);
}

/**
 * Where along `[a, b]` the nearer of the faces of two bands changes, `null` where one is nearer (or the two
 * are flush) from end to end. The envelope splits a band's cells at its own crossings, not at these.
 */
function turnover(p: Piece | undefined, q: Piece | undefined, a: Um, b: Um): Um | null {
  const [f, g] = [p?.face, q?.face];
  if (!f || !g || f === g) return null;
  const [at, to] = [depthAt(f, a) - depthAt(g, a), depthAt(f, b) - depthAt(g, b)];
  if (Math.abs(at) <= FLUSH_UM || Math.abs(to) <= FLUSH_UM || at > 0 === to > 0) return null;
  const u = crossing(f, g);
  return u > a && u < b ? u : null;
}

/** Every line of a view, in one total order: kind, class, then `z0`, `u0`, `z1`, `u1`. */
export function linesOf(raw: RawEnvelope): ViewLine[] {
  const level: ViewLine[] = [];
  const upright: ViewLine[] = [];
  for (const { z0, z1, pieces } of raw.bands) {
    for (let i = 0; i <= pieces.length; i++) {
      const [p, q] = [pieces[i - 1], pieces[i]];
      const add = (left: Piece | undefined, right: Piece | undefined, u: Um): void => {
        const l = between(raw, left, right, u, u);
        if (l) upright.push({ ...l, near: l.d0, u0: u, z0, u1: u, z1 });
      };
      if (p && q && p.u1 === q.u0) add(p, q, q.u0);
      else {
        if (p) add(p, undefined, p.u1);
        if (q) add(undefined, q, q.u0);
      }
    }
  }
  const across = (below: RawBand | undefined, above: RawBand | undefined, z: Um): void => {
    const [lo, hi] = [below?.pieces ?? [], above?.pieces ?? []];
    const us = [...new Set([...lo, ...hi].flatMap((p) => [p.u0, p.u1]))].sort((x, y) => x - y);
    let [i, j] = [0, 0];
    for (let k = 0; k + 1 < us.length; k++) {
      const [a, b] = [us[k] as number, us[k + 1] as number];
      while (i < lo.length && (lo[i] as Piece).u1 <= a) i++;
      while (j < hi.length && (hi[j] as Piece).u1 <= a) j++;
      const [under, over] = [lo[i], hi[j]];
      const [p, q] = [under && under.u0 <= a ? under : undefined, over && over.u0 <= a ? over : undefined];
      const turn = turnover(p, q, a, b);
      for (const [from, to] of turn === null
        ? [[a, b] as const]
        : ([
            [a, turn],
            [turn, b],
          ] as const)) {
        const l = between(raw, p, q, from, to);
        // A face is straight, so its least depth over the stretch is at an end.
        if (l) level.push({ ...l, near: Math.min(l.d0, l.d1), u0: from, z0: z, u1: to, z1: z });
      }
    }
  };
  raw.bands.forEach((b, k) => {
    const under = raw.bands[k - 1];
    if (under && under.z1 === b.z0) across(under, b, b.z0);
    else across(undefined, b, b.z0);
    const next = raw.bands[k + 1];
    if (!next || next.z0 !== b.z1) across(b, undefined, b.z1);
  });
  const what = (a: ViewLine, b: ViewLine): number =>
    LINE_KINDS.indexOf(a.kind) - LINE_KINDS.indexOf(b.kind) ||
    SOLID_CLASSES.indexOf(a.cls) - SOLID_CLASSES.indexOf(b.cls);
  level.sort((a, b) => a.z0 - b.z0 || what(a, b) || a.u0 - b.u0);
  upright.sort((a, b) => a.u0 - b.u0 || what(a, b) || a.z0 - b.z0);
  /** Joins each line to the one before it where they run on, at one depth, as one kind and class. */
  const joined = (lines: readonly ViewLine[]): ViewLine[] => {
    const out: ViewLine[] = [];
    for (const l of lines) {
      const m = out[out.length - 1];
      const runsOn =
        m !== undefined &&
        what(m, l) === 0 &&
        m.u1 === l.u0 &&
        m.z1 === l.z0 &&
        (m.u0 === m.u1) === (l.u0 === l.u1) &&
        Math.abs(m.d1 - l.d0) <= FLUSH_UM;
      if (runsOn) [m.u1, m.z1, m.d1, m.near] = [l.u1, l.z1, l.d1, Math.min(m.near, l.near)];
      else out.push({ ...l });
    }
    return out;
  };
  return [...joined(level), ...joined(upright)].sort(
    (a, b) => what(a, b) || a.z0 - b.z0 || a.u0 - b.u0 || a.z1 - b.z1 || a.u1 - b.u1,
  );
}
