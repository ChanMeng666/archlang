/**
 * The band envelope (card DS13; `docs/plans/drawing-set/design/section.md`): what one axis-aligned
 * section or elevation shows, as data. Every solid is a vertical prism (`mesh/solids.ts`), so between two
 * neighbouring heights of the solids' tops and bottoms the scene does not change with z, and each such
 * band is one problem in plan: along every sight line, which face is nearest, and is the plane inside a
 * solid. The bands' cells are the view; its lines are where two cells differ (`lines.ts`).
 *
 * Sign. Plan y points down, so looking along `(dx, dy)` the right of the view is `(-dy, dx)`:
 * `u = -dy*x + dx*y`, and depth grows away from the viewer, `d = dx*x + dy*y - c`. The other sign of `u`
 * is a mirrored drawing. Looking `up` the sheet, right is +x; looking `down`, right is -x.
 *
 * Plane. A point on the plane is beyond it, as if the plane stood an infinitesimal step nearer the
 * viewer: a solid whose near face lies on the plane is seen, one whose far face lies on it is cut.
 *
 * Deterministic: whole micrometres in and out, the four operations and `Math.round` between, every
 * choice by integers and then by `byText`; the solids' order changes nothing.
 *
 * Cost: with S solids of E plan edges in all there are at most 2S - 1 bands; a band sorts its own edges and
 * looks once at each face over each of its cells, and a cell takes at most one refinement step per face
 * over it. So O(S * E * k), k the greatest number of faces one sight line meets in a band. No loop
 * waits on a tolerance to converge.
 */
import type { Solid } from "../mesh/solids.js";
import type { NodeKind } from "../mesh/types.js";
import type { Pt, Um } from "../scene3d/types.js";
import { type LeftStair, leans } from "./foot.js";
import { footedBands, footedEnvelope, footedLooks } from "./sloped.js";
import { nearView } from "./near.js";

/** A plan direction, as the sheet shows it: `up` is -y. Never a compass word (the plan has its own north). */
export type Look = "up" | "down" | "left" | "right";

/** `at` is the cutting plane's plan coordinate: a y when looking `up` or `down`, an x otherwise. */
export type View = { kind: "section"; look: Look; at: Um } | { kind: "elevation"; look: Look };

/**
 * What a solid counts as where it is cut, the first of them winning where several overlap: the
 * building's structure; what fills its openings; what stands on its site.
 */
export type SolidClass = "structure" | "secondary" | "site";
export const SOLID_CLASSES: readonly SolidClass[] = ["structure", "secondary", "site"];

/** The class of each kind of node, `null` for one no view shows (`view.ts` says so in the ledger). */
const CLASS_OF: Readonly<Record<NodeKind, SolidClass | null>> = {
  wall: "structure",
  column: "structure",
  slab: "structure",
  roof: "structure",
  door: "secondary",
  window: "secondary",
  opening: "secondary",
  outdoor: "site",
  fence: "site",
  floor: null,
  stair: "structure",
  furniture: null,
};
export const classOf = (kind: NodeKind): SolidClass | null => CLASS_OF[kind];

/** One stretch of a band: a solid the plane cuts, or the nearest face beyond it. Where there is none, nothing is. */
export interface Cell {
  u0: Um;
  u1: Um;
  cut: boolean;
  cls: SolidClass;
  /** The mesh node of the solid (`MeshNode.key`). */
  key: string;
  /** The face's distance beyond the plane at `u0` and at `u1` (an elevation's: along its look). 0 on a cut cell. */
  d0: Um;
  d1: Um;
  /**
   * Present where a sloping foot moves the cell (card DS15): the same at the band's top. The cell is then the
   * trapezoid from `u0`, `u1` at `z0` to `top.u0`, `top.u1` at `z1`.
   */
  top?: { u0: Um; u1: Um; d0: Um; d1: Um };
}

/** The view between two heights: its cells left to right, none overlapping, a gap where nothing is seen. */
export interface Band {
  z0: Um;
  z1: Um;
  cells: Cell[];
}

/**
 * Two breakpoints this near (µm) are one: the roundings of one point on two edges. So are the ends of a run
 * of them, each this near the next: no two that near may land on different sides of a gap. A run of n is read
 * at its first, so a mark moves by at most 2(n - 1).
 */
export const SNAP_UM = 2;
/** A face is in front of another only by more than this (µm): less is the rounding of their ends. */
export const NEARER_UM = 1;

const DIRECTION: Readonly<Record<Look, readonly [dx: number, dy: number]>> = {
  up: [0, -1],
  down: [0, 1],
  left: [-1, 0],
  right: [1, 0],
};

/** A plan point in the view: `[u, d]`. `c` is the plane's own depth, 0 for an elevation. */
export function toView(view: View): (p: Pt) => Pt {
  const [dx, dy] = DIRECTION[view.look];
  const c = view.kind === "section" ? (dx + dy) * view.at : 0;
  // `+ 0`: no -0 leaves here.
  return ([x, y]) => [-dy * x + dx * y + 0, dx * x + dy * y - c + 0];
}

export const byText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** A vertical face as the view sees it: its plan edge, left to right, and the part of it beyond the plane. */
export interface Face {
  /** The edge's two ends, `a[0] < b[0]`. */
  a: Pt;
  b: Pt;
  /** The stretch beyond the plane, as indices into the view's breakpoints, and its ends in u. */
  i0: number;
  i1: number;
  u0: Um;
  u1: Um;
  /** Its solid's rank: the solids in class, then key, then height and outline order. */
  solid: number;
  /** Present on an edge that lies in a sloping foot: the soffit, and the stair the foot names. */
  soffit?: { stair?: string };
  /** Present on an edge that lies in a sloping head (card RM9.452): the plane it names, one surface with all of its name. */
  slope?: { of?: string };
}

/** A cell while it is worked on: its solid's rank and, seen rather than cut, its face. */
export interface Piece {
  u0: Um;
  u1: Um;
  solid: number;
  face: Face | null;
}

/** A face's depth at `u` (not rounded), held at its ends beyond them. */
function depth(f: Face, u: number): number {
  const at = u < f.u0 ? f.u0 : u > f.u1 ? f.u1 : u;
  const slope = f.b[1] - f.a[1];
  return slope === 0 ? f.a[1] : f.a[1] + (slope * (at - f.a[0])) / (f.b[0] - f.a[0]);
}
/** A face's depth at `u` in whole micrometres, the only form a choice is made on. */
export const depthAt = (f: Face, u: number): number => Math.round(depth(f, u)) + 0;

/** Where two faces' lines cross over the stretch both span: the same in every band, and for either order. */
export function crossing(f: Face, g: Face): number {
  const a = Math.max(f.u0, g.u0);
  const b = Math.min(f.u1, g.u1);
  const at = depth(f, a) - depth(g, a);
  const to = depth(f, b) - depth(g, b);
  return at === to ? b : Math.round(a + ((b - a) * at) / (at - to));
}

/** The last index whose value is at most `v` (`v` is at least the first). */
export function indexOf(sorted: readonly number[], v: number): number {
  let lo = 0;
  let hi = sorted.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if ((sorted[mid] as number) <= v) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

const byNumbers = (a: readonly number[], b: readonly number[]): number => {
  for (let i = 0; i < a.length && i < b.length; i++) {
    const d = (a[i] as number) - (b[i] as number);
    if (d !== 0) return d;
  }
  return a.length - b.length;
};

/** The solids a view shows, in the one order every tie is settled by. */
function ranked(solids: readonly Solid[]): Array<{ s: Solid; cls: SolidClass }> {
  return solids
    .flatMap((s) => {
      const cls = classOf(s.kind);
      return cls === null ? [] : [{ s, cls, order: SOLID_CLASSES.indexOf(cls), points: s.rings.flat(2) }];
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

interface Span {
  i0: number;
  i1: number;
  solid: number;
}

/**
 * The lower envelope of `over` (faces that all span `[a, b]`) appended to `out`: from the nearest face at
 * `a`, on to the face that crosses it first among those nearer than it at `b`, until none is. The test of
 * both ends is enough because the nearest of several straight lines is concave: a face nearest at both ends
 * is nearest between them. Each step ends nearer at `b`, so there are at most `over.length`.
 */
export function envelopeOver(
  over: readonly Face[],
  a: Um,
  b: Um,
  snap: (u: number) => number,
  push: (u0: Um, u1: Um, f: Face) => void,
): void {
  let now: Face | undefined;
  let nowA = 0;
  let nowB = 0;
  for (const f of over) {
    const fa = depthAt(f, a);
    if (now && fa > nowA) continue;
    const fb = depthAt(f, b);
    if (now && fa === nowA && (fb > nowB || (fb === nowB && f.solid >= now.solid))) continue;
    [now, nowA, nowB] = [f, fa, fb];
  }
  if (!now) return;
  let from = a;
  for (let step = 0; step < over.length; step++) {
    let next: Face | undefined;
    let nextU = 0;
    let nextB = 0;
    for (const f of over) {
      const fb = depthAt(f, b);
      if (fb >= nowB - NEARER_UM) continue;
      const at = crossing(now, f);
      const u = at < from ? from : at > b ? b : at;
      if (next && (u > nextU || (u === nextU && (fb > nextB || (fb === nextB && f.solid >= next.solid))))) continue;
      [next, nextU, nextB] = [f, u, fb];
    }
    if (!next) break;
    const u = snap(nextU);
    const to = u < from ? from : u > b ? b : u;
    if (to > from) push(from, to, now);
    [from, now, nowB] = [to, next, nextB];
  }
  if (b > from) push(from, b, now);
}

/** A band before its cells are written out: what `lines.ts` compares. */
export interface RawBand {
  z0: Um;
  z1: Um;
  pieces: Piece[];
  /** Where a sloping foot moves the band (card DS15): the same pieces at `z1`, their faces as they are there. */
  top?: Piece[];
  /** Where a slit was closed in the band (`closeSlits`): what each cell's start passed over, at its foot and its top. */
  shut?: { foot: Array<[Um, Um]>; top: Array<[Um, Um]> };
}
export interface RawEnvelope {
  solids: ReadonlyArray<{ s: Solid; cls: SolidClass }>;
  bands: RawBand[];
  /** The stairs the view leaves out, all of each, and why (`leftOutOf`); none where nothing has a foot. */
  left?: LeftStair[];
}

/** What a view reads before its first band: every solid's faces and cuts on one set of breakpoints, and the heights. */
interface Prepared {
  all: ReadonlyArray<{ s: Solid; cls: SolidClass }>;
  faces: Face[][];
  cuts: Span[][];
  grid: number[];
  ends: number[];
  zs: number[];
}

function prepare(solids: readonly Solid[], view: View): Prepared {
  const all = ranked(solids);
  const at = toView(view);
  const section = view.kind === "section";
  // Every solid once, whatever bands it stands in: its faces beyond the plane, and where the plane cuts it.
  const faces: Face[][] = [];
  const cuts: Span[][] = [];
  const marks: number[] = [];
  all.forEach(({ s }, solid) => {
    const mine: Face[] = [];
    const through: number[] = [];
    for (const ring of s.rings) {
      const pts = ring.map(at);
      pts.forEach((p, k) => {
        const q = pts[(k + 1) % pts.length] as Pt;
        // One order for an edge and its reverse, so two prisms that share it round the same way.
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
        // An edge along the view is seen end on: it hides nothing.
        if (u0 < u1) mine.push({ a, b, i0: 0, i1: 0, u0, u1, solid });
      });
    }
    through.sort((x, y) => x - y);
    const spans: Span[] = [];
    for (let i = 0; i + 1 < through.length; i += 2)
      spans.push({ i0: through[i] as number, i1: through[i + 1] as number, solid });
    for (const f of mine) marks.push(f.u0, f.u1);
    for (const c of spans) marks.push(c.i0, c.i1);
    faces.push(mine);
    cuts.push(spans);
  });
  marks.sort((x, y) => x - y);
  // One set of breakpoints for the whole view, so a rounded corner is one u in every band.
  const grid: number[] = [];
  /** The last mark of the run each breakpoint stands for. */
  const ends: number[] = [];
  for (const u of marks) {
    if (grid.length === 0 || u - (ends[ends.length - 1] as number) > SNAP_UM) grid.push(u);
    ends[grid.length - 1] = u;
  }
  for (const f of faces.flat()) [f.i0, f.i1] = [indexOf(grid, f.u0), indexOf(grid, f.u1)];
  for (const c of cuts.flat()) [c.i0, c.i1] = [indexOf(grid, c.i0), indexOf(grid, c.i1)];
  const zs = [...new Set(all.flatMap(({ s }) => [s.z0, s.z1]))].sort((x, y) => x - y);
  return { all, faces, cuts, grid, ends, zs };
}

/** Attributable looks only. Leave shared or unknown costs unassigned. */
export type ViewCosts = Partial<Record<NodeKind, number>>;

/** The exact plan that fit, including the choice of cached stretches in each band. */
export interface PreparedView {
  draw?: () => RawEnvelope;
  /**
   * Asks for the count of `near.ts`, for a view whose first count is over the limit: the same cells, worked out only
   * where and over what they can differ (card RM9.668). Infinite where that is over the limit too.
   */
  near?: boolean;
}

export function account(costs: ViewCosts | undefined, kind: NodeKind | undefined, looks: number): void {
  if (costs && kind) costs[kind] = (costs[kind] ?? 0) + looks;
}

/**
 * How many looks the envelope of `solids` takes: each face and cut once over every breakpoint stretch it spans
 * in every height of its solid, and each breakpoint once a band. No cell is made without one, so it bounds the
 * cells too; and it is counted before the first band is worked out.
 */
export function viewLooks(
  solids: readonly Solid[],
  view: View,
  limit = Number.POSITIVE_INFINITY,
  costs?: ViewCosts,
  prepared?: PreparedView,
): number {
  if (prepared) prepared.draw = undefined;
  if (prepared?.near) return nearView(solids, view, limit, prepared) ?? Number.POSITIVE_INFINITY;
  if (solids.some(leans)) return footedLooks(solids, view, limit, undefined, costs, prepared);
  const { all, faces, cuts, grid, zs } = prepare(solids, view);
  let looks = Math.max(0, zs.length - 1) * grid.length;
  all.forEach(({ s }, i) => {
    let across = 0;
    for (const f of faces[i] as Face[]) across += f.i1 - f.i0;
    for (const c of cuts[i] as Span[]) across += c.i1 - c.i0;
    const stretches = across * (indexOf(zs, s.z1) - indexOf(zs, s.z0));
    account(costs, s.kind, stretches);
    looks += stretches;
  });
  return looks;
}

/** The envelope of `solids` in `view`, its pieces still naming their faces. */
export function rawEnvelope(solids: readonly Solid[], view: View): RawEnvelope {
  if (solids.some(leans)) return footedEnvelope(solids, view);
  const { all, faces, cuts, grid, ends, zs } = prepare(solids, view);
  const snap = (u: number): number => {
    const i = indexOf(grid, u);
    const [lo, hi] = [grid[i] as number, grid[i + 1]];
    return u - (ends[i] as number) <= SNAP_UM ? lo : hi !== undefined && hi - u <= SNAP_UM ? hi : u;
  };

  const bands: RawBand[] = [];
  const used = new Uint8Array(grid.length);
  for (let k = 0; k + 1 < zs.length; k++) {
    const [z0, z1] = [zs[k] as number, zs[k + 1] as number];
    const here: Face[] = [];
    const cut: Span[] = [];
    all.forEach(({ s }, i) => {
      if (s.z0 > z0 || s.z1 < z1) return;
      for (const f of faces[i] as Face[]) if (f.i0 < f.i1) here.push(f);
      for (const c of cuts[i] as Span[]) if (c.i0 < c.i1) cut.push(c);
    });
    used.fill(0);
    for (const x of here) used[x.i0] = used[x.i1] = 1;
    for (const x of cut) used[x.i0] = used[x.i1] = 1;
    here.sort((x, y) => x.i0 - y.i0 || x.solid - y.solid);
    cut.sort((x, y) => x.i0 - y.i0 || x.solid - y.solid);
    const pieces: Piece[] = [];
    const push = (u0: Um, u1: Um, solid: number, face: Face | null): void => {
      const last = pieces[pieces.length - 1];
      if (last && last.u1 === u0 && last.solid === solid && last.face === face) last.u1 = u1;
      else pieces.push({ u0, u1, solid, face });
    };
    let [over, inside]: [Face[], Span[]] = [[], []];
    let [f, c] = [0, 0];
    for (let i = 0; i < grid.length; ) {
      let j = i + 1;
      while (j < grid.length && used[j] === 0) j++;
      if (j >= grid.length) break;
      if (over.some((x) => x.i1 <= i)) over = over.filter((x) => x.i1 > i);
      if (inside.some((x) => x.i1 <= i)) inside = inside.filter((x) => x.i1 > i);
      while (f < here.length && (here[f] as Face).i0 <= i) over.push(here[f++] as Face);
      while (c < cut.length && (cut[c] as Span).i0 <= i) inside.push(cut[c++] as Span);
      const [a, b] = [grid[i] as number, grid[j] as number];
      if (inside.length > 0) push(a, b, inside.reduce((m, x) => (x.solid < m.solid ? x : m)).solid, null);
      else envelopeOver(over, a, b, snap, (u0, u1, face) => push(u0, u1, face.solid, face));
      i = j;
    }
    if (pieces.length === 0) continue;
    const last = bands[bands.length - 1];
    const same =
      last !== undefined &&
      last.z1 === z0 &&
      last.pieces.length === pieces.length &&
      last.pieces.every((p, n) => {
        const q = pieces[n] as Piece;
        return p.u0 === q.u0 && p.u1 === q.u1 && p.solid === q.solid && p.face === q.face;
      });
    if (same) last.z1 = z1;
    else bands.push({ z0, z1, pieces });
  }
  return { solids: all, bands };
}

/** The bands as data: each piece with its class, its node and its depths. */
export function bandsOf(raw: RawEnvelope): Band[] {
  if (raw.bands.some((b) => b.top)) return footedBands(raw);
  return raw.bands.map(({ z0, z1, pieces }) => ({
    z0,
    z1,
    cells: pieces.map(({ u0, u1, solid, face }) => {
      const { s, cls } = raw.solids[solid] as { s: Solid; cls: SolidClass };
      return {
        u0,
        u1,
        cut: face === null,
        cls,
        key: s.key,
        d0: face ? depthAt(face, u0) : 0,
        d1: face ? depthAt(face, u1) : 0,
      };
    }),
  }));
}
