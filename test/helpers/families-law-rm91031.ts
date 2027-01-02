/**
 * The rows of the byte-identity law for `squat_wc` (card RM9.1031), importable without vitest, so the
 * baseline is measured against `main`'s `src/` by this code. The digest is `families-law-rm89.ts`'s.
 */
import { inlineRowsFor } from "./families-law-rm89.js";
import type { FamiliesLawRow } from "./new-families-law.js";

/** The canonical families that existed before the card. */
export const FAMILIES_BEFORE_RM91031 = 119;

/** Words near the new ones that stay uncatalogued, each still the labelled rectangle. */
export const NEAR_WORDS_RM91031: readonly string[] = ["squat", "squat_rack", "pan", "wc_pan", "latrine"];

/** Every earlier family on one legend sheet, then the near words. */
export const rm91031LawRows = (canonicalFamilies: readonly string[]): FamiliesLawRow[] =>
  inlineRowsFor(canonicalFamilies, FAMILIES_BEFORE_RM91031, NEAR_WORDS_RM91031, "rm91031");
