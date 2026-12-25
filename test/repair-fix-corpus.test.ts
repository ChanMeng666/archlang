/** Repair and fix CLI output over the example corpus. */
import { expect, it } from "vitest";
import { runArch } from "./helpers/cli.js";
import { authoringDigest, repairWriteDigest } from "./helpers/repair-fix-corpus.js";
import { withTmpDir } from "./helpers/tmp.js";

// Both streams, in human and JSON mode, measured on 0b9737b6.
it.each([
  // Updated window-width note changes sheet-notes source and its hashes (was 417f3ba5).
  ["repair", "b7d60040aa328175043e481c2024cfffad8aaccab414764f649662fa1b9d2545"], // RM9.516: the workshop's outer size in materials.arch's comment, 16300 to 16215, same length (was 764889dd). RM9.438: seven example sources edited (was 7ce71781). RM9.211 (was e07e3694): studio's header comment corrected, the outputs echo it (comment only; owner approved the re-pin, 2026-12-18); RM9.133: balcony rail written out on its three free sides, none along the door (was 55a0d1e2); RM-D228, RM9.124 (4) B (was 5e696ace): the example declares `paper A4 landscape` (was de699b6a): the example's comment lines cut
  // Updated window-width note changes sheet-notes source hash (was f8fcb524).
  ["fix", "e97991f9010ed0372fe70c143cd17adedbec414434348a758f898f08ec19022a"], // RM9.516: the workshop's outer size in materials.arch's comment, 16300 to 16215, same length (was 362088a8). RM9.438: seven example sources edited (was 7a2da661). RM9.211 (was f0901b57): studio's header comment corrected, the outputs echo it (comment only; owner approved the re-pin, 2026-12-18); RM9.133: balcony rail written out on its three free sides, none along the door (was c4864267); RM-D228, RM9.124 (4) B (was 0c5a527d): the example declares `paper A4 landscape` (was edba14f6): the example's comment lines cut
] as const)(
  "%s preserves its example outputs",
  async (cmd, baseline) => {
    expect(await authoringDigest(cmd, runArch)).toBe(baseline);
    if (cmd === "repair") {
      // Same helper, run against dist/cli.js built from git archive 0b9737b6b.
      expect(await withTmpDir((dir) => repairWriteDigest(dir, runArch))).toBe(
        // Updated window-width note changes sheet-notes repaired file bytes (was 234805f1).
        "c48c68fa4e710d30b7a7cb0367943badfca2e3cacf79c545de7a2a8181714ff3", // RM9.516: the workshop's outer size in materials.arch's comment, 16300 to 16215, same length (was 3fa0a50b). RM9.438: seven example sources edited (was 31fbbde3). RM9.211 (was 525618bb): studio's header comment corrected, the repaired file echoes it (comment only; owner approved the re-pin, 2026-12-18); RM9.133: balcony rail written out on its three free sides, none along the door (was 7419d26d); RM-D228, RM9.124 (4) B (was 5fe197cf): the example declares `paper A4 landscape` (was f4bbb6bb): the example's comment lines cut
      );
    }
  },
  180_000,
);
