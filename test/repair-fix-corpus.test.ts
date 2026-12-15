/** Repair and fix CLI output over the example corpus. */
import { expect, it } from "vitest";
import { runArch } from "./helpers/cli.js";
import { authoringDigest, repairWriteDigest } from "./helpers/repair-fix-corpus.js";
import { withTmpDir } from "./helpers/tmp.js";

// Both streams, in human and JSON mode, measured on 0b9737b6.
it.each([
  // Updated window-width note changes sheet-notes source and its hashes (was 417f3ba5).
  ["repair", "5e0bc6813188d89f24741479110d656307282f508f37f81bf2a3ad64e06b4c1e"], // RM9.133: balcony moved onto the wall band; rail derives 3 sides (was 55a0d1e2); RM-D228, RM9.124 (4) B (was 5e696ace): the example declares `paper A4 landscape`
  // Updated window-width note changes sheet-notes source hash (was f8fcb524).
  ["fix", "5f2ca719c222ce034fc4e2459bf40e9d6063fada1722347fa4242e5c1cab57cd"], // RM9.133: balcony moved onto the wall band; rail derives 3 sides (was c4864267); RM-D228, RM9.124 (4) B (was 0c5a527d): the example declares `paper A4 landscape`
] as const)(
  "%s preserves its example outputs",
  async (cmd, baseline) => {
    expect(await authoringDigest(cmd, runArch)).toBe(baseline);
    if (cmd === "repair") {
      // Same helper, run against dist/cli.js built from git archive 0b9737b6b.
      expect(await withTmpDir((dir) => repairWriteDigest(dir, runArch))).toBe(
        // Updated window-width note changes sheet-notes repaired file bytes (was 234805f1).
        "c6ef1f81edd381482bf8a95dfdde6e6fdc850879bbb6268b53700d05b5be6a79", // RM9.133: balcony moved onto the wall band; rail derives 3 sides (was 7419d26d); RM-D228, RM9.124 (4) B (was 5fe197cf): the example declares `paper A4 landscape`
      );
    }
  },
  180_000,
);
