/**
 * `impact(before, after)` (plan-soundness card PS4.2): change one number, see what follows,
 * what stays put, and what breaks. The executable answer to "what changes, what must not".
 *
 * Both sources go through the one pipeline (`compileUncached`, the shape `reroll` proves its
 * twins with, plus `resolvePlan`, `describe()` and `lint()`, all over the same parse), and the
 * report is built on two facts that already exist: `diffPlans` says what moved, resized
 * or was re-hosted, and `describe(…, { facts: ["depends"] })` (PS4.1) says what each element
 * was derived from. Four sections:
 *
 * - **changed**: every element that changed between the sides, one that stands where it stood by another
 *   placement rule included (RM9.917, `src/analyze/placement-rule.ts`: such a row moves and holds nothing),
 *   and each axis and author-written zone (rooms, openings and walls as
 *   `diffPlans` classifies them; other kinds, and openings whose centres or jambs moved on the
 *   same wall, from their resolved position), each with `why`: the dependency chain from it back to a
 *   root that itself changed. The chain follows `on`, `hostWallId` (`host`), `axes` and
 *   `params`: a name (a `let` anywhere, a `for` variable, a component parameter) whose
 *   value, as the element's own scope and instance bind it, changed (`src/impact-bindings.ts`), plus
 *   those the element's `place … at (x, y)` and arguments read. One more edge, `joins`, is followed for a re-hosted opening only: the
 *   rooms whose change moved the spaces it joins (its `between` is read off the rooms around
 *   it, not named by it). Among a node's changed edges the chain takes the first, in that edge
 *   order and then code-unit id order, that reaches a root (a memoised depth-first search),
 *   else the first changed one: "first" is an order, not a claim about which cause mattered
 *   most. `root` says how the chain ends: `let` (a binding's expression changed, e.g. the
 *   `--set` target), `edited` (that element's own statement changed), `axis` (a positioning
 *   axis moved) or `unexplained` (no recorded dependency reaches a change: geometry found by
 *   search, such as `flush` measuring from a wall, or a `place` edited to a literal).
 * - **held**: an element that did NOT change although something it depends on (by the same
 *   four edges) changed geometry or value. A wall changes only as `diffPlans` sees it (points,
 *   arcs, closure, thickness): an opening widened in it is not a change of the wall. The "should it have followed?" signal. A
 *   relabel alone never makes a dependant held; a room relabeled together with another change of it
 *   does, as that change alone would (RM9.458). One more edge counts here and only here, `contact`
 *   (PS4.5): an authored wall or a furniture piece that lay ON a rectangular room's edge on
 *   the before side (its `depends` row's `contacts`, `src/analyze/contacts.ts`) is held when
 *   that edge's line moved and the element did not, with the room, the edge and the gap
 *   (`contact` on the step); an edge that only grew or shrank along its own line did not move.
 *   "Did not" is read twice: `diffPlans` saw no change (its tolerance hides a move of 10 mm or
 *   less), AND the element's after-side line (a wall's straight segment, a piece's back edge)
 *   is still exactly on the before-side contact line on the lattice; an element that moved
 *   with the edge by a few mm is skipped. A wall `diffPlans` calls `moved` or `resized` (its
 *   own points changed) is in `changed`, so it is never held, contact or not. When the before
 *   side's contact search was cut (`depends.contacts_truncated`), the report says so
 *   (`contacts_truncated: true`, and a line under Held): `held` may then be incomplete.
 * - **diagnostics**: `broke` (on the after side only) and `healed` (on the before side only), and
 *   `unchanged_count`. A diagnostic's element is the one recorded as it was raised, read among the elements of the
 *   statement that contains its span, in its own file and storey (`src/diagnostic-element.ts`; UTF-16 offsets move when `--set`
 *   changes the length of a value, so spans themselves never key); when the statement made several and
 *   nothing tells which, `among` lists them. The two sides are paired in passes ({@link diagnosticDelta}):
 *   by channel, code, storey and element. Grid snaps also distinguish the clause. Polygon vertices
 *   pair by written coordinates first, then by index, including vertices beyond the display limit.
 *   Other findings that name no element pair on their statement. When only the writing of
 *   a storey changed, a finding can also follow one of its statement's pieces to a new statement
 *   that raises the same message ({@link furnitureSentTo}). A side that
 *   does not resolve has no elements, so its diagnostics carry no element.
 *
 * **Naming.** An element is named by its id as `describe()` prints it. A wall `walls from
 * rooms` derived has no id an author can type, so it is named by its room phrase exactly as
 * `diffPlans` names it (`the partition between "a" and "b"`), an `open between` opening by
 * its clause (`opening between a and b`) and the statement itself as `walls from rooms`;
 * internal names (`a|b`, `exterior`, `a|b:open`) never leave this module.
 *
 * - **keeps** (ADR 0033; PS4.3 design §6, R15), present only when either side declares a
 *   `keep`: match by storey, instance and formatted text. Pair repeats with equal evaluated limits
 *   first, then pair the rest in source order. A keep that starts holding is `healed`. A failing
 *   keep is `broke` if it held before, its residual or limit changed, or its grade changed to or
 *   from hard. A keep that holds on both sides is `held` if its grade, a target it names, its
 *   residual or its limit changed. A changed limit is shown even when the measured value moved
 *   by the same amount. A keep on one side only is `added` or `removed` with the one residual it
 *   has. Everything else counts in `unchanged_count`. A target's change is read on the
 *   keep's own storey (every storey, unlike `changed[]` and
 *   `held[]` below, which are the lowest storey's): its resolved
 *   element, label aside, differs between the sides; a `stacked` keep reads every level it lists.
 *
 * **`W_KEEP_VIOLATED` is reported once, under `keeps`.** `compile()` raises it for a broken
 * hard keep, so it arrives in {@link sideDiagnostics}' `compile` channel; when both sides
 * resolve, the code is dropped there before matching, so `diagnostics.broke`/`healed`/
 * `unchanged_count` never count it and the keep row (with its residual) is the one report. When
 * a side does not resolve nothing is compared: no `keeps` section is built, and the code is left
 * out with every other warning (RM9.932), since the other side was never checked for it.
 *
 * **unknown** (AF27), present only when both sides resolve and either has one: the elements of
 * the lowest storey whose dependencies nothing proves (`depends.unknown`: a plugin's element
 * with no `ElementDef.reads`, a malformed one, or no statement found; or, as reason `budget`, a
 * row `depends` lists as `omitted`, a derived wall's included, RM9.506), each with the `side` its
 * entry comes from, the after side's for an id on both. Furniture with no written id is one
 * entry per piece as {@link alignFurniture} paired it: a removed piece is listed under its old
 * id from the before side, never confused with the piece that took its number. Its own statement gives it no edge,
 * and an element the after side lists is not given the before side's row (or contacts)
 * either: only the names its instance's `place … at (x, y)` reads do, so outside a `place` it
 * is never `held` and a change of it ends `edited` or `unexplained` with an empty chain. The
 * list says so, where silence would read as "follows nothing"; the summary gives it its own
 * section, `Unknown dependencies (n)`, after Held.
 *
 * **roofs**, **roof_windows** (RM9.308), each present only when it has a row: `diffPlans`' two lists,
 * which cover EVERY storey. On the lowest storey `changed` says the same in the same words, with
 * its `why`: a roof has no `id=`, so {@link alignRoofs} re-keys the before side by the diff's geometric
 * pairs and an inserted roof does not read as a change of the ones after it. The summary lists the
 * other storeys' rows under Changed (`Roofs on other storeys`). `roofs_omitted` says that comparison
 * ran out of its budget.
 *
 * **other_storeys** (RM9.504), present only when it has an entry: `changed`, `held`, `unknown` and
 * `totals` of each other storey with a row to give (or contacts that were cut), with its `level`, level `n` compared with level
 * `n` by the code that compares the lowest. Its roofs stay in `roofs`; a lock does not read it. All
 * these storeys share one step meter, charged for a storey's elements, walls and points before any of
 * its indexes is built. When it runs out none of them is given, and `coverage` says `budget`. The summary
 * lists them under `Changed on level n` and `Held on level n`.
 *
 * **coverage** (RM9.381), on every report: the storeys of each side each part above compared, those it
 * did not, and whether a side failed to resolve (`src/impact-coverage.ts`). On a plan of several
 * storeys the summary says the same after Changed (`Storeys compared:`).
 *
 * **id_deltas**: a separate comparison of automatic ids on every storey. It reads the
 * original IR and the furniture pairs, never the private keys or the diff's conclusions.
 * A cyclic or over-deep plugin value refuses the translation as a whole (undecided,
 * reason budget). On the lowest storey it also prevents fingerprinting: elements are
 * not compared and locks are unchecked. Each skipped comparison is named in coverage.
 * The CLI has no plugin input. On ordinary comparison exhaustion it prints the same
 * Automatic ids line or, with --json, the same refusal. This alone does not fail a lock.
 *
 * **Limits** (recorded, not hidden): elements pair by id, so under `--against` a statement
 * inserted ahead of auto-id'd elements shifts their ids (PS0.23, as in `diffPlans`), except the
 * rooms paired by the diff and other definite matches {@link alignRenames} follows, the
 * doors, windows and cased openings {@link alignOpenings} pairs as `id_deltas` says (RM9.509; `diffPlans` too, RM9.575), a
 * derived wall or `open between` whose rooms were renamed and a wall with no `id=` when one was
 * written ahead of it or taken away, which pair as `diffPlans` pairs them, and furniture with no written id, which {@link alignFurniture} pairs by its statement and then its
 * geometry. Pieces from bare component calls follow their call when identifiable. An uncertain
 * move is listed as removed and added. A storey
 * above the lowest is compared only with the one of its own number, so a renumbered or added storey
 * has no rows and is `not_compared`, and a lock reads the lowest storey only; and
 * an element whose position comes
 * from geometry it does not record as a dependency, and that does not lie on a rectangular
 * room's edge (a wall a room has outgrown without touching, a polygon room's side, a piece of
 * furniture whose back is off the edge), cannot be "held" by this definition: the breakage it
 * causes appears under `broke` instead.
 *
 * **Bounds.** Both resolutions have ended, so the anonymous furniture comparison runs under
 * a fresh step meter and pays for both sides before allocating its indexes. Every loop is bounded:
 * with E elements and walls per side (at most `MAX_ELEMENTS` = 5,000 elements per
 * resolution, plus the walls they derive), D
 * diagnostics and K the largest dependency row: pairing and classifying is O(E) map lookups;
 * the bindings are read off a resolution of their own (bounds: `src/impact-bindings.ts`);
 * the chain search visits each node once (memoised) over its edges, O(E·K), and each reported
 * chain is at most {@link MAX_WHY_DEPTH} steps, or {@link WHY_SHORT_STEPS} each once they pass
 * {@link MAX_WHY_STEPS} together, O(E·WHY_SHORT_STEPS + MAX_WHY_STEPS) to print them all; held
 * is one pass over every row, O(E·K); the steps the rows print, `why` and `because` together, are paid
 * for by the character from one `MAX_EVAL_STEPS` over all storeys before a row takes them, and a row
 * that does not fit says `why_omitted` or `because_omitted` (RM9.513); so are the author's texts that a
 * `detail`, a keep's `changed` and the summary's copy of a row's name repeat, unless shorter than the words
 * that stand for them; its contacts one map lookup and one edge each (at most
 * `MAX_CONTACTS_LISTED` per row); keying diagnostics indexes the elements' spans once and climbs
 * their nesting per diagnostic, O(E log E + D log E) (O(D·E) only when a plugin's spans cross), per
 * storey and file a diagnostic names; a diagnostic of a repeated statement reads its own text once
 * against that statement's copies, indexed once (`src/diagnostic-element.ts`); pairing the two sides
 * ({@link diagnosticDelta}) adds O(V) for V snapped room vertices (at most three detail reports
 * per room per side scan the ring). It takes O(D) map lookups, plus, for a finding that says its element, one set
 * lookup per before-side statement that shares its statement key (few; at most E/2), and O(E) once
 * for the statement keys.
 * Each source is compiled once and drawn once: its lint reads the drawing the compile made.
 *
 * Pure, synchronous, deterministic (code-unit order, never `localeCompare`), never throws on
 * user source.
 */

import {
  type BindingPair,
  type BindingSide,
  BindingChanges,
  bindingSide,
  definitionsOf,
  type StoreyBindings,
} from "./impact-bindings.js";
import { modulesOf } from "./import.js";
import { BUILTIN_REGISTRY, createRegistry } from "./registry.js";
import { checkedOptions } from "./plugin-input.js";
import { resolveAllUnmemoised, resolvePlan } from "./resolve-full.js";
import { exprReads, type TracedStorey, traceScopes } from "./scope-trace.js";
import { NULL_WORLD } from "./world.js";
import type { LetNode, PlanNode, Statement, StripNode, WallsFromRoomsNode } from "./ast.js";
import type { DescribeOptions } from "./describe.js";
import type {
  DependsEntry,
  DependsFacts,
  DependsSpent,
  DependsUnknown,
  DerivedWallDepends,
} from "./analyze/depends.js";

/** One `ImpactReport.unknown` entry (AF27): `depends.unknown`'s, and the side it was read on.
 *  One entry per element: for one unknown on both sides, the after side's wins. Unnamed
 *  furniture is paired first, so a removed piece keeps its own entry under its old id. */
export interface ImpactUnknown extends Omit<DependsUnknown, "reason"> {
  /** `depends.unknown`'s reasons, or `budget`: `describe` lists the element's row with
   *  `omitted: "budget"`, so what it depends on was not read (no `span` then). */
  reason: DependsUnknown["reason"] | "budget";
  /** A derived wall (`reason: "budget"` only): it has no id an author can type, so `id` is its room
   *  phrase as {@link ImpactChange.name} gives it. */
  derived?: true;
  side: "before" | "after";
}
import { dependsFacts, indexStatements } from "./analyze/depends.js";
import { type PlacementRules, ruleDetail } from "./analyze/placement-rule.js";
import { diagnosticLocator, quotedWords } from "./diagnostic-element.js";
import { ownerOfSpan } from "./diagnostic-owner.js";
import { pinchKeys } from "./pinch-compare.js";
import type { SnapOwner, VertexSnap } from "./ir/silent-accepts.js";
import { type FloorShape, floorKey, sharedFloor } from "./analyze/shared-floor.js";
import { faceCover, floorMeasurement } from "./analyze/face-cover.js";
import { holdsCircle, unassignedPieces } from "./analyze/unassigned-pieces.js";
import { EXTERIOR_NODE } from "./analyze/rooms.js";
import type { FacePiece } from "./analyze/wall-faces.js";
import { roomCurveCount } from "./geometry/room-ring.js";
import type { Diagnostic, Severity } from "./diagnostics.js";
import {
  type AreaFact,
  areaDelta,
  type DiffAreas,
  diffSides,
  spacesPhrase as spaces,
  removedWallKey,
  emptyAreas,
  type OpeningChange,
  type RoomChange,
  type FloorChange,
  floorChange,
  type RoomPair,
  type StoreyDiff,
  type WallChange,
} from "./diff.js";
import {
  demolishedRoof,
  type RoofChange,
  type RoofDiff,
  roofDetail,
  roofName,
  type RoofWindowChange,
  roofWindowDetail,
} from "./diff-roofs.js";
import { chargeSteps, closest, MAX_EVAL_STEPS, withStepMeter } from "./expr.js";
import type {
  RDoor,
  ResolvedElement,
  ResolvedPlan,
  RFurniture,
  ROpening,
  RRoofWindow,
  RRoom,
  RStair,
  RWall,
} from "./ir.js";
import {
  asDrawn,
  elementKey,
  furnitureCalls,
  type FurnitureCalls,
  idDeltas,
  idWritten,
  keyOf,
  pairFurniture,
  reservePluginValue,
  reservePluginStatements,
  sameCoordinate,
  sameFingerprint,
  type IdDeltas,
} from "./id-deltas.js";
import { isPluginElement } from "./ir/side-tables.js";
import { lex } from "./lexer.js";
import type { ResolvedLevel } from "./ir.js";
import { keepResultsOf } from "./ir/side-table-reads.js";
import { type KeepAt, type KeepResult, planIdOf } from "./keep.js";
import { mmNumber } from "./keep-mm.js";
import { keepResidualNumber, ratioNumber } from "./keep-rows.js";
import { keepHalfOf } from "./keep-summary.js";
import { keepRefsOf } from "./keep-refs.js";
import { DEFAULT_RULESET, lintAfterCompileWithCoverage } from "./lint.js";
import { checkLocks, type ImpactLock, type ResolvedLockElement, type ResolvedLockSide, lockSpanOf } from "./lock.js";
import { coverageLines, coverageOf, type ImpactCoverage } from "./impact-coverage.js";
import { roomAsRewritten } from "./room-rewriting.js";
import { hasClosingSegment } from "./geometry.js";
import { sizesChange } from "./door-sizes.js";
import { revealChange } from "./elements/reveal.js";
import {
  asideDetail,
  bentDetail,
  geometryChange,
  mm,
  offsetPhrase,
  revealDetail,
  sizesDetail,
  wallDetail,
} from "./impact-geometry.js";
import { opensInMiddle } from "./analyze/door-pair-spans.js";
import { liesOnLine, type RoomEdge, roomEdgeLine } from "./analyze/contacts.js";
import { fmt6, fmtMessage, fmtHalfLattice, plainDigits, roundArea } from "./num-format.js";
import {
  idRows,
  type IdRow,
  markNumbered,
  numberedNote,
  type OpeningMatch,
  pairOpenings,
  type PlainOpening,
  removedKey,
} from "./pair-openings.js";
import { parse } from "./parser.js";
import { compileUncached } from "./compile-uncached.js";
import { SCENE_MEMO_MAX } from "./scene-memo.js";
import { expectScene } from "./scene-memo-read.js";
import type { CompileOptions, CompileResult } from "./types.js";
import { derivedRingsOf, diffWallNameOf } from "./wall-phrase-diff.js";
import { pushAll } from "./many.js";

/** The longest `why` chain reported; a longer one ends with `truncated: true`. A count. */
export const MAX_WHY_DEPTH = 32;
/** How many of a repeated statement's elements a diagnostic that names none of them lists
 *  ({@link ImpactDiagnostic.among}). */
export const AMONG_MAX = 4;

/**
 * The most `why` steps the rows of one report may list between them before every chain is held to
 * {@link WHY_SHORT_STEPS}. A count. Rooms chained `right-of` one another repeat each other's
 * chains, so 1,472 of them listed 46,600 steps and a reply of 4.6 MB (card RM9.458).
 */
export const MAX_WHY_STEPS = 4096;
/** The most steps a chain lists in a report past {@link MAX_WHY_STEPS}. */
export const WHY_SHORT_STEPS = 4;
/** The longest text of a changed `let` a step repeats, in characters: its texts before and after
 *  together, or the names it reads. A longer one is written once, in `lets`, and the step says
 *  {@link LET_TEXT_IN_LETS} or {@link LET_READS_IN_LETS} beside the name (card RM9.513). */
export const MAX_LET_TEXT = 160;
/** What a step says of a `let` whose text is longer than {@link MAX_LET_TEXT}. */
export const LET_TEXT_IN_LETS = "changed; its text is in lets";
/** What it says of one whose own text is the same and which reads more names than that. */
export const LET_READS_IN_LETS = "reads changed names; they are in lets";
/** What stands for a text of the author's that the step budget left out ({@link WhyBudget}). */
const NOT_LISTED = "(not listed: step budget exhausted)";
/** What one element or wall of a storey above the lowest is charged before that storey is indexed. */
const STOREY_STEPS_PER_ELEMENT = 32;

/** Options `impact` shares with `compile()`, as `reroll` takes them. */
export interface ImpactOptions {
  /** The environment both sides resolve `import`s through, unless {@link beforeWorld} is given. */
  world?: CompileOptions["world"];
  /** The before side's environment, when it differs (`--against` a file in another directory). */
  beforeWorld?: CompileOptions["world"];
  plugins?: CompileOptions["plugins"];
  /** Ids that must not change (card B1): the report gains {@link ImpactReport.lock}. */
  lock?: readonly string[];
}

/** One link of a `why` chain or a held element's `because`. */
export interface ImpactStep {
  /** The edge followed: a depends `on` id, the host wall, an axis, a `let` read, (for a
   *  re-hosted opening only) a room whose change moved the spaces it joins, or (in `held`
   *  only) a room edge the element lay on (PS4.5). */
  via: "on" | "host" | "axis" | "param" | "joins" | "contact";
  /** The dependency, named as the report names everything (never an internal name); a
   *  contact's is the room edge as a datum is written (`a.right`). */
  name: string;
  /** How it changed, briefly (`resized`, `moved 500 mm right`, `4000 → 4500`). */
  change: string;
  /** `via: "contact"` only: where the element stayed and where the edge went. */
  contact?: ImpactContact;
}

/** A held element's contact with a room edge that moved (PS4.5). Positions are mm on the
 *  0.001 mm lattice, in the resolved plan's frame (`+y` down the page). */
export interface ImpactContact {
  /** The room's id. */
  room: string;
  edge: RoomEdge;
  /** The coordinate the edge's line fixes: `x` for `left`/`right`, `y` for `top`/`bottom`. */
  axis: "x" | "y";
  /** The line the element lay on, and still lies on (the edge's before-side position). */
  stayed_mm: number;
  /** The edge's after-side position. */
  moved_to_mm: number;
  /** How far apart they now stand, `|moved_to_mm − stayed_mm|`. */
  gap_mm: number;
}

/** One changed element. */
export interface ImpactChange {
  /** How the report names it: its id, or a derived wall's room phrase. */
  name: string;
  /** Its id, when an author can type it (absent on a derived wall or opening). */
  id?: string;
  kind: string;
  derived?: true;
  /** `reshaped` (appended, PS0.22): a room with the same area and extent and another outline; it read `changed`. */
  change: "added" | "removed" | "moved" | "resized" | "rehosted" | "relabeled" | "rethickened" | "changed" | "reshaped";
  /** The change as a phrase (`moved 500 mm right`, `resized (20 m² → 22.5 m²; right edge +500 mm)`). */
  detail: string;
  /** The ids or the label `detail` would quote did not fit in the step budget, as on
   *  {@link why_omitted}: it says `(not listed: step budget exhausted)` for them. */
  detail_omitted?: "budget";
  /** The chain from this element to the root that changed; empty when it is its own root. */
  why: ImpactStep[];
  /** How the chain ends (see the module header). */
  root: "let" | "edited" | "axis" | "unexplained";
  /** Present when `why` stops short of the chain's end: at {@link MAX_WHY_DEPTH} steps, or at
   *  {@link WHY_SHORT_STEPS} when the report's chains together pass {@link MAX_WHY_STEPS}. `root` is
   *  the whole chain's all the same. */
  truncated?: true;
  /** With `truncated`: how many steps `why` leaves out, and the last of them, what changed first. The
   *  others are the `why` of the last element `why` names, in its own row. */
  omitted?: { steps: number; last: ImpactStep };
  /** `why` is empty because its steps, and those of the rows before it, did not fit in the step budget
   *  ({@link WhyBudget}, RM9.513): it does not say the element was edited itself. `truncated` is set and
   *  `omitted` is absent; `root` is the chain's all the same. */
  why_omitted?: "budget";
  /** With `root: "unexplained"`: an element the chain could have run through has no list of what it
   *  depends on (the step budget of `depends`, RM9.506), so what lies behind it is unknown. */
  unread?: "budget";
  /** A room only (RM9.46, appended): its area on each side it is on, `describe()`'s figure. */
  area_m2?: ImpactAreaDelta;
  /** A room only, when `describe()` gives its net area on each side it is on (RM9.46, appended). */
  net_area_m2?: ImpactAreaDelta;
  /** A door, window, cased opening or outdoor surface that `id_deltas` leaves undecided (RM9.491, appended): the row pairs in
   *  the order written, so it may compare two different openings. */
  by_number?: true;
}

/**
 * An area before and after an edit, in m² as `describe()` rounds it (RM9.46). `before` is absent
 * for a room the edit added and `after` for one it removed; `delta` is `after − before` with an
 * absent side read as 0, rounded to 0.01 m².
 */
export interface ImpactAreaDelta {
  before?: number;
  after?: number;
  delta: number;
}

/** `ImpactReport.totals` (RM9.46): the lowest storey's floor area (the storey `changed[]` reads),
 *  and its net floor area when `describe()` gives one on both sides. */
export interface ImpactTotals {
  area_m2: ImpactAreaDelta;
  net_area_m2?: ImpactAreaDelta;
}

/** A room with no `changed[]` row whose net area is not what it was: its outline stands, and a wall on
 *  or in it does not (RM9.712). */
export interface ImpactNetArea {
  name: string;
  id: string;
  net_area_m2: ImpactAreaDelta;
}

/** One element that stayed put although a dependency changed. */
export interface ImpactHeld {
  name: string;
  id?: string;
  kind: string;
  derived?: true;
  /** Every direct dependency that changed. */
  because: ImpactStep[];
  /** `because` is empty because its steps did not fit in the step budget, as on
   *  {@link ImpactChange.why_omitted}. */
  because_omitted?: "budget";
}

/** A `let` or assignment whose text changed, or whose value did through a name it reads: one entry for each
 *  place of the source that binds it, so two scopes can each have a `W`. */
export interface ImpactLet {
  name: string;
  /** The expression as written on each side (absent on the side that lacks the `let`). */
  before?: string;
  after?: string;
  /** For a `let` whose own text is unchanged: the changed `let`s it reads. */
  reads?: string[];
}

/** One diagnostic on one side only. */
export interface ImpactDiagnostic {
  code: string;
  severity: Severity;
  /** The element whose statement raised it, named as the report names elements; absent for a
   *  plan-level diagnostic, and when the statement made several elements and nothing says which
   *  one is meant ({@link among}). */
  element?: string;
  /** Appended (PS4.6): the statement made several elements on the diagnostic's storey (a `for` body,
   *  a component placed more than once) and neither the diagnostic's instance nor an id it quotes
   *  picks one, so it is about one of these and names none: the first {@link AMONG_MAX} of them, in
   *  element order. */
  among?: string[];
  /** With `among`: how many elements the statement made, the listed ones included. */
  among_count?: number;
  /** With `among: []`: the names did not fit the report's character budget ({@link pays}). */
  among_omitted?: "budget";
  message: string;
  level?: number;
  /** Which pass raised it: `compile` (parse, resolve, render; a broken hard keep's `W_KEEP_VIOLATED` is raised here and reported under `keeps` instead) or `lint`. */
  channel: "compile" | "lint";
  /** Which thickness on a `walls from rooms` statement the grid moved. */
  clause?: "exterior" | "partition";
}

/** One keep in the `keeps` section (PS4.3 design §6). */
export interface KeepImpact {
  /** The keep as `arch fmt` prints it, without `keep` and the grade. */
  keep: string;
  /** Its grade, or `{ before, after }` when an edit changed it. */
  grade: KeepResult["grade"] | { before: KeepResult["grade"]; after: KeepResult["grade"] };
  /** Its storey, on a multi-storey plan (absent for a `stacked` keep, which spans storeys). */
  level?: number;
  /** Position among keeps of this text on its storey and instance, from 1 in source order.
   *  Taken from the after side, or the before side for a removal. */
  occurrence: number;
  /** The `place`d instance it was checked in, when a component's body wrote it. */
  instance?: string;
  /** The reported residual in mm on each side it exists on (`before` absent when added,
   *  `after` absent when removed). */
  residual_mm: { before?: number; after?: number };
  /** The evaluated requirement, only when it changed across a matched pair. A setback with
   *  several requirements reports each change under its own `sides` entry. */
  limit_mm?: { before: number; after: number };
  /** On `site coverage` and `site far` (ADR 0038), both `residual_mm` (limit − measured)
   *  and `limit_mm` are ratios. Coverage is a fraction of 1. */
  unit?: "ratio";
  /** A keep that reads the lot, on each side it could not be checked in full on: why
   *  (`describe().keeps[].unknown`). A side listed here with no `residual_mm` was not measured at
   *  all; with one, the residual is of the part that was measured. */
  unknown?: { before?: string[]; after?: string[] };
  /** The storeys left out of the measure on each side (`describe().keeps[].omitted`). */
  omitted?: { before?: { level?: number; reason: string }[]; after?: { level?: number; reason: string }[] };
  /** Part of a building stands outside the lot, on each side it does. */
  outside_lot?: { before?: true; after?: true };
  /** `site setback`: every side written, with its residual on each side of the comparison (absent
   *  where it was not measured), so a side that is not the least is seen to move too. */
  sides?: { side: string; residual_mm: { before?: number; after?: number }; limit_mm?: KeepImpact["limit_mm"] }[];
  /** Where the reported residual stands (the after side's; the before side's when removed). */
  at?: KeepAt;
  /** The targets it names whose element changed on its storey (a `stacked` keep: on any level
   *  it lists), by id or `axis <label>`, in the order the keep names them. */
  changed: string[];
  /** `changed` is empty because its names did not fit in the step budget, as on
   *  {@link ImpactChange.why_omitted}: at least one target changed. */
  changed_omitted?: "budget";
  /** Its UTF-16 span on the after side (the before side's when removed). */
  span?: [number, number];
}

/**
 * What changed on one storey above the lowest (RM9.504), level `n` against level `n`: `changed`, `held`,
 * `unknown` and `totals` as the report gives them for the lowest storey, with the same words. Its roofs
 * are in `roofs` and `roof_windows`, its diagnostics and keeps in their own parts, each with a `level`.
 */
export interface ImpactStoreyChanges {
  level: number;
  changed: ImpactChange[];
  held: ImpactHeld[];
  contacts_truncated?: true;
  /** Present only when the step budget left out the row of a before-side wall or piece of furniture,
   *  its contacts included (RM9.506): `held` may miss a contact then too. */
  contacts_omitted?: "budget";
  unknown?: ImpactUnknown[];
  totals: ImpactTotals;
  /** As {@link ImpactReport.net_areas}, for this storey. */
  net_areas?: ImpactNetArea[];
}

/** `ImpactReport.keeps`. */
export interface ImpactKeeps {
  /** Includes a still-broken keep whose limit changed or whose grade changed to or from hard. */
  broke: KeepImpact[];
  /** Includes a keep that holds on both sides under different limits, even at the same residual. */
  held: KeepImpact[];
  /** Did not hold before and holds now, possibly under a changed requirement (`limit_mm`). */
  healed: KeepImpact[];
  added: KeepImpact[];
  removed: KeepImpact[];
  unchanged_count: number;
}

export interface ImpactReport {
  /** Both sides resolved. When false, `changed`/`held` are empty and `broke` holds the errors. */
  ok: boolean;
  lets: ImpactLet[];
  changed: ImpactChange[];
  held: ImpactHeld[];
  /** Present (true) only when the before side's contact search was cut
   *  (`depends.contacts_truncated`): `held` may miss a contact then. */
  contacts_truncated?: true;
  /** Present only when the step budget left out the row of a before-side wall or piece of furniture,
   *  its contacts included (RM9.506): `held` may miss a contact then too. */
  contacts_omitted?: "budget";
  diagnostics: {
    broke: ImpactDiagnostic[];
    healed: ImpactDiagnostic[];
    unchanged_count: number;
    /** The errors both sides have (RM2.3, appended), as the after side raises them: they are among
     *  `unchanged_count`. Absent when there is none, so on most plans that resolve on both sides
     *  (`E_DRAWING_LIMIT` is raised after a plan resolved). */
    unchanged_errors?: ImpactDiagnostic[];
  };
  /** The keeps, matched across the sides; present only when both sides resolve and either
   *  declares a keep (see the module header). */
  keeps?: ImpactKeeps;
  /** The lock check, present only when {@link ImpactOptions.lock} was given (`src/lock.ts`). */
  lock?: ImpactLock;
  /** The lowest storey's floor areas before and after, the storey `changed[]` reads (RM9.46,
   *  appended); present only when both sides resolve. */
  totals?: ImpactTotals;
  /** The elements whose dependencies nothing proves (AF27, appended; see the module header),
   *  sorted by id; present only when both sides resolve and there is one. */
  unknown?: ImpactUnknown[];
  /** Changes of automatic ids across all storeys. Absent on failure or when there are none. */
  id_deltas?: IdDeltas;
  /** `diffPlans`' `roofs` and `roofWindows` (RM9.308, appended): every storey's, each row with its
   *  `level`; absent when there is no row. */
  roofs?: RoofChange[];
  roof_windows?: RoofWindowChange[];
  /** The roof comparison ran out of its step budget: no list above means nothing was compared. */
  roofs_omitted?: "budget";
  /** The other storeys with a row to give (RM9.504, appended), lowest first; absent when none has one.
   *  `coverage.other_storeys` says which were compared, so a storey with no entry can be told from one
   *  nobody read. */
  other_storeys?: ImpactStoreyChanges[];
  /** The lowest storey's rooms with no row in `changed` whose net area changed (RM9.712, appended):
   *  with the rows they account for the change of the net total. Absent when there is none. */
  net_areas?: ImpactNetArea[];
  /** Which storeys of each side every part of this report compared (RM9.381, appended). */
  coverage: ImpactCoverage;
  /** The report as human lines (sections Lets / Changed / Held, Unknown dependencies and
   *  Automatic ids when present, Broke / Healed, then the keeps' and the lock's when present). */
  summary: string[];
}

// ---------------------------------------------------------------------------------------
// One side

/** A changed binding, briefly: `4000 → 4500`, `reads W`, or `changed` when it has no text. */
const letChangePhrase = (l: ImpactLet): string =>
  l.reads
    ? `reads ${l.reads.join(", ")}`
    : l.before === undefined && l.after === undefined
      ? "changed"
      : `${l.before ?? "(none)"} → ${l.after ?? "(none)"}`;

/** The thickness written for a derived wall, the rooms left out that matter to it, and the status. */
interface RingSays {
  thickness: string;
  leftOut: string;
  status: string;
}
/** Made by {@link ringReader}. */
type RingReader = (w: RWall) => RingSays;

interface Side {
  /** Bare call identities, shared by the storeys of this draft. */
  calls?: FurnitureCalls;
  /** One key per source statement, shared by its instances on every storey. */
  statementKeys: Map<Statement, string>;
  /** The facts read so far, by storey, and what they spent of the side's one budget. */
  depends: { spent: DependsSpent; read: Map<ResolvedPlan, DependsFacts> };
  index?: ReturnType<typeof indexStatements>;
  plan: PlanNode | undefined;
  ok: boolean;
  ir: ResolvedPlan | null;
  /** Every storey's elements, for keying diagnostics. */
  allElements: ResolvedElement[];
  diagnostics: Array<{ d: Diagnostic; channel: ImpactDiagnostic["channel"] }>;
  /** Codes withheld on particular storeys because their transfer searches did not finish. */
  uncheckedTransfers?: Map<string, ReadonlySet<number>>;
  rows: Map<string, DependsEntry>;
  derivedRows: Map<string, DerivedWallDepends>;
  /** The lowest storey's `depends.unknown` (AF27), and its rows whose lists were omitted (RM9.506);
   *  {@link alignFurniture} re-keys its ids. */
  unknown: Omit<ImpactUnknown, "side">[];
  /** The kinds a plugin resolves on this side (AF27): their fingerprints keep every own field. */
  pluginKinds: Set<string>;
  /** Element (and wall) fingerprints by id: the resolved fields, without spans or internals. */
  fp: Map<string, string>;
  kind: Map<string, string>;
  name: Map<string, string>;
  /** True for a derived wall or a derived opening with no typed id. */
  derived: Set<string>;
  /** Roofs and roof windows marked `status demolish`: gone for the diff, still in the source. */
  demolished: Set<string>;
  /** The statement each element came from, span-blind. */
  stmt: Map<string, string>;
  /** What its `strip` gives each room of one (RM9.458), span-blind; the rooms share the text. */
  strip: Map<string, string>;
  /** The rooms written `clear`: `walls from rooms` gives the thickness their size adds (RM9.932). */
  clear: Map<string, true>;
  /** By instance path, what its `walls from rooms` says of a wall derived there (RM9.932), span-blind. Asked of
   *  a wall of either side: one only the other side has is missing for its rooms' sake when this is the same. */
  rings: Map<string, RingReader>;
  /** The id each element has in its own side's trace of bindings, by the key it has here. */
  traced: Map<string, string>;
  /** Each element's instance path. */
  instance: Map<string, string>;
  axes: Map<string, string>;
  /** The lowest storey's rooms by id, for reading a contact's edge (PS4.5). */
  rooms: Map<string, RRoom>;
  /** Walls and furniture by key for contact checks (PS4.5) and the two rooms of
   *  a derived partition. Derived walls have their own private keys. */
  bodies: Map<string, RWall | RFurniture>;
  /** The lowest storey's contact search was cut (`depends.contacts_truncated`). */
  contactsTruncated: boolean;
  /** The storey has a wall or piece of furniture whose row, contacts included, the budget left out. */
  contactsOmitted: boolean;
  /** Every element and wall by key, for its placement rule (RM9.917). */
  placed: Map<string, ResolvedElement | RWall>;
  /** Openings' resolved `at` and furniture's `at`/`size`, for move/resize phrases. */
  at: Map<string, { x: number; y: number }>;
  size: Map<string, { w: number; h: number }>;
  /** Resolved stairs in plan coordinates, to distinguish rail-only edits from combined changes. */
  stairs: Map<string, RStair>;
  /** The elements whose key has more than their plain fields ({@link writtenAside}), to say which of the two changed. */
  aside: Map<string, ResolvedElement>;
  /** Every accepted keep, measured (`undefined` when the side declares none or does not resolve). */
  keeps?: KeepResult[];
  /** The storeys, for reading a keep's targets on its own storey. */
  levels: readonly ResolvedLevel[];
  /** The elements a lock can name, with their spans and whether their id was written. */
  lock: ResolvedLockSide;
}

const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

function nameOf(e: ResolvedElement): { name: string; derived: boolean } {
  if (e.kind === "walls")
    return { name: e._instance ? `walls from rooms in ${e._instance}` : "walls from rooms", derived: true };
  if (e.kind === "opening") {
    const d = (e as ROpening)._derived;
    if (d && !d.idAuthored) return { name: `opening between ${d.between[0]} and ${d.between[1]}`, derived: true };
  }
  return { name: e.id, derived: false };
}

/**
 * @internal One compile whose Scene the `lint()` of the same source then reads (`src/scene-memo.ts`),
 * so a plan is drawn once, not twice (card RM9.458). The memo keeps few storeys, and no plugin's
 * registry outlives a compile, so such a side is compiled as before. `annotate` changes no
 * diagnostic: it only marks the drawn nodes, as lint's own drawing does.
 */
export function compileForLint(source: string, opts: ImpactOptions, storeys: number): CompileResult {
  const { world, plugins } = opts;
  if (plugins?.length || storeys > SCENE_MEMO_MAX) return compileUncached(source, { world, plugins });
  expectScene({ annotate: true });
  return compileUncached(source, { world, plugins, annotate: true });
}

/** Diagnostics from both passes, each tagged with the pass that raised it. `diagnosticDelta` drops `W_KEEP_VIOLATED` from the `compile` channel when both sides resolve. */
function sideDiagnostics(
  source: string,
  opts: ImpactOptions,
  storeys: number,
  compiled: readonly Diagnostic[] = compileForLint(source, opts, storeys).diagnostics,
): Pick<Side, "diagnostics" | "uncheckedTransfers"> {
  const lint = lintAfterCompileWithCoverage(source, { world: opts.world, plugins: opts.plugins });
  // One entry per rule, with at most one level per storey. A grounded storey
  // never needs a transfer check, so a skip here always names its levels.
  const uncheckedTransfers = new Map<string, ReadonlySet<number>>();
  for (const family of lint.coverage?.families ?? []) {
    for (const skip of family.skipped ?? []) {
      if (skip.reason !== "arrival-budget") continue;
      const levels = new Set(skip.levels);
      for (const code of skip.codes ?? []) uncheckedTransfers.set(code, levels);
    }
  }
  return {
    diagnostics: [
      ...compiled.map((d) => ({ d, channel: "compile" as const })),
      ...lint.diagnostics.map((d) => ({ d, channel: "lint" as const })),
    ],
    uncheckedTransfers,
  };
}

/** What `compile()` said of a side. */
const compiledOf = (side: Side): Diagnostic[] =>
  side.diagnostics.filter((x) => x.channel === "compile").map((x) => x.d);

function readSide(source: string, opts: ImpactOptions, compiled?: readonly Diagnostic[]): Side {
  const aopts: DescribeOptions = { world: opts.world, plugins: opts.plugins };
  const { ir, levels, plan } = resolvePlan(source, aopts);
  const keeps = ir ? keepResultsOf(ir, levels) : undefined;
  const side: Side = {
    statementKeys: new Map(),
    depends: { spent: { steps: 0 }, read: new Map() },
    plan,
    ok: ir !== null,
    ir,
    allElements: ir ? (levels.length > 0 ? levels.flatMap((l) => l.ir.elements) : ir.elements) : [],
    ...sideDiagnostics(source, opts, Math.max(1, levels.length), compiled),
    ...(keeps ? { keeps } : {}),
    levels,
    ...emptyIndexes(),
  };
  return side;
}

/** The part of a {@link Side} read off one storey, still empty. */
function emptyIndexes(): Omit<
  Side,
  "statementKeys" | "depends" | "plan" | "ok" | "ir" | "allElements" | "diagnostics" | "levels"
> {
  return {
    rows: new Map(),
    derivedRows: new Map(),
    unknown: [],
    pluginKinds: new Set(),
    fp: new Map(),
    kind: new Map(),
    name: new Map(),
    derived: new Set(),
    demolished: new Set(),
    stmt: new Map(),
    strip: new Map(),
    clear: new Map(),
    rings: new Map(),
    instance: new Map(),
    traced: new Map(),
    axes: new Map(),
    rooms: new Map(),
    bodies: new Map(),
    placed: new Map(),
    contactsTruncated: false,
    contactsOmitted: false,
    at: new Map(),
    size: new Map(),
    stairs: new Map(),
    aside: new Map(),
    lock: { elements: new Map(), upper: new Set() },
  };
}

/** Did both plans import the same texts, in the order they were loaded? Wherever each was read from. */
function sameModules(a: PlanNode, b: PlanNode): boolean {
  const [x, y] = [a, b].map((plan) => [...(modulesOf.get(plan)?.values() ?? [])].map((m) => m?.src));
  return x!.length === y!.length && x!.every((src, i) => src === y![i]);
}

/** Is one text the other with one number or name written differently? One walk from each end. */
function oneWordDiffers(a: string, b: string): boolean {
  const short = Math.min(a.length, b.length);
  let start = 0;
  while (start < short && a[start] === b[start]) start++;
  let end = 0;
  while (end < short - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  return [a, b].every((s) => /^\w*(\.\w+)?$/.test(s.slice(start, s.length - end)));
}

/** The bindings of both sides, each read off a resolution of its own (`src/impact-bindings.ts`); undefined
 *  when either was not read whole: a part of the bindings would say that an element did not follow one. */
function bindingsOf(
  before: { source: string; side: Side; opts: ImpactOptions },
  after: { source: string; side: Side; opts: ImpactOptions },
  numbersOnly?: boolean,
): BindingChanges | undefined {
  const defs = definitionsOf(before.side.plan!, after.side.plan!);
  if (!defs) return undefined;
  const a = traceSide(before.source, before.side, defs[0]!, before.opts);
  const b = a && traceSide(after.source, after.side, defs[1]!, after.opts);
  if (!a || !b) return undefined;
  // The modules the plans import are part of what changed, unless both read the same ones.
  const oneWord = sameModules(before.side.plan!, after.side.plan!) && oneWordDiffers(before.source, after.source);
  furnitureCalls(before.side, after.side, a, b, { numbersOnly, oneWord });
  return new BindingChanges(a, b);
}

function traceSide(
  source: string,
  side: Side,
  defs: Parameters<typeof bindingSide>[2],
  opts: ImpactOptions,
): BindingSide | undefined {
  const plan = side.plan!;
  const registry = opts.plugins?.length ? createRegistry(opts.plugins) : BUILTIN_REGISTRY;
  const { value, trace } = traceScopes(() => resolveAllUnmemoised(plan, registry, opts.world ?? NULL_WORLD));
  if (trace.exhausted || value.diagnostics.some((d) => d.severity === "error")) return undefined;
  const storeys = new Map<number | undefined, TracedStorey>();
  for (const l of value.levels.length > 0 ? value.levels : [{ ir: value.ir, level: undefined }]) {
    const storey = trace.storeys.get(l.ir);
    if (storey) storeys.set(l.level, storey);
  }
  return bindingSide(source, plan, defs, trace, storeys);
}

/** One storey's facts from the side's one budget. The storeys below it are charged first, once each,
 *  so that `describe` omits the same rows (RM9.506). */
function dependsOf(side: Side, ir: ResolvedPlan): DependsFacts | undefined {
  if (!side.index) return undefined;
  const { spent, read } = side.depends;
  for (const l of side.levels.length > 0 ? side.levels : [{ ir }]) {
    if (!read.has(l.ir)) read.set(l.ir, dependsFacts(l.ir, side.index, spent));
    if (l.ir === ir) break;
  }
  return read.get(ir);
}

/** One storey's depends rows, exactly as `describe(…, { facts: ["depends"] }).depends`
 *  carries them, built from this resolve directly: no second resolve, no summary, and none of
 *  the keep facts `describe` would add (impact reads only the element and derived-wall rows). */
function readDepends(side: Side, ir: ResolvedPlan): void {
  const deps = dependsOf(side, ir);
  side.unknown = [...(deps?.unknown ?? [])];
  // A row whose lists the step budget left out proves nothing (RM9.506): it is unknown, not a row
  // with no dependency.
  for (const r of deps?.elements ?? []) {
    if (r.omitted) {
      side.unknown.push({ id: r.id, kind: r.kind, reason: r.omitted });
      if (r.hostWallIds) side.rows.set(r.id, r);
      if (r.kind === "wall" || r.kind === "furniture") side.contactsOmitted = true;
    } else side.rows.set(r.id, r);
  }
  for (const r of deps?.derived_walls ?? []) {
    const key = derivedWallKey(r.name);
    if (r.omitted) side.unknown.push({ id: key, kind: "wall", reason: r.omitted, derived: true });
    else side.derivedRows.set(key, r);
  }
  side.contactsTruncated = deps?.contacts_truncated === true;
  for (const a of ir.axes ?? []) side.axes.set(a.label, `${a.axis}:${a.pos}`);
}

/** `side` with its indexes read off another of its storeys. It has no lock and no keeps: a lock reads
 *  the lowest storey, and the keeps cover every storey already. */
function storeySide(side: Side, level: number): Side {
  const { ir } = side.levels.find((l) => l.level === level)!;
  const { keeps: _keeps, ...rest } = side;
  const out: Side = { ...rest, ir, ...emptyIndexes() };
  // Paid for before any index is built: what is read of an element or wall, and of its points.
  let n = 1;
  for (const e of [...ir.elements, ...ir.walls] as Array<{ points?: unknown[]; poly?: unknown[] }>)
    n += STOREY_STEPS_PER_ELEMENT + (e.points?.length ?? 0) + (e.poly?.length ?? 0);
  chargeSteps(n);
  readDepends(out, ir);
  return out;
}

/** A derived wall's resolved id (in particular `exterior`) can also name a room.
 * Keep it private on both sides, including when the room exists on just one. */
export const derivedWallKey = (id: string): string => `wall\u0000${id}`;

/** Both lowest storeys share one plugin value budget. A failure discards
 * the partial indexes before pairing, including furniture and roof re-keying.
 * `roofs` false leaves them out: a storey above the lowest has its own in `roofs`. */
function indexElements(side: Side, opts: ImpactOptions, roofs = true): void {
  const { ir, plan, levels } = side;
  if (!ir) return;
  if (roofs && plan) {
    side.index = indexStatements(plan, opts.plugins);
    readDepends(side, ir);
  }
  const { index } = side;
  const statementKey = (s: Statement) => {
    const hit = side.statementKeys.get(s);
    if (hit !== undefined) return hit;
    chargeSteps(1);
    const text = keyOf(s);
    side.statementKeys.set(s, text);
    return text;
  };
  const sharedKeys = new Map<StripNode, string>();
  for (const e of ir.elements as ResolvedElement[]) {
    if (e.kind === "walls") {
      const s = index?.statement(e.span, e._file);
      if (s?.kind === "walls") side.rings.set(e._instance ?? "", ringReader(s, e._instance));
    }
    if (e.kind === "walls" || e.kind === "wall" || side.kind.has(e.id)) continue;
    // The lowest storeys' comparison reads a whole-plan mark, whatever number each has (RM9.509).
    if (!roofs && (isRoofKind(e.kind) || index?.planLevelOnly(e.kind))) continue;
    side.kind.set(e.id, e.kind);
    side.traced.set(e.id, e.id);
    side.placed.set(e.id, e);
    if (demolishedRoof(e)) side.demolished.add(e.id);
    if (e.kind === "room") side.rooms.set(e.id, e as RRoom);
    if (e.kind === "furniture") side.bodies.set(e.id, e as RFurniture);
    const n = nameOf(e);
    side.name.set(e.id, n.name);
    if (n.derived) side.derived.add(e.id);
    if (e._instance !== undefined) side.instance.set(e.id, e._instance);
    // The diff compares host identity. After pairing, buildChanges compares the jambs on that host.
    // A plugin's element is fingerprinted by its own fields (AF27): a lock on it sees them all.
    const plugin = index?.plugin(e.kind) === true;
    if (plugin || isPluginElement(e)) reservePluginValue(e);
    if (plugin) side.pluginKinds.add(e.kind);
    else if (e.kind === "stair") side.stairs.set(e.id, e);
    const { host: _host, ...rest } = (plugin ? e : asDrawn(e)) as unknown as Record<string, unknown>;
    const opening = !plugin && (e.kind === "door" || e.kind === "window" || e.kind === "opening");
    // A ring written from another vertex, the other way round or with a point on an edge is the same
    // room (PS0.22): its fingerprint reads the ring as every rewriting gives it.
    const plain = e.kind === "room" && !plugin && !isPluginElement(e) ? roomAsRewritten(e as RRoom) : e;
    side.fp.set(
      e.id,
      plugin || isPluginElement(e) ? keyOf(e, plugin) : elementKey((opening ? rest : plain) as ResolvedElement),
    );
    if (!plugin && !isPluginElement(e) && ASIDE_KINDS.has(e.kind)) side.aside.set(e.id, e);
    const s = index?.statement(e.span, e._file);
    if (s && !n.derived) side.stmt.set(e.id, statementKey(s));
    if (s?.kind === "room" && s.clear) side.clear.set(e.id, true);
    // An opening of `walls from rooms` is written by its own clause, not by the rest of the statement.
    const clause = e.kind === "opening" && e._derived ? index?.clause(e.span, e._file) : undefined;
    if (clause) side.stmt.set(e.id, keyOf(clause.pair));
    const line = !s && e.kind === "room" && !plugin && !isPluginElement(e) && index?.stripRoom(e.span, e._file);
    if (line) {
      let shared = sharedKeys.get(line.shared);
      if (shared === undefined) {
        shared = keyOf(line.shared);
        sharedKeys.set(line.shared, shared);
      }
      side.strip.set(e.id, shared);
      // The room it follows is part of what it says, as the reference of `right-of <room>` is.
      side.stmt.set(e.id, `${line.previous?.id ?? ""}\u0000${keyOf(line.own)}`);
    }
    const p = e as { at?: { x: number; y: number }; size?: { w: number; h: number } };
    if (p.at && typeof p.at.x === "number") side.at.set(e.id, p.at);
    if (p.size && typeof p.size.w === "number") side.size.set(e.id, p.size);
  }
  // Walls (authored and derived) from `ir.walls`, the list `diffPlans` pairs; the first of a
  // repeated id stands for it.
  const rings = derivedRingsOf(ir.walls);
  for (const w of ir.walls) {
    const key = w._derived ? derivedWallKey(w.id) : w.id;
    if (side.kind.has(key)) continue;
    side.kind.set(key, "wall");
    side.traced.set(key, w.id);
    side.bodies.set(key, w);
    side.placed.set(key, w);
    side.fp.set(key, keepReads(w));
    // A derived wall as `diffPlans` names it (its `DiffWallFact.name`).
    side.name.set(key, w._derived ? diffWallNameOf(w, rings) : w.id);
    if (w._instance !== undefined) side.instance.set(key, w._instance);
    if (w._derived) side.derived.add(key);
    const s = w._derived ? undefined : index?.statement(w.span, w._file);
    if (s) side.stmt.set(key, statementKey(s));
  }
  if (opts.lock) side.lock = lockSideOf(ir, levels, index);
}

/** What a `walls from rooms` says of one wall it derives ({@link RingSays}). Of a partition, the rooms left out
 *  are read for the two it stands between alone: another room's `except` does not touch it (RM9.932). */
function ringReader(s: WallsFromRoomsNode, instance: string | undefined): RingReader {
  const own = (id: string): string => (instance === undefined ? id : `${instance}.${id}`);
  const pairKey = (a: string, b: string): string => [a, b].sort(cmp).join("\u0000");
  const pairs = new Map<string, unknown>();
  for (const p of s.pairs ?? []) if (p.kind === "thickness") pairs.set(pairKey(own(p.a.id), own(p.b.id)), p.thickness);
  const except = new Set(s.except.map((e) => own(e.id)));
  const all = [...except].sort(cmp).join("\u0000");
  const keys = new Map<unknown, string>();
  return ({ _derived: d }) => {
    const thickness = d?.between ? (pairs.get(pairKey(d.between[0], d.between[1])) ?? s.partition) : s.exterior;
    return {
      thickness: getOrPut(keys, thickness, () => keyOf(thickness)),
      leftOut: d?.between ? d.between.map((r) => except.has(r)).join() : all,
      status: s.status ?? "",
    };
  };
}

/** The lowest storey's elements and walls by id (the first of a repeated id), as a lock reads
 *  them; and every id on a storey above it, including a repeat of a lowest-storey id. */
function lockSideOf(
  ir: ResolvedPlan,
  levels: readonly ResolvedLevel[],
  index: ReturnType<typeof indexStatements> | undefined,
): ResolvedLockSide {
  const elements = new Map<string, ResolvedLockElement>();
  const add = (e: ResolvedElement | RWall): void => {
    if (elements.has(e.id)) return;
    const span = lockSpanOf(e.span, e._file);
    // A door with no `swing` clause never says `swing`: its row says which face it is on (`faceDetail`).
    const door =
      e.kind === "door" && (e as RDoor).doorKind !== "garage" && !opensInMiddle(e)
        ? (e as { hinge?: string; swing?: string })
        : undefined;
    elements.set(e.id, {
      kind: e.kind,
      written: idWritten(e, index),
      resolved: e,
      ...(index?.plugin(e.kind) || isPluginElement(e) ? { plugin: true as const } : {}),
      ...(span ? { span } : {}),
      ...(door?.hinge !== undefined && door.swing !== undefined ? { swing: `${door.hinge} ${door.swing}` } : {}),
    });
  };
  for (const e of ir.elements as ResolvedElement[]) if (e.kind !== "walls" && e.kind !== "wall") add(e);
  for (const w of ir.walls) add(w);
  const upper = new Set<string>();
  for (const l of levels) {
    if (l.ir === ir) continue;
    for (const e of l.ir.elements as ResolvedElement[]) upper.add(e.id);
    for (const w of l.ir.walls) upper.add(w.id);
  }
  return { elements, upper };
}

// ---------------------------------------------------------------------------------------
// Phrases (diffPlans' style: mm rounded, +y runs down the page)

const EDGE_EPS_MM = 10;
const m2 = (mm2: number): string => `${roundArea(mm2, 10)} m²`;

/** The characters of the names {@link openingDetail} quotes. */
const openingNames = (o: OpeningChange): number =>
  [
    o.relationBefore ?? o.hostBefore,
    o.relationAfter ?? o.hostAfter,
    ...(o.betweenBefore ? [spaces(o.betweenBefore)] : []),
    ...(o.betweenBefore ? [spaces(o.between)] : []),
  ].reduce((n, s) => n + (s?.length ?? 0), 0);

/** `floor_offset 0 → 300 mm`. */
const floorDetail = ([before, after]: FloorChange): string =>
  `floor_offset ${fmtMessage(before)} → ${fmtMessage(after)} mm`;

/** `others`: what else changed in the room, for a row that is not about its shape. */
function roomDetail(r: RoomChange, pair: RoomPair, others = "", label = ""): string {
  if (r.change === "moved") return `moved ${offsetPhrase(r.offset!)}`;
  if (r.change === "resized") {
    const edges = Object.entries(r.edges!)
      .filter(([, v]) => Math.abs(v) > EDGE_EPS_MM)
      .map(([k, v]) => `${k} edge ${v > 0 ? "+" : ""}${mm(v)}`);
    return `resized (${m2(pair.beforeMm2!)} → ${m2(pair.afterMm2!)}${edges.length > 0 ? `; ${edges.join(", ")}` : ""})`;
  }
  if (r.change === "relabeled") return `relabeled ${label}${others && `; ${others}`}`;
  if (r.change === "changed" && others) return others;
  return r.change;
}

/** A side's room, by the id the report gives it. */
const roomOf = (side: Side, id: string): RRoom | undefined => side.rooms.get(side.traced.get(id) ?? id);

/** A room's fingerprint without its label, and without its `floor_offset` where a row says that by itself. */
const unlabeled = (side: Side, id: string, floorSaid = false): string => {
  const room = roomOf(side, id);
  const plugin = side.pluginKinds.has("room");
  const rest = { ...(room && !plugin ? roomAsRewritten(room) : room), label: undefined };
  return keyOf(floorSaid ? { ...rest, floorOffset: undefined } : rest, plugin);
};

/** `fits` false leaves out the walls and rooms it would name. */
function openingDetail(o: OpeningChange, fits: boolean, move: string): string {
  const own = hostDetail(o, fits, move);
  return [
    own,
    ...(o.revealBefore === undefined ? [] : [revealChange(o.revealBefore, o.revealAfter!)]),
    ...(o.sizesBefore === undefined ? [] : [sizesChange(o.sizesBefore, o.sizesAfter!)]),
  ].join("; ");
}

/** Its width, the wall it stands in, the rule that places it and the spaces it joins. */
function hostDetail(o: OpeningChange, fits: boolean, move: string): string {
  const parts: string[] = [];
  if (o.change === "resized") {
    parts.push(`width ${mm(o.widthBeforeMm!)} → ${mm(o.widthAfterMm!)}`);
    if (move) parts.push(move);
  }
  if (o.placementChanged) {
    const rule = fits ? `${o.relationBefore ?? o.hostBefore} → ${o.relationAfter ?? o.hostAfter}` : NOT_LISTED;
    parts.push(`placement rule changed: ${rule}`);
    if (move && o.change !== "resized") parts.push(move);
    return parts.join("; ");
  }
  if (!fits) return [...parts, `re-hosted ${NOT_LISTED}`].join("; ");
  if (o.hostBefore !== undefined) {
    const was = o.relationBefore ?? o.hostBefore;
    const now = o.relationAfter ?? o.hostAfter!;
    parts.push(`re-hosted ${was !== now ? `${was} → ${now}` : `${o.hostBefore} → ${o.hostAfter}`}`);
  }
  if (o.betweenBefore !== undefined) parts.push(`joins ${spaces(o.betweenBefore)} → ${spaces(o.between)}`);
  if (parts.length === 0) return o.change;
  return o.change === "resized" ? parts.join("; ") : `re-hosted: ${parts.join("; ").replace(/^re-hosted /, "")}`;
}

/** Whether both clauses of an opening's change name one host: only the position along it is written anew. */
function sameHostWritten({ relationBefore: a, relationAfter: b }: OpeningChange): boolean {
  const host = (text: string): string => (text.startsWith("at ") ? "" : text.split(" at ", 1)[0]!);
  return a !== undefined && b !== undefined && host(a) === host(b);
}

// ---------------------------------------------------------------------------------------
// The report

interface Node {
  change: ImpactChange["change"];
  /** The short form a chain step shows. */
  brief: string;
  /** The diff paired a written wall with a ring from `walls from rooms`. */
  replacedWall?: "same thickness" | "new thickness";
  /** Nothing but its placement rule changed (RM9.917): it stands where it stood, so it moves and holds nothing. */
  ruleOnly?: true;
  /** Its own clause is as it was: this binding, which the clause reads, is given another way. */
  redefined?: string;
}

/**
 * Compare `before` with `after` (two whole sources; `applyLetOverride` makes the second from
 * the first for `--set`). See the module header for the sections, naming and bounds.
 */
export function impact(before: string, after: string, opts: ImpactOptions = {}): ImpactReport {
  return impactOf(before, after, opts);
}

/** @internal What {@link impactOf} resolved of the after side, for a caller that counts its elements
 *  (`arch diff`, card RM2.2): the storey `changed[]` reads, and every storey. Set when both sides resolve. */
export interface ImpactSeen {
  lowest?: ResolvedPlan | null;
  after?: readonly ResolvedLevel[];
}

/**
 * @internal {@link impact}, for a caller that has just compiled both sources as {@link compileForLint}
 * does and hands their diagnostics in (`edit()`, card RM9.458). The report is the same.
 */
export function impactOf(
  before: string,
  after: string,
  /** `numbersOnly`: the caller has compared the two plans, and they hold the same elements in the same
   *  order, `after` being `before` with only its numbers rewritten (`transform --scale`). Two texts
   *  alone never say so. */
  opts: ImpactOptions & { numbersOnly?: boolean },
  compiled?: { before: readonly Diagnostic[]; after: readonly Diagnostic[] },
  seen?: ImpactSeen,
  /** Do not read the bindings: they ran out part way through the report (below). */
  unread = false,
): ImpactReport {
  opts = checkedOptions(opts);
  const beforeOpts: ImpactOptions = { ...opts, world: opts.beforeWorld ?? opts.world };
  const A = readSide(before, beforeOpts, compiled?.before);
  const B = readSide(after, opts, compiled?.after);
  const ok = A.ok && B.ok;
  if (seen && ok) {
    seen.lowest = B.ir;
    seen.after = B.levels;
  }
  const elements = withStepMeter(0, () => {
    if (opts.plugins?.length) {
      reservePluginStatements(A.plan);
      reservePluginStatements(B.plan);
    }
    indexElements(A, beforeOpts);
    indexElements(B, opts);
  });
  const lets =
    ok && !unread && "value" in elements
      ? bindingsOf({ source: before, side: A, opts: beforeOpts }, { source: after, side: B, opts }, opts.numbersOnly)
      : undefined;
  const compared = lets !== undefined;
  const match = compared ? alignFurniture(A, B) : undefined;
  // Asked before the pairing below moves a private key.
  const sentTo = match && sameElements(A, B) ? furnitureSentTo(match.pairs) : undefined;
  const why: WhyBudget = { left: MAX_WHY_STEPS, chars: MAX_EVAL_STEPS, unlisted: new Set(), replacements: new Map() };
  if (ok && "value" in elements && !lets) why.untraced = true;
  const keeps = ok && (A.keeps || B.keeps) ? withStepMeter(0, () => keepDelta(A, B, why)) : undefined;
  const keepsOmitted = !!keeps && "signal" in keeps;
  const report: Omit<ImpactReport, "coverage"> = {
    ok,
    lets: [],
    changed: [],
    held: [],
    ...(compared && A.contactsTruncated ? { contacts_truncated: true as const } : {}),
    ...(compared && A.contactsOmitted ? { contacts_omitted: "budget" as const } : {}),
    // When the keep comparison ran, a broken keep is reported there only.
    // Filled in below, once the openings are paired.
    diagnostics: { broke: [], healed: [], unchanged_count: 0 },
    // After `diagnostics`, before `summary`, as the JSON prints it; only when there is a keep.
    ...(keeps && "value" in keeps ? { keeps: keeps.value } : {}),
    summary: [],
  };
  // The areas behind the diff (RM9.46), filled by `diffSides` when both sides resolve.
  const areas = emptyAreas();
  let totals: Pick<ImpactReport, "totals"> = {};
  const displayIds = new Map(match?.displayIds);
  const others = ok && Math.max(A.levels.length, B.levels.length) > 1 ? otherLevels(A, B) : undefined;
  let above: ReturnType<typeof otherStoreys> | undefined;
  const upper: UpperFindings = { key: new Map(), piece: new Map(), sentTo: new Map(), same: new Set() };
  let deltas: IdDeltas | undefined;
  let openings: AlignedOpenings | undefined;
  if (ok) {
    // `diffPlans`, with each side read in its own environment.
    const diff = diffSides(
      before,
      after,
      { world: beforeOpts.world, plugins: opts.plugins },
      { world: opts.world, plugins: opts.plugins },
      areas,
    );
    // Off the elements themselves, before a private key moves.
    deltas = idDeltas(A, B, match?.pairs ?? null, areas.roofs);
    const ids = idRows(deltas);
    if (compared) {
      const rows = alignRoofs(A, B, areas.roofs, displayIds);
      report.lets = lets.lets;
      const [low, high] = [lowestOf(A), lowestOf(B)];
      const numbered = sameLowest(A, B) ? ids?.(low ?? null) : undefined;
      if (areas.renames) alignRenames(A, B, areas.renames, displayIds, numbered);
      openings = sameLowest(A, B) ? alignOpenings(A, B, numbered, displayIds) : undefined;
      const read = openings?.moves.size ? { ...diff, openings: areas.openings!(openings.moves) } : diff;
      buildChanges(
        A,
        B,
        read,
        report,
        areas,
        rows,
        displayIds,
        lets.storeys(low, high),
        lets,
        why,
        match?.pairs.uncertain,
        true,
      );
      markNumbered(A, B, report.changed, openings);
      if (others)
        above = otherStoreys(A, B, others, beforeOpts, opts, areas, ids, lets, why, upper, match?.pairs.loops);
    }
    if (diff.ok) totals = { totals: totalsOf(areas) };
  }
  // The reads above count on the traces' own work. When one ran out on any storey, names were missed, and a
  // row says a cause it did not have or none at all. The pairing has moved both sides' keys by then, so the
  // report is made again, once, as it is for a side that was not read whole. The compiles are not repeated.
  if (lets?.exhausted)
    return impactOf(before, after, opts, { before: compiledOf(A), after: compiledOf(B) }, seen, true);
  const { floorsOmitted, ...diagnostics } = diagnosticDelta(
    A,
    B,
    ok && !keepsOmitted,
    mergedKeys(
      match,
      openings?.moves.size ? openings.key() : undefined,
      compared && areas.renames ? wallKeys(A, B, areas.renames.walls) : undefined,
    ),
    sentTo,
    above ? upper : undefined,
    why,
  );
  report.diagnostics = diagnostics;
  // After `keeps`, before `summary`, as the JSON prints it; then `totals` (RM9.46, appended)
  // and `unknown` (AF27, appended): the after side's entry for an id on both.
  const shown = compared ? unknownOf(A, B, displayIds) : [];
  const roofs = areas.roofs;
  const tail = {
    ...totals,
    ...(deltas ? { id_deltas: deltas } : {}),
    ...(shown.length > 0 ? { unknown: shown } : {}),
    ...(roofs?.roofs.length ? { roofs: roofs.roofs } : {}),
    ...(roofs?.windows.length ? { roof_windows: roofs.windows } : {}),
    ...(roofs?.omitted ? { roofs_omitted: roofs.omitted } : {}),
    ...(above?.length ? { other_storeys: above } : {}),
    ...(report.net_areas ? { net_areas: report.net_areas } : {}),
    coverage: coverageOf(storeysRead(A), storeysRead(B), {
      elements: ok && !compared,
      others: others !== undefined && above === undefined,
      keeps: keepsOmitted,
      roofs: roofs?.omitted !== undefined,
      ids: deltas !== undefined && !Array.isArray(deltas),
    }),
  };
  const unreadCodes = new Set(floorsOmitted ? ["W_FLOOR_UNASSIGNED"] : []);
  for (const side of [A, B]) for (const code of side.uncheckedTransfers?.keys() ?? []) unreadCodes.add(code);
  if (unreadCodes.size) tail.coverage.diagnostics.not_read = [...unreadCodes];
  const { summary: _summary, net_areas: _net, ...head } = report;
  const lock = (): ImpactLock => {
    const rule = compared && areas.rules ? ruleOf(areas.rules, lets.storeys(lowestOf(A), lowestOf(B)), why) : undefined;
    const out = checkLocks(opts.lock!, compared ? A.lock : null, compared ? B.lock : null, report.changed, rule);
    // The reads of the names ran out: a partial comparison certifies nothing.
    return lets?.exhausted ? checkLocks(opts.lock!, null, null, []) : out;
  };
  const out: ImpactReport = opts.lock
    ? {
        ...head,
        lock: lock(),
        ...tail,
        summary: [],
      }
    : { ...head, ...tail, summary: [] };
  out.summary = summaryOf(out, why, roofs, floorsOmitted);
  return out;
}

/** Both sides' elements whose dependencies nothing proves, the after side's entry for an id on both. A
 *  re-keyed id (a removed or colliding unnamed piece) prints as it was spelled, a derived wall as its
 *  room phrase. A row only the before side omitted is not one: the after side's is the one read. */
function unknownOf(A: Side, B: Side, displayIds: ReadonlyMap<string, string>): ImpactUnknown[] {
  const unknown = new Map<string, ImpactUnknown>();
  for (const [side, us] of [
    ["before", A.unknown],
    ["after", B.unknown],
  ] as const)
    for (const u of us) {
      if (side === "before" && u.reason === "budget" && (u.derived ? B.derivedRows : B.rows).has(u.id)) continue;
      unknown.set(u.id, { ...u, side });
    }
  return [...unknown.values()]
    .map((u) => {
      const phrase = u.derived ? (u.side === "after" ? B : A).name.get(u.id) : undefined;
      return { ...u, id: phrase ?? displayIds.get(u.id) ?? u.id };
    })
    .sort((x, y) => cmp(x.id, y.id) || cmp(x.side, y.side));
}

/** The levels both sides have, less the lowest where `changed` compared that level with itself. */
function otherLevels(A: Side, B: Side): number[] {
  const [a, b] = [storeysRead(A)!.lowest, storeysRead(B)!.lowest];
  const inB = new Set(B.levels.map((l) => l.level));
  return A.levels.map((l) => l.level).filter((n) => inB.has(n) && !(a === b && n === a));
}

/** What the storeys above the lowest say of the findings on their pieces (RM9.575): {@link FindingKeys},
 *  {@link furnitureSentTo} of each, and the storeys whose elements are the same. */
interface UpperFindings extends FindingKeys {
  sentTo: Map<ResolvedElement, readonly string[]>;
  same: Set<number>;
}

/**
 * The storeys `changed` does not read (RM9.504), each compared by the code that compares the lowest. One
 * step meter pays for all of them before their indexes are built; undefined when it ran out, and then no
 * storey is given, so that a partial list cannot pass for the whole.
 */
function otherStoreys(
  A: Side,
  B: Side,
  levels: readonly number[],
  beforeOpts: ImpactOptions,
  opts: ImpactOptions,
  areas: DiffAreas,
  ids: ReturnType<typeof idRows>,
  lets: BindingChanges,
  why: WhyBudget,
  findings: UpperFindings,
  loops: FurnitureMatch["pairs"]["loops"] | undefined,
): ImpactStoreyChanges[] | undefined {
  const run = withStepMeter(0, () =>
    levels.flatMap((level): ImpactStoreyChanges[] => {
      const [a, b] = [storeySide(A, level), storeySide(B, level)];
      indexElements(a, { ...beforeOpts, lock: undefined }, false);
      indexElements(b, { ...opts, lock: undefined }, false);
      for (const s of [a, b]) s.unknown = s.unknown.filter((u) => u.derived || !s.index?.planLevelOnly(u.kind));
      const match = alignFurniture(a, b, loops);
      // Asked before the pairing below moves a private key. A roof of the storey is not in these indexes.
      const roofed =
        areas.roofs?.omitted ||
        [areas.roofs?.roofs, areas.roofs?.windows].some((rows) => rows?.some((r) => r.level === level));
      if (match && !roofed && sameElements(a, b)) {
        findings.same.add(level);
        for (const [e, to] of furnitureSentTo(match.pairs)) findings.sentTo.set(e, to);
      }
      const read = areas.storey!(level)!; // both sides resolved, and both have this level
      const displayIds = new Map(match?.displayIds);
      if (read.areas.renames) alignRenames(a, b, read.areas.renames, displayIds, ids?.(level));
      const out: Pick<ImpactReport, "changed" | "held" | "net_areas"> = { changed: [], held: [] };
      // Charged here, on this run's own meter: the lowest storey's calls have none, and would spend their caller's.
      const both = (a.ir?.elements.length ?? 0) + (b.ir?.elements.length ?? 0);
      chargeSteps(8 * both);
      const openings = alignOpenings(a, b, ids?.(level), displayIds);
      const diff = openings?.moves.size ? { ...read.diff, openings: read.areas.openings!(openings.moves) } : read.diff;
      buildChanges(
        a,
        b,
        diff,
        out,
        read.areas,
        undefined,
        displayIds,
        lets.storeys(level, level),
        lets,
        why,
        match?.pairs.uncertain,
      );
      chargeSteps(both + out.changed.length);
      markNumbered(a, b, out.changed, openings);
      // These, `sameElements` and `furnitureSentTo` are a few passes over what `storeySide` charged for.
      const walls = read.areas.renames ? wallKeys(a, b, read.areas.renames.walls) : undefined;
      const keys = mergedKeys(match, openings?.moves.size ? openings.key() : undefined, walls);
      for (const [e, k] of keys?.key ?? []) findings.key.set(e, k);
      for (const [e, k] of keys?.piece ?? []) findings.piece.set(e, k);
      const unknown = unknownOf(a, b, displayIds);
      const { net_areas, ...rows } = out;
      if (
        out.changed.length + out.held.length + unknown.length === 0 &&
        !net_areas &&
        !a.contactsTruncated &&
        !a.contactsOmitted
      )
        return [];
      return [
        {
          level,
          ...rows,
          ...(a.contactsTruncated ? { contacts_truncated: true as const } : {}),
          ...(a.contactsOmitted ? { contacts_omitted: "budget" as const } : {}),
          ...(unknown.length > 0 ? { unknown } : {}),
          totals: totalsOf(read.areas),
          ...(net_areas ? { net_areas } : {}),
        },
      ];
    }),
  );
  return "value" in run ? run.value : undefined;
}

/** A side's storeys, and the one its `ir` (every index of {@link Side}) reads; null when unresolved. */
function storeysRead(s: Side): Parameters<typeof coverageOf>[0] {
  if (!s.ir) return null;
  if (s.levels.length === 0) return { storeys: [null], lowest: null };
  return {
    storeys: s.levels.map((l) => l.level),
    lowest: s.levels.find((l) => l.ir === s.ir)!.level,
    marked: (s.ir.elements as ResolvedElement[]).some((e) => s.index?.planLevelOnly(e.kind)),
  };
}

/** An {@link ImpactAreaDelta} between two sides' figures (either absent: a room on one side only). */
function areaDeltaOf(before: number | undefined, after: number | undefined): ImpactAreaDelta {
  return {
    ...(before !== undefined ? { before } : {}),
    ...(after !== undefined ? { after } : {}),
    delta: areaDelta(before ?? 0, after ?? 0),
  };
}

/**
 * A changed room's `area_m2` and `net_area_m2` (RM9.46). A row the diff reported reads the two
 * rooms the diff paired for it (`pair`), so the figures are those its `detail` describes; a row
 * `impact` classified itself reads its id on each side, as its `change` says (an added room has no
 * before, a removed one no after). Net only when every side it is on has one.
 */
function roomAreas(
  id: string,
  beforeId: string,
  change: ImpactChange["change"],
  pair: { before?: AreaFact; after?: AreaFact } | undefined,
  areas: DiffAreas,
): Pick<ImpactChange, "area_m2" | "net_area_m2"> {
  const before = pair ? pair.before : change === "added" ? undefined : areas.rooms.before.get(beforeId);
  const after = pair ? pair.after : change === "removed" ? undefined : areas.rooms.after.get(id);
  if (!before && !after) return {};
  const sides = [before, after].filter((f): f is AreaFact => f !== undefined);
  const net = sides.every((f) => f.net_area_m2 !== undefined);
  return {
    area_m2: areaDeltaOf(before?.area_m2, after?.area_m2),
    ...(net ? { net_area_m2: areaDeltaOf(before?.net_area_m2, after?.net_area_m2) } : {}),
  };
}

/** `ImpactReport.totals` (RM9.46): net only when both sides give a net floor area. */
function totalsOf(areas: DiffAreas): ImpactTotals {
  const { before, after } = areas.totals;
  return {
    area_m2: areaDeltaOf(before.area_m2, after.area_m2),
    ...(before.net_area_m2 !== undefined && after.net_area_m2 !== undefined
      ? { net_area_m2: areaDeltaOf(before.net_area_m2, after.net_area_m2) }
      : {}),
  };
}

/** How {@link alignFurniture} paired the furniture with no written id. */
interface FurnitureMatch {
  pairs: NonNullable<ReturnType<typeof pairFurniture>>;
  /** The statement of each piece, on either side, for a finding that does not say which piece it is
   *  about (most lint findings in a `for` body): the after side's statement, and for a before-side
   *  statement the one most of its pieces went to, or a private key when none found a partner. */
  key: Map<ResolvedElement, string>;
  /** As {@link FindingKeys.piece}. */
  piece: Map<ResolvedElement, string>;
  /** Original spelling of a removed id or a new auto id colliding with an old non-furniture id. */
  displayIds: Map<string, string>;
}

/** What a finding is compared by, for the elements a pairing re-keyed. */
interface FindingKeys {
  /** By statement ({@link FurnitureMatch.key}): what a finding that does not say its piece is compared by. */
  key: Map<ResolvedElement, string>;
  /** By piece, for every piece a pairing looked at: an after-side one has its own, a before-side one its
   *  partner's, and one with no partner a private one. */
  piece: Map<ResolvedElement, string>;
}

/**
 * The key of an element as a finding laid at it is compared. `is`: an element no pairing looked at, by
 * its name. `piece`: one a pairing looked at, by the after side's name. `gone`: a before-side one with no
 * partner. Three namespaces, as the statement keys have their own (`at`): a new automatic id can be
 * spelled like an id the before side wrote, on a piece or on a room, and the two are not one element.
 */
const pieceKey = (e: ResolvedElement, as: "is" | "piece" | "gone" = "is"): string => `${as}\u0000${nameOf(e).name}`;

/** The {@link FindingKeys} of each of `before` and `after`, paired as `partner` says. */
function siteKeys<E extends RFurniture | PlainOpening>(
  partner: ReadonlyMap<E, E>,
  before: Iterable<E>,
  after: Iterable<E>,
): FindingKeys {
  const key = new Map<ResolvedElement, string>();
  const piece = new Map<ResolvedElement, string>();
  const site = (f: E): string => `${f._file ?? ""}\u0000${f.span?.start ?? f.id}`;
  const sources = [...before];
  const goes = new Map<string, Map<string, number>>();
  for (const a of sources) {
    const to = goes.get(site(a)) ?? new Map<string, number>();
    goes.set(site(a), to);
    const b = partner.get(a);
    piece.set(a, b ? pieceKey(b, "piece") : pieceKey(a, "gone"));
    if (!b) continue;
    to.set(site(b), (to.get(site(b)) ?? 0) + 1);
    key.set(b, `at\u0000${site(b)}`);
    piece.set(b, pieceKey(b, "piece"));
  }
  for (const b of after) {
    key.set(b, `at\u0000${site(b)}`);
    piece.set(b, pieceKey(b, "piece"));
  }
  // A loop can split into many statements. Count each destination once per source
  // statement, even if thousands of its pieces share the result.
  const destination = new Map<string, string>();
  for (const [from, to] of goes) {
    let best: string | undefined;
    for (const [s, n] of to) if (best === undefined || n > to.get(best)!) best = s;
    destination.set(from, best === undefined ? `gone\u0000${from}` : `at\u0000${best}`);
  }
  for (const a of sources) key.set(a, destination.get(site(a))!);
  return { key, piece };
}

/** Re-key only impact's private indexes. Preserve the IR pairs for the id report. */
function alignFurniture(A: Side, B: Side, loops?: FurnitureMatch["pairs"]["loops"]): FurnitureMatch | undefined {
  const pairs = pairFurniture(A, B, loops);
  if (!pairs) return undefined;
  const { partner, groups, written } = pairs;
  const both = [...groups.values()];
  const sources = new Set([...both.flatMap((g) => g.a), ...partner.keys()]);
  const { key, piece } = siteKeys(
    partner,
    sources,
    both.flatMap((g) => g.b),
  );
  // An auto id can be freed by deleting a room, wall or other element. Give the new
  // furniture a private key on both sides, leaving the original id for diff and area lookup.
  const displayIds = new Map<string, string>();
  const aliases = new Map<string, string>();
  for (const g of groups.values()) {
    for (const b of g.b) {
      if (!A.kind.has(b.id) || A.kind.get(b.id) === "furniture") continue;
      const k = `furniture\u0000${b.id}`;
      aliases.set(b.id, k);
      displayIds.set(k, b.id);
    }
  }
  const moves = new Map<string, string>();
  const remove = (f: RFurniture): void => {
    const k = `removed\u0000${f.id}`;
    moves.set(f.id, k);
    displayIds.set(k, f.id);
  };
  for (const g of groups.values()) {
    for (const a of g.a) {
      const b = partner.get(a);
      if (b) moves.set(a.id, aliases.get(b.id) ?? b.id);
      else remove(a);
    }
    // A new automatic id can be spelled like an id the old plan wrote on another piece.
    for (const b of g.b) {
      const was = written(A, b.id);
      if (was && !partner.has(was)) remove(was);
    }
  }
  rekeySide(A, moves);
  rekeySide(B, aliases);
  return { key, piece, displayIds, pairs };
}

/** Whether the two storeys hold the same elements, every fingerprint equal, under the paired keys: the edit
 *  changed only how they are written. */
const sameElements = (A: Side, B: Side): boolean =>
  A.fp.size === B.fp.size && [...A.fp.keys()].every((id) => sameElement(A, B, id));

function sameElement(A: Side, B: Side, id: string): boolean {
  const a = A.fp.get(id);
  const b = B.fp.get(id);
  if (a === undefined || b === undefined) return a === b;
  return sameFingerprint(a, b, A.pluginKinds.has(A.kind.get(id)!) || B.pluginKinds.has(B.kind.get(id)!));
}

/**
 * The statements the pieces of each before-side statement went to, as {@link FurnitureMatch.key} spells
 * them, by each piece, one that found no partner included; the pieces of one statement share one list. A loop split in two sends its
 * pieces to both, and a finding says its statement but not which piece it is about (RM9.271). Linear in the
 * pieces: the lists together are no longer than the pairs.
 */
function furnitureSentTo({ partner, groups }: FurnitureMatch["pairs"]): Map<ResolvedElement, readonly string[]> {
  const site = (f: RFurniture): string => `${f._file ?? ""}\u0000${f.span?.start ?? f.id}`;
  const sets = new Map<string, Set<string>>();
  for (const [a, b] of partner) {
    const to = sets.get(site(a));
    if (to) to.add(`at\u0000${site(b)}`);
    else sets.set(site(a), new Set([`at\u0000${site(b)}`]));
  }
  const lists = new Map([...sets].map(([from, to]) => [from, [...to]]));
  const pieces = [...[...groups.values()].flatMap((g) => g.a), ...partner.keys()];
  return new Map(pieces.map((a) => [a, lists.get(site(a)) ?? []]));
}

/** Give the elements in `renames` another key in every private index of one side. */
function rekeySide(s: Side, renames: ReadonlyMap<string, string>): void {
  const rekey = (map: Map<string, unknown>): void => {
    const held: [string, unknown][] = [];
    for (const [id, k] of renames) {
      if (id === k || !map.has(id)) continue;
      held.push([k, map.get(id)!]);
      map.delete(id);
    }
    for (const [k, v] of held) map.set(k, v);
  };
  for (const m of [
    s.kind,
    s.name,
    s.fp,
    s.stmt,
    s.strip,
    s.clear,
    s.rows,
    s.derivedRows,
    s.bodies,
    s.placed,
    s.instance,
    s.traced,
    s.at,
    s.size,
    s.stairs,
    s.aside,
  ])
    rekey(m as Map<string, unknown>);
  const derived = [...renames].filter(([id, k]) => id !== k && s.derived.has(id));
  for (const [id] of derived) s.derived.delete(id);
  for (const [, k] of derived) s.derived.add(k);
  // `unknown` follows the pairing too (AF27): a paired piece is one entry, a removed one its own.
  s.unknown = s.unknown.map((u) => ({ ...u, id: renames.get(u.id) ?? u.id }));
}

/** An {@link OpeningMatch}, and what a finding laid at an opening is compared by, as {@link FurnitureMatch.key}. */
type AlignedOpenings = OpeningMatch & { key: () => FindingKeys };

/** {@link pairOpenings}, and the before side re-keyed by it, a removed one by a private key. */
function alignOpenings(
  A: Side,
  B: Side,
  rows: ReadonlyMap<string, IdRow> | undefined,
  displayIds: Map<string, string>,
): AlignedOpenings | undefined {
  const match = pairOpenings(A, B, rows, true);
  if (!match) return undefined;
  const { moves, partner, placed } = match;
  if (moves.size > 0) {
    const keys = new Map<string, string>();
    for (const [from, to] of moves) {
      keys.set(from, to ?? removedKey(from));
      if (to === null) displayIds.set(removedKey(from), from);
    }
    rekeySide(A, keys);
  }
  return { ...match, key: () => siteKeys(partner, placed.before, placed.after) };
}

const isRoofKind = (kind: string | undefined): boolean => kind === "roof" || kind === "roof_window";

/**
 * Key the before side's roofs and roof windows by the after-side id the diff paired them with
 * (RM9.308), a removed one by a private key, so `changed` and `held` follow the roof and not its
 * number. Those marked `status demolish` on both sides follow their own pairs: they make no row of
 * the diff, but an edit of one is still a change of the source. What the diff neither paired nor
 * reported keeps its id. Returns the lowest storey's diff rows by key. Nothing is re-keyed when the
 * lowest storeys were not compared with each other, or when a new number is another kind's old id:
 * those pair by id, as every other kind does. Linear in the elements.
 */
function alignRoofs(
  A: Side,
  B: Side,
  roofs: RoofDiff | undefined,
  displayIds: Map<string, string>,
): Map<string, RoofChange | RoofWindowChange> | undefined {
  const lowest = roofs?.lowest;
  if (!lowest || !A.ir) return undefined;
  for (const [id, kind] of B.kind)
    if (isRoofKind(kind) && A.kind.has(id) && !isRoofKind(A.kind.get(id))) return undefined;
  const rows = new Map([...lowest.rows].map((r) => [r.change === "removed" ? removedKey(r.id) : r.id, r]));
  const pairs = new Map([...lowest.pairs, ...lowest.gone]);
  const taken = new Set(pairs.values());
  const mine = (A.ir.elements as ResolvedElement[]).filter((e) => isRoofKind(e.kind) && isRoofKind(A.kind.get(e.id)));
  const moves = new Map<string, string>();
  for (const { id } of mine) {
    const sameId = !rows.has(removedKey(id)) && !rows.has(id) && !taken.has(id) && isRoofKind(B.kind.get(id));
    const to = pairs.get(id) ?? (sameId ? id : removedKey(id));
    moves.set(id, to);
    if (to === removedKey(id)) displayIds.set(to, id);
  }
  // Each fingerprint as the after side would number it: its own id, and a window's host.
  for (const e of mine) {
    const host = e.kind === "roof_window" ? (e as RRoofWindow).roof : undefined;
    const renamed = {
      ...e,
      id: moves.get(e.id)!,
      ...(host === undefined ? {} : { roof: lowest.hosts.get(host) ?? moves.get(host) ?? host }),
    };
    A.fp.set(e.id, elementKey(renamed, A.pluginKinds.has(e.kind)));
  }
  A.demolished = new Set([...A.demolished].map((id) => moves.get(id) ?? id));
  rekeySide(A, moves);
  return rows;
}

/** Kinds with their own pairing rules in the diff or in impact. */
const PAIRED = new Set(["room", "wall", "door", "window", "opening", "outdoor", "furniture", "roof", "roof_window"]);

/** Follow the diff's room partners across automatic numbers. Two different written
 *  ids are distinct references even when a unique label pairs their geometry.
 *  Other unpaired kinds follow only definite matches from the id translation. */
function alignRenames(
  A: Side,
  B: Side,
  renames: NonNullable<DiffAreas["renames"]>,
  displayIds: Map<string, string>,
  ids?: ReadonlyMap<string, IdRow>,
): void {
  const moves = new Map<string, string>(renames.openings);
  const writtenRenames = new Set<string>();
  chargeSteps(renames.rooms.size + (ids?.size ?? 0));
  for (const [from, to] of renames.rooms) {
    if (to === null || to === from) continue;
    if (A.rooms.get(from)?._idAuthored && B.rooms.get(to)?._idAuthored) writtenRenames.add(from);
    else moves.set(from, to);
  }
  for (const row of ids?.values() ?? [])
    if (row.status === "matched" && !PAIRED.has(row.kind) && !A.pluginKinds.has(row.kind))
      moves.set(row.before, row.after);
  for (const [from, to] of renames.walls) {
    const key = derivedWallKey(from);
    if (A.derived.has(key)) {
      // The diff can pair an unchanged partition geometrically. Re-keying it
      // across a written rename would also report it as held by the new id.
      if (to !== null && writtenRenames.size) {
        const wall = A.bodies.get(key);
        const pair = wall?.kind === "wall" && wall._derived?.between;
        if (pair && (writtenRenames.has(pair[0]) || writtenRenames.has(pair[1]))) continue;
      }
      moves.set(key, to === null ? removedKey(key) : derivedWallKey(to));
    } else {
      moves.set(from, to ?? removedKey(from));
      if (to === null) displayIds.set(removedKey(from), from);
    }
  }
  // A survivor can take a removed element's number. Preserve both, including in a chain of shifts.
  chargeSteps(moves.size);
  for (const to of [...moves.values()]) {
    if (!A.kind.has(to) || moves.has(to)) continue;
    moves.set(to, removedKey(to));
    displayIds.set(removedKey(to), to);
  }
  rekeySide(A, moves);
}

/** The kinds {@link writtenAside} reads something of. */
const ASIDE_KINDS: ReadonlySet<string> = new Set([
  "furniture",
  "stair",
  "elevator",
  "escalator",
  "door",
  "opening",
  "window",
  "dim",
  "roof",
  "route",
]);

/** What changed, when it is only a door's own sizes or what {@link writtenAside} adds; an id that was renumbered is no change. */
function asideOnly(a: ResolvedElement | undefined, b: ResolvedElement | undefined): string | undefined {
  if (!a || !b) return undefined;
  // The host segment is no part of an opening's own row, as in its fingerprint; `sections` is compared as it prints.
  // Nor is the face a door with no `swing` clause is drawn on, which has words of its own.
  const told = { id: undefined, host: undefined, sections: undefined };
  const sizes = { leaf: undefined, clearOpening: undefined };
  // So is the outline that follows from a back line.
  const drawn = a.kind === "furniture" && b.kind === "furniture" && a._back && b._back ? { poly: undefined } : {};
  const rest = (e: ResolvedElement) => keyOf({ ...asDrawn(e), ...told, ...drawn, ...(e.kind === "door" ? sizes : {}) });
  return sameFingerprint(rest(a), rest(b)) ? asideDetail(a, b) || undefined : undefined;
}

/** Compare the rest of the resolved stair by the same rules as the whole element. */
function stairDetail(before: RStair, after: RStair, detail: string): string {
  const sides = (s: RStair) => (s.rail ? s.rail.join(" ") || "none" : "unspecified");
  const from = sides(before);
  const to = sides(after);
  if (from === to) return detail;
  const rail = `rail ${from} → ${to}`;
  const withoutRail = (s: RStair) => elementKey({ ...s, rail: undefined });
  return detail === "changed" && withoutRail(before) === withoutRail(after) ? rail : `${detail}; ${rail}`;
}

/** What the steps of one report's rows, all its storeys together, may still take. */
interface WhyBudget {
  /** The `why` steps it may still list: {@link MAX_WHY_STEPS}. */
  left: number;
  /** The characters its `why` and `because` steps, and the author's texts its rows repeat ({@link pays}),
   *  may still print, in the JSON and the summary: the number of steps a resolution has
   *  (`MAX_EVAL_STEPS`), one per character (RM9.513). */
  chars: number;
  /** The rows whose chain stops at an element with no list of its own, for the summary. */
  unlisted: Set<ImpactChange>;
  /** A replacement explains the whole change, or just the thickness alongside a geometric cause. */
  replacements: Map<ImpactChange, "root" | "thickness">;
  /** The bindings of a side could not be read whole, so no element was compared, for the summary. */
  untraced?: true;
}

/** Whether `copies` of an author's text of `chars` characters fit in what is left; spent when they do.
 *  One no longer than {@link NOT_LISTED}, which would stand for it, is always printed and never charged. */
function pays(budget: WhyBudget, chars: number, copies: number): boolean {
  if (chars <= NOT_LISTED.length) return true;
  if (copies * chars > budget.chars) return false;
  budget.chars -= copies * chars;
  return true;
}

/** What JSON and the summary print of a step beside its words, and of its contact beside the room. */
const STEP_CHARS = 48;
const CONTACT_CHARS = 128;

/** The characters a step prints: its name and its change stand in the JSON and in the summary. */
const stepChars = (s: ImpactStep): number =>
  STEP_CHARS + 2 * (s.name.length + s.change.length) + (s.contact ? CONTACT_CHARS + s.contact.room.length : 0);

/** The steps of one row, when all of them fit in what is left; else undefined, and nothing is spent.
 *  They are made one at a time, and none after the first that does not fit. */
function stepsWithin(budget: WhyBudget, steps: Iterable<ImpactStep>): ImpactStep[] | undefined {
  let left = budget.chars;
  const out: ImpactStep[] = [];
  for (const s of steps) {
    left -= stepChars(s);
    if (left < 0) return undefined;
    out.push(s);
  }
  budget.chars = left;
  return out;
}

type ImpactEdge = { via: ImpactStep["via"]; key: string };

/** @internal The ordered dependency search, separate from the length limit on reported paths. */
export function impactPaths(
  edges: (key: string) => ImpactEdge[],
  moves: (key: string) => boolean,
  rootOf: (key: string) => ImpactChange["root"] | undefined,
  anyOmitted: boolean,
  replacement: (key: string) => boolean,
) {
  // Which edge each node's chain takes: the first (in `edges` order) whose target reaches a
  // root, else the first that changed at all (the chain then ends `unexplained`). Memoised, so
  // every node is searched once whichever element's chain reaches it: O(nodes + edges) in all.
  // A node already on the search path is skipped, so a cycle terminates (deterministically).
  const reaches = new Map<string, boolean>();
  const nextOf = new Map<string, ImpactEdge | undefined>();
  const onPath = new Set<string>();
  /** The nodes the step budget left without a list, and what reads each changed node: kept only when
   *  there is one of the first, to find every row that could have run through it. */
  const readers = new Map<string, string[]>();
  function* search(key: string): Generator<string, boolean, boolean> {
    const memo = reaches.get(key);
    if (memo !== undefined) return memo;
    if (rootOf(key) !== undefined) {
      reaches.set(key, true);
      return true;
    }
    onPath.add(key);
    let first: ImpactEdge | undefined;
    let found: typeof first;
    for (const e of edges(key)) {
      if (!moves(e.key)) continue;
      if (anyOmitted) {
        const by = readers.get(e.key);
        if (by) by.push(key);
        else readers.set(e.key, [key]);
      }
      if (onPath.has(e.key)) continue;
      first ??= e;
      if (yield e.key) {
        found = e;
        break;
      }
    }
    onPath.delete(key);
    // A replacement explains the ring only if none of its changed dependencies
    // has a cause. Do not cut off a room edit, or follow a dead end in its place.
    const reached = found !== undefined || replacement(key);
    nextOf.set(key, reached ? found : first);
    reaches.set(key, reached);
    return reached;
  }
  const reach = (key: string): void => {
    const stack = [search(key)];
    let reached = false;
    while (stack.length) {
      const step = stack[stack.length - 1]!.next(reached);
      if (step.done) {
        reached = step.value;
        stack.pop();
      } else stack.push(search(step.value));
    }
  };
  return { reach, nextOf, readers };
}

/**
 * The rows of what a storey has beside its elements (RM9.917): each axis by its label and each zone an
 * author wrote by its path. They have no `id`, so a lock names none of them. One pass over each list.
 */
function planRows(
  A: Side,
  B: Side,
  budget: WhyBudget,
  letSteps: (names: Iterable<string>) => ImpactStep[],
  lowest: boolean,
) {
  const out: ImpactChange[] = [];
  // Every storey carries the plan's own axes: their rows are in `changed[]` alone, as a `section`'s is.
  const axesOf = (s: Side) => new Map(((lowest && s.ir?.axes) || []).map((a) => [a.label, a]));
  // A plugin's `zone` statement may lack its id, and then it has no path to be paired by.
  const zonesOf = (s: Side) =>
    new Map((s.ir?.zones ?? []).filter((z) => !z.instance && z.path).map((z) => [z.path, z]));
  const keysOf = (a: ReadonlyMap<string, unknown>, b: ReadonlyMap<string, unknown>) => {
    chargeSteps(a.size + b.size);
    return new Set([...a.keys(), ...b.keys()]);
  };
  const [was, is] = [axesOf(A), axesOf(B)];
  const written = (s: Side): string => (s.plan?.axes ? keyOf({ x: s.plan.axes.x, y: s.plan.axes.y }) : "");
  // The same block at another place: a name it reads changed.
  let cause: Pick<ImpactChange, "why" | "root"> | undefined;
  const causeOf = (): Pick<ImpactChange, "why" | "root"> => {
    if (written(A) !== written(B)) return { why: [], root: "edited" };
    const names = new Set<string>();
    for (const e of [...(B.plan?.axes?.x ?? []), ...(B.plan?.axes?.y ?? [])]) exprReads(e, names);
    const why = letSteps([...names].sort(cmp));
    return { why, root: why.length > 0 ? "let" : "unexplained" };
  };
  for (const label of keysOf(was, is)) {
    const [a, b] = [was.get(label), is.get(label)];
    if (a && b && a.axis === b.axis && a.pos === b.pos) continue;
    cause ??= causeOf();
    const paid = stepsWithin(budget, cause.why);
    const omitted = paid ? {} : { truncated: true as const, why_omitted: "budget" as const };
    const change = !a ? "added" : !b ? "removed" : a.axis === b.axis ? "moved" : "changed";
    const d = a && b ? b.pos - a.pos : 0;
    const detail =
      change === "moved" ? `moved ${offsetPhrase(b!.axis === "x" ? { dx: d, dy: 0 } : { dx: 0, dy: d })}` : change;
    out.push({ name: label, kind: "axis", change, detail, why: paid ?? [], root: cause.root, ...omitted });
  }
  const [from, to] = [zonesOf(A), zonesOf(B)];
  for (const path of keysOf(from, to)) {
    const [a, b] = [from.get(path), to.get(path)];
    const row = (change: ImpactChange["change"], detail: string, fits = true): void => {
      const cut = fits ? {} : { detail_omitted: "budget" as const };
      out.push({ name: path, kind: "zone", change, detail, ...cut, why: [], root: "edited" });
    };
    if (!a || !b) {
      row(a ? "removed" : "added", a ? "removed" : "added");
      continue;
    }
    const fill = a.fill === b.fill ? "" : `fill ${a.fill ?? "(none)"} → ${b.fill ?? "(none)"}`;
    if (a.label === b.label) {
      if (fill) row("changed", fill);
      continue;
    }
    const fits = pays(budget, (a.label?.length ?? 0) + (b.label?.length ?? 0), 2);
    const quoted = (l: string | undefined): string => (l === undefined ? "(no label)" : `"${l}"`);
    row(
      "relabeled",
      `relabeled ${fits ? `${quoted(a.label)} → ${quoted(b.label)}` : NOT_LISTED}${fill ? `; ${fill}` : ""}`,
      fits,
    );
  }
  return out;
}

type Placed = ResolvedElement | RWall;

/** The name an element's placement reads that is given by another expression (RM9.917), for one whose own
 *  clause is as it was. */
function redefinedFor(rules: PlacementRules, reads: StoreyBindings, a: Placed, b: Placed): BindingPair | undefined {
  const { own, places } = rules.names(0, a);
  let p = reads.redefined(own, rules, (s, k) => s.elements.get((k === 0 ? a : b).id));
  for (const [path, names] of places) p ??= reads.redefined(names, rules, (s) => s.places.get(path)?.at);
  return p;
}

const redefinedText = (name: string): string =>
  `placement rule changed: it reads ${name}, which is defined another way`;

/** What the lock asks of an element that has no row, or one the lock lets pass (a new label). */
function ruleOf(rules: PlacementRules, reads: StoreyBindings, budget: WhyBudget) {
  return (a: ResolvedElement, b: ResolvedElement): string | undefined => {
    const rule = rules.changed(a, b);
    if (rule)
      return pays(budget, rule.before.length + rule.after.length, 2)
        ? ruleDetail(rule)
        : `placement rule changed: ${NOT_LISTED}`;
    const p = redefinedFor(rules, reads, a, b);
    return p && redefinedText(pays(budget, p.name.length, 2) ? p.name : NOT_LISTED);
  };
}

function buildChanges(
  A: Side,
  B: Side,
  diff: StoreyDiff,
  report: Pick<ImpactReport, "changed" | "held" | "net_areas">,
  areas: DiffAreas,
  roofRows: ReadonlyMap<string, RoofChange | RoofWindowChange> | undefined,
  displayIds: ReadonlyMap<string, string>,
  reads: StoreyBindings,
  lets: BindingChanges,
  budget: WhyBudget,
  uncertain?: ReadonlySet<RFurniture>,
  lowest = false,
): void {
  // 2. Element and wall changes, by id (internal ids stay internal: `name` is what is shown).
  const nodes = new Map<string, Node>();
  const detail = new Map<string, string>();
  /** The rooms relabeled together with another change. */
  const alsoChanged = new Set<string>();
  /** The rows whose `detail` leaves out the names or the label it would quote. */
  const cut = new Set<string>();
  /** Whether the `chars` that the detail of `id` quotes fit, in the JSON and in the summary. */
  const quotes = (id: string, chars: number): boolean => {
    const fits = pays(budget, chars, 2);
    if (!fits) cut.add(id);
    return fits;
  };
  const ruleText = (id: string, c: { before: string; after: string }): string =>
    quotes(id, c.before.length + c.after.length) ? ruleDetail(c) : `placement rule changed: ${NOT_LISTED}`;
  /** The row of an element that stands where it stood and is put there by another rule (RM9.917). */
  const ruleRow = (id: string): void => {
    const [a, b] = [A.placed.get(id), B.placed.get(id)];
    // An unnamed piece of a component's call that pairs with one written by itself does so by where it
    // stands: that it is another statement is no edit of one.
    const called = (s: Side, e: typeof a) => e?.kind === "furniture" && s.calls?.has(e as RFurniture);
    if (called(A, a) !== called(B, b)) return;
    if (!a || !b || !areas.rules) return;
    const rule = areas.rules.changed(a, b);
    // Furniture with no written id can pair by where it stands, with a piece another loop makes: that the
    // two read different names is no edit either.
    const known = a.kind !== "furniture" || (idWritten(a, A.index) && idWritten(b as RFurniture, B.index));
    const p = rule || !known ? undefined : redefinedFor(areas.rules, reads, a, b);
    if (!rule && !p) return;
    const node: Node = { change: "changed", brief: "placement rule changed", ruleOnly: true };
    nodes.set(id, p ? { ...node, redefined: p.key } : node);
    detail.set(id, rule ? ruleText(id, rule) : redefinedText(quotes(id, p!.name.length) ? p!.name : NOT_LISTED));
  };
  const roomById = new Map(
    diff.rooms.map((r) => [r.change === "removed" && displayIds.has(removedKey(r.id)) ? removedKey(r.id) : r.id, r]),
  );
  // The rooms the diff paired for a room row it reported (RM9.46): the row's own two rooms.
  const pairOf = (id: string) => {
    const r = roomById.get(id);
    return r ? areas.pairs.get(r) : undefined;
  };
  // Those on both sides only: the old number of one that is gone can be another's new one.
  const openingById = new Map(
    diff.openings
      .filter((o) => o.change !== "added" && o.change !== "removed")
      .map((o) => [`${o.kind}\u0000${o.id}`, o]),
  );
  const wallByKey = new Map<string, WallChange>();
  for (const w of diff.walls)
    if (w.id !== undefined)
      wallByKey.set(w.change === "removed" && displayIds.has(removedKey(w.id)) ? removedKey(w.id) : w.id, w);
  const ids = [...new Set([...A.kind.keys(), ...B.kind.keys()])].sort(cmp);
  for (const id of ids) {
    const kind = B.kind.get(id) ?? A.kind.get(id)!;
    const inA = A.kind.has(id);
    const inB = B.kind.has(id);
    const set = (change: Node["change"], d: string, brief = d): void => {
      nodes.set(id, { change, brief });
      detail.set(id, d);
    };
    if (kind === "room" && roomById.has(id)) {
      const r = roomById.get(id)!;
      // `diffPlans` stops at the new label. What else changed is said too, and holds its dependants (RM9.458).
      const plugin = A.pluginKinds.has(kind) || B.pluginKinds.has(kind);
      const also =
        (r.change === "relabeled" || r.change === "changed") &&
        !sameFingerprint(unlabeled(A, id), unlabeled(B, id), plugin);
      if (also) alsoChanged.add(id);
      // Nor does a move or a new size say that the label changed with it (RM9.458).
      // Read from the diff's own two rooms: under a shifted number this id was another room's.
      const pair = areas.pairs.get(r)!;
      const renamed = (r.change === "moved" || r.change === "resized" || r.change === "reshaped") && pair.relabeled;
      const fits = !(renamed || r.change === "relabeled") || quotes(id, r.label?.length ?? 0);
      const label = fits ? `"${r.label ?? ""}"` : NOT_LISTED;
      const floor = pair.floor && floorDetail(pair.floor);
      // With a `floor_offset` to report, "its other fields" are the ones besides it.
      const rest = also && (!floor || !sameFingerprint(unlabeled(A, id, true), unlabeled(B, id, true), plugin));
      const others = also ? [floor, rest && "its other fields changed"].filter(Boolean).join("; ") : "";
      const shape = renamed ? `${roomDetail(r, pair)}; relabeled ${label}` : roomDetail(r, pair, others, label);
      const said = floor && !also ? `${shape}; ${floor}` : shape;
      const rule =
        r.placementBefore !== undefined
          ? ruleText(id, { before: r.placementBefore, after: r.placementAfter! })
          : undefined;
      // A `changed` row is about the rule: anything else it has to say follows.
      const d = !rule ? said : r.change === "relabeled" ? `${said}; ${rule}` : also ? `${rule}; ${said}` : rule;
      set(r.change, d, r.change === "moved" ? roomDetail(r, pair) : also ? "changed" : r.change);
      if (r.change === "changed" && !also) nodes.get(id)!.ruleOnly = true;
      continue;
    }
    if (kind === "wall") {
      // A wall changes only as `diffPlans` sees it: its points, arcs, closure or thickness
      // (and appearing or vanishing). The openings cut into it are theirs, never the wall's.
      // The diff uses the resolved id on the reporting side, even for a removed
      // ring whose number another ring has taken. The trace retains that id.
      const side = inB ? B : A;
      const wall = side.traced.get(id)!;
      const w = side.derived.has(id) ? areas.wallRows.get(inB ? wall : removedWallKey(wall)) : wallByKey.get(id);
      if (w) {
        set(w.change, wallDetail(w), w.change === "moved" ? wallDetail(w) : w.change);
        // Only the derived side has a private key. Require the diff's pairing
        // and the old wall statement: a same-named room or a new ring proves no edit.
        if (inB && !inA && w.derived && w.change !== "added" && A.kind.get(wall) === "wall" && A.stmt.has(wall))
          nodes.get(id)!.replacedWall = w.thicknessBeforeMm === undefined ? "same thickness" : "new thickness";
      } else if (inA && inB) ruleRow(id);
      continue;
    }
    // A roof or roof window changes as `diffPlans` sees it; what that does not compare (a `status`,
    // a lining, a drift within its tolerances) still shows below, from the fingerprint.
    const roof = isRoofKind(kind) ? roofRows?.get(id) : undefined;
    if (roof) {
      const former = "roof" in roof ? (areas.roofs?.formerHosts?.get(roof)?.length ?? 0) : 0;
      const fits = !("roof" in roof) || quotes(id, roof.roof.length + (roof.roofBefore?.length ?? 0) + former);
      const d =
        "roof" in roof
          ? fits
            ? roofWindowDetail(roof, areas.roofs)
            : `${roof.change} ${NOT_LISTED}`
          : roofDetail(roof, areas.roofs!);
      set(roof.change, d, roof.change === "moved" ? d : roof.change);
      continue;
    }
    // Marked for demolition where it stands alone: absent from the diff's side, as such a wall is.
    if (!(inA && inB) && (inA ? A : B).demolished.has(id)) continue;
    if (!inA || !inB) {
      const change = inB ? "added" : "removed";
      const piece = (inB ? B : A).bodies.get(id);
      if (piece?.kind === "furniture" && (inB ? B : A).calls?.get(piece) === "budget")
        set(
          change,
          `${change} (cannot determine whether this piece moved because call comparison reached its bounded work limit)`,
          change,
        );
      else if (piece?.kind === "furniture" && uncertain?.has(piece))
        set(change, `${change} (cannot determine whether this piece moved)`, change);
      else set(change, change);
      continue;
    }
    const pa = A.at.get(id);
    const pb = B.at.get(id);
    const move =
      pa && pb && (!sameCoordinate(pa.x, pb.x) || !sameCoordinate(pa.y, pb.y))
        ? `moved ${offsetPhrase({ dx: pb.x - pa.x, dy: pb.y - pa.y })}`
        : "";
    const o = openingById.get(`${kind}\u0000${id}`);
    // One whose frame alone moved in its wall is told below, as any other clause that changed.
    if (o && (o.change === "resized" || o.change === "rehosted" || o.placementChanged)) {
      // One that slid along the host it is written on is `moved`, by whatever rule it did.
      const slid = o.change === "changed" && o.placementChanged && move && sameHostWritten(o);
      set(
        slid ? "moved" : o.change,
        openingDetail(o, quotes(id, openingNames(o)), move),
        o.change === "resized"
          ? `width ${mm(o.widthBeforeMm!)} → ${mm(o.widthAfterMm!)}`
          : slid
            ? move
            : o.placementChanged
              ? "placement rule changed"
              : "re-hosted",
      );
      if (o.change === "changed" && o.placementChanged && !move && sameElement(A, B, id))
        nodes.get(id)!.ruleOnly = true;
      continue;
    }
    if (sameElement(A, B, id)) {
      // The fingerprint omits the host. Its direction can still move the jambs
      // about a fixed centre. Use the lock's handedness and lattice rules.
      if (kind === "door" || kind === "window" || kind === "opening") {
        const a = A.aside.get(id);
        const b = B.aside.get(id);
        const turn = a && b && geometryChange(a, b);
        if (turn) set("changed", turn.detail);
      }
      if (!nodes.has(id)) ruleRow(id);
      continue;
    }
    const sa = A.size.get(id);
    const sb = B.size.get(id);
    if (kind !== "room" && sa && sb && (sa.w !== sb.w || sa.h !== sb.h))
      set(
        "resized",
        [
          `resized (${mm(sa.w)} × ${mm(sa.h)} → ${mm(sb.w)} × ${mm(sb.h)})`,
          ...bentDetail(A.aside.get(id), B.aside.get(id)),
        ].join("; "),
        "resized",
      );
    else if (kind !== "room" && move)
      set(
        "moved",
        [
          move,
          ...(kind === "window" ? revealDetail(A.aside.get(id), B.aside.get(id)) : []),
          ...(kind === "door" ? sizesDetail(A.aside.get(id), B.aside.get(id)) : []),
          ...bentDetail(A.aside.get(id), B.aside.get(id), { dx: pb!.x - pa!.x, dy: pb!.y - pa!.y }),
        ].join("; "),
        move,
      );
    else if (kind === "room") {
      // No row of the diff: its shape, its label and the rule that places it are as they were.
      const { floor } = floorChange(roomOf(A, id), roomOf(B, id));
      const plugin = A.pluginKinds.has(kind) || B.pluginKinds.has(kind);
      const rest = floor && !sameFingerprint(unlabeled(A, id, true), unlabeled(B, id, true), plugin);
      set("changed", floor ? `${floorDetail(floor)}${rest ? "; its other fields changed" : ""}` : "changed", "changed");
    } else {
      const [a, b] = [A.aside.get(id), B.aside.get(id)];
      const own = kind === "door" ? sizesDetail(a, b) : bentDetail(a, b);
      const sizes = own.map((d) => `${d}; its other fields changed`);
      set("changed", asideOnly(a, b) ?? sizes[0] ?? "changed", "changed");
    }
    if (kind === "furniture" && A.calls) {
      const piece = A.bodies.get(id);
      if (piece?.kind === "furniture" && A.calls.has(piece) && piece.id !== B.traced.get(id)) {
        const old = quotes(id, piece.id.length) ? piece.id : NOT_LISTED;
        detail.set(id, `${detail.get(id)} (previously ${old})`);
      }
    }
    if (kind === "stair") {
      const from = A.stairs.get(id);
      const to = B.stairs.get(id);
      if (from && to) detail.set(id, stairDetail(from, to, detail.get(id)!));
    }
  }

  const nameOfId = (id: string): string => B.name.get(id) ?? A.name.get(id) ?? id;
  // A plugin can resolve an element whose id is no string: it is neither.
  const isLetNode = (k: string): boolean => typeof k === "string" && k.startsWith("let\u0000");
  const isAxisNode = (k: string): boolean => typeof k === "string" && k.startsWith("axis\u0000");
  const letBriefs = new Map<string, string>();
  /** Once per binding: every step of every row asks, and the text can be long. */
  const letBrief = (key: string): string => {
    const known = letBriefs.get(key);
    if (known !== undefined) return known;
    const l = lets.letOf(lets.of(key));
    const chars = (l.reads ?? [l.before ?? "", l.after ?? ""]).reduce((sum, t) => sum + t.length, 0);
    const text = chars <= MAX_LET_TEXT ? letChangePhrase(l) : l.reads ? LET_READS_IN_LETS : LET_TEXT_IN_LETS;
    letBriefs.set(key, text);
    return text;
  };
  const axisChanged = (label: string): boolean => A.axes.get(label) !== B.axes.get(label);
  /** A node changed in geometry or value (a relabel does not count). */
  const moves = (key: string): boolean => {
    if (isLetNode(key)) return true; // only a changed binding is ever a node
    if (isAxisNode(key)) return axisChanged(key.slice(5));
    const n = nodes.get(key);
    return n !== undefined && n.change !== "relabeled" && !n.ruleOnly;
  };
  const brief = (key: string): string => {
    if (isLetNode(key)) return letBrief(key);
    if (isAxisNode(key)) return "moved";
    return nodes.get(key)!.brief;
  };
  const display = (key: string): string => {
    if (isLetNode(key)) return lets.of(key).name;
    if (isAxisNode(key)) return `axis ${key.slice(5)}`;
    return nameOfId(key);
  };
  const unknownAfter = new Set(B.unknown.map((u) => u.id));
  const omittedIds = (s: Side): Set<string> => new Set(s.unknown.filter((u) => u.reason === "budget").map((u) => u.id));
  const omittedOn = { before: omittedIds(A), after: omittedIds(B) };
  /** Each room written `clear` beside a derived wall whose thickness changed, which its size adds, and those
   *  walls (RM9.932). Once, on the first ask. */
  let clearMemo: Map<string, string[]> | undefined;
  const clearWalls = (): Map<string, string[]> => {
    if (clearMemo) return clearMemo;
    clearMemo = new Map();
    for (const [key, row] of B.derivedRows) {
      const [a, b] = [A.bodies.get(key), B.bodies.get(key)];
      if (a?.kind !== "wall" || b?.kind !== "wall" || a.thickness === b.thickness) continue;
      chargeSteps(row.on.length);
      for (const r of row.on) if (A.clear.has(r) && B.clear.has(r)) getOrPut(clearMemo, r, () => []).push(key);
    }
    return clearMemo;
  };
  /** A node's dependency edges in a fixed order: on, host, axes, params, joins. */
  const edges = (key: string): Array<{ via: ImpactStep["via"]; key: string }> => {
    const out: Array<{ via: ImpactStep["via"]; key: string }> = [];
    if (isLetNode(key)) {
      for (const r of lets.reads(lets.of(key))) out.push({ via: "param", key: r.key });
      return out;
    }
    if (isAxisNode(key)) return out;
    // The before side's row only for an element the after side does not list as unknown (AF27):
    // an unknown element has no proven edge, so nothing it once read can hold it.
    const row = B.rows.get(key) ?? (unknownAfter.has(key) ? undefined : A.rows.get(key));
    const drow = B.derivedRows.get(key) ?? (unknownAfter.has(key) ? undefined : A.derivedRows.get(key));
    if (row?.hostWallIds) chargeSteps(2 * row.hostWallIds.length);
    const hosts = row?.hostWallIds && new Set(row.hostWallIds);
    let host = row?.hostWallId;
    if (host !== undefined) {
      const ring = derivedWallKey(host);
      if ((B.rows.has(key) ? B : A).derived.has(ring)) host = ring;
    }
    // Against the host's own key: a room can have the name of the ring that hosts (RM9.712).
    // A room this wall's thickness sized is its effect, not its cause.
    const sized = (id: string): boolean => drow !== undefined && clearWalls().get(id)?.includes(key) === true;
    for (const id of row?.on ?? drow?.on ?? [])
      if (id !== host && !hosts?.has(id) && !sized(id)) out.push({ via: "on", key: id });
    // A derived wall that stays also stood on the rooms that are gone (RM9.932).
    if (drow && B.derivedRows.has(key))
      for (const r of A.derivedRows.get(key)?.on ?? []) {
        const gone = nodes.has(removedKey(r)) ? removedKey(r) : r;
        if (nodes.get(gone)?.change === "removed") out.push({ via: "on", key: gone });
      }
    for (const w of B.kind.get(key) === "room" ? (clearWalls().get(key) ?? []) : []) out.push({ via: "on", key: w });
    if (hosts) for (const id of hosts) out.push({ via: "host", key: id });
    if (host !== undefined) out.push({ via: "host", key: host });
    for (const a of row?.axes ?? []) out.push({ via: "axis", key: `axis\u0000${a}` });
    // Each name as the element's own scope and instance bind it, and only where its value there changed; and
    // what the `place … at` of its instance, and of each round it, reads: that moves every element in it.
    const inst = B.instance.get(key) ?? A.instance.get(key) ?? "";
    for (const p of reads.readBy(
      row?.params ?? drow?.params ?? [],
      A.traced.get(key),
      B.traced.get(key),
      inst,
      B.derived.has(key) || A.derived.has(key),
      !nodes.has(key),
    ))
      out.push({ via: "param", key: p.key });
    const kind = B.kind.get(key) ?? A.kind.get(key);
    const o = kind ? openingById.get(`${kind}\u0000${key}`) : undefined;
    if (o?.betweenBefore !== undefined) {
      // A lost room can have the survivor's new number. Follow the same private keys
      // as the rows, leaving the displayed before id in A.name.
      chargeSteps(o.betweenBefore.length + (o.between?.length ?? 0));
      const before = o.betweenBefore.map((r) => {
        const to = areas.renames?.rooms.get(r);
        return to === null && displayIds.has(removedKey(r)) ? removedKey(r) : (to ?? r);
      });
      for (const r of [...new Set([...before, ...(o.between ?? [])])].sort(cmp))
        if (r !== EXTERIOR_NODE) out.push({ via: "joins", key: r });
    }
    return out;
  };
  const editedMemo = new Map<string, boolean>();
  /** Whether what `walls from rooms` says is the cause of a change of wall `w`, which it derives (RM9.932). */
  const ringEdited = (key: string, w: RWall): boolean => {
    const node = nodes.get(key);
    // One that took over from a written wall has its own reason ({@link rootOf}).
    if (!node || node.replacedWall) return false;
    const a = A.rings.get(w._instance ?? "")?.(w);
    const b = B.rings.get(w._instance ?? "")?.(w);
    // The whole statement is new or gone, or a room a partition stood on is left out or let in.
    if (!a || !b) return a !== b;
    if (w._derived?.between && a.leftOut !== b.leftOut && (node.change === "added" || node.change === "removed"))
      return true;
    // A thickness changes a wall's thickness, and the size of a room written `clear` that stands within it.
    const sizes = (): boolean =>
      (B.derivedRows.get(key) ?? A.derivedRows.get(key))?.on.some((r) => clearWalls().has(r)) === true;
    if (a.thickness !== b.thickness && (node.change === "rethickened" || sizes())) return true;
    // Otherwise a wall stands where its rooms do: one that changed is the cause before the rest of the clause is.
    if (node.change === "rethickened" || (a.leftOut === b.leftOut && a.status === b.status)) return false;
    return !edges(key).some((e) => e.via === "on" && moves(e.key));
  };
  const edited = (key: string): boolean => {
    if (isLetNode(key) || isAxisNode(key)) return false;
    const body = B.bodies.get(key) ?? A.bodies.get(key);
    if (body?.kind === "wall" && body._derived) return getOrPut(editedMemo, key, () => ringEdited(key, body));
    const a = A.stmt.get(key);
    const b = B.stmt.get(key);
    if (a === undefined && b === undefined) return false;
    // Once per element: every step of every chain asks, and a strip's text can be long.
    let known = editedMemo.get(key);
    if (known === undefined) {
      known = a !== b || A.strip.get(key) !== B.strip.get(key);
      editedMemo.set(key, known);
    }
    return known;
  };

  /** How a node is a root of a chain, or undefined when it is not one. */
  const rootOf = (key: string): ImpactChange["root"] | undefined => {
    // A change in room geometry cannot explain thickness alone. For a
    // geometric change, keep looking for its cause even if the wall also thickened.
    const node = nodes.get(key);
    if (node?.replacedWall && node.change === "rethickened") return "edited";
    if (uncertain) {
      const piece = B.bodies.get(key) ?? A.bodies.get(key);
      if (piece?.kind === "furniture" && uncertain.has(piece)) return "unexplained";
    }
    // A rule is what is written, here or on the `place` round it.
    if (edited(key) || node?.ruleOnly) return "edited";
    if (isLetNode(key)) {
      const p = lets.of(key);
      return lets.rewritten(p) || lets.reads(p).length === 0 ? "let" : undefined;
    }
    if (isAxisNode(key)) return "axis";
    return undefined;
  };
  const anyOmitted = omittedOn.before.size + omittedOn.after.size > 0;
  const { reach, nextOf, readers } = impactPaths(
    edges,
    moves,
    rootOf,
    anyOmitted,
    (key) => nodes.get(key)?.replacedWall !== undefined,
  );

  // How far each node's chain runs and where it ends, once per node: an edge is taken only to a node
  // whose own is settled, so the chains never circle.
  interface ChainEnd {
    steps: number;
    root: ImpactChange["root"];
    last?: { via: ImpactStep["via"]; key: string };
    replacement?: "root" | "thickness";
  }
  const ends = new Map<string, ChainEnd>();
  const endOf = (key: string): ChainEnd => {
    const path: Array<{ from: string; next: { via: ImpactStep["via"]; key: string } }> = [];
    let end = ends.get(key);
    for (let cur = key; !end; ) {
      const root = rootOf(cur);
      if (root === undefined) reach(cur);
      const next = root === undefined ? nextOf.get(cur) : undefined;
      if (next) {
        path.push({ from: cur, next });
        cur = next.key;
        end = ends.get(cur);
      } else {
        end = nodes.get(cur)?.replacedWall
          ? { steps: 0, root: "edited", replacement: "root" }
          : { steps: 0, root: root ?? "unexplained" };
        ends.set(cur, end);
      }
    }
    for (const { from, next } of path.reverse()) {
      end = { ...end, steps: end.steps + 1, last: end.last ?? next };
      // This chain continued through the ring to a geometric cause. Keep
      // the separate thickness reason even when a hosted element reads it.
      if (nodes.get(from)?.replacedWall === "new thickness") end.replacement = "thickness";
      ends.set(from, end);
    }
    return end;
  };
  /** Whether the row {@link edges} reads for a node is one the step budget left out. */
  const unread = (key: string): boolean =>
    omittedOn.after.has(key) || (omittedOn.before.has(key) && !B.rows.has(key) && !B.derivedRows.has(key));
  const stepOf = (e: { via: ImpactStep["via"]; key: string }): ImpactStep => ({
    via: e.via,
    name: display(e.key),
    change: brief(e.key),
  });
  let listed = 0;
  for (const id of nodes.keys()) listed += Math.min(endOf(id).steps, MAX_WHY_DEPTH);
  const most = listed > budget.left ? WHY_SHORT_STEPS : MAX_WHY_DEPTH;
  if (listed <= budget.left) budget.left -= listed;
  // Every node that reaches one with no list, whichever of its edges its own chain took: each changed
  // edge of a node that ends `unexplained` was looked at, so one walk back over them finds them all.
  const behindUnread = new Set<string>();
  if (anyOmitted) {
    const queue = [...nodes.keys()].filter(unread);
    for (let i = 0; i < queue.length; i++) {
      const key = queue[i]!;
      if (behindUnread.has(key)) continue;
      behindUnread.add(key);
      for (const by of readers.get(key) ?? []) if (!behindUnread.has(by)) queue.push(by);
    }
  }
  /** The steps of a node's chain that are listed, then the last one when some are left out. */
  function* chainOf(id: string, end: ChainEnd): Generator<ImpactStep> {
    for (let cur = id, k = Math.min(end.steps, most); k > 0; k--) {
      const next = nextOf.get(cur)!;
      yield stepOf(next);
      cur = next.key;
    }
    if (end.steps > most) yield stepOf(end.last!);
  }

  for (const id of ids) {
    const n = nodes.get(id);
    if (!n) continue;
    const end = endOf(id);
    const steps = n.redefined ? 1 : end.steps;
    const root = n.redefined ? "let" : end.root;
    const paid = stepsWithin(budget, n.redefined ? [stepOf({ via: "param", key: n.redefined })] : chainOf(id, end));
    const why = paid ?? [];
    const last = paid && steps > most ? why.pop() : undefined;
    const derived = B.derived.has(id) || (!B.kind.has(id) && A.derived.has(id));
    const kind = B.kind.get(id) ?? A.kind.get(id)!;
    const row: ImpactChange = {
      name: nameOfId(id),
      ...(derived ? {} : { id: displayIds.get(id) ?? id }),
      kind,
      ...(derived ? { derived: true as const } : {}),
      change: n.change,
      detail: detail.get(id)!,
      ...(cut.has(id) ? { detail_omitted: "budget" as const } : {}),
      why,
      root,
      ...(last ? { truncated: true as const, omitted: { steps: steps - most, last } } : {}),
      ...(paid ? {} : { truncated: true as const, why_omitted: "budget" as const }),
      ...(root === "unexplained" && behindUnread.has(id) ? { unread: "budget" as const } : {}),
      // A room's areas (RM9.46), appended after every earlier key.
      ...(kind === "room" ? roomAreas(id, A.traced.get(id) ?? id, n.change, pairOf(id), areas) : {}),
    };
    report.changed.push(row);
    if (row.unread && unread(end.last?.key ?? id)) budget.unlisted.add(row);
    if (end.replacement) budget.replacements.set(row, end.replacement);
  }

  // The plan's axes and the zones written in it, which are no elements (F4 of RM9.917).
  const letSteps = (names: Iterable<string>): ImpactStep[] => {
    const steps: ImpactStep[] = [];
    for (const name of names) {
      const seen = new Set<string>();
      for (let p = lets.named(name); p && !seen.has(p.key) && steps.length < MAX_WHY_DEPTH; p = lets.reads(p)[0]) {
        seen.add(p.key);
        steps.push(stepOf({ via: "param", key: p.key }));
        if (lets.rewritten(p)) break;
      }
      if (steps.length > 0) break;
    }
    return steps;
  };
  for (const r of planRows(A, B, budget, letSteps, lowest)) report.changed.push(r);

  // 3. Held: on both sides, unchanged, with a direct dependency that changed, or a room edge
  // it lay on (before) whose line moved (PS4.5).
  function* contactSteps(id: string): Generator<ImpactStep> {
    for (const c of unknownAfter.has(id) ? [] : (A.rows.get(id)?.contacts ?? [])) {
      const ra = A.rooms.get(c.room);
      const room = areas.renames?.rooms.get(c.room);
      if (room === null) continue;
      const rb = B.rooms.get(room ?? c.room);
      const la = ra && roomEdgeLine(ra, c.edge);
      const lb = rb && roomEdgeLine(rb, c.edge);
      const body = B.bodies.get(id);
      if (!la || !lb || !body) continue;
      const d = keepHalfOf(lb.at - la.at);
      // The edge moved; the element must still stand exactly on the line it lay on.
      if (d === 0 || !liesOnLine(body, la.axis, la.at)) continue;
      const dir = la.axis === "x" ? (d > 0 ? "right" : "left") : d > 0 ? "down" : "up";
      yield {
        via: "contact",
        name: `${nameOfId(room ?? c.room)}.${c.edge}`,
        change: `moved ${fmtHalfLattice(Math.abs(d))} mm ${dir}`,
        contact: {
          room: room ?? c.room,
          edge: c.edge,
          axis: la.axis,
          stayed_mm: mmNumber(keepHalfOf(la.at)),
          moved_to_mm: mmNumber(keepHalfOf(lb.at)),
          gap_mm: mmNumber(Math.abs(d)),
        },
      };
    }
  }
  /** Every changed dependency of an element that did not change. */
  function* heldBy(id: string): Generator<ImpactStep> {
    for (const e of edges(id)) if (e.via !== "joins" && (moves(e.key) || alsoChanged.has(e.key))) yield stepOf(e);
    yield* contactSteps(id);
  }
  for (const id of ids) {
    if (nodes.has(id) || !A.kind.has(id) || !B.kind.has(id)) continue;
    // Exactly unchanged, not merely within `diffPlans`' tolerance: an element that moved a few mm
    // with what it reads followed it, so it is not held (PS4.5 red team).
    if (!sameElement(A, B, id)) continue;
    const because = stepsWithin(budget, heldBy(id));
    if (because?.length === 0) continue;
    const derived = B.derived.has(id);
    report.held.push({
      name: nameOfId(id),
      ...(derived ? {} : { id: displayIds.get(id) ?? id }),
      kind: B.kind.get(id)!,
      ...(derived ? { derived: true as const } : {}),
      because: because ?? [],
      ...(because ? {} : { because_omitted: "budget" as const }),
    });
  }
  // 4. The rooms left as they were whose walls were not: one pass, beside the rows and not among them.
  const net: ImpactNetArea[] = [];
  for (const id of ids) {
    if (nodes.has(id) || A.kind.get(id) !== "room" || B.kind.get(id) !== "room") continue;
    const { net_area_m2 } = roomAreas(id, A.traced.get(id) ?? id, "changed", undefined, areas);
    if (net_area_m2?.delta) net.push({ name: nameOfId(id), id: displayIds.get(id) ?? id, net_area_m2 });
  }
  if (net.length > 0) report.net_areas = net.sort((x, y) => cmp(x.name, y.name));
  report.changed.sort((x, y) => cmp(x.name, y.name) || cmp(x.change, y.change));
  report.held.sort((x, y) => cmp(x.name, y.name));
}

// ---------------------------------------------------------------------------------------
// Diagnostics delta

/** What `m` holds at `k`, made on first use. */
function getOrPut<K, V>(m: Map<K, V>, k: K, make: () => V): V {
  let v = m.get(k);
  if (v === undefined) {
    v = make();
    m.set(k, v);
  }
  return v;
}

/** The number of the storey the report's own rows read; undefined without `level` blocks. */
const lowestOf = (side: Side): number | undefined => side.levels.find((l) => l.ir === side.ir)?.level;

/** One side has no `level` blocks and the other has: the plan without them is the other's lowest storey (RM9.932),
 *  as `changed` and the roofs compare them. Two numbers that differ stay two storeys. */
const flatBeside = (A: Side, B: Side): boolean => A.ok && B.ok && (A.levels.length === 0) !== (B.levels.length === 0);

/** The storey something on `side` is compared on. Beside a plan without `level` blocks the lowest storey has no
 *  number: such a plan cannot say whether a finding is about the storey or about the whole plan. */
const storeyIn = (side: Side, flat: boolean, level: number | undefined): number | undefined =>
  flat && level === lowestOf(side) ? undefined : level;

/** The two lowest storeys are one storey, so what pairs storeys by number pairs them too. */
const sameLowest = (A: Side, B: Side): boolean => lowestOf(A) === lowestOf(B) || flatBeside(A, B);

/** A broken hard keep's compile code, which `keeps` reports instead. */
const KEEP_CODE = "W_KEEP_VIOLATED";

/** The keys of the furniture, opening and wall pairings together; undefined when there is none. */
function mergedKeys(...all: (FindingKeys | undefined)[]): FindingKeys | undefined {
  const some = all.filter((k): k is FindingKeys => k !== undefined);
  if (some.length < 2) return some[0];
  const out: FindingKeys = { key: new Map(), piece: new Map() };
  for (const k of some) {
    for (const [e, v] of k.key) out.key.set(e, v);
    for (const [e, v] of k.piece) out.piece.set(e, v);
  }
  return out;
}

/**
 * The {@link FindingKeys} of the walls with no written id that the diff paired by where they stand and not
 * by their number ({@link DiffAreas.renames}; PS0.23): a finding on one follows it to its new number, and
 * one on a wall that is gone is not the finding of the wall that took its number. The first wall of a
 * repeated id stands for it, as everywhere here. Linear in the storey's elements.
 */
function wallKeys(A: Side, B: Side, walls: ReadonlyMap<string, string | null>): FindingKeys | undefined {
  if (walls.size === 0) return undefined;
  const byId = (side: Side): Map<string, ResolvedElement> => {
    const m = new Map<string, ResolvedElement>();
    for (const e of side.ir?.elements ?? []) if (e.kind === "wall" && !m.has(e.id)) m.set(e.id, e);
    return m;
  };
  const [before, after] = [byId(A), byId(B)];
  const site = (e: ResolvedElement): string => `${e._file ?? ""}\u0000${e.span?.start ?? e.id}`;
  const out: FindingKeys = { key: new Map(), piece: new Map() };
  for (const [from, to] of walls) {
    const a = before.get(from);
    const b = to === null ? undefined : after.get(to);
    if (b) {
      out.key.set(b, `at\u0000${site(b)}`);
      out.piece.set(b, pieceKey(b, "piece"));
    }
    if (!a) continue;
    out.key.set(a, b ? `at\u0000${site(b)}` : `gone\u0000${site(a)}`);
    out.piece.set(a, b ? pieceKey(b, "piece") : pieceKey(a, "gone"));
  }
  return out;
}

/** One diagnostic of one side, as {@link diagnosticDelta} compares it. */
interface Finding {
  out: ImpactDiagnostic;
  /** Channel, code, storey and any grid clause. Polygon reports pair separately. */
  head: string;
  /** The storey it is compared on. */
  storey: number | undefined;
  /** The element it is about, by {@link FindingKeys.piece}; `""` on no element; absent when not told. */
  piece?: string;
  /** Its statement, by {@link FindingKeys.key}: the after side's, on either side. */
  stmt: string;
  /** When not told which: the pieces it could be about, one set for all the findings of a statement. */
  could?: ReadonlySet<string>;
  /** The statements that took a piece of this one's ({@link furnitureSentTo}); none for any other element. */
  to: readonly string[];
  /** On a storey whose elements are the same: the one that says the same is the same finding (RM9.575). */
  spoken: boolean;
  /** The floor it is about, when it is about a piece of floor and only sits on an element beside it. */
  floor?: FloorShape;
  /** The narrow places it names, each by {@link FindingKeys.piece}: the room it is on is only the one it was put on. */
  pinch?: string;
  /** The labels its text quotes that both sides have on its storey, in order: two findings that do not
   *  say their element and quote other such labels are not one finding. */
  labels: string;
}

/**
 * Pair the findings of `as` and `bs` that have the same key, the earlier ones first; one with no key is
 * left. Those that also say the same are paired before the others: every one with `said`, else the
 * {@link Finding.spoken} ones. Linear.
 */
function pairFindings(
  as: Finding[],
  bs: Finding[],
  keyOf: (x: Finding) => string | undefined,
  said: boolean,
  onPair?: (x: Finding) => void,
): { a: Finding[]; b: Finding[]; n: number } {
  let n = 0;
  const round = (key: (x: Finding) => string | undefined): void => {
    const spare = new Map<string, Finding[]>();
    for (const y of bs) {
      const k = key(y);
      if (k === undefined) continue;
      const q = spare.get(k);
      if (q) q.push(y);
      else spare.set(k, [y]);
    }
    const next = new Map<string, number>();
    const taken = new Set<Finding>();
    as = as.filter((x) => {
      const k = key(x);
      const q = k === undefined ? undefined : spare.get(k);
      const i = q ? (next.get(k!) ?? 0) : 0;
      if (!q || i >= q.length) return true;
      next.set(k!, i + 1);
      taken.add(q[i]!);
      onPair?.(x);
      n++;
      return false;
    });
    if (taken.size > 0) bs = bs.filter((y) => !taken.has(y));
  };
  round((x) => {
    const k = said || x.spoken ? keyOf(x) : undefined;
    return k === undefined ? undefined : `${k}\u0000${x.out.message}`;
  });
  round(keyOf);
  return { a: as, b: bs, n };
}

/**
 * Would the smaller, warned-about region have been too empty with the larger region's rooms?
 * Apply the three tests of emptyFloor (enclosure.ts) to this face: minimum area, cover share,
 * then a standing circle in a single piece. No approximation of a curved room or wall.
 */
function warnsOnPart(
  whole: FloorShape,
  part: FloorShape,
  admit: (n: number) => boolean,
): boolean | "unread" | undefined {
  const original = floorMeasurement(whole);
  const split = floorMeasurement(part);
  if (!original || !split) return undefined;
  const { cover } = original;
  // Pay for scanning the other storey's cover and building its curves. faceCover charges
  // the curve pairs and probes, and the piece and circle tests charge their own work.
  if (!admit(cover.length + part.curves.length)) return undefined;
  for (const room of cover) {
    if (!admit(roomCurveCount(room) + (room.except?.length ?? 0))) return undefined;
    for (const cut of room.except ?? []) if (!admit(cut.length)) return undefined;
  }
  const pieces: FacePiece[] = [];
  const c = faceCover(split.wf, split.fi, cover, pieces, admit);
  if (!c || c === "unafforded") return undefined;
  const { minUnassignedM2, minFaceCoverRatio, minStandableMm } = DEFAULT_RULESET;
  const enough = (area: number): boolean => area / 1_000_000 >= minUnassignedM2 - 1e-6;
  if (!enough(c.unassigned)) return false;
  if (1 - c.unassigned / c.area < minFaceCoverRatio - 1e-6) return true;
  const free = unassignedPieces(pieces, admit);
  if (free === "unafforded") return undefined;
  if (free === "unread") return free;
  for (const piece of free) {
    if (!enough(piece.area)) continue;
    const fits = holdsCircle(piece, minStandableMm, admit);
    if (fits === null) return undefined;
    if (fits) return true;
  }
  return false;
}

/**
 * Match identical walled regions without intersecting them. Otherwise pair by the largest
 * overlap of at least half the larger region. On a split or join count wholly contained
 * pieces together, even covered ones. Only a piece that would also warn with the original
 * rooms can carry a warning across a split, and only one of them does.
 *
 * All storeys share MAX_EVAL_STEPS. Charge every pair (MAX_ENCLOSURE_FACES per side),
 * the other faces once per original, and the work of sharedFloor and warnsOnPart.
 * An unread contour invalidates its storey, including earlier matches. Exhausting
 * the shared allowance invalidates the comparison across all storeys.
 */
function pairFloors(as: Finding[], bs: Finding[]) {
  const unread = new Set<number | undefined>();
  const counts = new Map<number | undefined, number>();
  const count = ({ storey }: Finding) => {
    counts.set(storey, (counts.get(storey) ?? 0) + 1);
  };
  const same = pairFindings(as, bs, (x) => (x.floor ? `${x.head}\u0000${floorKey(x.floor)}` : undefined), false, count);
  let left = MAX_EVAL_STEPS;
  const admit = (n: number): boolean => {
    left -= n;
    return left > 0;
  };
  const heads = new Map<string, Finding[]>();
  for (const y of same.b) if (y.floor) getOrPut(heads, y.head, () => []).push(y);
  // Allow only round-off in the boundary integral (as in net-area.ts).
  const inside = (area: number, shared: number): boolean => area - shared <= 1e-9 * area + 1e-3;
  const contained = new Map<Finding, { area: number; parts: Set<FloorShape>; checked?: boolean }>();
  const near: Array<{ x: Finding; y: Finding; by: number; whole?: Finding }> = [];
  for (const x of same.a) {
    if (!x.floor) continue;
    for (const y of heads.get(x.head) ?? []) {
      if (!admit(1)) return undefined;
      const s = sharedFloor(x.floor, y.floor!, admit);
      if (s === undefined) return undefined;
      if (s <= 0) continue;
      const [p, q] = [x.floor.area, y.floor!.area];
      const by = s / (p + q - s);
      const whole = p > q ? x : y;
      const part = p > q ? y.floor! : x.floor;
      if (!inside(part.area, s)) {
        if (2 * s >= Math.max(p, q)) near.push({ x, y, by });
        continue;
      }
      if (!admit(1)) return undefined;
      const group = getOrPut(contained, whole, () => ({ area: 0, parts: new Set<FloorShape>() }));
      group.parts.add(part);
      group.area += s;
      near.push({ x, y, by, whole });
    }
  }
  near.sort((m, n) => n.by - m.by);
  const taken = new Set<Finding>();
  let omitted = 0;
  for (const { x, y, whole } of near) {
    const level = x.storey;
    if (unread.has(level) || taken.has(x) || taken.has(y)) continue;
    if (whole) {
      const group = contained.get(whole)!;
      const floor = whole.floor!;
      const part = (whole === x ? y : x).floor!;
      // A second contained piece distinguishes a split from a mere resize, even when
      // the larger piece meets half by itself. Never count a warned-about face twice.
      const enough = () => 2 * group.area >= floor.area && group.parts.size > 1;
      if (!group.checked && !enough()) {
        group.checked = true;
        for (const face of floorMeasurement(part)?.wf.faces ?? []) {
          if (!admit(1)) return undefined;
          if (group.parts.has(face) || !(face.area > 0 && face.area < floor.area)) continue;
          const s = sharedFloor(floor, face, admit);
          if (s === undefined) return undefined;
          if (s <= 0 || !inside(face.area, s)) continue;
          group.parts.add(face);
          group.area += s;
          if (enough()) break;
        }
      }
      if (2 * group.area < floor.area) continue;
      if (group.parts.size > 1) {
        const warned = warnsOnPart(floor, part, admit);
        if (warned === undefined) return undefined;
        if (warned === "unread") {
          unread.add(level);
          omitted += counts.get(level) ?? 0;
          continue;
        }
        if (!warned) continue;
      }
    }
    taken.add(x).add(y);
    count(x);
  }
  const remaining = (x: Finding) => !taken.has(x) && (!x.floor || !unread.has(x.storey));
  return {
    a: same.a.filter(remaining),
    b: same.b.filter(remaining),
    n: same.n + taken.size / 2 - omitted,
    unread,
  };
}

/**
 * Pair each finding of `told` (it says its piece) with one of `untold` on the same statement that could be
 * about that piece, one that says the same first. A statement key holds few statements of one side, so
 * each told finding reads few sets.
 */
function pairUntold(untold: Finding[], told: Finding[]): { untold: Finding[]; told: Finding[]; n: number } {
  interface Pool {
    could: ReadonlySet<string>;
    byMessage: Map<string, Finding[]>;
    all: Finding[];
  }
  const pools = new Map<string, Map<ReadonlySet<string>, Pool>>();
  for (const x of untold) {
    if (!x.could) continue;
    const k = `${x.head}\u0000${x.stmt}\u0000${x.labels}`;
    const group = pools.get(k) ?? new Map<ReadonlySet<string>, Pool>();
    pools.set(k, group);
    const pool: Pool = group.get(x.could) ?? { could: x.could, byMessage: new Map(), all: [] };
    group.set(x.could, pool);
    pool.all.push(x);
    const same = pool.byMessage.get(x.out.message);
    if (same) same.push(x);
    else pool.byMessage.set(x.out.message, [x]);
  }
  const taken = new Set<Finding>();
  const take = (xs: Finding[] | undefined): Finding | undefined => {
    while (xs?.length) {
      const x = xs.pop()!;
      if (!taken.has(x)) return x;
    }
    return undefined;
  };
  for (const pool of [...pools.values()].flatMap((g) => [...g.values()])) {
    pool.all.reverse();
    for (const xs of pool.byMessage.values()) xs.reverse();
  }
  const left = told.filter((y) => {
    if (y.piece === undefined || y.piece === "") return true;
    for (const pool of pools.get(`${y.head}\u0000${y.stmt}\u0000${y.labels}`)?.values() ?? []) {
      if (!pool.could.has(y.piece)) continue;
      const x = take(pool.byMessage.get(y.out.message)) ?? take(pool.all);
      if (!x) continue;
      taken.add(x);
      return false;
    }
    return true;
  });
  return { untold: untold.filter((x) => !taken.has(x)), told: left, n: taken.size };
}

interface VertexReport {
  finding: Finding;
  clause: number | "vertices";
  vertices: readonly VertexSnap[];
}

/**
 * Does the snap at this written index remain after pairing equal coordinates?
 * Match repeated coordinates in source order. Only the displayed slots on either
 * side need this answer, so scan the paid-for lists without indexing a long ring.
 */
function unmatchedVertex(ring: readonly VertexSnap[], other: readonly VertexSnap[], index: number): boolean {
  const point = ring.find((p) => p.index === index);
  if (!point) return false;
  let copies = 0;
  for (const p of ring) {
    if (p.index > index) break;
    if (p.x === point.x && p.y === point.y) copies++;
  }
  for (const p of other) {
    if (p.x === point.x && p.y === point.y && --copies === 0) return false;
  }
  return true;
}

/** Keep only this side's new or healed reports. A detail can pair with a hidden
 *  vertex. A changed total belongs only on the side with more snapped vertices. */
function vertexDelta(side: VertexReport[], other: VertexReport[], out: Finding[]): number {
  const opposite = other[0]?.vertices ?? [];
  let same = 0;
  for (const { finding, vertices, clause } of side) {
    if (clause === "vertices") {
      if (vertices.length > opposite.length) out.push(finding);
      else if (vertices.length === opposite.length) same++;
    } else if (unmatchedVertex(vertices, opposite, clause) && !unmatchedVertex(opposite, vertices, clause)) {
      // After coordinate matches, two remaining snaps at this index still pair.
      out.push(finding);
    } else same++;
  }
  return same;
}

/**
 * What the edit broke and healed (RM2.3, the locating part of PS4.6; RM9.271). Compare the full
 * lists of snapped vertices per room with {@link vertexDelta}. Of the rest, the findings about a
 * piece of floor pair by that floor and by nothing else ({@link pairFloors}); then three passes, each over what the one before left:
 *  1. findings that say their element pair by channel, code, storey and that element (through the pairings
 *     of `keys`, so one follows its piece through a renumbering);
 *  2. on one statement, a finding that does not say which of the statement's elements it is about pairs
 *     with one about an element it could be about, and what is left with another that does not say,
 *     in both cases only one that quotes the same labels;
 *  3. with `sentTo` ({@link furnitureSentTo}; only when the storey's elements are the same, or a new finding
 *     could pass for an old one), a finding left on each side is one when both say the same and the after
 *     one is on a statement that took a piece of the before one's.
 * What is left is `broke` and `healed`. Two findings that both say their element and name different ones
 * are never one finding. `upper` is the same of the storeys above, each compared with the one of its own
 * number (RM9.575): a finding there follows its own storey's pairing.
 */
function diagnosticDelta(
  A: Side,
  B: Side,
  dropKeeps: boolean,
  keys?: FindingKeys,
  sentTo?: ReadonlyMap<ResolvedElement, readonly string[]>,
  upper?: UpperFindings,
  budget?: WhyBudget,
): ImpactReport["diagnostics"] & { floorsOmitted: "budget" | ReadonlySet<number | undefined> | undefined } {
  // A storey with no partner of its own number keeps the names, and so does the lowest when its number is not
  // the same on both sides.
  const paired = sameLowest(A, B) ? keys : undefined;
  const flat = flatBeside(A, B);
  const storeyOf = (side: Side, level: number | undefined): number | undefined => storeyIn(side, flat, level);
  const elementsOf = (side: Side, level: number | undefined): readonly ResolvedElement[] =>
    (level === undefined ? undefined : side.levels.find((l) => l.level === level)?.ir.elements) ?? side.allElements;
  const onStorey = (side: Side, level: number | undefined): readonly ResolvedElement[] =>
    flat && level === undefined ? side.ir!.elements : elementsOf(side, level);
  const siteOf = (e: ResolvedElement): string => `${e._file ?? ""}\u0000${e.span?.start ?? e.id}`;
  // Where each after-side piece of a storey is written, for the statements no pairing keyed.
  const afterSites = new Map<number | undefined, Map<string, string>>();
  const afterSite = (level: number | undefined): Map<string, string> => {
    let sites = afterSites.get(level);
    if (!sites) {
      sites = new Map();
      for (const e of onStorey(B, level)) if (!sites.has(pieceKey(e))) sites.set(pieceKey(e), siteOf(e));
      afterSites.set(level, sites);
    }
    return sites;
  };
  // The labels of a storey that both sides have: a label tells two findings apart only where it names
  // something on both sides. One the edit wrote or took away is the same finding in other words.
  const keptOf = new Map<number | undefined, ReadonlySet<string>>();
  const keptLabels = (level: number | undefined): ReadonlySet<string> => {
    let kept = keptOf.get(level);
    if (!kept) {
      const labelsOf = (side: Side): Set<string> => {
        const out = new Set<string>();
        for (const e of onStorey(side, level)) {
          const label = (e as { label?: unknown }).label;
          if (typeof label === "string" && label !== "") out.add(label);
        }
        return out;
      };
      const [a, b] = [labelsOf(A), labelsOf(B)];
      kept = new Set([...a].filter((l) => b.has(l)));
      keptOf.set(level, kept);
    }
    return kept;
  };
  /** Each element of a storey by its id, for the places a narrow walk names. */
  const byId = (side: Side): ((level: number | undefined, id: string) => ResolvedElement | undefined) => {
    const storeys = new Map<number | undefined, Map<string, ResolvedElement>>();
    return (level, id) => {
      const on = getOrPut(storeys, level, () => {
        const m = new Map<string, ResolvedElement>();
        for (const e of elementsOf(side, level)) if (!m.has(e.id)) m.set(e.id, e);
        return m;
      });
      return on.get(id);
    };
  };
  const polygons = new Map<string, { a: VertexReport[]; b: VertexReport[] }>();
  const project = (side: Side): Finding[] => {
    const locators = new Map<number | undefined, ReturnType<typeof diagnosticLocator>>();
    const could = new Map<readonly ResolvedElement[], ReadonlySet<string>>();
    const stmts = new Map<readonly ResolvedElement[], string>();
    const elementOf = byId(side);
    // A finding on a level the other side could not check is neither healed nor new.
    const other = side === A ? B : A;
    return side.diagnostics
      .filter(({ d, channel }) => {
        // Nor is a warning, where a side does not resolve: that side was not checked for it (RM9.932).
        if (!(A.ok && B.ok) && d.severity !== "error") return false;
        if (channel === "compile") return !(dropKeeps && d.code === KEEP_CODE);
        const level = storeyOf(side, d.level) ?? (flat ? lowestOf(other) : undefined);
        return level === undefined || !other.uncheckedTransfers?.get(d.code ?? "")?.has(level);
      })
      .map(({ d, channel }) => {
        const storey = storeyOf(side, d.level);
        let locate = locators.get(d.level);
        if (!locate) {
          locate = diagnosticLocator(elementsOf(side, d.level));
          locators.set(d.level, locate);
        }
        let at = locate(d, channel === "compile");
        // One statement of a component can stand on several storeys: the element is the one on the finding's
        // own, and any storey's when that has none.
        if (!at.first && d.level !== undefined) {
          let any = locators.get(undefined);
          if (!any) {
            any = diagnosticLocator(side.allElements);
            locators.set(undefined, any);
          }
          at = any(d, channel === "compile");
        }
        const follows = d.level === undefined || d.level === lowestOf(side) ? paired : undefined;
        const pieceOf = (e: ResolvedElement): string => upper?.piece.get(e) ?? follows?.piece.get(e) ?? pieceKey(e);
        const above = at.first && upper?.key.get(at.first);
        const followed = above ?? (at.first && follows?.key.get(at.first));
        let stmt = followed ?? "";
        if (at.first && at.copies && followed === undefined) {
          const known = stmts.get(at.copies);
          if (known !== undefined) stmt = known;
          else {
            // The after side's statement; a before-side statement is the one most of its elements went to.
            const sites = afterSite(storey);
            const goes = new Map<string, number>();
            if (side === A)
              for (const e of at.copies) {
                const to = sites.get(pieceOf(e));
                if (to !== undefined) goes.set(to, (goes.get(to) ?? 0) + 1);
              }
            let best: string | undefined;
            for (const [s, n] of goes) if (best === undefined || n > goes.get(best)!) best = s;
            stmt =
              side === B
                ? `at\u0000${siteOf(at.first)}`
                : best === undefined
                  ? `gone\u0000${siteOf(at.first)}`
                  : `at\u0000${best}`;
            stmts.set(at.copies, stmt);
          }
        }
        // Door and window widths pair separately from positions. For a polygon the
        // displayed vertices can change even when none of the underlying snaps do.
        const owner: SnapOwner = ownerOfSpan(d.span) ?? {};
        const { floor, snapClause, vertices } = owner;
        const pinch = pinchKeys(d, (id) => {
          const e = elementOf(d.level, id);
          // A demolished wall is no element. Its passage goes by the wall's own id.
          return e ? pieceOf(e) : id;
        });
        const kept = keptLabels(storey);
        const labels: string[] = [];
        if (kept.size > 0)
          for (const word of quotedWords([d.message, ...(d.hints ?? [])].join("\n")))
            if (kept.has(word)) labels.push(word);
        const untold = at.first && !at.element ? (at.among ?? at.copies!) : undefined;
        let pieces = untold && could.get(at.copies!);
        if (untold && !pieces) {
          // Every element of the statement: one set for all its findings, whatever instance each says.
          pieces = new Set(at.copies!.map(pieceOf));
          could.set(at.copies!, pieces);
        }
        const out: ImpactDiagnostic = {
          code: d.code ?? "",
          severity: d.severity,
          ...(at.element ? { element: nameOf(at.element).name } : {}),
          ...(at.among
            ? { among: at.among.slice(0, AMONG_MAX).map((x) => nameOf(x).name), among_count: at.among.length }
            : {}),
          message: d.message,
          ...(d.level !== undefined ? { level: d.level } : {}),
          channel,
          ...(snapClause === "exterior" || snapClause === "partition" ? { clause: snapClause } : {}),
        };
        const finding: Finding = {
          out,
          head: `${channel}\u0000${out.code}\u0000${storey ?? ""}\u0000${snapClause ?? ""}`,
          storey,
          ...(untold ? { could: pieces! } : { piece: at.element ? pieceOf(at.element) : "" }),
          stmt,
          ...(floor ? { floor } : {}),
          ...(pinch.length > 0 ? { pinch: pinch.join("\u0000") } : {}),
          to: (followed !== undefined && at.first && (above ? upper?.sentTo : sentTo)?.get(at.first)) || [],
          spoken: !!sentTo || (!!above && d.level !== undefined && upper!.same.has(d.level)),
          labels: labels.join("\u0000"),
        };
        if (vertices && (typeof snapClause === "number" || snapClause === "vertices")) {
          const room = at.element ? finding.piece : owner.id;
          const key = `${channel}\u0000${storey ?? ""}\u0000${room}`;
          const pair = getOrPut(polygons, key, () => ({ a: [], b: [] }));
          (side === A ? pair.a : pair.b).push({ finding, clause: snapClause, vertices });
          return undefined;
        }
        return finding;
      })
      .filter((x) => x !== undefined);
  };
  // The findings with the fewest statements to go to are matched first. The sort is stable.
  const all = { a: project(A).sort((p, q) => p.to.length - q.to.length), b: project(B) };
  const lostVertices: Finding[] = [];
  const newVertices: Finding[] = [];
  let sameVertices = 0;
  for (const { a, b } of polygons.values()) {
    // Count unchanged public reports once, even when one side lists a previously hidden snap.
    sameVertices += Math.min(vertexDelta(a, b, lostVertices), vertexDelta(b, a, newVertices));
  }
  const floors = pairFloors(all.a, all.b);
  const zero = floors ?? { ...all, n: 0 };
  const isFloor = (x: Finding): boolean => x.floor !== undefined;
  // A narrow door or passage is one finding for every room behind it. The edit can change which of them has it.
  const byPlace = (x: Finding): string | undefined => (x.pinch === undefined ? undefined : `${x.head}\u0000${x.pinch}`);
  const own = pairFindings(
    zero.a.filter((x) => !isFloor(x)),
    zero.b.filter((x) => !isFloor(x)),
    (x) => (x.pinch === undefined ? undefined : `${byPlace(x)}\u0000${x.piece}`),
    false,
  );
  const narrowed = pairFindings(own.a, own.b, byPlace, false);
  const one = pairFindings(
    narrowed.a,
    narrowed.b,
    (x) => (x.piece === undefined ? undefined : `${x.head}\u0000${x.piece}`),
    false,
  );
  // A finding that says its element is the better witness: it is paired before two that say none.
  const two = pairUntold(one.a, one.b);
  const three = pairUntold(two.told, two.untold);
  const four = pairFindings(
    three.told,
    three.untold,
    (x) => (x.could ? `${x.head}\u0000${x.stmt}\u0000${x.labels}` : undefined),
    true,
  );
  let unchanged = zero.n + one.n + two.n + three.n + four.n + own.n + narrowed.n;
  const broke = four.b;
  const says = (x: Finding): string => `${x.head}\u0000${x.out.message}`;
  const speaks = !!sentTo || !!upper?.same.size;
  // The new findings by what they say, then by the statement they are on.
  const open = new Map<string, Map<string, Finding[]>>();
  for (const x of speaks ? broke : []) {
    const on = getOrPut(open, says(x), () => new Map<string, Finding[]>());
    getOrPut(on, x.stmt, () => []).push(x);
  }
  const matched = new Set<Finding>();
  // The new findings a statement's list leads to, by what they say, the last in the list first. Only those
  // are read, or the list where it is shorter: a list is not gone through for a finding nothing answers.
  const places = new Map<readonly string[], Map<string, number>>();
  const leads = new Map<readonly string[], Map<string, Finding[][]>>();
  const leadsOf = (x: Finding): Finding[][] => {
    const on = open.get(says(x));
    if (!on) return [];
    return getOrPut(
      getOrPut(leads, x.to, () => new Map<string, Finding[][]>()),
      says(x),
      () => {
        if (x.to.length <= on.size) return x.to.flatMap((at) => (on.has(at) ? [on.get(at)!] : [])).reverse();
        const place = getOrPut(places, x.to, () => new Map(x.to.map((at, i) => [at, i])));
        return [...on]
          .filter(([at]) => place.has(at))
          .sort(([p], [q]) => place.get(q)! - place.get(p)!)
          .map(([, xs]) => xs);
      },
    );
  };
  const healed = four.a.filter((x) => {
    if (x.to.length < 2) return true; // its one statement is its key
    const left = leadsOf(x);
    while (left.at(-1)?.length === 0) left.pop();
    const same = left.at(-1)?.pop();
    if (!same) return true;
    matched.add(same);
    unchanged++;
    return false;
  });
  const sorted = (xs: Finding[]): ImpactDiagnostic[] =>
    xs
      .map((x) => x.out)
      .sort(
        (p, q) =>
          cmp(p.element ?? p.among?.[0] ?? "", q.element ?? q.among?.[0] ?? "") ||
          cmp(p.code, q.code) ||
          (p.level ?? 0) - (q.level ?? 0) ||
          cmp(p.message, q.message),
      )
      // The names `among` lists are the author's, up to four where `element` is one: they stand in the JSON
      // and in the summary, and are paid for as a row's texts are ({@link pays}).
      .map((d) => {
        if (!d.among || !budget) return d;
        const chars = d.among.reduce((n, name) => n + name.length, 0);
        return pays(budget, chars, 2) ? d : { ...d, among: [], among_omitted: "budget" as const };
      });
  // What is left of the after side is new; the errors among the rest are why neither side resolves.
  const gone = floors?.a.filter(isFloor) ?? [];
  const came = floors?.b.filter(isFloor) ?? [];
  const fresh = new Set(broke);
  const kept = sorted(all.b.filter((x) => x.out.severity === "error" && (!fresh.has(x) || matched.has(x))));
  return {
    floorsOmitted: !floors ? "budget" : floors.unread.size ? floors.unread : undefined,
    broke: sorted([...broke.filter((x) => !matched.has(x)), ...came, ...newVertices]),
    healed: sorted([...healed, ...gone, ...lostVertices]),
    unchanged_count: unchanged + sameVertices,
    ...(kept.length > 0 ? { unchanged_errors: kept } : {}),
  };
}

// ---------------------------------------------------------------------------------------
// Keeps (PS4.3 design §6, R15)

/** What a keep reads of an element, and nothing else: a wall's points, arcs, closure and
 *  thickness; a room's corner, size, polygon or circle; any other element's position, size and
 *  width. A door sliding along a wall is not a change of the wall a keep names, nor is a relabel. */
function keepReads(e: ResolvedElement): string {
  const r = e as unknown as Record<string, unknown>;
  const pick = (ks: readonly string[]): Record<string, unknown> => {
    const out: Record<string, unknown> = {};
    for (const k of ks) if (r[k] !== undefined) out[k] = r[k];
    // Even an unrelated keep can index a plugin point on an upper storey.
    if (isPluginElement(e)) reservePluginValue(out);
    return out;
  };
  if (e.kind === "wall" || "points" in r) {
    const fields = pick(["points", "arcs", "closed", "thickness"]);
    if (e.kind === "wall") fields.closed = hasClosingSegment(e);
    return keyOf(fields);
  }
  if (r.kind === "room") return keyOf(pick(["at", "size", "poly", "circle"]));
  return keyOf(pick(["at", "size", "width"]));
}

/** What each element of one storey is, as a keep reads it (a wall from `ir.walls`). */
function storeyFacts(ir: ResolvedPlan): Map<string, string> {
  const out = new Map<string, string>();
  for (const e of ir.elements as ResolvedElement[]) {
    if (e.kind === "walls" || e.kind === "wall" || out.has(e.id)) continue;
    out.set(e.id, keepReads(e));
  }
  for (const w of ir.walls) if (!out.has(w.id)) out.set(w.id, keepReads(w));
  return out;
}

/** One side's view of its keeps' targets: per storey (`""` for a single-storey plan, and for the lowest storey
 *  beside one: {@link storeyIn}), what a keep reads of each element, built once per storey on first use. */
function targetReader(side: Side, flat: boolean): (level: number | undefined, id: string) => string | undefined {
  const byLevel = new Map<string, Map<string, string>>();
  return (level, id) => {
    const k = level === undefined ? "" : String(level);
    let m = byLevel.get(k);
    if (!m) {
      const ir =
        level === undefined
          ? flat || side.levels.length === 0
            ? side.ir
            : null
          : side.levels.find((l) => l.level === level)?.ir;
      m = ir ? storeyFacts(ir) : new Map();
      byLevel.set(k, m);
    }
    return m.get(id);
  };
}

/** A single requirement in the same units as the residual. Multi-side setbacks have one per side. */
function keepLimit(r: KeepResult | undefined): number | undefined {
  if (r?.ratio) return ratioNumber(r.ratio.limit);
  if (r?.sides?.length === 1) return mmNumber(r.sides[0]!.requiredH);
  return r?.value;
}

function limitChange(before: number | undefined, after: number | undefined): Pick<KeepImpact, "limit_mm"> {
  return before !== undefined && after !== undefined && before !== after ? { limit_mm: { before, after } } : {};
}

/**
 * The `keeps` section: match by storey, instance and text, classify, and name the
 * targets that changed. Linear in the keeps and their targets, plus one pass over each storey's
 * elements the first time a keep on it is read.
 *
 * A change to or from hard must never let a `W_KEEP_VIOLATED` appear or vanish unreported.
 * Show both grades even when the residual stands still. Only a keep that now holds can
 * heal. A limit change alone is enough to report a held or still-broken keep.
 */
function keepDelta(A: Side, B: Side, budget: WhyBudget): ImpactKeeps {
  type Entry = { base: string; n: number; r: KeepResult; limit: number | string | undefined; match?: Entry };
  const flat = flatBeside(A, B);
  const keyed = (side: Side): Entry[] => {
    const seen = new Map<string, number>();
    return (side.keeps ?? []).map((r) => {
      const base = `${storeyIn(side, flat, r.level) ?? ""}\u0000${r.instance ?? ""}\u0000${r.keep}`;
      const n = seen.get(base) ?? 0;
      seen.set(base, n + 1);
      // Equal text fixes the form and the order of the (at most three) written setback sides.
      const limit = r.sides?.map((s) => s.requiredH).join(",") ?? r.ratio?.limit ?? r.value;
      return { base, n, r, limit };
    });
  };
  const a = keyed(A);
  const b = keyed(B);
  // Reserve equal limits before pairing the rest. Push backwards so pop takes the earliest
  // unused occurrence, including when a loop repeats the same value many times.
  const pairBy = (key: (x: Entry) => string) => {
    const spare = new Map<string, Entry[]>();
    for (let i = a.length - 1; i >= 0; i--) {
      const x = a[i]!;
      if (!x.match) getOrPut(spare, key(x), () => []).push(x);
    }
    for (const x of b) {
      if (x.match) continue;
      const y = spare.get(key(x))?.pop();
      if (y) {
        x.match = y;
        y.match = x;
      }
    }
  };
  pairBy((x) => `${x.base}\u0000${x.limit}`);
  pairBy((x) => x.base);
  const readA = targetReader(A, flat);
  const readB = targetReader(B, flat);
  /** The targets of `r` whose element differs between the sides, on the storeys it reads. */
  const changedOf = (r: KeepResult): string[] => {
    const out: string[] = [];
    // A keep of either side: on the levelled one, the lowest storey is the other plan.
    const low = lowestOf(A) ?? lowestOf(B);
    const levels = (r.levels ?? [r.level]).map((lv) => (flat && lv === low ? undefined : lv));
    for (const ref of keepRefsOf(r.node)) {
      const name = ref.t === "axis" ? `axis ${ref.label}` : planIdOf(r, ref.t === "room" ? ref.room : ref.id);
      if (out.includes(name)) continue;
      const moved =
        ref.t === "axis"
          ? A.axes.get(ref.label) !== B.axes.get(ref.label)
          : levels.some((lv) => readA(lv, name) !== readB(lv, name));
      if (moved) out.push(name);
    }
    return out;
  };
  const row = (
    x: Entry,
    grade: KeepImpact["grade"],
    residual: KeepImpact["residual_mm"],
    p?: KeepResult,
    q?: KeepResult,
  ): KeepImpact => {
    const { r } = x;
    // What a site keep could not read, on each side (`p` before, `q` after).
    const pair = <T>(a: T | undefined, b: T | undefined): { before?: T; after?: T } | undefined =>
      a === undefined && b === undefined
        ? undefined
        : { ...(a !== undefined ? { before: a } : {}), ...(b !== undefined ? { after: b } : {}) };
    const unknown = pair(p?.unknown, q?.unknown);
    const omitted = pair(p?.omitted, q?.omitted);
    const outside = pair(p?.outsideLot, q?.outsideLot);
    const sideNames = [...new Set([...(p?.sides ?? []), ...(q?.sides ?? [])].map((s) => s.side))];
    const mm = (h: number | undefined): number | undefined => (h === undefined ? undefined : mmNumber(h));
    const span = r.node.span;
    const changed = changedOf(r);
    const fits = pays(
      budget,
      changed.reduce((n, s) => n + s.length, 0),
      2,
    );
    return {
      keep: r.keep,
      grade,
      ...(r.level !== undefined ? { level: r.level } : {}),
      occurrence: x.n + 1,
      ...(r.instance !== undefined ? { instance: r.instance } : {}),
      residual_mm: residual,
      ...limitChange(keepLimit(p), keepLimit(q)),
      ...(r.ratio ? { unit: "ratio" as const } : {}),
      ...(unknown ? { unknown } : {}),
      ...(omitted ? { omitted } : {}),
      ...(outside ? { outside_lot: outside } : {}),
      ...(sideNames.length > 0
        ? {
            sides: sideNames.map((side) => {
              const a = p?.sides?.find((s) => s.side === side);
              const b = q?.sides?.find((s) => s.side === side);
              return {
                side,
                residual_mm: pair(mm(a?.h), mm(b?.h)) ?? {},
                ...(sideNames.length > 1 ? limitChange(mm(a?.requiredH), mm(b?.requiredH)) : {}),
              };
            }),
          }
        : {}),
      ...(r.at ? { at: r.at } : {}),
      changed: fits ? changed : [],
      ...(fits ? {} : { changed_omitted: "budget" as const }),
      ...(span ? { span: [span.start, span.end] as [number, number] } : {}),
    };
  };
  const out: ImpactKeeps = { broke: [], held: [], healed: [], added: [], removed: [], unchanged_count: 0 };
  for (const x of b) {
    const { match, r } = x;
    if (!match) {
      out.added.push(row(x, r.grade, residualOf(undefined, r), undefined, r));
      continue;
    }
    const p = match.r;
    const residual = residualOf(p, r);
    // Limits and measurements can move together, leaving every residual unchanged.
    const moved = match.limit !== x.limit || p.h !== r.h || siteState(p) !== siteState(r);
    const flipped = p.grade !== r.grade;
    const grade: KeepImpact["grade"] = flipped ? { before: p.grade, after: r.grade } : r.grade;
    const hardFlip = flipped && (p.grade === "hard" || r.grade === "hard");
    if (!r.holds && (p.holds || moved || hardFlip)) out.broke.push(row(x, grade, residual, p, r));
    else if (r.holds && !p.holds) out.healed.push(row(x, grade, residual, p, r));
    else if (r.holds && p.holds) {
      const k = row(x, grade, residual, p, r);
      if (flipped || k.changed.length > 0 || k.changed_omitted || moved) out.held.push(k);
      else out.unchanged_count++;
    } else out.unchanged_count++;
  }
  for (const x of a) if (!x.match) out.removed.push(row(x, x.r.grade, residualOf(x.r, undefined), x.r, undefined));
  return out;
}

/** A keep's residual on each side it has one: none where a site keep measured nothing. */
function residualOf(p: KeepResult | undefined, r: KeepResult | undefined): KeepImpact["residual_mm"] {
  return {
    ...(p && !p.unmeasured ? { before: keepResidualNumber(p) } : {}),
    ...(r && !r.unmeasured ? { after: keepResidualNumber(r) } : {}),
  };
}

/** What a site keep read beyond its one reported residual: every side's, and what it could not read. */
const siteState = (r: KeepResult): string =>
  r.sides || r.unknown || r.omitted || r.outsideLot || r.unmeasured
    ? JSON.stringify([r.sides?.map((s) => s.h ?? null), r.unknown, r.omitted, r.outsideLot, r.unmeasured])
    : "";

/** `keep <text> (<grade>[, level n][, occurrence n > 1]): residual <before> → <after> mm[ at
 *  <target>[, level n, <edge> edge]][; limit <before> → <after> mm]`. */
function keepLine(k: KeepImpact, named: string): string {
  const ratio = k.unit === "ratio";
  const mm = (v: number | undefined): string => (ratio ? fmt6(v ?? 0) : fmtHalfLattice(Math.round((v ?? 0) * 2000)));
  const unit = ratio ? "" : " mm";
  // A requirement can be finer than the residual lattice. Keep the two evaluated numbers distinct.
  const limit = (v: KeepImpact["limit_mm"], prefix = ""): string =>
    v ? `; ${prefix}limit ${plainDigits(v.before)} → ${plainDigits(v.after)}${unit}` : "";
  const where = k.at
    ? ` at ${k.at.target}${k.at.level !== undefined ? `, level ${k.at.level}` : ""}${k.at.edge !== undefined ? `, ${k.at.edge} edge` : ""}`
    : "";
  // A site keep that measured nothing on a side says so, with why, where a number would stand.
  const not = (why: string[] | undefined): string => `not measured${why ? ` (${why.join(", ")})` : ""}`;
  const partly = (why: string[] | undefined): string => (why ? ` (not all measured: ${why.join(", ")})` : "");
  const side = (v: number | undefined, why: string[] | undefined): string =>
    v === undefined ? not(why) : `${mm(v)}${unit}${partly(why)}`;
  const has = (w: "before" | "after"): boolean =>
    k.residual_mm[w] !== undefined || k.unknown?.[w] !== undefined || k.outside_lot?.[w] !== undefined;
  // Both sides measured in full: the one line every keep has always had.
  const plain = k.residual_mm.before !== undefined && k.residual_mm.after !== undefined && !k.unknown;
  const outsideNote = k.outside_lot?.after ? "; part of a building stands outside the lot" : "";
  // A setback can change a requirement on any side, even one that has no measured residual.
  const others = (k.sides ?? [])
    .map((x) => {
      const extra =
        x.side !== k.at?.target &&
        x.residual_mm.before !== undefined &&
        x.residual_mm.after !== undefined &&
        x.residual_mm.before !== x.residual_mm.after
          ? `; ${x.side} ${mm(x.residual_mm.before)} → ${mm(x.residual_mm.after)}${unit}`
          : "";
      return extra + limit(x.limit_mm, `${x.side} `);
    })
    .join("");
  const residual = `${
    !has("before")
      ? `added, residual ${side(k.residual_mm.after, k.unknown?.after)}`
      : !has("after")
        ? `removed, residual was ${side(k.residual_mm.before, k.unknown?.before)}`
        : plain
          ? `residual ${mm(k.residual_mm.before)} → ${mm(k.residual_mm.after)}${unit}`
          : `residual ${side(k.residual_mm.before, k.unknown?.before)} → ${side(k.residual_mm.after, k.unknown?.after)}`
  }`;
  const grade = typeof k.grade === "string" ? k.grade : `${k.grade.before} → ${k.grade.after}`;
  const level = k.level !== undefined ? `, level ${k.level}` : "";
  const occurrence = k.occurrence > 1 ? `, occurrence ${k.occurrence}` : "";
  const instance = k.instance !== undefined ? `, in ${k.instance}` : "";
  return `  keep ${named} (${grade}${level}${instance}${occurrence}): ${residual}${where}${limit(k.limit_mm)}${others}${outsideNote}`;
}

// ---------------------------------------------------------------------------------------
// Human lines

const VIA_WORD: Record<ImpactStep["via"], string> = {
  on: "on",
  host: "host",
  axis: "at",
  param: "reads",
  joins: "joins",
  contact: "on",
};
const stepPhrase = (s: ImpactStep): string => `${VIA_WORD[s.via]} ${s.name} (${s.change})`;
/**
 * One held row as one line: `stayed at x 4000 while a.right / b.left moved to x 4500 (500 mm)`,
 * one clause per moved line (the contact steps that share the line the element stayed on and
 * the line the edges went to, their edges joined by ` / ` in step order; clauses joined by
 * ` and `), then `; what it depends on changed: …` for the other steps, or `stayed; what it
 * depends on changed: …` alone when it has no contact.
 */
function heldPhrase(h: ImpactHeld): string {
  const groups = new Map<string, { c: ImpactContact; names: string[] }>();
  const deps: ImpactStep[] = [];
  for (const s of h.because) {
    if (!s.contact) {
      deps.push(s);
      continue;
    }
    const k = `${s.contact.axis} ${s.contact.stayed_mm} ${s.contact.moved_to_mm}`;
    const g = groups.get(k);
    if (g) g.names.push(s.name);
    else groups.set(k, { c: s.contact, names: [s.name] });
  }
  const clauses = [...groups.values()].map(
    ({ c, names }) =>
      `at ${c.axis} ${c.stayed_mm} while ${names.join(" / ")} moved to ${c.axis} ${c.moved_to_mm} (${c.gap_mm} mm)`,
  );
  if (h.because_omitted) return "stayed; what it depends on changed (not listed: step budget exhausted)";
  const tail = deps.length > 0 ? `; what it depends on changed: ${deps.map(stepPhrase).join(", ")}` : "";
  return `stayed${clauses.length > 0 ? ` ${clauses.join(" and ")}` : ""}${tail}`;
}

/** ` on one of a_1, a_2 (2 elements of one repeated statement; which one is not recorded)`, or nothing. */
function amongPhrase(d: ImpactDiagnostic): string {
  if (!d.among || d.among_count === undefined) return "";
  if (d.among_omitted) return ` on one of ${d.among_count} elements of one repeated statement ${NOT_LISTED}`;
  const more = d.among_count - d.among.length;
  return ` on one of ${d.among.join(", ")}${more > 0 ? ` and ${more} more` : ""} (${d.among_count} elements of one repeated statement; which one is not recorded)`;
}

/** `room a`, or a derived element's phrase alone (it already says what it is). */
const who = (x: { kind: string; derived?: true }, name: string): string => (x.derived ? name : `${x.kind} ${name}`);

/** The reasons the text says in words. */
const UNKNOWN_WORD: Partial<Record<ImpactUnknown["reason"], string>> = {
  budget: "not listed (step budget exhausted)",
};

/** The `net_areas` of one storey as lines, in the words `impact` and `diff` share. */
export function netAreaLines(
  rooms: readonly ImpactNetArea[] | undefined,
  where = "",
  named = (name: string): string => name,
): string[] {
  if (!rooms) return [];
  const row = ({ name, net_area_m2: { before, after, delta } }: ImpactNetArea): string =>
    `  room ${named(name)} ${before} m² → ${after} m² (${delta > 0 ? "+" : ""}${delta} m²)`;
  return [`Net area changed${where}, outline the same (${rooms.length}):`, ...rooms.map(row)];
}

function summaryOf(
  r: ImpactReport,
  budget: WhyBudget,
  roofs?: RoofDiff,
  floorsOmitted?: "budget" | ReadonlySet<number | undefined>,
): string[] {
  const out: string[] = [];
  /** A row's own name, which the row's JSON has already: the copy here is paid for (RM9.513). */
  const own = (name: string): string => (pays(budget, name.length, 1) ? name : NOT_LISTED);
  if (!r.ok)
    out.push(
      "Not compared: a side does not resolve; its errors are under Broke (or unchanged, when both sides have them)",
      "Warnings not compared on either side: only errors are listed below",
    );
  const head = (title: string, n: number): void => {
    out.push(`${title} (${n})${n === 0 ? ": none" : ":"}`);
  };
  if (r.lets.length > 0) {
    head("Lets", r.lets.length);
    for (const l of r.lets) out.push(`  ${l.name}: ${letChangePhrase(l)}`);
  }
  const omitted = r.coverage.elements.reason === "budget";
  if (omitted)
    out.push(
      budget.untraced
        ? "Lets and elements not compared (what bound their names was not read whole: comparison budget exhausted)"
        : "Elements not compared (plugin value exceeds comparison budget)",
    );
  else head("Changed", r.changed.length);
  const changed = (c: ImpactChange): void => {
    out.push(`  ${who(c, own(c.name))} ${c.detail}`);
    if (c.why_omitted) {
      out.push("    why: not listed (step budget exhausted)");
      return;
    }
    const left = c.omitted;
    const chain = [
      ...c.why.map(stepPhrase),
      ...(left && left.steps > 1 ? [`${left.steps - 1} more step${left.steps === 2 ? "" : "s"}`] : []),
      ...(left ? [stepPhrase(left.last)] : []),
    ].join(" ← ");
    const replacement = budget.replacements.get(c);
    const end =
      c.root === "edited"
        ? replacement === "root"
          ? "the written wall was replaced by walls from rooms"
          : `${c.why.length === 0 ? "its own statement" : "that statement"} was edited`
        : c.root === "unexplained"
          ? c.unread && !budget.unlisted.has(c)
            ? "no recorded dependency reaches a change, but some of what it could follow was not listed (step budget exhausted)"
            : c.unread
              ? `${c.why.length === 0 ? "its" : "that element's"} dependencies were not listed (step budget exhausted)`
              : "no recorded dependency reaches a change"
          : "";
    const thickness =
      replacement === "thickness" ? "the thickness changed when the written wall was replaced by walls from rooms" : "";
    out.push(
      `    why: ${[chain, end, thickness].filter((x) => x !== "").join("; ")}${c.truncated ? " (truncated)" : ""}`,
    );
  };
  r.changed.forEach(changed);
  const others = r.other_storeys ?? [];
  for (const s of others) {
    head(`Changed on level ${s.level}`, s.changed.length);
    s.changed.forEach(changed);
  }
  const rows = [r, ...others].flatMap((s) => s.changed);
  const numbered = numberedNote(rows);
  if (numbered) out.push(`  ${numbered}`);
  if (rows.some((c) => c.why.length === WHY_SHORT_STEPS && c.omitted))
    out.push(
      `  (long why chains list ${WHY_SHORT_STEPS} steps and the last: together they pass ${MAX_WHY_STEPS} steps; the row of the last element listed before the gap goes on)`,
    );
  // The rows `changed` does not carry: every storey but the lowest, or all of them when the two
  // lowest storeys were not compared with each other.
  const other = <T extends RoofChange | RoofWindowChange>(rows: readonly T[] | undefined): T[] =>
    (rows ?? []).filter((x) => omitted || !roofs?.lowest?.rows.has(x));
  const above = [
    ...other(r.roofs).map((x) => `  ${roofName("roof", x)} ${roofDetail(x, roofs!)}`),
    ...other(r.roof_windows).map((x) => `  ${roofName("roof window", x)} ${roofWindowDetail(x, roofs)}`),
  ];
  if (above.length > 0) {
    head(omitted ? "Roofs" : "Roofs on other storeys", above.length);
    pushAll(out, above);
  }
  if (r.roofs_omitted) out.push("Roofs and roof windows not compared (comparison budget exhausted)");
  pushAll(out, coverageLines(r.coverage));
  if (!omitted) head("Held", r.held.length);
  const held = (s: Pick<ImpactReport, "held" | "contacts_truncated" | "contacts_omitted">): void => {
    for (const h of s.held) out.push(`  ${who(h, own(h.name))} ${heldPhrase(h)}`);
    if (s.contacts_truncated)
      out.push("  (contacts truncated on the before side: too many room edges; held may be incomplete)");
    if (s.contacts_omitted)
      out.push(
        "  (contacts of some walls or furniture not read on the before side: step budget exhausted; held may be incomplete)",
      );
  };
  const unknown = (title: string, us: readonly ImpactUnknown[] | undefined): void => {
    if (!us) return;
    head(title, us.length);
    for (const u of us)
      out.push(
        `  ${u.id} (${u.kind}, ${u.side}): ${UNKNOWN_WORD[u.reason] ?? u.reason}, so what it depends on is unknown`,
      );
  };
  held(r);
  for (const s of others) {
    if (s.held.length === 0 && !s.contacts_truncated && !s.contacts_omitted) continue;
    head(`Held on level ${s.level}`, s.held.length);
    held(s);
  }
  pushAll(out, netAreaLines(r.net_areas, "", own));
  for (const s of others) pushAll(out, netAreaLines(s.net_areas, ` on level ${s.level}`, own));
  unknown("Unknown dependencies", r.unknown);
  for (const s of others) unknown(`Unknown dependencies on level ${s.level}`, s.unknown);
  const ids = r.id_deltas;
  if (ids) {
    if (!Array.isArray(ids)) out.push("Automatic ids undecided (comparison budget exhausted)");
    else {
      head("Automatic ids", ids.length);
      for (const d of ids) {
        const where = d.level === null ? "" : `level ${d.level} `;
        const to =
          d.status === "matched"
            ? d.after
            : d.status === "removed"
              ? "removed"
              : `undecided (${typeof d.candidates === "number" ? `same candidates as ${ids[d.candidates]!.before}` : d.candidates.join(", ") || "scope not compared"})`;
        out.push(`  ${where}${d.kind} ${d.before} → ${to}${d.reused ? " (old id reused)" : ""}`);
      }
    }
  }
  const diag = (title: string, ds: ImpactDiagnostic[]): void => {
    head(title, ds.length);
    for (const d of ds)
      out.push(
        `  ${d.code}${d.element !== undefined ? ` on ${d.element}` : amongPhrase(d)}${d.level !== undefined ? ` (level ${d.level})` : ""}: ${d.message}`,
      );
  };
  if (floorsOmitted === "budget") out.push("Unassigned floors not compared (comparison budget exhausted)");
  else if (floorsOmitted) {
    const level = floorsOmitted.values().next().value;
    const where =
      floorsOmitted.size > 1 ? ` on ${floorsOmitted.size} storeys` : level === undefined ? "" : ` on level ${level}`;
    out.push(`Unassigned floors not compared${where} (could not trace the empty floor)`);
  }
  const withheld = r.coverage.diagnostics.not_read?.filter((code) => code !== "W_FLOOR_UNASSIGNED");
  if (withheld?.length)
    out.push(`Transfer search incomplete. Diagnostics not compared on affected levels: ${withheld.join(", ")}`);
  diag("Broke", r.diagnostics.broke);
  diag("Healed", r.diagnostics.healed);
  out.push(`Unchanged diagnostics: ${r.diagnostics.unchanged_count}`);
  if (r.diagnostics.unchanged_errors) diag("Errors both sides have", r.diagnostics.unchanged_errors);
  if (r.keeps) {
    const keeps = (title: string, ks: KeepImpact[], always: boolean): void => {
      if (!always && ks.length === 0) return;
      head(title, ks.length);
      for (const k of ks) {
        out.push(keepLine(k, own(k.keep)));
        if (k.changed_omitted) out.push(`    changed: ${NOT_LISTED}`);
        if (k.changed.length > 0) out.push(`    changed: ${k.changed.join(", ")}`);
      }
    };
    keeps("Keeps broke", r.keeps.broke, true);
    keeps("Keeps held", r.keeps.held, true);
    keeps("Keeps healed", r.keeps.healed, true);
    keeps("Keeps added", r.keeps.added, false);
    keeps("Keeps removed", r.keeps.removed, false);
  }
  if (r.lock) {
    const l = r.lock;
    const unchecked = omitted ? "not checked, elements not compared" : "not checked, a side does not resolve";
    out.push(
      `Locked (${l.locked.length}): ${!l.checked ? unchecked : l.ok ? "none changed" : `${l.violations.length} changed, ${l.refused.length} refused`}`,
    );
    if (l.lowest_only)
      out.push(`  Checked only on the lowest storey (also present above): ${l.lowest_only.join(", ")}`);
    for (const v of l.violations) out.push(`  ${v.code}: ${v.message}`);
    for (const f of l.refused) out.push(`  ${f.code}: ${f.message} ${f.hint}`);
  }
  return out;
}

// ---------------------------------------------------------------------------------------
// `--set NAME=value`

/** The result of {@link applyLetOverride}. */
export type LetOverride =
  { ok: true; source: string; name: string; before: string; after: string } | { ok: false; diagnostics: Diagnostic[] };

/**
 * `--set NAME=value`: the source with the expression of the root plan's top-level
 * `let NAME = <expr>` replaced by `value`, a numeric literal written as the language writes
 * one (`4500`, `4.5m`, `-200`, `45cm`). Refuses with `E_SET_OVERRIDE` when NAME is not exactly
 * one top-level `let` (absent, only inside a block or component, a value-function, declared
 * twice, or reassigned), or when `value` is not a numeric literal. Nothing else in the text
 * moves. A source that does not parse returns its parse errors. Pure; linear in the source.
 */
export function applyLetOverride(source: string, name: string, value: string): LetOverride {
  const refuse = (message: string, hints: string[] = [], span?: LetNode["span"]): LetOverride => ({
    ok: false,
    diagnostics: [{ severity: "error", code: "E_SET_OVERRIDE", message, ...(span ? { span } : {}), hints }],
  });
  const lexed = lex(value.trim());
  const toks = lexed.tokens.filter((t) => t.type !== "eof");
  const literal =
    lexed.errors.length === 0 &&
    ((toks.length === 1 && toks[0]!.type === "number") ||
      (toks.length === 2 && toks[0]!.type === "minus" && toks[1]!.type === "number"));
  if (!literal)
    return refuse(`\`--set ${name}=${value}\`: the value is not a numeric literal`, [
      "Give one number as the language writes it: 4500, 4.5m, 45cm or -200. A bare number is millimetres (a plan's units are always mm).",
    ]);
  const { plan, diagnostics } = parseForOverride(source);
  if (!plan) return { ok: false, diagnostics: diagnostics.filter((d) => d.severity === "error") };
  const top = plan.body.filter((s): s is LetNode => s.kind === "let" && s.name === name);
  const assigned = plan.body.some((s) => s.kind === "assign" && s.name === name);
  const lets = [...new Set(plan.body.filter((s) => s.kind === "let").map((s) => (s as LetNode).name))].sort(cmp);
  if (top.length === 0) {
    const hint = closest(name, lets);
    return refuse(`\`--set ${name}=…\`: "${name}" is not a top-level \`let\` of this plan`, [
      ...(hint ? [`Did you mean "${hint}"?`] : []),
      lets.length > 0
        ? `The top-level lets are: ${lets.join(", ")}.`
        : "This plan has no top-level `let`; compare two files with `--against old.arch` instead.",
    ]);
  }
  const s = top[0]!;
  if (top.length > 1 || assigned)
    return refuse(
      `\`--set ${name}=…\`: "${name}" is ${assigned ? "reassigned" : "declared more than once"} at the top level, so one value cannot stand for it`,
      ["Bind one `let` per name, or compare two files with `--against old.arch`."],
      s.span,
    );
  if (s.value.t === "fnlit")
    return refuse(`\`--set ${name}=…\`: "${name}" is a value-function, not a number`, [], s.span);
  const span = s.span!;
  const text = source.slice(span.start, span.end);
  const eq = text.indexOf("=");
  const lead = text.slice(eq + 1).length - text.slice(eq + 1).trimStart().length;
  const start = span.start + eq + 1 + lead;
  const v = value.trim();
  return {
    ok: true,
    source: `${source.slice(0, start)}${v}${source.slice(span.end)}`,
    name,
    before: source.slice(start, span.end),
    after: v,
  };
}

/** The parse the override reads: the memoised parse, read and never mutated. */
function parseForOverride(source: string): { plan: PlanNode | null; diagnostics: Diagnostic[] } {
  const out = parse(source);
  const failed = out.diagnostics.some((d) => d.severity === "error");
  return { plan: failed ? null : (out.plan ?? null), diagnostics: out.diagnostics };
}
