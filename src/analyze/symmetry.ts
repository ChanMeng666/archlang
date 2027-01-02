/**
 * The plan's SYMMETRY GROUP and its REPETITION, as facts — `describe(src, { facts:
 * ["symmetry"] })`. Opt-in: nothing here runs unless a caller asks for it.
 *
 * ## The group
 *
 * A plan's symmetry group is its stabiliser in the plane's rectilinear isometry group
 * D4 ⋉ Z² — the group `place` already acts by (`src/algebra/d4.ts`, `src/frame.ts`). A
 * finite non-empty set has no non-trivial translational symmetry, so its stabiliser fixes
 * a point and is conjugate to a subgroup of D4. Every D4 element maps an axis-aligned box
 * to an axis-aligned box, so a symmetry maps the set's box onto itself and fixes the box's
 * centre `c`. The only candidates are therefore the seven non-identity `g_c(p) = c + L(p − c)`,
 * and each is TESTED, never assumed.
 *
 * **The "never a bounding box" law.** The box is used for one thing: to ENUMERATE the
 * candidate centre, which is a necessary condition only. Every reported symmetry is then
 * VERIFIED ON THE SHAPE, by exact equality of the whole labelled record set with its image,
 * and no position anywhere is derived from the box. A shape the box would mislead (an L, a
 * courtyard) is simply one whose candidates fail the test. That is also why `centre` is
 * reported ONLY for a layer with a non-trivial group: there it is the fixed point every
 * verified element shares — a fact of the shape. On a `C1` layer it would be nothing but
 * the box's midpoint, so it is omitted.
 *
 * ## Exactness
 *
 * Everything is compared in DOUBLED, CENTRED coordinates: with `P = 2p` and
 * `2C = min P + max P`, `u = 2P − 2C = 4(p − c)`, where the candidate `g_c` becomes the
 * linear map `u ↦ L·u` — a signed permutation, so integer inputs stay integers and the
 * comparison is EXACT, even when the centre sits on a half (or quarter) millimetre. That
 * holds whenever every coordinate is a multiple of half a millimetre, which is every
 * grid-snapped plan. Otherwise (an
 * oblique host's jamb, an arc centre) the layer is compared at {@link fmt4} precision —
 * the "same bytes" quantum `src/elements/glyph-chirality.ts` uses — applied to the
 * MAGNITUDE so the quantiser commutes with the sign flips `L` makes; there is no tolerance
 * constant of this module's own, and the layer says which case it was (`exact`).
 *
 * ## Layers, each reported on its own
 *
 *  - `shell` — the walls in MAXIMAL-LINE NORMAL FORM (the maximal lines of Stiny's shape
 *    algebra; Krishnamurti 1980): collinear segments of one thickness that overlap or touch
 *    are merged along their carrier line, so how an author split a wall into statements does
 *    not matter. Arcs stay arcs (centre, endpoints, turning sense). Label: the wall
 *    thickness — and ONLY the thickness: a wall's category, material and hatch are not read,
 *    as the equivariance oracle's drawing tier excludes hatch fills (a hatch is laid on page
 *    axes and does not turn with the building).
 *  - `rooms` — each room's floor (a rectangle's or polygon's ring with collinear vertices
 *    removed, a circle's centre and radius), labelled by its `uses` — the room's function,
 *    never its label text. A room with no `uses` clause gets `roomUses`' fallback, the one
 *    `describe().rooms[].uses` reports: its uses classified from its label, or from its id
 *    when it has no label — so two untagged rooms named "Bed 1" and "Kitchen" differ.
 *  - `full` — everything the plan DRAWS as building: the rooms, every opening (a door's
 *    handed choices as the drawing reads them — hinge side and swing, slide side, a sliding
 *    door's track, a panel's face, how far a non-hinged panel is drawn open; see
 *    {@link doorRec}; a window's and a cased opening's jambs and width), the furniture
 *    (footprint, category, the back vector when the catalogue gives the symbol a back, and
 *    the handedness of a HANDED symbol — asked of the drawing itself, `glyph-chirality.ts`'s
 *    predicate, and flipped by a reflection), the vertical runs (footprint, kind, the
 *    direction the frame-carried tail edge gives, a stair's break-line hand), the columns,
 *    floor voids and roof outlines (footprints), the ground surfaces (ring and kind, and a
 *    balcony's railed edges) and the fences (each run's segments, by style). Dimensions are
 *    in no layer: a dimension is annotation about the building, not part of it.
 *
 * A furniture piece is compared on those attributes, not on its drawn marks, so a symbol
 * with more symmetry than its attributes say can only make the answer SMALLER, never
 * larger.
 *
 * ## Repetition
 *
 * Translational runs (the translation part of a frieze group, the way Szalinski reads a
 * CAD program's loops): three or more CONGRUENT rooms — same floor, same `uses`, same
 * furniture laid out the same way, up to a translation — whose positions, sorted by
 * `(y, x)`, have a constant first difference. And alternating MIRROR runs (a terrace: A,
 * mirror-A, A, mirror-A), where each room is the exact reflection of the one before it
 * about an axis-parallel line and the lines are evenly spaced. Runs are cut GREEDILY:
 * scanning in `(y, x)` order, each run is extended as far as its first difference holds and
 * the next run starts after it, so runs are maximal-first and never overlap — five rooms at
 * offsets 0, 1, 2, 4, 6 report `[0, 1, 2]` and not `[2, 4, 6]`.
 *
 * The caller's step meter pays for the records and their points, the sorts, each ring
 * comparison, and the room pairs and containment probes used to find repeats.
 *
 * Pure, synchronous, deterministic. Integer arithmetic throughout (BigInt where a cross
 * product could pass 2^53); no trig, no clock, no randomness.
 */

import { pieceMid } from "../outline-reads.js";
import { chargeSteps } from "../expr.js";
import { sortSteps } from "../room-tiling.js";
import type { Point } from "../ast.js";
import { rectRing } from "../geometry/polygon.js";
import type { RDoor, RFurniture, ROpening, RRoom, RWall, RWindow, ResolvedPlan } from "../ir.js";
import { D4_ELEMENTS, type D4, toMatrix, toSpelling, backVectorOfDeg, SIDE_NORMAL } from "../algebra/d4.js";
import { det } from "../algebra/d4-ops.js";
import { fmt4 } from "../num-format.js";
import { arcCutJambs, doorSwing, normal, segmentDirAt, segmentsOfWall } from "../geometry.js";
import { pointInRoomBox, roomBox } from "../analyze.js";
import { roomUses } from "./room-uses.js";
import { fixtureSpec } from "../fixtures-catalog.js";
import { fixtureGlyph } from "../elements/fixtures-glyphs.js";
import { marksEqual, mirrorNode } from "../elements/glyph-chirality.js";
import { stepsBox } from "../elements/outdoor-steps.js";
import type { RenderSizes } from "../scene.js";
import { seatingOf, symbolCabinet } from "../elements/seating.js";
import { channelOf } from "../elements/shower-drain.js";
import { DEFAULT_THEME } from "../theme.js";
import { treadCount } from "../elements/vertical-glyphs.js";
import { flightsOf, isBlockStair, type RVertical, tailEdge, travelVector, verticalsOf } from "../vertical.js";
import { flightRun } from "../vertical-reach.js";
import { hasColumnBox } from "../plugin-shape.js";

// ---------------------------------------------------------------------------
// Output shapes
// ---------------------------------------------------------------------------

/** The subgroup of D4 a layer's stabiliser is, up to conjugacy. */
export type SymmetryGroup = "C1" | "C2" | "C4" | "D1" | "D2" | "D4";

/**
 * A mirror line through the layer's centre, named by the reflection it is:
 *
 *  - `"x"` — the `mirror x` reflection, which negates x: the line is VERTICAL, `x = c.x`;
 *  - `"y"` — `mirror y`, which negates y: the line is HORIZONTAL, `y = c.y`;
 *  - `"diag"` — the line `y − c.y = x − c.x`, top-left to bottom-right on the page (+y down);
 *  - `"antidiag"` — the line `y − c.y = −(x − c.x)`, bottom-left to top-right.
 */
export type MirrorAxis = "x" | "y" | "diag" | "antidiag";

/** One group element in `place`'s own normal-form spelling: reflect in x, then turn. */
export interface SymmetryElement {
  rotate: 0 | 90 | 180 | 270;
  mirror?: "x";
}

/** One layer's symmetry: the stabiliser of its labelled record set. */
export interface LayerSymmetry {
  group: SymmetryGroup;
  /** The one mirror line of a `D1`. */
  axis?: MirrorAxis;
  /** The two mirror lines of a `D2`: `["x","y"]` or `["diag","antidiag"]`. */
  axes?: [MirrorAxis, MirrorAxis];
  /** The fixed point every element turns or reflects about, in plan mm. Absent on a `C1`
   *  layer, where no element fixes a point and it would be only the extent's midpoint. */
  centre?: { x: number; y: number };
  /** Every element of the group, the identity first, in D4's `R^k·Fx^f` index order. */
  elements: SymmetryElement[];
  /** True when every coordinate was a multiple of half a millimetre and the comparison
   *  was exact; false when it was made at `fmt4` precision. */
  exact: boolean;
}

/** A run of ≥3 congruent rooms at a constant offset. */
export interface TranslationRepeat {
  kind: "translate";
  count: number;
  /** The offset from each room to the next, in mm. */
  step: { x: number; y: number };
  /** The rooms, in run order (ascending `(y, x)`). */
  ids: string[];
}

/** A run of ≥3 rooms, each the mirror image of the one before about an evenly spaced
 *  axis-parallel line (A, mirror-A, A, …). */
export interface MirrorRepeat {
  kind: "mirror";
  count: number;
  /** The reflection between neighbours: `"x"` = mirror lines vertical, `"y"` = horizontal. */
  axis: "x" | "y";
  /** The frieze translation: room `i+2` is room `i` moved by this, in mm. */
  step: { x: number; y: number };
  /** The mirror lines between neighbours (their x for axis `"x"`, their y for `"y"`), mm. */
  lines: number[];
  ids: string[];
}

export type Repeat = TranslationRepeat | MirrorRepeat;

/** `describe().symmetry`. Unless omitted, a `null` layer holds nothing. */
export interface SymmetryFacts {
  /** When present the layers and repeats are empty because the plan ran out of steps. */
  omitted?: "budget";
  layers: {
    shell: LayerSymmetry | null;
    rooms: LayerSymmetry | null;
    full: LayerSymmetry | null;
  };
  repeats: Repeat[];
}

// ---------------------------------------------------------------------------
// Records: labelled point tuples the group acts on
// ---------------------------------------------------------------------------

/**
 * How a record's points are compared: `set` unordered, `seq` in order, `head` the first
 * point in place and the rest unordered, `ring` up to a cyclic shift and reversal, `arc` as
 * `[centre, a, b]` traversed in the sense `hand` gives (`+1` clockwise on the sheet), so
 * the same curve traced backwards is the same record.
 */
type Form = "set" | "seq" | "head" | "ring" | "arc";

interface Rec<P> {
  form: Form;
  label: string;
  pts: P[];
  /** A direction carried by the record (a fixture's back): acted on by `L`, never moved. */
  vec?: { x: number; y: number };
  /** A handedness: `+1`/`−1`, flipped by every reflection. */
  hand?: 1 | -1;
}

/** An integer point in the layer's working unit. */
interface IP {
  x: number;
  y: number;
}

const pk = (p: IP): string => `${p.x},${p.y}`;

/**
 * Two candidates for the least rotation. After k equal tokens a mismatch rules out
 * the losing start AND its next k starts (compare the same two suffixes). Each
 * comparison thus advances a candidate or extends the final tie, at most 3n times.
 * Comparing point tokens preserves string order even for prefixes: the separator
 * space sorts before every character in a coordinate.
 */
function leastRotation(s: readonly string[]): string {
  const n = s.length;
  let i = 0;
  let j = 1;
  let k = 0;
  while (i < n && j < n && k < n) {
    chargeSteps(1);
    const a = s[(i + k) % n]!;
    const b = s[(j + k) % n]!;
    if (a === b) {
      k++;
      continue;
    }
    if (a > b) {
      i += k + 1;
      if (i === j) i++;
    } else {
      j += k + 1;
      if (i === j) j++;
    }
    k = 0;
  }
  const start = Math.min(i, j);
  chargeSteps(n);
  return s.slice(start).concat(s.slice(0, start)).join(" ");
}

/** The least spelling over both traversal directions, materialising only the two winners. */
export function ringKey(pts: readonly IP[]): string {
  chargeSteps(pts.length);
  const s = pts.map(pk);
  const forward = leastRotation(s);
  const backward = leastRotation(s.reverse());
  return forward < backward ? forward : backward;
}

function recKey(r: Rec<IP>): string {
  chargeSteps(1 + (r.form === "ring" ? 0 : r.pts.length));
  let body: string;
  switch (r.form) {
    case "set":
      body = r.pts.map(pk).sort().join(" ");
      break;
    case "seq":
      body = r.pts.map(pk).join(" ");
      break;
    case "ring":
      body = ringKey(r.pts);
      break;
    case "head":
      body = `${pk(r.pts[0]!)} ; ${r.pts.slice(1).map(pk).sort().join(" ")}`;
      break;
    case "arc": {
      const [c, a, b] = r.pts as [IP, IP, IP];
      body = (r.hand === -1 ? [c, b, a] : [c, a, b]).map(pk).join(" ");
      break;
    }
  }
  const vec = r.vec ? `|v${r.vec.x},${r.vec.y}` : "";
  const hand = r.hand !== undefined && r.form !== "arc" ? `|h${r.hand}` : "";
  return `${r.label}|${r.form}|${body}${vec}${hand}`;
}

/** `+ 0` turns a `-0` a matrix entry produced back into `0`, so no key ever reads `-0`. */
const act = (g: D4, p: IP): IP => {
  const [a, b, c, d] = toMatrix(g);
  return { x: a * p.x + b * p.y + 0, y: c * p.x + d * p.y + 0 };
};

function actRec(g: D4, r: Rec<IP>): Rec<IP> {
  chargeSteps(r.pts.length);
  return {
    form: r.form,
    label: r.label,
    pts: r.pts.map((p) => act(g, p)),
    ...(r.vec ? { vec: act(g, r.vec) } : {}),
    ...(r.hand !== undefined ? { hand: (r.hand * det(g)) as 1 | -1 } : {}),
  };
}

// ---------------------------------------------------------------------------
// Quantisation
// ---------------------------------------------------------------------------

/**
 * The working-unit integer of a doubled coordinate `v`: `v` itself when the layer is
 * exact, else `v` at {@link fmt4} precision scaled to an integer — rounded on the
 * MAGNITUDE, so `q(−v) = −q(v)` and the quantiser commutes with every signed permutation.
 */
function quantiser(exact: boolean): (v: number) => number {
  if (exact) return (v) => v + 0;
  return (v) => {
    const m = Math.round(Number(fmt4(Math.abs(v))) * 1e4);
    return v < 0 ? -m : m;
  };
}

/** mm per working unit: a doubled coordinate is half a mm; `fmt4` scales by 1e4 more. */
const unitMm = (exact: boolean): number => (exact ? 0.5 : 0.5e-4);

/** A mm figure as the facts channel prints it — through `fmt4`, never a raw float. */
const mm = (v: number): number => Number(fmt4(v));

interface Frame0 {
  /** min + max of the doubled coordinates `P = 2p`: `2C = 4c`. */
  c2: { x: number; y: number };
  exact: boolean;
  q(v: number): number;
}

/** Largest doubled coordinate a layer is measured at (1e4 · 4 · 2e300 stays finite). */
const MAX_SYMMETRY_COORD = 2e300;

/** The candidate centre (doubled) and the precision of a layer, from its raw points. */
function frameOf(raw: readonly Rec<Point>[]): Frame0 | null {
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  let exact = true;
  for (const r of raw) {
    chargeSteps(2 * r.pts.length); // Frame scan and centring.
    for (const p of r.pts) {
      const X = 2 * p.x;
      const Y = 2 * p.y;
      if (!Number.isFinite(X) || !Number.isFinite(Y)) return null;
      if (!Number.isInteger(X) || !Number.isInteger(Y)) exact = false;
      if (X < minX) minX = X;
      if (Y < minY) minY = Y;
      if (X > maxX) maxX = X;
      if (Y > maxY) maxY = Y;
    }
  }
  if (minX === Infinity) return null;
  // The working integers are `4p` and, in a non-exact layer, `1e4` times that again, then
  // `BigInt` of them. A coordinate near the double range overflows those to Infinity/NaN,
  // and `BigInt(NaN)` throws. Past this magnitude no layer is measured (no drawing is
  // anywhere near it), so no symmetry fact is reported for it rather than a throw.
  if (!(Math.max(-minX, -minY, maxX, maxY) <= MAX_SYMMETRY_COORD)) return null;
  return { c2: { x: minX + maxX, y: minY + maxY }, exact, q: quantiser(exact) };
}

/**
 * A raw record in the layer's centred integer working coordinates `u = 2P − 2C`, where
 * `P = 2p` is the doubled coordinate and `2C = min P + max P` — i.e. `u = 4(p − c)`. For a
 * whole-mm plan that is the doubled `2(p − c)` scheme scaled once more; the extra factor is
 * what keeps a half-mm plan (whose `2C` can be odd) on integers too.
 */
function centred(f: Frame0, r: Rec<Point>): Rec<IP> {
  const u = (p: Point): IP => ({ x: f.q(4 * p.x - f.c2.x), y: f.q(4 * p.y - f.c2.y) });
  return {
    form: r.form,
    label: r.label,
    pts: r.pts.map(u),
    ...(r.vec ? { vec: r.vec } : {}),
    ...(r.hand !== undefined ? { hand: r.hand } : {}),
  };
}

// ---------------------------------------------------------------------------
// The stabiliser
// ---------------------------------------------------------------------------

/** The mirror line each reflection `R^k·Fx` fixes, indexed by `k`. */
const AXIS_OF_K: readonly MirrorAxis[] = ["x", "antidiag", "y", "diag"];

function classify(els: readonly D4[]): Pick<LayerSymmetry, "group" | "axis" | "axes"> {
  const reflections = els.filter((g) => g.f === 1);
  switch (els.length) {
    case 1:
      return { group: "C1" };
    case 2:
      return reflections.length === 0 ? { group: "C2" } : { group: "D1", axis: AXIS_OF_K[reflections[0]!.k]! };
    case 4:
      if (reflections.length === 0) return { group: "C4" };
      return { group: "D2", axes: reflections.some((g) => g.k === 0) ? ["x", "y"] : ["diag", "antidiag"] };
    default:
      return { group: "D4" };
  }
}

/** The stabiliser of a record set that is already in centred working coordinates. */
function stabiliser(recs: readonly Rec<IP>[]): D4[] {
  const keys = (rs: readonly Rec<IP>[]): string => rs.map(recKey).sort().join("\n");
  chargeSteps(D4_ELEMENTS.length * sortSteps(recs.length));
  const base = keys(recs);
  return D4_ELEMENTS.filter((g) => (g.k === 0 && g.f === 0) || keys(recs.map((r) => actRec(g, r))) === base);
}

function layerSymmetry(f: Frame0, recs: readonly Rec<IP>[]): LayerSymmetry {
  const els = stabiliser(recs);
  return {
    ...classify(els),
    // The verified fixed point — only when some element fixes it (see the module header).
    ...(els.length > 1 ? { centre: { x: mm(f.c2.x / 4), y: mm(f.c2.y / 4) } } : {}),
    elements: els.map((g) => toSpelling(g)),
    exact: f.exact,
  };
}

// ---------------------------------------------------------------------------
// The shell: walls in maximal-line normal form
// ---------------------------------------------------------------------------

const gcd = (a: number, b: number): number => {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y) [x, y] = [y, x % y];
  return x;
};

/**
 * Merge collinear, same-label segments that overlap or touch into maximal segments.
 * Each carrier line is keyed by its primitive integer direction (sign-normalised) and its
 * constant `d × p` — exact, in BigInt, so an oblique line never rounds.
 */
function maximalLines(segs: readonly { label: string; a: IP; b: IP }[]): Rec<IP>[] {
  const lines = new Map<string, { label: string; ivs: { t: bigint; u: bigint; a: IP; b: IP }[] }>();
  for (const s of segs) {
    let dx = s.b.x - s.a.x;
    let dy = s.b.y - s.a.y;
    if (dx === 0 && dy === 0) continue;
    const k = gcd(dx, dy);
    dx /= k;
    dy /= k;
    if (dx < 0 || (dx === 0 && dy < 0)) {
      dx = -dx;
      dy = -dy;
    }
    const DX = BigInt(dx);
    const DY = BigInt(dy);
    const c = DX * BigInt(s.a.y) - DY * BigInt(s.a.x);
    const ta = DX * BigInt(s.a.x) + DY * BigInt(s.a.y);
    const tb = DX * BigInt(s.b.x) + DY * BigInt(s.b.y);
    const key = `${s.label}|${dx},${dy}|${c}`;
    const iv = ta <= tb ? { t: ta, u: tb, a: s.a, b: s.b } : { t: tb, u: ta, a: s.b, b: s.a };
    const line = lines.get(key);
    if (line) line.ivs.push(iv);
    else lines.set(key, { label: s.label, ivs: [iv] });
  }
  const out: Rec<IP>[] = [];
  for (const { label, ivs } of lines.values()) {
    chargeSteps(sortSteps(ivs.length));
    ivs.sort((p, q) => (p.t < q.t ? -1 : p.t > q.t ? 1 : 0));
    let cur = { ...ivs[0]! };
    for (const iv of ivs.slice(1)) {
      if (iv.t <= cur.u) {
        if (iv.u > cur.u) {
          cur.u = iv.u;
          cur.b = iv.b;
        }
      } else {
        out.push({ form: "set", label, pts: [cur.a, cur.b] });
        cur = { ...iv };
      }
    }
    out.push({ form: "set", label, pts: [cur.a, cur.b] });
  }
  return out;
}

function shellSymmetry(walls: readonly RWall[]): LayerSymmetry | null {
  const straight: { label: string; a: Point; b: Point }[] = [];
  const arcs: Rec<Point>[] = [];
  for (const w of walls) {
    chargeSteps(w.points.length);
    const label = `wall t=${fmt4(w.thickness)}`;
    for (const s of segmentsOfWall(w)) {
      if (s.arc) {
        arcs.push({ form: "arc", label, pts: [s.arc.center, s.arc.a, s.arc.b], hand: s.arc.sweep < 0 ? -1 : 1 });
      } else straight.push({ label, a: s.a, b: s.b });
    }
  }
  const raw: Rec<Point>[] = [
    ...straight.map((s): Rec<Point> => ({ form: "seq", label: s.label, pts: [s.a, s.b] })),
    ...arcs,
  ];
  const f = frameOf(raw);
  if (!f) return null;
  const segs = straight.map((s) => {
    const [a, b] = centred(f, { form: "seq", label: s.label, pts: [s.a, s.b] }).pts as [IP, IP];
    return { label: s.label, a, b };
  });
  return layerSymmetry(f, [...maximalLines(segs), ...arcs.map((r) => centred(f, r))]);
}

// ---------------------------------------------------------------------------
// Rooms, openings, furniture
// ---------------------------------------------------------------------------

const usesLabel = (r: RRoom): string => `room ${[...roomUses(r)].sort().join(",")}`;

/** A room's floor as raw points: its ring, or a circle's centre and four extremes. */
function floorRec(r: RRoom): Rec<Point> {
  const label = usesLabel(r);
  if (r.circle) {
    const { c, r: R } = r.circle;
    const pts = [c, { x: c.x + R, y: c.y }, { x: c.x - R, y: c.y }, { x: c.x, y: c.y + R }, { x: c.x, y: c.y - R }];
    return { form: "set", label, pts };
  }
  if (r.poly) return { form: "ring", label, pts: r.poly };
  const { x, y } = r.at;
  const { w, h } = r.size;
  return {
    form: "ring",
    label,
    pts: rectRing({ x, y, w, h }),
  };
}

/**
 * Keep the first-removable-vertex order, including at the seam and when only
 * three points remain. A splice changes only its two neighbours. Check the head
 * first (deleting the tail can change it), then resume at the earliest untested
 * interior vertex. A deletion backs up at most one position, so the scan is linear.
 */
export function reduceRing(pts: readonly IP[]): IP[] {
  chargeSteps(pts.length);
  const ring = pts.filter((p, i) => {
    const n = pts[(i + 1) % pts.length]!;
    return p.x !== n.x || p.y !== n.y;
  });
  let size = ring.length;
  if (size <= 3) return ring;
  chargeSteps(2 * size);
  const prev = ring.map((_, i) => (i + size - 1) % size);
  const next = ring.map((_, i) => (i + 1) % size);
  const straight = (i: number): boolean => {
    chargeSteps(1);
    const a = ring[prev[i]!]!;
    const b = ring[i]!;
    const c = ring[next[i]!]!;
    return BigInt(b.x - a.x) * BigInt(c.y - b.y) === BigInt(b.y - a.y) * BigInt(c.x - b.x);
  };
  let head = 0;
  let cursor = 1;
  while (size > 3 && cursor !== head) {
    const i = straight(head) ? head : cursor;
    if (i !== head && !straight(i)) {
      cursor = next[i]!;
      continue;
    }
    const left = prev[i]!;
    const right = next[i]!;
    next[left] = right;
    prev[right] = left;
    next[i] = -1;
    size--;
    if (i === head) {
      head = right;
      if (cursor === head) cursor = next[head]!;
    } else cursor = left === head ? right : left;
  }
  chargeSteps(ring.length);
  return ring.filter((_, i) => next[i] !== -1);
}

const tidy = (r: Rec<IP>): Rec<IP> => (r.form === "ring" ? { ...r, pts: reduceRing(r.pts) } : r);

/** The two jambs of an opening of `width` centred on `at` along its host, or `[at]`: on a curved
 *  host the cut's (`arcCutJambs`, where the drawing puts them and a door's leaves hang, card ARC1b). */
export function jambs(at: Point, width: number, host: RDoor["host"], straight = false, form?: RDoor["jambs"]): Point[] {
  if (!host) return [at];
  const cut = straight ? null : arcCutJambs(host, at, width, form);
  if (cut) return cut;
  const d = segmentDirAt(host, at);
  const hw = width / 2;
  return [
    { x: at.x - d.x * hw, y: at.y - d.y * hw },
    { x: at.x + d.x * hw, y: at.y + d.y * hw },
  ];
}

/**
 * A door as the points that carry each of its HANDED choices, read the way the drawing
 * reads them (`geometry.ts`'s `doorSwing`, `elements/door-panels.ts`):
 *
 *  - `hinged` — `[hinge jamb, far jamb, open leaf's tip]`, the very points `doorSwing` draws;
 *  - `sliding`, `glazed_sliding` — `[slide-side jamb, other jamb, tip]`, the tip one width off the
 *    slide-side jamb on the FIXED PANEL'S TRACK side: `slide` times the wall's left normal,
 *    reversed by `RDoor._mirror`. `swing` draws nothing here, so it is not read. The exception is
 *    `glazed_sliding` with `slide both`: its moving pair runs on the `swing` face, so its record is
 *    `[tip, jamb, jamb]` with the jambs unordered, as a `double` door's;
 *  - `barn` / `bifold` — `[slide-side jamb, other jamb, tip]`, the tip on the `swing` face
 *    (the face the panel hangs on / folds toward);
 *  - `pocket` — `[slide-side jamb, other jamb]`: the cavity's side; the symbol is symmetric
 *    across the wall line, so the face is not read;
 *  - `garage` — `[tip, jamb, jamb]` with the jambs unordered: the overhead projection's face
 *    and nothing along the wall, which the symbol is symmetric about; the jambs alone with `lift
 *    vertical`, which draws no projection;
 *  - `double` — the same: its two leaves mirror each other across the doorway's centre, so
 *    only the face they open to is handed.
 *
 * So a reflection that swaps any of those choices is seen, and one the drawing ignores is not.
 * The label carries the kind and width, and — for the five kinds whose panel is DRAWN at a
 * travel fraction (`sliding`, `glazed_sliding`, `barn`, `bifold`, `pocket`) — that fraction,
 * `open`, with the renderer's own default of 0.5: two sliders at different `open` draw different
 * panels.
 */
function doorRec(d: RDoor): Rec<Point> {
  const kind = d.doorKind ?? "hinged";
  const drawnOpen =
    kind === "sliding" || kind === "glazed_sliding" || kind === "barn" || kind === "bifold" || kind === "pocket";
  const both = d.slide === "both";
  const label = `door ${kind} w=${fmt4(d.width)}${drawnOpen ? ` open=${fmt4(d.open ?? 0.5)}` : ""}${both ? " slide=both" : ""}${d.lift ? ` lift=${fmt4(d.lift.depth)}` : ""}${d.leaf === undefined ? "" : ` leaf=${fmt4(d.leaf)}`}`;
  const swing = doorSwing(d);
  if (swing) return { form: "seq", label, pts: [swing.hinge, swing.farJamb, swing.leafEnd] };
  if (!d.host) return { form: "set", label, pts: [d.at] };
  const dir = segmentDirAt(d.host, d.at);
  const n = normal(dir);
  const hw = d.width / 2;
  const s = d.slide === "right" ? 1 : -1;
  // On a curved host (a `double` door; every other non-hinged kind is refused there) the jambs are
  // the cut's, where its leaves hang (`arcCutJambs`, card ARC1b): `p` ahead on the run when `s = 1`.
  const cut = arcCutJambs(d.host, d.at, d.width, d.jambs);
  const p = cut ? cut[s > 0 ? 1 : 0] : { x: d.at.x + dir.x * hw * s, y: d.at.y + dir.y * hw * s };
  const o = cut ? cut[s > 0 ? 0 : 1] : { x: d.at.x - dir.x * hw * s, y: d.at.y - dir.y * hw * s };
  const face = d.swing === "in" ? n : { x: -n.x, y: -n.y };
  const off = (from: Point, v: Point): Point => ({ x: from.x + v.x * d.width, y: from.y + v.y * d.width });
  // A `slide both` pair (card RM9.144) is symmetric about the door's centre line: a pocket pair
  // across the wall line too, so its record is the unordered jambs; a barn pair is handed only by
  // its face, and a glazed pair only by its moving panels' track, on that same face:
  // the record a `double` door uses.
  if (both)
    return kind === "pocket"
      ? { form: "set", label, pts: [p, o] }
      : { form: "head", label, pts: [off(d.at, face), p, o] };
  switch (kind) {
    case "sliding":
    case "glazed_sliding": {
      const track = d._mirror ? -s : s;
      return { form: "seq", label, pts: [p, o, off(p, { x: n.x * track, y: n.y * track })] };
    }
    case "pocket":
      return { form: "seq", label, pts: [p, o] };
    // A `double` door's two leaves mirror each other across the doorway's centre, so like a
    // garage door it reads only its face, the side both leaves open to.
    case "garage":
      if (d.lift?.depth === 0) return { form: "set", label, pts: [p, o] };
      return { form: "head", label, pts: [off(d.at, face), p, o] };
    case "double":
      return { form: "head", label, pts: [off(d.at, face), p, o] };
    default:
      return { form: "seq", label, pts: [p, o, off(p, face)] };
  }
}

/**
 * A window as its jambs: unordered, because a plain window, and a kind with no hinge or none
 * written, draws no hand, and ordered hinged jamb first when `hinge` is written (`window.ts`'s
 * `kindMarks` draws the mark on that jamb alone). The label carries a written kind.
 */
function windowRec(w: RWindow): Rec<Point> {
  const label = `window ${w.windowKind ? `${w.windowKind} ` : ""}w=${fmt4(w.width)}`;
  // A window run to a corner keeps its straight drawing on a curve (`window.ts`'s `arcHost`), so
  // its jambs stay the tangent's.
  const pts = jambs(w.at, w.width, w.host, w._corner !== undefined, w.jambs);
  if (w.hinge === undefined) return { form: "set", label, pts };
  return { form: "seq", label, pts: w.hinge === "left" ? pts : [...pts].reverse() };
}

/**
 * A vertical run as its footprint, labelled by kind (and a stair's `dir` and flight width,
 * which change what it draws), carrying:
 *
 *  - `vec` — the way its arrow or chevrons point, `travelVector` off the tail edge the frame
 *    carried (`RStair._tail`); for a lift, the outward normal of its entry edge, which is
 *    what the nav grid opens;
 *  - `hand` — a stair's break line, the one handed part of its symbol: `runFrame` is a
 *    proper rotation for every tail edge, so the drawn chirality is exactly `RStair._mirror`.
 *    An escalator's chevrons and a lift's diagonals are mirror-symmetric, so they carry none.
 *
 * A block stair is one record per flight, with that flight's travel, and one per landing, so its
 * turn is read from what the frame carried: its bounding box would read a stair and its mirror as
 * the same thing.
 */
function verticalRecs(v: RVertical): Rec<Point>[] {
  if (!isBlockStair(v)) return [verticalRec(v)];
  chargeSteps(v.landings.length + v.flights.length);
  const landings = v.landings.map(
    (l): Rec<Point> => ({
      form: "set",
      label: `stair landing w=${fmt4(v.width)}`,
      pts: boxRing(l.at, l.size),
      // Where the stair ends on winders no flight after them carries the turn, so the way off does.
      ...(l.exit ? { vec: { x: SIDE_NORMAL[l.exit].x, y: SIDE_NORMAL[l.exit].y } } : {}),
    }),
  );
  return [...flightsOf(v).map(verticalRec), ...landings];
}

function verticalRec(v: RVertical): Rec<Point> {
  const { x, y } = v.at;
  const { w, h } = v.size;
  const label =
    v.kind === "stair"
      ? `stair ${v.dir} w=${fmt4(v.width)}`
      : v.kind === "escalator"
        ? `escalator ${v.dir}`
        : "elevator";
  // A flight whose written `risers` draw other treads than its run would is no image of one that differs.
  const run = flightRun(v);
  const counted = v.kind === "stair" && v._risers !== undefined ? treadCount(run, v._risers) : undefined;
  const treads = counted === undefined || counted === treadCount(run) ? "" : ` treads=${counted}`;
  const vec = v.kind === "elevator" ? SIDE_NORMAL[tailEdge(v)] : travelVector(v);
  return {
    form: "set",
    label: label + treads,
    pts: rectRing({ x, y, w, h }),
    vec: { x: vec.x, y: vec.y },
    ...(v.kind === "stair" ? { hand: v._mirror ? -1 : 1 } : {}),
  };
}

/** An axis-aligned rectangle (top-left + size) as a closed ring. */
export const boxRing = (at: Point, size: { w: number; h: number }): Point[] =>
  rectRing({ x: at.x, y: at.y, w: size.w, h: size.h });

/**
 * The rest of what the plan draws as building, each as its footprint — like a piece of
 * furniture with no back: a column's and a floor void's rectangle, a roof's ring, a ground
 * surface's ring (its box, or its polygon) labelled by kind with a balcony's railed edges
 * as edge records of their own, and a fence as the segments of its run labelled by style.
 *
 * What their symbols draw inside the footprint is symmetric enough not to add a hand: a
 * void's two diagonals, a roof's dashed ring, a column's fill. A fence's posts are spaced
 * evenly along each SEGMENT from both ends alike and tick both sides, so a segment is
 * compared unordered, and segments are NOT merged into maximal lines — the post pitch is
 * per segment, so a run split at a vertex draws differently from one that is not. A ground
 * surface's hatch is laid on page axes, and its `label` text is not read (as a room's is
 * not).
 */
function drawnRecs(ir: ResolvedPlan): Rec<Point>[] {
  const out: Rec<Point>[] = [];
  for (const e of ir.elements) {
    switch (e.kind) {
      case "column":
        if (hasColumnBox(e)) out.push({ form: "ring", label: "column", pts: boxRing(e.at, e.size) });
        break;
      case "void":
        out.push({ form: "ring", label: "void", pts: e.poly ?? boxRing(e.at, e.size) });
        break;
      case "roof":
        if (e.ring.length >= 3) out.push({ form: "ring", label: "roof", pts: e.ring });
        break;
      // A roof window draws its footprint, a rectangle with no hand.
      case "roof_window":
        if (e.footprint.length === 4) out.push({ form: "ring", label: "roof_window", pts: e.footprint });
        break;
      case "outdoor": {
        const ring = e.poly ?? boxRing(e.at, e.size);
        out.push({ form: "ring", label: `outdoor ${e.surface}`, pts: ring });
        if (e.rail && !e.poly) {
          const [tl, tr, br, bl] = boxRing(e.at, e.size) as [Point, Point, Point, Point];
          const edge = { top: [tl, tr], right: [tr, br], bottom: [br, bl], left: [bl, tl] } as const;
          for (const side of e.rail) out.push({ form: "set", label: "rail", pts: [...edge[side]] });
        }
        // The steps' footprint, and the edge the arrow points at, which says which way they leave the surface.
        const box = stepsBox(e);
        if (box && e.steps) {
          const [tl, tr, br, bl] = boxRing({ x: box.x, y: box.y }, box) as [Point, Point, Point, Point];
          const edge = { top: [tl, tr], right: [tr, br], bottom: [br, bl], left: [bl, tl] } as const;
          out.push({ form: "ring", label: `steps ${e.steps.dir} ${e.steps.risers}`, pts: [tl, tr, br, bl] });
          out.push({ form: "set", label: "steps foot", pts: [...edge[e.steps.side]] });
        }
        break;
      }
      case "fence": {
        const label = `fence ${e.style}`;
        chargeSteps(e.points.length);
        const pts = e.points;
        const segs: [Point, Point][] = [];
        for (let i = 0; i + 1 < pts.length; i++) segs.push([pts[i]!, pts[i + 1]!]);
        if (e.closed && pts.length > 2) segs.push([pts[pts.length - 1]!, pts[0]!]);
        for (const [a, b] of segs) if (a.x !== b.x || a.y !== b.y) out.push({ form: "set", label, pts: [a, b] });
        break;
      }
      // Recorded by {@link symmetryFacts} itself (walls, rooms, doors, windows, openings,
      // furniture; the stairs and lifts through `verticalsOf`; a `walls from rooms` statement
      // through the walls it derives), or not building (a dimension, a section mark).
      case "wall":
      case "room":
      case "door":
      case "window":
      case "opening":
      case "furniture":
      case "dim":
      case "stair":
      case "elevator":
      case "escalator":
      case "walls":
      case "section":
      // A route is no part of the building: it is drawn only when shown, and never read here.
      case "route":
        break;
      default: {
        // A new element kind with no case fails the typecheck here.
        const unhandled: never = e;
        void unhandled;
        break;
      }
    }
  }
  return out;
}

/** Pen sizes for the handedness question. Glyph GEOMETRY never reads them (they are paint
 *  only), so any value asks the same question of the drawing. */
const HAND_SIZES: RenderSizes = {
  refDim: 1,
  wallStroke: 1,
  thin: 1,
  roomFont: 1,
  areaFont: 1,
  dimFont: 1,
  furnFont: 1,
  margin: 1,
  hatchGap: 1,
};

/**
 * Is the symbol this piece draws HANDED — different from its own mirror image? Asked of
 * the drawing in its back-on-top frame at this footprint, exactly the question the
 * renderer asks before it reflects a mirrored instance (`glyph-chirality.ts`).
 */
function handed(f: RFurniture): boolean {
  const deg = f.rotate ?? 0;
  const swap = deg === 90 || deg === 270;
  const pw = swap ? f.size.h : f.size.w;
  const ph = swap ? f.size.w : f.size.h;
  const cx = f.at.x + f.size.w / 2;
  const cy = f.at.y + f.size.h / 2;
  const r = { x: cx - pw / 2, y: cy - ph / 2, w: pw, h: ph };
  const nodes = fixtureGlyph(f.category, r, DEFAULT_THEME, HAND_SIZES, f._seating && symbolCabinet(f._seating, r));
  if (!nodes) return false;
  return !marksEqual(
    nodes,
    nodes.map((n) => mirrorNode(n, cx)),
  );
}

function furnitureRec(f: RFurniture): Rec<Point> {
  // An outline draws no symbol, so it has no back and no hand.
  // The stools along an island's side are drawn whichever way it is, so a reflection must keep them too.
  const stools = seatingOf(f)?.centres ?? [];
  if (f.poly) return { form: "set", label: `furniture ${f.category}`, pts: [...f.poly, ...stools] };
  const { x, y } = f.at;
  const { w, h } = f.size;
  const spec = fixtureSpec(f.category);
  return {
    form: "set",
    label: `furniture ${f.category}`,
    pts: [...rectRing({ x, y, w, h }), ...stools, ...(f._drain ? channelOf(f).ring : [])],
    ...(spec && spec.symmetric !== true ? { vec: backVectorOfDeg(f.rotate ?? 0) } : {}),
    ...(handed(f) ? { hand: f._mirror ? -1 : 1 } : {}),
  };
}

// ---------------------------------------------------------------------------
// Repetition
// ---------------------------------------------------------------------------

interface Motif {
  id: string;
  /** Translation-invariant key: the floor and furniture relative to {@link anchor}. */
  key: number;
  /** Keys of the motif reflected by `Fx` and by `Fy`, re-anchored. */
  mirrorKey: { x: number; y: number };
  /** The least `(y, x)` point of the floor — a vertex of the shape, never a box corner. */
  anchor: IP;
  /** The same for the reflected motifs (in reflected coordinates). */
  mirrorAnchor: { x: IP; y: IP };
}

const lessYX = (a: IP, b: IP): boolean => a.y < b.y || (a.y === b.y && a.x < b.x);

function motifOf(id: string, floor: Rec<IP>, furn: readonly Rec<IP>[], keys: Map<string, number>): Motif {
  const view = (flip: "x" | "y" | null): { key: number; anchor: IP } => {
    const m = (p: IP): IP => (flip === "x" ? { x: -p.x + 0, y: p.y } : flip === "y" ? { x: p.x, y: -p.y + 0 } : p);
    chargeSteps(2 * floor.pts.length + sortSteps(furn.length));
    const fl = floor.pts.map(m);
    let anchor = fl[0]!;
    for (const p of fl) if (lessYX(p, anchor)) anchor = p;
    const rel = (p: IP): IP => ({ x: p.x - anchor.x, y: p.y - anchor.y });
    const move = (r: Rec<IP>): Rec<IP> => {
      const moved: Rec<IP> = { ...r, pts: r.pts.map((p) => rel(m(p))) };
      if (r.vec) moved.vec = m(r.vec);
      if (flip && r.hand !== undefined) moved.hand = -r.hand as 1 | -1;
      return moved;
    };
    const key = [recKey(move(floor)), ...furn.map((r) => recKey(move(r))).sort()].join("\n");
    // Look up reflected classes by integer, even for long, nearly identical rings.
    if (!keys.has(key)) keys.set(key, keys.size);
    return { key: keys.get(key)!, anchor };
  };
  const plain = view(null);
  const mx = view("x");
  const my = view("y");
  return {
    id,
    key: plain.key,
    mirrorKey: { x: mx.key, y: my.key },
    anchor: plain.anchor,
    mirrorAnchor: { x: mx.anchor, y: my.anchor },
  };
}

/**
 * Split a sorted sequence greedily into maximal runs whose consecutive differences of
 * `pos` are all equal, keeping the runs of at least `min` (≥ 2) items.
 */
function constantRuns<T>(items: readonly T[], pos: (t: T) => IP, min: number): T[][] {
  const runs: T[][] = [];
  let i = 0;
  while (i + min - 1 < items.length) {
    const a = pos(items[i]!);
    const b = pos(items[i + 1]!);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    let j = i + 1;
    while (j + 1 < items.length) {
      const p = pos(items[j]!);
      const q = pos(items[j + 1]!);
      if (q.x - p.x !== dx || q.y - p.y !== dy) break;
      j++;
    }
    if (j - i + 1 >= min) {
      runs.push(items.slice(i, j + 1));
      i = j + 1;
    } else i++;
  }
  return runs;
}

function repeatsOf(rooms: readonly RRoom[], furniture: readonly RFurniture[]): Repeat[] {
  if (rooms.length < 3) return [];
  // Which room each piece belongs to: its declared `in <room>`, else the first room whose
  // FLOOR holds the footprint's centre (the poly-aware test, never a room's box).
  const boxes = rooms.map((r) => ({ id: r.id, box: roomBox(r) }));
  const owned = new Map<string, RFurniture[]>(rooms.map((r) => [r.id, []]));
  for (const f of furniture) {
    if (f.poly) chargeSteps(f.poly.length);
    const c = pieceMid(f);
    const owner =
      f.room !== undefined && owned.has(f.room)
        ? f.room
        : boxes.find(({ box }) => {
            chargeSteps(box.poly?.length ?? 1);
            return pointInRoomBox(c, box);
          })?.id;
    if (owner !== undefined) owned.get(owner)!.push(f);
  }
  chargeSteps(rooms.length + furniture.length);
  const floors = rooms.map(floorRec);
  const furnRecs = new Map<string, Rec<Point>[]>(rooms.map((r) => [r.id, owned.get(r.id)!.map(furnitureRec)]));
  const all = [...floors, ...[...furnRecs.values()].flat()];
  // Uncentred doubled coordinates: a repeat is about offsets, not a centre.
  let exact = true;
  for (const r of all) {
    chargeSteps(2 * r.pts.length);
    for (const p of r.pts) if (!Number.isInteger(2 * p.x) || !Number.isInteger(2 * p.y)) exact = false;
  }
  const q = quantiser(exact);
  const unit = unitMm(exact);
  const ip = (r: Rec<Point>): Rec<IP> => tidy({ ...r, pts: r.pts.map((p) => ({ x: q(2 * p.x), y: q(2 * p.y) })) });
  const keys = new Map<string, number>();
  const motifs = rooms.map((r, i) => motifOf(r.id, ip(floors[i]!), furnRecs.get(r.id)!.map(ip), keys));

  const out: Repeat[] = [];
  chargeSteps(5 * sortSteps(motifs.length)); // One class sort per member and two sorts per axis.
  const byYX = (a: Motif, b: Motif): number => a.anchor.y - b.anchor.y || a.anchor.x - b.anchor.x;

  // Translational runs, per congruence class, in first-occurrence (source) order.
  const classes = new Map<number, Motif[]>();
  for (const m of motifs) {
    const c = classes.get(m.key);
    if (c) c.push(m);
    else classes.set(m.key, [m]);
  }
  for (const members of classes.values()) {
    if (members.length < 3) continue;
    for (const run of constantRuns([...members].sort(byYX), (m) => m.anchor, 3)) {
      const a = run[0]!.anchor;
      const b = run[1]!.anchor;
      out.push({
        kind: "translate",
        count: run.length,
        step: { x: mm((b.x - a.x) * unit), y: mm((b.y - a.y) * unit) },
        ids: run.map((m) => m.id),
      });
    }
  }

  // Alternating mirror runs. `b` is the `Fx`-image of `a` about the vertical line whose
  // doubled-unit position is `L/2` when b's motif IS a's reflected motif and b's anchor is
  // a's reflected anchor moved by `(L, 0)` — i.e. no offset across the line.
  for (const axis of ["x", "y"] as const) {
    const along = (p: IP): number => (axis === "x" ? p.x : p.y);
    const across = (p: IP): number => (axis === "x" ? p.y : p.x);
    const next = new Map<string, { to: Motif; line: number }>();
    const hasPrev = new Set<string>();
    chargeSteps(motifs.length); // One reflected class lookup per room on this axis.
    for (const a of [...motifs].sort(byYX)) {
      const key = a.mirrorKey[axis];
      if (key === a.key) continue; // A self-mirror would repeat by translation.
      const candidates = classes.get(key);
      if (!candidates) continue;
      // Class members retain source order, including ties for the nearest mirror.
      const ra = a.mirrorAnchor[axis];
      let best: { to: Motif; line: number } | null = null;
      chargeSteps(candidates.length);
      for (const b of candidates) {
        if (across(b.anchor) !== across(ra)) continue;
        const L = along(b.anchor) - along(ra); // = twice the line's doubled position
        if (along(b.anchor) <= along(a.anchor)) continue;
        if (!best || L < best.line) best = { to: b, line: L };
      }
      if (best && !hasPrev.has(best.to.id)) {
        next.set(a.id, best);
        hasPrev.add(best.to.id);
      }
    }
    for (const start of [...motifs].sort(byYX)) {
      if (hasPrev.has(start.id) || !next.has(start.id)) continue;
      const chain: Motif[] = [start];
      const lines: number[] = [];
      for (let cur = next.get(start.id); cur; cur = next.get(cur.to.id)) {
        chain.push(cur.to);
        lines.push(cur.line);
      }
      // Runs of evenly spaced lines — n lines bound n + 1 rooms, so two lines (three
      // rooms) is the shortest run. Reflecting about the lines at `l₀/2` and `l₁/2` in
      // turn is the translation `l₁ − l₀`: the frieze step from room i to room i + 2.
      const idx = lines.map((l, i) => ({ i, p: { x: l, y: 0 } }));
      for (const span of constantRuns(idx, (e) => e.p, 2)) {
        const first = span[0]!.i;
        const members = chain.slice(first, first + span.length + 1);
        const ls = span.map((e) => lines[e.i]!);
        const period = mm((ls[1]! - ls[0]!) * unit);
        out.push({
          kind: "mirror",
          count: members.length,
          axis,
          step: axis === "x" ? { x: period, y: 0 } : { x: 0, y: period },
          lines: ls.map((l) => mm((l / 2) * unit)),
          ids: members.map((m) => m.id),
        });
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

/** The symmetry facts of one resolved storey. */
export function symmetryFacts(ir: ResolvedPlan): SymmetryFacts {
  chargeSteps(1 + ir.elements.length + ir.walls.length);
  // Authored walls in source order, then the walls `walls from rooms` derived (never elements).
  const walls = [
    ...ir.elements.filter((e): e is RWall => e.kind === "wall"),
    ...ir.walls.filter((w) => w._derived !== undefined),
  ];
  const rooms = ir.elements.filter((e): e is RRoom => e.kind === "room");
  const doors = ir.elements.filter((e): e is RDoor => e.kind === "door");
  const windows = ir.elements.filter((e): e is RWindow => e.kind === "window");
  const openings = ir.elements.filter((e): e is ROpening => e.kind === "opening");
  const furniture = ir.elements.filter((e): e is RFurniture => e.kind === "furniture");

  const roomRecs = rooms.map(floorRec);
  const fullRecs: Rec<Point>[] = [
    ...roomRecs,
    ...doors.map(doorRec),
    ...windows.map(windowRec),
    ...openings.map(
      (o): Rec<Point> => ({
        form: "set",
        label: `opening w=${fmt4(o.width)}`,
        pts: jambs(o.at, o.width, o.host, false, o.jambs),
      }),
    ),
    ...furniture.map(furnitureRec),
    ...verticalsOf(ir).flatMap(verticalRecs),
    ...drawnRecs(ir),
  ];
  const tidyLayer = (raw: readonly Rec<Point>[]): LayerSymmetry | null => {
    const f = frameOf(raw);
    return f
      ? layerSymmetry(
          f,
          raw.map((r) => tidy(centred(f, r))),
        )
      : null;
  };
  return {
    layers: {
      shell: shellSymmetry(walls),
      rooms: tidyLayer(roomRecs),
      full: tidyLayer(fullRecs),
    },
    repeats: repeatsOf(rooms, furniture),
  };
}
