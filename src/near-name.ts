/**
 * The did-you-mean for a wall, room or other id a statement names and the plan does not have
 * (card RM9.793). The distance and its limit are {@link spelling}'s, as for a keyword or a
 * relational reference; this adds what an id of the author's own needs: a name two things share
 * is never offered (writing it would be refused as ambiguous), and names exactly as near are all
 * given, in name order, so the answer never depends on the order of the statements.
 *
 * Step meter: one step per thing looked through before its names are listed, then
 * {@link spelling}'s own price, and the same again to gather a tie. A search stops short of
 * {@link SEARCH_STEPS} spent in the whole resolution, so the searches of a plan full of wrong
 * names never run it out of steps.
 */
import { chargeSteps, currentSteps, indelDistance, spelling } from "./expr.js";

/** The steps a resolution may have spent, in all, for a did-you-mean search still to run: a
 *  fifth of `MAX_EVAL_STEPS` (AF2). */
export const SEARCH_STEPS = 1_000_000;

/** A longer name is echoed by its own error; no search is made for it. */
const NAME_CHARS = 64;

/** The names given when several are exactly as near. */
const TIES = 3;

/** A did-you-mean: its hint, and the name where one alone is nearest (only then is there a fix). */
export interface NearName {
  hints: string[];
  word?: string;
}

/** The names of `things` nearest to `name`; `namesOf` lists those a thing may be offered by. */
export function nearName<T>(
  name: string,
  things: Iterable<T> & ({ length: number } | { size: number }),
  namesOf: (t: T) => readonly (string | false | undefined)[],
): NearName | undefined {
  // A third for each pass: the nearest, which names are in the running, and how far each is.
  const steps = (SEARCH_STEPS - currentSteps()) / 3;
  const n = "size" in things ? things.size : things.length;
  if (name.length > NAME_CHARS || steps < n) return;
  chargeSteps(n);
  const seen = new Map<string, number>();
  for (const t of things) for (const n of new Set(namesOf(t))) if (n) seen.set(n, (seen.get(n) ?? 0) + 1);
  const ids = [...seen.keys()].filter((n) => seen.get(n) === 1);
  const near = spelling(name, ids, undefined, { steps });
  if (!near) return;
  const far = (n: string): number => {
    chargeSteps((name.length + 1) * (n.length + 1));
    return indelDistance(name.toLowerCase(), n.toLowerCase());
  };
  const least = far(near.word);
  const ties = near.unique ? [near.word] : ids.filter((n) => spelling(name, [n]) && far(n) === least).sort();
  return {
    hints: [`did you mean \`${ties.slice(0, TIES).join("` or `")}\`?`],
    ...(ties.length === 1 ? { word: near.word } : {}),
  };
}

/** What a `wall` reference may be offered of a wall: its own `id=`, or a category it alone has. */
export const wallNames = (w: {
  id: string;
  category?: string;
  status?: string;
  _idAuthored?: boolean;
}): readonly (string | false | undefined)[] =>
  w.status === "demolish" ? [] : [w._idAuthored && w.id, w.category];

/** What an `in <room>`-like reference may be offered of an element: the `id=` its author wrote. */
export const ownId = (e: { id: string; _idAuthored?: boolean }): readonly (string | false | undefined)[] => [
  e._idAuthored && e.id,
];
