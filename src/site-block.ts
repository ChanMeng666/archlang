/**
 * The one `site` block a plan holds, with a `street` (`site`) or without one (`siteWithoutStreet`,
 * RM-D144). A leaf with type-only imports, so the parser, the resolver and every reader of the block's
 * `boundary`/`ground`/`span` share it without pulling in the orientation layer (`src/site.ts`).
 */

import type { SiteNode, SiteNodeWithoutStreet } from "./ast.js";

/** The block, whichever field holds it; the parser sets at most one (`E_SITE_DUP`). */
export function siteBlock(p: {
  site?: SiteNode;
  siteWithoutStreet?: SiteNodeWithoutStreet;
}): SiteNode | SiteNodeWithoutStreet | undefined {
  return p.site ?? p.siteWithoutStreet;
}
