/**
 * `room … floor_offset` (#2693): the byte-identity law. A plan that writes no `floor_offset`
 * renders, describes, lints and diagnoses exactly as before the clause existed.
 *
 * Digests of the shipped examples are the WHOLE table, measured on `main` before this clause.
 * Inline rows were measured the same way.
 */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe as suite, expect, it } from "vitest";
import { makeNodeWorld } from "../src/cli/io.js";
import { compile, describe as describePlan, lint } from "../src/index.js";
import { type CompilerApi, allStoreysDigestWithDiagnostics } from "./helpers/byte-identity-digest.js";
import { FLOOR_OFFSET_INLINE } from "./tables/floor-offset-plans.js";
import { WHOLE } from "./corpus-digests/whole.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const API: CompilerApi = { compile, describe: describePlan, lint };

const EXAMPLES = WHOLE.names.filter((n) => n.startsWith("examples/") && n.endsWith(".arch"));

const INLINE: [digest: string, name: string][] = [
  // Taken again with the clause merged (RM9.975): the integration base without it gives this value too.
  ["91b21a9bd89b127660b9f5c5099fe78945791b76654d92e0f55fd3beb4d59686", "every room form"],
  ["64c4ad1dd21b09927895ff0e557f4ad37f7bd241b677d299af9703f604814309", "a strip of rooms"],
  ["faf3d217fb1392adeb4f580109d71c3ccb6ac648e249c11c37bcae73515165cb", "id floor_offset"],
  ["74c8afbee76074da9ae8da0aa087ec1474adcb1b02b23c17c8125a173a32069f", "binding floor_offset"],
  ["79ce2644c2d5233817a5c766fb4fe15d1f61bb852b0c93226b8028a34b4727fe", "component floor_offset"],
  ["73fa405c4999366ba17cfae5260d8b5048128bd1731b3c897dfb57c7019c6f2b", "floor_offset on the next line"],
];

suite("`floor_offset`: the byte-identity law", () => {
  it.each(EXAMPLES)(
    "%s",
    (row) => {
      const file = join(ROOT, row);
      const src = readFileSync(file, "utf8");
      expect(src.includes("floor_offset")).toBe(false);
      const world = { world: makeNodeWorld(dirname(file)) };
      expect(allStoreysDigestWithDiagnostics(API, src, world)).toBe(WHOLE.of(row));
    },
    30_000,
  );

  it.each(INLINE)("inline %s", (digest, name) => {
    const src = FLOOR_OFFSET_INLINE[name]!;
    expect(/\bfloor_offset\s+-?\d/.test(src)).toBe(false);
    expect(allStoreysDigestWithDiagnostics(API, src)).toBe(digest);
  });

  it("pins every inline row", () => {
    expect(INLINE.map(([, n]) => n).sort()).toEqual(Object.keys(FLOOR_OFFSET_INLINE).sort());
  });
});
