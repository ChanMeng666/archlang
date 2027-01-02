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
  // Measured on 1.92.0, which has no clause; the row gained `from walls at` (was 91b21a9b).
  ["4f33bd974e9a25ce29ab33a9781f80891e007ba2f2f045c2ff30c1e8fdbb1667", "every room form"],
  ["64c4ad1dd21b09927895ff0e557f4ad37f7bd241b677d299af9703f604814309", "a strip of rooms"],
  ["faf3d217fb1392adeb4f580109d71c3ccb6ac648e249c11c37bcae73515165cb", "id floor_offset"],
  // 1.92.0 reworded the hint of a lint warning these two plans get (were 74c8afbe and 79ce2644).
  ["2fe7a3ac667621b561f5434d130502c8d885371852bba46c836b7c4d00a21e9e", "binding floor_offset"],
  ["3fb0090fa92b58eb08001e5061d510a8af493a0f94819cf9250c906fb1560a4f", "component floor_offset"],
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
