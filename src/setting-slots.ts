/**
 * The settings a plan may write once, by slot.
 * Apart because the playground takes whole files (`src/compile-path.ts`, `src/describe-path.ts`), and no first render reads this.
 */

import { SITE_FIELDS } from "./ast.js";
import { TITLE_FIELDS } from "./grammar/tokens.js";

/**
 * The settings a plan writes once, where a second statement silently overrides the first (last
 * wins): each one a second time is `W_SETTING_REPEATED` (RM-D145), spanned on the later statement
 * with the earlier one `related`. The plan-level statements by the words that start them, then every
 * field of one `site { … }` block and of one `title { … }` block (`TITLE_FIELDS`,
 * `src/grammar/tokens.ts`). What repeats legitimately (lists that append, flags that only turn on,
 * keyed maps that merge) or is refused already is not here; `test/tables/setting-repeats.ts` says
 * which, and `test/setting-repeated.test.ts` checks this list against the parser's own words.
 */
export const REPEATED_SETTING_SLOTS = Object.freeze([
  "units",
  "grid",
  "paper",
  "scale",
  "height",
  "datum level",
  "north",
  "dims auto",
  "title",
  "theme",
  "theme from",
  ...SITE_FIELDS.map((f) => `site … ${f}` as const),
  ...TITLE_FIELDS.map((f) => `title … ${f}` as const),
] as const);
