/**
 * The text Plan JSON accepts for a segment selector.
 * Apart because the playground takes whole files (`src/compile-path.ts`, `src/describe-path.ts`), and no first render reads this.
 */

import { pure } from "../pure.js";
import { SEGMENT_COMPASS_WORDS } from "../segment-select.js";

/** A selector's written text, whole: what Plan JSON accepts back in `segment_select`. */
export const SEGMENT_SELECT_RE = /* @__PURE__ */ pure(
  () =>
    new RegExp(
      `^(?:${SEGMENT_COMPASS_WORDS.join("|")}|containing [A-Za-z_][A-Za-z0-9_]*(?:\\.[A-Za-z_][A-Za-z0-9_]*)+)$`,
    ),
);
