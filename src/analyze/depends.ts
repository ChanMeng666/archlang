/**
 * `describe --facts depends` (plan-soundness card PS4.1): per element, what it is derived
 * from. Opt-in; a summary that does not ask for it is unchanged by a byte.
 *
 * - `on`: the ids the element's resolution read. A relational room's reference room; the room
 *   before it in its `strip` (RM9.458), which it is laid out from; the
 *   rooms of `between A and B`; the room of `on <room>.<edge>`, `against <room>.<edge>` and
 *   `segment containing <room>.<edge>`; a `facing` target; the room of `in <room> anchor|
 *   centered`, and of `in <room>` on an `against wall` piece with no `side` (the side is
 *   inferred from it); `swing into <room>`; a pairwise wall's rooms; `dim radius|diameter`'s
 *   element; every room whose datum (`r.top|bottom|left|right|cx|cy`, or a compass alias) one
 *   of its expressions or `from <room>.<edge>` reads; and an AUTHORED host or backing wall
 *   (an opening's host, an `against wall` piece's wall, the ring a `roof … overhang` follows).
 * - `axes`: the positioning-axis labels it is placed at (`at axis <label>`, ADR 0028 §5, or `axis.3`),
 *   sorted. Always present, empty when it reads none, like `on` and `params`.
 * - `hostWallId`: the wall it is hosted on or backed onto, authored or derived.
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
 * elements (each lists at most the distinct names and ids its own statement holds, plus one
 * host) and the derived walls times their rooms (a ring's row lists its room set once; the
 * set is computed once per statement). The element count is held by `MAX_ELEMENTS`. No step
 * is charged, because no evaluation happens (there is no meter outside a resolution, see
 * `src/expr.ts`).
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

import type { PlanNode, Statement, StripNode, StripRoomChild, WallsFromRoomsNode, WallsPairClause } from "../ast.js";
import { nonElementKind } from "../elements/facets.js";
import { BUILTIN_NAMES } from "../builtins.js";
import { exprChildren, hasStatementRow, statementBodies, statementReads } from "../cursor.js";
import type { Span } from "../diagnostics.js";
import type { Expr } from "../expr.js";
import type { RFurniture, ResolvedElement, ResolvedPlan, RRoof, RRoom, RWall, RWallsFromRooms } from "../ir.js";
import { type ElementDef, pluginDefOf } from "../registry.js";
import { axisRead, splitDatum } from "../room-datums.js";
import { isPluginElement } from "../ir/side-tables.js";
import { type ContactFact, contactIndex } from "./contacts.js";
import type { KeepFact } from "./keep-facts.js";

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
  /** The room edges an authored wall or a furniture piece lies on (`./contacts.ts`), less the
   *  rooms in `on`, sorted by room then edge; absent when it lies on none. */
  contacts?: ContactFact[];
}

/** One derived wall's dependencies (`name` as in `derived_walls[]` and `heights.walls[]`). */
export interface DerivedWallDepends {
  name: string;
  /** The rooms it is derived from, and an authored wall that took a span over from it. */
  on: string[];
  /** The names its thickness expression reads. */
  params: string[];
}

/** An element whose dependencies nothing proves (AF27): one of a plugin's kind (a new kind or
 *  a replaced built-in). */
export interface DependsUnknown {
  id: string;
  kind: string;
  /**
   * Why. `reads-undeclared`: its plugin declares no `ElementDef.reads`. `reads-invalid`: the
   * declaration is malformed (an entry that is not an expression, an id that is not a string or
   * names no element of the storey, or `reads` threw). `no-statement`: its resolved element
   * carries no span that finds the statement it came from, so it has no `span` either.
   */
  reason: "reads-undeclared" | "reads-invalid" | "no-statement";
  /** Its statement's byte span (absent on `no-statement`), in `file` when imported. */
  span?: [number, number];
  file?: string;
}

/** `describe().depends`: present only when requested (`facts: ["depends"]`). */
export interface DependsFacts {
  /** Every element of the storey (but the `walls from rooms` statement itself and those in
   *  `unknown`), by id. */
  elements: DependsEntry[];
  /** Every wall `walls from rooms` derived on the storey, by name. */
  derived_walls: DerivedWallDepends[];
  /** Present (true) only when a contact was left out of some row: the storey's contact search
   *  ran past its probe budget, or an element touched more than 64 room edges (`./contacts.ts`). */
  contacts_truncated?: true;
  /** The elements whose dependencies nothing proves (a plugin's own kind, AF27), sorted by id;
   *  present only when there is one. */
  unknown?: DependsUnknown[];
  /** The plan's keeps as static facts (`./keep-facts.ts`), present only when it declares one:
   *  every keep on the top-level object, a storey's own on each `levels[]` entry. */
  keeps?: KeepFact[];
}

/** What one statement reads, in its own frame. */
interface Reads {
  names: ReadonlySet<string>;
  ids: ReadonlySet<string>;
  axes: ReadonlySet<string>;
  /** The ids a plugin declared (`ElementReads.ids`), checked against the storey's elements. */
  declared?: readonly string[];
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
  statement(span: Span | undefined, file: string | undefined): Statement | undefined;
  clause(span: Span | undefined, file: string | undefined): ClauseHit | undefined;
  /** The `strip` line a room came from. `statement` finds none for it: the strip is the statement. */
  stripRoom(span: Span | undefined, file: string | undefined): StripRoom | undefined;
  /** What `s` reads; `undefined` when nothing proves it (a plugin with no `reads`), `null` when
   *  its plugin's declaration is malformed (`statementReads`). */
  reads(s: Statement): Reads | null | undefined;
  /** Whether an element of `kind` whose statement is not found may still be given a row: a
   *  kind the core reads itself, with no plugin def for it. */
  readable(kind: string): boolean;
  /** Whether elements of `kind` come from a def the core cannot read (`pluginDefOf`): their
   *  resolved shape is the plugin's, never read as the built-in's (AF27). */
  plugin(kind: string): boolean;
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
    return [room, { shared, own, ...(i > 0 ? { previous: strip.rooms[i - 1]! } : {}) }];
  });
}

const BUILTINS: ReadonlySet<string> = new Set(BUILTIN_NAMES);

/** Index every statement of the linked plan: its body, its components, their nested scopes.
 *  `plugins` are the compile's (`CompileOptions.plugins`): a statement of a kind one of them
 *  defines with its own `resolve` reads what its `reads` declares (`pluginDefOf`). */
export function indexStatements(plan: PlanNode, plugins?: readonly ElementDef[]): StatementIndex {
  const byKey = new Map<string, Statement>();
  const clauses = new Map<string, ClauseHit>();
  const stripRooms = new Map<string, StripRoom>();
  const seen = new Set<unknown>();
  const go = (body: readonly Statement[], file: string | undefined): void => {
    for (const s of body) {
      if (s.span && !byKey.has(key(s.span, file))) byKey.set(key(s.span, file), s);
      if (s.kind === "walls") for (const p of s.pairs ?? []) clauses.set(key(p.span, file), { stmt: s, pair: p });
      if (s.kind === "strip") for (const [r, at] of stripRoomsOf(s)) if (r.span) stripRooms.set(key(r.span, file), at);
      for (const b of statementBodies(s)) go(b, file);
    }
  };
  const comps = (m: ReadonlyMap<string, import("../ast.js").ComponentDef> | undefined): void => {
    for (const c of m?.values() ?? []) {
      if (seen.has(c)) continue;
      seen.add(c);
      go(c.body, c.file);
      comps(c.scope);
    }
  };
  go(plan.body, undefined);
  comps(plan.components);
  const memo = new Map<Statement, Reads | null | undefined>();
  // The registry's rule (`pluginDefOf`), over the compile's plugins: the last of a kind wins.
  const byKind = new Map(plugins?.map((p) => [p.kind, p]));
  const pluginOf = (kind: string) => pluginDefOf({ byKind }, kind);
  return {
    statement: (span, file) => (span ? byKey.get(key(span, file)) : undefined),
    clause: (span, file) => (span ? clauses.get(key(span, file)) : undefined),
    stripRoom: (span, file) => (span ? stripRooms.get(key(span, file)) : undefined),
    reads(s) {
      if (!memo.has(s)) memo.set(s, readsOf(s, pluginOf(s.kind)));
      return memo.get(s);
    },
    readable: (kind) => !pluginOf(kind) && hasStatementRow(kind),
    plugin: (kind) => pluginOf(kind) !== undefined,
  };
}

/** The names an expression reads (minus those its own function literals bind), and the rooms
 *  of the datums it reads. */
function walkExprs(exprs: readonly Expr[], names: Set<string>, ids: Set<string>, axes?: Set<string>): void {
  /** The names a function literal around the node binds, each with how many literals bind it. */
  const bound = new Map<string, number>();
  const go = (e: Expr): void => {
    if (e.t === "ref") {
      const axis = axisRead(e.name);
      const d = e.name.includes(".") ? splitDatum(e.name) : undefined;
      if (axis !== undefined) axes?.add(axis);
      else if (d) ids.add(d.room);
      else if (!bound.has(e.name)) names.add(e.name);
    } else if (e.t === "call" && !BUILTINS.has(e.callee) && !bound.has(e.callee)) names.add(e.callee);
    // A function literal's parameters are bound inside it: counted in and out, never copied, so
    // nested literals cost their own parameters only (RM9.287).
    const params = e.t === "fnlit" ? e.params : [];
    for (const p of params) bound.set(p, (bound.get(p) ?? 0) + 1);
    for (const c of exprChildren(e)) go(c);
    for (const p of params) {
      const n = bound.get(p)! - 1;
      if (n === 0) bound.delete(p);
      else bound.set(p, n);
    }
  };
  for (const e of exprs) go(e);
}

/** The bound names expressions read (a `let`, a parameter, a user function), minus built-ins
 *  and the names their own function literals bind; datums are not names. */
export function exprNames(exprs: readonly Expr[]): Set<string> {
  const names = new Set<string>();
  walkExprs(exprs, names, new Set());
  return names;
}

/** The room of a dotted `<room>.<edge>` written outside an expression. */
const datumRoom = (name: string | undefined, ids: Set<string>): void => {
  const d = name !== undefined ? splitDatum(name) : undefined;
  if (d) ids.add(d.room);
};

/** What `s` reads: `plugin`'s declared `reads` when its kind has a plugin def, else the core's
 *  own reading; `undefined` when nothing proves it, `null` when it is malformed
 *  (`statementReads`). */
function readsOf(s: Statement, plugin?: ElementDef): Reads | null | undefined {
  const r = statementReads(s, plugin);
  if (!r) return r;
  const names = new Set<string>();
  const ids = new Set<string>(r.ids);
  const axes = new Set<string>();
  walkExprs(r.exprs, names, ids, axes);
  if (plugin) return { names, ids, axes, declared: r.ids };
  switch (s.kind) {
    case "room":
      if (s.rel) ids.add(s.rel.ref);
      break;
    case "wall":
      if (s.relation?.kind === "between") ids.add(s.relation.a.id).add(s.relation.b.id);
      else if (s.relation) for (const r of s.relation.rooms) ids.add(r.id);
      break;
    case "door":
    case "window":
    case "opening": {
      datumRoom(s.attach?.wall, ids);
      for (const pos of [s.attach?.pos, "between" in s ? s.between?.pos : undefined]) {
        if (pos?.kind === "from" && "datum" in pos.from) datumRoom(pos.from.datum, ids);
        if (pos?.kind === "axis") axes.add(pos.label);
      }
      if ("between" in s && s.between) ids.add(s.between.a.id).add(s.between.b.id);
      if (s.kind === "door" && s.swingInto !== undefined) ids.add(s.swingInto);
      if (s.kind === "door" && s.landing) ids.add(s.landing.stair);
      break;
    }
    case "furniture":
      datumRoom(s.againstEdge?.edge, ids);
      if (s.against?.segmentSelect?.kind === "containing") datumRoom(s.against.segmentSelect.edge, ids);
      if (s.facing) ids.add(s.facing.target);
      // `in <room>` places a room-relative piece, and picks an `against wall` piece's face
      // when no `side` is written; on an `at (x,y)` piece it only says whose it is.
      if (s.room !== undefined && (s.place || (s.against && s.against.side === undefined))) ids.add(s.room);
      break;
    case "dim":
      if (s.curve) {
        ids.add(s.curve.ref);
        if (s.curve.segmentSelect?.kind === "containing") datumRoom(s.curve.segmentSelect.edge, ids);
      }
      break;
    // These read nothing beyond their expressions.
    case "column":
    case "stair":
    case "elevator":
    case "escalator":
    case "roof":
    case "void":
    case "outdoor":
    case "fence":
    case "walls":
    case "section":
    case "route":
      break;
    // A roof window reads the roof it names (`roof <id>`); one found by its centre names none.
    case "roof_window":
      if (s.roof !== undefined) ids.add(s.roof);
      break;
    default:
      nonElementKind(s.kind);
  }
  return { names, ids, axes };
}

/** The ids one statement's resolution reads (its `on`, before namespacing), for the resolver's
 *  AF3 sweep: a statement that reads an element dropped for the error value goes with it.
 *  `plugin` is its kind's plugin def (`pluginDefOf`): one that declares no `reads`, or a
 *  malformed one, names no id the sweep can prove, so the sweep takes none with it (AF27); nor
 *  does one whose declared id names nothing, which the sweep checks against the storey. */
export function statementReadIds(s: Statement, plugin?: ElementDef): ReadonlySet<string> {
  return readsOf(s, plugin)?.ids ?? new Set();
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

/** The `depends` fact of one storey. */
export function dependsFacts(ir: ResolvedPlan, index: StatementIndex): DependsFacts {
  // A plugin's room is not read as a built-in room (AF27): `kind` is all the core knows of it.
  const rooms = ir.elements.filter((e): e is RRoom => e.kind === "room" && !index.plugin(e.kind));
  const wallsById = new Map(ir.walls.map((w) => [w.id, w]));
  const statements = ir.elements.filter((e): e is RWallsFromRooms => e.kind === "walls");
  const ns = (e: { _instance?: string }) => (id: string) => (e._instance ? `${e._instance}.${id}` : id);
  const namesOf = (exprs: readonly (Expr | undefined)[]): Set<string> => {
    const names = new Set<string>();
    walkExprs(
      exprs.filter((x): x is Expr => x !== undefined),
      names,
      new Set(),
    );
    return names;
  };

  const contacts = contactIndex(rooms);
  /** Every id an element of the storey or a wall carries: what a plugin's declared id must name. */
  const known = new Set([...ir.elements.map((e) => e.id), ...wallsById.keys()]);
  const elements: DependsEntry[] = [];
  const unknown: DependsUnknown[] = [];
  /** The room each strip line made. A strip's rooms resolve in its own order, so the line before
   *  is here by the time a line is read. A strip is never repeated (`E_STRIP_NEST`). */
  const roomOfLine = new Map<StripRoomChild, string>();
  for (const e of ir.elements as ResolvedElement[]) {
    if (e.kind === "walls") continue;
    const on = new Set<string>();
    let params: Iterable<string> = [];
    let axes: Iterable<string> = [];
    let hostWallId: string | undefined;
    const prefix = ns(e);
    const clause = e.kind === "opening" && e._derived ? index.clause(e.span, e._file) : undefined;
    if (e.kind === "opening" && e._derived && clause?.pair.kind === "open") {
      // A derived `open between` opening: its clause's width, its pair.
      for (const r of e._derived.between) on.add(r);
      params = namesOf([clause.pair.width]);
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
        params = r.names;
        axes = r.axes;
        for (const id of r.ids) on.add(prefix(id));
      } else if (e.kind === "room") {
        // No statement of its own, and the core's room: one of a strip, or one nothing wrote.
        const line = index.stripRoom(e.span, e._file);
        if (line) {
          const parts = [index.reads(line.shared), index.reads(line.own)];
          params = parts.flatMap((p) => [...(p?.names ?? [])]);
          axes = parts.flatMap((p) => [...(p?.axes ?? [])]);
          const before = line.previous && roomOfLine.get(line.previous);
          if (before !== undefined) on.add(before);
          roomOfLine.set(line.own.rooms[0]!, e.id);
        }
      }
    }
    // A plugin's element (AF27) is what its `reads` declares: its resolved shape is its own, so
    // neither its host nor its contacts are read off it as a built-in's would be.
    const core = !index.plugin(e.kind);
    // The wall it is hosted on or backed onto: always `hostWallId`; in `on` only when authored.
    if (core) {
      if (e.kind === "door" || e.kind === "window" || e.kind === "opening") hostWallId = e.host?.wallId;
      else if (e.kind === "furniture") hostWallId = (e as RFurniture)._againstWall;
      else if (e.kind === "roof") hostWallId = (e as RRoof)._follows;
    }
    if (hostWallId !== undefined) on.add(hostWallId);
    // A derived wall is never named in `on` (ADR 0028 §3), even where the author could spell
    // it: it is reached through `hostWallId` and its own `derived_walls[]` row.
    for (const id of [...on]) if (wallsById.get(id)?._derived) on.delete(id);
    on.delete(e.id);
    const touches =
      core && ((e.kind === "wall" && !(e as RWall)._derived) || e.kind === "furniture")
        ? contacts.of(e as RWall | RFurniture, on)
        : [];
    elements.push({
      id: e.id,
      kind: e.kind,
      on: sorted(on),
      params: sorted(params),
      axes: sorted(axes),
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
    let ring: string[] | undefined;
    for (const w of s._derivedWalls) {
      // A demolished derived wall (B3a) is gone from the analysis, like an authored one.
      if (w.status === "demolish") continue;
      const between = w._derived?.between;
      if (!between && ring === undefined) ring = roomSet(s, rooms);
      const on = new Set(between ?? ring);
      // An authored wall that took a span of this run over: the remainder's ends follow it.
      // A piece split off a run is named `<run>~<n>`.
      const row = rowOf.get(w.id) ?? rowOf.get(w.id.replace(/~\d+$/, ""));
      for (const d of row?.dropped ?? []) on.add(d.by);
      let thickness: Expr | undefined;
      if (ast) {
        if (w._derived?.ring) thickness = ast.exterior;
        else thickness = (between && thicknessOf.get(pairKey(between[0], between[1]))) || ast.partition;
      }
      derived_walls.push({ name: w.id, on: sorted(on), params: sorted(namesOf([thickness])) });
    }
  }
  derived_walls.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  return {
    elements,
    derived_walls,
    ...(contacts.truncated() ? { contacts_truncated: true as const } : {}),
    ...(unknown.length > 0 ? { unknown: unknown.sort(byId) } : {}),
  };
}
