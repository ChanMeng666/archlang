/** Repair and fix CLI output over the example corpus. */
import { expect, it } from "vitest";
import { runArch } from "./helpers/cli.js";
import { authoringDigest, repairWriteDigest } from "./helpers/repair-fix-corpus.js";
import { withTmpDir } from "./helpers/tmp.js";

// Both streams, in human and JSON mode, measured on 0b9737b6.
it.each([
  ["repair", "417f3ba5c332d0721765fddca029fff132faa4e0fd4120de59fd8da8ec651706"],
  ["fix", "f8fcb52401bdc4e281e54a87ab0296f33885ed05ce208517f64e6ce19b822e3f"],
] as const)(
  "%s preserves its example outputs",
  async (cmd, baseline) => {
    expect(await authoringDigest(cmd, runArch)).toBe(baseline);
    if (cmd === "repair") {
      // Same helper, run against dist/cli.js built from git archive 0b9737b6b.
      expect(await withTmpDir((dir) => repairWriteDigest(dir, runArch))).toBe(
        "234805f1cdbb409d7c94d59a6d4e6395d4f71c6b5bf4b43120bc32b702eaa6d5",
      );
    }
  },
  180_000,
);
