/**
 * `keep`: declared invariants, checked by `compile()` and never solved (ADR 0033; plan-soundness
 * PS4.3).
 *
 * A keep is a control statement. It is expanded with the body it sits in ({@link expandKeep}: its
 * values evaluated on the step meter, its placement and caps checked), then measured once, after
 * its storey has finished resolving, against the resolved plan in plan coordinates, or, written in a
 * component's body, once in each `place`d instance against that instance in its own frame
 * (`evaluateKeeps`); a `stacked` keep is measured after the last storey (`evaluateStacked`; both in
 * `src/keep-measure.ts`, which the resolver is handed). It reads, it never writes: nothing is moved, snapped, re-hosted or
 * re-tried, and the results live in a side table beside the resolved plan (`ir.ts`), never on an
 * element and never on the memoised AST.
 *
 * Exactness (ADR 0022, design R5/R6/R20). A datum is read as an expression in the plan would read
 * it, grid-snapped; a residual is the difference of the values compared (less the keep's own
 * `<mm>`), put on the 0.001 mm lattice ONCE by `sign(v)·round(|v|·1000)` (R6 as amended by PS4.3b,
 * `diffH`), never the difference of values rounded one by one. Every quantity is held in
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
import type { diag as makeDiagnostic } from "./diag.js";
import type { Diagnostic, RelatedSpan } from "./diagnostics.js";
import type { Frame } from "./frame.js";
import { chargeSteps, stepSite } from "./expr.js";
import { segmentsOfWall, type WallSegment } from "./geometry.js";
import { arcExtremes } from "./geometry/arc.js";
import { cellsFilled, type GridBox, GridIndex } from "./geometry/grid-index.js";
import { pointInPolygon } from "./geometry/polygon.js";
import type { RRoom, ResolvedElement, ResolvedPlan } from "./ir.js";
import { makeNaming, type Naming, type NameableRoom, nameableOf } from "./naming.js";
import { fmt3, fmtMessage, MODEL_RANGE_MM } from "./num-format.js";
import { COMPASS_DATUM_ALIASES, type DatumWord } from "./room-datums.js";
import { keepFormText, keepRefText } from "./statement-print-placed.js";
import { classifyLabelUses } from "./vocabulary.js";
import { maxOf, minOf } from "./many.js";
import { nameOrId } from "./element-name.js";

// The compiler and describe entries both load this module. Keep diag.ts off their
// startup paths (RM9.500), but check the same catalogue and retain the wire order
// severity, code, message, optional span, hints, optional relatedSpans.
type KeepError = Extract<Parameters<typeof makeDiagnostic>[0], `E_KEEP_${string}`>;

/** Most keeps one plan may declare: 12 × the 80 that would pin every edge of the largest example. */
export const MAX_KEEPS = 1_000;
/** The largest floor area ratio a `keep site far` may declare: above any building's, and small
 *  enough that the ratio's 0.000001 lattice stays exact. */
export const MAX_SITE_FAR = 1_000;
/** Most targets, or levels, one keep may name. */
export const MAX_KEEP_TARGETS = 64;

// ---- the lattice ---------------------------------------------------------------------------

/** `v` on the 0.001 mm lattice, sign-symmetric (R6), as an integer count of 0.001 mm. */
export function lattice(v: number): number {
  const r = Math.round(Math.abs(v) * 1000);
  return v < 0 && r !== 0 ? -r : r;
}
/** An edge, a length or a `<mm>` in half-lattice units. */
export const halfOf = (v: number): number => 2 * lattice(v);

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
  const refuse = ({ code }: { code: KeepError }, message: string, hint: () => string): void =>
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

export const FORM_WORDS: Record<KeepNode["form"], string> = {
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

/** Neither a failed keep nor an unavailable measurement moves any part of the plan. */
export const KEEP_LAYOUT_NOTE = " Nothing in the plan was moved.";

/** The `W_KEEP_VIOLATED` diagnostic of a broken hard keep, before its provenance is stamped. */
export function violationOf(r: KeepResult): Diagnostic {
  return {
    severity: "warning",
    code: "W_KEEP_VIOLATED" satisfies Parameters<typeof makeDiagnostic>[0],
    message: r.message!,
    ...(r.node.span ? { span: r.node.span } : {}),
    hints: r.hints!,
    ...(r.placed ? { relatedSpans: r.placed } : {}),
  };
}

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

export function datumWordName(word: DatumWord, written: string): string {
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

/** The language service's reference index (RM9.53): a no-op in every compile. */
export function noteKeepIds(node: KeepNode): void {
  if (!notingIds()) return;
  for (const r of refsOf(node)) {
    if (r.t === "room") noteIdUse("room", r.room, r.span);
    else if (r.t === "el") noteIdUse("", r.id, r.span);
  }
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

/** The row of a keep nothing was handed in to measure: `reads` is what is not loaded. It is never said to hold. */
const notMeasured = (node: KeepNode, targets: string[], seq: number, reads: string): KeepResult => {
  const text = keepFormText(node);
  return {
    node,
    keep: text,
    form: FORM_WORDS[node.form],
    grade: keepGradeOf(node),
    targets,
    holds: false,
    h: 0,
    seq,
    unknown: [SITE_KEEP_NOT_LOADED],
    unmeasured: true,
    message: `This keep was not checked: what ${reads} is not loaded here, so nothing is known of it.${KEEP_LAYOUT_NOTE}`,
    hints: [`\`keep ${text}\` was not measured.`],
  };
};

/**
 * The rows of keeps no measure was handed in for (`KEEP_MEASURES`, `src/keep-measure.ts`): a compile that
 * shows no keep's verdict (`compileDrawing`, `src/compile-drawing.ts`). Nothing is measured and nothing is
 * said to hold: each is `holds: false` with `unknown: ["not-loaded"]`. The site keeps are
 * {@link evaluateSiteKeeps}'s and are skipped. One step per keep.
 */
export const unreadKeeps = (records: readonly KeepRecord[]): KeepResult[] =>
  records.flatMap(({ node, seq }, i) => {
    if (isSiteKeep(node)) return [];
    chargeSteps(1);
    return [notMeasured(node, [], seq ?? i, "measures it")];
  });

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
        code: "E_KEEP_TARGET" satisfies KeepError,
        message: "This keep reads the lot, and the plan declares no site boundary",
        ...(node.span ? { span: node.span } : {}),
        hints: [`\`keep ${text}\` needs \`site { boundary (x,y) (x,y) (x,y) … }\`, the lot line it measures against`],
      });
      continue;
    }
    if (!reader) {
      out.push(notMeasured(node, ["site"], seq, "reads the lot"));
      continue;
    }
    measure ??= reader(storeys, frame, ring);
    out.push(measure(rec, seq, text));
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
