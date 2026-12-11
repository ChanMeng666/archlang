/** Repair and fix CLI output over the example corpus. */
import { expect, it } from "vitest";
import { runArch } from "./helpers/cli.js";
import { authoringDigest, repairWriteDigest } from "./helpers/repair-fix-corpus.js";
import { withTmpDir } from "./helpers/tmp.js";

// Both streams, in human and JSON mode, measured on 0b9737b6.
it.each([
  // Updated window-width note changes sheet-notes source and its hashes (was 417f3ba5).
  ["repair", "5e696acec7abd7995c03712baeea30779e880b4d12099572aaffa951420e53ef"],
  // Updated window-width note changes sheet-notes source hash (was f8fcb524).
  ["fix", "0c5a527dc5878a74c49e4b531ef9dcc3da64f3ccf54c9aa0eb4e55413c7f60d9"],
] as const)(
  "%s preserves its example outputs",
  async (cmd, baseline) => {
    expect(await authoringDigest(cmd, runArch)).toBe(baseline);
    if (cmd === "repair") {
      // Same helper, run against dist/cli.js built from git archive 0b9737b6b.
      expect(await withTmpDir((dir) => repairWriteDigest(dir, runArch))).toBe(
        // Updated window-width note changes sheet-notes repaired file bytes (was 234805f1).
        "5fe197cf03670103ff8937e6bb55a874079e3625b5f511fde7d3ace7da857987",
      );
    }
  },
  180_000,
);
