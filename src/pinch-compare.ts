/**
 * Is a warning of one report already in another, where the plan was edited in between (RM9.1073)? One
 * `W_PATH_TOO_NARROW` stands for every room a narrow door or passage holds, and the room it is put on follows the
 * way in, so such a warning is the same one when it is about the same door or passage, whatever room it names.
 * `suggest` and `impact()` ask this. One old warning answers for one new one.
 *
 * Two comparisons go by room on purpose or by need:
 * - A walk held by furniture names no place here. `lint` warns of it on every room behind the piece, so a room that
 *   joins them has a warning of its own, and `suggest` still ranks the door that joins it below one that adds none.
 * - `noteAdded` in `src/repair.ts` compares the warnings before and after a run by code, storey and room.
 */
import type { Diagnostic } from "./diagnostics.js";
import { ownerOfSpan } from "./diagnostic-owner.js";

/** The places a warning names, in one order whatever the order it names them in. Empty where it names none.
 *  `idOf` is what the element of an id is known by in both plans. */
export function pinchKeys(d: Diagnostic, idOf: (id: string) => string = (id) => id): string[] {
  const places = ownerOfSpan(d.span)?.pinch ?? [];
  return [...new Set(places.map(({ how, id }) => JSON.stringify([how, idOf(id)])))].sort();
}

/** Each of `news` that says over what the old report said of its places, with the one of `olds` it says over: every
 *  place it names is in `known`, and that one names one of them. Each of `olds` answers once. Linear. */
function restated<T>(
  olds: readonly T[],
  news: readonly T[],
  known: ReadonlySet<string>,
  placesOf: (x: T) => readonly string[],
): Map<T, T> {
  const naming = new Map<string, T[]>();
  for (const x of olds)
    for (const k of placesOf(x)) {
      const list = naming.get(k);
      if (list) list.push(x);
      else naming.set(k, [x]);
    }
  const used = new Set<T>();
  const pairs = new Map<T, T>();
  for (const y of news) {
    const at = placesOf(y);
    if (!at.every((k) => known.has(k))) continue;
    for (const k of at) {
      const list = naming.get(k) ?? [];
      while (list.length > 0 && used.has(list[list.length - 1]!)) list.pop();
      const x = list.pop();
      if (x === undefined) continue;
      used.add(x);
      pairs.set(y, x);
      break;
    }
  }
  return pairs;
}

/**
 * The warnings of `after` that `before` did not have, one for one. One that names narrow places is known by them,
 * on its own room first; where it names some that the old report had in another grouping, by {@link restated}.
 * A warning that names none, in either report, is known by `keyOf`: its code, its storey and the element it is on.
 */
export function addedWarnings(
  before: readonly Diagnostic[],
  after: readonly Diagnostic[],
  keyOf: (d: Diagnostic) => string,
): Diagnostic[] {
  const read = (d: Diagnostic) => {
    const places = pinchKeys(d).map((k) => `${d.code}|${d.level ?? ""}|${k}`);
    return { d, key: keyOf(d), places, at: places.join("\u0000") };
  };
  type Read = ReturnType<typeof read>;
  let olds = before.map(read);
  const known = new Set(olds.flatMap((x) => x.places));
  let news = after.map(read);
  const pair = (keyIn: (x: Read, old: boolean) => string | undefined): void => {
    const spare = new Map<string, Read[]>();
    for (const x of olds) {
      const k = keyIn(x, true);
      if (k === undefined) continue;
      const list = spare.get(k);
      if (list) list.push(x);
      else spare.set(k, [x]);
    }
    const used = new Set<Read>();
    news = news.filter((y) => {
      const k = keyIn(y, false);
      const x = k === undefined ? undefined : spare.get(k)?.pop();
      if (x) used.add(x);
      return x === undefined;
    });
    olds = olds.filter((x) => !used.has(x));
  };
  pair((x) => `${x.key}\u0000${x.at}`);
  pair((x) => x.at || undefined);
  const again = restated(olds, news, known, (x) => x.places);
  const spent = new Set(again.values());
  news = news.filter((y) => !again.has(y));
  olds = olds.filter((x) => !spent.has(x));
  pair((x, old) => (old && x.at ? undefined : x.key));
  pair((x, old) => (old || !x.at ? x.key : undefined));
  return news.map((x) => x.d);
}
