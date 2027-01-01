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

// A wall around a garden or courtyard can leave it open to the sky.
// Only these names imply an indoor space when qualified as enclosed.
const ENCLOSABLE = new Set(["porch", "balcony", "terrace", "veranda", "loggia", "deck", "阳台", "露台"]);

// Glass closes a balcony's open side or roofs a court over, as on a winter garden. 中庭 is not listed
// anywhere here: an atrium usually has a roof, and an open one can be labelled 天井 or 庭院.
const GLAZABLE = new Set([...ENCLOSABLE, "court", "courtyard"]);

/** A Chinese prefix can name a direction or room, as in 南阳台 or 主卧阳台. */
function chineseDaylightNoun(last: string): string | undefined {
  if (/^(?:[0-9]+号阳台|阳台[一二三四五六七八九十]+)$/u.test(last)) return "阳台";
  // 带 means "with": 主卧带阳台 is the bedroom, and its head noun stands before 带. In 热带, 温带, 寒带,
  // 绿化带, 绿带, 林带 and 地带 it is part of the word.
  const head = /^(\p{Script=Han}*?)(?<![热温寒化绿林地])带\p{Script=Han}/u.exec(last)?.[1] ?? last;
  return /^\p{Script=Han}*(天井|庭院|阳台|露台|采光井)[0-9]*$/u.exec(head)?.[1];
}

/** 封 or 封闭 closes a balcony in, as in 封阳台, unless the word before it says it is not: 未封阳台. */
const walledIn = (word: string): boolean => word.replace(/(?:未|不|非|无|没有?)封闭?/gu, "").includes("封");

function daylightName(words: string[], last: string): boolean {
  const noun =
    matchPrepared([last], DAYLIGHT_NAMES)?.word ??
    matchPrepared([last], PREPARED_OPEN_AIR)?.word ??
    matchPrepared(words.slice(-2), LIGHT_WELL)?.word ??
    chineseDaylightNoun(last);
  if (!noun) return false;
  const enclosable = ENCLOSABLE.has(noun);
  return !words.some(
    (w) =>
      w === "indoor" ||
      w.includes("室内") ||
      (enclosable && (w === "enclosed" || w === "closed" || walledIn(w))) ||
      (GLAZABLE.has(noun) && w === "glazed") ||
      (noun === "court" && INDOOR_COURTS.has(w)),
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
