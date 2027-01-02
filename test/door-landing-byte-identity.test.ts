/**
 * `door … on <stair>.landing [<n>]` (card RM9.478, issue #2261): the byte-identity law. A plan whose
 * doors write no such clause renders, describes, lints and diagnoses exactly as before it existed.
 *
 * The digests are {@link allStoreysDigestWithDiagnostics} (every storey's SVG, `describe()` and
 * `lint()`, plus `compile().diagnostics`), measured against `src/` at `df699425b` (`main` without the
 * clause) with that tree extracted by `git archive` and this suite's own digest body and rows run
 * against it. The file rows are the shipped examples that draw a stair beside their doors; the inline rows
 * are what the clause's words could be taken for: a component and a binding called `on` or `landing`
 * after a door, and a door placed `on` its wall beside a turning stair.
 *
 * A digest here moving is a finding to explain before it is a diff to re-measure.
 */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe as suite, expect, it } from "vitest";
import { compile, describe as describePlan, lint } from "../src/index.js";
import { allStoreysDigestWithDiagnostics, type CompilerApi } from "./helpers/byte-identity-digest.js";
import { DOOR_LANDING_INLINE } from "./tables/door-landing-plans.js";
import { WHOLE } from "./corpus-digests/whole.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const API: CompilerApi = { compile, describe: describePlan, lint };

/** Digest first, as in `test/stair-rail-byte-identity.test.ts`. */
const BASELINE: [digest: string, row: string][] = WHOLE.digestFirst([
  "examples/garden-house.arch",
  "examples/hillside-villa.arch",
  "examples/library.arch",
  "examples/showcase/ferry-terminal.arch",
  "examples/showcase/library-pavilion.arch",
  "examples/showcase/riverside-house.arch",
  "examples/showcase/row-houses.arch",
  "examples/townhouse.arch",
  "examples/turning-stair.arch",
  "examples/two-storey.arch",
  ["component on after a door", "55527fbbf22a6cb16145ee00c347c02202c098c4d60b91f3ca3609b76e7d1506"],
  ["bindings on and landing after a door", "a63ec8c5626fb385461943c575d2408bfabe924bf11a17424919b75de2435fcb"],
  // RM9.755. The walk cannot jump the landing. (was 6a21f476963b16b9b9dd161ff40ebbac45297c66f1d7ae31296a129c3e612821)
  // RM9.777. The stair shuts the door from outside: the hall is blocked, and the warning names the stair. (was c7db2b2bc3fd274c183574a34b7dc0f2c03c1d070ac3517da547f22f72d5d685)
  ["door beside a turning stair", "1ebf04da280c4d88f39fcc330bb03c2c3358118a6617d9121d480044ae72a543"], // RM9.949 (was 033b9da8): a sliding door is read by its one moving panel, or the example door changed
]);

suite("`door … on <stair>.landing`: the byte-identity law", () => {
  it.each(BASELINE)(
    "%s %s",
    (digest, row) => {
      const src = DOOR_LANDING_INLINE[row] ?? readFileSync(join(ROOT, row), "utf8");
      expect(/\bdoor\b[^\n]*\son\s+[\w.]+\.landing\b/.test(src)).toBe(false);
      expect(allStoreysDigestWithDiagnostics(API, src)).toBe(digest);
    },
    30_000,
  );

  it("pins every inline row", () => {
    const rows = new Set(BASELINE.map(([, row]) => row));
    expect(Object.keys(DOOR_LANDING_INLINE).filter((k) => !rows.has(k))).toEqual([]);
  });
});
