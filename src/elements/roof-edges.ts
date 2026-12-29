/**
 * The faces of `roof … edges eave|verge|wall … pitch <deg> [eaves <mm>]` (card RM9.140,
 * `docs/plans/product-roadmap/design/roof-polygon-pitches.md`): the plan geometry only. Heights are
 * the caller's (`src/elements/roof.ts`): each face's plane is `z = eaves + s · d`, `s = tan(pitch)`,
 * `d` the distance in from its eave's line, so nothing here depends on the pitch.
 *
 * ## The construction
 *
 * Every `eave` edge carries a plane rising inward; `verge` and `wall` edges carry none and only bound
 * the faces. With one pitch and one eaves height the straight skeleton is the bisector construction,
 * and with hips only it is the lower envelope of the eave planes: face `e` is the outline clipped by
 * the half-planes `d_e ≤ d_f`, one for every other eave `f`. Closed form: no events, no iteration.
 * Eaves on one line are one plane (`edges eave eave` through a straight point is one eave).
 *
 * ## Why the envelope is the skeleton here
 *
 * Each eave's wavefront is a translate of its line moving inward at unit speed; a `verge` or `wall`
 * edge does not move (weight 0). A front reaches a point `p` at time `d_e(p)` unless the outline
 * stops it, and the outline can stop it only where part of the outline lies beyond its line, which
 * the checks below refuse: every outline point lies on or inside every eave's line. Where two fronts
 * meet first is where `d_e = d_f`, so the face of `e` is where `d_e` is least: the envelope. A
 * reflex corner between two eaves is a valley, whose arc the envelope does not have (refused, RM9.78);
 * an eave running straight on into a verge or wall has no defined arc (refused). The tests hold the
 * claim against a wavefront simulation written in the test (`test/roof-edges.test.ts`).
 *
 * ## Exact checks, then floating geometry
 *
 * The admission checks are signs of cross products of the input points: exact for whole-mm points
 * inside `MODEL_RANGE_MM`. The faces are clipped in doubles and their vertices read back through
 * `atDblDig`, so a rectangle's ridge lands on its exact midline. The hips come out in a canonical order
 * ({@link canonicalHips}), whatever point the outline was written from and whichever way round. A face that comes apart in pieces (or
 * touches itself) is refused rather than drawn.
 *
 * Step meter: `ceil(E · (E − 1) · n / RING_READS_PER_STEP)` (`E` eaves, `n` points, at least one step)
 * before the checks and the clipping, then each face's two {@link tidy} passes `ceil(m² / RING_READS_PER_STEP)`
 * on a ring of `m` vertices and its simplicity test one step per edge pair, each before it runs.
 */

import type { Point } from "../ast.js";
import { chargeSteps } from "../expr.js";
import type { RoofEdgeWord } from "../grammar/tokens.js";
import { RING_READS_PER_STEP, distPointToSegment, polygonSignedArea2 } from "../geometry/polygon.js";
import { atDblDig, plainDigits } from "../num-format.js";

/** Two face vertices closer than this (mm) are one: the float noise of a clip, far below any drawn length. */
const SAME_POINT_MM = 1e-6;

export interface WallRuns {
  points: Point[];
  words: RoofEdgeWord[];
  parallel: (i: number, j: number) => boolean;
  /** Signed side of j relative to i when both lines move by the same normal on offset. */
  side: (i: number, j: number) => bigint | undefined;
}

/**
 * A point with a fractional coordinate is on the line through its two neighbours when it lies within
 * 2⁻⁴⁹ of the three points' largest coordinate (at least 1 mm) of it: `10000/3` is not a decimal, so three
 * written points of one slanted wall are often not exactly in line. 2⁻⁴⁹ of a coordinate is between 8 and 16
 * units in its last place. Whole-millimetre points are compared exactly, as before, and so is a point with an
 * edge shorter than {@link STRAIGHT_MIN_EDGE_MM} beside it: a point is never further from the chord than its
 * shorter edge is long, so beside a very short edge the allowance would call any corner straight.
 */
const STRAIGHT_ULP_BITS = 49n;
/** Both edges at a point are at least this long (mm) before the allowance is read there. */
const STRAIGHT_MIN_EDGE_MM = 1n;

/**
 * The ring's corners read exactly. Each coordinate is its shortest round-trip decimal, scaled to a common
 * power of ten, so a determinant has an exact sign, even at a very shallow inward corner. Decimal exponents
 * are bounded by the finite Number range. `turn(i)` is the cross product of the edges into and out of point
 * `i`, or zero where the point is in line within {@link STRAIGHT_ULP_BITS}.
 */
function exactRing(points: readonly Point[]) {
  const n = points.length;
  let scale = 0;
  const decimal = (v: number) => {
    const [whole, fraction = ""] = plainDigits(v).split(".");
    scale = Math.max(scale, fraction.length);
    return { digits: BigInt(whole! + fraction), places: fraction.length };
  };
  const coords = points.map(({ x, y }) => ({ x: decimal(x), y: decimal(y) }));
  const units = ({ digits, places }: ReturnType<typeof decimal>) => digits * 10n ** BigInt(scale - places);
  const grid = coords.map(({ x, y }) => ({ x: units(x), y: units(y) }));
  const whole = coords.map(({ x, y }) => x.places === 0 && y.places === 0);
  const directions = grid.map((a, i) => {
    const b = grid[(i + 1) % n]!;
    return { x: b.x - a.x, y: b.y - a.y };
  });
  const cross = (i: number, j: number) => directions[i]!.x * directions[j]!.y - directions[j]!.x * directions[i]!.y;
  const abs = (v: bigint) => (v < 0n ? -v : v);
  const one = 10n ** BigInt(scale);
  const turn = (i: number): bigint => {
    const j = (i + n - 1) % n;
    const k = (i + 1) % n;
    const t = cross(j, i);
    if (t === 0n || (whole[j] && whole[i] && whole[k])) return t;
    // The point's distance from the chord between its neighbours is |t| / |chord|: compare the squares.
    const [a, b] = [directions[j]!, directions[i]!];
    const least2 = (STRAIGHT_MIN_EDGE_MM * one) ** 2n;
    if (a.x * a.x + a.y * a.y < least2 || b.x * b.x + b.y * b.y < least2) return t;
    const chord2 = (a.x + b.x) ** 2n + (a.y + b.y) ** 2n;
    const largest = [j, i, k].reduce((m, v) => {
      const c = abs(grid[v]!.x) > abs(grid[v]!.y) ? abs(grid[v]!.x) : abs(grid[v]!.y);
      return c > m ? c : m;
    }, one);
    return (t * t) << (2n * STRAIGHT_ULP_BITS) <= largest * largest * chord2 ? 0n : t;
  };
  return { grid, directions, cross, turn };
}

/**
 * Where a written `roof polygon … edges` outline turns, per point: negative inward, zero straight on,
 * positive outward, in the sense of its own winding and read as {@link wallCorners} reads a wall's.
 */
export function ringTurns(ring: readonly Point[]): number[] {
  chargeSteps(4 * ring.length);
  if (ring.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y))) return ring.map(() => 1);
  const { turn } = exactRing(ring);
  const sign = polygonSignedArea2(ring) > 0 ? 1n : -1n;
  return ring.map((_, i) => {
    const t = sign * turn(i);
    return t < 0n ? -1 : t > 0n ? 1 : 0;
  });
}

/**
 * Read straight runs on the resolved wall, before the three different offsets, with {@link exactRing}'s
 * exact signs.
 */
export function wallCorners(input: Point[], words: RoofEdgeWord[]): WallRuns | { refused: string } {
  chargeSteps(4 * input.length);
  const points = input.filter((p, i) => {
    const q = input[(i + 1) % input.length]!;
    return p.x !== q.x || p.y !== q.y;
  });
  const n = points.length;
  if (n < 3 || points.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y)))
    return { refused: "needs at least three finite wall points" };
  const { grid, directions, turn: exactTurn } = exactRing(points);
  const sign = polygonSignedArea2(points) > 0 ? 1n : -1n;
  const keep: number[] = [];
  for (let i = 0; i < n; i++) {
    const j = (i + n - 1) % n;
    const a = directions[j]!,
      b = directions[i]!;
    const turn = sign * exactTurn(i);
    if (turn < 0n && words[j] === "eave" && words[i] === "eave")
      return {
        refused: `turns inward at point ${i}, between eaves ${j} and ${i}: that corner is a valley, and only hips are built`,
      };
    if (turn !== 0n) keep.push(i);
    else if (a.x * b.x + a.y * b.y < 0n) return { refused: `doubles back on itself at point ${i}` };
    else if ((words[j] === "eave") !== (words[i] === "eave"))
      return { refused: `runs an eave straight on into a verge or wall at point ${i}: an eave ends at a corner` };
  }
  if (keep.length < 3) return { refused: "needs at least three wall corners" };
  // Each run from its corner to the next: a positive multiple of its first segment where the points between
  // are exactly in line, so every sign below is the one that segment gave.
  const runs = keep.map((i, k) => {
    const [a, b] = [grid[i]!, grid[keep[(k + 1) % keep.length]!]!];
    return { x: b.x - a.x, y: b.y - a.y };
  });
  const cross = (i: number, j: number) => runs[i]!.x * runs[j]!.y - runs[j]!.x * runs[i]!.y;
  return {
    points: keep.map((i) => points[i]!),
    words: keep.map((i) => words[i]!),
    parallel: (i, j) => cross(i, j) === 0n,
    side(i, j) {
      if (cross(i, j) !== 0n) return undefined;
      const u = runs[i]!;
      const v = runs[j]!;
      if (u.x * v.x + u.y * v.y < 0n) return undefined;
      const p = grid[keep[i]!]!;
      const q = grid[keep[j]!]!;
      return sign * (u.x * (q.y - p.y) - u.y * (q.x - p.x));
    },
  };
}

/** One face: the plane of the eave(s) it rises from, its ring and each vertex's distance in from that eave's line. */
export interface EdgeFace {
  /** The first outline edge of its eave line, in written order. */
  edge: number;
  /** Implicitly closed, clockwise on the page, its least-y (then least-x) vertex first. */
  ring: Point[];
  /** Each {@link ring} vertex's distance in from the eave's line, mm (0 along the eave). */
  d: number[];
  /** The eave line's extent: its written points' least and greatest, in (x, y) order. */
  line: [Point, Point];
  /** Start of the first clockwise eave across a recess, for a rotation-stable lining cut. */
  earStart?: number;
  /** The segment this face shares with a face whose eave is parallel to its own (a ridge), if any. */
  ridge?: [Point, Point];
}

/** The derived faces and every segment two of them share, or why the outline is refused. */
export type EdgeFacesResult = { faces: EdgeFace[]; hips: [Point, Point][] } | { refused: string };

interface Plane {
  /** The outline edges on this line, ascending, as written. */
  edges: number[];
  /** Its first edge in the canonical ring. */
  c: number;
  a: Point;
  dx: number;
  dy: number;
  len: number;
}

/** A clipped ring's vertex and the label of the edge that leaves it: an outline edge (≥ 0) or plane `j` as `-(j + 1)`. */
interface LV {
  p: Point;
  lab: number;
}

const lexLess = (p: Point, q: Point) => p.x < q.x || (p.x === q.x && p.y < q.y);
const sorted = (p: Point, q: Point): [Point, Point] => (lexLess(q, p) ? [{ ...q }, { ...p }] : [{ ...p }, { ...q }]);

/**
 * The faces of `ring` (the outline as written, snapped, already a simple polygon of three corners or
 * more) whose edge `i` is `words[i]`. The word count is the caller's to have checked.
 * `supports` locates the datum lines on the corresponding outer wall faces for an overhang.
 * `turns` ({@link ringTurns}) says where a written outline runs straight on, so that a computed point in
 * the middle of a slanted edge is no corner; without it or `wall` the corners are read in doubles.
 * Distances and hips always refer to the outline.
 */
export function deriveEdgeFaces(
  ring: readonly Point[],
  words: readonly RoofEdgeWord[],
  supports: readonly Point[] = ring,
  wall?: WallRuns,
  turns?: readonly number[],
): EdgeFacesResult {
  const n = ring.length;
  const at = (i: number) => ring[((i % n) + n) % n]!;
  const dirOf = (i: number) => ({ dx: at(i + 1).x - at(i).x, dy: at(i + 1).y - at(i).y });
  const eaves = words.flatMap((w, i) => (w === "eave" ? [i] : []));
  if (eaves.length === 0) return { refused: "has no `eave` among its `edges`: a face rises only from an eave" };
  const E = eaves.length;
  chargeSteps(Math.max(1, Math.ceil((E * Math.max(1, E - 1) * n) / RING_READS_PER_STEP)));
  for (let i = 0; i < n; i++) {
    const { dx, dy } = dirOf(i);
    if (dx === 0 && dy === 0) return { refused: `has an edge with no length: point ${i} repeats point ${(i + 1) % n}` };
    if (wall) {
      const a = wall.points[i]!;
      const b = wall.points[(i + 1) % n]!;
      if (dx * (b.x - a.x) + dy * (b.y - a.y) <= 0) return { refused: `reverses wall segment ${i} on offset` };
    }
  }
  // `sign · cross(edge, p − a) ≥ 0` is inside on the edge's own side, whichever way the ring was written.
  const sign = polygonSignedArea2(ring) > 0 ? 1 : -1;
  // 1. Every corner: none doubles back, whatever its words (a wall-on-wall spike too, which the clip
  // and tidy() would otherwise walk tip by tip). Then the corners an eave takes part in.
  // Wall turns were checked exactly in wallCorners. An offset can collapse or reverse
  // a run (checked above), but cannot change its direction otherwise.
  for (let i = 0; !wall && i < n; i++) {
    const p = (i - 1 + n) % n;
    const u = dirOf(p);
    const v = dirOf(i);
    const turn = turns ? turns[i]! : sign * (u.dx * v.dy - u.dy * v.dx);
    if (turn === 0 && u.dx * v.dx + u.dy * v.dy < 0) return { refused: `doubles back on itself at point ${i}` };
    if (words[p] !== "eave" && words[i] !== "eave") continue;
    if (turn < 0 && words[p] === "eave" && words[i] === "eave")
      return {
        refused: `turns inward at point ${i}, between eaves ${p} and ${i}: that corner is a valley, and only hips are built`,
      };
    if (turn === 0 && words[p] !== words[i])
      return {
        refused:
          `runs eave ${words[p] === "eave" ? p : i} straight on into ${words[p] === "eave" ? `${words[i]} ${i}` : `${words[p]} ${p}`} ` +
          `at point ${i}: an eave ends at a corner (or write both edges \`eave\`)`,
      };
  }
  // The edges that run on one into the next are one line: `line[i]` is the first edge of edge `i`'s, and the line
  // itself runs from that edge's first point to `end[line[i]]`, the corner the last of them ends at. A point between
  // may be a rounding off it, so the two corners say where the line is, as they do for a wall ({@link wallCorners}).
  const line = ring.map((_, i) => i);
  const end = ring.map((_, i) => (i + 1) % n);
  if (turns) {
    const first = turns.findIndex((t) => t !== 0);
    for (let k = 1; first >= 0 && k < n; k++) {
      const i = (first + k) % n;
      if (turns[i] !== 0) continue;
      line[i] = line[(i - 1 + n) % n]!;
      end[line[i]!] = (i + 1) % n;
    }
  }
  /**
   * `sign · cross(line, p − a) ≥ 0` is inside on the side of edge `i`'s whole line. Where the edge runs alone that is
   * the edge itself, from its first point.
   */
  const onLine = (i: number, p: Point) => {
    const a = at(line[i]!);
    const b = at(end[line[i]!]!);
    return sign * ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x));
  };
  /** Whether edge `i` is the whole of its line. */
  const alone = (i: number) => end[line[i]!] === (line[i]! + 1) % n;
  /** Whether edge `j`'s whole line lies on edge `i`'s: its two corners do. */
  const sameLine = (i: number, j: number) =>
    line[i] === line[j] || (onLine(i, at(line[j]!)) === 0 && onLine(i, at(end[line[j]!]!)) === 0);
  // 2. Every point of the outline on or inside every eave's line (so each eave is its face's low edge).
  for (const e of eaves) {
    for (let v = 0; v < n; v++) {
      // A point of the eave's own line, or of an edge that lies on it across a recess, is on it, whatever its
      // last digit says.
      if (turns && (sameLine(e, v) || sameLine(e, (v - 1 + n) % n))) continue;
      // Either incident wall can put this vertex on a parallel run. Equal offsets
      // preserve its signed separation, including exact zero across a recess.
      // Other mitres can really cross the eave, so test those on the offset itself.
      const side = wall?.side(e, v) ?? wall?.side(e, (v + n - 1) % n);
      if (side === undefined ? onLine(e, at(v)) >= 0 : side >= 0n) continue;
      const other = words[v] === "eave" ? v : words[(v - 1 + n) % n] === "eave" ? (v - 1 + n) % n : -1;
      return {
        refused:
          other >= 0
            ? `has eave ${other} partly behind the line of eave ${e} (point ${v} lies outside it)`
            : `has point ${v} outside the line of eave ${e}`,
      };
    }
  }
  // The faces are clipped on the outline put in one order, whatever order it was written in: its least
  // point (least x, then least y) first, counter-clockwise in the shoelace's sense. The same roof written
  // from another point or the other way round then runs the same float operations and gives the same
  // doubles; each canonical edge maps back to the written edge it is (`orig`).
  const start = ring.reduce((b, p, i) => (lexLess(p, ring[b]!) ? i : b), 0);
  const cv = (c: number) => (sign > 0 ? (start + c) % n : (((start - c) % n) + n) % n);
  const cring = ring.map((_, c) => at(cv(c)));
  const orig = (c: number) => (sign > 0 ? cv(c) : (cv(c) - 1 + n) % n);
  const cat = (i: number) => cring[((i % n) + n) % n]!;
  const cdir = (i: number) => ({ dx: cat(i + 1).x - cat(i).x, dy: cat(i + 1).y - cat(i).y });
  const cD = (i: number, p: Point) => {
    const { dx, dy } = cdir(i);
    const a = cat(i);
    return dx * (p.y - a.y) - dy * (p.x - a.x);
  };
  // Eaves on one line rise as one plane.
  const planes: Plane[] = [];
  for (let c = 0; c < n; c++) {
    if (words[orig(c)] !== "eave") continue;
    const same = planes.find((q) =>
      wall
        ? wall.side(orig(q.c), orig(c)) === 0n
        : alone(orig(q.c)) && alone(orig(c))
          ? cD(q.c, cat(c)) === 0 && cD(q.c, cat(c + 1)) === 0
          : sameLine(orig(q.c), orig(c)),
    );
    if (same) {
      same.edges.push(orig(c));
      continue;
    }
    // The plane stands on the eave's whole line, in the canonical ring's direction; an edge alone is its own line.
    const o = orig(c);
    const joined = !alone(o);
    const [from, to] = sign > 0 ? [at(line[o]!), at(end[line[o]!]!)] : [at(end[line[o]!]!), at(line[o]!)];
    const a = joined ? from : cat(c);
    const { dx, dy } = joined ? { dx: to.x - from.x, dy: to.y - from.y } : cdir(c);
    planes.push({ edges: [orig(c)], c, a, dx, dy, len: Math.hypot(dx, dy) });
  }
  for (const q of planes) q.edges.sort((a, b) => a - b);
  const dist = (q: Plane, p: Point) => (q.dx * (p.y - q.a.y) - q.dy * (p.x - q.a.x)) / q.len;
  const faces: EdgeFace[] = [];
  const hips: [Point, Point][] = [];
  const shared: { k: number; j: number; seg: [Point, Point] }[] = [];
  for (let k = 0; k < planes.length; k++) {
    const pk = planes[k]!;
    let poly: LV[] = cring.map((p, i) => ({ p: { ...p }, lab: i }));
    for (let j = 0; j < planes.length && poly.length > 0; j++) {
      if (j === k) continue;
      const pj = planes[j]!;
      const g = (p: Point) => dist(pj, p) - dist(pk, p);
      // A clip can add a vertex at each crossing: charge the ring's growth past the outline's size.
      if (poly.length > n) chargeSteps(Math.ceil((poly.length - n) / RING_READS_PER_STEP));
      const out: LV[] = [];
      for (let i = 0; i < poly.length; i++) {
        const cur = poly[i]!;
        const nxt = poly[(i + 1) % poly.length]!;
        const gc = g(cur.p);
        const gn = g(nxt.p);
        if (gc >= 0) out.push(cur);
        if (gc >= 0 !== gn >= 0) {
          const t = gc / (gc - gn);
          const p = { x: cur.p.x + t * (nxt.p.x - cur.p.x), y: cur.p.y + t * (nxt.p.y - cur.p.y) };
          out.push({ p, lab: gc >= 0 ? -(j + 1) : cur.lab });
        }
      }
      poly = out;
    }
    // A clip against a notched outline can leave a zero-area spike: a vertex where the ring runs out
    // along one clip line and straight back. It has no area of its own, so tidy() drops it before the
    // simplicity test reads the fold-back as two pieces. tidy() rescans after each vertex it drops, so
    // each call is charged its worst case, the ring's length squared in reads, before it runs.
    chargeSteps(tidyCost(poly.length));
    poly = tidy(poly);
    chargeSteps(tidyCost(poly.length));
    const face = tidy(poly.map((v) => ({ p: { x: atDblDig(v.p.x), y: atDblDig(v.p.y) }, lab: v.lab })));
    const m = face.length;
    if (m < 3) return { refused: `leaves eave ${pk.edges[0]} no face of its own` };
    chargeSteps((m * (m - 1)) / 2);
    if (!simple(face.map((v) => v.p)))
      return {
        refused: `splits the face of eave ${pk.edges[0]} into pieces`,
      };
    // Clockwise on the page (positive shoelace, y down), least y then least x first.
    let ord = face;
    if (polygonSignedArea2(ord.map((v) => v.p)) < 0) {
      // Reversing a ring moves each label to the vertex at the edge's other end.
      const r = [...ord].reverse();
      ord = r.map((v, i) => ({ p: v.p, lab: r[(i + 1) % r.length]!.lab }));
    }
    const first = ord.reduce(
      (b, v, i) => (v.p.y < ord[b]!.p.y || (v.p.y === ord[b]!.p.y && v.p.x < ord[b]!.p.x) ? i : b),
      0,
    );
    ord = [...ord.slice(first), ...ord.slice(0, first)];
    for (let i = 0; i < ord.length; i++) {
      const lab = ord[i]!.lab;
      if (lab >= 0) continue;
      const j = -lab - 1;
      if (j > k) shared.push({ k, j, seg: [ord[i]!.p, ord[(i + 1) % ord.length]!.p] });
    }
    const ends = pk.edges.flatMap((e) => [supports[e]!, supports[(e + 1) % n]!]);
    const lo = ends.reduce((b, p) => (lexLess(p, b) ? p : b));
    const hi = ends.reduce((b, p) => (lexLess(b, p) ? p : b));
    // The least-y corner changes on rotation. Start peeling a recessed lining
    // at the same end of its eave instead, in the face's clockwise direction.
    let earStart: number | undefined;
    if (wall && supports === ring && pk.edges.length > 1) {
      const start = (hi.x - lo.x) * pk.dx + (hi.y - lo.y) * pk.dy > 0 ? lo : hi;
      const distance = (p: Point) => Math.hypot(p.x - start.x, p.y - start.y);
      earStart = ord.reduce((b, v, i) => (distance(v.p) < distance(ord[b]!.p) ? i : b), 0);
    }
    faces.push({
      edge: pk.edges[0]!,
      ring: ord.map((v) => v.p),
      d: ord.map((v) => Math.max(0, dist(pk, v.p))),
      line: [{ ...lo }, { ...hi }],
      ...(earStart !== undefined ? { earStart } : {}),
    });
  }
  for (const { k, j, seg } of shared) {
    hips.push(sorted(seg[0], seg[1]));
    const [pk, pj] = [planes[k]!, planes[j]!];
    if (
      wall
        ? wall.parallel(pk.edges[0]!, pj.edges[0]!)
        : Math.abs(pk.dx * pj.dy - pk.dy * pj.dx) <= COLLINEAR_SIN * pk.len * pj.len
    ) {
      faces[k]!.ridge = sorted(seg[0], seg[1]);
      faces[j]!.ridge = sorted(seg[0], seg[1]);
    }
  }
  // The faces in written order of their first eave, as the outline names them.
  faces.sort((a, b) => a.edge - b.edge);
  return { faces, hips: canonicalHips(hips) };
}

/**
 * `hips` in the one order the outline fixes, not the order it was written in: each segment from its
 * lesser end (least x, then least y) to its greater, the list by first end, then by second. The same
 * roof written from another point or in the other winding gives the same list, and so the same plan.
 */
export function canonicalHips(hips: readonly (readonly [Point, Point])[]): [Point, Point][] {
  const cmp = (p: Point, q: Point) => p.x - q.x || p.y - q.y;
  return hips.map(([a, b]) => sorted(a, b)).sort((u, v) => cmp(u[0], v[0]) || cmp(u[1], v[1]));
}

/** Relative tolerance on `|u × v| / (|u| |v|)` below which two edges are collinear. */
const COLLINEAR_SIN = 1e-12;

/**
 * Whether `u` and `v` lie on one line within {@link COLLINEAR_SIN} and point the same way (`way` 1) or
 * opposite ways (`way` −1). One test for {@link tidy}'s spike tips and {@link simple}, so the two agree.
 */
function folds(ux: number, uy: number, vx: number, vy: number, way: 1 | -1): boolean {
  const lu = Math.hypot(ux, uy);
  const lv = Math.hypot(vx, vy);
  return Math.abs(ux * vy - uy * vx) <= COLLINEAR_SIN * lu * lv && way * (ux * vx + uy * vy) > 0;
}

/** {@link tidy}'s worst case on a ring of `m` vertices in steps: at most `m` rescans of `m` reads each. */
const tidyCost = (m: number) => Math.ceil((m * m) / RING_READS_PER_STEP);

/**
 * The clipped ring with its noise taken out: a vertex within {@link SAME_POINT_MM} of the one before is
 * the same vertex (the edge that leaves it is the later one's), a vertex where one line runs straight
 * on (the same label on both sides, the same direction) is no corner, and a vertex whose two edges
 * fold back along one line is a spike tip with no area of its own. Collinear is read with the
 * tolerance {@link simple} reads it with ({@link folds}): a clip parameter that is no power-of-two
 * fraction leaves the tip a rounding off its line, and an exact test would keep it for {@link simple}
 * to read as two pieces. The tip lies (to that rounding) between its neighbours on the ring's own
 * closure, so the remaining edges join end to end and the ring keeps its area and its winding.
 */
function tidy(ring: LV[]): LV[] {
  let out = ring.slice();
  for (let changed = true; changed && out.length > 0; ) {
    changed = false;
    for (let i = 0; i < out.length && out.length > 1; i++) {
      const a = out[i]!;
      const b = out[(i + 1) % out.length]!;
      if (Math.hypot(b.p.x - a.p.x, b.p.y - a.p.y) <= SAME_POINT_MM) {
        const bi = (i + 1) % out.length;
        const merged = { p: a.p, lab: b.lab };
        out = out.flatMap((v, k) => (k === bi ? [] : k === i ? [merged] : [v]));
        changed = true;
        break;
      }
    }
    if (changed || out.length < 3) continue;
    for (let i = 0; i < out.length; i++) {
      const prev = out[(i - 1 + out.length) % out.length]!;
      const cur = out[i]!;
      const next = out[(i + 1) % out.length]!;
      const ux = cur.p.x - prev.p.x;
      const uy = cur.p.y - prev.p.y;
      const vx = next.p.x - cur.p.x;
      const vy = next.p.y - cur.p.y;
      if ((prev.lab === cur.lab && ux * vx + uy * vy > 0) || folds(ux, uy, vx, vy, -1)) {
        out = out.filter((_, k) => k !== i);
        changed = true;
        break;
      }
    }
  }
  return out;
}

/**
 * Whether a clipped ring is one simple piece: no two edges that are not neighbours come within
 * {@link SAME_POINT_MM} of each other, and no two neighbours fold back along one line. A clip of a
 * non-convex outline joins its pieces by edges along the clip line that run there and back, which
 * this test sees.
 */
function simple(r: readonly Point[]): boolean {
  const m = r.length;
  for (let i = 0; i < m; i++) {
    const a1 = r[i]!;
    const a2 = r[(i + 1) % m]!;
    for (let j = i + 1; j < m; j++) {
      const b1 = r[j]!;
      const b2 = r[(j + 1) % m]!;
      const adjacent = j === i + 1 || (i === 0 && j === m - 1);
      if (adjacent) {
        // The neighbours meet at their shared vertex: they fold back if they leave it the same way.
        const [o, p, q] = j === i + 1 ? [a2, a1, b2] : [a1, a2, b1];
        const ux = p.x - o.x;
        const uy = p.y - o.y;
        const vx = q.x - o.x;
        const vy = q.y - o.y;
        if (folds(ux, uy, vx, vy, 1)) return false;
        continue;
      }
      if (segmentsMeet(a1, a2, b1, b2)) return false;
    }
  }
  return true;
}

/** Whether two segments cross or come within {@link SAME_POINT_MM} of each other. */
function segmentsMeet(a1: Point, a2: Point, b1: Point, b2: Point): boolean {
  const o = (p: Point, q: Point, r: Point) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const d1 = o(b1, b2, a1);
  const d2 = o(b1, b2, a2);
  const d3 = o(a1, a2, b1);
  const d4 = o(a1, a2, b2);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return true;
  return (
    Math.min(
      distPointToSegment(a1, b1, b2),
      distPointToSegment(a2, b1, b2),
      distPointToSegment(b1, a1, a2),
      distPointToSegment(b2, a1, a2),
    ) <= SAME_POINT_MM
  );
}
