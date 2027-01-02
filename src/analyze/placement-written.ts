/**
 * `describe --facts provenance` (card AF17, ruling RM-D62): per element, how its position was
 * written. Opt-in; a summary that does not ask for it is unchanged by a byte.
 *
 * `depends` says what a statement READS, over all of its expressions. This fact reads only what
 * POSITIONS the element (including thickness when a measured face sets the axis) and names the form:
 *
 * - `literal`: every coordinate is one written number (`at (0,0)`, a wall's points).
 * - `computed`: a coordinate is an expression. `params` are the bound names it reads (a `let`, a
 *   component or function parameter, a `for` variable, a user function), `on` the rooms whose
 *   datum it reads (`r.right`), `axes` the positioning-axis labels (`axis.3`).
 * - `relative`: it stands from another element. `relation` is the clause's own word and `to` the
 *   ids it names: a room `right-of|left-of|below|above` its reference, a room of a `strip` after
 *   the room before it (`strip`), a wall `between`/`around` rooms, an opening `on` a wall or a room
 *   edge or `between` two rooms, a piece `against` a wall or a room edge or `in` a room, a
 *   `dim radius|diameter` of its element, a roof with an `overhang` following a ring. What the
 *   clause's own values read (a `gap`, an `at <pos>`, an `offset`, an `inset`) is listed the same
 *   way; with none of the three lists, they are written numbers or defaults.
 * - `derived`: no statement of its own positions it. A wall `walls from rooms` derived
 *   (`derived_walls[]`, by `name` as `depends.derived_walls[]` keys them) and an opening an
 *   `open between` clause derived.
 * - `unknown`: nothing proves it: a plugin's element, or one whose statement is not found.
 *
 * Where the statement stands is said beside it. `loops` are the `for` variables around it,
 * outermost first (`while` for a `while` loop), so a row may repeat once per iteration. `component`
 * is the component whose body holds it. `instance` is the `place … as <name>` path it was born in:
 * its form is then in the component's own frame, and `instances[]` says how each `place` wrote the
 * origin that carries it. `file` is the imported file the statement is in.
 *
 * `hints[]` (present only when non-empty): a rectangular room written `at (x,y)` with two written
 * numbers, in the plan's own source and outside any loop or component, that stands EXACTLY where
 * `<dir> <room> align <edge>` with no gap would put it. `write` is the clause and `replaces` the
 * span of the `at (x,y)` it stands in for, in the units of every diagnostic span. The reference is a rectangular room with a written
 * id whose own chain of references was all resolved before this room, so the hints of a storey can
 * be applied one at a time or all together without a cycle, and the room lands on the same
 * coordinates: the drawing does not move. Never a near miss: no tolerance is applied.
 *
 * Read from the linked AST and the resolved IR, after the resolve and outside the evaluator: each
 * statement is read once (memoised), and every copy a row takes is charged, before it is made, to
 * a step meter of the fact's own (`MAX_EVAL_STEPS` for all storeys together), one step per
 * character JSON prints of it. A row that does not fit keeps its `id`, `kind` and `how` (one row
 * per element, always), lists nothing and says `omitted: "budget"`, as the storey's fact then does. The hints are charged the
 * same way, and the one pass over the source's tokens that finds their spans first.
 *
 * `--view` cannot reach it: `describe()` never sees a view, and nothing here reads one. Heights
 * are not positions: no height is read.
 */

import { noteAnalysisSteps } from "../analysis-steps.js";
import {
  AXIS_ALIGNS,
  type ComponentDef,
  type ExprPoint,
  type PlanNode,
  REL_DIR_AXIS,
  REL_DIRS,
  type RelDir,
  type Statement,
  type StripNode,
  type WallsPairClause,
} from "../ast.js";
import { exprChildren } from "../cursor.js";
import { statementBodies } from "../cursor-walk.js";
import type { Span } from "../diagnostics.js";
import { type Expr, MAX_EVAL_STEPS, tryChargeSteps, withStepMeter } from "../expr.js";
import type { ResolvedElement, ResolvedPlan, RFurniture, RRoof, RRoom, RWallsFromRooms } from "../ir.js";
import { isPluginElement } from "../ir/side-tables.js";
import { instancePlacesOf } from "../ir/side-table-reads.js";
import { lex, type Token } from "../lexer.js";
import { splitDatum } from "../room-datums.js";
import { jambReads, listSteps, reserveRoofHosts, type StatementIndex, walkComponents } from "./depends.js";
import { walkExprs } from "./statement-names.js";

/** How a position was written (the module header says what each means). */
export type ProvenanceHow = "literal" | "computed" | "relative" | "derived" | "unknown";

/** What the values of a position read; each list is present only when non-empty, sorted. */
interface ProvenanceReads {
  /** Bound names: a `let`, a parameter, a `for` variable, a user function. */
  params?: string[];
  /** Rooms and openings whose datum is read (`from r.left`, `from sky.start to jamb`). */
  on?: string[];
  /** Positioning-axis labels (`axis.3`, `at axis B`). */
  axes?: string[];
}

/** One element's placement. */
export interface ProvenanceEntry extends ProvenanceReads {
  id: string;
  kind: string;
  how: ProvenanceHow;
  /** `relative` and `derived`: the clause's word (`right-of`, `strip`, `between`, `around`, `on`,
   *  `against`, `in`, `radius`, `diameter`, `overhang`, `open-between`). */
  relation?: string;
  /** `relative` and `derived`: the ids the relation names, as written (namespaced by the instance).
   *  Never a derived wall's internal name: that is `hostWallId`, and `to` is absent when the
   *  relation names nothing else. */
  to?: string[];
  /** A relative room's `align` word, when written. */
  align?: string;
  /** How far along its host an opening stands: the `at <pos>` form (`center`, `percent`, `mm`,
   *  `from`, `axis`, `corner`, `default`). A piece `in` a room: `centered` or its anchor. */
  along?: string;
  /** The wall it is hosted on or backed onto, authored or derived (as `depends` gives it). */
  hostWallId?: string;
  /** All supporting walls of a listed roof, in traversal order, even when optional detail is omitted. */
  hostWallIds?: string[];
  /** The `for` variables around its statement, outermost first; `while` for a `while` loop. */
  loops?: string[];
  /** The component whose body holds its statement. */
  component?: string;
  /** The placed instance it was born in: see `instances[]`. */
  instance?: string;
  /** The imported file its statement is in. */
  file?: string;
  /** Its lists were not made (the fact's step budget is spent): it names no `to` and reads
   *  nothing listed, which does not say it reads nothing. */
  omitted?: "budget";
}

/** One wall `walls from rooms` derived. */
export interface DerivedWallProvenance {
  name: string;
  how: "derived";
  relation: "walls-from-rooms";
  /** A ring: round the rooms' outline, or a courtyard's. */
  ring?: "outer" | "inner";
  /** A partition: the two rooms it stands between. */
  to?: [string, string];
  instance?: string;
  /** Its `ring`, `to` and `instance` were not made (the fact's step budget is spent). */
  omitted?: "budget";
}

/** How one `place … as <name> at (x,y)` wrote its origin. */
export interface InstanceProvenance extends ProvenanceReads {
  name: string;
  component: string;
  /** `unknown` when its `place` statement is not found, or was not read (`omitted`). */
  how: "literal" | "computed" | "unknown";
  rotate: 0 | 90 | 180 | 270;
  mirror?: "x" | "y";
  loops?: string[];
  omitted?: "budget";
}

/** A room written at numbers that stands exactly where a relation would put it. */
export interface ProvenanceHint {
  id: string;
  relation: RelDir;
  to: string;
  align: string;
  /** The clause to write. */
  write: string;
  /** The span of the `at (x,y)` clause it replaces, in the units of a diagnostic's span. */
  replaces: [number, number];
}

/** `describe().provenance`: present only when requested (`facts: ["provenance"]`). */
export interface ProvenanceFacts {
  /** Present only when a row below has it, or the hints were not looked for. */
  omitted?: "budget";
  /** Every element of the storey but the `walls from rooms` statement itself, by id. */
  elements: ProvenanceEntry[];
  /** Every wall `walls from rooms` derived on the storey, by name. */
  derived_walls: DerivedWallProvenance[];
  /** The storey's placed instances, in the order and with the frame `describe().instances` gives
   *  them; present only when there is one. */
  instances?: InstanceProvenance[];
  /** Present only when there is one, by room id. */
  hints?: ProvenanceHint[];
}

/** Where one statement stands in the source. */
interface Site {
  stmt: Statement;
  loops: readonly string[];
  /** The names its component is known by, as the plan and the modules bind them; empty in the
   *  plan's own body. One file imported under two names has both. */
  names: ReadonlySet<string>;
  /** A `strip` line: its strip, and its place in it. */
  strip?: { node: StripNode; i: number };
  /** A pair clause of `walls from rooms`. */
  pair?: WallsPairClause;
  /** Directly in the plan's own source, under no loop and in no component. */
  plain: boolean;
  /** The innermost `if` or `else` block around it, numbered from 1; 0 under none. */
  branch: number;
}

/** The linked plan's statements as this fact reads them. */
export interface ProvenanceIndex {
  statements: StatementIndex;
  site(span: Span | undefined, file: string | undefined): Site | undefined;
  /** The written position of `site`: read once, every expression node charged to the step meter
   *  before it is visited, and not read at all once the meter refuses ({@link Written.spent}). */
  written(site: Site): Written;
  /** The source's tokens by UTF-16 start offset, lexed on first use; `undefined` with no source. */
  tokens(): { list: Token[]; at: ReadonlyMap<number, number> } | undefined;
  source: string | undefined;
  /** What building the index cost: one step per statement visited (a file imported under N
   *  names is visited N times). Charged to the fact's budget before its first row. */
  cost: number;
  /** The index stopped at the step budget: nothing is read from it. */
  over: boolean;
}

/** A position as its statement writes it, before the element's instance namespaces the ids. */
interface Written {
  relation?: string;
  to: readonly string[];
  align?: string;
  along?: string;
  /** Every value is one written number (or there is none). */
  literal: boolean;
  names: readonly string[];
  ids: readonly string[];
  axes: readonly string[];
  /** What the lists cost to print once, without an instance prefix. */
  steps: number;
  /** `to` is the wall the element is hosted on or backed onto, by the id the resolver found: the
   *  statement may name it by category. */
  toHost?: true;
  /** With {@link toHost}: the room, if `on <a>.<word>` reads as a room's edge. Whether it was one
   *  is the resolver's to say: the same text names the wall `<word>` of an instance `<a>`. */
  edgeRoom?: string;
  /** `to` is a curve `dim`'s element, as the resolver found it. */
  toCurve?: true;
  /** The statement was not read: the fact's step budget was spent before it. */
  spent?: true;
}

const key = (span: Span, file: string | undefined): string => `${file ?? ""}\u0000${span.start}:${span.end}`;
const sorted = (xs: Iterable<string>): string[] => [...new Set(xs)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
const NO_LOOPS: readonly string[] = [];

/** One written number: `1200`, or a signed one. */
const isNumber = (e: Expr): boolean => e.t === "num" || (e.t === "unary" && e.op !== "!" && e.e.t === "num");

/** The parts of a statement that position its element. */
interface Parts {
  exprs: Expr[];
  relation?: string;
  to?: string[];
  /** Dotted `<room>.<edge>` names read outside an expression. */
  datums?: string[];
  /** Room and opening ids outside expressions and the relation's own targets. */
  references?: string[];
  axes?: string[];
  align?: string;
  along?: string;
  toHost?: true;
  toCurve?: true;
  edgeRoom?: string;
}

const pts = (out: Expr[], ...ps: Array<ExprPoint | undefined>): void => ptList(out, ps);
const ptList = (out: Expr[], ps: ReadonlyArray<ExprPoint | undefined>): void => {
  for (const p of ps) if (p) out.push(p.x, p.y);
};
/** The radius of each `arc` edge: it says where the edge runs between its two points. */
const arcList = (out: Expr[], arcs: ReadonlyArray<{ radius: Expr } | undefined> | undefined): void => {
  for (const a of arcs ?? []) if (a) out.push(a.radius);
};

/** The positioning parts of one statement; `undefined` for a kind that draws no element. */
function partsOf(s: Statement): Parts | undefined {
  const exprs: Expr[] = [];
  switch (s.kind) {
    case "room":
      if (s.rel) {
        if (s.rel.gap !== undefined) exprs.push(s.rel.gap);
        return {
          exprs,
          relation: s.rel.dir,
          to: [s.rel.ref],
          ...(s.rel.align !== undefined ? { align: s.rel.align } : {}),
        };
      }
      pts(exprs, s.seed?.point ?? s.at);
      ptList(exprs, s.polygon ?? []);
      arcList(exprs, s.arcs);
      pts(exprs, s.circle?.c);
      return { exprs };
    case "wall":
      if (s.relation?.kind === "between") return { exprs, relation: "between", to: [s.relation.a.id, s.relation.b.id] };
      if (s.relation) return { exprs, relation: "around", to: s.relation.rooms.map((r) => r.id) };
      ptList(exprs, s.points);
      if (s.face) exprs.push(s.thickness);
      arcList(exprs, s.arcs);
      return { exprs };
    case "door":
    case "window":
    case "opening": {
      const between = "between" in s ? s.between : undefined;
      const pos = s.attach?.pos ?? between?.pos;
      if (!pos) {
        pts(exprs, s.at);
        return { exprs };
      }
      const datums: string[] = [];
      const axes: string[] = [];
      if (pos.kind === "from") {
        exprs.push(pos.value);
        if (pos.jamb) exprs.push(s.width);
        if ("datum" in pos.from && !pos.jamb?.opening) datums.push(pos.from.datum);
      } else if (pos.kind === "axis") axes.push(pos.label);
      else if (pos.kind === "corner") datums.push(pos.edge);
      else if (pos.kind !== "default" && pos.value !== undefined) exprs.push(pos.value);
      const edge = s.attach ? splitDatum(s.attach.wall) : undefined;
      return {
        exprs,
        relation: between ? "between" : "on",
        // `on <wall>` may name the wall by its category, and `on west.north` is a room's edge or
        // the wall `north` of the instance `west`: the resolver's host says which.
        to: between ? [between.a.id, between.b.id] : [],
        ...(!between ? { toHost: true as const } : {}),
        ...(!between && edge ? { edgeRoom: edge.room } : {}),
        datums,
        ...(pos.kind === "from" && pos.jamb?.opening ? { references: [pos.jamb.opening] } : {}),
        axes,
        along: pos.kind,
      };
    }
    case "furniture":
      if (s.against) {
        if (s.against.segment !== undefined) exprs.push(s.against.segment);
        if (s.against.offset !== undefined) exprs.push(s.against.offset);
        const datums = s.against.segmentSelect?.kind === "containing" ? [s.against.segmentSelect.edge] : [];
        // With no `side`, the room it is `in` says which face of the wall it stands on.
        const rooms = s.against.side === undefined && s.room !== undefined ? [s.room] : [];
        return { exprs, relation: "against", to: [], toHost: true, datums, references: rooms };
      }
      if (s.againstEdge) {
        if (s.againstEdge.offset !== undefined) exprs.push(s.againstEdge.offset);
        const room = splitDatum(s.againstEdge.edge)?.room;
        return { exprs, relation: "against", to: room !== undefined ? [room] : [] };
      }
      if (s.place) {
        if (s.place.mode === "anchor" && s.place.inset !== undefined) exprs.push(s.place.inset);
        return {
          exprs,
          relation: "in",
          to: s.room !== undefined ? [s.room] : [],
          along: s.place.mode === "anchor" ? s.place.anchor : "centered",
        };
      }
      if (s.back) {
        ptList(exprs, s.back.points);
        exprs.push(s.back.depth);
      }
      pts(exprs, s.at);
      ptList(exprs, s.polygon ?? []);
      return { exprs };
    case "dim":
      if (s.curve) {
        if (s.curve.segment !== undefined) exprs.push(s.curve.segment);
        exprs.push(s.offset);
        return { exprs, relation: s.curve.what, to: [], toCurve: true };
      }
      pts(exprs, s.from, s.to);
      exprs.push(s.offset);
      return { exprs };
    case "stair":
      if (s.pieces)
        ptList(
          exprs,
          s.pieces.map((p) => p.at),
        );
      else pts(exprs, s.at);
      return { exprs };
    case "roof":
      if (!s.polygon) {
        // A `ridge` roof's `verge` moves its two gable edges.
        if (s.overhang) exprs.push(s.overhang);
        if (s.verge) exprs.push(s.verge);
        return { exprs, relation: "overhang", to: [], toHost: true };
      }
      ptList(exprs, s.polygon);
      return { exprs };
    case "column":
    case "elevator":
    case "escalator":
    case "roof_window":
      pts(exprs, s.at);
      return { exprs };
    case "void":
    case "outdoor":
      pts(exprs, s.at);
      ptList(exprs, s.polygon ?? []);
      return { exprs };
    case "fence":
    case "route":
      ptList(exprs, s.points);
      return { exprs };
    case "section":
      pts(exprs, s.from, s.to);
      return { exprs };
    case "place":
      pts(exprs, s.at);
      return { exprs };
    default:
      return undefined;
  }
}

/** The positioning parts of a `strip` line: the strip's origin, and from the second room on the
 *  room before it and the `gap`. */
function stripParts(strip: StripNode, i: number): Parts {
  const exprs = [strip.at.x, strip.at.y];
  if (i === 0) return { exprs };
  exprs.push(strip.gap);
  return { exprs, relation: "strip", to: [strip.rooms[i - 1]!.id] };
}

/** The statement was not read: the budget was spent before it. */
const SPENT: Written = { to: [], literal: false, names: [], ids: [], axes: [], steps: 0, spent: true };

/** One step per node of `exprs`, charged before the node is visited; false once the meter refuses. */
function chargeNodes(exprs: readonly Expr[]): boolean {
  const stack: Expr[] = [];
  if (!tryChargeSteps(exprs.length)) return false;
  for (const e of exprs) stack.push(e);
  for (let e = stack.pop(); e !== undefined; e = stack.pop()) {
    const kids = exprChildren(e);
    if (!tryChargeSteps(kids.length)) return false;
    for (const k of kids) stack.push(k);
  }
  return true;
}

/** `parts` read: every node paid for first ({@link chargeNodes}), then walked once. */
function writtenOf(parts: Parts | undefined): Written {
  if (!parts) return { to: [], literal: true, names: [], ids: [], axes: [], steps: 0 };
  if (!chargeNodes(parts.exprs)) return SPENT;
  const names = new Set<string>();
  const ids = new Set<string>(parts.references);
  const axes = new Set<string>(parts.axes);
  walkExprs(parts.exprs, names, ids, axes);
  for (const d of parts.datums ?? []) {
    const room = splitDatum(d)?.room;
    if (room !== undefined) ids.add(room);
  }
  // A relation's own targets are `to`, never repeated in `on`.
  for (const id of parts.to ?? []) ids.delete(id);
  const w = {
    ...(parts.relation !== undefined ? { relation: parts.relation } : {}),
    to: parts.to ?? [],
    ...(parts.align !== undefined ? { align: parts.align } : {}),
    ...(parts.along !== undefined ? { along: parts.along } : {}),
    ...(parts.toHost ? { toHost: true as const } : {}),
    ...(parts.edgeRoom !== undefined ? { edgeRoom: parts.edgeRoom } : {}),
    ...(parts.toCurve ? { toCurve: true as const } : {}),
    literal: parts.exprs.every(isNumber) && ids.size === 0 && axes.size === 0,
    names: sorted(names),
    ids: sorted(ids),
    axes: sorted(axes),
  };
  return { ...w, steps: listSteps(w.names) + listSteps(w.ids) + listSteps(w.axes) + listSteps(w.to) };
}

/**
 * Index the linked plan for this fact: each statement (a `place` included) with the loops around
 * it and the names its component is bound by, and each `strip` line and pair clause, by span and
 * file. `statements` is `depends`' index of the same plan (which kinds are a plugin's). `source`
 * is the compiled source, read only to find a hint's span.
 */
export function indexProvenance(plan: PlanNode, statements: StatementIndex, source?: string): ProvenanceIndex {
  const sites = new Map<string, Site>();
  const NO_NAMES = new Set<string>();
  let cost = 0;
  let branches = 0;
  const go = (
    body: readonly Statement[],
    file: string | undefined,
    loops: readonly string[],
    names: Set<string>,
    plain: boolean,
    branch: number,
  ): void => {
    for (const s of body) {
      // Counted before the statement is indexed; past the budget nothing more is.
      if (++cost > MAX_EVAL_STEPS) return;
      const site: Site = { stmt: s, loops, names, plain, branch };
      // A file imported under two names is two components over the same statements: the site
      // already there takes this name too.
      const add = (span: Span | undefined, made: () => Site): void => {
        if (!span) return;
        const held = sites.get(key(span, file));
        if (!held) sites.set(key(span, file), made());
        else if (held.names !== names) for (const n of names) (held.names as Set<string>).add(n);
      };
      add(s.span, () => site);
      if (s.kind === "walls") for (const p of s.pairs ?? []) add(p.span, () => ({ ...site, pair: p }));
      if (s.kind === "strip")
        for (const [i, r] of s.rooms.entries()) add(r.span, () => ({ ...site, strip: { node: s, i } }));
      const looped = s.kind === "for" || s.kind === "while";
      const inner = s.kind === "for" ? [...loops, s.varName] : s.kind === "while" ? [...loops, "while"] : loops;
      for (const b of statementBodies(s))
        go(b, file, inner, names, plain && !looped, s.kind === "if" ? ++branches : branch);
    }
  };
  /** The names each component is bound by, the plan's own first. */
  const namesOf = new Map<ComponentDef, Set<string>>();
  go(plan.body, undefined, NO_LOOPS, NO_NAMES, true, 0);
  const whole = walkComponents(plan.components, (c, name) => {
    const held = namesOf.get(c);
    if (held) {
      held.add(name);
      return;
    }
    const names = new Set([name]);
    namesOf.set(c, names);
    if (cost > MAX_EVAL_STEPS) return "leave";
    go(c.body, c.file, NO_LOOPS, names, false, 0);
  });
  if (!whole) cost = MAX_EVAL_STEPS + 1;
  const over = cost > MAX_EVAL_STEPS;

  const memo = new Map<Site, Written>();
  let tokens: { list: Token[]; at: ReadonlyMap<number, number> } | undefined;
  return {
    statements,
    source,
    cost: Math.min(cost, MAX_EVAL_STEPS),
    over,
    site: (span, file) => (span ? sites.get(key(span, file)) : undefined),
    written(site) {
      let w = memo.get(site);
      if (!w) {
        // Nothing is read once the budget is spent: not the statement's own parts either.
        w = tryChargeSteps(1)
          ? writtenOf(site.strip ? stripParts(site.strip.node, site.strip.i) : partsOf(site.stmt))
          : SPENT;
        memo.set(site, w);
      }
      return w;
    },
    tokens() {
      if (source === undefined) return undefined;
      if (!tokens) {
        const list = lex(source).tokens;
        tokens = { list, at: new Map(list.map((t, i) => [t.start, i])) };
      }
      return tokens;
    },
  };
}

/** What one plan's `provenance` rows have been charged so far, over the storeys read. */
export interface ProvenanceSpent {
  steps: number;
  /** The index has been charged (or refused: nothing is then read on any storey). */
  indexed?: "paid" | "refused";
}

/** The `provenance` fact of one storey. `spent` is shared by the storeys of a plan, in level order. */
export function provenanceFacts(
  ir: ResolvedPlan,
  index: ProvenanceIndex,
  spent: ProvenanceSpent = { steps: 0 },
): ProvenanceFacts {
  const run = withStepMeter(spent.steps, () => {
    // The index is paid for once, before the first row of the first storey.
    if (spent.indexed === undefined) spent.indexed = !index.over && tryChargeSteps(index.cost) ? "paid" : "refused";
    return spent.indexed === "paid" ? readProvenance(ir, index) : undefined;
  });
  noteAnalysisSteps(run.used - spent.steps);
  spent.steps = run.used;
  return ("value" in run ? run.value : undefined) ?? { omitted: "budget", elements: [], derived_walls: [] };
}

/** What JSON prints of a hint beside its strings: the keys and the punctuation, a bound. */
const ROW_CHARS = 160;

const lists = (w: Written, prefix: (id: string) => string): ProvenanceReads => ({
  ...(w.names.length > 0 ? { params: [...w.names] } : {}),
  ...(w.ids.length > 0 ? { on: w.ids.map(prefix) } : {}),
  ...(w.axes.length > 0 ? { axes: [...w.axes] } : {}),
});

function readProvenance(ir: ResolvedPlan, index: ProvenanceIndex): ProvenanceFacts {
  const { statements } = index;
  const derivedWall = new Set(ir.walls.filter((w) => w._derived).map((w) => w.id));
  let omitted = false;
  const fits = (steps: number): boolean => {
    if (tryChargeSteps(steps)) return true;
    omitted = true;
    return false;
  };
  const elements: ProvenanceEntry[] = [];
  /** The room each strip line made: a strip's rooms resolve in its own order. */
  const roomOfLine = new Map<StripNode, string[]>();
  reserveRoofHosts(ir, statements);
  const measured = jambReads(ir, statements, fits);
  for (const e of ir.elements as ResolvedElement[]) {
    if (e.kind === "walls") continue;
    const prefix = (id: string): string => (e._instance ? `${e._instance}.${id}` : id);
    const core = !statements.plugin(e.kind) && !isPluginElement(e);
    const hostWallIds = core && e.kind === "roof" ? (e as RRoof)._wallRing?.ids : undefined;
    let hostWallId: string | undefined;
    if (core) {
      if (e.kind === "door" || e.kind === "window" || e.kind === "opening") hostWallId = e.host?.wallId;
      else if (e.kind === "furniture") hostWallId = (e as RFurniture)._againstWall;
      else if (e.kind === "roof") hostWallId = (e as RRoof)._follows;
    }
    const site = core ? index.site(e.span, e._file) : undefined;
    // The name its component is placed or called by: the instance's own when the statement is in
    // that component's body (as `instances[]` names it), else the one name it is bound by. A
    // component bound by several names and called directly does not say which was called.
    const names = site?.names;
    const component =
      !names || names.size === 0
        ? undefined
        : e._component !== undefined && names.has(e._component)
          ? e._component
          : names.size === 1
            ? names.values().next().value
            : undefined;
    // What stands beside its form is paid for like its lists. Its `id`, `kind` and `how` are not:
    // one row per element, as the resolve already holds them.
    const beside = [hostWallId, component, e._instance, e._file].filter((x) => x !== undefined);
    const located = fits(listSteps(site?.loops ?? []) + listSteps(beside));
    const where: Partial<ProvenanceEntry> = located
      ? {
          ...(hostWallId !== undefined ? { hostWallId } : {}),
          ...(site && site.loops.length > 0 ? { loops: [...site.loops] } : {}),
          ...(component !== undefined ? { component } : {}),
          ...(e._instance !== undefined ? { instance: e._instance } : {}),
          ...(e._file !== undefined ? { file: e._file } : {}),
        }
      : { omitted: "budget" };
    const row = (how: ProvenanceHow, rest: Partial<ProvenanceEntry> = {}): void => {
      elements.push({ id: e.id, kind: e.kind, how, ...rest, ...where, ...(hostWallIds ? { hostWallIds } : {}) });
    };
    if (e.kind === "opening" && e._derived) {
      // An `open between` clause's opening: no statement of its own. A row that could not pay for
      // what stands beside it lists nothing, and is charged nothing more.
      if (located && fits(listSteps(e._derived.between)))
        row("derived", { relation: "open-between", to: [...e._derived.between] });
      else row("derived", { relation: "open-between", omitted: "budget" });
      continue;
    }
    // The statement that wrote it: its own, or its `strip` line. A pair clause is no element's.
    if (
      !site ||
      site.pair ||
      (site.stmt.kind === "strip" && !site.strip) ||
      site.stmt.kind !== (site.strip ? "strip" : e.kind)
    ) {
      row("unknown");
      continue;
    }
    const w = index.written(site);
    if (w.spent) {
      // Its statement was never read: nothing says which form it is.
      omitted = true;
      row("unknown", { omitted: "budget" });
      continue;
    }
    let to = w.to.map(prefix);
    if (site.strip) {
      // The room before it in the strip, by the id the resolver gave it.
      const made = roomOfLine.get(site.strip.node) ?? [];
      roomOfLine.set(site.strip.node, made);
      const before = made[site.strip.i - 1];
      made[site.strip.i] = e.id;
      to = site.strip.i > 0 && before !== undefined ? [before] : [];
    }
    // The wall it stands on, as resolved (the statement may say `exterior` for `exterior_1`), and
    // a curve `dim`'s element.
    // A derived wall is named only as `hostWallId`; a room, a pair or a strip's ids are never
    // walls, whatever they are called.
    if (w.toHost) {
      // `on a.north` was read as the edge of room `a` when the resolver recorded that relation
      // (the wall it then stands in may be a written one); else it is the wall it resolved to.
      const edge = (e as { _relation?: unknown })._relation;
      const onEdge = w.edgeRoom !== undefined && typeof edge === "object" && edge !== null && "edge" in edge;
      to = onEdge
        ? [prefix(w.edgeRoom!)]
        : (hostWallIds ?? (hostWallId !== undefined && !derivedWall.has(hostWallId) ? [hostWallId] : []));
    }
    if (w.toCurve && e.kind === "dim" && e._curve) to = [e._curve.target];
    const how: ProvenanceHow = w.relation !== undefined ? "relative" : w.literal ? "literal" : "computed";
    const instanceSteps = e._instance ? (w.ids.length + to.length) * (e._instance.length + 1) : 0;
    if (!located || !fits(w.steps + listSteps(to) + instanceSteps)) {
      row(how, { ...(w.relation !== undefined ? { relation: w.relation } : {}), omitted: "budget" });
      continue;
    }
    const tape = measured(e);
    if (tape === null) {
      row(how, { omitted: "budget" });
      continue;
    }
    const reads = lists(w, prefix);
    if (tape) {
      const names = sorted([...(reads.params ?? []), ...tape.params]);
      const ids = sorted([...(reads.on ?? []), ...tape.on].filter((id) => !to.includes(id)));
      if (names.length) reads.params = names;
      if (ids.length) reads.on = ids;
    }
    row(how, {
      ...(w.relation !== undefined ? { relation: w.relation, ...(to.length > 0 ? { to } : {}) } : {}),
      ...(w.align !== undefined ? { align: w.align } : {}),
      ...(w.along !== undefined ? { along: w.along } : {}),
      ...reads,
    });
  }
  const byId = (a: { id: string; kind: string }, b: { id: string; kind: string }): number =>
    a.id < b.id ? -1 : a.id > b.id ? 1 : a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : 0;
  elements.sort(byId);

  const derived_walls: DerivedWallProvenance[] = [];
  for (const s of ir.elements) {
    if (s.kind !== "walls") continue;
    for (const w of (s as RWallsFromRooms)._derivedWalls) {
      if (w.status === "demolish") continue;
      const between = w._derived?.between;
      if (!fits(listSteps(between ?? []) + listSteps([s._instance ?? ""]))) {
        derived_walls.push({ name: w.id, how: "derived", relation: "walls-from-rooms", omitted: "budget" });
        continue;
      }
      derived_walls.push({
        name: w.id,
        how: "derived",
        relation: "walls-from-rooms",
        ...(w._derived?.ring ? { ring: w._derived.ring } : {}),
        ...(between ? { to: [between[0], between[1]] } : {}),
        ...(s._instance !== undefined ? { instance: s._instance } : {}),
      });
    }
  }
  derived_walls.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

  const instances: InstanceProvenance[] = [];
  const placedAt = instancePlacesOf(ir);
  for (const i of ir.instances ?? []) {
    // Its `place` statement, by the span the resolver's frame carries: an alias may be written
    // twice (one in each branch of an `if`), and a component called as a macro places too.
    const at = placedAt.get(i.name);
    const site = index.site(at?.span, at?.file);
    const base = { name: i.name, component: i.component };
    const frame = { rotate: i.rotate, ...(i.mirror ? { mirror: i.mirror } : {}) };
    if (!site || site.stmt.kind !== "place") {
      instances.push({ ...base, how: "unknown", ...frame });
      continue;
    }
    // Read once per `place` statement however many instances it makes, and paid for first.
    const w = index.written(site);
    if (w.spent) {
      omitted = true;
      instances.push({ ...base, how: "unknown", ...frame, omitted: "budget" });
      continue;
    }
    // A nested instance's origin is written in the frame of the instance around it.
    const outer = i.name.slice(0, Math.max(0, i.name.length - site.stmt.alias.length - 1));
    const prefix = (id: string): string => (outer ? `${outer}.${id}` : id);
    const how = w.literal ? "literal" : "computed";
    if (!fits(w.steps + w.ids.length * (outer.length + 1) + listSteps(site.loops))) {
      instances.push({ ...base, how, ...frame, omitted: "budget" });
      continue;
    }
    const loops = site.loops.length > 0 ? { loops: [...site.loops] } : {};
    instances.push({ ...base, how, ...lists(w, prefix), ...frame, ...loops });
  }

  const hints = hintsOf(ir, index, fits);
  return {
    ...(omitted ? { omitted: "budget" as const } : {}),
    elements,
    derived_walls,
    ...(instances.length > 0 ? { instances } : {}),
    ...(hints.length > 0 ? { hints } : {}),
  };
}

/** A rectangle room of the plan's own frame: placed, with no outline of its own. */
const rectangle = (r: RRoom): boolean =>
  r._instance === undefined && r._unplaced !== true && r._errorValue !== true && !r.poly && !r.circle && !r.edges;

/** An id the relation clause can spell. */
const SPELLABLE = /^[A-Za-z_][A-Za-z0-9_]*$/;

/**
 * The key a room placed `dir` of a reference with `align` (index 0 leading, 1 centre, 2 trailing)
 * shares with that reference, when it stands exactly there with no gap: the coordinate where the
 * two meet, and the aligned one (doubled on the centre, so no half is taken).
 */
function meetKey(dir: RelDir, align: number, r: RRoom, own: boolean): string {
  const x0 = r.at.x;
  const y0 = r.at.y;
  const x1 = x0 + r.size.w;
  const y1 = y0 + r.size.h;
  // The reference's side the room stands on, and the room's own side that meets it.
  const meet = { "right-of": own ? x0 : x1, "left-of": own ? x1 : x0, below: own ? y0 : y1, above: own ? y1 : y0 }[dir];
  const [lo, hi] = REL_DIR_AXIS[dir] === "v" ? [y0, y1] : [x0, x1];
  const cross = align === 0 ? lo : align === 2 ? hi : lo + hi;
  return `${dir}|${align}|${meet}|${cross}`;
}

/** Whether `layout.ts`'s own arithmetic for `dir`, `align` and no gap gives the room's corner, to
 *  the bit: the same operands in the same order (`place`, `alignOffset`). */
function landsOn(dir: RelDir, align: number, room: RRoom, ref: RRoom): boolean {
  const cross = (start: number, refExtent: number, own: number): number =>
    align === 2 ? start + refExtent - own : align === 1 ? start + (refExtent - own) / 2 : start;
  const gap = 0;
  let x: number;
  let y: number;
  if (dir === "right-of" || dir === "left-of") {
    x = dir === "right-of" ? ref.at.x + ref.size.w + gap : ref.at.x - room.size.w - gap;
    y = cross(ref.at.y, ref.size.h, room.size.h);
  } else {
    x = cross(ref.at.x, ref.size.w, room.size.w);
    y = dir === "below" ? ref.at.y + ref.size.h + gap : ref.at.y - room.size.h - gap;
  }
  return x === room.at.x && y === room.at.y;
}

/** The `at (x,y)` clause of a room statement starting at `start`, when it is two written numbers. */
function atClause(
  tokens: { list: Token[]; at: ReadonlyMap<number, number> },
  span: Span,
): [number, number] | undefined {
  let i = tokens.at.get(span.start);
  const t = (k: number): Token | undefined => tokens.list[k];
  if (i === undefined || t(i)?.value !== "room") return undefined;
  i++;
  if (t(i)?.value === "id" && t(i + 1)?.value === "=") i += 3;
  const at = t(i);
  if (at?.type !== "ident" || at.value !== "at" || t(i + 1)?.value !== "(") return undefined;
  // `( [-] number , [-] number )`, and nothing else.
  let k = i + 2;
  for (const close of [",", ")"]) {
    if (t(k)?.value === "-") k++;
    if (t(k)?.type !== "number" || t(k + 1)?.value !== close) return undefined;
    k += 2;
  }
  const end = t(k - 1)!.end;
  return end <= span.end ? [at.start, end] : undefined;
}

/** The storey's hints: see the module header. One lookup per room, direction and alignment. */
function hintsOf(ir: ResolvedPlan, index: ProvenanceIndex, fits: (steps: number) => boolean): ProvenanceHint[] {
  const rooms = ir.elements.filter((e): e is RRoom => e.kind === "room" && !index.statements.plugin(e.kind));
  if (rooms.length < 2 || index.source === undefined || !fits(rooms.length)) return [];
  const order = new Map(rooms.map((r, i) => [r.id, i]));
  /** The last-resolved room on a room's chain of references, itself included. A chain the
   *  resolver accepted has no cycle; the walk is cut at the storey's room count all the same. */
  const reach = new Map<string, number>();
  const byId = new Map(rooms.map((r) => [r.id, r]));
  const reachOf = (r: RRoom): number => {
    const path: RRoom[] = [];
    let at: RRoom | undefined = r;
    let known: number | undefined;
    while (at && path.length <= rooms.length) {
      known = reach.get(at.id);
      if (known !== undefined) break;
      path.push(at);
      at = at._rel ? byId.get(at._rel.ref) : undefined;
    }
    let most = known ?? -1;
    // A chain that leaves the storey's rooms, or is cut, is never a reference.
    if (known === undefined && path[path.length - 1]?._rel) most = Infinity;
    for (let i = path.length - 1; i >= 0; i--) {
      most = Math.max(most, order.get(path[i]!.id)!);
      reach.set(path[i]!.id, most);
    }
    return most;
  };
  // Each key keeps the reference whose chain ends earliest: if that one is too late, all are.
  // A reference is written in the plan's own source under no loop, so it is there whenever the
  // hinted room is; its key carries the `if` block it stands in, and a room looks only in its own
  // block and under none: a reference in another branch is gone when that branch is not taken.
  const refs = new Map<string, { room: RRoom; reach: number }>();
  if (!fits(rooms.length * REL_DIRS.length * 3)) return [];
  for (const r of rooms) {
    if (!rectangle(r) || r._idAuthored !== true || !SPELLABLE.test(r.id) || r._file !== undefined) continue;
    const at = index.site(r.span, undefined);
    if (!at?.plain || at.stmt.kind !== "room" || at.stmt.seed) continue;
    const far = reachOf(r);
    for (const dir of REL_DIRS)
      for (let a = 0; a < 3; a++) {
        const k = `${at.branch}|${meetKey(dir, a, r, false)}`;
        const held = refs.get(k);
        if (!held || far < held.reach) refs.set(k, { room: r, reach: far });
      }
  }
  const hints: ProvenanceHint[] = [];
  let tokens: ReturnType<ProvenanceIndex["tokens"]>;
  for (const r of rooms) {
    if (!rectangle(r) || r._rel || r._file !== undefined) continue;
    const site = index.site(r.span, undefined);
    if (!site?.plain || site.stmt.kind !== "room" || !site.stmt.at || !site.stmt.size) continue;
    if (!isNumber(site.stmt.at.x) || !isNumber(site.stmt.at.y)) continue;
    const mine = order.get(r.id)!;
    let found: { dir: RelDir; align: string; ref: RRoom } | undefined;
    for (const dir of REL_DIRS) {
      for (let a = 0; a < 3 && !found; a++) {
        const k = meetKey(dir, a, r, true);
        for (const block of site.branch === 0 ? [0] : [site.branch, 0]) {
          const ref = refs.get(`${block}|${k}`);
          if (!found && ref && ref.reach < mine && landsOn(dir, a, r, ref.room))
            found = { dir, align: AXIS_ALIGNS[REL_DIR_AXIS[dir]][a]!, ref: ref.room };
        }
      }
      if (found) break;
    }
    if (!found) continue;
    if (!tokens) {
      // One pass over the source for every hint of the plan: paid for once per storey that has one.
      if (!fits(3 * index.source.length)) return hints;
      tokens = index.tokens();
    }
    const replaces = tokens && r.span ? atClause(tokens, r.span) : undefined;
    if (!replaces) continue;
    const write = `${found.dir} ${found.ref.id} align ${found.align}`;
    if (!fits(ROW_CHARS + r.id.length + 2 * write.length)) return hints;
    hints.push({ id: r.id, relation: found.dir, to: found.ref.id, align: found.align, write, replaces });
  }
  return hints.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}
