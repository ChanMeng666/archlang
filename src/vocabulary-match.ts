/**
 * Room names against the vocabulary, for `lint()` and `describe()`.
 * Apart because the playground's compiler chunk takes whole files (`src/compile-path.ts`), and no compile reads this.
 */
import {
  tokensOf,
  synTokens,
  tokensMatch,
  prepareEntry,
  matchPrepared,
  NON_RESIDENTIAL_VOCABULARY,
} from "./vocabulary.js";
import type { VocabEntry, VocabMatch } from "./vocabulary.js";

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
 * Words that name a place outdoors with no enclosure of its own, so a wall round it has no gap to
 * leave. `FALLBACK_USE_VOCABULARY` leaves the balcony and the terrace out on purpose, so a room
 * labelled one has no use; this says what it is for the one reader that must tell it from a room with
 * no use at all: exterior walls round a terrace are a parapet, not a shell left open
 * (`src/analyze/open-shell.ts`). No `UseKind` comes of it.
 *
 * "Loggia" and "carport" are here: each is open on a side by design, so that side is no gap. "Porch"
 * is not: a porch is closed as often as open (a closed porch is the annex this reading exists for),
 * so it answers as a room does. English only, and compared exactly (no accent fold): only the use
 * classifier reads Spanish and Portuguese words (NR.16), and this reading looks for the head noun
 * where English puts it, last, while theirs comes first.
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

/**
 * Does this label name a place outdoors? Read off its last word, a spaced number apart ("Yard 2"): an
 * English head noun comes last, so "Roof terrace" is a terrace and "Garden shed" is a shed.
 * For headroom, a winter garden can have a roof. Keep this exception local to the overlay:
 * a label alone establishes neither an exterior wall nor a use for the WoFlV calculation.
 */
export function namesOpenAir(text: string, context?: "headroom"): boolean {
  const head = tokensOf(text).filter((t) => !/^[0-9]+$/.test(t));
  const last = head[head.length - 1];
  if (context === "headroom" && last === "garden" && head[head.length - 2] === "winter") return false;
  return last !== undefined && matchPrepared([last], PREPARED_OPEN_AIR) !== null;
}

/** {@link NON_RESIDENTIAL_VOCABULARY}, prepared once when this module loads. */
const PREPARED_NON_RESIDENTIAL = prepareEntry(NON_RESIDENTIAL_VOCABULARY);

/** The first {@link NON_RESIDENTIAL_VOCABULARY} word a label's text reads, token-bounded as
 *  every vocabulary word is, with whether it is one of the ambiguous ones; or `null`. */
export function nonResidentialWord(text: string): { word: string; ambiguous: boolean } | null {
  const m = matchPrepared(tokensOf(text), PREPARED_NON_RESIDENTIAL);
  return m ? { word: m.word, ambiguous: !m.canonical } : null;
}
