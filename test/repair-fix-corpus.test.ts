/** Repair and fix CLI output over the example corpus. */
import { expect, it } from "vitest";
import { runArch } from "./helpers/cli.js";
import { yieldToEventLoop } from "./helpers/event-loop.js";
import { authoringDigest, repairWriteDigest } from "./helpers/repair-fix-corpus.js";
import { withTmpDir } from "./helpers/tmp.js";

// Both streams, in human and JSON mode, measured on 0b9737b6.
it.each([
  // Updated window-width note changes sheet-notes source and its hashes (was 417f3ba5).
  // RM9.347: both bedroom windows moved (was ec79d2c2).
  // RM9.658: repair echoes the new courtyard-house and library zone comments and their hashes (was f64a4917).
  // RM9.880: the comment that opens examples/garden-loft.arch corrected at the same length, and this digest reads the source text; its SVG, describe() and lint() are byte-identical (was a4bf48c9).
  // RM9.936 (RM-D487, was 93db5998): hillside-villa's garage is 200 mm short of two bays and says `expect`.
  // RM9.949 (was 1da742c7): a sliding door is read by its one moving panel, or the example door changed.
  // RM9.1103: hexagon-pavilion and showcase/garden-cottage write `slide right` (was 73b8d5c9).
  ["repair", "4e72ed47d9bd2cc7423d268cb587d900925764e6a99b48197fe0d516cf66b31f"], // RM9.772 (RM-D400, was 856c231f): examples/imports.arch and examples/museum-wings.arch lose the false “does not resolve” report. Stderr ends in “nothing to repair”. File bytes stay unchanged. RM9.609: hexagon-pavilion's east and west partitions run into the drum (was 4b795e74). RM9.542 and RM1.5b: the sources of classroom-block (its first pupil pan 25 mm along) and hillside-villa (its garage door `at 2800`, was 2750, the same place) (was f23bf372). RM9.516 and RM9.138 merged: both correct example comments and this digest reads the source text of all of them; undo either and the other's value comes back (was 0b1a6024 with RM9.138 alone, b7d60040 with RM9.516 alone). RM9.138: garden-house and kit-of-parts comments on the derived rail corrected at the same length, and this digest reads the source text (was 764889dd). RM9.438: seven example sources edited (was 7ce71781). RM9.211 (was e07e3694): studio's header comment corrected, the outputs echo it (comment only; owner approved the re-pin, 2026-12-18); RM9.133: balcony rail written out on its three free sides, none along the door (was 55a0d1e2); RM-D228, RM9.124 (4) B (was 5e696ace): the example declares `paper A4 landscape` (was de699b6a): the example's comment lines cut
  // Updated window-width note changes sheet-notes source hash (was f8fcb524).
  // RM9.347: both bedroom windows moved (was 99978d35).
  // RM9.658: the courtyard-house and library zone comments change the source and output hashes (was 8025586b).
  // RM9.880: the comment that opens examples/garden-loft.arch corrected at the same length, and this digest reads the source text; its SVG, describe() and lint() are byte-identical (was dfac8079).
  // RM9.936 (RM-D487, was 6c6ccf7d): hillside-villa's garage is 200 mm short of two bays and says `expect`.
  // RM9.949 (was ccd31421): a sliding door is read by its one moving panel, or the example door changed.
  // RM9.1103: hexagon-pavilion and showcase/garden-cottage write `slide right` (was abbd8878).
  ["fix", "921860e7591593d438bd38fc010c6aa94df2f50a0564b588ba4bb49835e988e3"], // RM9.609: hexagon-pavilion's east and west partitions run into the drum (was a55a1993). RM9.542 and RM1.5b: the sources of classroom-block (its first pupil pan 25 mm along) and hillside-villa (its garage door `at 2800`, was 2750, the same place) (was 7b9fdf3e). RM9.516 and RM9.138 merged: both correct example comments and this digest reads the source text of all of them; undo either and the other's value comes back (was 32cc1e7e with RM9.138 alone, e97991f9 with RM9.516 alone). RM9.138: garden-house and kit-of-parts comments on the derived rail corrected at the same length, and this digest reads the source text (was 362088a8). RM9.438: seven example sources edited (was 7a2da661). RM9.211 (was f0901b57): studio's header comment corrected, the outputs echo it (comment only; owner approved the re-pin, 2026-12-18); RM9.133: balcony rail written out on its three free sides, none along the door (was c4864267); RM-D228, RM9.124 (4) B (was 0c5a527d): the example declares `paper A4 landscape` (was edba14f6): the example's comment lines cut
] as const)(
  "%s preserves its example outputs",
  async (cmd, baseline) => {
    const run = async (args: string[]) => {
      await yieldToEventLoop();
      return runArch(args);
    };
    expect(await authoringDigest(cmd, run)).toBe(baseline);
    if (cmd === "repair") {
      // Same helper, run against dist/cli.js built from git archive 0b9737b6b.
      expect(await withTmpDir((dir) => repairWriteDigest(dir, run))).toBe(
        // Updated window-width note changes sheet-notes repaired file bytes (was 234805f1).
        // RM9.347: both bedroom windows moved (was 00a7d297).
        // RM9.658: repair writes the new courtyard-house and library zone comments (was 533626d5).
        // RM9.880: the comment that opens examples/garden-loft.arch corrected at the same length, and this digest reads the source text; its SVG, describe() and lint() are byte-identical (was 24682a7f).
        // RM9.936 (RM-D487, was fbaf54a2): hillside-villa's garage is 200 mm short of two bays and says `expect`.
        // RM9.949 (was 9c801ef1): a sliding door is read by its one moving panel, or the example door changed.
        // RM9.1103: hexagon-pavilion and showcase/garden-cottage write `slide right` (was 77eb29aa).
        "26d131c4e973629969ef166b7e6da37c8733d27384a96676d7a4a52e1f6b304f", // RM9.609: hexagon-pavilion's east and west partitions run into the drum (was 868f2ae6). RM9.542 and RM1.5b: the sources of classroom-block (its first pupil pan 25 mm along) and hillside-villa (its garage door `at 2800`, was 2750, the same place) (was 0d4811ea). RM9.516 and RM9.138 merged: both correct example comments and this digest reads the source text of all of them; undo either and the other's value comes back (was 7855f27a with RM9.138 alone, c48c68fa with RM9.516 alone). RM9.138: garden-house and kit-of-parts comments on the derived rail corrected at the same length, and this digest reads the source text (was 3fa0a50b). RM9.438: seven example sources edited (was 31fbbde3). RM9.211 (was 525618bb): studio's header comment corrected, the repaired file echoes it (comment only; owner approved the re-pin, 2026-12-18); RM9.133: balcony rail written out on its three free sides, none along the door (was 7419d26d); RM-D228, RM9.124 (4) B (was 5fe197cf): the example declares `paper A4 landscape` (was f4bbb6bb): the example's comment lines cut
      );
    }
  },
  180_000,
);
