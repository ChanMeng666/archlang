/** Repair and fix CLI output over the example corpus. */
import { expect, it } from "vitest";
import { runArch } from "./helpers/cli.js";
import { authoringDigest, repairWriteDigest } from "./helpers/repair-fix-corpus.js";
import { withTmpDir } from "./helpers/tmp.js";

// Both streams, in human and JSON mode, measured on 0b9737b6.
it.each([
  // Updated window-width note changes sheet-notes source and its hashes (was 417f3ba5).
  ["repair", "ec79d2c20c0419c1ec3173377b7d4cc6773ed3731f8e2f68a9c35ae903d0f890"], // RM9.609: hexagon-pavilion's east and west partitions run into the drum (was 4b795e74). RM9.542 and RM1.5b: the sources of classroom-block (its first pupil pan 25 mm along) and hillside-villa (its garage door `at 2800`, was 2750, the same place) (was f23bf372). RM9.516 and RM9.138 merged: both correct example comments and this digest reads the source text of all of them; undo either and the other's value comes back (was 0b1a6024 with RM9.138 alone, b7d60040 with RM9.516 alone). RM9.138: garden-house and kit-of-parts comments on the derived rail corrected at the same length, and this digest reads the source text (was 764889dd). RM9.438: seven example sources edited (was 7ce71781). RM9.211 (was e07e3694): studio's header comment corrected, the outputs echo it (comment only; owner approved the re-pin, 2026-12-18); RM9.133: balcony rail written out on its three free sides, none along the door (was 55a0d1e2); RM-D228, RM9.124 (4) B (was 5e696ace): the example declares `paper A4 landscape` (was de699b6a): the example's comment lines cut
  // Updated window-width note changes sheet-notes source hash (was f8fcb524).
  ["fix", "99978d35d529e94c62b254d9faf1dfadd1cbee66188bf10f07635217c12ecb10"], // RM9.609: hexagon-pavilion's east and west partitions run into the drum (was a55a1993). RM9.542 and RM1.5b: the sources of classroom-block (its first pupil pan 25 mm along) and hillside-villa (its garage door `at 2800`, was 2750, the same place) (was 7b9fdf3e). RM9.516 and RM9.138 merged: both correct example comments and this digest reads the source text of all of them; undo either and the other's value comes back (was 32cc1e7e with RM9.138 alone, e97991f9 with RM9.516 alone). RM9.138: garden-house and kit-of-parts comments on the derived rail corrected at the same length, and this digest reads the source text (was 362088a8). RM9.438: seven example sources edited (was 7a2da661). RM9.211 (was f0901b57): studio's header comment corrected, the outputs echo it (comment only; owner approved the re-pin, 2026-12-18); RM9.133: balcony rail written out on its three free sides, none along the door (was c4864267); RM-D228, RM9.124 (4) B (was 0c5a527d): the example declares `paper A4 landscape` (was edba14f6): the example's comment lines cut
] as const)(
  "%s preserves its example outputs",
  async (cmd, baseline) => {
    expect(await authoringDigest(cmd, runArch)).toBe(baseline);
    if (cmd === "repair") {
      // Same helper, run against dist/cli.js built from git archive 0b9737b6b.
      expect(await withTmpDir((dir) => repairWriteDigest(dir, runArch))).toBe(
        // Updated window-width note changes sheet-notes repaired file bytes (was 234805f1).
        "00a7d29737b3899f9f27356fb9b8f78d81eb41f55eb105a49455ca361524b35a", // RM9.609: hexagon-pavilion's east and west partitions run into the drum (was 868f2ae6). RM9.542 and RM1.5b: the sources of classroom-block (its first pupil pan 25 mm along) and hillside-villa (its garage door `at 2800`, was 2750, the same place) (was 0d4811ea). RM9.516 and RM9.138 merged: both correct example comments and this digest reads the source text of all of them; undo either and the other's value comes back (was 7855f27a with RM9.138 alone, c48c68fa with RM9.516 alone). RM9.138: garden-house and kit-of-parts comments on the derived rail corrected at the same length, and this digest reads the source text (was 3fa0a50b). RM9.438: seven example sources edited (was 31fbbde3). RM9.211 (was 525618bb): studio's header comment corrected, the repaired file echoes it (comment only; owner approved the re-pin, 2026-12-18); RM9.133: balcony rail written out on its three free sides, none along the door (was 7419d26d); RM-D228, RM9.124 (4) B (was 5fe197cf): the example declares `paper A4 landscape` (was f4bbb6bb): the example's comment lines cut
      );
    }
  },
  180_000,
);
