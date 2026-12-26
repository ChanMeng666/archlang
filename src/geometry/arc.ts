/**
 * Circular-arc math for **curved geometry** — arc wall edges and circular rooms.
 *
 * ONE tessellator, ONE containment rule, ONE tangent rule. Everything a curve needs
 * downstream (hosting an opening, walking a wall by run length, a nav-grid ring, a
 * poché band, a bounding box, a radius call-out) is derived here so no consumer
 * re-derives trig of its own.
 *
 * ## Orientation convention (read this before touching a sign)
 *
 * Coordinates are SCREEN millimetres: +x right, +y **down**. In that space
 * `atan2(y, x)` INCREASES clockwise as drawn, so this module states every rotation as
 * the reader sees it on the sheet:
 *
 * - `sweep > 0` — **clockwise on the drawn plan**.
 * - `sweep < 0` — **counter-clockwise on the drawn plan** (the language default).
 * - `normal(d)` (from `../geometry.js`) is 90° clockwise from `d`, i.e. the **right**
 *   of the direction of travel.
 *
 * Travelling clockwise around a circle keeps the centre on your right, so an
 * `arc` edge's centre sits on `+normal` for `cw` and `−normal` for `ccw`. `major`
 * flips that side: the long way round from `a` to `b` in a given rotational
 * direction is the short way round about the OTHER candidate centre.
 *
 * ## Determinism
 *
 * The centre is closed-form (perpendicular bisector + one `sqrt`) — no trig, no
 * iteration. The tessellation vertex COUNT comes from integer arithmetic on a fixed
 * angular step, and the first/last tessellated vertices are the authored endpoints
 * verbatim (never re-derived through `cos`/`sin`), so a chord's ends are exact. The
 * interior vertices use `Math.cos`/`Math.sin`, which every consumer then routes
 * through `fmt()` — the same trig precedent the door swing, the dimension text angle
 * and the fixture ellipse glyphs use.
 *
 * Nothing here reads a geometry backend, so an arc renders and measures IDENTICALLY
 * with and without the optional `clipper2-wasm` dependency.
 *
 * An arc's radius check is decided exactly, in `BigInt` on the 0.001 mm lattice, never on `hypot`.
 */

import type { ArcDirWord, Point } from "../ast.js";

/** Which way round the plan an arc edge travels, as the reader sees it. The word set
 *  itself is `ARC_DIRS` in `../ast.js` — one source, so the parser, this module and
 *  the generated spec can never disagree about what an `arc` clause accepts. */
export type ArcDir = ArcDirWord;

/**
 * A circular arc edge, fully determined. `a`/`b` are the exact authored endpoints
 * (they lie on the circle up to the centre solve); `sweep` is signed radians —
 * positive clockwise as drawn (see the module header).
 */
export interface Arc {
  center: Point;
  r: number;
  a: Point;
  b: Point;
  /** Signed swept angle in radians: `+` clockwise on the sheet, `−` counter-clockwise. */
  sweep: number;
  /** Angle of `a` about the centre, `atan2(dy, dx)` in screen space. */
  start: number;
}

/** Angular step (degrees) between tessellated vertices — 48 chords to the full circle. */
export const ARC_STEP_DEG = 7.5;
/** Never fewer than this many chords, however short the arc. */
export const ARC_MIN_STEPS = 8;
/** Largest sub-arc (degrees) emitted as one SVG/DXF arc primitive — see {@link arcPieces}. */
const ARC_PIECE_DEG = 120;

const TAU = Math.PI * 2;
const rad = (deg: number): number => (deg * Math.PI) / 180;
const deg = (r: number): number => (r * 180) / Math.PI;

/**
 * Half the chord `a`–`b`'s length — the geometric minimum radius. Below it no circle
 * passes through both endpoints, which is what `E_ARC_RADIUS` reports. It is a `hypot`,
 * so it is for SHOWING the chord, never for deciding: the verdict is
 * {@link arcRadiusSpans}, and the radius the fix writes is {@link smallestSpanningRadius}.
 */
export function minArcRadius(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y) / 2;
}

/** Thousandths of a millimetre: the lattice the radius verdict is decided on — the same
 *  3 dp the source formatter and the `E_ARC_RADIUS` fix print (`fmt3`). */
const ARC_QUANTUM = 1000;

/**
 * THE radius verdict, as a sign: `4·r² − |b − a|²` compared with 0 — negative means no
 * circle of radius `r` spans the chord `a`–`b`, zero is the exact tie (a semicircle).
 *
 * Decided EXACTLY, in `BigInt`, on a fixed lattice: each endpoint coordinate and the
 * radius are quantised to integer thousandths of a millimetre (`Math.round(v · 1000)`)
 * before squaring. Neither `Math.hypot` (not correctly rounded: V8 gives
 * `hypot(3300, 5600) = 6500.000000000001`) nor float squares (`(9.3, 12.4)` squares to
 * `240.25000000000003` against `4 · 7.75² = 240.25`) can then flip a semicircle either
 * way. Every value written with up to 3 decimals — a literal, or an expression that lands
 * on one — is decided exactly; a value carrying more decimals is decided at its nearest
 * 0.001 mm (a 0.0005 mm resolution), still deterministically. A non-finite input, which no
 * lattice holds, falls back to the plain float comparison.
 */
export function arcRadiusCompare(a: Point, b: Point, r: number): -1 | 0 | 1 {
  const q = [a.x, a.y, b.x, b.y, r].map((v) => Math.round(v * ARC_QUANTUM));
  if (!q.every(Number.isFinite)) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const d = 4 * (r * r) - (dx * dx + dy * dy);
    return d < 0 ? -1 : d > 0 ? 1 : 0;
  }
  const [ax, ay, bx, by, R] = q.map((v) => BigInt(v)) as [bigint, bigint, bigint, bigint, bigint];
  const d = 4n * R * R - ((bx - ax) * (bx - ax) + (by - ay) * (by - ay));
  return d < 0n ? -1 : d > 0n ? 1 : 0;
}

/** Is every input exactly a 3 dp value (as a literal like `9.3` parses), i.e. ON the
 *  lattice {@link arcRadiusCompare} decides on, so its verdict is the geometry's own? */
function onArcLattice(a: Point, b: Point, r: number): boolean {
  return [a.x, a.y, b.x, b.y, r].every((v) => Math.round(v * ARC_QUANTUM) / ARC_QUANTUM === v);
}

/**
 * Does a circle of radius `r` reach across the chord `a`–`b`? `arcRadiusCompare ≥ 0`.
 * {@link arcFromChord} decides with the same verdict and the `E_ARC_RADIUS` fix verifies
 * its suggestion with this, so the two cannot disagree. Says nothing about `r ≤ 0`;
 * callers rule that out first.
 */
export function arcRadiusSpans(a: Point, b: Point, r: number): boolean {
  return arcRadiusCompare(a, b, r) >= 0;
}

/**
 * The smallest radius on the lattice `n · step` (`step` = the precision the fix PRINTS,
 * or the plan grid when one snaps the radius) that the resolver will accept for the chord
 * `a`–`b` — what `E_ARC_RADIUS`'s machine-applicable fix writes and its message quotes.
 *
 * `effective` maps a candidate to the radius the resolver will actually test once the fix
 * is applied (printed, re-parsed, grid-snapped), and every candidate is checked through
 * {@link arcRadiusSpans} — never trusted from the `hypot` it starts at. Rounding half the
 * chord to the NEAREST printed unit (what the fix used to do) undershoots about half the
 * time, so applying the fix raised the same error again. The start is `ceil(hypot/2 /
 * step)`, which is normally the answer or one step above it; the walks down (at most 4
 * steps) and up (at most 64) only correct that start, and their bounds guarantee
 * termination whatever `effective` does. If the upward bound were ever exhausted the
 * caller would get a radius that still fails — the fix-convergence test exists to catch it.
 */
export function smallestSpanningRadius(
  a: Point,
  b: Point,
  step: number,
  effective: (r: number) => number = (r) => r,
): number {
  const accepts = (n: number): boolean => {
    const r = effective(n * step);
    return r > 0 && arcRadiusSpans(a, b, r);
  };
  let n = Math.max(1, Math.ceil(minArcRadius(a, b) / step));
  for (let i = 0; i < 4 && n > 1 && accepts(n - 1); i++) n--;
  for (let i = 0; i < 64 && !accepts(n); i++) n++;
  return n * step;
}

/**
 * Solve the arc through `a`→`b` of radius `r` turning `dir`, taking the long way
 * round when `major`. Closed-form: the centre is on the chord's perpendicular
 * bisector at `sqrt(r² − (c/2)²)` from the midpoint, on the side the rotational
 * direction puts it.
 *
 * Returns `null` when `r` is smaller than half the chord (no such circle) or the
 * chord is degenerate — the caller raises the diagnostic; this never throws.
 *
 * ## The radius test is exact, never a hypot
 *
 * Whether `r` reaches is {@link arcRadiusCompare}: `4·r²` against `dx² + dy²`, in
 * `BigInt` on the 0.001 mm lattice. A test on `hypot / 2` refused exact semicircles on
 * Pythagorean chords (`hypot(3300, 5600)` is `6500.000000000001` on V8), and a test on
 * float squares does the same on decimal ones (`(9.3, 12.4)` with `r = 7.75`).
 *
 * The EXACT TIE (verdict 0 with every input ON the lattice, so the tie is the authored
 * geometry's, the semicircle) is built from that same verdict: the chord is taken as `2r`,
 * so the centre offset is exactly 0 and the sweep exactly π, whichever way `hypot`
 * rounded — rounding up used to refuse it, rounding down drew the centre off the midpoint
 * (by up to ~5e-4 mm on the chords measured) and, for `major`, a 25-chord "semicircle".
 * A lattice tie between values that carry more decimals is only a tie at 0.001 mm, so it
 * keeps the float construction below. Off the tie the chord stays `Math.hypot`, byte-for-byte the construction
 * every accepted arc had before (`describe()` prints `bbox_outer` unrounded, so even a
 * one-ulp change of chord would move it). An accepted near-tie whose float half-chord
 * still exceeds `r` (a value off the lattice, or a `hypot` that over-rounds) is caught by
 * the clamps below: `h` floors at 0 and `asin` at 1, so it builds the semicircle, never NaN.
 */
export function arcFromChord(a: Point, b: Point, r: number, dir: ArcDir, major: boolean): Arc | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (!(len > 0) || !(r > 0)) return null;
  const verdict = arcRadiusCompare(a, b, r);
  if (verdict < 0) return null;
  const r2 = r * r;
  const chord = verdict === 0 && onArcLattice(a, b, r) ? 2 * r : len;
  const half = chord / 2;
  // Clockwise keeps the centre on the RIGHT of travel; `major` swaps to the other
  // candidate centre (the long way round one way IS the short way round the other).
  // `(-dy, dx)` is 90° clockwise from the travel direction — the same rotation
  // `normal()` in ../geometry.js applies — and `k` folds the offset distance and the
  // normalisation into ONE scale factor, which keeps the residue on a symmetric chord
  // (where the centre should land on a round number) down at ~1e-13 mm instead of
  // compounding two divisions. Nine orders below `fmt()`'s 0.005 mm, but free.
  const side = (dir === "cw") !== major ? 1 : -1;
  const h = Math.sqrt(Math.max(0, r2 - half * half));
  const k = (side * h) / chord;
  const center = { x: (a.x + b.x) / 2 - dy * k, y: (a.y + b.y) / 2 + dx * k };
  // Magnitude from the chord (exact, no atan2 round-trip): 2·asin(half/r), or its
  // complement for the major arc. Clamped so a chord of exactly 2r yields π.
  const minor = 2 * Math.asin(Math.min(1, half / r));
  const mag = major ? TAU - minor : minor;
  return {
    center,
    r,
    a,
    b,
    sweep: (dir === "cw" ? 1 : -1) * mag,
    start: Math.atan2(a.y - center.y, a.x - center.x),
  };
}

/**
 * The arc of a FULL circle, as one `Arc` running clockwise from its east point.
 * Used by the circular room so a circle and an arc edge tessellate through the same
 * code path (and therefore the same vertex count rule).
 */
export function fullCircleArc(center: Point, r: number): Arc {
  const east = { x: center.x + r, y: center.y };
  return { center, r, a: east, b: east, sweep: TAU, start: 0 };
}

/** Arc length in mm — `r·|θ|`, exact. */
export function arcLength(arc: Arc): number {
  return arc.r * Math.abs(arc.sweep);
}

/** Number of tessellation chords: a fixed angular step, from integer arithmetic. */
export function arcSteps(arc: Arc): number {
  // The `- 1e-9` keeps a sweep that is an exact multiple of the step (a semicircle is
  // 24.000000000000004 steps in binary) off the next integer.
  return Math.max(ARC_MIN_STEPS, Math.ceil(deg(Math.abs(arc.sweep)) / ARC_STEP_DEG - 1e-9));
}

/** The point at parameter `t` ∈ [0,1] along the arc (0 = `a`, 1 = `b`). */
export function arcPointAt(arc: Arc, t: number): Point {
  if (t <= 0) return arc.a;
  if (t >= 1) return arc.b;
  const th = arc.start + arc.sweep * t;
  return { x: arc.center.x + arc.r * Math.cos(th), y: arc.center.y + arc.r * Math.sin(th) };
}

/**
 * The arc as a polyline of `arcSteps(arc) + 1` vertices. The FIRST and LAST are the
 * authored endpoints verbatim, so a tessellated ring closes exactly on the chord ends
 * and adjacent segments never leave a sub-ulp gap.
 */
export function arcTessellate(arc: Arc): Point[] {
  const n = arcSteps(arc);
  const out: Point[] = [arc.a];
  for (let i = 1; i < n; i++) out.push(arcPointAt(arc, i / n));
  out.push(arc.b);
  return out;
}

/**
 * A concentric arc `delta` mm outward (`+` = away from the centre). Inward it goes no further than the
 * centre: the inner face of a curve tighter than half its wall's thickness is that point (`r` 0).
 */
export function arcOffset(arc: Arc, delta: number): Arc {
  const r = Math.max(0, arc.r + delta);
  const push = (p: Point): Point => {
    const vx = p.x - arc.center.x;
    const vy = p.y - arc.center.y;
    const l = Math.hypot(vx, vy) || 1;
    return { x: arc.center.x + (vx / l) * r, y: arc.center.y + (vy / l) * r };
  };
  return { center: arc.center, r, a: push(arc.a), b: push(arc.b), sweep: arc.sweep, start: arc.start };
}

/**
 * Signed offset from the arc's start angle to the angle of `p`, expressed in the
 * arc's own rotational direction and normalised into `[0, 2π)`. `≤ |sweep|` means the
 * radial through `p` is inside the swept range.
 *
 * Exported because it is the ONE rule that says where a point sits along a curve:
 * `arcContainsRay`, `arcParamAt` and the curved-wall band measurement in
 * `./arc-band.ts` all read it, so "how far round is this?" cannot be answered two ways.
 * Multiply by `arc.r` for the along-run coordinate in millimetres (arc length).
 */
export function arcAngleOffset(arc: Arc, p: Point): number {
  const th = Math.atan2(p.y - arc.center.y, p.x - arc.center.x);
  const d = (arc.sweep >= 0 ? th - arc.start : arc.start - th) % TAU;
  return d < 0 ? d + TAU : d;
}

/** Is the radial through `p` inside the arc's swept range? (Endpoints count.) */
export function arcContainsRay(arc: Arc, p: Point): boolean {
  return arcAngleOffset(arc, p) <= Math.abs(arc.sweep);
}

/**
 * Distance from `p` to the arc — `| |p−centre| − r |` when the radial through `p`
 * falls inside the sweep, else the nearer endpoint. The exact analogue of
 * {@link import("../geometry.js").distPointToSegment} for a curved edge, so nearest-host
 * attribution treats a curve the same way it treats a straight run. No trig beyond one
 * `atan2` in the containment test; no tessellation.
 */
export function distPointToArc(p: Point, arc: Arc): number {
  if (arcContainsRay(arc, p)) return Math.abs(Math.hypot(p.x - arc.center.x, p.y - arc.center.y) - arc.r);
  return Math.min(Math.hypot(p.x - arc.a.x, p.y - arc.a.y), Math.hypot(p.x - arc.b.x, p.y - arc.b.y));
}

/**
 * Unit tangent at `p`, pointing in the arc's direction of travel (`a` → `b`). The
 * radial direction rotated 90° the way the sweep turns — so a door on a curve reads
 * its host's direction exactly as a door on a straight wall does, and every
 * traversal-relative rule (`hinge left/right`, `side left/right`, the swing normal)
 * keeps its existing meaning.
 */
export function arcTangentAt(arc: Arc, p: Point): Point {
  const vx = p.x - arc.center.x;
  const vy = p.y - arc.center.y;
  const l = Math.hypot(vx, vy) || 1;
  const s = arc.sweep >= 0 ? 1 : -1;
  // `normal(u)` = (−u.y, u.x) is 90° clockwise on screen == the +sweep travel direction.
  return { x: (s * -vy) / l, y: (s * vx) / l };
}

/** Parameter `t` ∈ [0,1] of the point on the arc nearest `p` (clamped to the ends). */
export function arcParamAt(arc: Arc, p: Point): number {
  const mag = Math.abs(arc.sweep);
  if (mag === 0) return 0;
  const off = arcAngleOffset(arc, p);
  if (off <= mag) return off / mag;
  // Outside the sweep: snap to whichever end the radial is nearer, the long way round.
  return TAU - off < off - mag ? 0 : 1;
}

/**
 * The arc's extreme points: its two endpoints plus every axis extreme (centre ± r on
 * each axis) whose radial lies inside the sweep. Closed-form — the bulge of a curve is
 * never approximated by its tessellation when sizing a page or a spatial-index cell.
 */
export function arcExtremes(arc: Arc): Point[] {
  const c = arc.center;
  const out: Point[] = [arc.a, arc.b];
  for (const p of [
    { x: c.x + arc.r, y: c.y },
    { x: c.x, y: c.y + arc.r },
    { x: c.x - arc.r, y: c.y },
    { x: c.x, y: c.y - arc.r },
  ]) {
    if (arcContainsRay(arc, p)) out.push(p);
  }
  return out;
}

/**
 * The arc split into sub-arcs of at most {@link ARC_PIECE_DEG}, each emitted as one
 * `{t:"arc"}` scene primitive.
 *
 * Why split at all: the Scene's `arc` primitive carries no large-arc flag (the SVG and
 * PDF serializers hardcode `0`, and the DXF one calls `minorArcDegrees`), because until
 * now the only arc in the language was a 90° door swing. Rather than widen a primitive
 * every backend already agrees on, a long curve is cut into unambiguously MINOR pieces —
 * which is exact (each piece is a real arc of the same circle, sharing endpoints), keeps
 * all four backends byte-identical on every existing plan, and still emits TRUE arcs, so
 * a curved wall face is never faceted.
 */
export function arcPieces(arc: Arc): Array<{ center: Point; r: number; start: Point; end: Point; sweep: 0 | 1 }> {
  const n = arcPieceCount(arc.sweep);
  const sweepFlag: 0 | 1 = arc.sweep >= 0 ? 1 : 0;
  const out: Array<{ center: Point; r: number; start: Point; end: Point; sweep: 0 | 1 }> = [];
  for (let i = 0; i < n; i++) {
    out.push({
      center: arc.center,
      r: arc.r,
      start: arcPointAt(arc, i / n),
      end: arcPointAt(arc, (i + 1) / n),
      sweep: sweepFlag,
    });
  }
  return out;
}

/** How many pieces {@link arcPieces} cuts a sweep of `sweep` radians into: one per started 120°. */
export function arcPieceCount(sweep: number): number {
  return Math.max(1, Math.ceil(deg(Math.abs(sweep)) / ARC_PIECE_DEG - 1e-9));
}

/**
 * The angular span an opening `width` wide, centred at `at`, takes out of a wall that runs along
 * `arc`: the ONE rule the joinery's cut (`openingCut`, `./band.ts`) and every drawing of a door,
 * window or opening on a curve read, so the drawn jambs stand exactly on the cut's jambs.
 *
 * The opening spans its width by ARC LENGTH on the wall's centreline (`r`), so its half-angle is
 * `width / 2 / r`, capped at π, about the angle `thc` of `at`. `th0` is the jamb behind on the
 * run (the one `hinge left` names) and `th1` the one ahead: `dir` is the way the angle grows along
 * the run, `+1` for a clockwise (`sweep > 0`) arc.
 */
export interface ArcOpeningSpan {
  center: Point;
  r: number;
  dir: 1 | -1;
  thc: number;
  half: number;
  th0: number;
  th1: number;
}

/**
 * SPIKE (RM9.625): how a doorway's two jambs stand on a curved wall. Absent: radial, `width` an arc length on the
 * centreline (ADR 0018). `parallel`: both along the normal at the door's centre, `width` apart. `clear`: radial,
 * the narrow face's chord `width` long.
 */
export type JambForm = "parallel" | "clear";

/** SPIKE: the half-angle from the doorway's centre to its jamb at radius `rho`. */
export function jambHalf(arc: Arc, width: number, thickness: number, form: JambForm | undefined, rho = arc.r): number {
  const a = width / 2;
  const at = form === "parallel" ? rho : form === "clear" ? arc.r - thickness / 2 : 0;
  if (!form) return Math.min(Math.PI, a / arc.r);
  return at > 0 && a < at ? Math.asin(a / at) : Math.PI / 2;
}

/** SPIKE: does a `width` wide straight-sided hole reach both faces? Not where half of it passes the narrow face's radius. */
export const jambsFit = (arc: Arc, width: number, thickness: number, form: JambForm | undefined): boolean =>
  !form || width / 2 < arc.r - thickness / 2;

/** {@link ArcOpeningSpan} of an opening `width` wide at `at` on a wall along `arc`. */
export function arcOpeningSpan(arc: Arc, at: Point, width: number, half0?: number): ArcOpeningSpan {
  const dir = arc.sweep >= 0 ? 1 : -1;
  const thc = Math.atan2(at.y - arc.center.y, at.x - arc.center.x);
  const half = half0 ?? Math.min(Math.PI, width / 2 / arc.r);
  return { center: arc.center, r: arc.r, dir, thc, half, th0: thc - dir * half, th1: thc + dir * half };
}

/** The point at angle `th` (radians, `atan2` sense) and radius `r` about `c`. */
export function polarPoint(c: Point, th: number, r: number): Point {
  return { x: c.x + r * Math.cos(th), y: c.y + r * Math.sin(th) };
}

/**
 * The concentric arc of radius `r` across an opening's span: from jamb `th0` to jamb `th1` along
 * the run, or back from `th1` to `th0` when `reversed`. Its ends are the jambs' own points, built
 * from the jamb angles (never from `start + sweep`), so a face drawn across the span ends exactly
 * where the cut's face does.
 */
export function spanArc(s: ArcOpeningSpan, r: number, reversed = false): Arc {
  const [from, to] = reversed ? [s.th1, s.th0] : [s.th0, s.th1];
  return {
    center: s.center,
    r,
    a: polarPoint(s.center, from, r),
    b: polarPoint(s.center, to, r),
    sweep: (reversed ? -s.dir : s.dir) * 2 * s.half,
    start: from,
  };
}

/**
 * The poché band of a `thickness`-thick wall following this arc, as one closed ring:
 * the outer offset arc out, the inner offset arc back. The ends are extended along the
 * end tangents by half the thickness so the band square-caps into an adjoining
 * straight run exactly the way {@link import("../geometry.js").segmentRectangle} does.
 *
 * Tessellated — a FILL has to be a polygon for every backend (and for the boolean
 * layer), while the visible FACES stay true arcs. That split is deliberate: a 7.5°
 * chord's sagitta is `r(1−cos 3.75°)` ≈ r/467 (19 mm on a 9 m radius), well under a hatch tile.
 */
export function arcBandRing(arc: Arc, thickness: number): Point[] {
  const half = thickness / 2;
  const outer = arcTessellate(arcOffset(arc, half));
  const inner = arcTessellate(arcOffset(arc, -half));
  const tA = arcTangentAt(arc, arc.a);
  const tB = arcTangentAt(arc, arc.b);
  const capA = (p: Point): Point => ({ x: p.x - tA.x * half, y: p.y - tA.y * half });
  const capB = (p: Point): Point => ({ x: p.x + tB.x * half, y: p.y + tB.y * half });
  const ring: Point[] = [];
  ring.push(capA(outer[0]!));
  for (let i = 1; i < outer.length - 1; i++) ring.push(outer[i]!);
  ring.push(capB(outer[outer.length - 1]!));
  ring.push(capB(inner[inner.length - 1]!));
  for (let i = inner.length - 2; i > 0; i--) ring.push(inner[i]!);
  ring.push(capA(inner[0]!));
  return ring;
}

/** Radius call-out text in the GB/T form: `R6000`. */
export const radiusText = (r: number, fmt: (n: number) => string): string => `R${fmt(r)}`;
/** Diameter call-out text in the GB/T form: `φ12000`. */
export const diameterText = (r: number, fmt: (n: number) => string): string => `φ${fmt(2 * r)}`;

/** Degrees of an arc's sweep (unsigned) — for diagnostics and tests. */
export const arcSweepDegrees = (arc: Arc): number => Math.abs(deg(arc.sweep));

/** Radians helper re-exported for the circle-room tessellation step count. */
export const degToRad = rad;
