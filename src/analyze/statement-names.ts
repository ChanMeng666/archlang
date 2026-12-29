/** Names and axes used by the dependency report. A drawing only needs the ids. */
import type { Statement } from "../ast.js";
import { BUILTIN_NAMES } from "../builtins.js";
import type { StatementReads } from "../cursor.js";
import type { Expr } from "../expr.js";
import type { ElementDef } from "../registry.js";
import { addStatementIds, walkReferences } from "./statement-reads.js";

/** What one statement reads, in its own frame. */
export interface Reads {
  names: ReadonlySet<string>;
  ids: ReadonlySet<string>;
  axes: ReadonlySet<string>;
  /** The ids a plugin declared (`ElementReads.ids`), checked against the storey's elements. */
  declared?: readonly string[];
}

const BUILTINS: ReadonlySet<string> = new Set(BUILTIN_NAMES);

/** The names an expression reads (minus those its own function literals bind), and the rooms
 *  of the datums it reads. */
export function walkExprs(exprs: readonly Expr[], names: Set<string>, ids: Set<string>, axes?: Set<string>): void {
  /** The names a function literal around the node binds, each with how many literals bind it. */
  const bound = new Map<string, number>();
  walkReferences(exprs, ids, axes, {
    read(name, call) {
      if ((!call || !BUILTINS.has(name)) && !bound.has(name)) names.add(name);
    },
    // Count a literal's parameters in and out, never copying the surrounding scope (RM9.287).
    enter(params) {
      for (const p of params) bound.set(p, (bound.get(p) ?? 0) + 1);
    },
    leave(params) {
      for (const p of params) {
        const n = bound.get(p)! - 1;
        if (n === 0) bound.delete(p);
        else bound.set(p, n);
      }
    },
  });
}

/** What `s` reads: `plugin`'s declared `reads` when its kind has a plugin def, else the core's
 *  own reading; `undefined` when nothing proves it, `null` when it is malformed
 *  (`statementReads` in cursor-reads.ts, `readRow` in cursor.ts). */
export function readsFrom(
  s: Statement,
  r: StatementReads | null | undefined,
  plugin?: ElementDef,
): Reads | null | undefined {
  if (!r) return r;
  const names = new Set<string>();
  const ids = new Set<string>(r.ids);
  const axes = new Set<string>();
  walkExprs(r.exprs, names, ids, axes);
  if (plugin) return { names, ids, axes, declared: r.ids };
  addStatementIds(s, ids, axes);
  return { names, ids, axes };
}
