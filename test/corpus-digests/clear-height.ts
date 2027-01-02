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

  ["a197e7cb288f1b9a0113f9be206d78ab0db53ba86ad38bd66f7e3d1c44a760ba", "inline:section-attic"],

  // RM9.200 wide rule: each room with no lining on a storey with no measured headroom is named (was f0da9476)
  // RM9.923 F2, the walk's cells stand in the middle of the plan (was 720d3f24).
  ["48fb9d1dd0d6ffef82920b1264c6c32112ac364e6b5c59fb06effd6c5bc5aec9", "inline:stairs-attic"],

  // RM1.5b: a printed negative half rounds away from zero (was d38572b9); RM9.314 (owner ruling RM-D343): the hall's floor under the wing's lining goes to the 2 m band (11.93 to 7.21 m² under it), the 2.00 m line turns at the wing, the wing's ridge ends at its valleys (was 3a0657aa); RM9.475 (owner decision on #2270): the attic reads the wing's roof too, so 0.44 m² of it goes to the 1 m band (19.97 to 20.42 m²) and its 1 m line turns at the wing; nothing else moves (was d2b527f8); RM9.485 (decision on #2299): the wing's ridge is drawn on the attic page too; less the ridges, nothing moves (was ecb7230f)
  ["20698678ce716924e2cfc863ca195b28b1611a67ab0c1b33bfea276cf3a28c36", "inline:wing-attic"],
]);
