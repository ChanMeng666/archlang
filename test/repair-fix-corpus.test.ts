/** Repair and fix CLI output over the example corpus. */
import { expect, it } from "vitest";
import { runArch } from "./helpers/cli.js";
import { authoringDigest, repairWriteDigest } from "./helpers/repair-fix-corpus.js";
import { withTmpDir } from "./helpers/tmp.js";

// Both streams, in human and JSON mode, measured on 0b9737b6.
it.each([
  // Updated window-width note changes sheet-notes source and its hashes (was 417f3ba5).
  ["repair", "de699b6a118e2ee8c6035c42e651ec00e8b3e7aaae6214cdd7ffc606565cf854"], // RM9.133: balcony rail written out on its three free sides, none along the door (was 55a0d1e2); RM-D228, RM9.124 (4) B (was 5e696ace): the example declares `paper A4 landscape`
  // Updated window-width note changes sheet-notes source hash (was f8fcb524).
  ["fix", "edba14f69f347a9a71fb63685f003a484919c3209bc46788803db3834b2b5c8f"], // RM9.133: balcony rail written out on its three free sides, none along the door (was c4864267); RM-D228, RM9.124 (4) B (was 0c5a527d): the example declares `paper A4 landscape`
] as const)(
  "%s preserves its example outputs",
  async (cmd, baseline) => {
    expect(await authoringDigest(cmd, runArch)).toBe(baseline);
    if (cmd === "repair") {
      // Same helper, run against dist/cli.js built from git archive 0b9737b6b.
      expect(await withTmpDir((dir) => repairWriteDigest(dir, runArch))).toBe(
        // Updated window-width note changes sheet-notes repaired file bytes (was 234805f1).
        "f4bbb6bb59f3b7018711c3e54e23bc622e9d907f0836921c7e58bc26cc2803d7", // RM9.133: balcony rail written out on its three free sides, none along the door (was 7419d26d); RM-D228, RM9.124 (4) B (was 5fe197cf): the example declares `paper A4 landscape`
      );
    }
  },
  180_000,
);
