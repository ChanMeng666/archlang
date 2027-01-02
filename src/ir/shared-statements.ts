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

/** The statements read again from another place the body is called, before every one counts as shared. */
const MAX_REREAD = 300_000;

const MEMO = new WeakMap<PlanNode, ReadonlySet<Statement> | "all">();

/**
 * The statements of `plan` that can draw on two or more of its storeys: those of every component two
 * storeys reach, directly or through another component, and those beside the `level` blocks, which
 * every storey draws (`makeLevelPlan`, `src/ir.ts`).
 *
 * A call names the component `expandScope` finds ({@link calledIn}). Statements are what is shared, so they
 * are what is counted: `import "m.arch": Unit as A, Unit as B` gives one body two names.
 *
 * A name can stand for one component where one storey calls the body and for another where the next does,
 * so each body is read from every place its calls are looked up: there at most twice, once for the storey that
 * first reaches it and once when a second one does. That is linear in the source but for the places past a
 * body's first, which are counted: after {@link MAX_REREAD} statements the answer is `"all"`, every statement
 * shared, which can only withhold a fix.
 */
export function storeySharedStatements(plan: PlanNode): ReadonlySet<Statement> | "all" {
  const shared = MEMO.get(plan) ?? sharedOf(plan);
  MEMO.set(plan, shared);
  return shared;
}

function sharedOf(plan: PlanNode): ReadonlySet<Statement> | "all" {
  const shared = new Set<Statement>();
  const levels = plan.body.filter((s) => s.kind === "level");
  if (levels.length < 2) return shared;
  const root: Calls = { comps: plan.components };
  /** The storey that reached each statement first, from any place. */
  const first = new Map<Statement, From>();
  /** Who reached each component's body, by the place its calls are looked up. */
  const reached = new Map<readonly Statement[], Map<Calls, From>>();
  const work: { body: readonly Statement[]; from: From; scope: Calls }[] = [];
  let left = MAX_REREAD;
  const visit = (body: readonly Statement[], from: From, scope: Calls, again: boolean): void => {
    if (again) left -= 1 + body.length;
    if (left < 0) return;
    for (const s of body) {
      const by = first.get(s);
      if (by === undefined) first.set(s, from);
      if (from === MANY || (by !== undefined && by !== from)) shared.add(s);
      if (s.kind === "if") {
        visit(s.then, from, scope, again);
        if (s.else) visit(s.else, from, scope, again);
      } else if (s.kind === "for" || s.kind === "while" || s.kind === "zone") visit(s.body, from, scope, again);
      else if (s.kind === "instance" || s.kind === "place") {
        const to = calledIn(s.name, scope);
        if (to) work.push({ body: to.def.body, from, scope: to.calls });
      }
    }
  };
  for (const s of levels) visit(s.body, s, root, false);
  visit(
    plan.body.filter((s) => s.kind !== "level"),
    MANY,
    root,
    false,
  );
  for (let w = work.pop(); w; w = work.pop()) {
    const places = reached.get(w.body) ?? new Map<Calls, From>();
    reached.set(w.body, places);
    const by = places.get(w.scope);
    if (by === MANY || by === w.from) continue;
    const from = by === undefined ? w.from : MANY;
    places.set(w.scope, from);
    visit(w.body, from, w.scope, places.size > 1);
    if (left < 0) return "all";
  }
  return shared;
}
