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
  // RM9.621: the wall-thickness figures leave the floor for one line of words (was b0938238). Net stamp precision (was b0938238). net room stamps and basis note (was c943f344); re-measured for PS2.4, see the header of test/outdoor-byte-identity.test.ts; PS2.10 dims fixed (byte-identity-baseline.ts); PS2.11e, see the header of test/outdoor-byte-identity.test.ts. RM9.45 round 4: half-up net rounding (was 790a74f6); re-measured for PS2.4, see the header of test/roof-void-byte-identity.test.ts; PS2.11e, see the header of test/roof-void-byte-identity.test.ts. RM9.45 round 4: half-up net rounding (was 790a74f6)
  // RM9.630: parallel jambs on curved doorways (was b89745d7).
  ["e550deb85e90ae274f7e4a1619683aafcf4d00289865194d7c9a8e809a40f283", "examples/aquarium.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 7c7eaab2). Net stamp precision (was d8a1bac0). single rounding of room stamps (was 7c7eaab2); net room stamps and basis note (was b523d020); PS2.10 dims fixed (byte-identity-baseline.ts); PS2.11e, see the header of test/outdoor-byte-identity.test.ts; PS2.11e, see the header of test/roof-void-byte-identity.test.ts
  // RM9.667: round deducted stamps once (was ebfe663b).
  // RM9.820: overall size rounded to 0.01 mm (was 979aa9db).
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 979aa9db).
  ["46c097ff6713f89b69a54c6b6f57b2839f4ba36572041edc28f4582ba7d8d151", "examples/gallery-l.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 157360bb). RM1.5b: the north arrow's last decimal rounds a half away from zero (was eb509b2d); RM9.299: fridge redrawn (was 843da0f2). net room stamps and basis note (was bf4ed552); PS2.11e, see the header of test/outdoor-byte-identity.test.ts; CV13 (was 230ec0c6): example source edited (chairs added); CV11-examples (was 5fba9a6c): example source edited (hob landings added); Both laneway-house rows re-measured 2026-10-20 (PS2.17): its kitchen gained a worktop; the new compiler on the previous source, the worktop finding removed, reproduces 1e163ea9… and f3afd6b5….; PS2.11e, see the header of test/roof-void-byte-identity.test.ts
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 09e86e75).
  ["95d0492e4eeb833cfbc43a6af4f51dc7949c150f737a512e4c38ba3dc23c6efc", "examples/laneway-house.arch"],

  // RM9.299: fridge redrawn (was 0dada0d4). net room stamps and basis note (was 4d32ce0a); PS2.11e, see the header of test/outdoor-byte-identity.test.ts; CV11-examples (was 7dac86ce): example source edited (hob landings added); PS2.11e, see the header of test/roof-void-byte-identity.test.ts
  // RM-D488: `detourRatio` counts from the door's inner wall face (was bc4a2c36).
  ["ee7a323d5c37cae43a908b5bdea5243bb53a4d6bf07d781e2f2a24dfe64fe3e6", "examples/studio.arch"],
]);
