/**
 * `describe --facts depends` (plan-soundness card PS4.1): per element, what it is derived
 * from. Opt-in; a summary that does not ask for it is unchanged by a byte.
 *
 * - `on`: the ids the element's resolution read. A relational room's reference room; the room
 *   before it in its `strip` (RM9.458), which it is laid out from; the
 *   rooms of `between A and B`; the room of `on <room>.<edge>`, `against <room>.<edge>` and
 *   `segment containing <room>.<edge>`; a `facing` target; the room of `in <room> anchor|
 *   centered`, and of `in <room>` on an `against wall` piece with no `side` (the side is
 *   inferred from it); `swing into <room>`; a pairwise wall's rooms; a measured corner's supporting wall; `dim radius|diameter`'s
 *   element; every room whose datum (`r.top|bottom|left|right|cx|cy`, or a compass alias) one
 *   of its expressions or `from <room>.<edge>` reads; and every AUTHORED host or backing wall
 *   (an opening's host, an `against wall` piece's wall, the walls a `roof overhang` follows).
 * - `axes`: the positioning-axis labels it is placed at (`at axis <label>`, ADR 0028 §5, or `axis.3`),
 *   sorted. Always present, empty when it reads none, like `on` and `params`.
 * - `hostWallId`: a single host or backing wall, authored or derived, including `wall (ring)`.
 * - `hostWallIds`: only on a `roof overhang` listing two or more walls. It replaces `hostWallId`
 *   and keeps the resolved ids in traversal order, while `on` sorts them.
 * - `params`: the bound names its expressions read (a `let`, a module `let`, a component or
 *   function parameter, a `for` variable), and the user functions it calls. Direct reads
 *   only: a `let` that reads another `let` is not followed (shadowing and reassignment make a
 *   static chain ambiguous, and `arch impact` twin-compiles anyway). A room in a `strip` reads
 *   its own clauses and what the strip gives it: `at`, the shared `height`/`width` when it writes
 *   none, and `gap` when a room comes before it.
 *
 * **A derived wall** (ADR 0028 §3, as amended by PS4.1) has no author-facing id, and
 * `describe()` prints its internal name only in `derived_walls[]`, in `heights.walls[]` and as
 * the `hostWallId` of an element hosted on or backed onto one. So `on` never holds one: the
 * element names it as `hostWallId`, and the rooms that produced it are listed ONCE, in its own
 * row of `depends.derived_walls[]` (keyed by `name` exactly as `heights.walls[]` keys them),
 * never copied into every piece backed onto it.
 *
 * Read from the linked AST (the names as written, in the frame of the statement, then
 * namespaced by the element's instance path exactly as `frame.ts`'s `nsId` does) and from
 * the resolved IR (hosts, derived walls). Post-resolve and outside the evaluator: each
 * statement is walked once (memoised), so the work and the output are linear in the AST, the
 * elements and the derived walls, plus the ids and names listed. Those can repeat: every piece an
 * authored wall cuts a derived run into lists the same rooms and the same cutting walls (2,498
 * cuts: 6.2 million ids, card RM9.506), and every element of a loop body the same names. So a list
 * is worked out once per statement or per run, and each copy a row takes is charged to a step meter
 * of the fact's own BEFORE it is made, one step per character JSON prints of it (its quotes and
 * comma included). The storeys of a plan share one `MAX_EVAL_STEPS`. A row whose lists do not fit
 * in what is left keeps what identifies it and empties `on`, `params` and `axes`. A roof always keeps
 * its `hostWallId` or full `hostWallIds` for the 3D preview. Other rows keep `hostWallId` if it fits.
 * The row and the storey's fact say `omitted: "budget"`. A later, shorter row may still fit. Rows are
 * charged in resolve order, the elements before the derived walls, and the keeps' `constrains`
 * (`keep-facts.ts`) after every storey's rows. A row's contacts are charged with it.
 *
 * - `contacts` (PS4.5, `./contacts.ts`): on an authored wall and a furniture piece, the
 *   rectangular rooms' edges it lies ON (a straight segment's centreline, a piece's back edge,
 *   collinear on the lattice and overlapping), less the rooms already in its `on` (those it
 *   follows). Present only when non-empty, so a plan with no contact is unchanged by a byte.
 *   It is what lets `arch impact` report an element written at fixed coordinates as `held`
 *   when a room edge it lay on moves and it does not. A derived wall has none: it follows.
 *
 * **A plugin's element** (AF27), of a new kind or of a built-in kind replaced by a def with its
 * own `resolve` (`pluginDefOf`; a wrapper keeping the built-in `resolve` is read as the built-in
 * is), is opaque to the core: what its statement reads is what its `ElementDef.reads` declares
 * (its expressions, read as above, and the ids it names), the whole truth for the statement. One that declares none, whose
 * declaration is malformed (an id naming no element of the storey included), or whose element
 * carries no span that finds its statement has no row in `elements`: nothing proves what it
 * depends on, so it is listed in `unknown` with the reason (and its span, when its statement was
 * found), never given empty lists that would read as "depends on nothing". `unknown` is present
 * only when non-empty, so a plan without such an element is unchanged by a byte.
 *
 * `--view` cannot reach it: `describe()` never sees a view, and nothing here reads one.
 * Heights are not dependencies: no element's position reads a height, and a height clause's
 * own names (`height h`, `head hd`, `sill s`) are read only by that element, so they appear
 * in its `params` like any other expression it reads, and nowhere in `on`.
 */

import { noteAnalysisSteps } from "../analysis-steps.js";
import type {
  ComponentDef,
  PlanNode,
  Statement,
  StripNode,
  StripRoomChild,
  WallsFromRoomsNode,
  WallsPairClause,
} from "../ast.js";
import { hasStatementRow, statementReads } from "../cursor-reads.js";
import { statementBodies } from "../cursor-walk.js";
import { type Calls, calledIn, moduleBindings } from "../import.js";
import type { Span } from "../diagnostics.js";

import { chargeSteps, currentSteps, type Expr, MAX_EVAL_STEPS, tryChargeSteps, withStepMeter } from "../expr.js";
import type {
  DerivedWallRow,
  RFurniture,
  ResolvedElement,
  ResolvedPlan,
  RRoof,
  RRoom,
  RWall,
  RWallsFromRooms,
} from "../ir.js";
import { pluginStatements } from "../while-deprecation.js";
import { BUILTIN_REGISTRY, type ElementDef, pluginDefOf } from "../registry.js";
import { isPluginElement, wallFaceSupports, wallRoomSource } from "../ir/side-tables.js";
import { clearInputOf } from "../room-clear.js";
import { type ContactFact, contactIndex } from "./contacts.js";
import type { KeepFact } from "./keep-facts.js";
import { type Reads, readsFrom, walkExprs } from "./statement-names.js";

/** One element's dependencies. */
export interface DependsEntry {
  id: string;
  kind: string;
  /** Ids it derives from, sorted, no repeats. Never a derived wall's internal name. */
  on: string[];
  /** Bound names its expressions read, sorted, no repeats. */
  params: string[];
  /** Positioning-axis labels it is placed at (`at axis <label>`, `axis.3`), sorted; empty when none. */
  axes: string[];
  /** The wall it is hosted on (a door, window or cased opening, as `access.edges[].hostWallId`)
   *  or backed onto (an `against wall` piece, a roof following a ring), authored or derived:
   *  the one place a derived wall's internal name appears in an element's row. */
  hostWallId?: string;
  /** All supporting walls of a listed roof, in traversal order, even when optional detail is omitted. */
  hostWallIds?: string[];
  /** The room edges an authored wall or a furniture piece lies on (`./contacts.ts`), less the
   *  rooms in `on`, sorted by room then edge; absent when it lies on none. */
  contacts?: ContactFact[];
  /** Its lists were not made (the fact's step budget is spent): `on`, `params` and `axes` are empty,
   *  `contacts` is absent, and so may `hostWallId` be (never a roof's); none of them says it depends on
   *  nothing. */
  omitted?: "budget";
}

/** One derived wall's dependencies (`name` as in `derived_walls[]` and `heights.walls[]`). */
export interface DerivedWallDepends {
  name: string;
  /** The rooms it is derived from, and an authored wall that took a span over from it. */
  on: string[];
  /** The names its thickness expression reads. */
  params: string[];
  /** Its lists were not made, as on {@link DependsEntry.omitted}. */
  omitted?: "budget";
}

/** An element whose dependencies could not be established after plugin input validation. */
export interface DependsUnknown {
  id: string;
  kind: string;
  /**
   * `reads-undeclared` means a required `ElementDef.reads` declaration is absent.
   * `reads-invalid` means the declaration is invalid or the built-in reader failed input
   * validation on a plugin statement without using `reads`. `no-statement`: its resolved element
   * carries no span that finds the statement it came from, so it has no `span` either.
   */
  reason: "reads-undeclared" | "reads-invalid" | "no-statement";
  /** Its statement's UTF-16 span (absent on `no-statement`), in `file` when imported. */
  span?: [number, number];
  file?: string;
}

/** `describe().depends`: present only when requested (`facts: ["depends"]`). */
export interface DependsFacts {
  /** Present only when a row below has it: the lists of those rows were not made, because the
   *  plan's rows ran past the step budget. */
  omitted?: "budget";
  /** Every element of the storey (but the `walls from rooms` statement itself and those in
   *  `unknown`), by id. */
  elements: DependsEntry[];
  /** Every wall `walls from rooms` derived on the storey, by name. */
  derived_walls: DerivedWallDepends[];
  /** Present (true) only when a contact was left out of some row: the storey's contact search
   *  ran past its probe budget, or an element touched more than 64 room edges (`./contacts.ts`). */
  contacts_truncated?: true;
  /** The elements whose dependencies could not be established, sorted by id,
   *  present only when there is one. */
  unknown?: DependsUnknown[];
  /** The plan's keeps as static facts (`./keep-facts.ts`), present only when it declares one:
   *  every keep on the top-level object, a storey's own on each `levels[]` entry. */
  keeps?: KeepFact[];
}

type ClauseHit = { stmt: WallsFromRoomsNode; pair: WallsPairClause };

/**
 * One `room` line of a `strip` (RM9.458), as two statements `reads` can read: the resolver expands
 * it to a room placed at computed numbers, so the names are only here.
 */
export interface StripRoom {
  /** What the strip gives the room, with no room in it: one object for every room given the same. */
  shared: StripNode;
  /** The room's own clauses: a strip of it alone, at 0. */
  own: StripNode;
  /** The room before it, which it starts from. */
  previous?: StripRoomChild;
}

/** The linked plan's statements, by the span (and file) every resolved element carries. */
export interface StatementIndex {
  /** Every component was read; `false` when the walk stopped short, so a row could miss a statement. */
  whole: boolean;
  statement(span: Span | undefined, file: string | undefined): Statement | undefined;
  clause(span: Span | undefined, file: string | undefined): ClauseHit | undefined;
  /** The `strip` line a room came from. `statement` finds none for it: the strip is the statement. */
  stripRoom(span: Span | undefined, file: string | undefined): StripRoom | undefined;
  /** What `s` reads; `undefined` when nothing proves it (a plugin with no `reads`), `null` when
   *  plugin input validation fails (`statementReads`). */
  reads(s: Statement): Reads | null | undefined;
  /** Whether an element of `kind` whose statement is not found may still be given a row: a
   *  kind the core reads itself, with no plugin def for it. */
  readable(kind: string): boolean;
  /** Whether elements of `kind` come from a def the core cannot read (`pluginDefOf`): their
   *  resolved shape is the plugin's, never read as the built-in's (AF27). */
  plugin(kind: string): boolean;
  /** Whether `kind` is the whole plan's, written beside the storeys and resolved on the lowest alone
   *  (`ElementDef.planLevelOnly`, the `section` mark). */
  planLevelOnly(kind: string): boolean;
}

const key = (span: Span, file: string | undefined): string => `${file ?? ""}\u0000${span.start}:${span.end}`;
const ZERO: Expr = { t: "num", value: 0 };

/** The rooms of `strip`, each with what it reads. `shared` has at most four variants (the first
 *  room or a later one, with its own cross size or without), so its reads are walked four times
 *  at most however many rooms there are. */
function stripRoomsOf(strip: StripNode): Array<[StripRoomChild, StripRoom]> {
  const { cross, ...rest } = strip;
  const variants = new Map<string, StripNode>();
  return strip.rooms.map((room, i) => {
    const variant = `${i > 0} ${room.cross !== undefined}`;
    let shared = variants.get(variant);
    if (!shared) {
      shared = {
        ...rest,
        rooms: [],
        gap: i > 0 ? strip.gap : ZERO,
        ...(cross !== undefined && room.cross === undefined ? { cross } : {}),
      };
      variants.set(variant, shared);
    }
    const own: StripNode = { ...rest, at: { x: ZERO, y: ZERO }, gap: ZERO, rooms: [room] };
    if (pluginStatements.has(strip)) pluginStatements.add(shared).add(own);
    return [room, { shared, own, ...(i > 0 ? { previous: strip.rooms[i - 1]! } : {}) }];
  });
}

/** The names a body calls, each once. */
const calledNames = new WeakMap<ComponentDef, ReadonlySet<string>>();
function namesCalled(c: ComponentDef): ReadonlySet<string> {
  let names = calledNames.get(c);
  if (!names) {
    const found = new Set<string>();
    const lists = [c.body];
    for (const list of lists)
      for (const s of list) {
        if (s.kind === "instance" || s.kind === "place") found.add(s.name);
        for (const children of statementBodies(s)) lists.push(children);
      }
    names = found;
    calledNames.set(c, names);
  }
  return names;
}

/** What reading the calls of one body again, from another place, costs for each name. */
const REREAD_STEPS = 16;

/**
 * Which component each call of a body runs, read once for each (component, place its calls are looked up):
 * a name that the body's own file does not have is its caller's, so two callers can give it two meanings
 * ({@link calledIn}). `next` gives the names to read from there, empty when that pair was read. Each reading
 * after a component's first is charged, and `false` once {@link MAX_EVAL_STEPS} are spent on them: files that
 * each have two ways to the next make a pair for every path.
 */
export function callReader(): (c: ComponentDef, calls: Calls) => ReadonlyMap<string, ComponentDef> | false {
  const read = new Map<ComponentDef, Set<Calls>>();
  let left = MAX_EVAL_STEPS;
  return (c, calls) => {
    const from = read.get(c);
    if (from?.has(calls)) return NO_CALLS;
    if (from) from.add(calls);
    else read.set(c, new Set([calls]));
    if (c.scope) return c.scope;
    // One of the compiled source calls the plan's own, which the walk has already.
    if (!moduleBindings(c)) return NO_CALLS;
    const names = namesCalled(c);
    if (from) {
      const steps = REREAD_STEPS * (1 + names.size);
      chargeSteps(steps);
      left -= steps;
      if (left < 0) return false;
    }
    const out = new Map<string, ComponentDef>();
    for (const name of names) {
      const def = calledIn(name, calls)?.def;
      if (def) out.set(name, def);
    }
    return out;
  };
}
const NO_CALLS: ReadonlyMap<string, ComponentDef> = new Map();

/** Visit each name in linked scope order, including aliases: the plan's, those of each whole file, and
 * those each body calls ({@link callReader}), with one suspended map cursor per open scope. `calls` is where
 * the component's own calls are looked up. A component is visited once for each name and each of those, so the
 * visitor owns the seen table and any charge for a definition; `"leave"` gives up the rest of a scope.
 * `false` when the walk stopped short, which only happens where no step meter runs. */
export function walkComponents(
  root: PlanNode["components"],
  visit: (c: ComponentDef, name: string, calls: Calls, owner: string) => unknown,
): boolean {
  const namesFrom = callReader();
  const frame = (at: Calls, names = at.comps, owner = "") => ({ at, owner, entries: names.entries() });
  const stack = [frame({ comps: root })];
  while (stack.length) {
    const { at, owner, entries } = stack[stack.length - 1]!;
    const item = entries.next();
    if (item.done) {
      stack.pop();
      continue;
    }
    const [name, c] = item.value;
    const { calls } = calledIn(name, at)!;
    if (visit(c, name, calls, owner) === "leave") {
      stack.pop();
      continue;
    }
    const names = namesFrom(c, calls);
    if (!names) return false;
    if (names.size) stack.push(frame(calls, names, c.file));
  }
  return true;
}

/** Index every statement of the linked plan: its body, its components, their nested scopes.
 *  `plugins` are the compile's (`CompileOptions.plugins`): a statement of a kind one of them
 *  defines with its own `resolve` reads what its `reads` declares (`pluginDefOf`). */
export function indexStatements(plan: PlanNode, plugins?: readonly ElementDef[]): StatementIndex {
  const byKey = new Map<string, Statement>();
  const clauses = new Map<string, ClauseHit>();
  const stripRooms = new Map<string, StripRoom>();
  const seen = new Set<ComponentDef>();
  const go = (body: readonly Statement[], file: string | undefined): void => {
    for (const s of body) {
      if (s.span && !byKey.has(key(s.span, file))) byKey.set(key(s.span, file), s);
      try {
        if (s.kind === "walls") for (const p of s.pairs ?? []) clauses.set(key(p.span, file), { stmt: s, pair: p });
        if (s.kind === "strip")
          for (const [r, at] of stripRoomsOf(s)) if (r.span) stripRooms.set(key(r.span, file), at);
      } catch (e) {
        // A plugin's statement without its clauses has none to index: `reads` answers for it.
        if (!pluginStatements.has(s)) throw e;
      }
      for (const b of statementBodies(s)) go(b, file);
    }
  };
  go(plan.body, undefined);
  const whole = walkComponents(plan.components, (c) => {
    if (seen.has(c)) return;
    seen.add(c);
    go(c.body, c.file);
  });
  const memo = new Map<Statement, Reads | null | undefined>();
  // The registry's rule (`pluginDefOf`), over the compile's plugins: the last of a kind wins.
  const byKind = new Map(plugins?.map((p) => [p.kind, p]));
  const pluginOf = (kind: string) => pluginDefOf({ byKind }, kind);
  return {
    whole,
    statement: (span, file) => (span ? byKey.get(key(span, file)) : undefined),
    clause: (span, file) => (span ? clauses.get(key(span, file)) : undefined),
    stripRoom: (span, file) => (span ? stripRooms.get(key(span, file)) : undefined),
    reads(s) {
      if (!memo.has(s)) {
        const plugin = pluginOf(s.kind);
        memo.set(s, readsFrom(s, statementReads(s, plugin), plugin));
      }
      return memo.get(s);
    },
    readable: (kind) => !pluginOf(kind) && hasStatementRow(kind),
    plugin: (kind) => pluginOf(kind) !== undefined,
    planLevelOnly: (kind) => (byKind.get(kind) ?? BUILTIN_REGISTRY.byKind.get(kind))?.planLevelOnly !== undefined,
  };
}

/** The bound names expressions read (a `let`, a parameter, a user function), minus built-ins
 *  and the names their own function literals bind; datums are not names. */
export function exprNames(exprs: readonly Expr[]): Set<string> {
  const names = new Set<string>();
  walkExprs(exprs, names, new Set());
  return names;
}

const sorted = (xs: Iterable<string>): string[] => [...new Set(xs)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

/** The rooms a `walls from rooms` statement derives from: its group's placed rooms less
 *  `except` (what a ring is drawn round). */
function roomSet(stmt: RWallsFromRooms, rooms: readonly RRoom[]): string[] {
  const ns = (id: string): string => (stmt._instance ? `${stmt._instance}.${id}` : id);
  const except = new Set(stmt.except.map(ns));
  return rooms
    .filter((r) => r._instance === stmt._instance && r._unplaced !== true && !except.has(r.id))
    .map((r) => r.id);
}

/** The steps a list costs: the characters JSON prints of it, each id with its quotes and comma. */
export const listSteps = (xs: Iterable<string>): number => {
  let n = 0;
  for (const x of xs) n += x.length + 3;
  return n;
};

/** The resolved lists are already paid for and retained whole. Reserve their print
 * cost before optional detail, even if that detail belongs to an earlier element.
 * A preceding storey may already have spent the budget. In that case no further
 * optional list can fit, but the roof still points to the same complete support. */
export function reserveRoofHosts(ir: ResolvedPlan, index: StatementIndex): void {
  if (index.plugin("roof")) return;
  for (const r of ir.elements) {
    if (r.kind !== "roof" || !r._wallRing) continue;
    if (!tryChargeSteps(listSteps(r._wallRing.ids))) {
      tryChargeSteps(MAX_EVAL_STEPS - currentSteps());
      return;
    }
  }
}

/** What JSON prints of a contact beside its room and edge: `{"room":"","edge":""},`. */
const CONTACT_CHARS = 22;

/** Lazily index the walls the tape touches. Equal faces remain separate reads,
 * even when the opening lands on a different body. A derived id stays internal.
 * Each fact pays once for the index, then for the ids and names in each row. */
export function jambReads(ir: ResolvedPlan, index: StatementIndex, fits: (steps: number) => boolean) {
  const walls = new Map<string, RWall>();
  const derived = new Map<string, Expr>();
  const names = new Map<Expr, Set<string>>();
  let indexed = false;
  const pair = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  return (e: ResolvedElement) => {
    const tape = e.kind === "door" || e.kind === "opening" || e.kind === "window" ? e._jamb : undefined;
    if (!tape?.face) return;
    if (!indexed) {
      if (!fits(ir.walls.length + ir.elements.length)) return null;
      for (const wall of ir.walls) walls.set(wall.id, wall);
      for (const s of ir.elements) {
        if (s.kind !== "walls") continue;
        const node = index.statement(s.span, s._file);
        if (node?.kind !== "walls") continue;
        const prefix = s._instance ? s._instance + "." : "";
        const pairs = new Map<string, Expr>();
        for (const p of node.pairs ?? []) {
          if (!fits(1)) return null;
          if (p.kind === "thickness") {
            if (!fits(2 * prefix.length + p.a.id.length + p.b.id.length + 1)) return null;
            pairs.set(pair(prefix + p.a.id, prefix + p.b.id), p.thickness);
          }
        }
        for (const w of s._derivedWalls) {
          const between = w._derived?.between;
          if (!fits(1 + listSteps(between ?? []))) return null;
          derived.set(w.id, between ? (pairs.get(pair(between[0], between[1])) ?? node.partition) : node.exterior);
        }
      }
      indexed = true;
    }
    const on = new Set<string>();
    const params = new Set<string>();
    if (!fits(1 + tape.faceWallIds.size)) return null;
    const add = (local: string) => {
      if (!fits(local.length + (e._instance?.length ?? 0) + 4)) return false;
      const id = e._instance ? `${e._instance}.${local}` : local;
      const wall = walls.get(id);
      if (!wall) return true;
      const node = index.statement(wall.span, wall._file);
      const thickness = derived.get(id) ?? (node?.kind === "wall" ? node.thickness : undefined);
      if (!wall._derived) on.add(id);
      if (thickness) {
        let read = names.get(thickness);
        if (!read) {
          read = exprNames([thickness]);
          names.set(thickness, read);
        }
        if (!fits(listSteps(read))) return false;
        for (const name of read) params.add(name);
      }
      return true;
    };
    for (const id of tape.faceWallIds) if (!add(id)) return null;
    if (tape.supportWallId && !add(tape.supportWallId)) return null;
    return { on, params };
  };
}

/** What one plan's `depends` rows have been charged so far, over the storeys read. */
export interface DependsSpent {
  steps: number;
}

/** The `depends` fact of one storey. `spent` is shared by the storeys of a plan, in level order. */
export function dependsFacts(
  ir: ResolvedPlan,
  index: StatementIndex,
  spent: DependsSpent = { steps: 0 },
): DependsFacts {
  const stopped: DependsFacts = { omitted: "budget", elements: [], derived_walls: [] };
  return index.whole ? onDependsBudget(spent, () => readDepends(ir, index), stopped) : stopped;
}

/** Run `read` on what is left of the plan's one budget for `depends`. It charges with
 *  `tryChargeSteps`, which refuses and never unwinds; `stopped` stands for a charge that would. */
export function onDependsBudget<T>(spent: DependsSpent, read: () => T, stopped: T): T {
  const run = withStepMeter(spent.steps, read);
  noteAnalysisSteps(run.used - spent.steps);
  spent.steps = run.used;
  return "value" in run ? run.value : stopped;
}

function readDepends(ir: ResolvedPlan, index: StatementIndex): DependsFacts {
  // A plugin's room is not read as a built-in room (AF27): `kind` is all the core knows of it.
  const rooms = ir.elements.filter((e): e is RRoom => e.kind === "room" && !index.plugin(e.kind));
  const roomIds = new Set(rooms.map((r) => r.id));
  const wallsById = new Map(ir.walls.map((w) => [w.id, w]));
  const statements = ir.elements.filter((e): e is RWallsFromRooms => e.kind === "walls");
  const ns = (e: { _instance?: string }) => (id: string) => (e._instance ? `${e._instance}.${id}` : id);
  /** The names a clause's width or thickness reads, walked once however many walls share it. */
  const widths = new Map<Expr | undefined, { names: ReadonlySet<string>; steps: number }>();
  const namesOfWidth = (e: Expr | undefined): { names: ReadonlySet<string>; steps: number } => {
    let w = widths.get(e);
    if (!w) {
      const names = exprNames(e ? [e] : []);
      w = { names, steps: listSteps(names) };
      widths.set(e, w);
    }
    return w;
  };

  const contacts = contactIndex(rooms);
  /** Every id an element of the storey or a wall carries: what a plugin's declared id must name. */
  const known = new Set([...ir.elements.map((e) => e.id), ...wallsById.keys()]);
  const elements: DependsEntry[] = [];
  const unknown: DependsUnknown[] = [];
  /** The room each strip line made. A strip's rooms resolve in its own order, so the line before
   *  is here by the time a line is read. A strip is never repeated (`E_STRIP_NEST`). */
  const roomOfLine = new Map<StripRoomChild, string>();
  let omitted = false;
  /** Whether a row's lists fit; the charge is made before any of them is. */
  const fits = (steps: number): boolean => {
    if (tryChargeSteps(steps)) return true;
    omitted = true;
    return false;
  };
  /** What a statement's reads cost to list once, by the reads (one object per statement). */
  const readSteps = new Map<Reads, { steps: number; ids: number }>();
  const stepsOfReads = (r: Reads, instance: string | undefined): number => {
    let s = readSteps.get(r);
    if (!s) {
      s = { steps: listSteps(r.names) + listSteps(r.axes) + listSteps(r.ids), ids: r.ids.size };
      readSteps.set(r, s);
    }
    return s.steps + (instance ? s.ids * (instance.length + 1) : 0);
  };
  /**
   * The names a room written `clear <W>x<D>` reads through its walls (ADR 0039): its centreline
   * size is the clear size plus half of each edge's wall, so it follows the thicknesses of its
   * group's `walls from rooms`. `exterior` where an edge took the exterior wall; where one took a
   * partition, `partition` and every `between … thickness` that names the room. Each statement's
   * pair clauses are indexed by room once, so a room's lookup is a map.
   */
  const clearWalls = new Map<string | undefined, { ast: WallsFromRoomsNode; pairs: Map<string, Expr[]> }>();
  for (const s of statements) {
    const ast = index.statement(s.span, s._file);
    if (ast?.kind !== "walls" || clearWalls.has(s._instance)) continue;
    const pairs = new Map<string, Expr[]>();
    for (const p of ast.pairs ?? []) {
      if (p.kind !== "thickness") continue;
      for (const id of [p.a.id, p.b.id]) {
        const of = pairs.get(id) ?? [];
        of.push(p.thickness);
        pairs.set(id, of);
      }
    }
    clearWalls.set(s._instance, { ast, pairs });
  }
  const clearReads = (room: RRoom): { names: ReadonlySet<string>; steps: number } | undefined => {
    const input = clearInputOf(room);
    const walls = input && clearWalls.get(room._instance);
    if (!walls) return undefined;
    const edges = Object.values(input.edges);
    const local = room._instance ? room.id.slice(room._instance.length + 1) : room.id;
    const exprs = [
      ...(edges.some((x) => x.as === "exterior") ? [walls.ast.exterior] : []),
      ...(edges.some((x) => x.as === "partition") ? [walls.ast.partition, ...(walls.pairs.get(local) ?? [])] : []),
    ];
    const names = new Set(exprs.flatMap((x) => [...namesOfWidth(x).names]));
    return { names, steps: listSteps(names) };
  };
  reserveRoofHosts(ir, index);
  const measured = jambReads(ir, index, fits);
  for (const e of ir.elements as ResolvedElement[]) {
    if (e.kind === "walls") continue;
    const on = new Set<string>();
    let params: Iterable<string> = [];
    let axes: Iterable<string> = [];
    // A plugin's element (AF27) is what its `reads` declares: its resolved shape is its own, so
    // neither its host nor its contacts are read off it as a built-in's would be.
    const core = !index.plugin(e.kind);
    // Report a single host or the complete ordered roof list. Only authored walls go in `on`.
    const hostWallIds = core && e.kind === "roof" ? (e as RRoof)._wallRing?.ids : undefined;
    let hostWallId: string | undefined;
    if (core) {
      if (e.kind === "door" || e.kind === "window" || e.kind === "opening") hostWallId = e.host?.wallId;
      else if (e.kind === "furniture") hostWallId = (e as RFurniture)._againstWall;
      else if (e.kind === "roof") hostWallId = (e as RRoof)._follows;
    }
    const hostSteps = hostWallId !== undefined ? hostWallId.length + 3 : 0;
    const prefix = ns(e);
    // An authored host stands in `on` as well: paid for there too, unless the statement's own ids,
    // which are, name it (RM9.513).
    const hostRow = (ids?: ReadonlySet<string>): number => {
      if (hostWallIds) return listSteps(hostWallIds);
      if (hostWallId === undefined || wallsById.get(hostWallId)?._derived) return hostSteps;
      const own = e._instance ? hostWallId.slice(e._instance.length + 1) : hostWallId;
      return ids?.has(own) && prefix(own) === hostWallId ? hostSteps : 2 * hostSteps;
    };
    /** Its row without its lists. The wall's name repeats in every row it hosts, so it is paid for on
     *  its own; the 3D preview places a roof by it, so a roof's is always there. */
    const unlisted = (): void => {
      const named = hostWallId !== undefined && (tryChargeSteps(hostSteps) || e.kind === "roof");
      const host = hostWallIds ? { hostWallIds } : named ? { hostWallId } : {};
      elements.push({ id: e.id, kind: e.kind, on: [], params: [], axes: [], ...host, omitted: "budget" });
    };
    const clause = e.kind === "opening" && e._derived ? index.clause(e.span, e._file) : undefined;
    if (e.kind === "opening" && e._derived && clause?.pair.kind === "open") {
      // A derived `open between` opening: its clause's width, its pair.
      const names = namesOfWidth(clause.pair.width);
      if (!fits(listSteps(e._derived.between) + names.steps + hostRow())) {
        unlisted();
        continue;
      }
      for (const r of e._derived.between) on.add(r);
      params = names.names;
    } else {
      const stmt = index.statement(e.span, e._file);
      const r = stmt && index.reads(stmt);
      // A plugin's element that nothing proves the reads of (AF27): listed, never a row.
      // A spanless element a plugin resolved or yielded is the plugin's, even under a built-in
      // kind's name: nothing the core reads proves what it depends on (RM9.287).
      const reason = !stmt
        ? index.readable(e.kind) && !isPluginElement(e)
          ? undefined
          : "no-statement"
        : r === undefined
          ? "reads-undeclared"
          : !r || r.declared?.some((id) => !known.has(prefix(id)))
            ? "reads-invalid"
            : undefined;
      if (reason) {
        unknown.push({
          id: e.id,
          kind: e.kind,
          reason,
          // A statement is found only by a span.
          ...(stmt ? { span: [e.span!.start, e.span!.end] as [number, number] } : {}),
          ...(stmt && e._file !== undefined ? { file: e._file } : {}),
        });
        continue;
      }
      if (r) {
        if (!fits(stepsOfReads(r, e._instance) + hostRow(r.ids))) {
          unlisted();
          continue;
        }
        params = r.names;
        const tape = core ? measured(e) : undefined;
        if (tape === null) {
          unlisted();
          continue;
        }
        if (tape) {
          for (const id of tape.on) on.add(id);
          params = [...params, ...tape.params];
        }
        // A corner reads the other support's thickness, never its finished axis.
        const supports = e.kind === "wall" && wallFaceSupports.get(e as RWall);
        if (supports) {
          let listed = true;
          for (const support of supports) {
            const node = index.statement(support.span, support._file);
            const width = namesOfWidth(node?.kind === "wall" ? node.thickness : undefined);
            if (!fits(support.id.length + 3 + width.steps)) {
              listed = false;
              break;
            }
            on.add(support.id);
            params = [...params, ...width.names];
          }
          if (!listed) {
            unlisted();
            continue;
          }
        }
        const walled = e.kind === "room" ? clearReads(e as RRoom) : undefined;
        if (walled) {
          if (!fits(walled.steps)) {
            unlisted();
            continue;
          }
          params = [...r.names, ...walled.names];
        }
        axes = r.axes;
        for (const id of r.ids) on.add(prefix(id));
      } else if (e.kind === "room") {
        // No statement of its own, and the core's room: one of a strip, or one nothing wrote.
        const line = index.stripRoom(e.span, e._file);
        if (line) {
          const parts = [index.reads(line.shared), index.reads(line.own)];
          const before = line.previous && roomOfLine.get(line.previous);
          roomOfLine.set(line.own.rooms[0]!, e.id);
          if (parts.includes(null)) {
            unknown.push({
              id: e.id,
              kind: e.kind,
              reason: "reads-invalid",
              span: [e.span!.start, e.span!.end],
              ...(e._file !== undefined ? { file: e._file } : {}),
            });
            continue;
          }
          let steps = before !== undefined ? before.length + 3 : 0;
          for (const p of parts) if (p) steps += stepsOfReads(p, undefined);
          if (!fits(steps)) {
            unlisted();
            continue;
          }
          params = parts.flatMap((p) => [...(p?.names ?? [])]);
          axes = parts.flatMap((p) => [...(p?.axes ?? [])]);
          if (before !== undefined) on.add(before);
        }
      } else if (!fits(hostRow())) {
        unlisted();
        continue;
      }
    }
    // The final subdivision already names these walls in storey coordinates.
    const source = e.kind === "room" && wallRoomSource.get(e);
    if (source) {
      if (!fits(listSteps(source.walls))) {
        unlisted();
        continue;
      }
    }
    // A derived wall is never named in `on` (ADR 0028 §3), even where the author could spell
    // it: it is reached through `hostWallId` and its own `derived_walls[]` row. A room can have
    // the ring's name, and a statement that names an element means the room: only a `dim radius`
    // names a wall by it (RM9.712).
    const isDerived = (id: string): boolean => wallsById.get(id)?._derived !== undefined;
    for (const id of [...on]) if (isDerived(id) && (e.kind === "dim" || !roomIds.has(id))) on.delete(id);
    for (const id of [...(source ? source.walls : []), ...(hostWallIds ?? []), hostWallId])
      if (id !== undefined && !isDerived(id)) on.add(id);
    on.delete(e.id);
    const touches =
      core && ((e.kind === "wall" && !(e as RWall)._derived) || e.kind === "furniture")
        ? contacts.of(e as RWall | RFurniture, on)
        : [];
    // At most 64, so they are found first and paid for before the row takes them.
    if (!fits(touches.reduce((n, c) => n + c.room.length + c.edge.length + CONTACT_CHARS, 0))) {
      unlisted();
      continue;
    }
    elements.push({
      id: e.id,
      kind: e.kind,
      on: sorted(on),
      params: sorted(params),
      axes: sorted(axes),
      ...(hostWallIds ? { hostWallIds } : {}),
      ...(hostWallId !== undefined ? { hostWallId } : {}),
      ...(touches.length > 0 ? { contacts: touches } : {}),
    });
  }
  const byId = (a: { id: string; kind: string }, b: { id: string; kind: string }): number =>
    a.id < b.id ? -1 : a.id > b.id ? 1 : a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : 0;
  elements.sort(byId);

  const derived_walls: DerivedWallDepends[] = [];
  for (const s of statements) {
    const node = index.statement(s.span, s._file);
    const ast = node?.kind === "walls" ? node : undefined;
    const prefix = ns(s);
    const pairKey = (a: string, b: string): string => (a < b ? `${a}\u0000${b}` : `${b}\u0000${a}`);
    // Each lookup is a map, so a statement's rows cost time linear in its walls.
    const rowOf = new Map(s._derivedRows.map((r) => [r.name, r]));
    const thicknessOf = new Map<string, Expr>();
    for (const p of ast?.pairs ?? [])
      if (p.kind === "thickness") thicknessOf.set(pairKey(prefix(p.a.id), prefix(p.b.id)), p.thickness);
    let ring: { rooms: string[]; steps: number } | undefined;
    const ringOf = (): { rooms: string[]; steps: number } => {
      if (!ring) {
        const set = roomSet(s, rooms);
        ring = { rooms: set, steps: listSteps(set) };
      }
      return ring;
    };
    /** Each run's `on`: what it costs, and the list itself once a row can pay for it, worked out
     *  once however many pieces the run was cut into. */
    const runs = new Map<DerivedWallRow | string, { by: ReadonlySet<string>; steps: number; on?: string[] }>();
    for (const w of s._derivedWalls) {
      // A demolished derived wall (B3a) is gone from the analysis, like an authored one.
      if (w.status === "demolish") continue;
      const between = w._derived?.between;
      // An authored wall that took a span of this run over: the remainder's ends follow it.
      // A piece split off a run is named `<run>~<n>`.
      const row = rowOf.get(w.id) ?? rowOf.get(w.id.replace(/~\d+$/, ""));
      let run = runs.get(row ?? w.id);
      if (!run) {
        const by = new Set(row?.dropped?.map((d) => d.by));
        run = { by, steps: (between ? listSteps(between) : ringOf().steps) + listSteps(by) };
        runs.set(row ?? w.id, run);
      }
      let thickness: Expr | undefined;
      if (ast) {
        if (w._derived?.ring) thickness = ast.exterior;
        else thickness = (between && thicknessOf.get(pairKey(between[0], between[1]))) || ast.partition;
      }
      const names = namesOfWidth(thickness);
      if (fits(run.steps + names.steps)) {
        run.on ??= sorted([...(between ?? ringOf().rooms), ...run.by]);
        derived_walls.push({ name: w.id, on: [...run.on], params: sorted(names.names) });
      } else derived_walls.push({ name: w.id, on: [], params: [], omitted: "budget" });
    }
  }
  derived_walls.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  return {
    ...(omitted ? { omitted: "budget" as const } : {}),
    elements,
    derived_walls,
    ...(contacts.truncated() ? { contacts_truncated: true as const } : {}),
    ...(unknown.length > 0 ? { unknown: unknown.sort(byId) } : {}),
  };
}
