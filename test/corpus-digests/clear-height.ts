/**
 * Measured digests several byte-identity laws read (card RM9.579), one row to a plan: change a row here and every law
 * that names it follows. A row moves only as `docs/testing.md` § 3 says, its reason in the comment above it
 * ("was" is the digest before). Keep the blank line between two rows: with it, branches that move different
 * plans merge without a conflict.
 */

import { digestTable } from "../helpers/digest-table.js";

/**
 * `clearHeightDigest` (`test/helpers/roof-storeys-law.ts`).
 */
export const CLEAR_HEIGHT = digestTable("CLEAR_HEIGHT", [
  ["432c506be102f27285629b5fa1db452c3902e5442fae876d91f31a899f07e006", "inline:low-attic"],

  ["bde7b22cfde98b8ebda1fed30a6363a41bf072e59d2042951df2c004f811b9ec", "inline:section-attic"],

  // RM9.200 wide rule: each room with no lining on a storey with no measured headroom is named (was f0da9476)
  ["720d3f2445fa0e60895a88eb4215522a846cb073eed273c88bc9696be1f9d859", "inline:stairs-attic"],

  // RM9.314 (owner ruling RM-D343): the hall's floor under the wing's lining goes to the 2 m band (11.93 to 7.21 m² under it), the 2.00 m line turns at the wing, the wing's ridge ends at its valleys (was 3a0657aa); RM9.475 (owner decision on #2270): the attic reads the wing's roof too, so 0.44 m² of it goes to the 1 m band (19.97 to 20.42 m²) and its 1 m line turns at the wing; nothing else moves (was d2b527f8); RM9.485 (decision on #2299): the wing's ridge is drawn on the attic page too; less the ridges, nothing moves (was ecb7230f)
  ["d38572b951fc648f5c86ca54ef723ebc20e17b1766d4e88852bd1ca20a2d4525", "inline:wing-attic"],
]);
