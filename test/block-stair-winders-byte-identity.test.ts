/**
 * Winders on a block stair: the byte-identity law.
 *
 * A block stair that writes no `winders` resolves, draws, describes and lints exactly as before the
 * clause existed. The clause runs through the paths every block stair takes: the landing records
 * (resolve, `place` frames, `describe()`), the glyph's landing loop, `drawCost` and the goings
 * `W_STAIR_TOO_STEEP` and `clearances` take off the flights. `block-stair-byte-identity` excludes
 * block stairs by name, so it pins none of this; these rows do.
 *
 * Each digest is {@link allStoreysDigestWithDiagnostics} (every storey's SVG, `describe()`,
 * `lint()` and `compile().diagnostics`), **measured against `src/` at `5593484d`** (`main`
 * before the clause), that tree extracted by `git archive`, handed to this suite's own digest body
 * (`test/helpers/byte-identity-digest.ts`) and to these very rows (`test/helpers/block-stair-winders-law.ts`), never a
 * rebuilt working tree. The rows: `examples/turning-stair.arch`; every `BLOCK_STAIRS` fixture,
 * `dir up` and `dir down`, without and with `height 2750`; and the quarter-turn drawn in a
 * `component` and placed once `mirror x` and once `rotate 90`. None writes `winders`; none moved.
 *
 * The sweep was proved able to fail before it was trusted, on the measured tree: with
 * `stairTooSteep` planted to take no going off for a landing, the three height-authored
 * quarter-turn rows went red (the others pass the steepness check either way); with the landing
 * outline planted out of the glyph, all 23 did.
 *
 * A digest here moving is a finding to explain before it is a diff to re-measure.
 */

// Room labels now use net area. Restoring the previous stamps and sheet note recovers the preceding drawing pins.
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe as suite, expect, it } from "vitest";
import { compile, describe as describePlan, lint } from "../src/index.js";
import { type CompilerApi, allStoreysDigestWithDiagnostics } from "./helpers/byte-identity-digest.js";
import { winderLawRows } from "./helpers/block-stair-winders-law.js";
import { WHOLE } from "./corpus-digests/whole.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const API: CompilerApi = { compile, describe: describePlan, lint };

/** Measured at `5593484d` (see the header): `[digest, row]`. */
const BASELINE: [string, string][] = WHOLE.digestFirst([
  "examples/turning-stair.arch",
  "quarter-turn dir up, no height",
  "quarter-turn dir up, height 2750",
  "quarter-turn dir down, no height",
  "quarter-turn dir down, height 2750",
  "half-turn dir up, no height",
  "half-turn dir up, height 2750",
  "half-turn dir down, no height",
  "half-turn dir down, height 2750",
  "in-line dir up, no height",
  "in-line dir up, height 2750",
  "in-line dir down, no height",
  "in-line dir down, height 2750",
  "short-axis dir up, no height",
  "short-axis dir up, height 2750",
  "short-axis dir down, no height",
  "short-axis dir down, height 2750",
  "three flights dir up, no height",
  "three flights dir up, height 2750",
  "three flights dir down, no height",
  "three flights dir down, height 2750",
  "quarter-turn placed mirror x",
  "quarter-turn placed rotate 90",
]);

const ROWS = new Map(winderLawRows(ROOT));

suite("winders — the byte-identity law", () => {
  it("the table and the rows are the same set", () => {
    expect(BASELINE.map(([, name]) => name)).toEqual([...ROWS.keys()]);
  });

  it.each(BASELINE.map(([digest, name]) => [name, digest]))(
    "%s: the payload measured before the clause existed",
    (name, digest) => {
      const src = ROWS.get(name)!;
      expect(/\bwinders\b/.test(src)).toBe(false);
      expect(src).toMatch(/stair[^\n]*\{/);
      expect(allStoreysDigestWithDiagnostics(API, src)).toBe(digest);
    },
    30_000,
  );
});
