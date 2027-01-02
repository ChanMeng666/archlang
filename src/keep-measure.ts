/**
 * What measures a plan's `keep` statements once it is resolved (all but `keep site …`, `src/keep-site.ts`):
 * a keep moves nothing, so no drawing reads this. The resolver (`src/ir.ts`) is handed it as
 * {@link KEEP_MEASURES} and never imports it. Each measure charges the step meter before it runs (`src/keep.ts`, "Budget").
 * Apart because the playground's compiler chunk takes whole files (`src/compile-path.ts`): the embed page,
 * which shows a drawing and no keep's verdict, loads this with a source that writes one (card RM9.627).
 */
import { an } from "./article.js";
import type { KeepNode, KeepRef, Point } from "./ast.js";
import type { diag as makeDiagnostic } from "./diag.js";
import type { Diagnostic, RelatedSpan, Span } from "./diagnostics.js";
import { type Frame, tp } from "./frame.js";
import { chargeSteps, idHint, notOffered, stepSite, tryChargeAdvice } from "./expr.js";
import { segmentsOfWall, type WallSegment } from "./geometry.js";
import type { RColumn, RRoom, RVoid, ResolvedElement, ResolvedPlan, RWall } from "./ir.js";
import { capFirst, makeNaming, type Naming, type NameableRoom, nameableOf } from "./naming.js";
import { indexedRooms, storeyRooms, type StoreyRooms, type WallRun, wallRunPhrase } from "./keep-naming.js";
import { decimalPair, fmt3, fmtHalfLattice as mmText, plainDigits } from "./num-format.js";
import { diffH, figures, halfOfCentre } from "./keep-figures.js";
import { axisRead, COMPASS_DATUM_ALIASES, type DatumWord } from "./room-datums.js";
import { keepFormText, keepRefText } from "./statement-print-placed.js";
import { boardedFlight, isVertical } from "./vertical.js";
import { classifyLabelUses } from "./vocabulary.js";
import { kindsWith } from "./elements/facets.js";
import { droppedForErrorValue } from "./ir/side-tables.js";
import { hasColumnBox } from "./plugin-shape.js";
import { nameOrId } from "./element-name.js";
import {
  lattice,
  refsOf,
  type WallScan,
  type KeepRecord,
  halfOf,
  datumWordName,
  type KeepResidual,
  type KeepResult,
  noteKeepIds,
  FORM_WORDS,
  KEEP_LAYOUT_NOTE,
  keepGradeOf,
  type StackedStorey,
  type KeepAt,
} from "./keep.js";
import { measureOpening, near } from "./opening-measure.js";
import { clearSpan, wallScan } from "./keep-clear.js";

/**
 * Where each element a broken keep names was placed (AF7), as related spans of its
 * `W_KEEP_VIOLATED`: a root element at its own statement ("`w1` placed here"), an element of a
 * `place`d instance at the `place … as <name>` statement that made the instance ("`east` placed
 * here"), never at the component body, whose one statement every instance shares. One note per
 * root statement and per instance, so two elements of one instance are one note and `east.shell`
 * beside `west.shell` are two (as are `east.inner` and `west.inner`, whose one `place` statement is in
 * the component body: two notes there, each naming its instance). A keep is written only in the
 * compiled source (one in a component body is measured per instance, `src/ir/instance-keeps.ts`), so a
 * statement that came in through an `import` gets no note (AF1's same-file rule): a root element
 * with a `file`. An instance whose `place` is in a module is noted at the nearest enclosing `place`
 * in the compiled source (`p1.inner` at `place pair() as p1`, "`p1` placed here"), and two
 * instances noted at one such `place` are one note. Bounded by the keep's own targets
 * (`MAX_KEEP_TARGETS`), which the measure has already charged; nothing is allocated per element of
 * the plan, and an instance's `place` is read from the resolver's frames ({@link KeepStoreyCtx.placeOf}).
 */
function placedSpans(ix: StoreyIndex, node: KeepNode, placeOf: KeepStoreyCtx["placeOf"]): RelatedSpan[] | undefined {
  const out: RelatedSpan[] = [];
  // What each note is one of: the instance path it names, or a root statement's start.
  const seen: (string | number)[] = [];
  for (const ref of refsOf(node)) {
    const id = ref.t === "room" ? ref.room : ref.t === "el" ? ref.id : undefined;
    const e = id === undefined ? undefined : ix.byId.get(id);
    if (!e) continue;
    const at =
      e._instance !== undefined
        ? placeOf?.(e._instance)
        : e._file === undefined && e.span
          ? { span: e.span, instance: undefined }
          : undefined;
    if (!at) continue;
    const key = at.instance ?? at.span.start;
    if (seen.includes(key)) continue;
    seen.push(key);
    out.push({ span: at.span, message: `\`${at.instance ?? id}\` placed here` });
  }
  return out.length > 0 ? out : undefined;
}

// ---- measuring one storey ------------------------------------------------------------------

/** What measuring one storey's keeps needs from the resolver. */
export interface KeepStoreyCtx {
  ir: Pick<ResolvedPlan, "elements" | "walls" | "axes">;
  /** Its `status demolish` walls (B3a): drawn, and in no measure. */
  demolished: readonly RWall[];
  /** The ids the error value took (AF3), as this frame names them. */
  gone: readonly string[];
  /** Set for the keeps of one `place`d instance: its frame, and the storey's rooms. A message names a
   *  room as the plan shows it, and a clear span, the same length in every frame, is read in plan
   *  coordinates, where the walls that cut it may be the plan's or another instance's. */
  instance?: { frame: Frame; storey(read: typeof indexedRooms): StoreyRooms };
  /** The walls a clear span is cut by: the whole storey's, scanned once. */
  scan(read: typeof wallScan): WallScan;
  grid: number;
  snap(v: number): number;
  /** Whether `id` is an element id the author wrote (never an auto id). */
  authored(id: string): boolean;
  /** The `place` statement that made instance `instance` (its dotted path), or the nearest
   *  enclosing one when that is in a module, and the instance it made: where a broken keep notes
   *  the instance's elements (AF7). Absent when no `place` on the path is in the compiled source. */
  placeOf?(instance: string): { span: Span; instance: string } | undefined;
  /** Compass words alias the frame words (a root plan whose `north` is `up`), and why not. */
  compass: { aliases: boolean; why: string };
  /** The storey, on a multi-storey plan (the results carry it). */
  level?: number;
  /** The storey a message names an unlabelled room on: set only when the plan has two or more. */
  namingLevel?: number;
  /** Report (and charge) one diagnostic. */
  diag(d: Diagnostic, rec: KeepRecord): void;
}

/**
 * An oblique straight segment, read across itself: its direction on the 0.001 mm lattice, reduced by
 * the gcd and turned a quarter so that x > 0, is its normal `n` (`+` is right of the line). It is
 * decided on integers, so two segments are parallel exactly when their normals are equal. `len` is
 * the normal's length, by `Math.sqrt` (ADR 0022 §2), `at` where the segment stands on it (mm, signed
 * distance from the origin), and `key` names the normal for the static facts.
 */
interface Oblique {
  n: Point;
  len: number;
  at: number;
  key: string;
}

/** A line a datum names: vertical (its value an x) or horizontal (a y), in half-lattice units; or
 *  an oblique wall's centreline, its value the signed distance from the origin on its normal. */
interface Line {
  /** True on an oblique line too: `+` is right of it, so it is told in a vertical line's words. */
  vertical: boolean;
  /** Set on an oblique wall's line (`align` and `offset` only): the normal it is measured on. */
  oblique?: Oblique;
  h: number;
  /** The value as read (mm, snapped where a datum snaps), and whether it is a centre line: a
   *  residual is the DIFFERENCE of two such values, rounded once ({@link diffH}). */
  raw: number;
  /** A fixed far edge needs the two terms before addition. */
  far?: { start: number; size: number };
  centre: boolean;
  /** How a message names it, and how it refers back to it ("that edge"). */
  phrase: string;
  that: string;
  text: string;
}

// compileWithWalks loads this file on the describe path, where diag.ts must
// stay a type-only dependency. A refusal gets its span only when reported.
type MeasureError = Extract<
  Parameters<typeof makeDiagnostic>[0],
  "E_KEEP_TARGET" | "E_KEEP_MEASURE" | "E_DATUM_COMPASS"
>;
type Refusal = { code: MeasureError; message: string; hint: string; offer?: { id: string; word: string } };

/** The names of an instance's rooms and points as the plan shows them, asked for by its local ones. */
function namesInPlan({
  frame: f,
  storey,
}: NonNullable<KeepStoreyCtx["instance"]>): Pick<StoreyIndex, "naming" | "nameable" | "roomAt" | "nameOf"> {
  const { naming, nameable, roomAt } = storey(indexedRooms);
  const names = nameable.get.bind(nameable);
  return {
    nameable: { get: (id) => names(`${f.prefix}.${id}`) },
    naming: { phrase: (r) => naming.phrase(r), placeAt: (p) => naming.placeAt(tp(f, p)) },
    // A door of the component can open into a room of the plan, or of another instance.
    roomAt: (p) => roomAt(tp(f, p)),
    nameOf: names,
  };
}

/** The storey's index of elements by id, built once and charged once (R13). */
interface StoreyIndex {
  /** The keep being measured. */
  node?: KeepNode;
  byId: Map<string, ResolvedElement>;
  /** The storey's `status demolish` walls (B3a), by id: drawn, but in no analysis, so a keep
   *  naming one is refused by name rather than as an element that could not be placed. */
  demolished: Set<string>;
  naming: StoreyRooms["naming"];
  nameable: Pick<StoreyRooms["nameable"], "get">;
  /** The storey's room under a point of this frame, and how `nameOf` names that room by its own id. */
  roomAt(p: Point): RRoom | undefined;
  nameOf(id: string): NameableRoom | undefined;
}

const EDGE_ORDER = ["left", "top", "right", "bottom"] as const;

/** "A", "A and B", "A, B and C". */
function listWords(xs: readonly string[]): string {
  if (xs.length <= 1) return xs.join("");
  return `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
}
const codeList = (xs: readonly string[]): string => listWords(xs.map((x) => `\`${x}\``));

/** `+` is right of / below; `−` left of / above. */
function sideWord(vertical: boolean, h: number): string {
  return vertical ? (h >= 0 ? "right of" : "left of") : h >= 0 ? "below" : "above";
}
const axisWord = (vertical: boolean): string => (vertical ? "x" : "y");
const signWord = (vertical: boolean): string => (vertical ? "+ is right" : "+ is down");

/** The way a line runs: `x`, `y`, or an oblique line's normal. Lines compare only one way. */
const wayOf = (l: Line): string => l.oblique?.key ?? axisWord(l.vertical);
/** What a line's value is measured on. */
const onWord = (l: Line): string =>
  l.oblique ? `the normal (${l.oblique.n.x}, ${l.oblique.n.y})` : axisWord(l.vertical);
/** The hint of two lines that are not parallel; it says each one's way when either is oblique. */
const twoWays = (a: Line, b: Line, text: string): string =>
  `\`${a.text}\` and \`${b.text}\` in \`${text}\` have two orientations${a.oblique || b.oblique ? `: measured on ${onWord(a)} and on ${onWord(b)}` : ""}`;

function gcd(a: number, b: number): number {
  while (b) [a, b] = [b, a % b];
  return a;
}

/** Where `p` stands on the normal `n` of length `len` (signed distance from the origin). */
const acrossOf = (n: Point, len: number, p: Point): number => (n.x * p.x + n.y * p.y) / len;
/**
 * A straight segment as {@link Oblique}, or undefined when its direction on the lattice runs along x
 * or y (within 0.001 mm of square: no oblique line, and no axis line either). `at` is read between
 * the ends on the lattice, where the normal is decided: at an end as written, a coordinate off the
 * lattice would give each end a distance of its own. One end is picked by its place, not its order,
 * so the arithmetic is the same whichever is written first.
 */
function obliqueOf(s: WallSegment): Oblique | undefined {
  const a = { x: lattice(s.a.x), y: lattice(s.a.y) };
  const b = { x: lattice(s.b.x), y: lattice(s.b.y) };
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (dx === 0 || dy === 0) return undefined;
  const g = gcd(Math.abs(dx), Math.abs(dy)) * Math.sign(dy);
  const n = { x: dy / g, y: -dx / g };
  const len = Math.sqrt(n.x * n.x + n.y * n.y);
  return { n, len, at: acrossOf(n, len, dx > 0 ? a : b) / 1000, key: `n(${n.x},${n.y})` };
}

/**
 * Where an opening's or a piece's centre (doubled, as {@link readPoint} gives it) stands on `o`'s
 * normal. An opening on a wall parallel to `o` stands on that wall's line, so it is read as the
 * line is: its own centre comes from the wall's ends as written, and could be up to 0.0008 mm off
 * the line between the ends on the lattice. One placed further off its wall than that reads where
 * it is.
 */
function acrossPoint(o: Oblique, p: { x: number; y: number; host?: WallSegment | null }): number {
  const v = acrossOf(o.n, o.len, p) / 2;
  const host = p.host && !p.host.arc ? obliqueOf(p.host) : undefined;
  return host?.key === o.key && Math.abs(v - host.at) < 0.001 ? host.at : v;
}

function indexOf(ctx: KeepStoreyCtx): StoreyIndex {
  const { ir } = ctx;
  chargeSteps(ir.elements.length + ir.walls.length + 1);
  const byId = new Map<string, ResolvedElement>();
  for (const e of ir.elements) if (!byId.has(e.id)) byId.set(e.id, e);
  for (const w of ir.walls) if (!byId.has(w.id)) byId.set(w.id, w);
  const demolished = new Set(ctx.demolished.map((w) => w.id));
  const named = ctx.instance ? namesInPlan(ctx.instance) : storeyRooms(ir.elements, ctx.namingLevel);
  return { byId, demolished, nameOf: (id) => named.nameable.get(id), ...named };
}

function roomPhrase(ix: StoreyIndex, r: RRoom): string {
  if (r.label) return `"${r.label}"`;
  const n = ix.nameable.get(r.id);
  return n ? ix.naming.phrase(n) : "an unlabelled room";
}

/** The room under a point of this frame, as the plan names it. */
function roomUnder(ix: StoreyIndex, p: Point): { room: RRoom; id: string; phrase: string } | undefined {
  const r = ix.roomAt(p);
  if (!r) return undefined;
  const n = ix.nameOf(r.id);
  return {
    room: r,
    id: r.id,
    phrase: r.label ? `"${r.label}"` : n ? ix.naming.phrase(n) : "an unlabelled room",
  };
}

function wallPhrase(ix: StoreyIndex, s: WallSegment): string {
  const roomAt = (p: Point) => roomUnder(ix, p);
  const place = (p: Point): string => ix.naming.placeAt(p);
  // Read at the run's midpoint; where neither face probe lands in a room there (two rooms meet
  // at the middle of the run), at its quarter points, each as a short run of the same wall.
  const len = Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y);
  for (const t of [0.5, 0.25, 0.75]) {
    const c = { x: s.a.x + (s.b.x - s.a.x) * t, y: s.a.y + (s.b.y - s.a.y) * t };
    const d = { x: (s.b.x - s.a.x) / 1000, y: (s.b.y - s.a.y) / 1000 };
    const run: WallRun = { ...s, a: { x: c.x - d.x, y: c.y - d.y }, b: { x: c.x + d.x, y: c.y + d.y } };
    if (len === 0) break;
    const off = s.thickness / 2 + 50;
    const nx = -(s.b.y - s.a.y) / len;
    const ny = (s.b.x - s.a.x) / len;
    if (roomAt({ x: c.x + nx * off, y: c.y + ny * off }) || roomAt({ x: c.x - nx * off, y: c.y - ny * off })) {
      return wallRunPhrase(t === 0.5 ? s : run, roomAt, place);
    }
  }
  return wallRunPhrase(s, roomAt, place);
}

/**
 * A door, window or cased opening named by the rooms it serves (never its id): one probe a little
 * past each face of its host at its own position. Between two rooms: "the door between A and B";
 * one room: "the window of A" / "the exterior door into A"; none: its kind and where it stands.
 */
function openingPhrase(ix: StoreyIndex, el: { kind: string; at: Point; host: WallSegment | null }): string {
  const s = el.host;
  if (s) {
    const dx = s.b.x - s.a.x;
    const dy = s.b.y - s.a.y;
    const len = Math.hypot(dx, dy);
    if (len > 0) {
      const off = s.thickness / 2 + 50;
      const a = roomUnder(ix, { x: el.at.x - (dy / len) * off, y: el.at.y + (dx / len) * off });
      const b = roomUnder(ix, { x: el.at.x + (dy / len) * off, y: el.at.y - (dx / len) * off });
      // Rooms, not ids: two rooms of one id (`E_DUP_ID`) are two.
      if (a && b && a.room !== b.room) return `the ${el.kind} between ${a.phrase} and ${b.phrase}`;
      const one = a ?? b;
      if (one)
        return el.kind === "window" ? `the window of ${one.phrase}` : `the exterior ${el.kind} into ${one.phrase}`;
    }
  }
  return `the ${el.kind} ${ix.naming.placeAt(el.at)}`;
}

const wallNoun = (s: WallSegment): string => (s.category === "partition" ? "partition" : "wall");

/** The id a reference names, if it names an element. */
const idOf = (r: KeepRef): string | undefined => (r.t === "room" ? r.room : r.t === "el" ? r.id : undefined);
const renamed = (r: KeepRef, word: string): KeepRef =>
  r.t === "room" ? { ...r, room: word } : r.t === "el" ? { ...r, id: word } : r;

/** `node` with its first reference to `id` written `word`. */
function rewritten(node: KeepNode, id: string, word: string): KeepNode {
  let done = false;
  const put = (r: KeepRef): KeepRef => {
    if (done || idOf(r) !== id) return r;
    done = true;
    return renamed(r, word);
  };
  switch (node.form) {
    case "align":
    case "equal":
      return { ...node, refs: node.refs.map(put) };
    case "offset":
      return { ...node, x: put(node.x), from: put(node.from) };
    case "min-clear":
      return { ...node, room: put(node.room) };
    case "on-axis":
      return { ...node, wall: put(node.wall) };
    case "fixed":
      return { ...node, datum: put(node.datum) };
    default:
      return node;
  }
}

/** Why a name for `id` would leave the keep refused: another one it names is not there to be read either. */
function lostToo(ix: StoreyIndex, ctx: KeepStoreyCtx, refs: readonly KeepRef[], id: string): string | undefined {
  const lost = refs.map(idOf).find((k) => k !== undefined && k !== id && !ix.byId.has(k));
  if (lost === undefined) return undefined;
  return ix.demolished.has(lost)
    ? `no name is offered: \`${lost}\`, which the keep names too, is marked \`status demolish\``
    : ctx.authored(lost)
      ? `no name is offered: \`${lost}\`, which the keep names too, could not be placed`
      : `\`${lost}\` names none either, so no name is offered for one alone: put both right together`;
}

const isRoom = (e: ResolvedElement): boolean => e.kind === "room";
/** What a keep reads besides a wall where a wall's id may stand: a column on an axis, and the element an offset holds. */
const readsToo = (node: KeepNode, ref: KeepRef, e: ResolvedElement): boolean =>
  node.form === "on-axis"
    ? e.kind === "column"
    : node.form === "offset" && ref === node.x && ["door", "window", "opening", "furniture"].includes(e.kind);

/** Look an authored element up, or say why not. */
function lookup(
  ix: StoreyIndex,
  ctx: KeepStoreyCtx,
  id: string,
  text: string,
  /** What the keep can read here. */
  takes?: (e: ResolvedElement) => boolean,
): ResolvedElement | Refusal {
  const el = ix.byId.get(id);
  if (!el && ix.demolished.has(id)) {
    return {
      code: "E_KEEP_TARGET",
      message: "This keep names a wall marked `status demolish`, which stands in no measure of the plan",
      hint: `\`${id}\` in \`${text}\` is demolished: keep a wall that stays, or mark this one \`status existing\``,
    };
  }
  if (!el && ctx.authored(id)) {
    return {
      code: "E_KEEP_TARGET",
      message: "This keep names an element that could not be placed",
      hint: `\`${id}\` in \`${text}\` was written here and dropped (its own error says why)`,
    };
  }
  if (!el) {
    const label = axisRead(id);
    const refs = refsOf(ix.node!);
    chargeSteps(refs.length);
    // A name that would make this reference one the keep has already, and one the keep cannot read, are passed over.
    const mine = refs.find((r) => idOf(r) === id);
    const written = new Set(refs.map(keepRefText));
    let offer: string | undefined;
    const hint =
      lostToo(ix, ctx, refs, id) ??
      idHint(
        id,
        [...ix.byId].flatMap(([k, e]) => (ctx.authored(k) && (!takes || takes(e)) ? [k] : [])),
        (word) => {
          offer = word;
          return `did you mean \`${word}\`?`;
        },
        (c) => mine !== undefined && written.has(keepRefText(renamed(mine, c))),
      );
    return {
      code: "E_KEEP_TARGET",
      message: "This keep names something that is not an authored id on this storey",
      hint:
        label !== undefined
          ? `\`${id}\` in \`${text}\` is how an expression reads an axis: a keep writes \`axis ${label}\``
          : `\`${id}\` in \`${text}\` names no element here${hint ? ` (${hint})` : ""}`,
      ...(offer !== undefined && label === undefined ? { offer: { id, word: offer } } : {}),
    };
  }
  if (!ctx.authored(id)) {
    return {
      code: "E_KEEP_TARGET",
      message: "This keep names an element by an auto id, which renumbers when an earlier element is named",
      hint: `\`${id}\` in \`${text}\` is an assigned id; give the element its own \`id=\` and name that`,
    };
  }
  if (el.kind === "room" && (el as RRoom)._unplaced) {
    return {
      code: "E_KEEP_TARGET",
      message: "This keep names a room that could not be placed",
      hint: `\`${id}\` in \`${text}\` has no position (its own error says why)`,
    };
  }
  return el;
}

/** Does a keep name an element (or a room's datum) dropped for the error value (AF3)? */
function namesGone(node: KeepNode, gone: readonly string[]): boolean {
  chargeSteps(1);
  return refsOf(node).some((r) => (r.t === "el" && gone.includes(r.id)) || (r.t === "room" && gone.includes(r.room)));
}

const isRefusal = (x: unknown): x is Refusal => typeof x === "object" && x !== null && "code" in x && "hint" in x;

/** A straight wall segment of an authored wall, or why it is not one; an oblique one only where
 *  the keep compares lines with each other (`oblique`: `align`, `offset`). */
function wallSegment(
  w: RWall,
  ref: Extract<KeepRef, { t: "el" }>,
  text: string,
  oblique = false,
): WallSegment | Refusal {
  const segs = segmentsOfWall(w);
  let s: WallSegment | undefined;
  if (ref.segment !== undefined) {
    s = segs[ref.segment];
    if (!s) {
      return {
        code: "E_KEEP_TARGET",
        message: `This keep names a wall segment the wall does not have`,
        hint: `\`${ref.id}\` in \`${text}\` has segments 0 to ${fmt3(segs.length - 1)}`,
      };
    }
  } else if (segs.length !== 1) {
    return {
      code: "E_KEEP_MEASURE",
      message: `A wall of ${fmt3(segs.length)} segments has no one line to measure: name one of its segments`,
      hint: `write \`${ref.id} segment <n>\` in \`${text}\` (segments are numbered from 0)`,
    };
  } else s = segs[0]!;
  if (s.arc) {
    return {
      code: "E_KEEP_MEASURE",
      message: "A curved wall segment has no straight line to measure",
      hint: `\`${keepRefText(ref)}\` in \`${text}\` is an arc`,
    };
  }
  const vertical = s.a.x === s.b.x && s.a.y !== s.b.y;
  const horizontal = s.a.y === s.b.y && s.a.x !== s.b.x;
  if (!vertical && !horizontal && !(oblique && obliqueOf(s))) {
    return {
      code: "E_KEEP_MEASURE",
      message: "An oblique wall segment has no vertical or horizontal line to measure",
      hint: `\`${keepRefText(ref)}\` in \`${text}\` runs neither along x nor along y`,
    };
  }
  return s;
}

/** Read a datum (`<d>`) as a line, or say why it is not one. `oblique`: an oblique wall is read
 *  too (`align`, `offset`, which compare lines with each other; never an axis value). */
function readLine(ix: StoreyIndex, ctx: KeepStoreyCtx, ref: KeepRef, text: string, oblique = false): Line | Refusal {
  const written = keepRefText(ref);
  if (ref.t === "axis") {
    const a = ctx.ir.axes?.find((x) => x.label === ref.label);
    if (!a) {
      return {
        code: "E_KEEP_TARGET",
        message: ctx.ir.axes?.length
          ? `This keep names axis ${ref.label}, and no positioning axis has that label`
          : "This keep names a positioning axis, and the plan declares none",
        hint: `\`${written}\` in \`${text}\`; declare it in the plan's \`axes\` block`,
      };
    }
    return {
      vertical: a.axis === "x",
      h: halfOf(a.pos),
      raw: a.pos,
      centre: false,
      phrase: `axis ${a.label}`,
      that: "that axis",
      text: written,
    };
  }
  if (ref.t === "room") {
    let word = ref.word as DatumWord;
    const alias = COMPASS_DATUM_ALIASES[ref.word];
    if (alias !== undefined) {
      if (!ctx.compass.aliases) {
        return {
          code: "E_DATUM_COMPASS",
          message: `\`${ref.word}\` would mean two things here (${ctx.compass.why})`,
          hint: `write \`${ref.room}.${alias}\` in \`${text}\``,
        };
      }
      word = alias;
    }
    const el = lookup(ix, ctx, ref.room, text, isRoom);
    if (isRefusal(el)) return el;
    if (el.kind !== "room") {
      return {
        code: "E_KEEP_MEASURE",
        message: `${an(el.kind, "A")} has no ${datumWordName(word, ref.word)} to measure: only a rectangular room exposes datums`,
        hint: `\`${written}\` in \`${text}\` names ${an(el.kind)}`,
      };
    }
    const r = el as RRoom;
    if (r.circle || r.poly) {
      return {
        code: "E_KEEP_MEASURE",
        message: `A ${r.circle ? "circle" : "polygon"} room has no ${datumWordName(word, ref.word)} to measure`,
        hint: `\`${written}\` in \`${text}\`; only a rectangular room exposes datums`,
      };
    }
    if (!(r.size.w > 0 && r.size.h > 0)) {
      return {
        code: "E_KEEP_MEASURE",
        message: "A room of no positive size has no edge to measure",
        hint: `\`${written}\` in \`${text}\``,
      };
    }
    const { x, y } = r.at;
    const { w, h } = r.size;
    const raw: Record<DatumWord, number> = {
      left: x,
      right: x + w,
      top: y,
      bottom: y + h,
      cx: x + w / 2,
      cy: y + h / 2,
    };
    const v = ctx.snap(raw[word]);
    const centre = word === "cx" || word === "cy";
    return {
      vertical: word === "left" || word === "right" || word === "cx",
      h: centre ? halfOfCentre(v) : halfOf(v),
      raw: v,
      far: word === "right" ? { start: x, size: w } : word === "bottom" ? { start: y, size: h } : undefined,
      centre,
      phrase: `the ${datumWordName(word, ref.word)} of ${roomPhrase(ix, r)}`,
      that: centre ? "that centre line" : "that edge",
      text: written,
    };
  }
  const el = lookup(ix, ctx, ref.id, text, (e) => e.kind === "wall" || readsToo(ix.node!, ref, e));
  if (isRefusal(el)) return el;
  if (el.kind !== "wall") {
    return {
      code: "E_KEEP_MEASURE",
      message:
        el.kind === "room"
          ? "A room is not a line: name one of its edges or centre lines"
          : `${an(el.kind, "A")} is not a line a keep can align`,
      hint: `\`${written}\` in \`${text}\`${el.kind === "room" ? `: write \`${ref.id}.left\`, \`${ref.id}.cx\`, …` : ""}`,
    };
  }
  const s = wallSegment(el as RWall, ref, text, oblique);
  if (isRefusal(s)) return s;
  const o = oblique ? obliqueOf(s) : undefined;
  const vertical = o !== undefined || s.a.x === s.b.x;
  const v = o ? o.at : vertical ? s.a.x : s.a.y;
  const phrase = wallPhrase(ix, s);
  return {
    vertical,
    oblique: o,
    h: halfOf(v),
    raw: v,
    centre: false,
    phrase: ref.segment !== undefined ? `segment ${fmt3(ref.segment)} of ${phrase}` : phrase,
    that: `that ${wallNoun(s)}`,
    text: written,
  };
}

/**
 * What `on axis` holds on an axis that runs `vertical` or not: a wall's line, or a column's centre
 * across the axis. A column has no line of its own, so this form alone reads one, and two keeps
 * hold it on a crossing.
 */
function readHeld(ix: StoreyIndex, ctx: KeepStoreyCtx, ref: KeepRef, vertical: boolean, text: string): Line | Refusal {
  const el = ref.t === "el" && ref.segment === undefined ? ix.byId.get(ref.id) : undefined;
  if (el?.kind !== "column" || ref.t !== "el") return readLine(ix, ctx, ref, text);
  const found = lookup(ix, ctx, ref.id, text);
  if (isRefusal(found)) return found;
  const c = el as RColumn;
  if (!hasColumnBox(c))
    return {
      code: "E_KEEP_MEASURE",
      message: "This column has no rectangle, so it has no centre to hold",
      hint: `\`${ref.id}\` in \`${text}\` is a column a plugin resolved to a shape of its own`,
    };
  const v = vertical ? c.at.x + c.size.w / 2 : c.at.y + c.size.h / 2;
  return {
    vertical,
    h: halfOfCentre(v),
    raw: v,
    centre: true,
    phrase: `the column ${ix.naming.placeAt(c.at)}`,
    that: "that column",
    text: keepRefText(ref),
  };
}

/** A point a keep reads an element at (`offset`'s `<x>`): an opening's centre, a piece's centre. */
function readPoint(
  ix: StoreyIndex,
  ctx: KeepStoreyCtx,
  ref: Extract<KeepRef, { t: "el" }>,
  text: string,
): { x: number; y: number; host?: WallSegment | null; phrase: string; text: string } | Refusal | undefined {
  const el = ix.byId.get(ref.id);
  if (!el || ref.segment !== undefined) return undefined;
  if (el.kind !== "door" && el.kind !== "window" && el.kind !== "opening" && el.kind !== "furniture") return undefined;
  const found = lookup(ix, ctx, ref.id, text);
  if (isRefusal(found)) return found;
  if (el.kind === "furniture") {
    const f = el;
    const r = f.room !== undefined ? (ix.byId.get(f.room) as RRoom | undefined) : undefined;
    const what = f.category.replace(/_/g, " ");
    return {
      // The footprint rectangle's own centre, doubled so it is never rounded.
      x: f.at.x * 2 + f.size.w,
      y: f.at.y * 2 + f.size.h,
      phrase: r && r.kind === "room" ? `the ${what} in ${roomPhrase(ix, r)}` : `the ${what}`,
      text: keepRefText(ref),
    };
  }
  return {
    x: el.at.x * 2,
    y: el.at.y * 2,
    host: el.host,
    phrase: openingPhrase(ix, el),
    text: keepRefText(ref),
  };
}

/** The extent `equal` compares: a rectangular room's width or depth, an opening's width. */
function readExtent(
  ix: StoreyIndex,
  ctx: KeepStoreyCtx,
  ref: KeepRef,
  measure: "width" | "depth",
  text: string,
): { h: number; raw: number; phrase: string; text: string } | Refusal {
  const written = keepRefText(ref);
  if (ref.t !== "el" || ref.segment !== undefined) {
    return {
      code: "E_KEEP_MEASURE",
      message: `\`keep equal\` compares rooms or openings, not a datum`,
      hint: `\`${written}\` in \`${text}\`; name the room or the opening itself`,
    };
  }
  // What the others the keep names are: two rooms, or two doors.
  const like = refsOf(ix.node!).flatMap((r) => ix.byId.get(idOf(r) ?? "") ?? [])[0];
  const alike = like && ((e: ResolvedElement): boolean => e.kind === like.kind);
  const el = lookup(ix, ctx, ref.id, text, alike);
  if (isRefusal(el)) return el;
  if (el.kind === "room") {
    const r = el as RRoom;
    if (r.circle || r.poly) {
      return {
        code: "E_KEEP_MEASURE",
        message: `A ${r.circle ? "circle" : "polygon"} room has no ${measure} to compare`,
        hint: `\`${written}\` in \`${text}\`; only a rectangular room has one`,
      };
    }
    const raw = measure === "width" ? r.size.w : r.size.h;
    return { h: halfOf(raw), raw, phrase: roomPhrase(ix, r), text: written };
  }
  if (el.kind === "door" || el.kind === "window" || el.kind === "opening") {
    if (measure === "depth") {
      return {
        code: "E_KEEP_MEASURE",
        message: `${an(el.kind, "A")} has no depth to compare: \`keep equal\` reads an opening's width`,
        hint: `\`${written}\` in \`${text}\`; write \`keep equal width …\``,
      };
    }
    return {
      h: halfOf(el.width),
      raw: el.width,
      phrase: openingPhrase(ix, el),
      text: written,
    };
  }
  return {
    code: "E_KEEP_MEASURE",
    message: `${an(el.kind, "A")} has no ${measure} \`keep equal\` compares: name rooms or openings`,
    hint: `\`${written}\` in \`${text}\``,
  };
}

/** The largest residual in magnitude, the first on a tie. */
function largest(rs: readonly KeepResidual[]): KeepResidual | undefined {
  let best: KeepResidual | undefined;
  for (const r of rs) if (best === undefined || Math.abs(r.h) > Math.abs(best.h)) best = r;
  return best;
}

/** A refusal reported at the keep. */
function refuseAt(ctx: KeepStoreyCtx, rec: KeepRecord, r: Refusal): void {
  const { node } = rec;
  ctx.diag(
    {
      severity: "error",
      code: r.code,
      message: r.message,
      ...(node.span ? { span: node.span } : {}),
      hints: [r.hint],
    },
    rec,
  );
}

const NOTHING_MOVED = (target: string): string =>
  `Nothing was moved: \`${target}\` stands where its own statement puts it.`;

/** One keep's measure, or undefined for a form a storey does not measure: `stacked` and the `site` forms are the
 *  plan's (`evaluateSiteKeeps`, `src/keep-site.ts`). Charged before it reads. */
function measureOf(
  ix: StoreyIndex,
  ctx: KeepStoreyCtx,
  node: KeepNode,
  rec: KeepRecord,
  text: string,
): Measured | Refusal | undefined {
  switch (node.form) {
    case "align":
    case "on-axis":
    case "fixed":
      chargeSteps(1 + refsOf(node).length);
      return node.form === "fixed" ? measureFixed(ix, ctx, node, rec.mm!, text) : measureAlign(ix, ctx, node, text);
    case "equal":
      chargeSteps(1 + node.refs.length);
      return measureEqual(ix, ctx, node, text);
    case "offset":
      chargeSteps(3);
      return measureOffset(ix, ctx, node, rec.mm!, text);
    case "min-clear":
      return measureMinClear(ix, ctx, node, rec.mm!, text);
    default:
      return undefined;
  }
}

/**
 * Measure one storey's keeps, in source order, against the storey as resolved. Accepted keeps
 * return a result each; a refused one reports its `E_KEEP_*` error and returns none. Charged per
 * keep immediately before its measure; the index is built once, on the first keep.
 */
export function evaluateKeeps(records: readonly KeepRecord[], ctx: KeepStoreyCtx): KeepResult[] {
  const out: KeepResult[] = [];
  let ix: StoreyIndex | undefined;
  const { gone } = ctx;
  const frame = ctx.instance?.frame;
  for (const [seq, rec] of records.entries()) {
    const node = rec.node;
    stepSite(node.span, rec.file, frame);
    // An instance's were noted as its group resolved (`noteKeepIds`), in that group's scope.
    if (!frame && rec.file === undefined) noteKeepIds(node);
    // A keep naming an element the error value took (AF3) is not measured, and says nothing:
    // that element's own report is the one report, and it has no line to read.
    if (gone.length > 0 && namesGone(node, gone)) continue;
    ix ??= indexOf(ctx);
    ix.node = node;
    const text = keepFormText(node);
    const base = {
      node,
      keep: text,
      form: FORM_WORDS[node.form],
      grade: keepGradeOf(node),
      ...(ctx.level !== undefined ? { level: ctx.level } : {}),
      ...(frame ? { instance: frame.prefix } : {}),
      targets: refsOf(node).map(keepRefText),
    };
    let r = measureOf(ix, ctx, node, rec, text);
    // Never reaches a storey, or is measured after the last one.
    if (r === undefined) continue;
    if (isRefusal(r) && r.offer) {
      // The name offered is tried first: the keep must be measured with it, and hold.
      const { id, word } = r.offer;
      const tried = rewritten(node, id, word);
      ix.node = tried;
      const got = measureOf(ix, ctx, tried, rec, keepFormText(tried));
      if (got === undefined || isRefusal(got) || !got.holds) {
        const why = `"${word}" is like it in spelling but ${got && !isRefusal(got) ? "this keep does not hold with it" : "this keep cannot read it here"}`;
        r = { ...r, hint: r.hint.replace(`did you mean \`${word}\`?`, notOffered(id, why)) };
      }
    }
    if (isRefusal(r)) {
      refuseAt(ctx, rec, r);
      continue;
    }
    if (!r.holds && frame) {
      const turned = frameHint(r, frame);
      if (turned) r.hints = [...r.hints!, turned];
    }
    // An instance's broken keep points at its own `place` (the provenance stamp), so it notes no
    // element; one written in a module has no span a note of the compiled source could stand beside.
    const placed =
      !r.holds && base.grade === "hard" && !frame && rec.file === undefined
        ? placedSpans(ix, node, ctx.placeOf)
        : undefined;
    out.push({
      ...base,
      ...r,
      ...(rec.frame ? { frame: rec.frame } : {}),
      ...(rec.file !== undefined ? { file: rec.file } : {}),
      ...(rec.mm !== undefined ? { value: rec.mm, valueH: halfOf(rec.mm) } : {}),
      ...(placed ? { placed } : {}),
      seq: rec.seq ?? seq,
    });
  }
  return out;
}

/** For an instance that is turned or mirrored: that the words are the component's own, and which way
 *  the difference runs on the page. A clear span has no one way to run. */
function frameHint(r: Measured, f: Frame): string | undefined {
  if (f.a === 1 && f.d === 1) return undefined;
  const own = `Directions and lengths are in component "${f.component}"'s own frame`;
  if (r.axis !== "x" && r.axis !== "y") return `${own}, which \`${f.prefix}\` turns or mirrors on the page.`;
  const s = Math.sign(r.h);
  const [dx, dy] = r.axis === "x" ? [f.a * s, f.c * s] : [f.b * s, f.d * s];
  const way = dx > 0 ? "right" : dx < 0 ? "left" : dy > 0 ? "down" : "up";
  return `${own}: on the page, where \`${f.prefix}\` is placed, the difference runs ${way}.`;
}

type Measured = Omit<KeepResult, "node" | "keep" | "form" | "grade" | "level" | "instance" | "targets">;

function measureAlign(
  ix: StoreyIndex,
  ctx: KeepStoreyCtx,
  node: Extract<KeepNode, { form: "align" | "on-axis" }>,
  text: string,
): Measured | Refusal {
  const refs = node.form === "align" ? node.refs : [node.axis, node.wall];
  if (node.form === "on-axis") {
    if (node.axis.t !== "axis") {
      return {
        code: "E_KEEP_MEASURE",
        message: "`keep on axis` names a positioning axis first",
        hint: `write \`keep on axis <label> <wall|column>\` (\`${text}\`)`,
      };
    }
    if (node.wall.t !== "el") {
      return {
        code: "E_KEEP_MEASURE",
        message: "`keep on axis` holds a wall or a column on the axis: name it",
        hint: `\`${keepRefText(node.wall)}\` in \`${text}\` is neither a wall nor a column`,
      };
    }
  }
  const lines: Line[] = [];
  for (const ref of refs) {
    const l =
      node.form === "on-axis" && ref === node.wall
        ? readHeld(ix, ctx, ref, lines[0]!.vertical, text)
        : readLine(ix, ctx, ref, text, node.form === "align");
    if (isRefusal(l)) return l;
    lines.push(l);
  }
  const first = lines[0]!;
  const odd = lines.find((l) => wayOf(l) !== wayOf(first));
  if (odd) {
    const runs = (l: Line): string => (l.vertical ? "vertically" : "horizontally");
    const ways =
      odd.oblique || first.oblique
        ? `and ${first.phrase} are not parallel`
        : `runs ${runs(odd)} and ${first.phrase} ${runs(first)}`;
    return {
      code: "E_KEEP_MEASURE",
      message: `${capFirst(odd.phrase)} ${ways}: one line cannot hold both`,
      hint: twoWays(odd, first, text),
    };
  }
  const residuals: KeepResidual[] = lines.slice(1).map((l) => ({ target: l.text, h: diffH(l, first) }));
  const worst = largest(residuals)!;
  const holds = residuals.every((x) => x.h === 0);
  const out: Measured = {
    holds,
    h: worst.h,
    ...(holds ? {} : { at: { target: worst.target } }),
    ...(node.form === "align" && residuals.length > 1 ? { residuals } : {}),
    axis: wayOf(first),
  };
  if (!holds) {
    const wl = lines.find((l) => l.text === worst.target)!;
    const { actual, reference, residual } = figures(wl, first, worst.h);
    const abs = mmText(Math.abs(worst.h));
    out.message =
      node.form === "on-axis"
        ? `This keep holds ${wl.phrase} on ${first.phrase}; ${wl.that} is ${abs} mm ${sideWord(first.vertical, worst.h)} the axis.${KEEP_LAYOUT_NOTE}`
        : `This keep holds ${listWords(lines.map((l) => l.phrase))} on one line; ${wl.that} is ${abs} mm ${sideWord(first.vertical, worst.h)} ${first.phrase}.${KEEP_LAYOUT_NOTE}`;
    out.hints = [
      `The keep names ${codeList(lines.map((l) => l.text))}; ${residual} ${mmText(worst.h)} mm on ${onWord(first)} (${signWord(first.vertical)}): \`${wl.text}\` at ${actual}, \`${first.text}\` at ${reference}.`,
      NOTHING_MOVED(wl.text),
    ];
  }
  return out;
}

/** The edge to quote. A snapped datum is an integer multiple of the
 * written grid. Otherwise add the two resolved decimals for display only.
 * Both counts come from bounded, round-tripping digits. */
function fixedEdgeValue(start: number, size: number, snapped: number, grid: number): number {
  const places = (n: number) => plainDigits(n).split(".")[1]?.length ?? 0;
  if (grid > 0) {
    const count = Math.round(snapped / grid);
    if (!Number.isSafeInteger(count)) return snapped;
    const [step] = decimalPair(grid, 1);
    return Number(`${BigInt(count) * step}e-${places(grid)}`);
  }
  const [a, b] = decimalPair(start, size);
  return Number(`${a + b}e-${Math.max(places(start), places(size))}`);
}

function measureFixed(
  ix: StoreyIndex,
  ctx: KeepStoreyCtx,
  node: Extract<KeepNode, { form: "fixed" }>,
  mm: number,
  text: string,
): Measured | Refusal {
  const l = readLine(ix, ctx, node.datum, text);
  if (isRefusal(l)) return l;
  const want = halfOf(mm);
  const target = { raw: mm, centre: false };
  // With no grid the difference is start − target − (−size). Never
  // feed the rounded sum back into the comparison. With a grid it is
  // the snapped datum that R5 compares, against an unsnapped target.
  let h: number;
  if (l.far) {
    const { start, size } = l.far;
    l.raw = fixedEdgeValue(start, size, l.raw, ctx.grid);
    l.h = halfOf(l.raw);
    h = ctx.grid > 0 ? diffH(l, target) : diffH({ raw: start, centre: false }, target, -size);
  } else h = diffH(l, target);
  const a = wayOf(l);
  const out: Measured = { holds: h === 0, h, axis: a };
  if (h !== 0) {
    const { actual, reference: target, residual, rounded } = figures(l, { h: want, raw: mm }, h);
    out.message = `This keep holds ${l.phrase} at ${a} ${target}; it is at ${a} ${actual}, ${mmText(Math.abs(h))} mm ${sideWord(l.vertical, h)} that${rounded}.${KEEP_LAYOUT_NOTE}`;
    out.hints = [
      `The keep names \`${l.text}\`; ${residual} ${mmText(h)} mm on ${a} (${signWord(l.vertical)}): \`${l.text}\` at ${actual}, the keep says ${target}.`,
      NOTHING_MOVED(l.text),
    ];
  }
  return out;
}

function measureEqual(
  ix: StoreyIndex,
  ctx: KeepStoreyCtx,
  node: Extract<KeepNode, { form: "equal" }>,
  text: string,
): Measured | Refusal {
  const ext: { h: number; raw: number; phrase: string; text: string }[] = [];
  for (const ref of node.refs) {
    const e = readExtent(ix, ctx, ref, node.measure, text);
    if (isRefusal(e)) return e;
    ext.push(e);
  }
  const first = ext[0]!;
  const residuals: KeepResidual[] = ext.slice(1).map((e) => ({
    target: e.text,
    h: diffH({ raw: e.raw, centre: false }, { raw: first.raw, centre: false }),
  }));
  const worst = largest(residuals)!;
  const holds = residuals.every((x) => x.h === 0);
  const out: Measured = {
    holds,
    h: worst.h,
    ...(holds ? {} : { at: { target: worst.target } }),
    ...(residuals.length > 1 ? { residuals } : {}),
  };
  if (!holds) {
    const we = ext.find((e) => e.text === worst.target)!;
    const { actual, reference, residual } = figures(we, first, worst.h);
    const more = node.measure === "width" ? (worst.h > 0 ? "wider" : "narrower") : worst.h > 0 ? "deeper" : "shallower";
    out.message = `This keep holds the ${node.measure}s of ${listWords(ext.map((e) => e.phrase))} equal; ${we.phrase} is ${mmText(Math.abs(worst.h))} mm ${more} than ${first.phrase}.${KEEP_LAYOUT_NOTE}`;
    out.hints = [
      `The keep names ${codeList(ext.map((e) => e.text))}; ${residual} ${mmText(worst.h)} mm (+ is ${node.measure === "width" ? "wider" : "deeper"}): \`${we.text}\` ${actual}, \`${first.text}\` ${reference}.`,
      NOTHING_MOVED(we.text),
    ];
  }
  return out;
}

function measureOffset(
  ix: StoreyIndex,
  ctx: KeepStoreyCtx,
  node: Extract<KeepNode, { form: "offset" }>,
  mm: number,
  text: string,
): Measured | Refusal {
  if (node.from.t === "el") {
    const el = ix.byId.get(node.from.id);
    if (el && el.kind !== "wall") {
      return {
        code: "E_KEEP_MEASURE",
        message: "An offset is measured from a datum (a room edge or centre line, an axis or a straight wall)",
        hint: `\`${keepRefText(node.from)}\` in \`${text}\` names ${an(el.kind)}`,
      };
    }
  }
  const d = readLine(ix, ctx, node.from, text, true);
  if (isRefusal(d)) return d;
  let x: Pick<Line, "h" | "raw" | "centre" | "phrase" | "text">;
  const pt = node.x.t === "el" ? readPoint(ix, ctx, node.x, text) : undefined;
  if (isRefusal(pt)) return pt;
  if (pt) {
    // The point is doubled already (a centre), so it is put on the lattice as a centre. Across an
    // oblique line there is no half-lattice centre to keep exact, and the line's own ends went on
    // the lattice: the point is compared at 0.001 mm there, as another wall is.
    const at = d.oblique ? acrossPoint(d.oblique, pt) : (d.vertical ? pt.x : pt.y) / 2;
    const h = d.oblique ? halfOf(at) : halfOfCentre(at);
    x = { h, raw: at, centre: !d.oblique, phrase: pt.phrase, text: pt.text };
  } else {
    const l = readLine(ix, ctx, node.x, text, true);
    if (isRefusal(l)) return l;
    if (wayOf(l) !== wayOf(d)) {
      return {
        code: "E_KEEP_MEASURE",
        message: `${capFirst(l.phrase)} and ${d.phrase} are not parallel, so no offset runs between them`,
        hint: twoWays(l, d, text),
      };
    }
    x = l;
  }
  const h = diffH(x, d, mm);
  const out: Measured = {
    holds: h === 0,
    h,
    axis: wayOf(d),
  };
  if (h !== 0) {
    const { actual, reference, apart, distance, residual } = figures(x, d, h, mm);
    const stated = apart === "0" ? `on ${d.phrase}` : `${distance} mm ${sideWord(d.vertical, mm)} ${d.phrase}`;
    const dir = d.vertical ? (h > 0 ? "further right" : "further left") : h > 0 ? "lower" : "higher";
    out.message = `This keep holds ${x.phrase} ${stated}; it stands ${mmText(Math.abs(h))} mm ${dir} than that.${KEEP_LAYOUT_NOTE}`;
    out.hints = [
      `The keep names \`${x.text}\` and \`${d.text}\`; ${residual} ${mmText(h)} mm on ${onWord(d)} (${signWord(d.vertical)}): \`${x.text}\` at ${actual}, \`${d.text}\` at ${reference}, the keep says ${apart} apart.`,
      NOTHING_MOVED(x.text),
    ];
  }
  return out;
}

/** An instance's room as it stands in the plan. */
function roomInPlan({ frame, storey }: NonNullable<KeepStoreyCtx["instance"]>, id: string): RRoom | undefined {
  return storey(indexedRooms).roomById.get(`${frame.prefix}.${id}`);
}

function measureMinClear(
  ix: StoreyIndex,
  ctx: KeepStoreyCtx,
  node: Extract<KeepNode, { form: "min-clear" }>,
  mm: number,
  text: string,
): Measured | Refusal {
  const ref = node.room;
  if (ref.t !== "el" || ref.segment !== undefined) {
    return {
      code: "E_KEEP_MEASURE",
      message: "A clear span is measured in a room: this keep names an edge or a segment instead",
      hint: `\`${keepRefText(ref)}\` in \`${text}\`; name the room itself`,
    };
  }
  const el = lookup(ix, ctx, ref.id, text, isRoom);
  if (isRefusal(el)) return el;
  if (el.kind !== "room") {
    return {
      code: "E_KEEP_MEASURE",
      message: `${an(el.kind, "A")} has no clear span: a clear span is measured in a room`,
      hint: `\`${ref.id}\` in \`${text}\``,
    };
  }
  const r = el as RRoom;
  if (r.circle || r.poly) {
    return {
      code: "E_KEEP_MEASURE",
      message: `A ${r.circle ? "circle" : "polygon"} room has no clear span this keep can measure`,
      hint: `\`${ref.id}\` in \`${text}\`; only a rectangular room's span is measured`,
    };
  }
  const { across, down, clear, measuredH, marginH, skipped, reasons, why, xCuts, yCuts } = clearSpan(
    ctx.instance ? (roomInPlan(ctx.instance, ref.id) ?? r) : r,
    ctx.scan(wallScan),
  );
  const h = marginH(mm);
  const out: Measured = {
    holds: h >= 0,
    h,
    measuredH,
    skippedWalls: skipped,
    ...(skipped > 0 ? { skipped: reasons } : {}),
  };
  if (h < 0) {
    const said: string[] = [];
    if (why.not_spanning) said.push(`${fmt3(why.not_spanning)} not spanning it`);
    if (why.ends_in_curved_or_oblique)
      said.push(`${fmt3(why.ends_in_curved_or_oblique)} ending in a curved or oblique wall, which carries no run`);
    if (why.curved) said.push(`${fmt3(why.curved)} curved`);
    if (why.oblique) said.push(`${fmt3(why.oblique)} oblique`);
    const { actual, reference, residual, rounded } = figures(
      { h: measuredH, raw: clear },
      { h: halfOf(mm), raw: mm },
      h,
    );
    const span = (v: number, cut: boolean) => (v === clear ? actual : mmText(cut ? halfOfCentre(v) : halfOf(v)));
    const x = span(across, xCuts.length > 0);
    const y = span(down, yCuts.length > 0);
    // A copy turned a quarter has its own x running down the page.
    const [alongX, alongY] = ctx.instance && ctx.instance.frame.a === 0 ? [y, x] : [x, y];
    out.message = `This keep holds a clear span of at least ${reference} mm in ${roomPhrase(ix, r)}; its clear span is ${actual} mm, ${mmText(-h)} mm short${rounded}.${KEEP_LAYOUT_NOTE}`;
    out.hints = [
      `The keep names \`${ref.id}\`; ${residual} ${mmText(h)} mm (+ is margin): clear ${alongX} mm across x and ${alongY} mm down y between the wall faces${skipped > 0 ? `; wall segments meeting the room and not read: ${listWords(said)}` : ""}.`,
      `Nothing was moved: the walls and \`${ref.id}\` stand where their own statements put them.`,
    ];
  }
  return out;
}

/** The kinds `keep stacked` can name (`KIND_FACETS.stacked`). */
const STACKED_KINDS: ReadonlySet<string> = new Set(kindsWith("stacked"));
const KIND_NOUN: Record<string, string> = {
  stair: "stair",
  elevator: "lift shaft",
  escalator: "escalator",
  void: "void",
};

/**
 * Measure the plan's `stacked` keeps after the last storey (R12): each target's resolved `at` +
 * `size` rectangle on every listed storey, its four edges against the first listed storey's.
 * Charged `1 + 4 × levels` per keep, immediately before its measure; each storey's index is built
 * once, on first use, and charged once.
 */
export function evaluateStacked(
  records: readonly KeepRecord[],
  storeys: readonly StackedStorey[],
  diag: (d: Diagnostic) => void,
): KeepResult[] {
  const out: KeepResult[] = [];
  const indexes = new Map<number, Map<string, ResolvedElement>>();
  const indexFor = (s: StackedStorey): Map<string, ResolvedElement> => {
    let m = indexes.get(s.level);
    if (!m) {
      chargeSteps(s.ir.elements.length + 1);
      m = new Map();
      for (const e of s.ir.elements) if (!m.has(e.id)) m.set(e.id, e);
      indexes.set(s.level, m);
    }
    return m;
  };
  /** How a message names the element on its storey: a room as `src/naming.ts` names it, a
   *  stair, lift, escalator or void by its kind and where it stands. Built on first use. */
  const namings = new Map<number, { naming: Naming; byId: Map<string, NameableRoom> }>();
  const nameOn = (s: StackedStorey, el: ResolvedElement): string => {
    let cached = namings.get(s.level);
    if (!cached) {
      // Once per storey, charged before it is built: one step per element read and per room named.
      chargeSteps(s.ir.elements.length + 1);
      const rooms = s.ir.elements.filter((e): e is RRoom => e.kind === "room");
      chargeSteps(rooms.length);
      const byId = new Map(
        rooms.map(
          (r) =>
            [r.id, nameableOf(r, r.uses && r.uses.length > 0 ? r.uses : classifyLabelUses(nameOrId(r)).uses)] as const,
        ),
      );
      cached = { naming: makeNaming([...byId.values()]), byId };
      namings.set(s.level, cached);
    }
    const { naming, byId } = cached;
    if (el.kind === "room") {
      const r = el as RRoom;
      if (r.label) return `"${r.label}"`;
      const n = byId.get(r.id);
      return n ? naming.phrase(n) : "the room";
    }
    // A block stair is named where it is boarded: the centre of its box can be floor beside it.
    const f = (isVertical(el) ? boardedFlight(el) : el) as unknown as { at: Point; size: { w: number; h: number } };
    const c = { x: f.at.x + f.size.w / 2, y: f.at.y + f.size.h / 2 };
    return `the ${KIND_NOUN[el.kind] ?? el.kind} ${naming.placeAt(c)}`;
  };
  for (const [seq, rec] of records.entries()) {
    const node = rec.node;
    if (node.form !== "stacked") continue;
    stepSite(node.span);
    const levels = rec.levels!;
    chargeSteps(1 + 4 * levels.length);
    const text = keepFormText(node);
    const target = node.target;
    const refuse = ({ code }: { code: MeasureError }, message: string, hint: string): void =>
      diag({ severity: "error", code, message, ...(node.span ? { span: node.span } : {}), hints: [hint] });
    if (target.t !== "el" || target.segment !== undefined) {
      refuse(
        { code: "E_KEEP_MEASURE" },
        "A stacked keep compares one element's footprint: name the element",
        `\`${keepRefText(target)}\` in \`${text}\``,
      );
      continue;
    }
    const rects: {
      level: number;
      el: ResolvedElement;
      raw: Record<KeepAt["edge"] & string, number>;
    }[] = [];
    let failed = false;
    for (const lv of levels) {
      const s = storeys.find((x) => x.level === lv);
      if (!s) {
        refuse(
          { code: "E_KEEP_TARGET" },
          `This keep names level ${fmt3(lv)}, which the plan does not have`,
          `\`${text}\` lists level ${fmt3(lv)}; the plan's levels are ${storeys.map((x) => fmt3(x.level)).join(", ")}`,
        );
        failed = true;
        break;
      }
      const el = indexFor(s).get(target.id);
      // A name the keep could take instead is one every level it lists has. Finding the levels, then
      // reading what stands on each, is paid as every other hint is, or the error goes without.
      const didYouMean = (id: string, on: typeof s): string => {
        if (!tryChargeAdvice(levels.length * storeys.length)) return "";
        const every = levels.map((l) => storeys.find((x) => x.level === l));
        if (!tryChargeAdvice(every.reduce((n, x) => n + (x?.ir.elements.length ?? 0), 0))) return "";
        const has = every.map((x) => new Set(x?.ir.elements.map((e) => e.id).filter((k) => x.authored(k))));
        if (!tryChargeAdvice(levels.length * on.ir.elements.length)) return "";
        const hint = near()?.hint(id, on.ir.elements, (e) => [
          STACKED_KINDS.has(e.kind) && has.every((ids) => ids.has(e.id)) && e.id,
        ]);
        return hint ? ` (${hint})` : "";
      };
      // Dropped on this level for the error value (AF3): its own report is the one report.
      if (!el && droppedForErrorValue(s.ir).includes(target.id)) {
        failed = true;
        break;
      }
      if (!el) {
        refuse(
          { code: "E_KEEP_TARGET" },
          s.authored(target.id)
            ? `This keep names an element level ${fmt3(lv)} could not place`
            : `This keep names something level ${fmt3(lv)} does not have`,
          s.authored(target.id)
            ? `\`${target.id}\` in \`${text}\` was written on level ${fmt3(lv)} and dropped there (its own error says why)`
            : `\`${target.id}\` in \`${text}\` names no element on level ${fmt3(lv)}${didYouMean(target.id, s)}`,
        );
        failed = true;
        break;
      }
      if (!s.authored(target.id)) {
        refuse(
          { code: "E_KEEP_TARGET" },
          "This keep names an element by an auto id, which renumbers when an earlier element is named",
          `\`${target.id}\` in \`${text}\` is an assigned id on level ${fmt3(lv)}; give the element its own \`id=\` and name that`,
        );
        failed = true;
        break;
      }
      if (
        !STACKED_KINDS.has(el.kind) ||
        (el.kind === "room" && ((el as RRoom).circle || (el as RRoom).poly)) ||
        (el.kind === "void" && (el as RVoid).poly)
      ) {
        refuse(
          { code: "E_KEEP_MEASURE" },
          el.kind === "room"
            ? `A ${(el as RRoom).circle ? "circle" : "polygon"} room has no rectangular footprint to stack`
            : el.kind === "void"
              ? "A polygon void has no rectangular footprint to stack"
              : `${an(el.kind, "A")} has no rectangular footprint to stack: name a rectangular room, a stair, a lift, an escalator or a void`,
          `\`${target.id}\` in \`${text}\` on level ${fmt3(lv)}`,
        );
        failed = true;
        break;
      }
      if (el.kind === "room" && (el as RRoom)._unplaced) {
        refuse(
          { code: "E_KEEP_TARGET" },
          "This keep names a room that could not be placed",
          `\`${target.id}\` in \`${text}\` on level ${fmt3(lv)}`,
        );
        failed = true;
        break;
      }
      const f = el as unknown as { at: Point; size: { w: number; h: number } };
      const raw = { left: f.at.x, top: f.at.y, right: f.at.x + f.size.w, bottom: f.at.y + f.size.h };
      rects.push({ level: lv, el, raw });
    }
    if (failed) continue;
    const first = rects[0]!;
    const residuals: KeepResidual[] = [];
    for (const r of rects.slice(1))
      for (const edge of EDGE_ORDER)
        residuals.push({
          target: target.id,
          level: r.level,
          edge,
          h: diffH({ raw: r.raw[edge], centre: false }, { raw: first.raw[edge], centre: false }),
        });
    const worst = largest(residuals)!;
    const holds = residuals.every((x) => x.h === 0);
    const res: KeepResult = {
      seq,
      node,
      keep: text,
      form: FORM_WORDS.stacked,
      grade: keepGradeOf(node),
      targets: [keepRefText(target)],
      holds,
      h: worst.h,
      ...(holds ? {} : { at: { target: target.id, level: worst.level!, edge: worst.edge! } }),
      residuals,
      levels: [...levels],
    };
    if (!holds) {
      const vertical = worst.edge === "left" || worst.edge === "right";
      const phrase = nameOn(storeys.find((x) => x.level === first.level)!, first.el);
      const lvText = (l: number): string => fmt3(l);
      const edge = (r: (typeof rects)[number]) => {
        const raw = r.raw[worst.edge!];
        return { raw, h: halfOf(raw) };
      };
      const { actual, reference, residual } = figures(
        edge(rects.find((r) => r.level === worst.level)!),
        edge(first),
        worst.h,
      );
      res.message = `This keep holds ${phrase} on levels ${listWords(levels.map(lvText))} with one footprint; on level ${lvText(worst.level!)} its ${worst.edge} edge is ${mmText(Math.abs(worst.h))} mm ${sideWord(vertical, worst.h)} where it is on level ${lvText(first.level)}.${KEEP_LAYOUT_NOTE}`;
      res.hints = [
        `The keep names \`${target.id}\` on levels ${levels.map(lvText).join(", ")}; ${residual} ${mmText(worst.h)} mm on ${axisWord(vertical)} (${signWord(vertical)}): its ${worst.edge} edge at ${actual} on level ${lvText(worst.level!)}, ${reference} on level ${lvText(first.level)}.`,
        `Nothing was moved: each storey's \`${target.id}\` stands where its own statement puts it.`,
      ];
    }
    out.push(res);
  }
  return out;
}

/** What the resolver is handed to measure keeps with (`resolveAllWith`, `src/ir.ts`). Every entry of the package hands it in. */
// The playground loads the near-jamb calculation separately before resolving a measured opening.
export const KEEP_MEASURES = { evaluateKeeps, evaluateStacked, measureOpening, near };
/** An embed that loads none of them answers a wrong name without a suggestion. */
export type KeepMeasures = Omit<typeof KEEP_MEASURES, "near"> & { near?: typeof near };
