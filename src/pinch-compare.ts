/**
 * Is a warning of one report already in another, where the plan was edited in between (RM9.1073)? One
 * `W_PATH_TOO_NARROW` stands for every room a narrow place holds, and the room it is put on follows the writing
 * order or the way in, so such a warning is the same one when it is about the same door or passage, whatever room
 * it names. `suggest` and `impact()` ask this. `repair` compares by room: it refuses a move that squeezes a walk.
 */
import type { Diagnostic } from "./diagnostics.js";
import { ownerOfSpan } from "./diagnostic-owner.js";

/** The places a warning names, in one order whatever the order it names them in. Empty where it names none.
 *  `idOf` is what the element of an id is known by in both plans. */
export function pinchKeys(d: Diagnostic, idOf: (id: string) => string = (id) => id): string[] {
  const places = ownerOfSpan(d.span)?.pinch ?? [];
  return [...new Set(places.map(({ how, id }) => JSON.stringify([how, idOf(id)])))].sort();
}

/**
 * The warnings of `after` that `before` did not have. One that names narrow places is known when `before` named them
 * all, and is new where it names another on a room that had its warning for something else. Any other is matched
 * one for one by `keyOf`: its code, its storey and the element it is on.
 */
export function addedWarnings(
  before: readonly Diagnostic[],
  after: readonly Diagnostic[],
  keyOf: (d: Diagnostic) => string,
): Diagnostic[] {
  const placesOf = (d: Diagnostic): string[] => pinchKeys(d).map((k) => `${d.code}|${d.level ?? ""}|${k}`);
  const places = new Set<string>();
  const unnamed = new Map<string, number>();
  const named = new Map<string, number>();
  for (const d of before) {
    const at = placesOf(d);
    for (const k of at) places.add(k);
    const counts = at.length > 0 ? named : unnamed;
    const key = keyOf(d);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const take = (counts: Map<string, number>, key: string): boolean => {
    const n = counts.get(key) ?? 0;
    if (n > 0) counts.set(key, n - 1);
    return n > 0;
  };
  return after.filter((d) => {
    const at = placesOf(d);
    if (at.length > 0 && at.every((k) => places.has(k))) return false;
    const key = keyOf(d);
    return !(take(unnamed, key) || (at.length === 0 && take(named, key)));
  });
}
