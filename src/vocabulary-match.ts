/**
 * Room names against the vocabulary, for `lint()` and `describe()`.
 * Apart because the playground's compiler chunk takes whole files (`src/compile-path.ts`), and no compile reads this.
 */
import { tokensOf, prepareEntry, matchPrepared } from "./vocabulary.js";

/**
 * An outdoor name gives a room no UseKind. Enclosure, roof closure, site keeps
 * and WoFlV read this list. A porch can itself be an enclosed annex, so the
 * extra names that admit daylight belong to the daylight reading alone.
 */
const PREPARED_OPEN_AIR = prepareEntry({
  canonical: [
    "terrace",
    "balcony",
    "patio",
    "deck",
    "veranda",
    "verandah",
    "courtyard",
    "forecourt",
    "yard",
    "backyard",
    "garden",
    "lawn",
    "pool",
    "driveway",
    "loggia",
    "carport",
  ],
  aliases: [],
});

export type OpenAirContext = "headroom" | "daylight";

const DAYLIGHT_NAMES = new Set(["天井", "庭院", "阳台", "露台", "court", "porch"]);

/**
 * Does this label name a place outdoors? Read off its last word, a spaced number apart ("Yard 2"): an
 * English head noun comes last, so "Roof terrace" is a terrace and "Garden shed" is a shed.
 * For headroom and daylight a winter garden can have a roof. For daylight
 * alone, also accept the whole final name, including the phrase "light well".
 */
export function namesOpenAir(text: string, context?: OpenAirContext): boolean {
  const head = tokensOf(text).filter((t) => !/^[0-9]+$/.test(t));
  const last = head[head.length - 1];
  if (last === undefined) return false;
  const before = head[head.length - 2];
  if (context && last === "garden" && before === "winter") return false;
  if (context === "daylight" && (DAYLIGHT_NAMES.has(last) || (before === "light" && last === "well"))) return true;
  return matchPrepared([last], PREPARED_OPEN_AIR) !== null;
}
