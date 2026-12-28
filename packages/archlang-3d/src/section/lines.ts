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

/**
 * A horizontal (`z0 === z1`) or vertical (`u0 === u1`) line, its first end the lower in u and z. Where a sloping
 * foot moves a band (card DS15) a line may slope: its first end is then the lower in z.
 */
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

/** Only a sheet with the original plan can identify two facetings of one wall arc. */
export type SameArc = (raw: RawEnvelope, wall: Face, roof: Face) => boolean;

/** Every line of a view, in one total order: kind, class, then `z0`, `u0`, `z1`, `u1`. */
export function linesOf(raw: RawEnvelope, sameArc?: SameArc): ViewLine[] {
  if (raw.bands.some((b) => b.top)) return footedLines(raw, sameArc);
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
        if (l && p?.face && q?.face && sameArc?.(raw, p.face, q.face)) continue;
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

/** Two faces that are both soffit of one stair (`Foot.stair`): one surface, whatever they turn by. */
const oneSoffit = (f: Face, g: Face): boolean => f.soffit?.stair !== undefined && f.soffit.stair === g.soffit?.stair;

/** Two faces that are both the sloping top of one named plane (`Foot.stair` of a `Solid.head`, card RM9.452). */
const oneSlope = (f: Face, g: Face): boolean => f.slope?.of !== undefined && f.slope.of === g.slope?.of;

/**
 * Whether two cells are of one solid, or of solids whose feet name one stair. Only a foot names a stair: a solid
 * with no foot is of none, and two footed solids whose feet name none (`stair` undefined) are of two different
 * stairs. So every part of a stair carries a foot that names it, its landings a level one (`mesh/stair.ts`), or a
 * line would be drawn between a part and its stair's soffit. The plinth assumed under a stair has none, and there the
 * line is wanted.
 */
function oneStair(raw: RawEnvelope, p: Piece, q: Piece): boolean {
  if (p.solid === q.solid) return true;
  const [a, b] = [p, q].map((x) => (raw.solids[x.solid] as RawEnvelope["solids"][number]).s.foot?.stair);
  return a !== undefined && a === b;
}

/**
 * Where a soffit (`Face.soffit`) is one of two flush faces, they are one surface only within one stair (card
 * DS15): a soffit that slopes and a face that stands or lies level are two surfaces even in one plane, so
 * between a stair and anything that is not of it a line is drawn; within one stair the rules of one solid's
 * faces hold. `true`: draw the edge; `false`: leave it to those rules.
 *
 * A sloping top (`Face.slope`, card RM9.452) is one surface with the same plane alone, not with its own solid's upright
 * sides: a roof's eave, verge, ridge and hip are edges.
 */
function soffitEdge(raw: RawEnvelope, p: Piece, q: Piece, [f, g]: readonly [Face, Face]): boolean {
  if (f.slope || g.slope) return !oneSlope(f, g);
  return (f.soffit !== undefined || g.soffit !== undefined) && !oneStair(raw, p, q);
}

/** `between`, and a line where a soffit meets what is not of its stair (`soffitEdge`). */
function footedBetween(raw: RawEnvelope, p: Piece | undefined, q: Piece | undefined, a: Um, b: Um): Found | null {
  const l = between(raw, p, q, a, b);
  if (l || !p || !q || !p.face || !q.face || p.face === q.face) return l;
  if (!soffitEdge(raw, p, q, [p.face, q.face])) return null;
  const order = (x: Piece): number => SOLID_CLASSES.indexOf((raw.solids[x.solid] as { cls: SolidClass }).cls);
  const [f0, f1, g0, g1] = [depthAt(p.face, a), depthAt(p.face, b), depthAt(q.face, a), depthAt(q.face, b)];
  return {
    kind: "edge",
    cls: SOLID_CLASSES[Math.max(order(p), order(q))] as SolidClass,
    d0: Math.min(f0, g0),
    d1: Math.min(f1, g1),
  };
}

/**
 * The line between two neighbours of a band that a sloping foot moves (card DS15): `p` and `q` at its foot, where
 * their boundary is at `uB`; `P` and `Q`, the same cells, at its top, where it is at `uT`. In a band that stands
 * still `P` is `p`, `Q` is `q` and `uT` is `uB`, and this is `between` along one u.
 */
function side(
  raw: RawEnvelope,
  [p, q, uB]: [Piece | undefined, Piece | undefined, Um],
  [P, Q, uT]: [Piece | undefined, Piece | undefined, Um],
): Found | null {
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
  const [f, g, F, G] = [p?.face, q?.face, P?.face, Q?.face];
  if (!p || !q || !f || !g || !F || !G) {
    const [one, ONE] = p ? [p, P] : [q, Q];
    return one?.face && ONE?.face ? line("outline", order(one), depthAt(one.face, uB), depthAt(ONE.face, uT)) : null;
  }
  if (f === g) return null;
  const [f0, g0, f1, g1] = [depthAt(f, uB), depthAt(g, uB), depthAt(F, uT), depthAt(G, uT)];
  if (Math.abs(f0 - g0) <= FLUSH_UM && Math.abs(f1 - g1) <= FLUSH_UM) {
    const [fKey, gKey] = [p, q].map((x) => (raw.solids[x.solid] as RawEnvelope["solids"][number]).s.key);
    const tan = fKey === gKey ? SMOOTH_TAN : FLAT_TAN;
    const rules = !soffitEdge(raw, p, q, [f, g]);
    if (
      rules &&
      order(p) === order(q) &&
      (oneSoffit(f, g) || oneSlope(f, g) || (turnsLess(f, g, tan) && turnsLess(F, G, tan)))
    )
      return null;
    return line("edge", Math.max(order(p), order(q)), Math.min(f0, g0), Math.min(f1, g1));
  }
  return f0 + f1 <= g0 + g1 ? line("edge", order(p), f0, f1) : line("edge", order(q), g0, g1);
}

/** Within this (µm) of the line through its two outer ends, the point two lines share is on it: their ends are rounded. */
const ON_LINE_UM = 1;

/**
 * A level line this short (µm) where a band that moves meets another is no line: a split height is a whole
 * micrometre, half a micrometre off at most, and a boundary that runs nearly level moves several micrometres
 * along the view in that half (a fan's cut in `haus_winders` runs 9.4 µm along a micrometre up, and left one
 * 4 µm long). 0.2 µm at 1:50.
 */
const JOG_UM = 10;
/**
 * The same where a roof plane is drawn in pieces, for a level line and for a sloping one no higher than a jog: a plane
 * that falls 3 degrees goes 19 µm along the view while it rises one, in a band whose neighbours do not have that
 * boundary (card RM9.608). It was a dot. 2 µm at 1:50.
 */
const DOT_UM = 100;
/**
 * After joining the sloping pieces, drop a run on a pieced view if it rises at most 2 µm and spans at most
 * 1000 µm along the view (0.02 mm at 1:50). At a fall of 0.2 degrees one micrometre of height spans 286 µm
 * along the view (card RM9.666). A real eave that runs nearly level is metres long.
 */
const FLAT_UM = 2;
const FLAT_DOT_UM = 1000;

/**
 * Reads how much of `[a, b]` a slit's closing passed over at a height (`RawBand.shut`): the cells of the band start there
 * where the next band's do not, so that much of a line between the two is the closing. Under about 1.1 degrees it is
 * more than `DOT_UM` (card RM9.623). The stretches stand along the view, none over another, and are asked for in that
 * order, so all the askings of a height together pass over `shut` once.
 */
function shutAlong(shut: ReadonlyArray<readonly [Um, Um]> = []): (a: Um, b: Um) => Um {
  let i = 0;
  return (a, b) => {
    while (i < shut.length && shut[i]![1] <= a) i++;
    let n = 0;
    for (let k = i; k < shut.length && shut[k]![0] < b; k++) {
      n += Math.max(0, Math.min(b, shut[k]![1]) - Math.max(a, shut[k]![0]));
      // The last one read may run on into the next stretch asked for.
      i = k;
    }
    return n;
  };
}

/**
 * Every line of a view in which a sloping foot moves some bands (card DS15), in `linesOf`'s order. As `linesOf`,
 * and: the boundary between two neighbours runs from where it is at a band's foot to where it is at its top, so
 * it may slope; a band's top is where the next band's level lines are read from; and sloping lines that run on
 * in one straight line, at one depth, as one kind and class, are one.
 */
export function footedLines(raw: RawEnvelope, sameArc?: SameArc): ViewLine[] {
  const level: ViewLine[] = [];
  const upright: ViewLine[] = [];
  const sloped: ViewLine[] = [];
  // A roof plane is drawn in pieces (card RM9.452): one's line can end a few micrometres along the view from where the
  // next one's starts, by a jog that is no line (`JOG_UM`), and a band a few micrometres high, between two that a
  // sloping line runs through, can have it upright.
  const pieced = raw.solids.some(({ s }) => s.head);
  /** How long a level jog can be. */
  const short = pieced ? DOT_UM : JOG_UM;
  for (const { z0, z1, pieces, top } of raw.bands) {
    const hi = top ?? pieces;
    for (let i = 0; i <= pieces.length; i++) {
      const [p, q, P, Q] = [pieces[i - 1], pieces[i], hi[i - 1], hi[i]];
      const add = (
        foot: [Piece | undefined, Piece | undefined, Um],
        head: [Piece | undefined, Piece | undefined, Um],
      ) => {
        const l = side(raw, foot, head);
        if (!l) return;
        const [uB, uT] = [foot[2], head[2]];
        const stands = uB === uT && !(pieced && top && z1 - z0 <= JOG_UM);
        (stands ? upright : sloped).push({ ...l, near: Math.min(l.d0, l.d1), u0: uB, z0, u1: uT, z1 });
      };
      if (p && q && P && Q && p.u1 === q.u0 && P.u1 === Q.u0) add([p, q, q.u0], [P, Q, Q.u0]);
      else {
        if (p && P) add([p, undefined, p.u1], [P, undefined, P.u1]);
        if (q && Q) add([undefined, q, q.u0], [undefined, Q, Q.u0]);
      }
    }
  }
  const across = (below: RawBand | undefined, above: RawBand | undefined, z: Um): void => {
    const [lo, hi] = [below?.top ?? below?.pieces ?? [], above?.pieces ?? []];
    const us = [...new Set([...lo, ...hi].flatMap((p) => [p.u0, p.u1]))].sort((x, y) => x - y);
    const moves = below?.top !== undefined || above?.top !== undefined;
    const here: ViewLine[] = [];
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
        const l = footedBetween(raw, p, q, from, to);
        if (l && p?.face && q?.face && sameArc?.(raw, p.face, q.face)) continue;
        if (l) here.push({ ...l, near: Math.min(l.d0, l.d1), u0: from, z0: z, u1: to, z1: z });
      }
    }
    // A jog where a band that moves meets another is where one boundary, read at both, rounds apart: no line. What the
    // closing of a slit moved it by is no part of its length. It is dropped only where it stands alone: one that a line
    // of its kind runs on into, at either end, is a piece of that line, and taking it out would cut a slice out of the
    // line. Two that touch are one, if as short.
    const runsOn = (m: ViewLine, l: ViewLine): boolean =>
      m.kind === l.kind && m.cls === l.cls && m.u1 === l.u0 && Math.abs(m.d1 - l.d0) <= FLUSH_UM;
    const [shutBelow, shutAbove] = [shutAlong(below?.shut?.top), shutAlong(above?.shut?.foot)];
    for (let n = 0; n < here.length; ) {
      let end = n + 1;
      while (end < here.length && runsOn(here[end - 1] as ViewLine, here[end] as ViewLine)) end++;
      const run = here.slice(n, end);
      const [from, to] = [(run[0] as ViewLine).u0, (run[run.length - 1] as ViewLine).u1];
      const closed = (): Um => Math.max(shutBelow(from, to), shutAbove(from, to));
      if (!moves || (to - from > short && to - from - closed() > short)) for (const l of run) level.push(l);
      n = end;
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
  // A sloping line runs on into the one that starts where it ends, if the point they share is on the line they make.
  sloped.sort((a, b) => a.z0 - b.z0 || a.u0 - b.u0 || what(a, b) || a.z1 - b.z1 || a.u1 - b.u1);
  // Where a roof plane is drawn in pieces, the nearest end within a jog is taken.
  const [reach, off1] = pieced ? [JOG_UM, JOG_UM] : [0, ON_LINE_UM];
  const open = new Map<string, ViewLine[]>();
  const slopes: ViewLine[] = [];
  const at = (l: ViewLine, z: Um): string => `${l.kind} ${l.cls} ${z}`;
  const close = (m: ViewLine): void => {
    const those = open.get(at(m, m.z1)) as ViewLine[];
    those.splice(those.indexOf(m), 1);
  };
  const leave = (m: ViewLine): void => {
    const those = open.get(at(m, m.z1));
    if (!those) open.set(at(m, m.z1), [m]);
    // Of two that end at one point the later goes on.
    else {
      const same = pieced ? -1 : those.findIndex((x) => x.u1 === m.u1);
      if (same >= 0) those.splice(same, 1);
      those.push(m);
    }
  };
  // Both lean one way; which way one no longer than a jog leans is its rounding.
  const oneWay = (a: ViewLine, b: ViewLine): boolean => {
    const [along, on] = [a.u1 - a.u0, b.u1 - b.u0];
    return along * on >= 0 || Math.min(Math.abs(along), Math.abs(on)) <= JOG_UM;
  };
  for (const l of sloped) {
    let m: ViewLine | undefined;
    // A band a micrometre or two high can hide the line that runs through it: the one below that band goes on.
    const ends = [0, ...(pieced ? [1, 2] : [])].flatMap((under) => open.get(at(l, l.z0 - under)) ?? []);
    for (const x of ends)
      if (
        Math.abs(x.u1 - l.u0) <= reach &&
        (!pieced || (oneWay(x, l) && Math.abs(x.d1 - l.d0) <= FLUSH_UM)) &&
        (!m || Math.abs(x.u1 - l.u0) < Math.abs(m.u1 - l.u0))
      )
        m = x;
    const [su, sz, eu, ez] = m ? [m.u0 - l.u0, m.z0 - l.z0, l.u1 - l.u0, l.z1 - l.z0] : [0, 0, 0, 0];
    // The shared point is l's first end: its distance from the line from m's first end to l's last.
    const off = m ? Math.abs(su * ez - sz * eu) / Math.sqrt((eu - su) ** 2 + (ez - sz) ** 2) : 0;
    if (m && Math.abs(m.d1 - l.d0) <= FLUSH_UM && off <= off1) {
      close(m);
      [m.u1, m.z1, m.d1, m.near] = [l.u1, l.z1, l.d1, Math.min(m.near, l.near)];
      leave(m);
    } else {
      const n = { ...l };
      slopes.push(n);
      leave(n);
    }
  }
  // Short runs with equal end coordinates along the view go back to the uprights. Test the rest by horizontal span.
  const kept = slopes.filter((l) => {
    if (!pieced || l.z1 - l.z0 > JOG_UM) return true;
    if (l.u0 === l.u1) upright.push(l);
    return l.u0 !== l.u1 && Math.abs(l.u1 - l.u0) > (l.z1 - l.z0 <= FLAT_UM ? FLAT_DOT_UM : DOT_UM);
  });
  upright.sort((a, b) => a.u0 - b.u0 || what(a, b) || a.z0 - b.z0);
  // One left alone that is no higher than a jog is a dot too.
  const stands = joined(upright).filter((l) => !pieced || l.z1 - l.z0 > JOG_UM);
  return [...joined(level), ...stands, ...kept].sort(
    (a, b) => what(a, b) || a.z0 - b.z0 || a.u0 - b.u0 || a.z1 - b.z1 || a.u1 - b.u1,
  );
}
