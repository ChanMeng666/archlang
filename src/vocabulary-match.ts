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

const DAYLIGHT_NAMES = prepareEntry({ canonical: ["court", "porch", "lightwell"], aliases: [] });
const LIGHT_WELL = prepareEntry({ canonical: ["light well"], aliases: [] });
const INDOOR_COURTS = new Set([
  "food",
  "sport",
  "sports",
  "squash",
  "tennis",
  "badminton",
  "basketball",
  "volleyball",
  "netball",
  "handball",
  "racquetball",
  "racketball",
  "pickleball",
  "padel",
  "paddle",
  "futsal",
  "soccer",
  "football",
  "hockey",
  "bocce",
]);

/** English outdoor names end at the last word. Chinese labels can attach
 * a direction or a room name directly to the outdoor noun, as in 南阳台. */
function daylightName(words: string[], last: string): boolean {
  if (words.some((w) => w === "enclosed" || w === "closed" || w === "indoor" || w.includes("封闭"))) return false;
  const extra = matchPrepared([last], DAYLIGHT_NAMES);
  if (extra?.word === "court") return !words.some((w) => INDOOR_COURTS.has(w));
  return (
    extra !== null ||
    matchPrepared(words.slice(-2), LIGHT_WELL) !== null ||
    /^\p{Script=Han}*(?:天井|庭院|阳台|露台)[0-9]*$/u.test(last) ||
    matchPrepared([last], PREPARED_OPEN_AIR) !== null
  );
}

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
  if (context === "daylight") return daylightName(head, last);
  return matchPrepared([last], PREPARED_OPEN_AIR) !== null;
}
