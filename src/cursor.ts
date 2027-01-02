/**
 * Expressions of resolved element statements, in source order. The resolver's AF3 sweep
 * only sees elements. The full statement table and plugin checks live in cursor-reads.ts.
 */
import { CLEAR_ZONES } from "./ast.js";
import type { AstElement, ExprPoint, FloorClause, OpeningAttach, Statement, WallArcNode } from "./ast.js";
import type { Expr } from "./expr.js";

/** Anything `statementExprs`' per-kind handlers can push an `Expr` onto — a real
 *  `Expr[]` satisfies this (its own `push` is strictly more capable), so no
 *  wrapper allocation is needed at the call site. */
type ExprSink = { push(...es: Expr[]): void };

export const pushPoint = (out: ExprSink, p: ExprPoint | undefined): void => {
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
    pushPoint(out, s.at);
  }
};

/** A chain's vertices in source order: the arc clause trails the point it arrives at, so its
 *  radius follows that point. A wall and a `room polygon` index their arcs alike. */
const chain = (out: ExprSink, points: readonly ExprPoint[], arcs: readonly (WallArcNode | undefined)[] = []): void => {
  points.forEach((p, i) => {
    pushPoint(out, p);
    const arc = i > 0 ? arcs[i - 1] : undefined;
    if (arc) out.push(arc.radius);
  });
};

/** The measures of a room's `floor boards` clause (a strip's room child carries one too). */
export const pushFloor = (out: ExprSink, f: FloorClause | undefined): void => {
  const b = f?.boards;
  if (!b) return;
  out.push(b.size.w, b.size.h);
  if (b.joint !== undefined) out.push(b.joint);
  if (typeof b.along === "object") out.push(b.along);
  pushPoint(out, b.origin);
};

/**
 * One `Expr`-collecting handler per statement kind, keyed by `kind` so adding
 * a new statement kind fails typecheck here or in cursor-reads.ts until it is handled — the switch this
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
export type ExpressionRows<S extends Statement> = {
  [K in S["kind"]]: (s: Extract<S, { kind: K }>, out: ExprSink) => void;
};
export const ELEMENT_EXPRS: ExpressionRows<AstElement> = {
  wall: (s, out) => {
    out.push(s.thickness);
    if (s.materialScale !== undefined) out.push(s.materialScale);
    if (s.materialAngle !== undefined) out.push(s.materialAngle);
    if (s.height !== undefined) out.push(s.height);
    chain(out, s.points, s.arcs);
  },
  room: (s, out) => {
    pushPoint(out, s.seed?.point);
    pushPoint(out, s.at);
    chain(out, s.polygon ?? [], s.arcs);
    if (s.circle) {
      pushPoint(out, s.circle.c);
      out.push(s.circle.r);
    }
    // A relational room's `gap` sits INSIDE the `DIR ref align E gap G` clause, which
    // the grammar prints before `size` — so it comes first here too.
    if (s.rel?.gap !== undefined) out.push(s.rel.gap);
    if (s.size) out.push(s.size.w, s.size.h);
    if (s.clear) out.push(s.clear.w, s.clear.h);
    if (s.label) out.push(s.label);
    pushPoint(out, s.labelAt);
    pushFloor(out, s.floor);
    if (s.floorOffset) out.push(s.floorOffset);
  },
  door: (s, out) => {
    openingLead(out, s);
    out.push(s.width);
    if (s.open !== undefined) out.push(s.open);
    if (s.liftHigh !== undefined) out.push(s.liftHigh);
    if (s.leaf !== undefined) out.push(s.leaf);
    if (s.clearOpening !== undefined) out.push(s.clearOpening);
    if (s.head !== undefined) out.push(s.head);
  },
  window: (s, out) => {
    openingLead(out, s);
    out.push(s.width);
    if (s.sill !== undefined) out.push(s.sill);
    if (s.head !== undefined) out.push(s.head);
    if (s.reveal) out.push(s.reveal.mm);
    if (s.frame !== undefined) out.push(s.frame);
  },
  opening: (s, out) => {
    openingLead(out, s);
    out.push(s.width);
    if (s.head !== undefined) out.push(s.head);
  },
  furniture: (s, out) => {
    pushPoint(out, s.at);
    for (const p of s.polygon ?? []) pushPoint(out, p);
    if (s.back) {
      for (const p of s.back.points) pushPoint(out, p);
      out.push(s.back.depth);
    }
    if (s.against) {
      if (s.against.segment !== undefined) out.push(s.against.segment);
      if (s.against.offset !== undefined) out.push(s.against.offset);
    }
    if (s.againstEdge?.offset !== undefined) out.push(s.againstEdge.offset);
    if (s.place?.mode === "anchor" && s.place.inset !== undefined) out.push(s.place.inset);
    if (s.size) out.push(s.size.w, s.size.h);
    if (s.label) out.push(s.label);
    if (s.rotate !== undefined) out.push(s.rotate);
    for (const zone of s.clear ? CLEAR_ZONES : []) {
      const depth = s.clear?.[zone];
      if (depth !== undefined) out.push(depth);
      for (const a of s.clear?.[`${zone}Allow`] ?? []) if (a.within !== undefined) out.push(a.within);
    }
    for (const a of s.clear?.cornersAllow ?? []) if (a.within !== undefined) out.push(a.within);
    const row = s.seating;
    if (row) {
      pushPoint(out, row.from);
      pushPoint(out, row.to);
      out.push(row.stools, row.overhang);
      if (row.behind) out.push(row.behind);
    }
    if (s.drain?.offset) out.push(s.drain.offset);
    if (s.drain?.length) out.push(s.drain.length);
    if (s.sections) {
      out.push(s.sections.height);
      for (const item of s.sections.items) out.push(item.height);
    }
  },
  dim: (s, out) => {
    // `from`/`to` are placeholders with no source position on the curve form — see the
    // handler-table doc comment. `segment` (curve form only) trails the reference in the
    // grammar and leads `offset`, which the non-curve form's written points precede.
    pushPoint(out, s.from);
    pushPoint(out, s.to);
    if (s.curve?.segment !== undefined) out.push(s.curve.segment);
    out.push(s.offset);
    if (s.text) out.push(s.text);
  },
  column: (s, out) => {
    pushPoint(out, s.at);
    out.push(s.size.w, s.size.h);
  },
  stair: (s, out) => {
    // The block form writes `width` first, then its pieces, as the source reads.
    if (s.pieces) {
      if (s.width !== undefined) out.push(s.width);
      for (const p of s.pieces) {
        pushPoint(out, p.at);
        out.push(p.size.w, p.size.h);
        if (p.risers !== undefined) out.push(p.risers);
        if (p.winders !== undefined) out.push(p.winders);
      }
      return;
    }
    pushPoint(out, s.at);
    if (s.size) out.push(s.size.w, s.size.h);
    if (s.width !== undefined) out.push(s.width);
  },
  elevator: (s, out) => {
    pushPoint(out, s.at);
    out.push(s.size.w, s.size.h);
  },
  escalator: (s, out) => {
    pushPoint(out, s.at);
    out.push(s.size.w, s.size.h);
  },
  roof: (s, out) => {
    // Exactly one of the two spellings is present; the `wall` clause is an id, not an
    // expression, so it contributes nothing here.
    if (s.overhang) out.push(s.overhang);
    if (s.verge) out.push(s.verge);
    if (s.eaves) out.push(s.eaves);
    for (const p of s.polygon ?? []) pushPoint(out, p);
    const sl = s.edges ?? s.slope;
    if (sl) for (const e of [sl.pitch, sl.eaves, sl.ceiling, sl.slope, sl.flat]) if (e) out.push(e);
    for (const d of sl?.sides ?? []) for (const e of [d.pitch, d.eaves, d.ceiling]) if (e) out.push(e);
    for (const d of s.dormers ?? []) for (const e of [d.from, d.to, d.eaves, d.pitch, d.ceiling]) if (e) out.push(e);
  },
  void: (s, out) => {
    // Exactly one of the two spellings is present; the `rail` edges are words and literal
    // edge numbers, not expressions.
    pushPoint(out, s.at);
    if (s.size) out.push(s.size.w, s.size.h);
    for (const p of s.polygon ?? []) pushPoint(out, p);
  },
  outdoor: (s, out) => {
    // Exactly one of the two spellings is present. `surface`, the `rail` edges and the steps' direction and side
    // are closed-vocabulary WORDS, not expressions, so none contributes here.
    pushPoint(out, s.at);
    if (s.size) out.push(s.size.w, s.size.h);
    for (const p of s.polygon ?? []) pushPoint(out, p);
    if (s.label) out.push(s.label);
    if (s.steps) out.push(s.steps.risers, s.steps.going);
    if (s.steps?.drop) out.push(s.steps.drop);
  },
  fence: (s, out) => {
    for (const p of s.points) pushPoint(out, p);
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
    pushPoint(out, s.from);
    pushPoint(out, s.to);
  },
  route: (s, out) => {
    for (const p of s.points) pushPoint(out, p);
    if (s.label) out.push(s.label);
  },
  roof_window: (s, out) => {
    pushPoint(out, s.at);
    out.push(s.width, s.length);
  },
};

/** What one statement reads (AF27): its expressions, and the element ids a plugin declares it
 *  names outside them (always empty for the core's own kinds, which name theirs in the AST). */
export interface StatementReads {
  exprs: Expr[];
  ids: readonly string[];
}

/** Read a row only for an own key. A plugin may supply an unknown kind. */
export function readRow<S extends Statement>(rows: ExpressionRows<S>, s: S): StatementReads | undefined {
  if (!Object.hasOwn(rows, s.kind)) return undefined;
  const exprs: Expr[] = [];
  (rows[s.kind as S["kind"]] as (s: S, out: ExprSink) => void)(s, exprs);
  return { exprs, ids: [] };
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
