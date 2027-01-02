/** Whether a linked plan writes a height: what switches the heights of `describe()` on (`src/datum.ts`). Apart
 *  from the datum, which the elements read, because it follows each call as the linker left it. */
import type { DoorNode, LevelNode, OpeningNode, PlanNode, Statement, WallNode, WindowNode } from "./ast.js";
import { nonElementKind } from "./elements/drawing-facets.js";
import { type Calls, calledIn } from "./import.js";

/**
 * Did this plan author a height anywhere?
 *
 * The predicate behind the `describe()` gating rule. It walks the WHOLE tree — every
 * level, zone, loop, conditional and component body, and (because `import` is linked
 * before resolve) every imported module's statements too — and answers true the moment it
 * meets a vertical clause.
 *
 * **`strip … height <mm>` is deliberately NOT one of them.** That clause shares the
 * keyword and means the strip's cross-axis extent *in plan*: counting it would switch the
 * height block on for four shipped examples that say nothing about the third dimension at
 * all, which is precisely the byte-identity failure this predicate exists to prevent.
 */
export function plansAuthorHeights(plan: PlanNode): boolean {
  // A `slab` or a `clear` is not counted (RM6.1 ruling): the storeys' heights stay the defaults
  // lint, Plan JSON and the quantities judge against, and only `describe()` reports the clauses.
  if (plan.height !== undefined) return true;
  const root: Calls = { comps: plan.components };
  const todo: [readonly Statement[], Calls][] = [[plan.body, root]];
  /** Each name once from each place. */
  const asked = new Map<Calls, Set<string>>();
  const call = (name: string, from: Calls): void => {
    const names = asked.get(from) ?? new Set();
    if (names.has(name)) return;
    asked.set(from, names.add(name));
    const to = calledIn(name, from);
    if (to) todo.push([to.def.body, to.calls]);
  };
  for (const name of plan.components.keys()) call(name, root);
  // A component of an imported file is the plan's only by the call that reaches it. A list is read once for
  // each place its calls are looked up; past the first, only so often: files that each have two ways to
  // the next make a place for every path.
  const seen = new Map<readonly Statement[], Set<Calls>>();
  let again = MAX_REREAD;
  for (const [body, calls] of todo) {
    const read = seen.get(body);
    if (read) {
      if (read.has(calls) || again < 0) continue;
      again -= 1 + body.length;
      read.add(calls);
    } else seen.set(body, new Set([calls]));
    for (const s of body) {
      if (statementAuthorsHeights(s, (b) => todo.push([b, calls]))) return true;
      if (s.kind === "instance" || s.kind === "place") call(s.name, calls);
    }
  }
  return false;
}

/** The statements {@link plansAuthorHeights} reads again, each from another place. Past them the answer can be
 *  "no" for a height only such a place reaches: the plan then reads as one that writes none, with the default
 *  heights, as every plan did whose height only a helper's helper wrote. */
const MAX_REREAD = 300_000;

/** {@link plansAuthorHeights} for one statement; the lists it holds go to `inner`. */
function statementAuthorsHeights(s: Statement, inner: (body: readonly Statement[]) => void): boolean {
  switch (s.kind) {
    case "wall":
      return (s as WallNode).height !== undefined;
    case "window": {
      const w = s as WindowNode;
      return w.sill !== undefined || w.head !== undefined;
    }
    case "door":
      return (s as DoorNode).head !== undefined;
    case "opening":
      return (s as OpeningNode).head !== undefined;
    case "level": {
      const l = s as LevelNode;
      inner(l.body);
      return l.height !== undefined;
    }
    case "zone":
    case "for":
    case "while":
      inner(s.body);
      return false;
    case "if":
      inner(s.then);
      if (s.else) inner(s.else);
      return false;
    default:
      // These kinds have no height clause. A kind that gains one moves up.
      // A roof's declared planes (`eaves`, `ceiling`, `flat`) are not counted either, like `slab` and
      // `clear`: they describe the roof, reported through `resolvePlan`'s `RRoof.surfaces`, and leave
      // the walls' and openings' heights the defaults every other reader judges against.
      nonElementKind<
        | "room"
        | "furniture"
        | "dim"
        | "column"
        | "stair"
        | "elevator"
        | "escalator"
        | "roof"
        | "void"
        | "outdoor"
        | "fence"
        | "walls"
        | "section"
        | "route"
        | "roof_window"
      >(s.kind);
      return false;
  }
}
