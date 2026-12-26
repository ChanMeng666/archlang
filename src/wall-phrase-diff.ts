/**
 * What a diff calls a wall: the phrase the drawing's messages use, and which courtyard of several.
 * Apart because the playground takes whole files (`src/compile-path.ts`), and no drawing compares two plans.
 */
import type { RWall } from "./ir.js";
import { wallPhraseOf } from "./wall-phrase.js";

type Derived = { id: string; _derived?: RWall["_derived"]; _instance?: string };

/** What tells the derived rings of one storey apart. */
export interface DerivedRings {
  /** Each courtyard's number, by its ring's id. */
  courtyards: ReadonlyMap<string, number>;
  /** Whether exterior walls were derived in more than one place: two instances, or one and the plan. */
  exteriors: boolean;
}

/** The rings `walls from rooms` derived among the walls of one storey: the courtyards numbered from 1 in
 *  the order derived, whatever instance each is in (a ring that coexistence split into runs counts once),
 *  and whether several places have an exterior one. Linear. */
export function derivedRingsOf(walls: readonly Derived[]): DerivedRings {
  const courtyards = new Map<string, number>();
  const outside = new Set<string>();
  for (const w of walls) {
    if (!w._derived || w._derived.between) continue;
    const ring = w.id.replace(/~\d+$/, "");
    if (w._derived.ring !== "inner") outside.add(w._instance ?? "");
    else if (!courtyards.has(ring)) courtyards.set(ring, courtyards.size + 1);
  }
  return { courtyards, exteriors: outside.size > 1 };
}

/**
 * A wall as `diffPlans` and `impact` name it: {@link wallPhraseOf}, then ` (run k)` on a run an
 * authored wall split off a derived one, and, on a storey with several courtyards ({@link derivedRingsOf}),
 * ` (courtyard k)` by the storey's own count (PS0.23): the phrase alone gave them one name, and a
 * ring's number inside its instance gave two instances the same one. Where several places have an exterior
 * wall, an instance's says which: ` in <instance>` (RM2.3).
 */
export function diffWallNameOf(w: Derived, { courtyards, exteriors }: DerivedRings): string {
  const run = w._derived ? /~(\d+)$/.exec(w.id) : null;
  const inner = w._derived?.ring === "inner";
  const ring = courtyards.size > 1 && inner ? courtyards.get(w.id.replace(/~\d+$/, "")) : undefined;
  const outer = exteriors && w._derived && !w._derived.between && !inner && w._instance !== undefined;
  return `${wallPhraseOf(w)}${outer ? ` in ${w._instance}` : ""}${ring !== undefined ? ` (courtyard ${ring})` : ""}${run ? ` (run ${run[1]})` : ""}`;
}
