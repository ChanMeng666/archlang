/**
 * Which statements of a multi-storey plan are drawn on more than one storey (RM9.524).
 *
 * Each storey resolves on its own (`resolveLevelsImpl`, `src/ir.ts`), so a storey counts the
 * elements it drew from a statement but cannot see the ones another storey drew from the same one.
 * A component two storeys call is that case. A fix that writes one element's numbers into such a
 * statement moves the other storey's element, so the resolver asks here before it offers one
 * ({@link import("../registry.js").ResolveCtx.sharedStatement}).
 *
 * Read off the statements alone, never evaluated: a call in an untaken `if` counts, which can only
 * withhold a fix. A pure function of the plan, so a storey's memoised resolution may depend on it.
 */
import type { PlanNode, Statement } from "../ast.js";

/** A component two or more storeys reach. */
const MANY = Symbol("many");

/** Visit every statement of `body`, those nested in its blocks included. */
function visit(body: readonly Statement[], at: (s: Statement) => void): void {
  for (const s of body) {
    at(s);
    if (s.kind === "if") {
      visit(s.then, at);
      if (s.else) visit(s.else, at);
    } else if (s.kind === "for" || s.kind === "while" || s.kind === "zone" || s.kind === "level") visit(s.body, at);
  }
}

const MEMO = new WeakMap<PlanNode, ReadonlySet<Statement>>();

/**
 * The statements of `plan` that can draw on two or more of its storeys: those of every component
 * two storeys reach, directly or through another component. Linear in the source: a component is
 * read again only when a second storey first reaches it.
 */
export function storeySharedStatements(plan: PlanNode): ReadonlySet<Statement> {
  const hit = MEMO.get(plan);
  if (hit) return hit;
  const reachedBy = new Map<string, Statement | typeof MANY>();
  const work: string[] = [];
  const reach = (from: Statement | typeof MANY) => (s: Statement) => {
    if (s.kind !== "instance" && s.kind !== "place") return;
    const seen = reachedBy.get(s.name);
    if (seen === MANY || seen === from) return;
    reachedBy.set(s.name, seen === undefined ? from : MANY);
    work.push(s.name);
  };
  for (const s of plan.body) if (s.kind === "level") visit(s.body, reach(s));
  for (let name = work.pop(); name !== undefined; name = work.pop())
    visit(plan.components.get(name)?.body ?? [], reach(reachedBy.get(name)!));
  const shared = new Set<Statement>();
  for (const [name, by] of reachedBy)
    if (by === MANY) visit(plan.components.get(name)?.body ?? [], (s) => void shared.add(s));
  MEMO.set(plan, shared);
  return shared;
}
