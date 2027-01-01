/**
 * Which statements of a multi-storey plan are drawn on more than one storey (RM9.524).
 *
 * Each storey resolves on its own (`resolveLevelsImpl`, `src/ir.ts`), so a storey counts the
 * elements it drew from a statement but cannot see the ones another storey drew from the same one.
 * A component two storeys call is that case, and so is a statement written beside the `level` blocks. A fix that writes one element's numbers into such a
 * statement moves the other storey's element, so the resolver asks here before it offers one
 * ({@link import("../registry.js").ResolveCtx.sharedStatement}).
 *
 * Read off the statements alone, never evaluated: a call in an untaken `if` counts, which can only
 * withhold a fix. A pure function of the plan, so a storey's memoised resolution may depend on it.
 */
import type { PlanNode, Statement } from "../ast.js";
import { type Calls, calledIn } from "../import.js";

/** Reached by two or more storeys. */
const MANY = Symbol("many");
type From = Statement | typeof MANY;

/** Who reached a body or a statement first, and where its calls were looked up. */
interface Reach {
  from: From;
  scope: Calls;
}

const MEMO = new WeakMap<PlanNode, ReadonlySet<Statement>>();

/**
 * The statements of `plan` that can draw on two or more of its storeys: those of every component two
 * storeys reach, directly or through another component, and those beside the `level` blocks, which
 * every storey draws (`makeLevelPlan`, `src/ir.ts`).
 *
 * A call names the component `expandScope` finds ({@link calledIn}). Statements are what is shared, so they
 * are what is counted: `import "m.arch": Unit as A, Unit as B` gives one body two names.
 *
 * Linear in the source: each body and each statement is read at most twice, once for the storey
 * that first reaches it and once when a second one does. One reached again in another scope counts
 * as reached by many, which can only withhold a fix.
 */
export function storeySharedStatements(plan: PlanNode): ReadonlySet<Statement> {
  const hit = MEMO.get(plan);
  if (hit) return hit;
  const reached = new Map<Statement | readonly Statement[], Reach>();
  const shared = new Set<Statement>();
  const work: Array<Reach & { body: readonly Statement[] }> = [];
  /** Record the visit; `undefined` when it brings nothing new, else who has reached `x` now. */
  const mark = (x: Statement | readonly Statement[], from: From, scope: Calls): From | undefined => {
    const seen = reached.get(x);
    if (seen && (seen.from === MANY || (seen.from === from && seen.scope === scope))) return undefined;
    // Two places one storey calls a body from count as two storeys: a fix withheld that could be given.
    const now = seen ? MANY : from;
    reached.set(x, { from: now, scope });
    return now;
  };
  const visit = (body: readonly Statement[], from: From, scope: Calls): void => {
    for (const s of body) {
      const now = mark(s, from, scope);
      if (now === undefined) continue;
      if (now === MANY) shared.add(s);
      if (s.kind === "if") {
        visit(s.then, now, scope);
        if (s.else) visit(s.else, now, scope);
      } else if (s.kind === "for" || s.kind === "while" || s.kind === "zone") visit(s.body, now, scope);
      else if (s.kind === "instance" || s.kind === "place") {
        const to = calledIn(s.name, scope);
        if (to) work.push({ body: to.def.body, from: now, scope: to.calls });
      }
    }
  };
  const levels = plan.body.filter((s) => s.kind === "level");
  if (levels.length > 1) {
    const root = { comps: plan.components };
    for (const s of levels) visit(s.body, s, root);
    visit(
      plan.body.filter((s) => s.kind !== "level"),
      MANY,
      root,
    );
  }
  for (let w = work.pop(); w; w = work.pop()) {
    const now = mark(w.body, w.from, w.scope);
    if (now !== undefined) visit(w.body, now, w.scope);
  }
  MEMO.set(plan, shared);
  return shared;
}
