/**
 * The text Plan JSON accepts for a segment selector.
 * Apart because the playground takes whole files (`src/compile-path.ts`, `src/describe-path.ts`), and no first render reads this.
 */

import { FURNITURE_ANCHORS, REL_DIRS } from "../ast.js";
import { pure } from "../pure.js";
import { SEGMENT_COMPASS_WORDS } from "../segment-select.js";

/** Keep the published alternative intact. Only the first word before a dot
 *  can be a compound, and only the six whole words recognised by the lexer. */
export const SEGMENT_SELECT_PATTERNS = /* @__PURE__ */ pure(() => {
  const word = "[A-Za-z_][A-Za-z0-9_]*";
  const suffix = `(?:\\.${word})+`;
  const compounds = [...REL_DIRS, ...FURNITURE_ANCHORS].filter((name) => name.includes("-")).join("|");
  return [
    new RegExp(`^(?:${SEGMENT_COMPASS_WORDS.join("|")}|containing ${word}${suffix})$`),
    new RegExp(`^containing (?:${compounds})${suffix}$`),
  ];
});
