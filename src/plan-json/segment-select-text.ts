/**
 * Identifier and segment selector patterns for Plan JSON.
 * Apart because the playground takes whole files (`src/compile-path.ts`, `src/describe-path.ts`), and no first render reads this.
 */

import { FURNITURE_ANCHORS, REL_DIRS } from "../ast.js";
import { pure } from "../pure.js";
import { SEGMENT_COMPASS_WORDS } from "../segment-select.js";

const word = "[A-Za-z_][A-Za-z0-9_]*";
const compounds = /* @__PURE__ */ pure(() =>
  [...REL_DIRS, ...FURNITURE_ANCHORS].filter((name) => name.includes("-")).join("|"),
);

/** One lexer identifier. Only the first part may be a compound, and only `axis` takes a numeric tail. */
export const WORD_PATTERN = /* @__PURE__ */ pure(() => `^(?:(?:${word}|${compounds})(?:\\.${word})*|axis\\.[0-9]+)$`);

/** Keep the published alternative intact. */
export const SEGMENT_SELECT_PATTERNS = /* @__PURE__ */ pure(() => {
  const suffix = `(?:\\.${word})+`;
  return [
    new RegExp(`^(?:${SEGMENT_COMPASS_WORDS.join("|")}|containing ${word}${suffix})$`),
    new RegExp(`^containing (?:${compounds})${suffix}$`),
  ];
});
