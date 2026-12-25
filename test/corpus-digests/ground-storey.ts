/**
 * Measured digests several byte-identity laws read (card RM9.579), one row to a plan: change a row here and every law
 * that names it follows. A row moves only as `docs/testing.md` § 3 says, its reason in the comment above it
 * ("was" is the digest before). Keep the blank line between two rows: with it, branches that move different
 * plans merge without a conflict.
 */

import { digestTable } from "../helpers/digest-table.js";

/**
 * The `digest()` that `outdoor-` and `roof-void-byte-identity.test.ts` each write out: `compile().svg`,
 * `describe()` and `lint()`, joined by a newline, a space or NUL as they write it, and a newline.
 */
export const GROUND_STOREY = digestTable("GROUND_STOREY", [
  // Net stamp precision (was b0938238). net room stamps and basis note (was c943f344); re-measured for PS2.4, see the header of test/outdoor-byte-identity.test.ts; PS2.10 dims fixed (byte-identity-baseline.ts); PS2.11e, see the header of test/outdoor-byte-identity.test.ts. RM9.45 round 4: half-up net rounding (was 790a74f6); re-measured for PS2.4, see the header of test/roof-void-byte-identity.test.ts; PS2.11e, see the header of test/roof-void-byte-identity.test.ts. RM9.45 round 4: half-up net rounding (was 790a74f6)
  ["b0938238cb3aa586cd93d2dc26103f9b9a0970876cf5ed58608ac5bdf7020b5d", "examples/aquarium.arch"],

  // Net stamp precision (was d8a1bac0). single rounding of room stamps (was 7c7eaab2); net room stamps and basis note (was b523d020); PS2.10 dims fixed (byte-identity-baseline.ts); PS2.11e, see the header of test/outdoor-byte-identity.test.ts; PS2.11e, see the header of test/roof-void-byte-identity.test.ts
  ["7c7eaab20ff976eb8e837a2ae59082d3f571cc3bc574300709dbacefad33b6dc", "examples/gallery-l.arch"],

  // RM1.5b: the north arrow's last decimal rounds a half away from zero (was eb509b2d); RM9.299: fridge redrawn (was 843da0f2). net room stamps and basis note (was bf4ed552); PS2.11e, see the header of test/outdoor-byte-identity.test.ts; CV13 (was 230ec0c6): example source edited (chairs added); CV11-examples (was 5fba9a6c): example source edited (hob landings added); Both laneway-house rows re-measured 2026-10-20 (PS2.17): its kitchen gained a worktop; the new compiler on the previous source, the worktop finding removed, reproduces 1e163ea9… and f3afd6b5….; PS2.11e, see the header of test/roof-void-byte-identity.test.ts
  ["157360bb1c08115bae0f33525c441125e2177e6c19c4809cfda1e79d4172515e", "examples/laneway-house.arch"],

  // RM9.299: fridge redrawn (was 0dada0d4). net room stamps and basis note (was 4d32ce0a); PS2.11e, see the header of test/outdoor-byte-identity.test.ts; CV11-examples (was 7dac86ce): example source edited (hob landings added); PS2.11e, see the header of test/roof-void-byte-identity.test.ts
  ["bc4a2c36092f46bad91f7d020082b5b8f9c51a270d97bd8a32efca57c9a041da", "examples/studio.arch"],
]);
