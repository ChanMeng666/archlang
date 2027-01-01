/**
 * The phrase that names one wall in prose (ADR 0028 §3, "Addressing"): its id when authored, its
 * relation when `walls from rooms` derived it. Apart from `src/wall-ref.ts` (card RM9.500), whose
 * header has the rule and which finds the wall a key names, for lint and the fixes.
 */

import type { WallSegment } from "./geometry.js";
import type { RWall } from "./ir.js";
import { fmt3 } from "./num-format.js";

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

/** The phrase that names an `open between` boundary: nothing is built along it, so not a wall. */
export function openBoundaryPhraseOf(w: { id: string; _derived?: RWall["_derived"] }): string {
  const between = w._derived?.between;
  return between ? `the open boundary between "${between[0]}" and "${between[1]}"` : wallPhraseOf(w);
}

/**
 * The middle of the sentence that refuses what leans on a `status demolish` wall: the wall by its kind
 * and, for an axis-aligned segment, the line it runs on. One text for an opening and a piece.
 */
export function demolishedWallPhrase(category: string, s: WallSegment | undefined): string {
  const line =
    s === undefined || (s.a.x === s.b.x) === (s.a.y === s.b.y)
      ? ""
      : s.a.x === s.b.x
        ? ` at x ${fmt3(s.a.x)}`
        : ` at y ${fmt3(s.a.y)}`;
  return `${category === "partition" ? category : `${category} wall`}${line}, which is marked \`status demolish\`: a demolished wall`;
}
