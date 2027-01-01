/** Catalogue suggestions for a furniture clear zone. Custom identifiers remain legal. */
import { ALLOW_KEPT, ALLOW_NO_KIND } from "./clause-order.js";
import { FIXTURE_CATEGORIES } from "./elements/fixtures-glyphs.js";
import { pure } from "./pure.js";

/** The catalogue includes clause words such as `mirror`. Apply both stages' exclusions. */
export const ALLOW_KINDS = /* @__PURE__ */ pure(() =>
  Object.freeze(FIXTURE_CATEGORIES.filter((word) => !ALLOW_NO_KIND.has(word) && !ALLOW_KEPT.has(word))),
);
