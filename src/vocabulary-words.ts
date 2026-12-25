/**
 * Room words only lint and intents match.
 * Apart because the playground takes whole files (`src/compile-path.ts`, `src/describe-path.ts`), and no first render reads this.
 */
import {
  tokensOf,
  synTokens,
  tokensMatch,
  prepareEntry,
  matchPrepared,
  type VocabEntry,
  type VocabMatch,
} from "./vocabulary.js";

/** Whole-word (token-bounded) subsequence match: every synonym token appears, in
 *  order, as a whole label token — so "hall" matches "Entrance Hall" but NOT
 *  "Hallmark", and "Bedroom 2" still matches "bedroom". */
export function synonymMatchesLabel(syn: string, label: string): boolean {
  return tokensMatch(synTokens(syn), tokensOf(label));
}

/**
 * Match a label against one {@link VocabEntry}. Canonical words are tried first, so a
 * label carrying both a direct and an indirect term reports `canonical: true` (no
 * alias advisory). Returns `null` when no word matches.
 */
export function matchVocabulary(label: string, vocab: VocabEntry): VocabMatch | null {
  return matchPrepared(tokensOf(label), prepareEntry(vocab));
}

/**
 * Words that read a room's label as part of a building people do not live in (plan-soundness
 * PS2.18). Read by `dwellingReading` (`src/analyze/dwelling.ts`) alone, never by
 * {@link classifyLabelUses}: they give no {@link UseKind}, so no room's `uses` and nothing
 * `describe()` reports changes.
 *
 *  - `canonical` words read non-residential on any plan: a café, restaurant, shop floor
 *    (`retail`), clinic, school or staff room is not a home's room.
 *  - `aliases` are ambiguous and read non-residential only on a plan with no bedroom and no
 *    living room (and never on a room that itself reads as one: "Reception room" is a living room
 *    through the fallback vocabulary), since an "Entrance Lobby" is a flat's
 *    hall, a "Waiting area" a landing, a "Shop" a workshop and a "Meeting nook" a corner of a
 *    living room.
 *
 * Measured against every room label in the corpus (examples/, test/, eval/, docs/ and the doc
 * fences) before it shipped: no plan with a bedroom or living room is read by an ambiguous word
 * alone. A café or shop with a flat above still reads as non-residential throughout (a known
 * limit until PS2.14 declares dwellings); `residential-basic` judges such a plan as a dwelling.
 */
export const NON_RESIDENTIAL_VOCABULARY: VocabEntry = Object.freeze({
  canonical: Object.freeze([
    "cafe",
    "café",
    "restaurant",
    "retail",
    "clinic",
    "consulting",
    "servery",
    "staff room",
    "classroom",
  ]),
  aliases: Object.freeze(["lobby", "reception", "waiting", "shop", "meeting"]),
});

/** {@link NON_RESIDENTIAL_VOCABULARY}, prepared once when this module loads. */
const PREPARED_NON_RESIDENTIAL = prepareEntry(NON_RESIDENTIAL_VOCABULARY);

/** The first {@link NON_RESIDENTIAL_VOCABULARY} word a label's text reads, token-bounded as
 *  every vocabulary word is, with whether it is one of the ambiguous ones; or `null`. */
export function nonResidentialWord(text: string): { word: string; ambiguous: boolean } | null {
  const m = matchPrepared(tokensOf(text), PREPARED_NON_RESIDENTIAL);
  return m ? { word: m.word, ambiguous: !m.canonical } : null;
}
