/**
 * Read every kind of statement for the cursor and dependency facts. Only the library
 * accepts plugins, so their checked reads live here too. The drawing's error sweep
 * uses just the element rows in cursor.ts.
 *
 * The step meter charges declared expressions and ids before checking them,
 * then charges each visited node and its child lists during validation.
 */
import type { AstElement, Statement } from "./ast.js";
import {
  ELEMENT_EXPRS,
  exprChildren,
  pushFloor,
  pushPoint,
  readRow,
  type ExpressionRows,
  type StatementReads,
} from "./cursor.js";
import { addStatementIds } from "./analyze/statement-reads.js";
import { type Expr, MAX_NEST_DEPTH, StepLimitSignal, chargeSteps, currentStepSite, withStepMeter } from "./expr.js";
import { isPluginStatement } from "./while-deprecation.js";
import type { ElementDef } from "./registry.js";

/** Together the two sets must still cover the entire Statement union. */
const STATEMENT_EXPRS: ExpressionRows<Statement> = {
  ...ELEMENT_EXPRS,
  strip: (s, out) => {
    pushPoint(out, s.at);
    out.push(s.gap);
    if (s.cross !== undefined) out.push(s.cross);
    for (const r of s.rooms) {
      out.push(r.main);
      if (r.cross !== undefined) out.push(r.cross);
      if (r.label) out.push(r.label);
      pushFloor(out, r.floor);
      if (r.floorOffset) out.push(r.floorOffset);
    }
  },
  let: (s, out) => out.push(s.value),
  assign: (s, out) => out.push(s.value),
  instance: (s, out) => {
    for (const a of s.args) out.push(a);
  },
  place: (s, out) => {
    for (const a of s.args) out.push(a);
    pushPoint(out, s.at);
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

/**
 * Every expression a statement READS, in the grammar's own left-to-right order (see the
 * {@link ExpressionRows} doc comment for the one named exception, a `dim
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
 * `test/cursor-exhaustive.test.ts` reads. `limit` is how deep an expression may nest: a caller that
 * asks only whether the statement has its fields gives its own.
 */
export function statementReads(
  s: Statement,
  plugin?: ElementDef,
  limit = MAX_NEST_DEPTH,
): StatementReads | null | undefined {
  if (!plugin && !isPluginStatement(s)) return readRow(STATEMENT_EXPRS, s);
  if (currentStepSite()) return checkedReads(s, plugin, limit);
  const result = withStepMeter(0, () => checkedReads(s, plugin, limit));
  return "value" in result ? result.value : null;
}

function checkedReads(s: Statement, plugin: ElementDef | undefined, limit: number): StatementReads | null | undefined {
  try {
    if (!plugin) {
      if (!hasStatementRow(s.kind)) return undefined;
      const unique = new Set<Expr>();
      STATEMENT_EXPRS[s.kind](s as never, {
        push(...values) {
          chargeSteps(values.length);
          for (const e of values) unique.add(e);
        },
      });
      const exprs = [...unique];
      // The fields its readers take without an expression: the names it binds and the ids it names.
      const names = new Set<unknown>();
      if (s.kind === "let" || s.kind === "assign" || s.kind === "instance" || s.kind === "place") names.add(s.name);
      if (s.kind === "for") names.add(s.varName);
      addStatementIds(s, names as Set<string>, names as Set<string>);
      return [...names].every((n) => typeof n === "string") && wellFormed(exprs, limit, true)
        ? { exprs, ids: [] }
        : null;
    }
    if (!plugin.reads) return undefined;
    const r = plugin.reads(s as AstElement);
    // What the plugin declared is its own to build, but every walk over it is the core's: one
    // step per declared expression and id, charged before either is copied or checked, and one
    // per node `wellFormed` visits (RM9.287).
    const ids = r.ids ?? [];
    chargeSteps((Array.isArray(r.exprs) ? r.exprs.length : 0) + (Array.isArray(ids) ? ids.length : 0));
    const exprs = [...new Set(r.exprs.filter((e) => e !== undefined))];
    if (Array.isArray(ids) && ids.every((i) => typeof i === "string") && wellFormed(exprs, limit))
      return { exprs, ids };
  } catch (e) {
    // The plan's budget ran out: that is the resolution's to report, not a malformed `reads`.
    if (e instanceof StepLimitSignal) throw e;
    // A `reads` that throws, or data that does when walked, declared nothing usable.
  }
  return null;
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
function wellFormed(exprs: readonly unknown[], limit: number, allowSharing = false): boolean {
  const seen = new Set<unknown>();
  // The same tree height as a parsed expression, including the leaf. Every
  // reader (including references and rename) receives the whole tree or none.
  let depth = 0;
  const ok = (e: Expr): boolean => {
    chargeSteps(1);
    if (depth >= limit || seen.has(e) || typeof e?.t !== "string") return false;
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
    depth++;
    const valid = [...kids].every(ok);
    depth--;
    if (allowSharing) seen.delete(e);
    return valid;
  };
  return exprs.every((e) => ok(e as Expr));
}

/** Whether the core reads a statement of this kind itself: false for a plugin's own kind. */
export const hasStatementRow = (kind: string): boolean => Object.hasOwn(STATEMENT_EXPRS, kind);
