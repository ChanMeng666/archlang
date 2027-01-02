/**
 * Room names against the vocabulary, for `lint()` and `describe()`.
 * Apart because the playground's compiler chunk takes whole files (`src/compile-path.ts`), and no compile reads this.
 */
import type { UseKind } from "./ast.js";
import { nameOrId } from "./element-name.js";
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
const BALCONIES = ["porch", "balcony", "terrace", "veranda", "verandah", "loggia", "deck"];
const ENCLOSABLE = new Set([...BALCONIES, "阳台", "露台"]);

// Glass closes a balcony's open side or roofs a court over, as on a winter garden. 中庭 is listed nowhere
// here: an atrium usually has a roof, and an open one can be labelled 天井 or 庭院.
const GLAZABLE = new Set([...BALCONIES, "court", "courtyard"]);

/** A Chinese prefix can name a direction, a storey or a room, as in 南阳台, 2楼露台 or 主卧阳台. */
function chineseNoun(last: string, before = ""): string | undefined {
  const name = /[带连的]$/u.test(before) || /^[带连]/u.test(last) ? before + last : last;
  // A roof of its own: 带顶的露台, 天井带玻璃顶. Bounded, so a long label is read in one pass.
  if (/(?:^|[^不没未])带[^的]{0,8}[顶盖](?:的|$)/u.test(name)) return undefined;
  // The noun follows 的: 带泳池的露台 is a terrace, 带露台的主卧 a bedroom. Else it stands before 带 ("with")
  // or 连 ("joined to"): 主卧带露台 is the bedroom. 热带, 地带, 绿化带, 绿带, 林带 and 大连 are words of their
  // own, and so is 连廊.
  const noun = name.slice(name.lastIndexOf("的") + 1);
  const head = /^(|.*?[^热温寒地化绿林大不没未])[不没未]?(?:带|连(?!廊))\p{Script=Han}/u.exec(noun)?.[1] ?? noun;
  const m =
    /^(?:[0-9]+[号楼层])?\p{Script=Han}*(天井|庭院|阳台|露台|采光井)[0-9]*$|^(天井|庭院|阳台|露台|采光井)[一二三四五六七八九十]+$/u.exec(
      head,
    );
  return m?.[1] ?? m?.[2];
}

/** 未封, 没有封 and 未封闭 say the place was left open. */
const LEFT_OPEN = /(?:[未不非没无]|没有)封闭?/gu;

/** 封 or 封闭 closes the place over, next to the noun or not (封阳台, 封南阳台, 封 阳台), unless the name says it
 *  is not closed. 开封 is a city. */
const closedOver = (words: string[]): boolean => /(?<!开)封/u.test(words.join("").replace(LEFT_OPEN, ""));

/** The outdoor noun the name ends in, unless the name says the place is indoors or closed over. */
function outdoorNoun(words: string[], last: string): string | undefined {
  const noun =
    matchPrepared([last], MORE_NAMES)?.word ??
    matchPrepared([last], PREPARED_OPEN_AIR)?.word ??
    matchPrepared(words.slice(-2), LIGHT_WELL)?.word ??
    chineseNoun(last, words[words.length - 2]);
  if (!noun) return undefined;
  const enclosable = ENCLOSABLE.has(noun);
  if (enclosable && closedOver(words)) return undefined;
  const indoors = words.some(
    (w) =>
      w === "indoor" ||
      w.includes("室内") ||
      (enclosable && (w === "enclosed" || w === "closed")) ||
      (GLAZABLE.has(noun) && w === "glazed") ||
      (noun === "court" && INDOOR_COURTS.has(w)),
  );
  return indoors ? undefined : noun;
}

/** What follows "with" puts a roof over the place, unless it says there is none. */
const ROOFS = new Set(["roof", "canopy", "cover", "ceiling", "glazing"]);

/** Is the word at `i` a roof? "Roof garden" is none. */
const roofAt = (words: string[], i: number): boolean =>
  ROOFS.has(words[i]!) && !(words[i + 1] !== undefined && matchPrepared([words[i + 1]!], PREPARED_OPEN_AIR));

/** The words that start another clause of a name. */
const CLAUSES = new Set(["with", "without", "but", "and"]);

/** The name without "with no roof" or "without a glass roof", which leave the place open to the sky. */
function roofDenied(words: string[]): string[] {
  for (let at = 1; at < words.length; at++) {
    if (words[at] !== "without" && !(words[at] === "with" && words[at + 1] === "no")) continue;
    // The next clause speaks for itself: "without walls, with roof" has a roof.
    for (let i = at + 1; i <= at + 3 && i < words.length && !CLAUSES.has(words[i]!); i++)
      if (roofAt(words, i)) return [...words.slice(0, at), ...words.slice(i + 1)];
  }
  return words;
}

/** The words that name the room itself: in "Bedroom with balcony" those before "with", as `主卧带阳台` is read.
 *  A roof after it ("Courtyard with a roof and pool") is kept, so that the name ends in it. */
function ownWords(words: string[]): string[] {
  const at = words.findIndex((w, i) => i > 0 && (w === "with" || w === "without"));
  if (at < 0) return words;
  const has = words.indexOf("with", at);
  const roof = has < 0 ? -1 : words.findIndex((_, i) => i > has && roofAt(words, i));
  return words.slice(0, roof > 0 ? roof + 1 : at);
}

/** A name's words, its numbers left out. "w/" and "w/o" are "with" and "without", and no comma stands before them. */
const wordsOf = (text: string): string[] =>
  tokensOf(
    text
      .replace(/\bw\/o\b/gi, " without ")
      .replace(/\bw\//gi, " with ")
      .replace(/,(?=\s*with)/gi, " "),
  ).filter((t) => !/^[0-9]+$/.test(t));

/**
 * Does this label name a place outdoors? Read off its last word, a spaced number apart ("Yard 2"): an
 * English head noun comes last, so "Roof terrace" is a terrace and "Garden shed" is a shed. A name with "with"
 * in it is outdoors only when the words before it say so too: "Bedroom with balcony" is a bedroom ({@link ownWords}).
 * This is the one reading of an outdoor name: enclosure, roof closure, site keeps and WoFlV ask it
 * with no context. For headroom and daylight a winter garden can have a roof. For daylight alone an
 * ambiguous name ({@link DAYLIGHT_ONLY}) is outdoors, and "Indoor pool" or "Enclosed terrace" is not.
 */
export function namesOpenAir(text: string, context?: OpenAirContext): boolean {
  const words = roofDenied(wordsOf(text));
  const own = ownWords(words);
  return endsOpenAir(words, context) && (own.length === words.length || endsOpenAir(own, context));
}

function endsOpenAir(head: string[], context?: OpenAirContext): boolean {
  const last = head[head.length - 1];
  if (last === undefined) return false;
  const before = head[head.length - 2];
  if (context && last === "garden" && before === "winter") return false;
  if (context !== "daylight" && matchPrepared([last], PREPARED_OPEN_AIR)) return true;
  const noun = outdoorNoun(head, last);
  if (noun === undefined) return false;
  // A 阳台 that says it was never glazed in has one meaning.
  return (
    context === "daylight" || !DAYLIGHT_ONLY.has(noun) || (noun === "阳台" && head.join("").search(LEFT_OPEN) >= 0)
  );
}

export type RoomName = { label?: string; id: string; uses?: UseKind[] };

/** As `roomUses` reads: an authored `uses` wins, else its label, else its id. */
export const openAir = (room: RoomName, context?: OpenAirContext): boolean =>
  !(room.uses && room.uses.length > 0) && namesOpenAir(nameOrId(room), context);
