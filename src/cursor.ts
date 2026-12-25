/**
 * Read-only navigation over the parsed AST (a `LinkedNode`-style cursor).
 *
 * Given a byte offset it finds the innermost span-bearing node covering it
 * (statement, component, and/or expression) plus the enclosing statement path;
 * it also walks every statement / expression for whole-document passes (rename,
 * reference search). Pure and zero-dependency — reuses the `span` fields the
 * parser already records and {@link exprSpan}. Consumed by the LSP (T5.3) and
 * `explain` (T5.5). Borrows Typst `typst-syntax`'s `LinkedNode` cursor idea.
 *
 * Charges the step meter for one thing only: what a plugin's `ElementDef.reads` declares, one
 * step per declared id and expression node, read during a resolution's error-value sweep
 * (`statementReads`, RM9.287). Outside a resolution no meter runs.
 */

import type {
  AstElement,
  ComponentDef,
  ExprPoint,
  FloorClause,
  OpeningAttach,
  PlanNode,
  Statement,
  WallArcNode,
} from "./ast.js";
import { nonElementKind } from "./elements/facets.js";
import type { Span } from "./diagnostics.js";
import type { Expr } from "./expr.js";
import { StepLimitSignal, chargeSteps, exprSpan } from "./expr.js";
import type { ElementDef } from "./registry.js";
import { siteBlock } from "./site-block.js";

/** Inclusive containment: `offset` lies within `[span.start, span.end]`. */
function inSpan(span: Span | undefined, offset: number): boolean {
  return span !== undefined && offset >= span.start && offset <= span.end;
}

/** Anything `statementExprs`' per-kind handlers can push an `Expr` onto — a real
 *  `Expr[]` satisfies this (its own `push` is strictly more capable), so no
 *  wrapper allocation is needed at the call site. */
type ExprSink = { push(...es: Expr[]): void };

const pt = (out: ExprSink, p: ExprPoint | undefined): void => {
  if (p) out.push(p.x, p.y);
};

/** A door/window/opening's leading placement: `on <wall> at <pos>` contributes its
 *  (expression) position; `at (x,y)` contributes the point. */
const openingLead = (
  out: ExprSink,
  s: { at?: ExprPoint; attach?: OpeningAttach; between?: { pos: OpeningAttach["pos"] } },
): void => {
  const pos = s.attach?.pos ?? s.between?.pos;
  if (pos) {
    if ("value" in pos && pos.value !== undefined) out.push(pos.value);
  } else {
    pt(out, s.at);
  }
};

/** A chain's vertices in source order: the arc clause trails the point it arrives at, so its
 *  radius follows that point. A wall and a `room polygon` index their arcs alike. */
const chain = (out: ExprSink, points: readonly ExprPoint[], arcs: readonly (WallArcNode | undefined)[] = []): void => {
  points.forEach((p, i) => {
    pt(out, p);
    const arc = i > 0 ? arcs[i - 1] : undefined;
    if (arc) out.push(arc.radius);
  });
};

/** The measures of a room's `floor boards` clause (a strip's room child carries one too). */
const floor = (out: ExprSink, f: FloorClause | undefined): void => {
  const b = f?.boards;
  if (!b) return;
  out.push(b.size.w, b.size.h);
  if (b.joint !== undefined) out.push(b.joint);
  if (typeof b.along === "object") out.push(b.along);
  pt(out, b.origin);
};

/**
 * One `Expr`-collecting handler per {@link Statement} kind, keyed by `kind` so adding
 * a new statement kind fails typecheck here until it is handled — the switch this
 * replaced had no such guarantee (silently reachable with no case, as `opening` and
 * `level` both were: `opening`'s attach position and width were invisible to the LSP,
 * and `level`'s `height` binding could not be renamed).
 *
 * Each handler lists every {@link Expr}-typed field the AST holds for that kind
 * (`test/cursor-exhaustive.test.ts` reads them off the `Statement` type), never a subset convenient for the first caller —
 * this is also what `eachExpr`/`eachStatement`/the LSP rename walk see, so a field
 * missing here is a use `arch lsp rename` silently drops.
 *
 * Each handler pushes in the grammar's own left-to-right order (the order
 * `statement-print.ts` prints: the source order, unless the clauses after a placement were
 * written in another one, `src/clause-order.ts`) wherever doing so costs
 * nothing extra — `resolveNames` (`lsp-scope.ts`) feeds this straight into rename/references,
 * so a caller that reports "first use" or diffs two runs is reading a real position, not
 * an implementation accident. The one place this is not quite true: a `dim
 * radius|diameter` call-out's `from`/`to` are a parse-time PLACEHOLDER with no source
 * position of their own (`elements/dim.ts`) and are always emitted first, ahead of the
 * real `segment`/`offset`/`text` clauses that follow them in the source.
 */
const STATEMENT_EXPRS: { [K in Statement["kind"]]: (s: Extract<Statement, { kind: K }>, out: ExprSink) => void } = {
  wall: (s, out) => {
    out.push(s.thickness);
    if (s.materialScale !== undefined) out.push(s.materialScale);
    if (s.materialAngle !== undefined) out.push(s.materialAngle);
    if (s.height !== undefined) out.push(s.height);
    chain(out, s.points, s.arcs);
  },
  room: (s, out) => {
    pt(out, s.at);
    chain(out, s.polygon ?? [], s.arcs);
    if (s.circle) {
      pt(out, s.circle.c);
      out.push(s.circle.r);
    }
    // A relational room's `gap` sits INSIDE the `DIR ref align E gap G` clause, which
    // the grammar prints before `size` — so it comes first here too.
    if (s.rel?.gap !== undefined) out.push(s.rel.gap);
    if (s.size) out.push(s.size.w, s.size.h);
    if (s.label) out.push(s.label);
    pt(out, s.labelAt);
    floor(out, s.floor);
  },
  door: (s, out) => {
    openingLead(out, s);
    out.push(s.width);
    if (s.open !== undefined) out.push(s.open);
    if (s.head !== undefined) out.push(s.head);
  },
  window: (s, out) => {
    openingLead(out, s);
    out.push(s.width);
    if (s.sill !== undefined) out.push(s.sill);
    if (s.head !== undefined) out.push(s.head);
  },
  opening: (s, out) => {
    openingLead(out, s);
    out.push(s.width);
    if (s.head !== undefined) out.push(s.head);
  },
  furniture: (s, out) => {
    pt(out, s.at);
    if (s.against) {
      if (s.against.segment !== undefined) out.push(s.against.segment);
      if (s.against.offset !== undefined) out.push(s.against.offset);
    }
    if (s.againstEdge?.offset !== undefined) out.push(s.againstEdge.offset);
    if (s.place?.mode === "anchor" && s.place.inset !== undefined) out.push(s.place.inset);
    if (s.size) out.push(s.size.w, s.size.h);
    if (s.label) out.push(s.label);
    if (s.rotate !== undefined) out.push(s.rotate);
    if (s.clear?.front !== undefined) out.push(s.clear.front);
    if (s.clear?.sides !== undefined) out.push(s.clear.sides);
  },
  dim: (s, out) => {
    // `from`/`to` are placeholders with no source position on the curve form — see the
    // handler-table doc comment. `segment` (curve form only) trails the reference in the
    // grammar and leads `offset`, which the non-curve form's written points precede.
    pt(out, s.from);
    pt(out, s.to);
    if (s.curve?.segment !== undefined) out.push(s.curve.segment);
    out.push(s.offset);
    if (s.text) out.push(s.text);
  },
  column: (s, out) => {
    pt(out, s.at);
    out.push(s.size.w, s.size.h);
  },
  stair: (s, out) => {
    // The block form writes `width` first, then its pieces, as the source reads.
    if (s.pieces) {
      if (s.width !== undefined) out.push(s.width);
      for (const p of s.pieces) {
        pt(out, p.at);
        out.push(p.size.w, p.size.h);
        if (p.risers !== undefined) out.push(p.risers);
        if (p.winders !== undefined) out.push(p.winders);
      }
      return;
    }
    pt(out, s.at);
    if (s.size) out.push(s.size.w, s.size.h);
    if (s.width !== undefined) out.push(s.width);
  },
  elevator: (s, out) => {
    pt(out, s.at);
    out.push(s.size.w, s.size.h);
  },
  escalator: (s, out) => {
    pt(out, s.at);
    out.push(s.size.w, s.size.h);
  },
  roof: (s, out) => {
    // Exactly one of the two spellings is present; the `wall` clause is an id, not an
    // expression, so it contributes nothing here.
    if (s.overhang) out.push(s.overhang);
    if (s.verge) out.push(s.verge);
    if (s.eaves) out.push(s.eaves);
    for (const p of s.polygon ?? []) pt(out, p);
    const sl = s.edges ?? s.slope;
    if (sl) for (const e of [sl.pitch, sl.eaves, sl.ceiling, sl.slope, sl.flat]) if (e) out.push(e);
    for (const d of sl?.sides ?? []) for (const e of [d.pitch, d.eaves, d.ceiling]) if (e) out.push(e);
    for (const d of s.dormers ?? []) for (const e of [d.from, d.to, d.eaves, d.pitch, d.ceiling]) if (e) out.push(e);
  },
  void: (s, out) => {
    // Exactly one of the two spellings is present; the `rail` edges are words and literal
    // edge numbers, not expressions.
    pt(out, s.at);
    if (s.size) out.push(s.size.w, s.size.h);
    for (const p of s.polygon ?? []) pt(out, p);
  },
  outdoor: (s, out) => {
    // Exactly one of the two spellings is present. `surface`, the `rail` edges and the steps' direction and side
    // are closed-vocabulary WORDS, not expressions, so none contributes here.
    pt(out, s.at);
    if (s.size) out.push(s.size.w, s.size.h);
    for (const p of s.polygon ?? []) pt(out, p);
    if (s.label) out.push(s.label);
    if (s.steps) out.push(s.steps.risers, s.steps.going);
    if (s.steps?.drop) out.push(s.steps.drop);
  },
  fence: (s, out) => {
    for (const p of s.points) pt(out, p);
  },
  walls: (s, out) => {
    out.push(s.exterior);
    out.push(s.partition);
    for (const p of s.pairs ?? []) {
      if (p.kind === "open") {
        if (p.width !== undefined) out.push(p.width);
      } else out.push(p.thickness);
    }
  },
  section: (s, out) => {
    pt(out, s.from);
    pt(out, s.to);
  },
  route: (s, out) => {
    for (const p of s.points) pt(out, p);
    if (s.label) out.push(s.label);
  },
  roof_window: (s, out) => {
    pt(out, s.at);
    out.push(s.width, s.length);
  },
  strip: (s, out) => {
    pt(out, s.at);
    out.push(s.gap);
    if (s.cross !== undefined) out.push(s.cross);
    for (const r of s.rooms) {
      out.push(r.main);
      if (r.cross !== undefined) out.push(r.cross);
      if (r.label) out.push(r.label);
      floor(out, r.floor);
    }
  },
  let: (s, out) => out.push(s.value),
  assign: (s, out) => out.push(s.value),
  instance: (s, out) => {
    for (const a of s.args) out.push(a);
  },
  place: (s, out) => {
    for (const a of s.args) out.push(a);
    pt(out, s.at);
  },
  for: (s, out) => out.push(s.iter),
  if: (s, out) => out.push(s.cond),
  while: (s, out) => out.push(s.cond),
  set: (s, out) => {
    for (const o of s.over) out.push(o.value);
  },
  level: (s, out) => {
    if (s.height !== undefined) out.push(s.height);
    if (s.slab !== undefined) out.push(s.slab);
    if (s.clear !== undefined) out.push(s.clear);
  },
  zone: () => {
    // A zone is a pure lexical/metadata wrapper (label is a string, not an Expr) —
    // no expression of its own; its body is walked separately (`statementBodies`).
  },
  keep: (s, out) => {
    // A keep's values, in source order: its `<mm>`, or a `stacked` keep's levels.
    if (s.form === "offset" || s.form === "min-clear" || s.form === "fixed") out.push(s.mm);
    else if (s.form === "stacked") for (const l of s.levels) out.push(l);
    else if (s.form === "site-setback") for (const x of s.sides) out.push(x.mm);
    else if (s.form === "site-coverage" || s.form === "site-far") out.push(s.max);
  },
  error: () => {
    // A parse failure carries no evaluable expression.
  },
};

/** What one statement reads (AF27): its expressions, and the element ids a plugin declares it
 *  names outside them (always empty for the core's own kinds, which name theirs in the AST). */
export interface StatementReads {
  exprs: Expr[];
  ids: readonly string[];
}

/**
 * Every expression a statement READS, in the grammar's own left-to-right order (see the
 * {@link STATEMENT_EXPRS} table's doc comment for the one named exception, a `dim
 * radius|diameter` call-out's placeholder `from`/`to`), for `describe --facts depends`, the
 * resolver's error-value sweep and the LSP. `plugin` is the def of a statement kind whose node
 * the core cannot read (`pluginDefOf`, `src/registry.ts`: a new kind, or a built-in kind
 * replaced with its own `resolve`): its declared `reads` is the whole truth (`undefined`
 * entries dropped: an optional clause not written; a repeated entry once), checked before
 * anything walks it ({@link wellFormed}; malformed, or throwing, this is `null`: invalid,
 * nothing it declared is used), and without one the plugin's node is opaque, so this is
 * `undefined`: unknown, never an empty list. So is a kind with no row and no plugin. The
 * furniture clauses PS3.7 added (`against <room>.<edge> offset <mm>`,
 * `clear front|sides <mm>`) were once read here only, outside {@link STATEMENT_EXPRS}, so the
 * LSP's rename and references missed a `let` used in them. They joined the table when the
 * shipped examples first wrote `against <room>.<edge> offset` (PS2.11a), which
 * `test/cursor-exhaustive.test.ts` reads.
 */
export function statementReads(s: Statement, plugin?: ElementDef): StatementReads | null | undefined {
  if (plugin) {
    if (!plugin.reads) return undefined;
    try {
      const r = plugin.reads(s as AstElement);
      // What the plugin declared is its own to build, but every walk over it is the core's: one
      // step per declared expression and id, charged before either is copied or checked, and one
      // per node `wellFormed` visits (RM9.287). Outside a resolution no meter runs and this is free.
      const ids = r.ids ?? [];
      chargeSteps((Array.isArray(r.exprs) ? r.exprs.length : 0) + (Array.isArray(ids) ? ids.length : 0));
      const exprs = [...new Set(r.exprs.filter((e) => e !== undefined))];
      if (Array.isArray(ids) && ids.every((i) => typeof i === "string") && wellFormed(exprs)) return { exprs, ids };
    } catch (e) {
      // The plan's budget ran out: that is the resolution's to report, not a malformed `reads`.
      if (e instanceof StepLimitSignal) throw e;
      // A `reads` that throws, or data that does when walked, declared nothing usable.
    }
    return null;
  }
  if (!hasStatementRow(s.kind)) return undefined;
  const exprs: Expr[] = [];
  (STATEMENT_EXPRS[s.kind] as (s: Statement, out: ExprSink) => void)(s, exprs);
  return { exprs, ids: [] };
}

/**
 * Whether a plugin's declared expressions are what every walker of them assumes (AF27): each
 * node an object, its children nodes, a `ref` with a string name, a `call` with a string callee
 * and an argument list, a `fnlit` with a parameter list, and the whole a tree as the parser
 * makes it: a node reached twice (a cycle, or a shared subtree a walk would repeat), or a hole
 * in a child list, fails it. Each node visited, and each child list before it is copied, is
 * charged to the step meter (RM9.287). A throw while checking is the caller's to catch. Spans are the
 * editor's to check (`src/lsp.ts`): nothing else reads a plugin expression's span.
 */
function wellFormed(exprs: readonly unknown[]): boolean {
  const seen = new Set<unknown>();
  const ok = (e: Expr): boolean => {
    if (seen.has(e) || typeof e?.t !== "string") return false;
    chargeSteps(1);
    seen.add(e);
    // The lists read before the children: a string's parts and a function literal's parameters,
    // each charged by its length before it is walked or copied.
    if (e.t === "str") {
      if (!Array.isArray(e.parts)) return false;
      chargeSteps(e.parts.length);
    }
    if (e.t === "fnlit") {
      if (!Array.isArray(e.params)) return false;
      chargeSteps(e.params.length);
      if (!e.params.every((p) => typeof p === "string")) return false;
    }
    const kids = exprChildren(e);
    if (typeof (e.t === "ref" ? e.name : e.t === "call" ? e.callee : "") !== "string" || !Array.isArray(kids))
      return false;
    chargeSteps(kids.length);
    return [...kids].every(ok);
  };
  return exprs.every((e) => ok(e as Expr));
}

/** The core's reading of a statement's expressions ({@link statementReads}); none for a kind it
 *  does not read (a plugin's), which the walkers built on this (the cursor, {@link eachExpr})
 *  step over without throwing. The LSP reads a plugin's through its `reads` (AF27). */
export function statementExprs(s: Statement): Expr[] {
  return statementReads(s)?.exprs ?? [];
}

/** Whether the core reads a statement of this kind itself: false for a plugin's own kind. */
export const hasStatementRow = (kind: string): boolean => Object.hasOwn(STATEMENT_EXPRS, kind);

/** The nested statement blocks of a control-flow statement (empty otherwise). */
export function statementBodies(s: Statement): Statement[][] {
  switch (s.kind) {
    case "for":
    case "while":
    // A `level` block's body is an ordinary statement list, so every walker built on
    // this helper (the cursor, `eachStatement`, `eachExpr`, and therefore the LSP) sees
    // inside a storey exactly as it sees inside a loop.
    case "level":
    // A `zone` block is a pure metadata wrapper around an ordinary statement list, so
    // every walker must see straight through it — a cursor inside a zoned room still
    // resolves to that room, and `eachStatement` still reaches it.
    case "zone":
      return [s.body];
    case "if":
      return s.else ? [s.then, s.else] : [s.then];
    // No element statement nests a statement list (a stair's `pieces` are clauses, not
    // statements).
    case "wall":
    case "room":
    case "door":
    case "window":
    case "opening":
    case "furniture":
    case "dim":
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
    case "roof_window":
      return [];
    default:
      nonElementKind(s.kind);
      return [];
  }
}

/** The sub-expressions of an expression, in source order. */
export function exprChildren(e: Expr): Expr[] {
  switch (e.t) {
    case "str":
      return e.parts.filter((p): p is Expr => typeof p !== "string");
    case "arr":
      return e.items;
    case "unary":
      return [e.e];
    case "bin":
      return [e.l, e.r];
    case "range":
      return [e.lo, e.hi];
    case "index":
      return [e.base, e.idx];
    case "call":
      return e.args;
    case "fnlit":
      return [e.body];
    case "if":
      return [e.cond, e.then, e.else];
    case "num":
    case "bool":
    case "ref":
      return [];
    default: {
      // A new `Expr` form with no case fails the typecheck here.
      const unhandled: never = e;
      void unhandled;
      return [];
    }
  }
}

/** The innermost span-bearing expression at `offset`, searching children first. */
function deepestExpr(e: Expr, offset: number): Expr | undefined {
  for (const c of exprChildren(e)) {
    const hit = deepestExpr(c, offset);
    if (hit) return hit;
  }
  return inSpan(exprSpan(e), offset) ? e : undefined;
}

/** What the cursor found at a byte offset. */
export interface CursorHit {
  /** The innermost statement enclosing the offset (may be an `error` node). */
  stmt?: Statement;
  /** The component definition enclosing the offset, if the offset is in one. */
  component?: ComponentDef;
  /** The innermost expression at the offset (e.g. a `ref`), if any. */
  expr?: Expr;
  /** Enclosing statements, outermost-first. */
  path: Statement[];
}

/** Locate the innermost AST node covering `offset`. */
export function nodeAt(plan: PlanNode, offset: number): CursorHit {
  const path: Statement[] = [];
  let stmt: Statement | undefined;
  let expr: Expr | undefined;

  const visitBody = (body: Statement[]): void => {
    for (const s of body) {
      if (!inSpan(s.span, offset)) continue;
      stmt = s;
      path.push(s);
      for (const e of statementExprs(s)) {
        const hit = deepestExpr(e, offset);
        if (hit) expr = hit;
      }
      for (const b of statementBodies(s)) visitBody(b);
    }
  };

  visitBody(plan.body);
  let component: ComponentDef | undefined;
  for (const c of plan.components.values()) {
    if (inSpan(c.span, offset)) {
      component = c;
      visitBody(c.body);
    }
  }
  return { stmt, component, expr, path };
}

/** Visit every statement in the plan and its component bodies (depth-first). */
export function eachStatement(plan: PlanNode, visit: (s: Statement) => void): void {
  const go = (body: Statement[]): void => {
    for (const s of body) {
      visit(s);
      for (const b of statementBodies(s)) go(b);
    }
  };
  go(plan.body);
  for (const c of plan.components.values()) go(c.body);
}

/** Visit every expression (and sub-expression) in the plan, INCLUDING the plan-level
 *  settings (`height`, `axes { … }`, `site { … boundary … }`) that carry one — none
 *  of these are a statement, so `statementExprs` cannot see them. `exprsOf` gives a
 *  statement's expressions (the LSP's reads a plugin's through its `reads`, AF27). */
export function eachExpr(
  plan: PlanNode,
  visit: (e: Expr) => void,
  exprsOf: (s: Statement) => readonly Expr[] = statementExprs,
): void {
  const goExpr = (e: Expr): void => {
    visit(e);
    for (const c of exprChildren(e)) goExpr(c);
  };
  if (plan.height !== undefined) goExpr(plan.height);
  if (plan.clear !== undefined) goExpr(plan.clear);
  if (plan.axes) {
    for (const e of plan.axes.x) goExpr(e);
    for (const e of plan.axes.y) goExpr(e);
  }
  const site = siteBlock(plan);
  if (site?.boundary) {
    for (const p of site.boundary) {
      goExpr(p.x);
      goExpr(p.y);
    }
  }
  eachStatement(plan, (s) => {
    for (const e of exprsOf(s)) goExpr(e);
  });
}
