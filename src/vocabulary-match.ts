/**
 * Room names against the vocabulary, for `lint()` and `describe()`.
 * Apart because the playground's compiler chunk takes whole files (`src/compile-path.ts`), and no compile reads this.
 */
import { tokensOf, prepareEntry, matchPrepared } from "./vocabulary.js";

/** English outdoor names, open to the sky for every reader. Such a name gives a room no UseKind. */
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

// A porch can be an enclosed annex, a court can be for sport, and a 阳台 is often glazed in.
// These names admit daylight, but leave the areas and the enclosure as they were.
const DAYLIGHT_ONLY = new Set(["court", "porch", "阳台"]);
const MORE_NAMES = prepareEntry({ canonical: ["court", "porch", "lightwell"], aliases: [] });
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

// A wall around a garden or courtyard can leave it open to the sky.
// Only these names imply an indoor space when qualified as enclosed.
const ENCLOSABLE = new Set(["porch", "balcony", "terrace", "veranda", "loggia", "deck", "阳台", "露台"]);

/** A Chinese prefix can name a direction or room, as in 南阳台 or 主卧阳台. */
function chineseNoun(last: string): string | undefined {
  if (/^(?:[0-9]+号阳台|阳台[一二三四五六七八九十]+)$/u.test(last)) return "阳台";
  return /^\p{Script=Han}*(天井|庭院|阳台|露台|采光井)[0-9]*$/u.exec(last)?.[1];
}

/** The outdoor noun the name ends in, unless the name says the place is indoors or closed over. */
function outdoorNoun(words: string[], last: string): string | undefined {
  const noun =
    matchPrepared([last], MORE_NAMES)?.word ??
    matchPrepared([last], PREPARED_OPEN_AIR)?.word ??
    matchPrepared(words.slice(-2), LIGHT_WELL)?.word ??
    chineseNoun(last);
  if (!noun || last.includes(`封${noun}`)) return undefined;
  const enclosable = ENCLOSABLE.has(noun);
  const indoors = words.some(
    (w) =>
      w === "indoor" ||
      w.includes("室内") ||
      (enclosable && (w === "enclosed" || w === "closed" || w.includes("封闭"))) ||
      (noun === "porch" && w === "glazed") ||
      (noun === "court" && INDOOR_COURTS.has(w)),
  );
  return indoors ? undefined : noun;
}

/**
 * Does this label name a place outdoors? Read off its last word, a spaced number apart ("Yard 2"): an
 * English head noun comes last, so "Roof terrace" is a terrace and "Garden shed" is a shed.
 * This is the one reading of an outdoor name: enclosure, roof closure, site keeps and WoFlV ask it
 * with no context. For headroom and daylight a winter garden can have a roof. For daylight alone an
 * ambiguous name ({@link DAYLIGHT_ONLY}) is outdoors, and "Indoor pool" or "Enclosed terrace" is not.
 */
export function namesOpenAir(text: string, context?: OpenAirContext): boolean {
  const head = tokensOf(text).filter((t) => !/^[0-9]+$/.test(t));
  const last = head[head.length - 1];
  if (last === undefined) return false;
  const before = head[head.length - 2];
  if (context && last === "garden" && before === "winter") return false;
  if (context !== "daylight" && matchPrepared([last], PREPARED_OPEN_AIR)) return true;
  const noun = outdoorNoun(head, last);
  return noun !== undefined && (context === "daylight" || !DAYLIGHT_ONLY.has(noun));
}
