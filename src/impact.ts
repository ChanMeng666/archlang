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
 * - **changed**: every element that changed between the sides (rooms, openings and walls as
 *   `diffPlans` classifies them; other kinds, and a door that slid along an unchanged wall,
 *   from their resolved position), each with `why`: the dependency chain from it back to a
 *   root that itself changed. The chain follows `on`, `hostWallId` (`host`), `axes` and
 *   `params`: a bound name (a `let` anywhere, a `for` variable, a component parameter) whose
 *   binding changed or reads a changed one, plus the names the element's `place … at (x, y)`
 *   and arguments read. One more edge, `joins`, is followed for a re-hosted opening only: the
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
 *   relabel never makes a dependant held. One more edge counts here and only here, `contact`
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
 * - **diagnostics**: `broke` (on the after side only) and `healed` (on the before side only),
 *   matched as a multiset keyed by code, element and storey, and `unchanged_count`. The
 *   element is the one whose statement contains the diagnostic's span (its byte offsets move
 *   when `--set` changes the length of a value, so spans themselves never key); for furniture
 *   with no written id it is the statement, followed through {@link alignFurniture}. A side that
 *   does not resolve has no elements, so its diagnostics carry no element.
 *
 * **Naming.** An element is named by its id as `describe()` prints it. A wall `walls from
 * rooms` derived has no id an author can type, so it is named by its room phrase exactly as
 * `diffPlans` names it (`the partition between "a" and "b"`), an `open between` opening by
 * its clause (`opening between a and b`) and the statement itself as `walls from rooms`;
 * internal names (`a|b`, `exterior`, `a|b:open`) never leave this module.
 *
 * - **keeps** (ADR 0033; PS4.3 design §6, R15), present only when either side declares a
 *   `keep`: each keep matched across the sides by (storey, its text as `arch fmt` prints it,
 *   occurrence index), span-blind, so a `for` loop's repeats are told apart by order and a
 *   `--set` never re-keys one. `broke`: broken after, and held before or its residual moved;
 *   `healed`: held after, broken before; `held`: held on both sides while a target it names
 *   changed or its residual moved (a `min clear` margin); a keep on one side only is `added` or
 *   `removed` with the one residual it has; everything else counts in `unchanged_count`. A
 *   target's change is read on the keep's own storey (every storey, unlike `changed[]` and
 *   `held[]` below, which compare the lowest storey's elements until PS4.6): its resolved
 *   element, label aside, differs between the sides; a `stacked` keep reads every level it lists.
 *
 * **`W_KEEP_VIOLATED` is reported once, under `keeps`.** `compile()` raises it for a broken
 * hard keep, so it arrives in {@link sideDiagnostics}' `compile` channel; when both sides
 * resolve, the code is dropped there before matching, so `diagnostics.broke`/`healed`/
 * `unchanged_count` never count it and the keep row (with its residual) is the one report. When
 * a side does not resolve nothing is compared: the code stays a diagnostic and no `keeps`
 * section is built.
 *
 * **unknown** (AF27), present only when both sides resolve and either has one: the elements of
 * the lowest storey whose dependencies nothing proves (`depends.unknown`: a plugin's element
 * with no `ElementDef.reads`, a malformed one, or no statement found), each with the `side` its
 * entry comes from, the after side's for an id on both. Furniture with no written id is one
 * entry per piece as {@link alignFurniture} paired it: a removed piece is listed under its old
 * id from the before side, never confused with the piece that took its number. Its own statement gives it no edge,
 * and an element the after side lists is not given the before side's row (or contacts)
 * either: only the names its instance's `place … at (x, y)` reads do, so outside a `place` it
 * is never `held` and a change of it ends `edited` or `unexplained` with an empty chain. The
 * list says so, where silence would read as "follows nothing"; the summary gives it its own
 * section, `Unknown dependencies (n)`, after Held.
 *
 * **Limits** (recorded, not hidden): elements pair by id, so under `--against` a statement
 * inserted ahead of auto-id'd elements shifts their ids (PS0.23, as in `diffPlans`), except
 * furniture with no written id, which {@link alignFurniture} pairs by its statement and then its
 * geometry, and leaves as removed and added when neither says which piece is which (two calls of
 * one component without `place` share its statement, so their pieces pair across the calls in
 * expansion order: deleting the first call and moving the second reads as the first moved and
 * the second removed); only the
 * lowest storey's elements are compared (as `describe()`'s top-level facts and `diffPlans`
 * do), while diagnostics cover every storey; a bound name is one entry however many places
 * bind it (a component parameter and a `let` of the same name are not told apart, PS4.7); and
 * an element whose position comes
 * from geometry it does not record as a dependency, and that does not lie on a rectangular
 * room's edge (a wall a room has outgrown without touching, a polygon room's side, a piece of
 * furniture whose back is off the edge), cannot be "held" by this definition: the breakage it
 * causes appears under `broke` instead.
 *
 * **Bounds.** Both resolutions have ended, so the anonymous furniture comparison runs under
 * a fresh step meter and pays for both sides before allocating its indexes. Every loop is bounded:
 * with E elements and walls per side (at most `MAX_ELEMENTS` = 5,000 elements per
 * resolution, plus the walls they derive), L bound names with R names read in all, D
 * diagnostics and K the largest dependency row: pairing and classifying is O(E) map lookups;
 * the binding closure is at most L passes, each over every name and its reads, O(L·(L+R));
 * the chain search visits each node once (memoised) over its edges, O(E·K), and each reported
 * chain is at most {@link MAX_WHY_DEPTH} steps, O(E·MAX_WHY_DEPTH) to print them all; held
 * is one pass over every row, O(E·K), its contacts one map lookup and one edge each (at most
 * `MAX_CONTACTS_LISTED` per row); keying diagnostics scans the elements once per
 * diagnostic, O(D·E). Worst case is that last term, ~5,000 × the diagnostic count.
 *
 * Pure, synchronous, deterministic (code-unit order, never `localeCompare`), never throws on
 * user source.
 */

import type { ComponentDef, LetNode, PlanNode, Statement } from "./ast.js";
import { exprChildren, statementBodies } from "./cursor.js";
import type { DescribeOptions } from "./describe.js";
import type { DependsEntry, DependsUnknown, DerivedWallDepends } from "./analyze/depends.js";

/** One `ImpactReport.unknown` entry (AF27): `depends.unknown`'s, and the side it was read on.
 *  One entry per element: for one unknown on both sides, the after side's wins. Unnamed
 *  furniture is paired first, so a removed piece keeps its own entry under its old id. */
export interface ImpactUnknown extends DependsUnknown {
  side: "before" | "after";
}
import { dependsFacts, indexStatements } from "./analyze/depends.js";
import { resolvePlan } from "./analyze.js";
import type { Diagnostic, Severity } from "./diagnostics.js";
import {
  type AreaFact,
  areaDelta,
  type DiffAreas,
  diffSides,
  type OpeningChange,
  type PlanDiff,
  type RoomChange,
  type WallChange,
} from "./diff.js";
import { chargeSteps, closest, type Expr, withStepMeter } from "./expr.js";
import type { ResolvedElement, ResolvedPlan, RFurniture, ROpening, RRoom, RWall } from "./ir.js";
import { lex } from "./lexer.js";
import { keepResultsOf, type ResolvedLevel } from "./ir.js";
import { type KeepAt, type KeepResult, keepHalfOf, keepRefsOf, mmNumber } from "./keep.js";
import { lint } from "./lint.js";
import { checkLocks, type ImpactLock, type LockElement, type LockSide, lockSpanOf } from "./lock.js";
import { liesOnLine, type RoomEdge, roomEdgeLine } from "./analyze/contacts.js";
import { fmtHalfLattice } from "./num-format.js";
import { parse } from "./parser.js";
import { compileUncached } from "./compile-uncached.js";
import type { CompileOptions } from "./types.js";
import { wallPhraseOf } from "./wall-ref.js";

/** The longest `why` chain reported; a longer one ends with `truncated: true`. A count. */
export const MAX_WHY_DEPTH = 32;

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
  change: "added" | "removed" | "moved" | "resized" | "rehosted" | "relabeled" | "rethickened" | "changed";
  /** The change as a phrase (`moved 500 mm right`, `resized (20 m² → 22.5 m²; right edge +500 mm)`). */
  detail: string;
  /** The chain from this element to the root that changed; empty when it is its own root. */
  why: ImpactStep[];
  /** How the chain ends (see the module header). */
  root: "let" | "edited" | "axis" | "unexplained";
  /** Present when the chain hit {@link MAX_WHY_DEPTH}. */
  truncated?: true;
  /** A room only (RM9.46, appended): its area on each side it is on, `describe()`'s figure. */
  area_m2?: ImpactAreaDelta;
  /** A room only, when `describe()` gives its net area on each side it is on (RM9.46, appended). */
  net_area_m2?: ImpactAreaDelta;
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

/** One element that stayed put although a dependency changed. */
export interface ImpactHeld {
  name: string;
  id?: string;
  kind: string;
  derived?: true;
  /** Every direct dependency that changed. */
  because: ImpactStep[];
}

/** A top-level `let` whose expression changed, directly or through a `let` it reads. */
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
   *  plan-level diagnostic. */
  element?: string;
  message: string;
  level?: number;
  /** Which pass raised it: `compile` (parse, resolve, render; a broken hard keep's `W_KEEP_VIOLATED` is raised here and reported under `keeps` instead) or `lint`. */
  channel: "compile" | "lint";
}

/** One keep in the `keeps` section (PS4.3 design §6). */
export interface KeepImpact {
  /** The keep as `arch fmt` prints it, without `keep` and the grade. */
  keep: string;
  /** Its grade, or `{ before, after }` when an edit changed it. */
  grade: KeepResult["grade"] | { before: KeepResult["grade"]; after: KeepResult["grade"] };
  /** Its storey, on a multi-storey plan (absent for a `stacked` keep, which spans storeys). */
  level?: number;
  /** Which keep of this text on its storey it is, from 1 in source order (a `for` loop's repeats
   *  are told apart by it; the match key with the storey and the text). */
  occurrence: number;
  /** The reported residual in mm on each side it exists on (`before` absent when added,
   *  `after` absent when removed). */
  residual_mm: { before?: number; after?: number };
  /** Where the reported residual stands (the after side's; the before side's when removed). */
  at?: KeepAt;
  /** The targets it names whose element changed on its storey (a `stacked` keep: on any level
   *  it lists), by id or `axis <label>`, in the order the keep names them. */
  changed: string[];
  /** Its byte span on the after side (the before side's when removed). */
  span?: [number, number];
}

/** `ImpactReport.keeps`. */
export interface ImpactKeeps {
  broke: KeepImpact[];
  held: KeepImpact[];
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
  diagnostics: { broke: ImpactDiagnostic[]; healed: ImpactDiagnostic[]; unchanged_count: number };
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
  /** The report as human lines (sections Lets / Changed / Held, Unknown dependencies when
   *  `unknown` is present, Broke / Healed, then the keeps' and the lock's when present). */
  summary: string[];
}

// ---------------------------------------------------------------------------------------
// One side

interface LetFact {
  key: string;
  reads: Set<string>;
  /** The first top-level `let`'s expression text, and the first `let`'s anywhere in the source. */
  topText: string;
  anyText: string;
}
/** A changed binding, briefly: `4000 → 4500`, `reads W`, or `changed` when it has no text. */
const letChangePhrase = (l: ImpactLet): string =>
  l.reads
    ? `reads ${l.reads.join(", ")}`
    : l.before === undefined && l.after === undefined
      ? "changed"
      : `${l.before ?? "(none)"} → ${l.after ?? "(none)"}`;
const textOf = (l: LetFact | undefined): string | undefined => (l ? l.topText || l.anyText || undefined : undefined);

interface Side {
  plan: PlanNode | undefined;
  ok: boolean;
  ir: ResolvedPlan | null;
  /** Every storey's elements, for keying diagnostics. */
  allElements: ResolvedElement[];
  diagnostics: Array<{ d: Diagnostic; channel: ImpactDiagnostic["channel"] }>;
  rows: Map<string, DependsEntry>;
  derivedRows: Map<string, DerivedWallDepends>;
  /** The lowest storey's `depends.unknown` (AF27); {@link alignFurniture} re-keys its ids. */
  unknown: DependsUnknown[];
  /** The kinds a plugin resolves on this side (AF27): their fingerprints keep every own field. */
  pluginKinds: Set<string>;
  /** Element (and wall) fingerprints by id: the resolved fields, without spans or internals. */
  fp: Map<string, string>;
  kind: Map<string, string>;
  name: Map<string, string>;
  /** True for a derived wall or a derived opening with no typed id. */
  derived: Set<string>;
  /** The statement each element came from, span-blind. */
  stmt: Map<string, string>;
  lets: Map<string, LetFact>;
  /** Each `place`, by instance path: the names its `at` reads, and per component parameter
   *  the names its argument reads. */
  places: Map<string, PlaceReads>;
  /** Each element's instance path. */
  instance: Map<string, string>;
  axes: Map<string, string>;
  /** The lowest storey's rooms by id, for reading a contact's edge (PS4.5). */
  rooms: Map<string, RRoom>;
  /** The lowest storey's authored walls and furniture by id, for checking that a held element
   *  is still on its contact line (PS4.5). */
  bodies: Map<string, RWall | RFurniture>;
  /** The lowest storey's contact search was cut (`depends.contacts_truncated`). */
  contactsTruncated: boolean;
  /** Openings' resolved `at` and furniture's `at`/`size`, for move/resize phrases. */
  at: Map<string, { x: number; y: number }>;
  size: Map<string, { w: number; h: number }>;
  /** Every accepted keep, measured (`undefined` when the side declares none or does not resolve). */
  keeps?: KeepResult[];
  /** The storeys, for reading a keep's targets on its own storey. */
  levels: readonly ResolvedLevel[];
  /** The elements a lock can name, with their spans and whether their id was written. */
  lock: LockSide;
}

interface PlaceReads {
  at: Set<string>;
  args: Map<string, Set<string>>;
}

const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** The `_` fields the core stamps on a resolved element of any kind (zone, file, instance,
 *  placement, authorship, the error value): its bookkeeping, never a plugin's value. */
const CORE_STAMPS: ReadonlySet<string> = new Set([
  "_zone",
  "_file",
  "_instance",
  "_component",
  "_placement",
  "_idAuthored",
  "_unplaced",
  "_errorValue",
  "_plugin",
]);
const isSpan = (v: unknown): boolean =>
  v !== null &&
  typeof v === "object" &&
  Object.keys(v).length === 2 &&
  typeof (v as { start?: unknown }).start === "number" &&
  typeof (v as { end?: unknown }).end === "number";

/**
 * Drop what is not semantic: spans, source lines and every internal `_` field. A plugin's
 * resolved element (`plugin`, AF27) is its author's shape, so only the core's own bookkeeping
 * goes: a `span`/`…Span` key whose value is a span, and the {@link CORE_STAMPS}. Every other
 * field is a value (a `clearSpan` of 400, a `_w`), and a `Map` or `Set` is kept by its entries.
 */
function stripped(v: unknown, plugin = false): unknown {
  if (Array.isArray(v)) return v.map((x) => stripped(x, plugin));
  if (plugin && v instanceof Map)
    return { "\u0000map": [...v].map(([k, x]) => [stripped(k, true), stripped(x, true)]) };
  if (plugin && v instanceof Set) return { "\u0000set": [...v].map((x) => stripped(x, true)) };
  if (v !== null && typeof v === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
      const drop = plugin
        ? ((k === "span" || k.endsWith("Span")) && isSpan(val)) || CORE_STAMPS.has(k)
        : k === "span" || k === "line" || k.endsWith("Span") || k.startsWith("_");
      if (!drop) out[k] = stripped(val, plugin);
    }
    return out;
  }
  return v;
}
const keyOf = (v: unknown, plugin = false): string => JSON.stringify(stripped(v, plugin)) ?? "";

/** Names an expression reads (a `ref` without a dot, a called name), its own `fnlit`
 *  parameters excluded. Linear in the expression. */
function exprReads(e: Expr, out: Set<string>, bound: ReadonlySet<string> = new Set()): void {
  if (e.t === "ref" && !e.name.includes(".") && !bound.has(e.name)) out.add(e.name);
  else if (e.t === "call" && !bound.has(e.callee)) out.add(e.callee);
  const inner = e.t === "fnlit" ? new Set([...bound, ...e.params]) : bound;
  for (const c of exprChildren(e)) exprReads(c, out, inner);
}

/** The expression text of a `let NAME = <expr>` statement as written. */
function letText(source: string, s: LetNode): string {
  if (!s.span) return "";
  const text = source.slice(s.span.start, s.span.end);
  const eq = text.indexOf("=");
  return eq < 0 ? text : text.slice(eq + 1).trim();
}

/**
 * Every bound name of the plan, by name: a `let` or reassignment anywhere (the root body, a
 * block, a component body), a `for` variable (it reads its range) and a component parameter
 * (it reads the arguments every `place`/call passes it). A name bound in several places is one
 * entry whose `key` joins them in walk order and whose `reads` is their union, so the name, not
 * the binding, is what changes (PS4.7). `text` is the expression of the first top-level `let`
 * of that name in the compiled source, else of the first `let` there; empty otherwise.
 *
 * Also, by instance path (`west`, `west.inner`), what each `place … as <alias> at (x, y)`
 * reads: the names in its `at`, which move every element of the instance, and per component
 * parameter the names its argument reads, which reach only the elements that read that
 * parameter (resolved per instance in `edges`, so two instances' arguments stay apart there).
 *
 * Linear in the statements and their expressions; each component body is walked once for its
 * bindings, and once per instance path for its places (a component on the current path is not
 * re-entered, so a self-placing component, already `E_RECURSION`, cannot loop).
 */
function bindingsOf(
  source: string,
  plan: PlanNode | undefined,
): { lets: Map<string, LetFact>; places: Map<string, PlaceReads> } {
  const lets = new Map<string, LetFact>();
  const places = new Map<string, PlaceReads>();
  if (!plan) return { lets, places };
  const comps = new Map<string, ComponentDef>();
  const seen = new Set<ComponentDef>();
  const collect = (m: ReadonlyMap<string, ComponentDef> | undefined): void => {
    for (const [n, c] of m ?? []) {
      if (seen.has(c)) continue;
      seen.add(c);
      if (!comps.has(n)) comps.set(n, c);
      collect(c.scope);
    }
  };
  collect(plan.components);
  const bind = (name: string, part: string, value: Expr | undefined, text: string, top: boolean): void => {
    const prev = lets.get(name);
    const reads = prev?.reads ?? new Set<string>();
    if (value) exprReads(value, reads);
    reads.delete(name);
    lets.set(name, {
      key: `${prev ? `${prev.key};` : ""}${part}`,
      reads,
      topText: prev?.topText || (top ? text : ""),
      anyText: prev?.anyText || text,
    });
  };
  const argsOf = (callee: string, args: readonly Expr[]): void => {
    const def = comps.get(callee);
    if (!def) return;
    def.params.forEach((p, k) => {
      const a = args[k];
      bind(p, `arg:${a ? keyOf(a) : ""}`, a, "", false);
    });
  };
  const walk = (body: readonly Statement[], top: boolean, file: string | undefined): void => {
    for (const s of body) {
      if (s.kind === "let" || s.kind === "assign") {
        const text = s.kind === "let" && file === undefined ? letText(source, s) : "";
        bind(s.name, `${s.kind}:${keyOf(s.value)}`, s.value, text, top);
      } else if (s.kind === "for") bind(s.varName, `for:${keyOf(s.iter)}`, s.iter, "", false);
      else if (s.kind === "place" || s.kind === "instance") argsOf(s.name, s.args);
      for (const b of statementBodies(s)) walk(b, false, file);
    }
  };
  walk(plan.body, true, undefined);
  for (const c of seen) walk(c.body, false, c.file);
  const walkPlaces = (body: readonly Statement[], prefix: string, stack: ReadonlySet<string>): void => {
    for (const s of body) {
      if (s.kind === "place") {
        const path = prefix ? `${prefix}.${s.alias}` : s.alias;
        const at = new Set<string>();
        exprReads(s.at.x, at);
        exprReads(s.at.y, at);
        const def = comps.get(s.name);
        const args = new Map<string, Set<string>>();
        def?.params.forEach((p, k) => {
          const reads = new Set<string>();
          const a = s.args[k];
          if (a) exprReads(a, reads);
          args.set(p, reads);
        });
        places.set(path, { at, args });
        if (def && !stack.has(s.name)) walkPlaces(def.body, path, new Set([...stack, s.name]));
      }
      for (const b of statementBodies(s)) walkPlaces(b, prefix, stack);
    }
  };
  walkPlaces(plan.body, "", new Set());
  return { lets, places };
}

function nameOf(e: ResolvedElement): { name: string; derived: boolean } {
  if (e.kind === "walls")
    return { name: e._instance ? `walls from rooms in ${e._instance}` : "walls from rooms", derived: true };
  if (e.kind === "opening") {
    const d = (e as ROpening)._derived;
    if (d && !d.idAuthored) return { name: `opening between ${d.between[0]} and ${d.between[1]}`, derived: true };
  }
  return { name: e.id, derived: false };
}

/** `west.inner` → `west`; `west` → `` (the root). */
const parentPath = (path: string): string => {
  const k = path.lastIndexOf(".");
  return k < 0 ? "" : path.slice(0, k);
};

/** A wall as `diffPlans` names it (its `DiffWallFact.name`). */
function wallName(w: RWall): string {
  const run = w._derived ? /~(\d+)$/.exec(w.id) : null;
  return `${wallPhraseOf(w)}${run ? ` (run ${run[1]})` : ""}`;
}

/** Diagnostics from both passes, each tagged with the pass that raised it. `diagnosticDelta` drops `W_KEEP_VIOLATED` from the `compile` channel when both sides resolve. */
function sideDiagnostics(source: string, opts: ImpactOptions): Side["diagnostics"] {
  const compiled = compileUncached(source, { world: opts.world, plugins: opts.plugins });
  return [
    ...compiled.diagnostics.map((d) => ({ d, channel: "compile" as const })),
    ...lint(source, { world: opts.world, plugins: opts.plugins }).map((d) => ({ d, channel: "lint" as const })),
  ];
}

function readSide(source: string, opts: ImpactOptions): Side {
  const aopts: DescribeOptions = { world: opts.world, plugins: opts.plugins };
  const { ir, levels, plan } = resolvePlan(source, aopts);
  const bound = bindingsOf(source, plan);
  const keeps = ir ? keepResultsOf(ir, levels) : undefined;
  const side: Side = {
    plan,
    ok: ir !== null,
    ir,
    allElements: ir ? (levels.length > 0 ? levels.flatMap((l) => l.ir.elements) : ir.elements) : [],
    diagnostics: sideDiagnostics(source, opts),
    rows: new Map(),
    derivedRows: new Map(),
    unknown: [],
    pluginKinds: new Set(),
    fp: new Map(),
    kind: new Map(),
    name: new Map(),
    derived: new Set(),
    stmt: new Map(),
    lets: bound.lets,
    places: bound.places,
    instance: new Map(),
    axes: new Map(),
    rooms: new Map(),
    bodies: new Map(),
    contactsTruncated: false,
    at: new Map(),
    size: new Map(),
    ...(keeps ? { keeps } : {}),
    levels,
    lock: { elements: new Map(), upper: new Set() },
  };
  if (!ir) return side;
  // The lowest storey's depends rows, exactly as `describe(…, { facts: ["depends"] }).depends`
  // carries them, built from this resolve directly: no second resolve, no summary, and none of
  // the keep facts `describe` would add (impact reads only the element and derived-wall rows).
  const index = plan ? indexStatements(plan, opts.plugins) : undefined;
  const deps = index ? dependsFacts(ir, index) : undefined;
  for (const r of deps?.elements ?? []) side.rows.set(r.id, r);
  side.unknown = deps?.unknown ?? [];
  for (const r of deps?.derived_walls ?? []) side.derivedRows.set(r.name, r);
  side.contactsTruncated = deps?.contacts_truncated === true;
  for (const e of ir.elements as ResolvedElement[]) {
    if (e.kind === "walls" || e.kind === "wall" || side.kind.has(e.id)) continue;
    side.kind.set(e.id, e.kind);
    if (e.kind === "room") side.rooms.set(e.id, e as RRoom);
    if (e.kind === "furniture") side.bodies.set(e.id, e as RFurniture);
    const n = nameOf(e);
    side.name.set(e.id, n.name);
    if (n.derived) side.derived.add(e.id);
    if (e._instance !== undefined) side.instance.set(e.id, e._instance);
    // An opening's host segment is `diffPlans`' business (re-hosted); its own place is `at`.
    // A plugin's element is fingerprinted by its own fields (AF27): a lock on it sees them all.
    const plugin = index?.plugin(e.kind) === true;
    if (plugin) side.pluginKinds.add(e.kind);
    const { host: _host, ...rest } = e as unknown as Record<string, unknown>;
    const opening = !plugin && (e.kind === "door" || e.kind === "window" || e.kind === "opening");
    side.fp.set(e.id, keyOf(opening ? rest : e, plugin));
    const s = index?.statement(e.span, e._file);
    if (s && !n.derived) side.stmt.set(e.id, keyOf(s));
    const p = e as { at?: { x: number; y: number }; size?: { w: number; h: number } };
    if (p.at && typeof p.at.x === "number") side.at.set(e.id, p.at);
    if (p.size && typeof p.size.w === "number") side.size.set(e.id, p.size);
  }
  // Walls (authored and derived) from `ir.walls`, the list `diffPlans` pairs; the first of a
  // repeated id stands for it.
  for (const w of ir.walls) {
    if (side.kind.has(w.id)) continue;
    side.kind.set(w.id, "wall");
    if (!w._derived) side.bodies.set(w.id, w);
    side.fp.set(w.id, keepReads(w));
    side.name.set(w.id, w._derived ? wallName(w) : w.id);
    if (w._instance !== undefined) side.instance.set(w.id, w._instance);
    if (w._derived) side.derived.add(w.id);
    const s = w._derived ? undefined : index?.statement(w.span, w._file);
    if (s) side.stmt.set(w.id, keyOf(s));
  }
  for (const a of ir.axes ?? []) side.axes.set(a.label, `${a.axis}:${a.pos}`);
  side.lock = lockSideOf(ir, levels, index);
  return side;
}

/** Whether the author wrote `e`'s id: the resolver's flag where it records one (rooms and
 *  walls always; doors, windows and furniture only when written), a derived opening's clause,
 *  else the `id=` on the statement it came from. A derived wall never has one. */
function idWritten(e: ResolvedElement | RWall, index: ReturnType<typeof indexStatements> | undefined): boolean {
  const flag = (e as { _idAuthored?: boolean })._idAuthored;
  if (flag !== undefined) return flag;
  if (e.kind === "door" || e.kind === "window" || e.kind === "furniture" || e.kind === "walls") return false;
  if (e.kind === "wall") return false;
  const d = e.kind === "opening" ? (e as ROpening)._derived : undefined;
  if (d) return d.idAuthored;
  const s = index?.statement(e.span, e._file) as { id?: unknown } | undefined;
  return typeof s?.id === "string" && s.id !== "";
}

/** The lowest storey's elements and walls by id (the first of a repeated id), as a lock reads
 *  them; and every id that stands only on a storey above it. */
function lockSideOf(
  ir: ResolvedPlan,
  levels: readonly ResolvedLevel[],
  index: ReturnType<typeof indexStatements> | undefined,
): LockSide {
  const elements = new Map<string, LockElement>();
  const add = (e: ResolvedElement | RWall): void => {
    if (elements.has(e.id)) return;
    const span = lockSpanOf(e.span, e._file);
    const door = e.kind === "door" ? (e as { hinge?: string; swing?: string }) : undefined;
    elements.set(e.id, {
      kind: e.kind,
      written: idWritten(e, index),
      ...(span ? { span } : {}),
      ...(door?.hinge !== undefined && door.swing !== undefined ? { swing: `${door.hinge} ${door.swing}` } : {}),
    });
  };
  for (const e of ir.elements as ResolvedElement[]) if (e.kind !== "walls" && e.kind !== "wall") add(e);
  for (const w of ir.walls) add(w);
  const upper = new Set<string>();
  for (const l of levels) {
    if (l.ir === ir) continue;
    for (const e of l.ir.elements as ResolvedElement[]) if (!elements.has(e.id)) upper.add(e.id);
    for (const w of l.ir.walls) if (!elements.has(w.id)) upper.add(w.id);
  }
  return { elements, upper };
}

// ---------------------------------------------------------------------------------------
// Phrases (diffPlans' style: mm rounded, +y runs down the page)

const EDGE_EPS_MM = 10;
const mm = (v: number): string => `${Math.round(v)} mm`;
const m2 = (v: number): string => `${v.toFixed(1).replace(/\.0$/, "")} m²`;

function offsetPhrase(o: { dx: number; dy: number }): string {
  const parts: string[] = [];
  if (Math.abs(o.dx) >= 0.5) parts.push(`${mm(Math.abs(o.dx))} ${o.dx > 0 ? "right" : "left"}`);
  if (Math.abs(o.dy) >= 0.5) parts.push(`${mm(Math.abs(o.dy))} ${o.dy > 0 ? "down" : "up"}`);
  return parts.length > 0 ? parts.join(", ") : "less than 1 mm";
}

const spaces = (s: readonly string[] | undefined): string => (!s || s.length === 0 ? "nothing" : s.join(" and "));

function roomDetail(r: RoomChange): string {
  if (r.change === "moved") return `moved ${offsetPhrase(r.offset!)}`;
  if (r.change === "resized") {
    const edges = Object.entries(r.edges!)
      .filter(([, v]) => Math.abs(v) > EDGE_EPS_MM)
      .map(([k, v]) => `${k} edge ${v > 0 ? "+" : ""}${mm(v)}`);
    return `resized (${m2(r.areaBeforeM2!)} → ${m2(r.areaAfterM2!)}${edges.length > 0 ? `; ${edges.join(", ")}` : ""})`;
  }
  if (r.change === "relabeled") return `relabeled "${r.label ?? ""}"`;
  return r.change;
}

function openingDetail(o: OpeningChange): string {
  const parts: string[] = [];
  if (o.change === "resized") parts.push(`width ${mm(o.widthBeforeMm!)} → ${mm(o.widthAfterMm!)}`);
  if (o.hostBefore !== undefined) {
    const was = o.relationBefore ?? o.hostBefore;
    const now = o.relationAfter ?? o.hostAfter!;
    parts.push(`re-hosted ${was !== now ? `${was} → ${now}` : `${o.hostBefore} → ${o.hostAfter}`}`);
  }
  if (o.betweenBefore !== undefined) parts.push(`joins ${spaces(o.betweenBefore)} → ${spaces(o.between)}`);
  if (parts.length === 0) return o.change;
  return o.change === "resized" ? parts.join("; ") : `re-hosted: ${parts.join("; ").replace(/^re-hosted /, "")}`;
}

function wallDetail(w: WallChange): string {
  const thick =
    w.thicknessBeforeMm !== undefined && w.thicknessAfterMm !== undefined
      ? `thickness ${mm(w.thicknessBeforeMm)} → ${mm(w.thicknessAfterMm)}`
      : "";
  if (w.change === "moved") return `moved ${offsetPhrase(w.offset!)}${thick ? `; ${thick}` : ""}`;
  if (w.change === "resized")
    return `resized (${mm(w.lengthBeforeMm!)} → ${mm(w.lengthAfterMm!)} long${thick ? `; ${thick}` : ""})`;
  if (w.change === "rethickened") return thick;
  return w.change;
}

// ---------------------------------------------------------------------------------------
// The report

interface Node {
  change: ImpactChange["change"];
  /** The short form a chain step shows. */
  brief: string;
}

/**
 * Compare `before` with `after` (two whole sources; `applyLetOverride` makes the second from
 * the first for `--set`). See the module header for the sections, naming and bounds.
 */
export function impact(before: string, after: string, opts: ImpactOptions = {}): ImpactReport {
  const beforeOpts: ImpactOptions = { ...opts, world: opts.beforeWorld ?? opts.world };
  const A = readSide(before, beforeOpts);
  const B = readSide(after, opts);
  const ok = A.ok && B.ok;
  const match = ok ? alignFurniture(A, B) : undefined;
  const report: ImpactReport = {
    ok,
    lets: [],
    changed: [],
    held: [],
    ...(ok && A.contactsTruncated ? { contacts_truncated: true as const } : {}),
    // Both sides resolved: a broken keep is reported once, in `keeps`, never also here.
    diagnostics: diagnosticDelta(A, B, ok, match?.key),
    // After `diagnostics`, before `summary`, as the JSON prints it; only when there is a keep.
    ...(ok && (A.keeps || B.keeps) ? { keeps: keepDelta(A, B) } : {}),
    summary: [],
  };
  // The areas behind the diff (RM9.46), filled by `diffSides` when both sides resolve.
  const areas: DiffAreas = {
    pairs: new Map(),
    rooms: { before: new Map(), after: new Map() },
    totals: { before: { area_m2: 0 }, after: { area_m2: 0 } },
  };
  let totals: Pick<ImpactReport, "totals"> = {};
  if (ok) {
    // `diffPlans`, with each side read in its own environment.
    const diff = diffSides(
      before,
      after,
      { world: beforeOpts.world, plugins: opts.plugins },
      { world: opts.world, plugins: opts.plugins },
      areas,
    );
    buildChanges(A, B, diff, report, areas, match?.displayIds);
    if (diff.ok) totals = { totals: totalsOf(areas) };
  }
  // After `keeps`, before `summary`, as the JSON prints it; then `totals` (RM9.46, appended)
  // and `unknown` (AF27, appended): the after side's entry for an id on both.
  const unknown = new Map<string, ImpactUnknown>();
  if (ok)
    for (const [side, us] of [
      ["before", A.unknown],
      ["after", B.unknown],
    ] as const)
      for (const u of us) unknown.set(u.id, { ...u, side });
  // A re-keyed id (a removed or colliding unnamed piece) prints as it was spelled.
  const shown = [...unknown.values()]
    .map((u) => ({ ...u, id: match?.displayIds.get(u.id) ?? u.id }))
    .sort((x, y) => cmp(x.id, y.id) || cmp(x.side, y.side));
  const tail = {
    ...totals,
    ...(shown.length > 0 ? { unknown: shown } : {}),
  };
  const { summary: _summary, ...head } = report;
  const out: ImpactReport = opts.lock
    ? {
        ...head,
        lock: checkLocks(opts.lock, ok ? A.lock : null, ok ? B.lock : null, report.changed),
        ...tail,
        summary: [],
      }
    : { ...head, ...tail, summary: [] };
  out.summary = summaryOf(out);
  return out;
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
  change: ImpactChange["change"],
  pair: { before?: AreaFact; after?: AreaFact } | undefined,
  areas: DiffAreas,
): Pick<ImpactChange, "area_m2" | "net_area_m2"> {
  const before = pair ? pair.before : change === "added" ? undefined : areas.rooms.before.get(id);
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

interface FurnitureLoop {
  header: number;
  bindings: number;
}

/** Intern both enclosing ranges and their local definitions across the two plans.
 * Nested loops refer to their parent by number. Spans locate a site within one plan only. */
function furnitureLoops(plan: PlanNode | undefined, keys: Map<string, number>) {
  const sites = new Map<string, FurnitureLoop>();
  const intern = (key: string) => {
    const id = keys.get(key) ?? keys.size + 1;
    keys.set(key, id);
    return id;
  };
  const walk = (body: readonly Statement[], file: string | undefined, parent?: FurnitureLoop) => {
    chargeSteps(body.length);
    for (const s of body) {
      let loop = parent;
      if (s.kind === "for") {
        const span = "span" in s.iter ? s.iter.span : undefined;
        chargeSteps(1 + s.body.length + (span ? span.end - span.start : 0));
        const header = intern(JSON.stringify([parent?.header, s.varName, keyOf(s.iter)]));
        const locals: unknown[] = [];
        for (const def of s.body) {
          if (def.kind !== "let" && def.kind !== "assign") continue;
          chargeSteps(def.span ? def.span.end - def.span.start + 1 : 1);
          locals.push([def.kind, def.name, stripped(def.value)]);
        }
        loop = { header, bindings: intern(JSON.stringify([parent?.bindings, header, locals])) };
      }
      if (s.kind === "furniture" && s.span && loop) sites.set(JSON.stringify([file, s.span.start]), loop);
      for (const b of statementBodies(s)) walk(b, file, loop);
    }
  };
  const seen = new Set<ComponentDef>();
  const components = (scope: PlanNode["components"] | undefined) => {
    for (const c of scope?.values() ?? []) {
      chargeSteps(1);
      if (seen.has(c)) continue;
      seen.add(c);
      walk(c.body, c.file);
      components(c.scope);
    }
  };
  if (plan) {
    walk(plan.body, undefined);
    components(plan.components);
  }
  return sites;
}

/** How {@link alignFurniture} paired the furniture with no written id. */
interface FurnitureMatch {
  /** What a finding laid at a piece is compared by, on either side. A finding is laid at the first
   *  piece its statement makes, whichever raised it, so the key is the statement: the after side's,
   *  and for a before-side statement the one most of its pieces went to, or a private key when none
   *  found a partner. */
  key: Map<ResolvedElement, string>;
  /** Original spelling of a removed id or a new auto id colliding with an old non-furniture id. */
  displayIds: Map<string, string>;
}

/**
 * Pair the furniture that has no written id, whose automatic ids renumber when a statement is
 * added or removed, and re-key private indexes without displacing other elements. Neither
 * the IR nor the lock tables see a comparison key. The evidence, strongest first, within one
 * instance and category:
 *
 * 1. **The statement.** A single matching site on each side gives expansion order, so a
 *    parameter that moves a whole row moves every piece of it, even by its own pitch. When one
 *    statement in a loop makes another number of them, the first ones pair. Not when the pieces of
 *    the smaller side all have an equal one: those were listed in another order, came or went.
 * 2. **The same piece**, every resolved field equal (equal copies cancel as a multiset).
 * 3. **The same id, written on one side only.**
 * 4. **Looks and position**, each where it is unique on both sides. Looks (footprint, turn, label)
 *    win when they account for every piece left on both sides: two that swapped places. Else
 *    position, when it accounts for the smaller side. Else only a pair the two do not dispute.
 * 5. **The only piece left** on both sides, unless the two carry different labels.
 *
 * What is left is reported as removed and added: automatic numbers alone never choose a partner.
 * Every pass is one walk over the pieces, so O(E) map lookups in all.
 */
function alignFurniture(A: Side, B: Side): FurnitureMatch | undefined {
  // Pay for all linear passes, copies and re-keying first. Each side holds at most
  // MAX_ELEMENTS authored bodies, well within MAX_EVAL_STEPS.
  const reserved = withStepMeter(0, () => chargeSteps(1 + 128 * (A.bodies.size + B.bodies.size)));
  if ("signal" in reserved) return undefined;

  // Only the remaining budget can go to loop headers. If that index is too expensive,
  // retain the paid-for geometry comparison and collision-safe ids, without guessing order.
  const loops = withStepMeter(reserved.used, () => {
    // Pay for the extra statement pass over both sides before creating its indexes.
    chargeSteps(1 + 16 * (A.bodies.size + B.bodies.size));
    const keys = new Map<string, number>();
    return { a: furnitureLoops(A.plan, keys), b: furnitureLoops(B.plan, keys) };
  });
  const statement = (side: Side, f: RFurniture, pass: keyof FurnitureLoop): string | undefined => {
    if ("signal" in loops) return undefined;
    const text = side.stmt.get(f.id);
    if (text === undefined) return undefined;
    const loop = (side === A ? loops.value.a : loops.value.b).get(JSON.stringify([f._file, f.span?.start]));
    if (!loop && pass === "bindings") return undefined;
    return JSON.stringify([f._file, loop?.[pass], text]);
  };
  const bucket = <T>(m: Map<string, T[]>, k: string, v: T): void => {
    const xs = m.get(k);
    if (xs) xs.push(v);
    else m.set(k, [v]);
  };
  const written = (side: Side, id: string): RFurniture | undefined => {
    const e = side.bodies.get(id);
    return e?.kind === "furniture" && e._idAuthored ? e : undefined;
  };
  const place = (f: RFurniture): string => JSON.stringify([f._instance, f.category]);
  const groups = new Map<string, { a: RFurniture[]; b: RFurniture[] }>();
  // The usual fingerprint without the positional id, and with the handedness; a plugin's
  // furniture keeps every own field, as `readSide` fingerprinted it (AF27).
  const unnamed = (side: Side, f: RFurniture): void => {
    side.fp.set(f.id, keyOf({ ...f, id: undefined, mirror: f._mirror }, side.pluginKinds.has(f.kind)));
  };
  for (const side of [A, B]) {
    for (const f of side.bodies.values()) {
      if (f.kind !== "furniture" || f._idAuthored) continue;
      unnamed(side, f);
      let g = groups.get(place(f));
      if (!g) {
        g = { a: [], b: [] };
        groups.set(place(f), g);
      }
      (side === A ? g.a : g.b).push(f);
    }
  }
  const partner = new Map<RFurniture, RFurniture>();
  const taken = new Set<RFurniture>();
  const pair = (a: RFurniture, b: RFurniture): void => {
    partner.set(a, b);
    taken.add(b);
  };
  const free = (g: { a: RFurniture[]; b: RFurniture[] }) => ({
    a: g.a.filter((f) => !partner.has(f)),
    b: g.b.filter((f) => !taken.has(f)),
  });
  const pairEqual = (as: RFurniture[], bs: RFurniture[]): void => {
    const by = new Map<string, RFurniture[]>();
    for (const b of [...bs].reverse()) bucket(by, B.fp.get(b.id)!, b);
    for (const a of as) {
      const b = by.get(A.fp.get(a.id)!)?.pop();
      if (b) pair(a, b);
    }
  };
  /** How many of `as` have an equal piece of their own in `bs`. */
  const equalCount = (as: RFurniture[], bs: RFurniture[]): number => {
    const spare = new Map<string, number>();
    for (const b of bs) spare.set(B.fp.get(b.id)!, (spare.get(B.fp.get(b.id)!) ?? 0) + 1);
    let n = 0;
    for (const a of as) {
      const left = spare.get(A.fp.get(a.id)!) ?? 0;
      if (left > 0) n++;
      spare.set(A.fp.get(a.id)!, left - 1);
    }
    return n;
  };
  const oneStatement = (fs: RFurniture[]): boolean => fs.every((f) => f.span?.start === fs[0]!.span?.start);
  /** The pieces whose `of` is unique on each side and the same on both. */
  const uniquePairs = (g: { a: RFurniture[]; b: RFurniture[] }, of: (f: RFurniture) => string) => {
    const index = (fs: RFurniture[]): Map<string, RFurniture[]> => {
      const by = new Map<string, RFurniture[]>();
      for (const f of fs) bucket(by, of(f), f);
      return by;
    };
    const bs = index(g.b);
    const out = new Map<RFurniture, RFurniture>();
    for (const [k, as] of index(g.a)) {
      const b = bs.get(k);
      if (as.length === 1 && b?.length === 1) out.set(as[0]!, b[0]!);
    }
    return out;
  };
  const pairStatements = (g: { a: RFurniture[]; b: RFurniture[] }, pass: keyof FurnitureLoop) => {
    const stmts = new Map<string, RFurniture[]>();
    for (const b of g.b) {
      const s = statement(B, b, pass);
      if (s !== undefined) bucket(stmts, s, b);
    }
    const before = new Map<string, RFurniture[]>();
    for (const a of g.a) {
      const s = statement(A, a, pass);
      if (s !== undefined && stmts.has(s)) bucket(before, s, a);
    }
    for (const [s, as] of before) {
      const bs = stmts.get(s)!;
      // Distinct sites have no shared expansion order, even with the same piece count.
      if (!oneStatement(as) || !oneStatement(bs)) continue;
      // A reordered list, addition or deletion alone moved no piece.
      if (equalCount(as, bs) === Math.min(as.length, bs.length)) {
        pairEqual(as, bs);
        continue;
      }
      for (let i = 0; i < Math.min(as.length, bs.length); i++) pair(as[i]!, bs[i]!);
    }
  };
  for (const g of groups.values()) {
    // Distinguish equal headers by their local definitions first. A definition
    // can itself be edited, so retry the remaining sites by header alone.
    if (!("signal" in loops)) {
      pairStatements(g, "bindings");
      pairStatements(free(g), "header");
    }
    let left = free(g);
    pairEqual(left.a, left.b);
    left = free(g);
    for (const a of left.a) {
      const b = written(B, a.id);
      if (!b || place(a) !== place(b)) continue;
      pair(a, b);
      unnamed(B, b);
    }
    for (const b of left.b) {
      const a = written(A, b.id);
      if (!a || place(a) !== place(b)) continue;
      pair(a, b);
      unnamed(A, a);
    }

    // Both readings are made before either is believed. Pieces exchanged are told by their looks, but
    // only when that accounts for every piece; else a piece that stands where one stood is that one.
    left = free(g);
    const all = Math.min(left.a.length, left.b.length);
    const byLook = uniquePairs(left, (f) => JSON.stringify([f.size, f.rotate, f._mirror, f.label]));
    const byPlace = uniquePairs(left, (f) => JSON.stringify(f.at));
    const whole = left.a.length === left.b.length && byLook.size === all ? byLook : byPlace;
    if (whole.size === all) for (const [a, b] of whole) pair(a, b);
    else {
      const placeOf = new Map([...byPlace].map(([a, b]) => [b, a]));
      const lookOf = new Map([...byLook].map(([a, b]) => [b, a]));
      for (const a of left.a) {
        const b = byPlace.get(a) ?? byLook.get(a);
        if (!b || (byLook.get(a) ?? b) !== b) continue;
        if ((placeOf.get(b) ?? a) === a && (lookOf.get(b) ?? a) === a) pair(a, b);
      }
      const last = free(g);
      const [a, b] = [last.a[0], last.b[0]];
      if (last.a.length === 1 && last.b.length === 1 && !(a!.label && b!.label && a!.label !== b!.label)) pair(a!, b!);
    }
  }

  const key = new Map<ResolvedElement, string>();
  const site = (f: RFurniture): string => `${f._file ?? ""}\u0000${f.span?.start ?? f.id}`;
  const goes = new Map<string, Map<string, number>>();
  const pieces: RFurniture[] = [...groups.values()].flatMap((g) => g.a);
  const sources = new Set([...pieces, ...partner.keys()]);
  for (const a of sources) {
    const to = goes.get(site(a)) ?? new Map<string, number>();
    goes.set(site(a), to);
    const b = partner.get(a);
    if (!b) continue;
    to.set(site(b), (to.get(site(b)) ?? 0) + 1);
    key.set(b, `at\u0000${site(b)}`);
  }
  for (const g of groups.values()) for (const b of g.b) key.set(b, `at\u0000${site(b)}`);
  // A loop can split into many statements. Count each destination once per source
  // statement, even if thousands of its pieces share the result.
  const destination = new Map<string, string>();
  for (const [from, to] of goes) {
    let best: string | undefined;
    for (const [s, n] of to) if (best === undefined || n > to.get(best)!) best = s;
    destination.set(from, best === undefined ? `gone\u0000${from}` : `at\u0000${best}`);
  }
  for (const a of sources) key.set(a, destination.get(site(a))!);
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
      if (was && partner.get(was) !== b) remove(was);
    }
  }
  const rekey = (map: Map<string, unknown>, renames: ReadonlyMap<string, string>): void => {
    const held: [string, unknown][] = [];
    for (const [id, k] of renames) {
      if (id === k || !map.has(id)) continue;
      held.push([k, map.get(id)!]);
      map.delete(id);
    }
    for (const [k, v] of held) map.set(k, v);
  };
  for (const [s, renames] of [
    [A, moves],
    [B, aliases],
  ] as const) {
    for (const m of [s.kind, s.name, s.fp, s.stmt, s.rows, s.bodies, s.instance, s.at, s.size])
      rekey(m as Map<string, unknown>, renames);
    // `unknown` follows the pairing too (AF27): a paired piece is one entry, a removed one its own.
    s.unknown = s.unknown.map((u) => ({ ...u, id: renames.get(u.id) ?? u.id }));
  }
  return { key, displayIds };
}

function buildChanges(
  A: Side,
  B: Side,
  diff: PlanDiff,
  report: ImpactReport,
  areas: DiffAreas,
  displayIds?: ReadonlyMap<string, string>,
): void {
  // 1. Bound names: a changed binding, then (at most one pass per name) any name whose
  // bindings read a changed one. `before`/`after` are the `let` text as written, when there is
  // one in the compiled source.
  const letNames = [...new Set([...A.lets.keys(), ...B.lets.keys()])].sort(cmp);
  const lets = new Map<string, ImpactLet>();
  const texts = (n: string): Pick<ImpactLet, "before" | "after"> => {
    const a = textOf(A.lets.get(n));
    const b = textOf(B.lets.get(n));
    return { ...(a !== undefined ? { before: a } : {}), ...(b !== undefined ? { after: b } : {}) };
  };
  for (const n of letNames) if (A.lets.get(n)?.key !== B.lets.get(n)?.key) lets.set(n, { name: n, ...texts(n) });
  for (let pass = 0; pass < letNames.length; pass++) {
    let grew = false;
    for (const n of letNames) {
      if (lets.has(n)) continue;
      const reads = [...(B.lets.get(n)?.reads ?? [])].filter((r) => lets.has(r)).sort(cmp);
      if (reads.length === 0) continue;
      lets.set(n, { name: n, ...texts(n), reads });
      grew = true;
    }
    if (!grew) break;
  }
  report.lets = [...lets.values()].sort((x, y) => cmp(x.name, y.name));

  // 2. Element and wall changes, by id (internal ids stay internal: `name` is what is shown).
  const nodes = new Map<string, Node>();
  const detail = new Map<string, string>();
  const roomById = new Map(diff.rooms.map((r) => [r.id, r]));
  // The rooms the diff paired for a room row it reported (RM9.46): the row's own two rooms.
  const pairOf = (id: string) => {
    const r = roomById.get(id);
    return r ? areas.pairs.get(r) : undefined;
  };
  const openingById = new Map(diff.openings.map((o) => [`${o.kind}\u0000${o.id}`, o]));
  const wallByKey = new Map<string, WallChange>();
  for (const w of diff.walls) wallByKey.set(w.id ?? `\u0000${w.name}`, w);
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
      set(r.change, roomDetail(r), r.change === "moved" ? roomDetail(r) : r.change);
      continue;
    }
    if (kind === "wall") {
      // A wall changes only as `diffPlans` sees it: its points, arcs, closure or thickness
      // (and appearing or vanishing). The openings cut into it are theirs, never the wall's.
      const derived = (inB ? B : A).derived.has(id);
      const w = wallByKey.get(derived ? `\u0000${B.name.get(id) ?? A.name.get(id)}` : id);
      if (w) set(w.change, wallDetail(w), w.change === "moved" ? wallDetail(w) : w.change);
      continue;
    }
    if (!inA || !inB) {
      set(inB ? "added" : "removed", inB ? "added" : "removed");
      continue;
    }
    const o = openingById.get(`${kind}\u0000${id}`);
    if (o && (o.change === "resized" || o.change === "rehosted")) {
      set(
        o.change,
        openingDetail(o),
        o.change === "resized" ? `width ${mm(o.widthBeforeMm!)} → ${mm(o.widthAfterMm!)}` : "re-hosted",
      );
      continue;
    }
    if (A.fp.get(id) === B.fp.get(id)) continue;
    const pa = A.at.get(id);
    const pb = B.at.get(id);
    const sa = A.size.get(id);
    const sb = B.size.get(id);
    if (kind !== "room" && sa && sb && (sa.w !== sb.w || sa.h !== sb.h))
      set("resized", `resized (${mm(sa.w)} × ${mm(sa.h)} → ${mm(sb.w)} × ${mm(sb.h)})`, "resized");
    else if (kind !== "room" && pa && pb && (pa.x !== pb.x || pa.y !== pb.y)) {
      const d = `moved ${offsetPhrase({ dx: pb.x - pa.x, dy: pb.y - pa.y })}`;
      set("moved", d);
    } else set("changed", "changed");
  }

  const nameOfId = (id: string): string => B.name.get(id) ?? A.name.get(id) ?? id;
  const isLetNode = (k: string): boolean => k.startsWith("let\u0000");
  const letBrief = (n: string): string => {
    return letChangePhrase(lets.get(n)!);
  };
  const axisChanged = (label: string): boolean => A.axes.get(label) !== B.axes.get(label);
  /** A node changed in geometry or value (a relabel does not count). */
  const moves = (key: string): boolean => {
    if (isLetNode(key)) return lets.has(key.slice(4));
    if (key.startsWith("axis\u0000")) return axisChanged(key.slice(5));
    const n = nodes.get(key);
    return n !== undefined && n.change !== "relabeled";
  };
  const brief = (key: string): string => {
    if (isLetNode(key)) return letBrief(key.slice(4));
    if (key.startsWith("axis\u0000")) return "moved";
    return nodes.get(key)!.brief;
  };
  const display = (key: string): string => {
    if (isLetNode(key)) return key.slice(4);
    if (key.startsWith("axis\u0000")) return `axis ${key.slice(5)}`;
    return nameOfId(key);
  };
  const unknownAfter = new Set(B.unknown.map((u) => u.id));
  const placeOf = (path: string): PlaceReads | undefined => B.places.get(path) ?? A.places.get(path);
  /** A node's dependency edges in a fixed order: on, host, axes, params, joins. */
  const edges = (key: string): Array<{ via: ImpactStep["via"]; key: string }> => {
    const out: Array<{ via: ImpactStep["via"]; key: string }> = [];
    if (isLetNode(key)) {
      for (const r of lets.get(key.slice(4))?.reads ?? []) out.push({ via: "param", key: `let\u0000${r}` });
      return out;
    }
    if (key.startsWith("axis\u0000")) return out;
    // The before side's row only for an element the after side does not list as unknown (AF27):
    // an unknown element has no proven edge, so nothing it once read can hold it.
    const row = B.rows.get(key) ?? (unknownAfter.has(key) ? undefined : A.rows.get(key));
    const drow = B.derivedRows.get(key) ?? A.derivedRows.get(key);
    for (const id of row?.on ?? drow?.on ?? []) if (id !== row?.hostWallId) out.push({ via: "on", key: id });
    if (row?.hostWallId !== undefined) out.push({ via: "host", key: row.hostWallId });
    for (const a of row?.axes ?? []) out.push({ via: "axis", key: `axis\u0000${a}` });
    // Inside a placed instance, a name that is a component parameter of an enclosing instance
    // stands for what THAT instance's argument reads (resolved outwards, one instance level
    // per step, so bounded by the path's depth); any other name is the plan-wide binding. The
    // instance's own `place … at` (and each enclosing one's) moves every element in it.
    const inst = B.instance.get(key) ?? A.instance.get(key);
    const params = new Set<string>();
    const resolve = (name: string, path: string): void => {
      for (let cur = path; cur !== ""; cur = parentPath(cur)) {
        const arg = placeOf(cur)?.args.get(name);
        if (arg) {
          for (const r of arg) resolve(r, parentPath(cur));
          return;
        }
      }
      params.add(name);
    };
    for (const p of row?.params ?? drow?.params ?? []) resolve(p, inst ?? "");
    for (let cur = inst ?? ""; cur !== ""; cur = parentPath(cur))
      for (const r of placeOf(cur)?.at ?? []) resolve(r, parentPath(cur));
    for (const p of [...params].sort(cmp)) if (lets.has(p)) out.push({ via: "param", key: `let\u0000${p}` });
    const kind = B.kind.get(key) ?? A.kind.get(key);
    const o = kind ? openingById.get(`${kind}\u0000${key}`) : undefined;
    if (o?.betweenBefore !== undefined)
      for (const r of [...new Set([...o.betweenBefore, ...(o.between ?? [])])].sort(cmp))
        out.push({ via: "joins", key: r });
    return out;
  };
  const edited = (key: string): boolean => {
    if (isLetNode(key) || key.startsWith("axis\u0000")) return false;
    const a = A.stmt.get(key);
    const b = B.stmt.get(key);
    if (a === undefined && b === undefined) return false;
    return a !== b;
  };

  /** How a node is a root of a chain, or undefined when it is not one. */
  const rootOf = (key: string): ImpactChange["root"] | undefined => {
    if (edited(key)) return "edited";
    if (isLetNode(key)) return lets.get(key.slice(4))!.reads ? undefined : "let";
    if (key.startsWith("axis\u0000")) return "axis";
    return undefined;
  };
  // Which edge each node's chain takes: the first (in `edges` order) whose target reaches a
  // root, else the first that changed at all (the chain then ends `unexplained`). Memoised, so
  // every node is searched once whichever element's chain reaches it: O(nodes x edges) in all.
  // A node already on the search path is skipped, so a cycle terminates (deterministically).
  const reaches = new Map<string, boolean>();
  const nextOf = new Map<string, { via: ImpactStep["via"]; key: string } | undefined>();
  const onPath = new Set<string>();
  const reach = (key: string): boolean => {
    const memo = reaches.get(key);
    if (memo !== undefined) return memo;
    if (rootOf(key) !== undefined) {
      reaches.set(key, true);
      return true;
    }
    onPath.add(key);
    let first: { via: ImpactStep["via"]; key: string } | undefined;
    let found: typeof first;
    for (const e of edges(key)) {
      if (onPath.has(e.key) || !moves(e.key)) continue;
      first ??= e;
      if (reach(e.key)) {
        found = e;
        break;
      }
    }
    onPath.delete(key);
    nextOf.set(key, found ?? first);
    reaches.set(key, found !== undefined);
    return found !== undefined;
  };

  for (const id of ids) {
    const n = nodes.get(id);
    if (!n) continue;
    const why: ImpactStep[] = [];
    const seen = new Set<string>([id]);
    let cur = id;
    let root: ImpactChange["root"] = "unexplained";
    let truncated = false;
    for (;;) {
      const r = rootOf(cur);
      if (r !== undefined) {
        root = r;
        break;
      }
      reach(cur);
      const next = nextOf.get(cur);
      if (!next || seen.has(next.key)) break;
      if (why.length >= MAX_WHY_DEPTH) {
        truncated = true;
        break;
      }
      seen.add(next.key);
      why.push({ via: next.via, name: display(next.key), change: brief(next.key) });
      cur = next.key;
    }
    const derived = B.derived.has(id) || (!B.kind.has(id) && A.derived.has(id));
    const kind = B.kind.get(id) ?? A.kind.get(id)!;
    report.changed.push({
      name: nameOfId(id),
      ...(derived ? {} : { id: displayIds?.get(id) ?? id }),
      kind,
      ...(derived ? { derived: true as const } : {}),
      change: n.change,
      detail: detail.get(id)!,
      why,
      root,
      ...(truncated ? { truncated: true as const } : {}),
      // A room's areas (RM9.46), appended after every earlier key.
      ...(kind === "room" ? roomAreas(id, n.change, pairOf(id), areas) : {}),
    });
  }

  // 3. Held: on both sides, unchanged, with a direct dependency that changed, or a room edge
  // it lay on (before) whose line moved (PS4.5).
  const contactSteps = (id: string): ImpactStep[] => {
    const out: ImpactStep[] = [];
    for (const c of unknownAfter.has(id) ? [] : (A.rows.get(id)?.contacts ?? [])) {
      const ra = A.rooms.get(c.room);
      const rb = B.rooms.get(c.room);
      const la = ra && roomEdgeLine(ra, c.edge);
      const lb = rb && roomEdgeLine(rb, c.edge);
      const body = B.bodies.get(id);
      if (!la || !lb || !body) continue;
      const d = keepHalfOf(lb.at - la.at);
      // The edge moved; the element must still stand exactly on the line it lay on.
      if (d === 0 || !liesOnLine(body, la.axis, la.at)) continue;
      const dir = la.axis === "x" ? (d > 0 ? "right" : "left") : d > 0 ? "down" : "up";
      out.push({
        via: "contact",
        name: `${nameOfId(c.room)}.${c.edge}`,
        change: `moved ${fmtHalfLattice(Math.abs(d))} mm ${dir}`,
        contact: {
          room: c.room,
          edge: c.edge,
          axis: la.axis,
          stayed_mm: mmNumber(keepHalfOf(la.at)),
          moved_to_mm: mmNumber(keepHalfOf(lb.at)),
          gap_mm: mmNumber(Math.abs(d)),
        },
      });
    }
    return out;
  };
  for (const id of ids) {
    if (nodes.has(id) || !A.kind.has(id) || !B.kind.has(id)) continue;
    // Exactly unchanged, not merely within `diffPlans`' tolerance: an element that moved a few mm
    // with what it reads followed it, so it is not held (PS4.5 red team).
    if (A.fp.get(id) !== B.fp.get(id)) continue;
    const because: ImpactStep[] = [
      ...edges(id)
        .filter((e) => e.via !== "joins" && moves(e.key))
        .map((e) => ({ via: e.via, name: display(e.key), change: brief(e.key) })),
      ...contactSteps(id),
    ];
    if (because.length === 0) continue;
    const derived = B.derived.has(id);
    report.held.push({
      name: nameOfId(id),
      ...(derived ? {} : { id: displayIds?.get(id) ?? id }),
      kind: B.kind.get(id)!,
      ...(derived ? { derived: true as const } : {}),
      because,
    });
  }
  report.changed.sort((x, y) => cmp(x.name, y.name) || cmp(x.change, y.change));
  report.held.sort((x, y) => cmp(x.name, y.name));
}

// ---------------------------------------------------------------------------------------
// Diagnostics delta

/** The element whose statement contains `d`'s span (the narrowest; the first in element
 *  order on a tie, e.g. the instances of one loop body). */
function elementOf(side: Side, d: Diagnostic): ResolvedElement | undefined {
  const s = d.span;
  if (!s || d.file !== undefined) return undefined;
  let best: ResolvedElement | undefined;
  for (const e of side.allElements) {
    const es = e.span;
    if (!es || e._file !== undefined || es.start > s.start || es.end < s.end) continue;
    if (!best || es.end - es.start < best.span!.end - best.span!.start) best = e;
  }
  return best;
}

/** A broken hard keep's compile code, which `keeps` reports instead. */
const KEEP_CODE = "W_KEEP_VIOLATED";

/** `keys` is how unnamed furniture is keyed ({@link alignFurniture}), so that a
 *  finding follows its piece through a renumbering. */
function diagnosticDelta(
  A: Side,
  B: Side,
  dropKeeps: boolean,
  keys?: ReadonlyMap<ResolvedElement, string>,
): ImpactReport["diagnostics"] {
  // Only the lowest storeys' pieces were paired. A storey above keeps the names, and so does every
  // storey when the lowest one is not the same on both sides.
  const lowest = (side: Side): number | undefined => side.levels.find((l) => l.ir === side.ir)?.level;
  const paired = lowest(A) === lowest(B) ? keys : undefined;
  const project = (side: Side): Array<{ key: string; out: ImpactDiagnostic }> =>
    side.diagnostics
      .filter(({ d, channel }) => !(dropKeeps && channel === "compile" && d.code === KEEP_CODE))
      .map(({ d, channel }) => {
        const e = elementOf(side, d);
        const element = e && nameOf(e).name;
        const same = (e && (d.level === undefined || d.level === lowest(side)) && paired?.get(e)) || element;
        const out: ImpactDiagnostic = {
          code: d.code ?? "",
          severity: d.severity,
          ...(element !== undefined ? { element } : {}),
          message: d.message,
          ...(d.level !== undefined ? { level: d.level } : {}),
          channel,
        };
        return { key: `${channel}\u0000${out.code}\u0000${same ?? ""}\u0000${d.level ?? ""}`, out };
      });
  const a = project(A);
  const b = project(B);
  const count = (xs: typeof a): Map<string, number> => {
    const m = new Map<string, number>();
    for (const x of xs) m.set(x.key, (m.get(x.key) ?? 0) + 1);
    return m;
  };
  const ca = count(a);
  const cb = count(b);
  let unchanged = 0;
  for (const [k, n] of ca) unchanged += Math.min(n, cb.get(k) ?? 0);
  /** The entries of `xs` past the other side's count of their key (the later ones). */
  const extra = (xs: typeof a, other: Map<string, number>): ImpactDiagnostic[] => {
    const seen = new Map<string, number>();
    const out: ImpactDiagnostic[] = [];
    for (const x of xs) {
      const n = (seen.get(x.key) ?? 0) + 1;
      seen.set(x.key, n);
      if (n > (other.get(x.key) ?? 0)) out.push(x.out);
    }
    return out.sort(
      (p, q) =>
        cmp(p.element ?? "", q.element ?? "") ||
        cmp(p.code, q.code) ||
        (p.level ?? 0) - (q.level ?? 0) ||
        cmp(p.message, q.message),
    );
  };
  return { broke: extra(b, ca), healed: extra(a, cb), unchanged_count: unchanged };
}

// ---------------------------------------------------------------------------------------
// Keeps (PS4.3 design §6, R15)

/** What a keep reads of an element, and nothing else: a wall's points, arcs, closure and
 *  thickness; a room's corner, size, polygon or circle; any other element's position, size and
 *  width. A door sliding along a wall is not a change of the wall a keep names, nor is a relabel. */
function keepReads(e: object): string {
  const r = e as Record<string, unknown>;
  const pick = (ks: readonly string[]): Record<string, unknown> => {
    const out: Record<string, unknown> = {};
    for (const k of ks) if (r[k] !== undefined) out[k] = r[k];
    return out;
  };
  if (r.kind === "wall" || "points" in r) return keyOf(pick(["points", "arcs", "closed", "thickness"]));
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

/** One side's view of its keeps' targets: per storey (`""` for a single-storey plan), what a
 *  keep reads of each element, built once per storey on first use. */
function targetReader(side: Side): (level: number | undefined, id: string) => string | undefined {
  const byLevel = new Map<string, Map<string, string>>();
  return (level, id) => {
    const k = level === undefined ? "" : String(level);
    let m = byLevel.get(k);
    if (!m) {
      const ir =
        level === undefined
          ? side.levels.length === 0
            ? side.ir
            : null
          : side.levels.find((l) => l.level === level)?.ir;
      m = ir ? storeyFacts(ir) : new Map();
      byLevel.set(k, m);
    }
    return m.get(id);
  };
}

/**
 * The `keeps` section: match by (storey, text, occurrence index), classify, and name the
 * targets that changed. Linear in the keeps and their targets, plus one pass over each storey's
 * elements the first time a keep on it is read.
 *
 * A keep whose grade differs between the sides (an `if` choosing the grade) is classified by
 * the hard channel when either side is a broken hard keep: `broke` when it is one after,
 * `healed` when it was one before and is not after, so a `W_KEEP_VIOLATED` never appears or
 * vanishes unreported; its row carries `grade: { before, after }`.
 */
function keepDelta(A: Side, B: Side): ImpactKeeps {
  const keyed = (
    rs: readonly KeepResult[] | undefined,
  ): Array<{ key: string; base: string; n: number; r: KeepResult }> => {
    const seen = new Map<string, number>();
    return (rs ?? []).map((r) => {
      const base = `${r.level ?? ""}\u0000${r.keep}`;
      const n = seen.get(base) ?? 0;
      seen.set(base, n + 1);
      return { key: `${base}\u0000${n}`, base, n, r };
    });
  };
  const a = keyed(A.keeps);
  const b = keyed(B.keeps);
  const before = new Map(a.map((x) => [x.key, x.r]));
  const afterKeys = new Set(b.map((x) => x.key));
  const readA = targetReader(A);
  const readB = targetReader(B);
  /** The targets of `r` whose element differs between the sides, on the storeys it reads. */
  const changedOf = (r: KeepResult): string[] => {
    const out: string[] = [];
    const levels = r.levels ?? [r.level];
    for (const ref of keepRefsOf(r.node)) {
      const name = ref.t === "axis" ? `axis ${ref.label}` : ref.t === "room" ? ref.room : ref.id;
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
    x: { base: string; n: number; r: KeepResult },
    grade: KeepImpact["grade"],
    residual: KeepImpact["residual_mm"],
  ): KeepImpact => {
    const { r } = x;
    const span = r.node.span;
    return {
      keep: r.keep,
      grade,
      ...(r.level !== undefined ? { level: r.level } : {}),
      occurrence: x.n + 1,
      residual_mm: residual,
      ...(r.at ? { at: r.at } : {}),
      changed: changedOf(r),
      ...(span ? { span: [span.start, span.end] as [number, number] } : {}),
    };
  };
  const brokenHard = (r: KeepResult): boolean => r.grade === "hard" && !r.holds;
  const out: ImpactKeeps = { broke: [], held: [], healed: [], added: [], removed: [], unchanged_count: 0 };
  for (const x of b) {
    const { key, r } = x;
    const p = before.get(key);
    if (!p) {
      out.added.push(row(x, r.grade, { after: mmNumber(r.h) }));
      continue;
    }
    const residual = { before: mmNumber(p.h), after: mmNumber(r.h) };
    const moved = p.h !== r.h;
    const flipped = p.grade !== r.grade;
    const grade: KeepImpact["grade"] = flipped ? { before: p.grade, after: r.grade } : r.grade;
    if (flipped && brokenHard(r)) out.broke.push(row(x, grade, residual));
    else if (flipped && brokenHard(p)) out.healed.push(row(x, grade, residual));
    else if (!r.holds && (p.holds || moved)) out.broke.push(row(x, grade, residual));
    else if (r.holds && !p.holds) out.healed.push(row(x, grade, residual));
    else if (r.holds && p.holds) {
      const k = row(x, grade, residual);
      if (k.changed.length > 0 || moved) out.held.push(k);
      else out.unchanged_count++;
    } else out.unchanged_count++;
  }
  for (const x of a) if (!afterKeys.has(x.key)) out.removed.push(row(x, x.r.grade, { before: mmNumber(x.r.h) }));
  return out;
}

/** `keep <text> (<grade>[, level n][, occurrence n > 1]): residual <before> → <after> mm[ at
 *  <target>[, level n, <edge> edge]]`. */
function keepLine(k: KeepImpact): string {
  const mm = (v: number | undefined): string => fmtHalfLattice(Math.round((v ?? 0) * 2000));
  const where = k.at
    ? ` at ${k.at.target}${k.at.level !== undefined ? `, level ${k.at.level}` : ""}${k.at.edge !== undefined ? `, ${k.at.edge} edge` : ""}`
    : "";
  const residual =
    k.residual_mm.before === undefined
      ? `added, residual ${mm(k.residual_mm.after)} mm`
      : k.residual_mm.after === undefined
        ? `removed, residual was ${mm(k.residual_mm.before)} mm`
        : `residual ${mm(k.residual_mm.before)} → ${mm(k.residual_mm.after)} mm`;
  const grade = typeof k.grade === "string" ? k.grade : `${k.grade.before} → ${k.grade.after}`;
  const level = k.level !== undefined ? `, level ${k.level}` : "";
  const occurrence = k.occurrence > 1 ? `, occurrence ${k.occurrence}` : "";
  return `  keep ${k.keep} (${grade}${level}${occurrence}): ${residual}${where}`;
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
  const tail = deps.length > 0 ? `; what it depends on changed: ${deps.map(stepPhrase).join(", ")}` : "";
  return `stayed${clauses.length > 0 ? ` ${clauses.join(" and ")}` : ""}${tail}`;
}

/** `room a`, or a derived element's phrase alone (it already says what it is). */
const who = (x: { kind: string; name: string; derived?: true }): string => (x.derived ? x.name : `${x.kind} ${x.name}`);

function summaryOf(r: ImpactReport): string[] {
  const out: string[] = [];
  if (!r.ok)
    out.push(
      "Not compared: a side does not resolve; its errors are under Broke (or unchanged, when both sides have them)",
    );
  const head = (title: string, n: number): void => {
    out.push(`${title} (${n})${n === 0 ? ": none" : ":"}`);
  };
  if (r.lets.length > 0) {
    head("Lets", r.lets.length);
    for (const l of r.lets) out.push(`  ${l.name}: ${letChangePhrase(l)}`);
  }
  head("Changed", r.changed.length);
  for (const c of r.changed) {
    out.push(`  ${who(c)} ${c.detail}`);
    const chain = c.why.map(stepPhrase).join(" ← ");
    const end =
      c.root === "edited"
        ? `${c.why.length === 0 ? "its own statement" : "that statement"} was edited`
        : c.root === "unexplained"
          ? "no recorded dependency reaches a change"
          : "";
    out.push(`    why: ${[chain, end].filter((x) => x !== "").join("; ")}${c.truncated ? " (truncated)" : ""}`);
  }
  head("Held", r.held.length);
  for (const h of r.held) out.push(`  ${who(h)} ${heldPhrase(h)}`);
  if (r.contacts_truncated)
    out.push("  (contacts truncated on the before side: too many room edges; held may be incomplete)");
  if (r.unknown) {
    head("Unknown dependencies", r.unknown.length);
    for (const u of r.unknown)
      out.push(`  ${u.id} (${u.kind}, ${u.side}): ${u.reason}, so what it depends on is unknown`);
  }
  const diag = (title: string, ds: ImpactDiagnostic[]): void => {
    head(title, ds.length);
    for (const d of ds)
      out.push(
        `  ${d.code}${d.element !== undefined ? ` on ${d.element}` : ""}${d.level !== undefined ? ` (level ${d.level})` : ""}: ${d.message}`,
      );
  };
  diag("Broke", r.diagnostics.broke);
  diag("Healed", r.diagnostics.healed);
  out.push(`Unchanged diagnostics: ${r.diagnostics.unchanged_count}`);
  if (r.keeps) {
    const keeps = (title: string, ks: KeepImpact[], always: boolean): void => {
      if (!always && ks.length === 0) return;
      head(title, ks.length);
      for (const k of ks) {
        out.push(keepLine(k));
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
    out.push(
      `Locked (${l.locked.length}): ${!l.checked ? "not checked, a side does not resolve" : l.ok ? "none changed" : `${l.violations.length} changed, ${l.refused.length} refused`}`,
    );
    for (const v of l.violations) out.push(`  ${v.code}: ${v.message}`);
    for (const f of l.refused) out.push(`  ${f.code}: ${f.message} ${f.hint}`);
  }
  return out;
}

// ---------------------------------------------------------------------------------------
// `--set NAME=value`

/** The result of {@link applyLetOverride}. */
export type LetOverride =
  | { ok: true; source: string; name: string; before: string; after: string }
  | { ok: false; diagnostics: Diagnostic[] };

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
