/**
 * The stools of an island's `seating` clause, as pieces the checks can read: lint, the walk, `describe()`'s declared
 * zones and `repair` compare footprints, and {@link withStools} hands them the stools beside the pieces that were
 * written. No plan's `elements` holds one, so no list, count, legend or schedule does.
 *
 * Step meter (`MAX_EVAL_STEPS`): each stool is charged before it is copied out.
 */

import { polygonBounds } from "./geometry/polygon.js";
import { ownerOfSpan } from "./diagnostic-owner.js";
import type { Diagnostic } from "./diagnostics.js";
import { chargeSteps } from "./expr.js";
import type { RFurniture } from "./ir.js";
import { seatingOf } from "./elements/seating.js";

/** The stools of a seated piece where it stands now; none for any other. Each keeps the id of its island, which is the
 *  piece an edit moves, and the span of the clause. It declares no room: a stool may stand over the line between two
 *  rooms that are open to each other. */
export function stoolsOf(f: RFurniture): RFurniture[] {
  const s = f._seating;
  if (!s) return [];
  const { stools } = seatingOf(f)!;
  chargeSteps(stools.length);
  return stools.map((ring, i) => {
    const { x, y, w, h } = polygonBounds(ring);
    const square = ring.every((p, k) => p.x === ring[(k + 1) % 4]!.x || p.y === ring[(k + 1) % 4]!.y);
    return {
      kind: "furniture",
      id: f.id,
      category: "stool",
      at: { x, y },
      size: { w, h },
      ...(square ? {} : { poly: ring }),
      _seat: { of: f, i },
      span: s.span,
      ...(f._file !== undefined ? { _file: f._file } : {}),
      ...(f._instance !== undefined ? { _instance: f._instance } : {}),
      ...(f._component !== undefined ? { _component: f._component } : {}),
    };
  });
}

/** `pieces`, each island's stools after them all. The very list when no piece is seated. */
export function withStools(pieces: RFurniture[]): RFurniture[] {
  return pieces.some((f) => f._seating) ? [...pieces, ...pieces.flatMap(stoolsOf)] : pieces;
}

/** Do the two belong to one island: its worktop and a stool of it, or two of its stools? */
export const sameIsland = (a: RFurniture, b: RFurniture): boolean => {
  const host = a._seat?.of ?? b._seat?.of;
  return host !== undefined && (a._seat?.of ?? a) === (b._seat?.of ?? b);
};

/** How a hint asks for `f` to be moved: a stool an island places moves with the island, which is what the source holds.
 *  Undefined for a piece that was written, which each hint names its own way. */
export const islandOf = (f: RFurniture): string | undefined =>
  f._seat ? `island "${f.id}", whose stool it is,` : undefined;

/** Tells a warning that one island's `seating` has already raised word for word, its hints
 *  included, as each of its stools in one wall does.
 *  Nothing to ask with no stool among `pieces`. */
export function repeatedOfStools(pieces: readonly RFurniture[]): ((d: Diagnostic) => boolean) | undefined {
  if (!pieces.at(-1)?._seat) return undefined;
  const clauses = new Set(pieces.flatMap((f) => f._seat?.of._seating?.span.start ?? []));
  const said = new Set<string>();
  return (d) => {
    if (!d.span || !clauses.has(d.span.start)) return false;
    // Two things alike in the stools' way read alike, and are two: the other piece tells them apart.
    const { id = "", pairedWith = "" } = ownerOfSpan(d.span) ?? {};
    const key = [d.code, d.file ?? "", d.span.start, id, pairedWith, d.message, ...(d.hints ?? [])].join("\n");
    return said.size === said.add(key).size;
  };
}
