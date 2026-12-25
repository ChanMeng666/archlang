/**
 * The phrase that names one wall in prose (ADR 0028 §3, "Addressing"): its id when authored, its
 * relation when `walls from rooms` derived it. Apart from `src/wall-ref.ts` (card RM9.500), whose
 * header has the rule and which finds the wall a key names, for lint and the fixes.
 */

import type { RWall } from "./ir.js";

/**
 * ` (edge 2)` on a later run of a pair that shares several (`A|B#2`, ADR 0028 §3), else nothing:
 * the relation alone would give two runs one name. Read only on a partition, so a courtyard ring's
 * `exterior#2` stays as it is, and it holds on a run coexistence split (`A|B#2~2`).
 */
export function edgeOfPair(w: { id: string; _derived?: RWall["_derived"] }): string {
  const k = w._derived?.between ? /#(\d+)(?:~\d+)?$/.exec(w.id) : null;
  return k ? ` (edge ${k[1]})` : "";
}

/**
 * The phrase that names one wall in prose: `wall "<id>"` for an authored wall (byte for byte
 * the text every rule wrote before derived walls existed), its relation for a derived one.
 */
export function wallPhraseOf(w: { id: string; _derived?: RWall["_derived"] }): string {
  const d = w._derived;
  if (d === undefined) return `wall "${w.id}"`;
  if (d.between) return `the partition between "${d.between[0]}" and "${d.between[1]}"${edgeOfPair(w)}`;
  return d.ring === "inner" ? "the courtyard wall derived from the rooms" : "the exterior wall derived from the rooms";
}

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

/** The phrase that names an `open between` boundary: nothing is built along it, so not a wall. */
export function openBoundaryPhraseOf(w: { id: string; _derived?: RWall["_derived"] }): string {
  const between = w._derived?.between;
  return between ? `the open boundary between "${between[0]}" and "${between[1]}"` : wallPhraseOf(w);
}
