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
import { WHOLE } from "./corpus-digests/whole.js";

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
  "test/fixtures/sheet-text/sheet-text.arch",
  "test/fixtures/storeys-eaves-overflow.arch",
  "test/fixtures/zones-levels.arch",
  ["component rail after a stair", "770267995cacebf1ced9c8cfdca7f932910b2ec388074556d0ad3a7d910f250c"],
  ["binding rail after a stair", "aa0bea6e87639d8e0f684deaca9892fd5b8d60b18da42f29a2360f8766d3350a"],
  // RM-D488: `detourRatio` counts from the door's inner wall face (was d571af65).
  ["turning stair, brace after width", "12a9e68a6849d7b7695db0d71e1ecd97a7bcbb5a28b575a1ec2ed6c7661639eb"],
  ["void rail over a stair", "4120f5d427ba0df79bf1110ab0477e126e0181f4d740ad11b3b6206ac1551558"],
]);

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
