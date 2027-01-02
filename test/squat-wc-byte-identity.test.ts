/**
 * The byte-identity law for `squat_wc` (card RM9.1031): a plan that uses neither new word, as a piece or in a
 * room's label, renders, describes, lints and diagnoses as before (a label: `test/squat-wc.test.ts`). The rows are the 119 earlier families on one legend sheet
 * (a family slotted in rather than appended would move it) and the near words that stay a labelled
 * rectangle, under the default theme and `rendered`. Measured on `main` at `d1e49ed7` by
 * `test/helpers/families-law-rm91031.ts`. The shipped examples are pinned by the earlier batches' laws
 * (`test/rm89-families-byte-identity.test.ts`); here they are only shown to name no new word.
 */
import { readFileSync } from "node:fs";
import { describe as suite, expect, it } from "vitest";
import { compile, describe, lint } from "../src/index.js";
import { CANONICAL_FIXTURES } from "../src/elements/fixture-families.js";
import { FIXTURE_CATEGORIES } from "../src/elements/fixtures-glyphs.js";
import { THEMES } from "../src/theme.js";
import { corpusFiles } from "./helpers/corpus.js";
import { familiesLawDigest } from "./helpers/families-law-rm89.js";
import { FAMILIES_BEFORE_RM91031, NEAR_WORDS_RM91031, rm91031LawRows } from "./helpers/families-law-rm91031.js";

const API = { compile, describe, lint, rendered: THEMES.rendered! };
const BASELINE: Readonly<Record<string, string>> = {
  "inline:families-before-rm91031-legend": "83507a8d91b6e7ef9f46bfea5f490bf46d5effe9f001e90c9b1238f1c4d19a6b",
  "inline:rm91031-near-words": "e50edab94437d53af07328520e0703f306210b626dbe919b7dde2c7de52e1646",
};

suite("squat_wc — byte-identity law", () => {
  it("is appended after every earlier family, and no near word became one", () => {
    expect(CANONICAL_FIXTURES[FAMILIES_BEFORE_RM91031]).toBe("squat_wc");
    for (const w of NEAR_WORDS_RM91031) expect(FIXTURE_CATEGORIES, w).not.toContain(w);
  });

  it("no plan of the corpus names a new word", () => {
    const named = corpusFiles().filter((f) => /\bsquat_(wc|toilet)\b/.test(readFileSync(f, "utf8")));
    expect(named).toEqual([]);
  });

  for (const row of rm91031LawRows(CANONICAL_FIXTURES))
    it(`${row.name} is byte-identical`, () => {
      expect(familiesLawDigest(API, row.src, undefined)).toBe(BASELINE[row.name]);
    });
});
