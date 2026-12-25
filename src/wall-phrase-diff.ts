/**
 * What a diff calls a wall: the phrase the drawing's messages use, and which courtyard of several.
 * Apart because the playground takes whole files (`src/compile-path.ts`), and no drawing compares two plans.
 */
import type { RWall } from "./ir.js";
import { wallPhraseOf } from "./wall-phrase.js";

/** The courtyard rings `walls from rooms` derived among the walls of one storey, each numbered from 1 in
 *  the order derived, whatever instance it is in; a ring that coexistence split into runs counts once.
 *  Linear. */
export function courtyardsOf(walls: readonly { id: string; _derived?: RWall["_derived"] }[]): Map<string, number> {
  const rings = new Map<string, number>();
  for (const w of walls) {
    const ring = w.id.replace(/~\d+$/, "");
    if (w._derived?.ring === "inner" && !rings.has(ring)) rings.set(ring, rings.size + 1);
  }
  return rings;
}

/**
 * A wall as `diffPlans` and `impact` name it: {@link wallPhraseOf}, then ` (run k)` on a run an
 * authored wall split off a derived one, and, on a storey with several courtyards ({@link courtyardsOf}),
 * ` (courtyard k)` by the storey's own count (PS0.23): the phrase alone gave them one name, and a
 * ring's number inside its instance gave two instances the same one.
 */
export function diffWallNameOf(
  w: { id: string; _derived?: RWall["_derived"] },
  courtyards: ReadonlyMap<string, number>,
): string {
  const run = w._derived ? /~(\d+)$/.exec(w.id) : null;
  const ring =
    courtyards.size > 1 && w._derived?.ring === "inner" ? courtyards.get(w.id.replace(/~\d+$/, "")) : undefined;
  return `${wallPhraseOf(w)}${ring !== undefined ? ` (courtyard ${ring})` : ""}${run ? ` (run ${run[1]})` : ""}`;
}
