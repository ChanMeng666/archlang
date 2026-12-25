/**
 * `stair … rail` (card RM9.421, design `docs/plans/product-roadmap/design/stair-rail.md`): the
 * byte-identity law. A plan whose stairs write no `rail` renders, describes, lints and diagnoses
 * exactly as before the clause existed.
 *
 * The digests are {@link allStoreysDigestWithDiagnostics} (every storey's SVG, `describe()` and
 * `lint()`, plus `compile().diagnostics`), measured against `src/` at `5bcc1f72e` (`main` without the
 * clause) with that tree extracted by `git archive` and this suite's own digest body and rows run
 * against it. The file rows are every plan under `examples/` and `test/fixtures/` that draws a
 * stair; {@link INLINE} adds the words a stair's line may be followed by: a component and a binding
 * called `rail`, and the turning stair's brace.
 *
 * One thing does move, on purpose: where a stair's line is followed by a syntax error, the parser's
 * `expected` list now offers `rail` too, as it offers `width`. No row here holds such an error.
 *
 * RM9.367 (RM-D390) later moved the row marked below.
 *
 * A digest here moving is a finding to explain before it is a diff to re-measure.
 */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe as suite, expect, it } from "vitest";
import { compile, describe as describePlan, lint } from "../src/index.js";
import { type CompilerApi, allStoreysDigestWithDiagnostics } from "./helpers/byte-identity-digest.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const API: CompilerApi = { compile, describe: describePlan, lint };

const inline = (body: string): string =>
  `plan "R" {\n  wall id=s exterior thickness 200 { (0,0) (6000,0) (6000,5000) (0,5000) close }\n  room id=a at (0,0) size 6000x5000 label "Hall" uses hall\n  door id=d on s at 3000 width 900\n${body}\n}\n`;

const INLINE: Record<string, string> = {
  "component rail after a stair": inline(
    "  component rail(w) { column at (0,0) size w x w }\n  stair id=t at (2500,1500) size 700x1700 dir up width 700\n  rail(200)",
  ),
  "binding rail after a stair": inline(
    "  let rail = 3\n  stair id=t at (2500,1500) size 700x1700 dir up\n  rail = 200\n  column at (500,500) size rail x rail",
  ),
  "turning stair, brace after width": inline(
    "  stair id=u dir up width 900 {\n    flight at (3000,1900) size 900x2000\n    landing at (2000,1000) size 1900x900\n    flight at (2000,1900) size 900x2000\n  }",
  ),
  "void rail over a stair": inline(
    "  stair id=t at (2500,1500) size 700x1700 dir up\n  void at (500,500) size 900x2000 rail none",
  ),
};

/** Digest first: a row keyed by a path holding `access` reads as a credential to the secret scanner. */
const BASELINE: [digest: string, row: string][] = [
  ["d2e64d738d6b768b9ffe27dd4ae6546ee1753bc4d97cac71137541683c00f68c", "examples/garden-house.arch"],
  ["96602d892eb43b05ede4aae195ed151e02c53d60a301d1f572d64884157ac6c4", "examples/hillside-villa.arch"],
  ["d14896a61e680552837bd3f818930faf57fbe462dd8eef32cb6c68cad0e2e5e4", "examples/library.arch"], // RM9.367: remove duplicate R8000 and φ16000 (was 505c9984)
  ["7d6609852a31ab5814328cdfdc8dab1af162d50e6e0dd4396695ae6f1c8bb756", "examples/showcase/ferry-terminal.arch"],
  ["fea2963c3ded2b7ab068626ecc150591d444a7eec93fd1f2e1b651baf04fcad7", "examples/showcase/library-pavilion.arch"],
  ["662f32808d4200ddbb586ef41000f848ac6f3cb9bd060b765cd10ba4d70757cd", "examples/showcase/riverside-house.arch"],
  ["6d6e8c88416ff75f146421f2038a756892bc39b0ce6e06ebb8a511a144b6d94e", "examples/showcase/row-houses.arch"], // RM1.3e: the garden doors of h2, h3 and h4 open onto fenced-in patios, so are no entrances (was 16d6229c).
  ["ce645eaa1baafe8d6b58d8e8c50ac5d2b6ea372462316deb40a731056ab4f453", "examples/townhouse.arch"],
  ["96bc8c1a796d342ba4815ffec3efe494ac9bef300ccfa4f80a2815d994ebe4af", "examples/turning-stair.arch"],
  ["e40b0696d564fc6aa1fc48b53487922cd635cabcebdb1fd1e40b6c59edf50644", "examples/two-storey.arch"], // RM9.438: example source edited (was 626ffd42)
  ["f62dd4525ab22f1bfd83d854b8ff8de590509c6ea03df85466269091e29fe07e", "test/fixtures/sheet-text/sheet-text.arch"], // RM1.5b: a printed negative half rounds away from zero (was 31fdd59a)
  ["3302ed7123b0bd6d87fbc8b4bafe2c75f84bc0a0483dbd7bb9514141fa6d5cac", "test/fixtures/storeys-eaves-overflow.arch"], // RM9.438: lint gains W_FURN_CLEARANCE (was 9cf9db2b)
  ["21c4b504af358718519aea5578a13c3a441ea218c01732f688c8cafff5059d1c", "test/fixtures/zones-levels.arch"],
  ["770267995cacebf1ced9c8cfdca7f932910b2ec388074556d0ad3a7d910f250c", "component rail after a stair"],
  ["aa0bea6e87639d8e0f684deaca9892fd5b8d60b18da42f29a2360f8766d3350a", "binding rail after a stair"],
  ["d571af65628f4a88c7c3f998556142b1bf50194698f080c0abbb1826707bda57", "turning stair, brace after width"],
  ["4120f5d427ba0df79bf1110ab0477e126e0181f4d740ad11b3b6206ac1551558", "void rail over a stair"],
];

suite("`stair … rail` — the byte-identity law", () => {
  it.each(BASELINE)(
    "%s %s",
    (digest, row) => {
      const src = INLINE[row] ?? readFileSync(join(ROOT, row), "utf8");
      expect(/\bstair\b[^\n]*\srail\s/.test(src)).toBe(false);
      expect(allStoreysDigestWithDiagnostics(API, src)).toBe(digest);
    },
    30_000,
  );

  it("pins every inline row", () => {
    const rows = new Set(BASELINE.map(([, row]) => row));
    expect(Object.keys(INLINE).filter((k) => !rows.has(k))).toEqual([]);
  });
});
