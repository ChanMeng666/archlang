/**
 * `describe --facts depends` for keeps (ADR 0033; plan-soundness PS4.3b, design §5, R5, R16):
 * `depends.keeps[]`, one row per accepted keep, read from the declarations alone.
 *
 * - **`targets`**: the ids, datums and axis labels as written.
 * - **`constrains`**: the bound names (`let`s, parameters, `for` variables, user functions) the
 *   keep can be moved by. The targets' positions, following each target's `on`, `hostWallId` (a
 *   derived wall's own row included), `axes` and `params` edges of the storey's depends rows
 *   transitively; the `place … at`/arguments of every instance a target sits in; the axis
 *   expressions of an axis it names; the names the keep's own value (`<mm>`, a `stacked` level)
 *   reads; the conditions (`if`, `for`, `while`) around the keep, around each statement the
 *   closure reaches and around each `place` on its instance path, since a `--set` of one of those
 *   can add, remove or re-place a target; and then every name those read through a `let`
 *   chain (`let W = W0 + 50` adds `W0`). Sorted. **`locked: true`** when that set is empty.
 *   Read per element, not per edge (a room sized by `W` constrains every keep on it), and only
 *   through the edges the depends rows record: a position found by search (`flush`) is not one.
 *   Where the closure reaches a row whose lists the step budget left out (`omitted`, `depends.ts`),
 *   the row says `constrains_omitted: "budget"` and never `locked`; so it does, with an empty
 *   `constrains`, when the list itself does not fit in the same budget.
 * - **`equations`** (`align`, `equal`: targets − 1; `offset`, `on axis`, `fixed`: 1; `stacked`:
 *   4 × (levels − 1)) and **`bounds`** (`min clear`: 1).
 * - **`implied`**, **`redundant`**, **`conflicts`**: every equality is a difference constraint
 *   `v(x) − v(y) = c` between datum nodes in half-lattice units (the keeps' own scale), entered
 *   into one weighted union-find over the plan. The source's **implications** go in first,
 *   each a relation that holds for every value of every name and survives grid snapping (R5):
 *   a relational room's placement edge (`right-of a gap g` gives `b.left − a.right = g`) and its
 *   leading cross-axis edge (default or `align top|left`); a trailing one (`align bottom|right`),
 *   and the placement edge of `left-of`/`above`, only when the room's own size on that axis is
 *   a literal too (the room's corner is snapped before its size is added); and a straight wall
 *   centreline whose two points both write the same edge datum plus the same literal on the line's
 *   coordinate (`(a.right, 0) (a.right, 5000)`). Every literal in it must be a multiple of the
 *   plan's `grid` (an integer when there is none) and on the 0.001 mm lattice, the datum an edge,
 *   never a centre, and the room or wall written with `id=` (an assigned id names nothing a
 *   keep can name, and two of them would share a node). Only statements that always expand are
 *   read: the storey's body and its `zone`s, never a loop, a branch or a component. Then the
 *   keeps, in the order `describe().keeps` lists them; an equality whose value reads a name, or
 *   is off the lattice, is not entered (its `c` is not fixed). An equality whose ends are already
 *   joined with the same `c` is **implied** (`by`: the statements on the spanning-forest path
 *   between them); a keep whose every equality is implied is **redundant**, or
 *   **`redundant_by_weaker`** when a keep on a path is of a weaker grade than it (a hard keep is
 *   never called redundant by an advisory one); one joined with a `c` that differs by more than one
 *   lattice unit **conflicts**, with the path it cannot hold together with and the gap. A
 *   difference of exactly one lattice unit (0.001 mm) is claimed neither way: the evaluator rounds
 *   a residual once, on the difference (R6 as amended), and a literal at a lattice tie can land
 *   either side of it. Across an **oblique** wall a true distance is seldom on the lattice, so each
 *   written one is rounded and the roundings add up along a path: a conflict is claimed only when
 *   the gap is more than half a lattice unit for every equality on it (this one included), and an
 *   equality is implied only by one that compares the same two targets. A `min clear` is redundant by an earlier one on the same room that demands
 *   at least as much, or a later one that demands more (by-weaker by the same grade rule). A
 *   `stacked` keep's nodes are its own (each storey's resolved footprint edge, which is not
 *   snapped the way a datum is), so it is implied only by another `stacked` keep.
 *
 * Per storey (R16): each `levels[]` entry's `depends.keeps` lists that storey's rows; the
 * top-level `depends.keeps` lists every row, `stacked` ones included (they span storeys, so they
 * sit on no one storey's list).
 *
 * Post-resolve and outside the evaluator (no expression is evaluated). `constrains` alone is charged
 * to a step meter, the plan's one budget for `depends` (`depends.ts`): each name and row a closure
 * reads, each union, and each character the list prints, always before it is done. A closure is
 * worked out once per storey and target set. The rest is bounded by counts: at most `MAX_KEEPS`
 * × `MAX_KEEP_TARGETS` equalities plus one or two implications per room and one per wall
 * segment, each target's node found by a map lookup; the union-find is near-linear; at most
 * {@link MAX_KEEP_PATHS} implied paths and as many conflict paths are walked (each a
 * breadth-first walk of one component's spanning forest), after which an implied entry has no
 * `by` and the row says `implied_truncated` (a redundant row then says `truncated` instead of
 * `by`), and a conflict is not listed and the row says `conflicts_truncated`; the closure for
 * `constrains` visits each element row and each binding once per target set.
 */

import type { ComponentDef, KeepGrade, KeepRef, PlanNode, Statement } from "../ast.js";
import type { Span } from "../diagnostics.js";
import { chargeSteps, type Expr, tryChargeSteps } from "../expr.js";
import type { ResolvedLevel, ResolvedPlan } from "../ir.js";
import { isSiteKeep, type KeepResult, planIdOf } from "../keep.js";
import { mmNumber } from "../keep-mm.js";
import { keepHalfOf } from "../keep-summary.js";
import { keepRefsOf } from "../keep-refs.js";
import { COMPASS_DATUM_ALIASES } from "../room-datums.js";
import { keepRefText } from "../statement-print-placed.js";
import { type DependsFacts, type DerivedWallDepends, exprNames, listSteps, walkComponents } from "./depends.js";
import { statementBodies, statementExprs } from "../cursor-walk.js";
import { type Calls, calledIn } from "../import.js";
import { pushAll } from "../many.js";

/** Most implied paths, and most conflict paths, named in one plan's facts. */
export const MAX_KEEP_PATHS = 64;

/** A redundancy: the statements that make it so, or `truncated` past the path cap or the step budget. */
export interface KeepRedundancy {
  by?: string[];
  truncated?: true;
}

/** One `depends.keeps[]` row. */
export interface KeepFact {
  /** The keep as `arch fmt` prints it, without `keep` and the grade. */
  keep: string;
  level?: number;
  /** The `place`d instance it was checked in, when a component's body wrote it (`targets` are then the
   *  component's own names). */
  instance?: string;
  /** Its `targets`, and what `implied`, `redundant`, `redundant_by_weaker` and `conflicts` quote, did not
   *  fit in the budget: `targets` is empty and those are absent, which does not say there is none. */
  omitted?: "budget";
  targets: string[];
  constrains: string[];
  /** `constrains` may miss names, and `locked` is not claimed: a row it follows has `omitted` lists,
   *  or the list did not fit in the budget (it is empty then). */
  constrains_omitted?: "budget";
  /** `constrains` may miss names, and `locked` is not claimed: something it follows is an element
   *  `depends.unknown` lists, so nothing says what it depends on (a plugin's, RM9.513). */
  constrains_unknown?: true;
  equations?: number;
  bounds?: number;
  locked?: true;
  /** Equalities of this keep already implied by what came before it; `by_weaker` when the path
   *  runs through a keep of a weaker grade. */
  implied?: { equation: string[]; by?: string[]; by_weaker?: true }[];
  implied_truncated?: true;
  redundant?: KeepRedundancy;
  /** Every equality implied, at least one through a keep of a weaker grade than this one. */
  redundant_by_weaker?: KeepRedundancy;
  /** Equalities that cannot hold together with what came before: `gap_mm` is this keep's value
   *  less the value the path implies. */
  conflicts?: { equation: string[]; with: string[]; axis: string; gap_mm: number }[];
  conflicts_truncated?: true;
}

const sorted = (xs: Iterable<string>): string[] => [...new Set(xs)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

/** How strong what states an equality is: a source statement holds for every value of every
 *  name, so it outranks every keep. */
const GRADE_RANK: Record<KeepGrade, number> = { advisory: 1, soft: 2, hard: 3 };
const SOURCE_RANK = 4;

/** A literal: a number, or a negated one. */
function literalOf(e: Expr | undefined): number | undefined {
  if (!e) return undefined;
  if (e.t === "num") return e.value;
  if (e.t === "unary" && e.op === "-" && e.e.t === "num") return -e.e.value;
  return undefined;
}

/** On the 0.001 mm lattice exactly (so it rounds to itself). */
const onLattice = (v: number): boolean => Number.isFinite(v) && Math.abs(v * 1000 - Math.round(v * 1000)) < 1e-6;

/** A literal every snap leaves where it is: a multiple of the grid (an integer with no grid),
 *  on the lattice. */
const onGrid = (v: number | undefined, grid: number): v is number =>
  v !== undefined && onLattice(v) && (grid > 0 ? Number.isInteger(v / grid) : Number.isInteger(v));

const EDGE_AXIS: Record<string, "x" | "y"> = { left: "x", right: "x", top: "y", bottom: "y" };

/** `<room>.<edge>` (an edge word or its compass alias), `+`/`−` a literal, or neither. */
function datumPlus(e: Expr, grid: number): { room: string; word: string; c: number } | undefined {
  const bare = (x: Expr): { room: string; word: string } | undefined => {
    if (x.t !== "ref") return undefined;
    const dot = x.name.lastIndexOf(".");
    if (dot <= 0) return undefined;
    const raw = x.name.slice(dot + 1);
    const word = COMPASS_DATUM_ALIASES[raw] ?? raw;
    return EDGE_AXIS[word] ? { room: x.name.slice(0, dot), word } : undefined;
  };
  const d = bare(e);
  if (d) return { ...d, c: 0 };
  if (e.t !== "bin" || (e.op !== "+" && e.op !== "-")) return undefined;
  const l = bare(e.l);
  const rv = literalOf(e.r);
  if (l && onGrid(rv, grid)) return { ...l, c: e.op === "+" ? rv : -rv };
  const r = bare(e.r);
  const lv = literalOf(e.l);
  if (r && e.op === "+" && onGrid(lv, grid)) return { ...r, c: lv };
  return undefined;
}

/** One difference constraint `v(x) − v(y) = c`, with what it says, where it came from and how
 *  strong that is. */
interface Equation {
  x: string;
  y: string;
  c: number;
  label: string;
  rank: number;
}

/** A weighted union-find over named nodes, with the spanning forest of the edges that joined. */
class Potentials {
  private parent = new Map<string, string>();
  /** v(node) − v(parent). */
  private pot = new Map<string, number>();
  private adj = new Map<string, { to: string; label: string; rank: number }[]>();

  private find(x: string): { root: string; p: number } {
    // Walk up, then compress: every node on the path points at the root with its potential.
    const path: string[] = [];
    let cur = x;
    while (this.parent.has(cur) && this.parent.get(cur) !== cur) {
      path.push(cur);
      cur = this.parent.get(cur)!;
    }
    const root = cur;
    let acc = 0;
    for (let i = path.length - 1; i >= 0; i--) {
      const n = path[i]!;
      acc += this.pot.get(n)!;
      this.parent.set(n, root);
      this.pot.set(n, acc);
    }
    return { root, p: path.length > 0 ? this.pot.get(x)! : 0 };
  }

  /** Enter `v(x) − v(y) = c`: `joined` when it joined two components, else the value the
   *  forest already gives `v(x) − v(y)`. */
  enter(e: Equation): { joined: true } | { joined: false; implied: number } {
    const fx = this.find(e.x);
    const fy = this.find(e.y);
    if (fx.root === fy.root) return { joined: false, implied: fx.p - fy.p };
    this.parent.set(fx.root, fy.root);
    this.pot.set(fx.root, e.c - fx.p + fy.p);
    const link = (a: string, b: string): void => {
      const list = this.adj.get(a) ?? [];
      list.push({ to: b, label: e.label, rank: e.rank });
      this.adj.set(a, list);
    };
    link(e.x, e.y);
    link(e.y, e.x);
    return { joined: true };
  }

  /** The labels on the forest path from `a` to `b` (they are joined), in path order, once each,
   *  the weakest rank among them, and how many edges it has. */
  path(a: string, b: string): { labels: string[]; rank: number; edges: number } {
    const back = new Map<string, { from: string; label: string; rank: number }>();
    const queue = [a];
    const seen = new Set([a]);
    for (let i = 0; i < queue.length && !seen.has(b); i++) {
      const n = queue[i]!;
      for (const { to, label, rank } of this.adj.get(n) ?? []) {
        if (seen.has(to)) continue;
        seen.add(to);
        back.set(to, { from: n, label, rank });
        queue.push(to);
      }
    }
    const labels: string[] = [];
    let rank = SOURCE_RANK;
    for (let cur = b; cur !== a; ) {
      const step = back.get(cur);
      if (!step) break;
      labels.push(step.label);
      rank = Math.min(rank, step.rank);
      cur = step.from;
    }
    return { labels: [...new Set(labels.reverse())], rank, edges: labels.length };
  }
}

/** A storey: its level (undefined on a single-storey plan), its IR, its body as it expands. */
interface Storey {
  level: number | undefined;
  ir: ResolvedPlan;
  body: Statement[];
  facts: DependsFacts | undefined;
}

/** The statements of a body that always expand: the body and its `zone`s (never a loop, a
 *  branch, a level or a component). */
function alwaysExpands(body: readonly Statement[], out: Statement[]): void {
  for (const s of body) {
    if (s.kind === "zone") alwaysExpands(s.body, out);
    else if (s.kind !== "level") out.push(s);
  }
}

/** The source's implications on one storey (see the module header). */
function implicationsOf(st: Storey, grid: number): Equation[] {
  const lv = st.level ?? "";
  const node = (room: string, word: string): string => `${lv}|${room}.${word}`;
  const lit = (e: Expr | undefined): number | undefined => {
    const v = e === undefined ? 0 : literalOf(e);
    return onGrid(v, grid) ? v : undefined;
  };
  const out: Equation[] = [];
  const push = (x: string, y: string, c: number, label: string): void => {
    out.push({ x, y, c, label, rank: SOURCE_RANK });
  };
  const walls = new Map(st.ir.walls.filter((w) => !w._derived).map((w) => [w.id, w]));
  for (const s of st.body) {
    // A room or wall with no `id=` has an assigned id no keep can name: it implies nothing a
    // keep reads, and two of them must never share a node.
    if (!s.id) continue;
    // A room written `clear <W>x<D>` implies its placement as one written `size` does; its
    // centreline width and depth are not literals of the source, so they are unknown here.
    if (s.kind === "room" && s.rel && (s.size || s.clear) && s.rel.ref) {
      const { dir, ref, align } = s.rel;
      const phrase = `room ${s.id} ${dir} ${ref}`;
      const gap = lit(s.rel.gap);
      const w = s.size && lit(s.size.w);
      const h = s.size && lit(s.size.h);
      // The placement edge.
      if (gap !== undefined) {
        const H = keepHalfOf(gap);
        if (dir === "right-of") push(node(s.id, "left"), node(ref, "right"), H, phrase);
        else if (dir === "below") push(node(s.id, "top"), node(ref, "bottom"), H, phrase);
        else if (dir === "left-of" && w !== undefined) push(node(ref, "left"), node(s.id, "right"), H, phrase);
        else if (dir === "above" && h !== undefined) push(node(ref, "top"), node(s.id, "bottom"), H, phrase);
      }
      // The cross-axis edge: the leading one by default.
      const across = dir === "right-of" || dir === "left-of";
      const word = align ?? (across ? "top" : "left");
      const label = align ? `${phrase} align ${align}` : phrase;
      if (word === "top" || word === "left") push(node(s.id, word), node(ref, word), 0, label);
      else if (word === "bottom" && h !== undefined) push(node(s.id, "bottom"), node(ref, "bottom"), 0, label);
      else if (word === "right" && w !== undefined) push(node(s.id, "right"), node(ref, "right"), 0, label);
    } else if (s.kind === "wall" && s.points.length >= 2 && !s.relation && !s.face) {
      // A measured edge does not prove a constant axis offset: thickness and traversal
      // direction can both vary with bindings. The keep itself reads the resolved axis.
      const rw = walls.get(s.id);
      // The resolved wall must have the points as written (so segment k is points k, k+1).
      if (!rw || rw.points.length !== s.points.length) continue;
      const n = s.points.length;
      const segs = s.closed && n > 2 ? n : n - 1;
      for (let k = 0; k < segs; k++) {
        if (s.arcs?.[k]) continue;
        const a = s.points[k]!;
        const b = s.points[(k + 1) % n]!;
        for (const coord of ["x", "y"] as const) {
          const da = datumPlus(a[coord], grid);
          const db = datumPlus(b[coord], grid);
          if (!da || !db || da.room !== db.room || da.word !== db.word || da.c !== db.c) continue;
          if (EDGE_AXIS[da.word] !== coord) continue;
          const plus = da.c === 0 ? "" : da.c > 0 ? ` + ${String(da.c)}` : ` - ${String(-da.c)}`;
          push(
            `${lv}|${s.id}#${k}`,
            node(da.room, da.word),
            keepHalfOf(da.c),
            `wall ${s.id} at ${da.room}.${da.word}${plus}`,
          );
        }
      }
    }
  }
  return out;
}

/** The names an expression list reads. */
const namesIn = (exprs: readonly (Expr | undefined)[]): Set<string> =>
  exprNames(exprs.filter((e): e is Expr => e !== undefined));

/** A statement's key: its file and UTF-16 span, as resolved elements carry them. */
const spanKey = (span: Span | undefined, file: string | undefined): string | undefined =>
  span ? `${file ?? ""}|${span.start}:${span.end}` : undefined;

/** The instance around instance `path`, or undefined at the plan. */
const enclosing = (path: string): string | undefined =>
  path.includes(".") ? path.slice(0, path.lastIndexOf(".")) : undefined;

/** What a component's body does with names, read once for each definition. */
interface BodyNames {
  /** What the values given to each name it binds or assigns read, itself left out. */
  binds: Map<string, Set<string>>;
  /** The names a statement reads or assigns where nothing in the body has bound them yet: the plan's,
   *  unless a parameter. The body can bind the same name (`let W = W + 0`), so one may be in both. */
  outer: Set<string>;
}

function bodyNamesOf(def: ComponentDef): BodyNames {
  const out: BodyNames = { binds: new Map(), outer: new Set() };
  /** How many of the blocks round the statement being read have bound a name. */
  const bound = new Map<string, number>();
  const walk = (body: readonly Statement[], here: string[]): void => {
    for (const s of body) {
      const lets = s.kind === "let";
      // A function may call itself: its own name is bound in its body.
      const self = lets && s.value.t === "fnlit" ? s.name : undefined;
      for (const n of namesIn(statementExprs(s))) if (n !== self && !bound.get(n)) out.outer.add(n);
      if (lets || s.kind === "assign" || s.kind === "for") {
        const name = s.kind === "for" ? s.varName : s.name;
        const reads = out.binds.get(name) ?? new Set<string>();
        for (const n of namesIn([s.kind === "for" ? s.iter : s.value])) if (n !== name) reads.add(n);
        out.binds.set(name, reads);
        if (s.kind === "assign" && !bound.get(name)) out.outer.add(name);
      }
      const bind = (name: string, block: string[]): void => {
        bound.set(name, (bound.get(name) ?? 0) + 1);
        block.push(name);
      };
      if (lets) bind(s.name, here);
      for (const b of statementBodies(s)) {
        // A `zone` opens no scope.
        const block = s.kind === "zone" ? here : [];
        if (s.kind === "for") bind(s.varName, block);
        walk(b, block);
        if (block !== here) for (const n of block) bound.set(n, bound.get(n)! - 1);
      }
    }
  };
  walk(def.body, []);
  return out;
}

/** Names, by the body that writes them (undefined: the plan's own statements). */
type Written = Map<Body | undefined, Set<string>>;

/** The names of `from`, to add to. */
function namesOf(written: Written, from: Body | undefined): Set<string> {
  const names = written.get(from) ?? new Set<string>();
  written.set(from, names);
  return names;
}

function note(written: Written, from: Body | undefined, names: Iterable<string>): void {
  const to = namesOf(written, from);
  for (const n of names) to.add(n);
}

/** A component's body as one instance runs it: `place`d there, or called without `place` in it (all such
 *  calls of one component together). */
interface Body {
  names: BodyNames;
  params: ReadonlySet<string>;
  /** Of a call without `place`: what each parameter's arguments read, and the conditions round the calls.
   *  A `place`'s are in {@link SourceReads.places}. */
  args: Map<string, Written>;
  calls: Written;
  /** The places its own calls were looked up from: each can give a name another component. */
  from: Set<Calls>;
}

/** What the plan's statements read beyond their own expressions:
 *  - `conditions`: per statement, the names its enclosing `if`, `for` and `while` read;
 *  - `places`: per instance path, what its `place` reads (its `at`, its arguments and the
 *    conditions around it), which every element inside moves with or reads;
 *  - `bindings`: per bound name, the names its `let`s, reassignments and `for` ranges read, in the plan
 *    and in every component; `own`, the same of the plan's own statements alone;
 *  - `bodyAt`: the body a statement was run in, by the instance it stands in and its key. */
interface SourceReads {
  conditions: Map<string, ReadonlySet<string>>;
  places: Map<string, Written>;
  bindings: Map<string, Set<string>>;
  own: Map<string, Set<string>>;
  bodyAt: (path: string | undefined, key: string | undefined) => Body | undefined;
}

/** `live`: the instances that hold an element or a keep. Only those are followed, so a component that
 *  places another twice, in a branch never taken, is not walked once for each path it could make. */
function sourceReads(plan: PlanNode, live: ReadonlySet<string>): SourceReads {
  const conditions = new Map<string, ReadonlySet<string>>();
  const places = new Map<string, Written>();
  const bindings = new Map<string, Set<string>>();
  const own = new Map<string, Set<string>>();
  const bodies = new Map<string, Map<ComponentDef, Body>>();
  const placed = new Map<string, Body>();
  const defOf = new Map<string, ComponentDef>();
  const bodyNames = new Map<ComponentDef, BodyNames>();

  /** The conditions and the bindings a body writes, and each `place` and call with the conditions round it. */
  type Call = Extract<Statement, { kind: "place" | "instance" }>;
  const scan = (
    body: readonly Statement[],
    file: string | undefined,
    def: ComponentDef | undefined,
    into: readonly Map<string, Set<string>>[],
  ): [Call, ReadonlySet<string>][] => {
    const calls: [Call, ReadonlySet<string>][] = [];
    const bind = (name: string, reads: Set<string>): void => {
      for (const m of into) {
        const b = m.get(name) ?? new Set<string>();
        for (const r of reads) if (r !== name) b.add(r);
        m.set(name, b);
      }
    };
    const walk = (stmts: readonly Statement[], conds: ReadonlySet<string>): void => {
      for (const s of stmts) {
        const k = spanKey(s.span, file);
        if (k && conds.size > 0) conditions.set(k, conds);
        if (k && def) defOf.set(k, def);
        let inner = conds;
        if (s.kind === "let" || s.kind === "assign") bind(s.name, namesIn([s.value]));
        else if (s.kind === "for") {
          bind(s.varName, namesIn([s.iter]));
          inner = new Set([...conds, ...namesIn([s.iter])]);
        } else if (s.kind === "while" || s.kind === "if") inner = new Set([...conds, ...namesIn([s.cond])]);
        else if (s.kind === "place" || s.kind === "instance") calls.push([s, conds]);
        for (const b of statementBodies(s)) walk(b, inner);
      }
    };
    walk(body, new Set());
    return calls;
  };
  const rootCalls = scan(plan.body, undefined, undefined, [bindings, own]);
  const callsOf = new Map<ComponentDef, [Call, ReadonlySet<string>][]>();
  walkComponents(plan.components, (c) => {
    if (!callsOf.has(c)) callsOf.set(c, scan(c.body, c.file, c, [bindings]));
  });

  const bodyOf = (path: string, def: ComponentDef): Body => {
    const here = bodies.get(path) ?? new Map<ComponentDef, Body>();
    bodies.set(path, here);
    const known = here.get(def);
    if (known) return known;
    const names = bodyNames.get(def) ?? bodyNamesOf(def);
    bodyNames.set(def, names);
    const body: Body = { names, params: new Set(def.params), args: new Map(), calls: new Map(), from: new Set() };
    here.set(def, body);
    return body;
  };
  interface Frame {
    calls: readonly [Call, ReadonlySet<string>][];
    next: number;
    from: Body | undefined;
    map: Calls;
    path: string;
  }
  // Resume the caller at its next call after a body not yet read from there. Calls in a branch that did not expand still contribute reads.
  const stack: Frame[] = [{ calls: rootCalls, next: 0, from: undefined, map: { comps: plan.components }, path: "" }];
  while (stack.length) {
    const frame = stack[stack.length - 1]!;
    const call = frame.calls[frame.next++];
    if (!call) {
      stack.pop();
      continue;
    }
    const { from, map, path } = frame;
    const [s, conds] = call;
    const called = calledIn(s.name, map);
    let to = path;
    if (s.kind === "place") {
      to = path ? `${path}.${s.alias}` : s.alias;
      if (!live.has(to)) continue;
      const at: Written = places.get(to) ?? new Map();
      note(at, from, [...conds, ...namesIn([s.at.x, s.at.y, ...s.args])]);
      places.set(to, at);
    }
    if (!called) continue;
    const { def } = called;
    const body = bodyOf(to, def);
    if (s.kind === "place") placed.set(to, body);
    else {
      note(body.calls, from, conds);
      for (const [i, p] of def.params.entries()) {
        const args: Written = body.args.get(p) ?? new Map();
        note(args, from, namesIn([s.args[i]]));
        body.args.set(p, args);
      }
    }
    if (body.from.has(called.calls)) continue;
    const calls = callsOf.get(def) ?? [];
    if (body.from.size > 0) chargeSteps(1 + calls.length);
    body.from.add(called.calls);
    stack.push({ calls, next: 0, from: body, map: called.calls, path: to });
  }
  const bodyAt: SourceReads["bodyAt"] = (path, key) => {
    const def = key === undefined ? undefined : defOf.get(key);
    return (def && bodies.get(path ?? "")?.get(def)) ?? (path ? placed.get(path) : undefined);
  };
  return { conditions, places, bindings, own, bodyAt };
}

/**
 * The `depends.keeps[]` rows of a plan: one per accepted keep, in `describe().keeps` order.
 * `storeyFacts` gives each storey's `depends` rows (the lowest storey's for a single-storey
 * plan), read for the `constrains` closure.
 */
export function keepFacts(
  plan: PlanNode,
  ir: ResolvedPlan,
  levels: readonly ResolvedLevel[],
  keeps: readonly KeepResult[],
  storeyFacts: (level: number | undefined) => DependsFacts | undefined,
): KeepFact[] {
  const grid = plan.grid;
  const shared: Statement[] = [];
  alwaysExpands(plan.body, shared);
  const storeys: Storey[] =
    levels.length === 0
      ? [{ level: undefined, ir, body: shared, facts: storeyFacts(undefined) }]
      : levels.map((l) => {
          const body = [...shared];
          for (const s of plan.body) if (s.kind === "level" && s.level === l.level) alwaysExpands(s.body, body);
          return { level: l.level, ir: l.ir, body, facts: storeyFacts(l.level) };
        });
  const storeyByLevel = new Map(storeys.map((s) => [String(s.level ?? ""), s]));
  const storeyOf = (level: number | undefined): Storey | undefined =>
    storeyByLevel.get(String(level ?? "")) ?? (level === undefined ? storeys[0] : undefined);

  // `constrains`: the closure over one storey's depends rows, then the binding chains.
  const live = new Set<string>();
  for (const st of storeys)
    for (const e of [...st.ir.elements, ...st.ir.walls])
      for (let p = e._instance; p && !live.has(p); p = enclosing(p)) live.add(p);
  for (const k of keeps) for (let p = k.instance; p && !live.has(p); p = enclosing(p)) live.add(p);
  const { conditions, places, bindings, own: planBindings, bodyAt } = sourceReads(plan, live);
  const axisNames = { x: namesIn(plan.axes?.x ?? []), y: namesIn(plan.axes?.y ?? []) };
  const axisLabels = new Map((storeys[0]?.ir.axes ?? []).map((a) => [a.label, a.axis]));
  const axisNamesOf = (label: string): ReadonlySet<string> => axisNames[axisLabels.get(label) ?? "x"];
  /** Names closed over the `let`s they read; `omitted` when the budget stopped it. */
  interface Reached {
    names: ReadonlySet<string>;
    omitted: boolean;
    /** It passed an element whose dependencies nothing proves (`DependsFacts.unknown`). */
    unknown?: boolean;
  }
  const NOTHING: Reached = { names: new Set(), omitted: true };
  const withChains = (names: Set<string>, chains = bindings): Reached => {
    const queue = [...names];
    for (let i = 0; i < queue.length; i++) {
      const reads = chains.get(queue[i]!);
      if (!tryChargeSteps(1 + (reads?.size ?? 0))) return NOTHING;
      for (const n of reads ?? [])
        if (!names.has(n)) {
          names.add(n);
          queue.push(n);
        }
    }
    return { names, omitted: false };
  };
  /**
   * `written` in the plan's terms, for a keep a component's body wrote. A parameter is no name of the plan:
   * it stands for what the argument reads (a `place` says so in `places`). A name the body binds stands with
   * what it reads there, and one the body reads before it binds it, or never binds, is the plan's too.
   */
  const outOf = (written: Written): Reached => {
    const names = new Set<string>();
    const inner = new Set<string>();
    const seen = new Map<Body, Set<string>>();
    const queue = [...written];
    for (let i = 0; i < queue.length; i++) {
      const [from, read] = queue[i]!;
      if (!tryChargeSteps(1 + read.size)) return NOTHING;
      if (!from) {
        for (const n of read) names.add(n);
        continue;
      }
      const known = seen.get(from) ?? new Set<string>();
      seen.set(from, known);
      for (const n of read) {
        if (known.has(n)) continue;
        known.add(n);
        const param = from.params.has(n);
        const binds = from.names.binds.get(n);
        if (param) pushAll(queue, [...(from.args.get(n) ?? [])]);
        else if (!binds || from.names.outer.has(n)) names.add(n);
        if (!binds) continue;
        if (!param) inner.add(n);
        queue.push([from, binds]);
      }
    }
    const all = withChains(names, planBindings);
    for (const n of inner) names.add(n);
    return all;
  };
  /** The conditions round the calls of a body called without `place`, and the bodies those stand in. */
  const callsInto = (b: Body, written: Written, from: Body[]): boolean => {
    for (const [by, names] of b.calls) {
      if (!tryChargeSteps(1 + names.size)) return false;
      note(written, by, names);
      if (by) from.push(by);
    }
    return true;
  };
  /** What a component's keep writes itself, with the conditions round the calls that ran it. */
  const ownOf = (body: Body, own: ReadonlySet<string>, axes: ReadonlySet<string>): Reached => {
    const written: Written = new Map([[body, new Set(own)]]);
    note(written, undefined, axes);
    const from = [body];
    const seen = new Set<Body>();
    for (let i = 0; i < from.length; i++) {
      if (seen.has(from[i]!)) continue;
      seen.add(from[i]!);
      if (!callsInto(from[i]!, written, from)) return NOTHING;
    }
    return outOf(written);
  };
  interface StoreyIndex {
    /** `scoped`: for a component's keep, each element's names are read in the body that wrote it. */
    closure: (ids: readonly string[], scoped?: boolean) => Reached;
    walls: ReadonlySet<string>;
    others: ReadonlySet<string>;
  }
  const indexes = new Map<Storey, StoreyIndex>();
  const indexOn = (st: Storey): StoreyIndex => {
    const memo = indexes.get(st);
    if (memo) return memo;
    const rows = new Map((st.facts?.elements ?? []).map((r) => [r.id, r]));
    const unproven = new Set((st.facts?.unknown ?? []).map((u) => u.id));
    const instanceOf = new Map<string, string>();
    const keyOf = new Map<string, string>();
    const others = new Set<string>();
    for (const e of st.ir.elements) {
      if (e._instance !== undefined && !instanceOf.has(e.id)) instanceOf.set(e.id, e._instance);
      const k = spanKey(e.span, e._file);
      if (k && !keyOf.has(e.id)) keyOf.set(e.id, k);
      if (e.kind !== "wall") others.add(e.id);
    }
    // An element can have the name of a wall the rooms gave (`room id=exterior`): the wall then has a
    // key of its own here, and a host that is it is looked up by that (RM9.712).
    const derived = new Map<string, DerivedWallDepends>();
    const ringKey = (id: string): string => (others.has(id) ? `wall\u0000${id}` : id);
    for (const r of st.facts?.derived_walls ?? []) derived.set(ringKey(r.name), r);
    const walls = new Set<string>();
    for (const w of st.ir.walls) {
      walls.add(w.id);
      const id = w._derived ? ringKey(w.id) : w.id;
      if (w._instance !== undefined && !instanceOf.has(id)) instanceOf.set(id, w._instance);
      const k = spanKey(w.span, w._file);
      if (k && !keyOf.has(id)) keyOf.set(id, k);
    }
    const closures = new Map<string, Reached>();
    const closure: StoreyIndex["closure"] = (ids, scoped = false) => {
      const key = (scoped ? "@" : "") + sorted(ids).join("\u0000");
      const known = closures.get(key);
      if (known) return known;
      const c = closureOf(ids, scoped);
      closures.set(key, c);
      return c;
    };
    const closureOf = (ids: readonly string[], scoped: boolean): Reached => {
      const names = new Set<string>();
      /** Names by the body that wrote them, for {@link outOf}; the plan's own under undefined. */
      const written: Written = new Map([[undefined, names]]);
      const namesAt = (body: Body | undefined): Set<string> => namesOf(written, scoped ? body : undefined);
      /** The bodies called without `place` whose conditions are in. */
      const called = new Set<Body>();
      let omitted = false;
      let unknown = false;
      const seen = new Set<string>();
      const queue = [...ids];
      for (let i = 0; i < queue.length; i++) {
        const id = queue[i]!;
        if (seen.has(id)) continue;
        seen.add(id);
        const row = rows.get(id);
        const drow = derived.get(id);
        const k = keyOf.get(id);
        const conds = k ? conditions.get(k) : undefined;
        const lists = row ?? drow;
        if (
          !tryChargeSteps(
            1 +
              (row?.hostWallIds?.length ?? 0) +
              (conds?.size ?? 0) +
              (lists ? lists.on.length + lists.params.length : 0),
          )
        )
          return NOTHING;
        const body = bodyAt(instanceOf.get(id), k);
        const from = body ? [body] : [];
        for (let p = instanceOf.get(id); p; p = enclosing(p))
          for (const [by, reads] of places.get(p) ?? []) {
            if (!tryChargeSteps(1 + reads.size)) return NOTHING;
            const into = namesAt(by);
            for (const n of reads) into.add(n);
            if (by) from.push(by);
          }
        for (let i = 0; scoped && i < from.length; i++) {
          const b = from[i]!;
          if (called.has(b)) continue;
          called.add(b);
          if (!callsInto(b, written, from)) return NOTHING;
        }
        const own = namesAt(body);
        for (const n of conds ?? []) own.add(n);
        if ((row ?? drow)?.omitted) omitted = true;
        if (unproven.has(id)) unknown = true;
        for (const n of row?.params ?? drow?.params ?? []) own.add(n);
        for (const a of row?.axes ?? []) {
          const reads = axisNamesOf(a);
          if (!tryChargeSteps(1 + reads.size)) return NOTHING;
          for (const n of reads) names.add(n);
        }
        pushAll(queue, row?.on ?? drow?.on ?? []);
        if (row?.hostWallIds) pushAll(queue, row.hostWallIds);
        if (row?.hostWallId !== undefined) {
          const ring = ringKey(row.hostWallId);
          queue.push(derived.has(ring) ? ring : row.hostWallId);
        }
      }
      const all = scoped ? outOf(written) : withChains(names);
      return { ...all, omitted: all.omitted || omitted, unknown };
    };
    const ix = { closure, walls, others };
    indexes.set(st, ix);
    return ix;
  };

  const rows: KeepFact[] = [];
  const pot = new Potentials();
  for (const st of storeys) for (const e of implicationsOf(st, grid)) pot.enter(e);
  let impliedPaths = 0;
  let conflictPaths = 0;
  /** The equalities on oblique normals that joined two components, by their two lines: no path has
   *  more of them. */
  const obliqueJoins = new Set<string>();
  /** `min clear` demands seen, per storey and room: the value, the keep that said it, its rank. */
  const clears = new Map<string, { h: number; label: string; rank: number; row: KeepFact }[]>();

  for (const r of keeps) {
    const node = r.node;
    // A component's keep names its own elements, on its own axes: its nodes are its instance's alone, so
    // nothing is claimed between it and a keep of the plan or of another instance.
    const lv = r.instance === undefined ? (r.level ?? "") : `${r.level ?? ""}@${r.instance}`;
    const origin = r.instance === undefined ? "origin" : `origin@${r.instance}`;
    const label = `keep ${r.keep}${r.instance === undefined ? "" : ` (in ${r.instance})`}`;
    const rank = GRADE_RANK[r.grade];
    const refs = keepRefsOf(node);
    const st = storeyOf(r.level);
    // constrains
    const own = new Set<string>();
    /** The component body that wrote it, whether that was `place`d or called. */
    const body = bodyAt(r.instance, spanKey(node.span, r.file));
    const valueExprs: Expr[] =
      node.form === "offset" || node.form === "min-clear" || node.form === "fixed"
        ? [node.mm]
        : node.form === "stacked"
          ? node.levels
          : node.form === "site-setback"
            ? node.sides.map((x) => x.mm)
            : node.form === "site-coverage" || node.form === "site-far"
              ? [node.max]
              : [];
    const valueNames = namesIn(valueExprs);
    for (const n of valueNames) own.add(n);
    for (const n of conditions.get(spanKey(node.span, r.file) ?? "") ?? []) own.add(n);
    const axes = body ? new Set<string>() : own; // an axis is the plan's
    const idsOf = (ref: KeepRef): string[] => (ref.t === "room" ? [ref.room] : ref.t === "el" ? [ref.id] : []);
    for (const ref of refs) if (ref.t === "axis") for (const n of axisNamesOf(ref.label)) axes.add(n);
    const targetIds = refs.flatMap(idsOf).map((id) => planIdOf(r, id));
    const onStoreys = node.form === "stacked" ? (r.levels ?? []).map((l) => storeyOf(l)) : [st];
    const reached = [body ? ownOf(body, own, axes) : withChains(own)];
    for (const s of onStoreys) if (s) reached.push(indexOn(s).closure(targetIds, body !== undefined));
    let constrainsOmitted = reached.some((c) => c.omitted);
    // A keep that reads the lot (ADR 0038) reads every exterior wall and the lot line: what it
    // constrains beyond its own values is not traced, and is said to be unknown.
    const site = isSiteKeep(node);
    const constrainsUnknown = site || reached.some((c) => c.unknown);
    const names = new Set<string>();
    for (const c of reached) {
      if (tryChargeSteps(c.names.size)) for (const n of c.names) names.add(n);
      else constrainsOmitted = true;
    }
    const printed = tryChargeSteps(listSteps(names));
    if (!printed) constrainsOmitted = true;
    const constrains = printed ? sorted(names) : [];

    // the equalities
    // An oblique wall's lines are measured on their normal (`n(4,-3)`): one way of their own.
    const axisWord = r.axis ?? "x";
    const oblique = axisWord.length > 1;
    const ix = st ? indexOn(st) : undefined;
    const lineNode = (ref: KeepRef): string => {
      if (ref.t === "axis") return `axis|${ref.label}`;
      if (ref.t === "room") return `${lv}|${ref.room}.${COMPASS_DATUM_ALIASES[ref.word] ?? ref.word}`;
      const isWall = ix?.walls.has(planIdOf(r, ref.id)) === true && !ix.others.has(planIdOf(r, ref.id));
      return isWall ? `${lv}|${ref.id}#${ref.segment ?? 0}` : `${lv}|${ref.id}@${axisWord}`;
    };
    const equations: { eq: Equation; text: string[]; axis: string }[] = [];
    let entered = true;
    let bounds: number | undefined;
    const literalValue = valueNames.size === 0 && r.value !== undefined && onLattice(r.value);
    const eq = (x: string, y: string, c: number): Equation => ({ x, y, c, label, rank });
    switch (node.form) {
      case "align":
      case "on-axis": {
        const [first, ...rest] = node.form === "align" ? node.refs : [node.axis, node.wall];
        for (const t of rest)
          equations.push({
            eq: eq(lineNode(t), lineNode(first!), 0),
            text: [keepRefText(first!), keepRefText(t)],
            axis: axisWord,
          });
        break;
      }
      case "equal": {
        const [first, ...rest] = node.refs;
        const len = (t: KeepRef): string => `${lv}|${node.measure} ${keepRefText(t)}`;
        for (const t of rest)
          equations.push({
            eq: eq(len(t), len(first!), 0),
            text: [keepRefText(first!), keepRefText(t)],
            axis: node.measure,
          });
        break;
      }
      case "offset":
        if (literalValue)
          equations.push({
            eq: eq(lineNode(node.x), lineNode(node.from), keepHalfOf(r.value!)),
            text: [keepRefText(node.x), keepRefText(node.from)],
            axis: axisWord,
          });
        else entered = false;
        break;
      case "fixed":
        if (literalValue)
          equations.push({
            eq: eq(lineNode(node.datum), `${origin}|${axisWord}`, keepHalfOf(r.value!)),
            text: [keepRefText(node.datum)],
            axis: axisWord,
          });
        else entered = false;
        break;
      case "stacked": {
        const ls = r.levels ?? [];
        const id = keepRefText(node.target);
        for (const l of ls.slice(1))
          for (const edge of ["left", "top", "right", "bottom"] as const)
            equations.push({
              eq: eq(`stack|${l}|${id}.${edge}`, `stack|${ls[0]}|${id}.${edge}`, 0),
              text: [`${id}.${edge} on level ${ls[0]}`, `${id}.${edge} on level ${l}`],
              axis: EDGE_AXIS[edge]!,
            });
        break;
      }
      case "min-clear":
      case "site-coverage":
      case "site-far":
        bounds = 1;
        break;
      case "site-setback":
        bounds = node.sides.length;
        break;
    }
    const count =
      node.form === "align" || node.form === "equal"
        ? node.refs.length - 1
        : node.form === "stacked"
          ? 4 * Math.max(0, (r.levels?.length ?? 0) - 1)
          : node.form === "min-clear" || site
            ? 0
            : 1;

    const row: KeepFact = {
      keep: r.keep,
      ...(r.level !== undefined ? { level: r.level } : {}),
      ...(r.instance !== undefined ? { instance: r.instance } : {}),
      targets: r.targets,
      constrains,
      ...(constrainsOmitted ? { constrains_omitted: "budget" as const } : {}),
      ...(constrainsUnknown ? { constrains_unknown: true as const } : {}),
      ...(count > 0 ? { equations: count } : {}),
      ...(bounds !== undefined ? { bounds } : {}),
      ...(constrains.length === 0 && !constrainsOmitted && !constrainsUnknown ? { locked: true as const } : {}),
    };
    const implied: NonNullable<KeepFact["implied"]> = [];
    const conflicts: NonNullable<KeepFact["conflicts"]> = [];
    const by: string[] = [];
    let weaker = false;
    let truncated = false;
    let undecided = 0;
    for (const { eq: e, text, axis } of equations) {
      const got = pot.enter(e);
      if (got.joined) {
        if (oblique) obliqueJoins.add(`${e.x} ${e.y}`);
        continue;
      }
      const gap = e.c - got.implied;
      // Across oblique walls, rounded distances that add up to this one do not make it hold: only
      // the same two lines compared before do.
      const same = !oblique || obliqueJoins.has(`${e.x} ${e.y}`) || obliqueJoins.has(`${e.y} ${e.x}`);
      if (gap === 0 && same) {
        if (impliedPaths < MAX_KEEP_PATHS) {
          impliedPaths++;
          const path = pot.path(e.y, e.x);
          const byWeaker = path.rank < rank;
          weaker ||= byWeaker;
          pushAll(by, path.labels);
          implied.push({ equation: text, by: path.labels, ...(byWeaker ? { by_weaker: true as const } : {}) });
        } else {
          implied.push({ equation: text });
          row.implied_truncated = true;
          truncated = true;
        }
      } else if (Math.abs(gap) <= 2) {
        // One lattice unit (2 half-units): a literal at a tie can round either way; say nothing.
        undecided++;
      } else if (conflictPaths < MAX_KEEP_PATHS) {
        conflictPaths++;
        const path = pot.path(e.y, e.x);
        // Each distance on the path, and this one, is up to half a lattice unit (1 half-unit) out.
        if (oblique && Math.abs(gap) <= path.edges + 1) undecided++;
        else conflicts.push({ equation: text, with: path.labels, axis, gap_mm: mmNumber(gap) });
      } else if (oblique && Math.abs(gap) <= obliqueJoins.size + 1) undecided++;
      else row.conflicts_truncated = true;
    }
    if (implied.length > 0) row.implied = implied;
    if (entered && undecided === 0 && equations.length > 0 && implied.length === equations.length) {
      const why: KeepRedundancy = truncated ? { truncated: true } : { by: [...new Set(by)] };
      if (weaker) row.redundant_by_weaker = why;
      else row.redundant = why;
    }
    if (conflicts.length > 0) row.conflicts = conflicts;
    // What it repeats of other statements is paid for once it is known; the row is dropped to what
    // identifies it when it does not fit.
    if (!tryChargeSteps(quotedSteps(row))) {
      row.omitted = "budget";
      row.targets = [];
      delete row.implied;
      delete row.implied_truncated;
      delete row.redundant;
      delete row.redundant_by_weaker;
      delete row.conflicts;
      delete row.conflicts_truncated;
    }
    // `min clear`: redundant by another on the same room that demands at least as much.
    if (node.form === "min-clear" && literalValue) {
      const h = keepHalfOf(r.value!);
      const key = `${lv}|${keepRefText(node.room)}`;
      const list = clears.get(key) ?? [];
      const stronger = list.find((x) => x.h >= h);
      if (stronger && !row.omitted) {
        if (stronger.rank >= rank) row.redundant = quoted(stronger.label);
        else row.redundant_by_weaker = quoted(stronger.label);
      }
      for (const x of list)
        if (h > x.h && !x.row.omitted && !x.row.redundant && !x.row.redundant_by_weaker) {
          if (rank >= x.rank) x.row.redundant = quoted(label);
          else x.row.redundant_by_weaker = quoted(label);
        }
      list.push({ h, label, rank, row });
      clears.set(key, list);
    }
    rows.push(row);
  }
  return rows.map(ordered);
}

/** What a row prints of its targets and of the statements it quotes, in the steps `listSteps` counts. */
function quotedSteps(r: KeepFact): number {
  let n = listSteps(r.targets) + listSteps(r.redundant?.by ?? []) + listSteps(r.redundant_by_weaker?.by ?? []);
  for (const i of r.implied ?? []) n += listSteps(i.equation) + listSteps(i.by ?? []);
  for (const c of r.conflicts ?? []) n += listSteps(c.equation) + listSteps(c.with);
  return n;
}

/** A redundancy by one keep, whose text is paid for; `truncated` when it does not fit. */
const quoted = (label: string): KeepRedundancy =>
  tryChargeSteps(listSteps([label])) ? { by: [label] } : { truncated: true };

/** A row in the design's key order (`redundant` may have been set after `conflicts`). */
function ordered(r: KeepFact): KeepFact {
  const {
    keep,
    level,
    instance,
    omitted,
    targets,
    constrains,
    constrains_omitted,
    constrains_unknown,
    equations,
    bounds,
    locked,
    implied,
    implied_truncated,
    redundant,
    redundant_by_weaker,
    conflicts,
    conflicts_truncated,
  } = r;
  return {
    keep,
    ...(level !== undefined ? { level } : {}),
    ...(instance !== undefined ? { instance } : {}),
    ...(omitted ? { omitted } : {}),
    targets,
    constrains,
    ...(constrains_omitted ? { constrains_omitted } : {}),
    ...(constrains_unknown ? { constrains_unknown } : {}),
    ...(equations !== undefined ? { equations } : {}),
    ...(bounds !== undefined ? { bounds } : {}),
    ...(locked ? { locked } : {}),
    ...(implied ? { implied } : {}),
    ...(implied_truncated ? { implied_truncated } : {}),
    ...(redundant ? { redundant } : {}),
    ...(redundant_by_weaker ? { redundant_by_weaker } : {}),
    ...(conflicts ? { conflicts } : {}),
    ...(conflicts_truncated ? { conflicts_truncated } : {}),
  };
}
