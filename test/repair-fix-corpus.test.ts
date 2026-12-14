/** Repair and fix CLI output over the example corpus. */
import { expect, it } from "vitest";
import { runArch } from "./helpers/cli.js";
import { authoringDigest, repairWriteDigest } from "./helpers/repair-fix-corpus.js";
import { withTmpDir } from "./helpers/tmp.js";

// Both streams, in human and JSON mode, measured on 0b9737b6.
it.each([
  // Updated window-width note changes sheet-notes source and its hashes (was 417f3ba5).
  ["repair", "55a0d1e2336174c7ca0da369a73690e4c7449c07fb9fdc101d86c11ed3c9bdae"], // RM-D228, RM9.124 (4) B (was 5e696ace): the example declares `paper A4 landscape`
  // Updated window-width note changes sheet-notes source hash (was f8fcb524).
  ["fix", "c48642677e6337ccf4c871ea9c87e331384d912eb93bb8db1403dc53778f3ad3"], // RM-D228, RM9.124 (4) B (was 0c5a527d): the example declares `paper A4 landscape`
] as const)(
  "%s preserves its example outputs",
  async (cmd, baseline) => {
    expect(await authoringDigest(cmd, runArch)).toBe(baseline);
    if (cmd === "repair") {
      // Same helper, run against dist/cli.js built from git archive 0b9737b6b.
      expect(await withTmpDir((dir) => repairWriteDigest(dir, runArch))).toBe(
        // Updated window-width note changes sheet-notes repaired file bytes (was 234805f1).
        "7419d26dfa0f0883573cf1e66f8c22c3e1b2d92ca90b7a3ea1f881b96b01b955", // RM-D228, RM9.124 (4) B (was 5fe197cf): the example declares `paper A4 landscape`
      );
    }
  },
  180_000,
);
