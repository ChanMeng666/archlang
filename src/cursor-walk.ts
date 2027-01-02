/**
 * The walk over a parsed plan's statements and expressions, and the node under a cursor.
 * Apart because the playground's compiler chunk takes whole files (`src/compile-path.ts`), and no compile reads this.
 */
import type { ComponentDef, PlanNode, Statement } from "./ast.js";
import { nonElementKind } from "./elements/facets.js";
import type { Span } from "./diagnostics.js";
import type { Expr } from "./expr.js";
import { exprSpan } from "./expr.js";
import { siteBlock } from "./site-block.js";
import { exprChildren } from "./cursor.js";
import { statementReads } from "./cursor-reads.js";
import { isPluginStatement } from "./while-deprecation.js";

/** Inclusive containment: `offset` lies within `[span.start, span.end]`. */
function inSpan(span: Span | undefined, offset: number): boolean {
  return span !== undefined && offset >= span.start && offset <= span.end;
}

/** The core's reading of a statement's expressions ({@link statementReads}); none for a kind it
 *  does not read (a plugin's), which the walkers built on this (the cursor, {@link eachExpr})
 *  step over without throwing. The LSP reads a plugin's through its `reads` (AF27). */
export function statementExprs(s: Statement): Expr[] {
  return statementReads(s)?.exprs ?? [];
}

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

/** The innermost span-bearing expression at `offset`, searching children first. */
function deepestExpr(e: Expr, offset: number): Expr | undefined {
  for (const c of exprChildren(e)) {
    const hit = deepestExpr(c, offset);
    if (hit) return hit;
  }
  return inSpan(exprSpan(e), offset) ? e : undefined;
}

/** What the cursor found at a UTF-16 offset. */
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

/** Visit every statement depth-first, carrying the outermost plugin span for input validation. */
export function eachStatement(plan: PlanNode, visit: (s: Statement, pluginSpan?: Span) => void): void {
  const go = (body: Statement[], outer?: Span): void => {
    for (const s of body) {
      const pluginSpan = outer ?? (isPluginStatement(s) ? s.span : undefined);
      visit(s, pluginSpan);
      for (const b of statementBodies(s)) go(b, pluginSpan);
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
