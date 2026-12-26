/**
 * `keep`: declared invariants, checked by `compile()` and never solved (ADR 0033; plan-soundness
 * PS4.3).
 *
 * A keep is a control statement. It is expanded with the body it sits in ({@link expandKeep}: its
 * values evaluated on the step meter, its placement and caps checked), then measured once, after
 * its storey has finished resolving, against the resolved plan in plan coordinates, or, written in a
 * component's body, once in each `place`d instance against that instance in its own frame
 * ({@link evaluateKeeps}); a `stacked` keep is measured after the last storey
 * ({@link evaluateStacked}). It reads, it never writes: nothing is moved, snapped, re-hosted or
 * re-tried, and the results live in a side table beside the resolved plan (`ir.ts`), never on an
 * element and never on the memoised AST.
 *
 * Exactness (ADR 0022, design R5/R6/R20). A datum is read as an expression in the plan would read
 * it, grid-snapped; a residual is the difference of the values compared (less the keep's own
 * `<mm>`), put on the 0.001 mm lattice ONCE by `sign(v)·round(|v|·1000)` (R6 as amended by PS4.3b,
 * {@link diffH}), never the difference of values rounded one by one. Every quantity is held in
 * HALF-lattice units (0.0005 mm) so a centre line (`cx`, `cy`) is compared at twice its value and
 * never rounded, and a wall face (centreline ± t/2) is exact; `min clear`'s scan works on the
 * values put on the lattice one by one, as before. A keep's own `<mm>` is never snapped.
 *
 * Budget (design §4, R11, R13). Expansion charges one step per target before the record is
 * allocated (its expressions are charged as every expression is); the measure charges once,
 * immediately before it runs: `1 + targets`, `min clear` its scan, `stacked` `1 + 4 × levels`. The
 * per-storey indexes are built once and charged once when built. Past `MAX_KEEPS` keeps (or
 * `MAX_KEEP_TARGETS` targets in one) `E_KEEP_LIMIT` is raised once and every later keep is dropped
 * while its expansion is still charged.
 *
 * Messages are id-free (R17): rooms by `src/naming.ts`'s phrases, walls by the rooms on their
 * faces; the ids and datums as written go in `hints[0]`.
 */

import { COMPONENT_KEEP_REFUSED, isSiteKeep, mayStandInComponent } from "./keep-forms.js";
import { noteIdUse, notingIds } from "./id-spans.js";
import { idToken } from "./identity.js";
import type { CompassWord, KeepGrade, KeepNode, KeepRef, NorthDir, Point } from "./ast.js";
import type { Diagnostic, RelatedSpan, Span } from "./diagnostics.js";
import { type Frame, tp } from "./frame.js";
import { chargeSteps, closest, stepSite } from "./expr.js";
import { segmentsOfWall, type WallSegment } from "./geometry.js";
import { arcExtremes } from "./geometry/arc.js";
import { cellsFilled, type GridBox, GridIndex } from "./geometry/grid-index.js";
import { pointInPolygon } from "./geometry/polygon.js";
import type { RColumn, RRoom, RVoid, ResolvedElement, ResolvedPlan, RWall } from "./ir.js";
import {
  capFirst,
  makeNaming,
  type Naming,
  type NameableRoom,
  nameableOf,
  type WallRun,
  wallRunPhrase,
} from "./naming.js";
import { fmt3, fmtHalfLattice, fmtMessage, MODEL_RANGE_MM } from "./num-format.js";
import { axisRead, COMPASS_DATUM_ALIASES, type DatumWord } from "./room-datums.js";
import { keepFormText, keepRefText } from "./statement-print-placed.js";
import { boardedFlight, isVertical } from "./vertical.js";
import { classifyLabelUses } from "./vocabulary.js";
import { kindsWith } from "./elements/facets.js";
import { droppedForErrorValue } from "./ir/side-tables.js";
import { hasColumnBox } from "./plugin-shape.js";
import { maxOf, minOf } from "./many.js";
import { nameOrId } from "./element-name.js";

/** Most keeps one plan may declare: 12 × the 80 that would pin every edge of the largest example. */
export const MAX_KEEPS = 1_000;
/** The largest floor area ratio a `keep site far` may declare: above any building's, and small
 *  enough that the ratio's 0.000001 lattice stays exact. */
export const MAX_SITE_FAR = 1_000;
/** Most targets, or levels, one keep may name. */
export const MAX_KEEP_TARGETS = 64;

// ---- the lattice ---------------------------------------------------------------------------

/** `v` on the 0.001 mm lattice, sign-symmetric (R6), as an integer count of 0.001 mm. */
function lattice(v: number): number {
  const r = Math.round(Math.abs(v) * 1000);
  return v < 0 && r !== 0 ? -r : r;
}
/** An edge, a length or a `<mm>` in half-lattice units. */
export const halfOf = (v: number): number => 2 * lattice(v);
/** A centre line in half-lattice units: twice its value, on the lattice, so it is never rounded. */
const halfOfCentre = (v: number): number => lattice(2 * v);
/**
 * A residual `a − b − c` in half-lattice units, the DIFFERENCE rounded once (R6 as amended by
 * PS4.3b): each value is read as an expression reads it (a datum snapped), the difference is taken
 * exactly as the numbers stand, and only then is it put on the lattice, sign-symmetric. Rounding
 * each value first and subtracting could put a residual of 0.001 mm on two values 0.0005 mm apart
 * on either side of a lattice tie, or hide one. A centre line on either side is compared at twice
 * the difference, so a half-lattice centre is never rounded.
 */
function diffH(a: { raw: number; centre: boolean }, b: { raw: number; centre: boolean }, c = 0): number {
  const d = a.raw - b.raw - c;
  return a.centre || b.centre ? lattice(2 * d) : 2 * lattice(d);
}
/** A half-lattice count in mm, exact. */
const mmText = (h: number): string => fmtHalfLattice(h);

// ---- expansion -----------------------------------------------------------------------------

/** A keep as expansion left it: its node and its evaluated values. */
export interface KeepRecord {
  node: KeepNode;
  /** The evaluated numbers of a keep that reads the lot: each setback in mm, in the order written,
   *  or the one limit (`coverage` as a fraction of 1, `far` as written). */
  site?: { sides?: { side: "front" | "side" | "rear"; mm: number }[]; max?: number };
  /** The evaluated `<mm>` (`offset`, `min clear`, `fixed`). */
  mm?: number;
  /** The evaluated levels (`stacked`). */
  levels?: number[];
  /** The `place`d instance whose body wrote it (PS4.8): the keep is measured in that instance's own
   *  frame. Absent in the plan's body and in a bare component call, which has the caller's frame. */
  frame?: Frame;
  /** The file its spans are measured in, when that is not the compiled source. */
  file?: string;
  /** Its place among the plan's keeps, when it is measured in a list of its instance's own. */
  seq?: number;
}

/** Every keep one resolution expanded, and the plan-wide cap's state (shared by reference). */
export interface KeepSink {
  list: KeepRecord[];
  /** Keeps counted so far in the plan (the storeys below this one's included). */
  count: number;
  /** `E_KEEP_LIMIT` has been raised (sticky). */
  limited: boolean;
}

/** Where a keep is being expanded. */
export type KeepPlace =
  /** inside a component body (a `place`d instance, a bare call, an imported file) */
  | "component"
  /** the body of a single-storey plan */
  | "plan"
  /** a `level` block of a multi-storey plan */
  | "storey"
  /** the root of a multi-storey plan (only `stacked` and the `site` forms reach here) */
  | "root";

const MESSAGE_TAIL = " A keep moves nothing.";

export { isSiteKeep };

export function refsOf(n: KeepNode): KeepRef[] {
  switch (n.form) {
    case "align":
    case "equal":
      return n.refs;
    case "offset":
      return [n.x, n.from];
    case "min-clear":
      return [n.room];
    case "on-axis":
      return [n.axis, n.wall];
    case "stacked":
      return [n.target];
    case "fixed":
      return [n.datum];
    case "site-setback":
    case "site-coverage":
    case "site-far":
      // The lot is the plan's one `site`, not a target the keep names.
      return [];
  }
}

/** A keep's grade: as written, else `hard`, or `advisory` for one that reads the lot (ADR 0038). */
export const keepGradeOf = (n: KeepNode): KeepGrade => n.grade ?? (isSiteKeep(n) ? "advisory" : "hard");

/** One step per target (levels included) — what expansion charges before the record. */
function targetCount(n: KeepNode): number {
  return refsOf(n).length + (n.form === "stacked" ? n.levels.length : 0);
}

/** A ref's identity for the self-reference check: a compass word is its frame word. */
function refKey(r: KeepRef): string {
  switch (r.t) {
    case "room":
      return `room\u0000${r.room}\u0000${COMPASS_DATUM_ALIASES[r.word] ?? r.word}`;
    case "axis":
      return `axis\u0000${r.label}`;
    case "el":
      return `el\u0000${r.id}\u0000${r.segment ?? ""}`;
  }
}

/** What a ref is, said without its id (for an id-free refusal message). */
function refKind(r: KeepRef): string {
  if (r.t === "axis") return `axis ${r.label}`;
  if (r.t === "room")
    return `the ${datumWordName(COMPASS_DATUM_ALIASES[r.word] ?? (r.word as DatumWord), r.word)} of a room`;
  return "one target";
}

/**
 * Expand one keep statement: charge it, refuse it where it may not stand, count it against the
 * caps, evaluate its values and check them; on success append its record to `sink`. Every refusal
 * is a compile error (R8) through `diag`. `evalNum` returns `undefined` when evaluating the value
 * raised a diagnostic (`E_DIV_ZERO`, `E_DATUM_BEFORE_ROOMS`, …): that diagnostic is the report,
 * and the keep is dropped rather than measured against a substitute value.
 */
export function expandKeep(
  node: KeepNode,
  place: KeepPlace,
  evalNum: (e: import("./expr.js").Expr) => number | undefined,
  diag: (d: Diagnostic) => void,
  sink: KeepSink,
  from?: { frame?: Frame; file?: string },
): void {
  // Charged before anything is allocated, and whether or not a refusal or the cap then drops it
  // (R13): one step per target and level.
  chargeSteps(targetCount(node));
  const span = node.span;
  const text = (): string => `keep ${keepFormText(node)}`;
  const refuse = ({ code }: { code: string }, message: string, hint: () => string): void =>
    diag({ severity: "error", code, message, ...(span ? { span } : {}), hints: [hint()] });
  if (place === "component" && !mayStandInComponent(node)) {
    refuse(
      { code: "E_KEEP_PLACEMENT" },
      COMPONENT_KEEP_REFUSED,
      () =>
        `\`${text()}\` sits in a component body (a \`place\`d or called component, or an imported file); move it to the plan's root`,
    );
    return;
  }
  if (from?.frame && refsOf(node).some((r) => r.t === "axis")) {
    refuse(
      { code: "E_KEEP_PLACEMENT" },
      "A placed component is measured in its own frame, which has no positioning axis",
      () =>
        `\`${text()}\` names an axis of the plan; write it in the plan or storey that places \`${from.frame!.prefix}\`, with its ids under \`${from.frame!.prefix}.\``,
    );
    return;
  }
  if (isSiteKeep(node) && place === "storey") {
    refuse(
      { code: "E_KEEP_PLACEMENT" },
      "A site keep reads the whole lot and every storey on it, so it sits outside every level",
      () => `move \`${text()}\` out of the \`level\` block, to the plan's root`,
    );
    return;
  }
  if (node.form === "stacked" && place !== "root") {
    refuse(
      { code: "E_KEEP_PLACEMENT" },
      place === "storey"
        ? "A stacked keep compares storeys, so it sits outside every level"
        : "A stacked keep compares storeys, and this plan has one",
      () =>
        place === "storey"
          ? `move \`${text()}\` out of the \`level\` block, to the plan's root`
          : `\`${text()}\` needs a plan of two or more \`level\` blocks`,
    );
    return;
  }
  sink.count++;
  if (
    sink.count > MAX_KEEPS ||
    refsOf(node).length > MAX_KEEP_TARGETS ||
    targetCount(node) - refsOf(node).length > MAX_KEEP_TARGETS
  ) {
    if (!sink.limited) {
      sink.limited = true;
      refuse(
        { code: "E_KEEP_LIMIT" },
        sink.count > MAX_KEEPS
          ? `A plan may declare at most ${fmt3(MAX_KEEPS)} keeps`
          : `A keep may name at most ${fmt3(MAX_KEEP_TARGETS)} targets or levels`,
        () => "this keep and every later one past the cap are not checked; split the keep, or keep fewer",
      );
    }
    return;
  }
  const refs = refsOf(node);
  const seen = new Set<string>();
  for (const r of refs) {
    const k = refKey(r);
    if (seen.has(k)) {
      refuse(
        { code: "E_KEEP_SELF" },
        `This keep compares ${refKind(r)} with itself`,
        () => `\`${keepRefText(r)}\` is named twice in \`${text()}\`; name each target once`,
      );
      return;
    }
    seen.add(k);
  }
  const rec: KeepRecord = {
    node,
    ...(from?.frame ? { frame: from.frame } : {}),
    ...(from?.file !== undefined ? { file: from.file } : {}),
  };
  if (node.form === "offset" || node.form === "min-clear" || node.form === "fixed") {
    const mm = evalNum(node.mm);
    if (mm === undefined) return;
    if (!(Math.abs(mm) <= MODEL_RANGE_MM)) {
      refuse(
        { code: "E_KEEP_VALUE" },
        `A keep's length must be in mm within ±${fmt3(MODEL_RANGE_MM)} (2^25 mm)`,
        () => `\`${text()}\` evaluates its length to ${fmt3(mm)}`,
      );
      return;
    }
    if (node.form === "min-clear" && !(mm > 0)) {
      refuse(
        { code: "E_KEEP_VALUE" },
        "A minimum clear span must be a positive length in mm",
        () => `\`${text()}\` asks for ${fmt3(mm)} mm`,
      );
      return;
    }
    rec.mm = mm;
  }
  if (node.form === "site-setback") {
    const sides: { side: "front" | "side" | "rear"; mm: number }[] = [];
    for (const x of node.sides) {
      const mm = evalNum(x.mm);
      if (mm === undefined) return;
      if (!(mm >= 0 && mm <= MODEL_RANGE_MM)) {
        refuse(
          { code: "E_KEEP_VALUE" },
          `A setback is a distance in mm from 0 to ${fmt3(MODEL_RANGE_MM)} (2^25 mm)`,
          () => `\`${text()}\` evaluates its \`${x.side}\` setback to ${fmt3(mm)}`,
        );
        return;
      }
      sides.push({ side: x.side, mm });
    }
    rec.site = { sides };
  }
  if (node.form === "site-coverage" || node.form === "site-far") {
    const v = evalNum(node.max);
    if (v === undefined) return;
    const coverage = node.form === "site-coverage";
    if (!(v > 0 && v <= (coverage ? 100 : MAX_SITE_FAR))) {
      refuse(
        { code: "E_KEEP_VALUE" },
        coverage
          ? "A site coverage is a percentage above 0 and at most 100"
          : `A floor area ratio is a number above 0 and at most ${fmt3(MAX_SITE_FAR)}`,
        () => `\`${text()}\` evaluates its limit to ${fmt3(v)}`,
      );
      return;
    }
    // The limit is compared on a lattice of 0.000001: one that rounds to nothing there is no limit.
    if (Math.round((coverage ? v / 100 : v) * 1e6) < 1) {
      refuse(
        { code: "E_KEEP_VALUE" },
        coverage
          ? "A site coverage is read to 0.0001%, and this one is smaller"
          : "A floor area ratio is read to 0.000001, and this one is smaller",
        () => `\`${text()}\` evaluates its limit to ${fmtMessage(v)}`,
      );
      return;
    }
    rec.site = { max: coverage ? v / 100 : v };
  }
  if (node.form === "stacked") {
    const levels: number[] = [];
    for (const e of node.levels) {
      const v = evalNum(e);
      if (v === undefined) return;
      if (!Number.isInteger(v)) {
        refuse(
          { code: "E_KEEP_VALUE" },
          "A level in a stacked keep must be a whole storey number",
          () => `\`${text()}\` names level ${fmt3(v)}`,
        );
        return;
      }
      if (levels.includes(v)) {
        refuse(
          { code: "E_KEEP_SELF" },
          `This keep compares level ${fmt3(v)} with itself`,
          () => `\`${text()}\` lists level ${fmt3(v)} twice`,
        );
        return;
      }
      levels.push(v);
    }
    rec.levels = levels;
  }
  sink.list.push(rec);
}

// ---- results -------------------------------------------------------------------------------

/** Where the reported residual stands. */
export interface KeepAt {
  target: string;
  level?: number;
  edge?: "left" | "top" | "right" | "bottom";
}

/** One residual of a keep that compares several things (`align`, `equal`, `stacked`). */
export interface KeepResidual {
  target: string;
  level?: number;
  edge?: KeepAt["edge"];
  /** Half-lattice units. */
  h: number;
}

/** Why `min clear` did not read a wall segment that meets the room, by count. */
export interface KeepSkipped {
  /** A straight run that does not span the room on the joined outline. */
  not_spanning?: number;
  /** A straight run that ends in a curved or oblique wall, which carries no run (so it does not
   *  span the room, whatever it ends in). */
  ends_in_curved_or_oblique?: number;
  /** A curved segment (an arc is never a cut). */
  curved?: number;
  /** An oblique straight segment (never a cut). */
  oblique?: number;
}

/** One accepted keep, measured. */
export interface KeepResult {
  node: KeepNode;
  /** The statement as `arch fmt` prints it, without `keep` and the grade. */
  keep: string;
  form: string;
  grade: KeepGrade;
  /** The storey it was measured on, on a multi-storey plan (absent for a `stacked` keep). */
  level?: number;
  /** The `place`d instance it was measured in (its dotted path), when a component's body wrote it
   *  (PS4.8). Its `targets` are then the component's own names, and its lengths and directions are in
   *  the component's own frame. */
  instance?: string;
  /** The targets as written. */
  targets: string[];
  holds: boolean;
  /** The reported residual, half-lattice units; for a ratio (`site coverage`, `site far`) a count
   *  of 0.000001, `limit − measured`. */
  h: number;
  at?: KeepAt;
  /** `min clear`: the measured clear span, half-lattice units. */
  measuredH?: number;
  /** Every residual, for a keep that compares several things. */
  residuals?: KeepResidual[];
  /** `min clear`: the wall segments that meet the room and could not be read. */
  skippedWalls?: number;
  /** `min clear`: why they were not read, when any were. */
  skipped?: KeepSkipped;
  /** A keep that reads the lot (ADR 0038), when it could not be checked in full: why, in fixed
   *  words. Such a keep never `holds`; it is broken only when what was measured already says so. */
  unknown?: string[];
  /** `site`: the storeys left out of the measure, and why (`GrossAreaReason`). */
  omitted?: { level?: number; reason: string }[];
  /** `site`: the exterior walls with an end that meets no wall (`unknown` then lists
   *  `open-exterior-wall`): the wall's id, its storey, and the free end in model mm. */
  open?: { level?: number; wall: string; at: [number, number] }[];
  /** `site`: the courts taken out of the buildings: a ring standing inside a building in which
   *  only open-air rooms stand (their ids), its storey and its area. */
  courts?: { level?: number; rooms: string[]; area_m2: number }[];
  /** `site`: the rings standing inside a building with no room in them (`unknown` then lists
   *  `ring-inside-building-unread`): left out of what was measured, and not known to be a court. */
  unread?: { level?: number; area_m2: number }[];
  /** Internal: the place of its record among the plan's keeps, for the order of the rows. */
  seq?: number;
  /** `site`: part of a building stands outside the lot ring. Such a keep never `holds`. */
  outsideLot?: true;
  /** `site`: no figure was measured at all, so `h` is 0 and no residual. */
  unmeasured?: true;
  /** `site setback`: each side written, its declared and least measured distance and its residual
   *  (`+` is margin), half-lattice units; `measuredH` absent when no lot edge is on that side. */
  sides?: { side: "front" | "side" | "rear"; requiredH: number; measuredH?: number; h?: number; edges: number }[];
  /** `site coverage` and `site far`: the measured ratio, the declared one and `limit − measured`
   *  (`+` is margin), each a count of 0.000001. `measured` absent when nothing could be measured. */
  ratio?: { measured?: number; limit: number; residual?: number };
  /** When broken: the id-free message and its hints (the `W_KEEP_VIOLATED` text for any grade). */
  message?: string;
  hints?: string[];
  /** Internal, read by the static facts (`--facts depends`): what the lines `align`, `on axis`,
   *  `offset` and `fixed` compare are measured on: `x` (vertical lines), `y`, or for oblique walls
   *  their normal ({@link Oblique}'s `key`, `n(3,-1)`). */
  axis?: string;
  /** Internal, read by the static facts and `impact`: a `stacked` keep's levels as evaluated. */
  levels?: number[];
  /** Internal, read by the static facts: the keep's own `<mm>` (`offset`, `min clear`, `fixed`),
   *  half-lattice units, never snapped. */
  valueH?: number;
  /** The same value in mm, as evaluated. */
  value?: number;
  /** Internal, read by {@link violationOf}: on a broken hard keep, where each element it names was
   *  placed (AF7), in the compiled source only. Never in a serialised row. */
  placed?: RelatedSpan[];
  /** Internal: the instance's frame and the file the statement stands in ({@link KeepRecord}). */
  frame?: Frame;
  file?: string;
}

/** The plan-wide id of an element `id` a keep names: under its instance, for a component's keep. */
export const planIdOf = (r: Pick<KeepResult, "instance">, id: string): string =>
  r.instance === undefined ? id : `${r.instance}.${id}`;

const FORM_WORDS: Record<KeepNode["form"], string> = {
  align: "align",
  equal: "equal",
  offset: "offset",
  "min-clear": "min clear",
  "on-axis": "on axis",
  stacked: "stacked",
  fixed: "fixed",
  "site-setback": "site setback",
  "site-coverage": "site coverage",
  "site-far": "site far",
};

/** The form word of a keep as `describe()` prints it. */
export const keepFormWord = (n: KeepNode): string => FORM_WORDS[n.form];

/** The `W_KEEP_VIOLATED` diagnostic of a broken hard keep, before its provenance is stamped. */
export function violationOf(r: KeepResult): Diagnostic {
  return {
    severity: "warning",
    code: "W_KEEP_VIOLATED",
    message: r.message!,
    ...(r.node.span ? { span: r.node.span } : {}),
    hints: r.hints!,
    ...(r.placed ? { relatedSpans: r.placed } : {}),
  };
}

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
  instance?: { frame: Frame; storey(): StoreyRooms };
  /** The walls a clear span is cut by: the whole storey's, scanned once. */
  scan(): WallScan;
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
  centre: boolean;
  /** How a message names it, and how it refers back to it ("that edge"). */
  phrase: string;
  that: string;
  text: string;
}

type Refusal = { code: string; message: string; hint: string };

/** A storey's rooms, and how a message names each and a point beside them. */
export interface StoreyRooms {
  naming: Pick<Naming, "phrase" | "placeAt">;
  nameable: ReadonlyMap<string, NameableRoom>;
  /** The room whose floor holds `p`, if any (its own shape, never its bbox, for a polygon). */
  roomAt(p: Point): RRoom | undefined;
  roomById: ReadonlyMap<string, RRoom>;
}

const holdsPoint = (r: RRoom, p: Point): boolean => {
  if (r._unplaced) return false;
  if (r.poly && r.poly.length >= 3) return pointInPolygon(p.x, p.y, r.poly);
  return p.x > r.at.x && p.x < r.at.x + r.size.w && p.y > r.at.y && p.y < r.at.y + r.size.h;
};

/** Read off every element of the storey: charged by the caller. */
export function storeyRooms(elements: readonly ResolvedElement[], level: number | undefined): StoreyRooms {
  const rooms = elements.filter((e): e is RRoom => e.kind === "room");
  const nameable = new Map(
    rooms.map(
      (r) => [r.id, nameableOf(r, r.uses && r.uses.length > 0 ? r.uses : classifyLabelUses(nameOrId(r)).uses)] as const,
    ),
  );
  return {
    naming: makeNaming([...nameable.values()], level),
    nameable,
    roomAt: (p) => rooms.find((r) => holdsPoint(r, p)),
    roomById: new Map(rooms.map((r) => [r.id, r])),
  };
}

/** The same answers for many instances of one storey: each asks about its own few points, so the rooms are
 *  indexed once, and every room a query reads is charged. */
export function indexedRooms(s: StoreyRooms): StoreyRooms {
  const rooms = [...s.roomById.values()].filter((r) => !r._unplaced);
  const boxOf = (r: RRoom): GridBox => ({
    minX: r.at.x,
    minY: r.at.y,
    maxX: r.at.x + r.size.w,
    maxY: r.at.y + r.size.h,
  });
  chargeSteps(rooms.length + 1);
  const boxes = rooms.map(boxOf);
  const extent = boxes.reduce((n, b) => n + (b.maxX - b.minX) + (b.maxY - b.minY), 0);
  const grid = new GridIndex<number>(extent / Math.max(1, 2 * boxes.length));
  for (const [i, b] of boxes.entries()) {
    chargeSteps(cellsFilled(b, grid.cellSize));
    grid.insert(b, i);
  }
  return {
    ...s,
    roomAt: (p) => {
      let first = rooms.length;
      const at = { minX: p.x, minY: p.y, maxX: p.x, maxY: p.y };
      chargeSteps(1);
      grid.forEachBucket(
        at,
        (bucket) => {
          for (const i of bucket) {
            if (i >= first) continue;
            chargeSteps(1 + (rooms[i]!.poly?.length ?? 0));
            if (holdsPoint(rooms[i]!, p)) first = i;
          }
        },
        chargeSteps,
      );
      return rooms[first];
    },
  };
}

/** The names of an instance's rooms and points as the plan shows them, asked for by its local ones. */
function namesInPlan({
  frame: f,
  storey,
}: NonNullable<KeepStoreyCtx["instance"]>): Pick<StoreyIndex, "naming" | "nameable" | "roomAt" | "nameOf"> {
  const { naming, nameable, roomAt } = storey();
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

function datumWordName(word: DatumWord, written: string): string {
  if (written !== word) return `${written} edge`;
  switch (word) {
    case "cx":
      return "vertical centre line";
    case "cy":
      return "horizontal centre line";
    default:
      return `${word} edge`;
  }
}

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

/** Look an authored element up, or say why not. */
function lookup(ix: StoreyIndex, ctx: KeepStoreyCtx, id: string, text: string): ResolvedElement | Refusal {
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
    const hint = closest(
      id,
      [...ix.byId.keys()].filter((k) => ctx.authored(k)),
    );
    return {
      code: "E_KEEP_TARGET",
      message: "This keep names something that is not an authored id on this storey",
      hint:
        label !== undefined
          ? `\`${id}\` in \`${text}\` is how an expression reads an axis: a keep writes \`axis ${label}\``
          : `\`${id}\` in \`${text}\` names no element here${hint ? ` (did you mean \`${hint}\`?)` : ""}`,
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
    const el = lookup(ix, ctx, ref.room, text);
    if (isRefusal(el)) return el;
    if (el.kind !== "room") {
      return {
        code: "E_KEEP_MEASURE",
        message: `A ${el.kind} has no ${datumWordName(word, ref.word)} to measure: only a rectangular room exposes datums`,
        hint: `\`${written}\` in \`${text}\` names a ${el.kind}`,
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
      centre,
      phrase: `the ${datumWordName(word, ref.word)} of ${roomPhrase(ix, r)}`,
      that: centre ? "that centre line" : "that edge",
      text: written,
    };
  }
  const el = lookup(ix, ctx, ref.id, text);
  if (isRefusal(el)) return el;
  if (el.kind !== "wall") {
    return {
      code: "E_KEEP_MEASURE",
      message:
        el.kind === "room"
          ? "A room is not a line: name one of its edges or centre lines"
          : `A ${el.kind} is not a line a keep can align`,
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
  const el = lookup(ix, ctx, ref.id, text);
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
        message: `A ${el.kind} has no depth to compare: \`keep equal\` reads an opening's width`,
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
    message: `A ${el.kind} has no ${measure} \`keep equal\` compares: name rooms or openings`,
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
    let r: Omit<KeepResult, keyof typeof base> | Refusal;
    switch (node.form) {
      case "align":
      case "on-axis":
      case "fixed":
        chargeSteps(1 + refsOf(node).length);
        r = node.form === "fixed" ? measureFixed(ix, ctx, node, rec.mm!, text) : measureAlign(ix, ctx, node, text);
        break;
      case "equal":
        chargeSteps(1 + node.refs.length);
        r = measureEqual(ix, ctx, node, text);
        break;
      case "offset":
        chargeSteps(3);
        r = measureOffset(ix, ctx, node, rec.mm!, text);
        break;
      case "min-clear":
        r = measureMinClear(ix, ctx, node, rec.mm!, text, ctx.scan);
        break;
      case "stacked":
        // Never reaches a storey: refused at expansion everywhere but the root.
        continue;
      case "site-setback":
      case "site-coverage":
      case "site-far":
        // The plan's, measured after its last storey (`evaluateSiteKeeps`, `src/keep-site.ts`).
        continue;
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

/** The language service's reference index (RM9.53): a no-op in every compile. */
export function noteKeepIds(node: KeepNode): void {
  if (!notingIds()) return;
  for (const r of refsOf(node)) {
    if (r.t === "room") noteIdUse("room", r.room, r.span);
    else if (r.t === "el") noteIdUse("", r.id, r.span);
  }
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
    const abs = mmText(Math.abs(worst.h));
    out.message =
      node.form === "on-axis"
        ? `This keep holds ${wl.phrase} on ${first.phrase}; ${wl.that} is ${abs} mm ${sideWord(first.vertical, worst.h)} the axis.${MESSAGE_TAIL}`
        : `This keep holds ${listWords(lines.map((l) => l.phrase))} on one line; ${wl.that} is ${abs} mm ${sideWord(first.vertical, worst.h)} ${first.phrase}.${MESSAGE_TAIL}`;
    out.hints = [
      `The keep names ${codeList(lines.map((l) => l.text))}; residual ${mmText(worst.h)} mm on ${onWord(first)} (${signWord(first.vertical)}): \`${wl.text}\` at ${mmText(wl.h)}, \`${first.text}\` at ${mmText(first.h)}.`,
      NOTHING_MOVED(wl.text),
    ];
  }
  return out;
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
  const h = diffH(l, { raw: mm, centre: false });
  const a = wayOf(l);
  const out: Measured = { holds: h === 0, h, axis: a };
  if (h !== 0) {
    out.message = `This keep holds ${l.phrase} at ${a} ${mmText(want)}; it is at ${a} ${mmText(l.h)}, ${mmText(Math.abs(h))} mm ${sideWord(l.vertical, h)} that.${MESSAGE_TAIL}`;
    out.hints = [
      `The keep names \`${l.text}\`; residual ${mmText(h)} mm on ${a} (${signWord(l.vertical)}): \`${l.text}\` at ${mmText(l.h)}, the keep says ${mmText(want)}.`,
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
    const more = node.measure === "width" ? (worst.h > 0 ? "wider" : "narrower") : worst.h > 0 ? "deeper" : "shallower";
    out.message = `This keep holds the ${node.measure}s of ${listWords(ext.map((e) => e.phrase))} equal; ${we.phrase} is ${mmText(Math.abs(worst.h))} mm ${more} than ${first.phrase}.${MESSAGE_TAIL}`;
    out.hints = [
      `The keep names ${codeList(ext.map((e) => e.text))}; residual ${mmText(worst.h)} mm (+ is ${node.measure === "width" ? "wider" : "deeper"}): \`${we.text}\` ${mmText(we.h)}, \`${first.text}\` ${mmText(first.h)}.`,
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
        hint: `\`${keepRefText(node.from)}\` in \`${text}\` names a ${el.kind}`,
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
  const want = halfOf(mm);
  const h = diffH(x, d, mm);
  const out: Measured = {
    holds: h === 0,
    h,
    axis: wayOf(d),
  };
  if (h !== 0) {
    const stated =
      want === 0 ? `on ${d.phrase}` : `${mmText(Math.abs(want))} mm ${sideWord(d.vertical, want)} ${d.phrase}`;
    const dir = d.vertical ? (h > 0 ? "further right" : "further left") : h > 0 ? "lower" : "higher";
    out.message = `This keep holds ${x.phrase} ${stated}; it stands ${mmText(Math.abs(h))} mm ${dir} than that.${MESSAGE_TAIL}`;
    out.hints = [
      `The keep names \`${x.text}\` and \`${d.text}\`; residual ${mmText(h)} mm on ${onWord(d)} (${signWord(d.vertical)}): \`${x.text}\` at ${mmText(x.h)}, \`${d.text}\` at ${mmText(d.h)}, the keep says ${mmText(want)} apart.`,
      NOTHING_MOVED(x.text),
    ];
  }
  return out;
}

// ---- `min clear` ---------------------------------------------------------------------------

/** A straight wall run for the clear-span scan, in half-lattice units: the collinear runs on one
 *  line (same centreline, same thickness) merged into one, then carried through the walls it is
 *  joined to. */
interface Body {
  vertical: boolean;
  /** Centreline coordinate across the run, and half the thickness (both half-lattice). */
  c: number;
  half: number;
  /** The run's extent along its line, carried through the walls it is joined to. */
  lo: number;
  hi: number;
  /** The run's own extent, before it is carried on: whether it meets a room is read on this. */
  lo0: number;
  hi0: number;
  face?: FaceRun;
}

/** The original millimetres of one straight segment before any lattice rounding
 * or collinear merge. Only a drawing needs the residual between adjacent ends. */
export interface FaceRun {
  vertical: boolean;
  c: number;
  half: number;
  start: number;
  end: number;
}

/** A curved segment's body, read by the box around the arc's extreme points (`arcExtremes`, the
 *  endpoints and every axis extreme inside the sweep) ± half its thickness. */
interface CurvedBody {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** An oblique straight segment's body: its centreline and half its thickness, tested exactly. */
interface ObliqueBody {
  a: { x: bigint; y: bigint };
  b: { x: bigint; y: bigint };
  half: bigint;
}

/** The storey's wall bodies for `min clear`, built once (R13). */
export interface WallScan {
  straight: Body[];
  curved: CurvedBody[];
  oblique: ObliqueBody[];
}

/** ⌈log₂(n + 2)⌉, in integers. */
function bitsOf(n: number): number {
  let b = 1;
  while (2 ** b < n + 2) b++;
  return b;
}

/** Merge the runs that share a line (orientation, centreline and half-thickness) and touch or
 *  overlap into one run each, in a deterministic order (by line, then by start). */
function mergeCollinear(bodies: readonly Body[]): Body[] {
  const sorted = [...bodies].sort(
    (p, q) => Number(p.vertical) - Number(q.vertical) || p.c - q.c || p.half - q.half || p.lo - q.lo || p.hi - q.hi,
  );
  const out: Body[] = [];
  for (const b of sorted) {
    const last = out[out.length - 1];
    if (last && last.vertical === b.vertical && last.c === b.c && last.half === b.half && b.lo <= last.hi) {
      last.hi = Math.max(last.hi, b.hi);
      last.lo0 = Math.min(last.lo0, b.lo0);
      last.hi0 = Math.max(last.hi0, b.hi0);
    } else out.push({ ...b });
  }
  return out;
}

/**
 * The runs of one orientation, indexed for the two join queries (R13): grouped by LINE (one
 * centreline and half-thickness, whose merged runs are disjoint and sorted along it, so a position
 * is found by binary search), and the lines sorted by where their band starts across, with the
 * furthest band end of every subtree beside them, so the lines whose band meets a cross interval are
 * reached in `O((k + 1) log n)` for `k` lines reported. Every node visited is one step.
 */
class RunIndex {
  /** The lines, sorted by band start (`c − half`); each holds its runs sorted along. */
  private readonly lines: { c: number; half: number; runs: Body[] }[];
  /** `maxEnd[node]` over the implicit segment tree of `lines` (1-based, size 2^k). */
  private readonly maxEnd: number[];
  private readonly size: number;

  constructor(runs: readonly Body[]) {
    const byLine = new Map<string, { c: number; half: number; runs: Body[] }>();
    for (const r of runs) {
      const k = `${r.c}|${r.half}`;
      let l = byLine.get(k);
      if (!l) {
        l = { c: r.c, half: r.half, runs: [] };
        byLine.set(k, l);
      }
      l.runs.push(r);
    }
    this.lines = [...byLine.values()].sort((p, q) => p.c - p.half - (q.c - q.half) || p.c - q.c || p.half - q.half);
    for (const l of this.lines) l.runs.sort((p, q) => p.lo0 - q.lo0);
    let size = 1;
    while (size < this.lines.length) size *= 2;
    this.size = size;
    this.maxEnd = new Array<number>(2 * size).fill(Number.NEGATIVE_INFINITY);
    this.lines.forEach((l, i) => {
      this.maxEnd[size + i] = l.c + l.half;
    });
    for (let i = size - 1; i >= 1; i--) this.maxEnd[i] = Math.max(this.maxEnd[2 * i]!, this.maxEnd[2 * i + 1]!);
  }

  /** Every line whose band `[c − half, c + half]` meets `[lo, hi]` (closed), charged per node. */
  linesMeeting(lo: number, hi: number, visit: (l: { c: number; half: number; runs: Body[] }) => void): void {
    // The lines whose band starts at or before `hi`: a prefix of the sort.
    let n = 0;
    let top = this.lines.length;
    while (n < top) {
      const mid = (n + top) >> 1;
      if (this.lines[mid]!.c - this.lines[mid]!.half <= hi) n = mid + 1;
      else top = mid;
    }
    chargeSteps(bitsOf(this.lines.length));
    const walk = (node: number, from: number, to: number): void => {
      if (from >= n) return;
      chargeSteps(1);
      if (this.maxEnd[node]! < lo) return;
      if (to - from === 1) {
        visit(this.lines[from]!);
        return;
      }
      const mid = (from + to) >> 1;
      walk(2 * node, from, mid);
      walk(2 * node + 1, mid, to);
    };
    if (this.lines.length > 0) walk(1, 0, this.size);
  }

  /** The runs of a line whose own extent meets `[lo, hi]` (closed), found by binary search. */
  static runsMeeting(runs: readonly Body[], lo: number, hi: number, visit: (r: Body) => void): void {
    // Runs on one line are disjoint and sorted, so the first that can reach `lo` is found by search.
    let a = 0;
    let b = runs.length;
    while (a < b) {
      const mid = (a + b) >> 1;
      if (runs[mid]!.hi0 < lo) a = mid + 1;
      else b = mid;
    }
    chargeSteps(bitsOf(runs.length));
    for (let i = a; i < runs.length && runs[i]!.lo0 <= hi; i++) {
      chargeSteps(1);
      visit(runs[i]!);
    }
  }
}

/** Classify a wall and its hosted openings on exactly the same lattice. */
export function runAxis(s: WallSegment) {
  const a = { x: halfOf(s.a.x), y: halfOf(s.a.y) };
  const b = { x: halfOf(s.b.x), y: halfOf(s.b.y) };
  return { a, b, vertical: a.x === b.x && a.y !== b.y, horizontal: a.y === b.y && a.x !== b.x };
}

/**
 * Build the storey's scan once (R13), charged before it allocates: one step per wall, two per
 * segment and `segments × ⌈log₂ segments⌉` for the sorts, then `O(log n)` per join query and one
 * step per join found. The straight runs on one line are merged; then each run is carried through
 * the walls it is joined to, read on the joined outline without building the joinery (design §2.1,
 * R18):
 *
 * - **along** a parallel straight wall whose band (± t/2) meets its own band and whose extent meets
 *   its own (two thicknesses end to end, a lining against a wall): the two are one body, and
 *   every run joined this way, however many hops, takes the extent of all of them (a union-find
 *   over these joins, so the carry is closed, never one hop);
 * - **across** a perpendicular straight wall when its end lies inside that wall's body (± t/2: a
 *   ring's corner, a T-junction, a partition stopped at the shell's inner face or short of its
 *   centreline): the end reaches the far face of the body that wall belongs to (so a lining on
 *   the shell counts with the shell).
 *
 * Only straight horizontal and vertical walls carry a run: a run ending in an oblique or a curved
 * wall is not carried, and is counted as skipped when it meets a room. Heights are never read.
 */
export function wallScan(ir: Pick<ResolvedPlan, "walls">, mode: "joined" | "faces" = "joined"): WallScan {
  let n = 0;
  for (const w of ir.walls) n += Math.max(0, w.points.length - 1) + (w.closed && w.points.length > 2 ? 1 : 0);
  // A drawing keeps one raw face per segment and does its own coverage sorts.
  chargeSteps(ir.walls.length + 2 * n + (mode === "faces" ? n : n * bitsOf(n)) + 1);
  const raw: Body[] = [];
  const curved: CurvedBody[] = [];
  const oblique: ObliqueBody[] = [];
  for (const w of ir.walls) {
    for (const s of segmentsOfWall(w)) {
      const half = lattice(s.thickness);
      if (s.arc) {
        const ex = arcExtremes(s.arc);
        const xs = ex.map((p) => halfOf(p.x));
        const ys = ex.map((p) => halfOf(p.y));
        curved.push({
          x0: minOf(xs) - half,
          x1: maxOf(xs) + half,
          y0: minOf(ys) - half,
          y1: maxOf(ys) + half,
        });
        continue;
      }
      const { a, b, vertical, horizontal } = runAxis(s);
      if (vertical || horizontal) {
        const [p, q] = vertical ? [a.y, b.y] : [a.x, b.x];
        const [lo, hi] = [Math.min(p, q), Math.max(p, q)];
        const body: Body = { vertical, c: vertical ? a.x : a.y, half, lo, hi, lo0: lo, hi0: hi };
        if (mode === "faces") {
          const axis = vertical ? "y" : "x";
          const start = Math.min(s.a[axis], s.b[axis]);
          const end = Math.max(s.a[axis], s.b[axis]);
          body.face = { vertical, c: vertical ? s.a.x : s.a.y, half: s.thickness / 2, start, end };
        }
        raw.push(body);
      } else if (a.x !== b.x || a.y !== b.y) {
        oblique.push({
          a: { x: BigInt(a.x), y: BigInt(a.y) },
          b: { x: BigInt(b.x), y: BigInt(b.y) },
          half: BigInt(half),
        });
      }
    }
  }
  // Joining rounded runs here could hide or invent a gap between two faces.
  if (mode === "faces") return { straight: raw, curved, oblique };
  const runs = mergeCollinear(raw);
  const index = [new RunIndex(runs.filter((r) => !r.vertical)), new RunIndex(runs.filter((r) => r.vertical))];
  const indexOfRun = new Map(runs.map((r, i) => [r, i] as const));
  // Along: parallel runs whose bands and extents meet are one body (union-find, closed).
  const parent = runs.map((_, i) => i);
  const find = (i: number): number => {
    let x = i;
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]!]!;
      x = parent[x]!;
    }
    return x;
  };
  for (const r of runs) {
    const self = indexOfRun.get(r)!;
    index[r.vertical ? 1 : 0]!.linesMeeting(r.c - r.half, r.c + r.half, (line) =>
      RunIndex.runsMeeting(line.runs, r.lo0, r.hi0, (h) => {
        if (h === r) return;
        const a = find(self);
        const b = find(indexOfRun.get(h)!);
        if (a !== b) parent[a < b ? b : a] = a < b ? a : b;
      }),
    );
  }
  // Each body's band across its line: the union of its runs' bands.
  const band = new Map<number, { lo: number; hi: number }>();
  runs.forEach((r, i) => {
    const root = find(i);
    const e = band.get(root);
    if (e) {
      e.lo = Math.min(e.lo, r.c - r.half);
      e.hi = Math.max(e.hi, r.c + r.half);
    } else band.set(root, { lo: r.c - r.half, hi: r.c + r.half });
  });
  // Across: each end inside a perpendicular wall's body reaches the far face of the body that
  // wall belongs to.
  for (const r of runs) {
    const across = index[r.vertical ? 0 : 1]!;
    for (const [end, isLo] of [
      [r.lo0, true],
      [r.hi0, false],
    ] as const) {
      across.linesMeeting(end, end, (line) =>
        RunIndex.runsMeeting(line.runs, r.c, r.c, (h) => {
          const e = band.get(find(indexOfRun.get(h)!))!;
          if (isLo) r.lo = Math.min(r.lo, e.lo);
          else r.hi = Math.max(r.hi, e.hi);
        }),
      );
    }
  }
  // Every run of a body takes the extent of all of them.
  const extent = new Map<number, { lo: number; hi: number }>();
  runs.forEach((r, i) => {
    const root = find(i);
    const e = extent.get(root);
    if (e) {
      e.lo = Math.min(e.lo, r.lo);
      e.hi = Math.max(e.hi, r.hi);
    } else extent.set(root, { lo: r.lo, hi: r.hi });
  });
  runs.forEach((r, i) => {
    const e = extent.get(find(i))!;
    r.lo = e.lo;
    r.hi = e.hi;
  });
  return { straight: runs, curved, oblique };
}

/** Whether an oblique body meets the room's open rectangle — decided exactly, on the integer
 *  lattice, by separating axes (x, y, the run and its normal), squares compared so no root is
 *  taken. */
function obliqueMeets(o: ObliqueBody, X0: number, X1: number, Y0: number, Y1: number): boolean {
  const [x0, x1, y0, y1] = [BigInt(X0), BigInt(X1), BigInt(Y0), BigInt(Y1)];
  const dx = o.b.x - o.a.x;
  const dy = o.b.y - o.a.y;
  const L2 = dx * dx + dy * dy;
  const h2 = o.half * o.half;
  const abs = (v: bigint): bigint => (v < 0n ? -v : v);
  /** `u < h·k/L` for a non-negative `k`: `u ≤ 0` or `u²·L2 < h²·k²`. */
  const below = (u: bigint, k: bigint): boolean => u <= 0n || u * u * L2 < h2 * k * k;
  // x: the body's extent is [min − h|dy|/L, max + h|dy|/L].
  const minX = o.a.x < o.b.x ? o.a.x : o.b.x;
  const maxX = o.a.x < o.b.x ? o.b.x : o.a.x;
  if (!below(x0 - maxX, abs(dy)) || !below(minX - x1, abs(dy))) return false;
  const minY = o.a.y < o.b.y ? o.a.y : o.b.y;
  const maxY = o.a.y < o.b.y ? o.b.y : o.a.y;
  if (!below(y0 - maxY, abs(dx)) || !below(minY - y1, abs(dx))) return false;
  const corners = [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ] as const;
  // The normal: |n·(p − a)| < h·L inside the body (|n| = L).
  const ns = corners.map(([x, y]) => -dy * (x - o.a.x) + dx * (y - o.a.y));
  const nMin = ns.reduce((p, q) => (q < p ? q : p));
  const nMax = ns.reduce((p, q) => (q > p ? q : p));
  const within = (u: bigint): boolean => u * u < h2 * L2;
  if (!(nMin < 0n || within(nMin)) || !(nMax > 0n || within(nMax))) return false;
  // The run: 0 < d·(p − a) < L2 inside the body.
  const ts = corners.map(([x, y]) => dx * (x - o.a.x) + dy * (y - o.a.y));
  const tMin = ts.reduce((p, q) => (q < p ? q : p));
  const tMax = ts.reduce((p, q) => (q > p ? q : p));
  return tMin < L2 && tMax > 0n;
}

/** Whether an oblique body holds the point `p` (half-lattice), closed, decided exactly. */
function obliqueHolds(o: ObliqueBody, p: { x: number; y: number }): boolean {
  const px = BigInt(p.x) - o.a.x;
  const py = BigInt(p.y) - o.a.y;
  const dx = o.b.x - o.a.x;
  const dy = o.b.y - o.a.y;
  const L2 = dx * dx + dy * dy;
  const n = -dy * px + dx * py;
  const t = dx * px + dy * py;
  return n * n <= o.half * o.half * L2 && t >= 0n && t <= L2;
}

/** The widest interval of `[lo, hi]` left free by the `cuts` (each clipped to it). */
function widestFree(lo: number, hi: number, cuts: readonly [number, number][]): number {
  const cs = cuts
    .map(([a, b]) => [Math.max(a, lo), Math.min(b, hi)] as [number, number])
    .filter(([a, b]) => b > a)
    .sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  let best = 0;
  let at = lo;
  for (const [a, b] of cs) {
    if (a > at) best = Math.max(best, a - at);
    at = Math.max(at, b);
  }
  return Math.max(best, hi - at);
}

/** An instance's room as it stands in the plan. */
function roomInPlan({ frame, storey }: NonNullable<KeepStoreyCtx["instance"]>, id: string): RRoom | undefined {
  return storey().roomById.get(`${frame.prefix}.${id}`);
}

function measureMinClear(
  ix: StoreyIndex,
  ctx: KeepStoreyCtx,
  node: Extract<KeepNode, { form: "min-clear" }>,
  mm: number,
  text: string,
  scan: () => WallScan,
): Measured | Refusal {
  const ref = node.room;
  if (ref.t !== "el" || ref.segment !== undefined) {
    return {
      code: "E_KEEP_MEASURE",
      message: "A clear span is measured in a room: this keep names an edge or a segment instead",
      hint: `\`${keepRefText(ref)}\` in \`${text}\`; name the room itself`,
    };
  }
  const el = lookup(ix, ctx, ref.id, text);
  if (isRefusal(el)) return el;
  if (el.kind !== "room") {
    return {
      code: "E_KEEP_MEASURE",
      message: `A ${el.kind} has no clear span: a clear span is measured in a room`,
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
  const { across, down, clear, skipped, reasons, why } = clearSpan(
    ctx.instance ? (roomInPlan(ctx.instance, ref.id) ?? r) : r,
    scan(),
  );
  // The room was read on the page; a copy turned a quarter has its own x running down it.
  const [alongX, alongY] = ctx.instance && ctx.instance.frame.a === 0 ? [down, across] : [across, down];
  const want = halfOf(mm);
  const h = clear - want;
  const out: Measured = {
    holds: h >= 0,
    h,
    measuredH: clear,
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
    out.message = `This keep holds a clear span of at least ${mmText(want)} mm in ${roomPhrase(ix, r)}; its clear span is ${mmText(clear)} mm, ${mmText(-h)} mm short.${MESSAGE_TAIL}`;
    out.hints = [
      `The keep names \`${ref.id}\`; residual ${mmText(h)} mm (+ is margin): clear ${mmText(alongX)} mm across x and ${mmText(alongY)} mm down y between the wall faces${skipped > 0 ? `; wall segments meeting the room and not read: ${listWords(said)}` : ""}.`,
      `Nothing was moved: the walls and \`${ref.id}\` stand where their own statements put them.`,
    ];
  }
  return out;
}

/** A keep, an independent brief and the clear room stamp read the same wall bands.
 * The drawing needs opposing faces, whereas a keep measures the widest free interval. */
export function roomWallCuts(r: RRoom, sc: WallScan, runs?: FaceRun[]) {
  chargeSteps(1 + sc.straight.length + sc.curved.length + sc.oblique.length);
  const X0 = halfOf(r.at.x);
  const X1 = halfOf(r.at.x + r.size.w);
  const Y0 = halfOf(r.at.y);
  const Y1 = halfOf(r.at.y + r.size.h);
  const xCuts: [number, number][] = [];
  const yCuts: [number, number][] = [];
  const why: Required<KeepSkipped> = { not_spanning: 0, ends_in_curved_or_oblique: 0, curved: 0, oblique: 0 };
  const meets = (x0: number, x1: number, y0: number, y1: number): boolean => x0 < X1 && x1 > X0 && y0 < Y1 && y1 > Y0;
  /** A straight run's end that lies in a curved or oblique wall, which carries no run. */
  const endsInUnread = (b: Body): boolean => {
    chargeSteps(2 * (sc.curved.length + sc.oblique.length));
    for (const e of [b.lo0, b.hi0]) {
      const p = b.vertical ? { x: b.c, y: e } : { x: e, y: b.c };
      if (sc.curved.some((o) => p.x >= o.x0 && p.x <= o.x1 && p.y >= o.y0 && p.y <= o.y1)) return true;
      if (sc.oblique.some((o) => obliqueHolds(o, p))) return true;
    }
    return false;
  };
  for (const b of sc.straight) {
    // Meeting the room is read on the run's own body; spanning it, on the joined outline.
    const [x0, x1, y0, y1] = b.vertical
      ? [b.c - b.half, b.c + b.half, b.lo0, b.hi0]
      : [b.lo0, b.hi0, b.c - b.half, b.c + b.half];
    if (!meets(x0, x1, y0, y1)) continue;
    // A drawing checks the unrounded reach between the perpendicular faces.
    // Only a keep or brief needs a joined body spanning the entire room.
    if (runs && b.face) {
      chargeSteps(1);
      runs.push(b.face);
      continue;
    }
    const spans = b.vertical ? b.lo <= Y0 && b.hi >= Y1 : b.lo <= X0 && b.hi >= X1;
    if (!spans) {
      if (endsInUnread(b)) why.ends_in_curved_or_oblique++;
      else why.not_spanning++;
      continue;
    }
    if (b.vertical) xCuts.push([x0, x1]);
    else yCuts.push([y0, y1]);
  }
  for (const o of sc.curved) if (meets(o.x0, o.x1, o.y0, o.y1)) why.curved++;
  for (const o of sc.oblique) if (obliqueMeets(o, X0, X1, Y0, Y1)) why.oblique++;
  const skipped = why.not_spanning + why.ends_in_curved_or_oblique + why.curved + why.oblique;
  const reasons: KeepSkipped = {};
  for (const k of ["not_spanning", "ends_in_curved_or_oblique", "curved", "oblique"] as const)
    if (why[k] > 0) reasons[k] = why[k];
  return { skipped, reasons, why, xCuts, yCuts, X0, X1, Y0, Y1 };
}

/** A keep's widest spans, in half-lattice units. */
export function clearSpan(r: RRoom, sc: WallScan) {
  const { skipped, reasons, why, xCuts, yCuts, X0, X1, Y0, Y1 } = roomWallCuts(r, sc);
  const across = widestFree(X0, X1, xCuts);
  const down = widestFree(Y0, Y1, yCuts);
  const clear = Math.min(across, down);
  return { across, down, clear, skipped, reasons, why, xCuts, yCuts, X0, X1, Y0, Y1 };
}

// ---- `stacked` ----------------------------------------------------------------------------

/** One storey as `stacked` reads it. */
export interface StackedStorey {
  level: number;
  ir: ResolvedPlan;
  authored(id: string): boolean;
}

/** The kinds `keep stacked` can name (`KIND_FACETS.stacked`). */
const STACKED_KINDS: ReadonlySet<string> = new Set(kindsWith("stacked"));
const KIND_NOUN: Record<string, string> = {
  stair: "stair",
  elevator: "lift shaft",
  escalator: "escalator",
  void: "void",
};

/** One storey a site keep reads. `level` is absent on a single-storey plan. */
export interface SiteStorey {
  level?: number;
  ir: ResolvedPlan;
}

/** What the plan says of its lot's orientation. */
export interface SiteFrame {
  /** `site { street … }`, absent when the block writes none. */
  street?: CompassWord;
  north: NorthDir;
  /** `site { boundary … }` was written (it may still have been refused, with its own error). */
  boundaryWritten: boolean;
}

/**
 * What measures a plan's site keeps (`siteKeepReader`, `src/keep-site.ts`; ADR 0038): given the
 * storeys, the frame and the lot once, it returns what measures one keep. Handed in to
 * {@link evaluateSiteKeeps} and never imported here, so a build entry that draws only
 * (`src/compile-path.ts`) does not carry the reader; every entry of the package hands it in.
 */
export type SiteKeepReader = (
  storeys: readonly SiteStorey[],
  frame: SiteFrame,
  ring: readonly Point[],
) => (rec: KeepRecord, seq: number, text: string) => KeepResult;

/** Why a site keep read by no reader is unknown ({@link evaluateSiteKeeps}). */
export const SITE_KEEP_NOT_LOADED = "not-loaded";

/** Whether a site keep was handed to {@link evaluateSiteKeeps}, or a memo answered with a result of one, since the innermost {@link memoisedBySiteKeeps} began. */
let lotRead = false;

/**
 * A memo over `cache` whose key holds the site keeps' reader only for a result that read one.
 *
 * A plan with no site keep resolves and draws the same whoever reads the lot, so its result is
 * kept under `key` alone and every entry shares the one object, reader or none. A result under
 * which a site keep was evaluated is kept under `key` and the reader's identity, so a compile
 * handed no reader ("not checked") and one handed it never answer for each other. Which it is
 * is not guessed from the source: it is whether {@link evaluateSiteKeeps} ran, here or in a memo
 * this one's `compute` read.
 */
export function memoisedBySiteKeeps<V extends object>(
  cache: Map<string, V>,
  max: number,
  key: string,
  site: SiteKeepReader | undefined,
  compute: () => V,
): V {
  const read = `${key}|Y${idToken(site)}`;
  const plain = cache.get(key);
  if (plain) return plain;
  const hit = cache.get(read);
  if (hit) {
    lotRead = true;
    return hit;
  }
  const before = lotRead;
  lotRead = false;
  let mine = true;
  try {
    const out = compute();
    mine = lotRead;
    if (cache.size >= max) {
      const oldest = cache.keys().next().value;
      if (oldest !== undefined) cache.delete(oldest);
    }
    cache.set(mine ? read : key, out);
    return out;
  } finally {
    lotRead = before || mine;
  }
}

/**
 * Measure the plan's site keeps (ADR 0038), after its last storey. `records` may hold other
 * keeps, which are skipped. `storeys` are every storey of the plan, lowest first. One step per
 * keep here, the rest by `reader`, under the caller's step meter.
 *
 * Without a `reader` nothing is measured, and nothing is said to hold: each keep's row is
 * `holds: false` with `unknown: ["not-loaded"]`, and written `hard` it is reported as not checked.
 * The refusal for a plan with no lot is made here, so it is the same with and without one.
 */
export function evaluateSiteKeeps(
  records: readonly KeepRecord[],
  storeys: readonly SiteStorey[],
  frame: SiteFrame,
  diag: (d: Diagnostic) => void,
  reader: SiteKeepReader | undefined,
): KeepResult[] {
  const out: KeepResult[] = [];
  const ring = storeys[0]?.ir.siteBoundary;
  let measure: ReturnType<SiteKeepReader> | undefined;
  for (const [seq, rec] of records.entries()) {
    const node = rec.node;
    if (!isSiteKeep(node)) continue;
    lotRead = true;
    stepSite(node.span);
    chargeSteps(1);
    const text = keepFormText(node);
    if (!ring) {
      // A boundary that was written and refused has its own error: the lot is not "missing".
      if (frame.boundaryWritten) continue;
      diag({
        severity: "error",
        code: "E_KEEP_TARGET",
        message: "This keep reads the lot, and the plan declares no site boundary",
        ...(node.span ? { span: node.span } : {}),
        hints: [`\`keep ${text}\` needs \`site { boundary (x,y) (x,y) (x,y) … }\`, the lot line it measures against`],
      });
      continue;
    }
    if (!reader) {
      out.push({
        node,
        keep: text,
        form: FORM_WORDS[node.form],
        grade: keepGradeOf(node),
        targets: ["site"],
        holds: false,
        h: 0,
        seq,
        unknown: [SITE_KEEP_NOT_LOADED],
        unmeasured: true,
        message:
          "This keep was not checked: what reads the lot is not loaded here, so nothing is known of it. A keep moves nothing.",
        hints: [`\`keep ${text}\` was not measured.`],
      });
      continue;
    }
    measure ??= reader(storeys, frame, ring);
    out.push(measure(rec, seq, text));
  }
  return out;
}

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
    const refuse = ({ code }: { code: string }, message: string, hint: string): void =>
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
      e: Record<KeepAt["edge"] & string, number>;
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
            : `\`${target.id}\` in \`${text}\` names no element on level ${fmt3(lv)}`,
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
              : `A ${el.kind} has no rectangular footprint to stack: name a rectangular room, a stair, a lift, an escalator or a void`,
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
      rects.push({
        level: lv,
        el,
        raw,
        e: { left: halfOf(raw.left), top: halfOf(raw.top), right: halfOf(raw.right), bottom: halfOf(raw.bottom) },
      });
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
      res.message = `This keep holds ${phrase} on levels ${listWords(levels.map(lvText))} with one footprint; on level ${lvText(worst.level!)} its ${worst.edge} edge is ${mmText(Math.abs(worst.h))} mm ${sideWord(vertical, worst.h)} where it is on level ${lvText(first.level)}.${MESSAGE_TAIL}`;
      res.hints = [
        `The keep names \`${target.id}\` on levels ${levels.map(lvText).join(", ")}; residual ${mmText(worst.h)} mm on ${axisWord(vertical)} (${signWord(vertical)}): its ${worst.edge} edge at ${mmText(rects.find((r) => r.level === worst.level)!.e[worst.edge!])} on level ${lvText(worst.level!)}, ${mmText(first.e[worst.edge!])} on level ${lvText(first.level)}.`,
        `Nothing was moved: each storey's \`${target.id}\` stands where its own statement puts it.`,
      ];
    }
    out.push(res);
  }
  return out;
}

// ---- reporting -----------------------------------------------------------------------------

/** One `describe().keeps[]` row (PS4.3 design §3.3). */
export interface KeepSummary {
  keep: string;
  form: string;
  grade: KeepGrade;
  level?: number;
  /** The `place`d instance it was checked in, when a component's body wrote it: `targets` are then the
   *  component's own names, and `residual_mm` is in its own frame. */
  instance?: string;
  targets: string[];
  holds: boolean;
  /** 0 on a `site coverage` or `site far` row, whose residual is a ratio and no length: such a row
   *  says `unit: "ratio"` and carries it as `residual`. */
  residual_mm: number;
  at?: KeepAt;
  measured_mm?: number;
  residuals?: { target: string; level?: number; edge?: KeepAt["edge"]; residual_mm: number }[];
  skipped_walls?: number;
  skipped?: KeepSkipped;
  /** `site` rows (ADR 0038): see {@link siteRowOf}. */
  unit?: "ratio";
  unknown?: string[];
  omitted?: { level?: number; reason: string }[];
  open_walls?: { level?: number; wall: string; at: [number, number] }[];
  courts_left_out?: { level?: number; rooms: string[]; area_m2: number }[];
  unread_rings?: { level?: number; area_m2: number }[];
  outside_lot?: true;
  sides?: { side: string; required_mm: number; measured_mm?: number; residual_mm?: number; edges: number }[];
  measured?: number;
  limit?: number;
  residual?: number;
}
