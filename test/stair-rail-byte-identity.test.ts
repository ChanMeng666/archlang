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
  ["f78b325e4dbb6a96c5955b086686be42d7dd92accd7799c4623b4b69c937555b", "examples/showcase/ferry-terminal.arch"], // RM9.516: a default sill is marked `sill_default` (was 7d660985)
  ["5b1d2ad0761ec492ebc628eadb62dfac9034ddd9f8f681d298e78495ca1ae207", "examples/showcase/library-pavilion.arch"], // RM9.516: a default sill is marked `sill_default` (was fea2963c)
  ["8568f6eb92a2517dcc15900586d4189195a14fe66f61935a6136ec1b8cfd2417", "examples/showcase/riverside-house.arch"], // RM9.516: a default sill is marked `sill_default` (was 662f3280)
  ["5f2ba23ba3c94daf23d7062d6b08f67cf69a3439059980654d6d9dd60d48b192", "examples/showcase/row-houses.arch"], // RM9.516: a default sill is marked `sill_default` (was 6d6e8c88). RM1.3e: the garden doors of h2, h3 and h4 open onto fenced-in patios, so are no entrances (was 16d6229c).
  ["ce645eaa1baafe8d6b58d8e8c50ac5d2b6ea372462316deb40a731056ab4f453", "examples/townhouse.arch"],
  ["00bd01aeb6e80a8503aa6a592cbda9ea530b044b7b9fd49a05d444e8a7dff80c", "examples/turning-stair.arch"], // RM9.516: a default sill is marked `sill_default` (was 96bc8c1a)
  ["02be4d1f4d1ac70eaca541abdeaedf2d5320d1fd085e7fa73e48f9706810898a", "examples/two-storey.arch"], // RM9.516: a default sill is marked `sill_default` (was e40b0696). RM9.438: example source edited (was 626ffd42)
  ["f62dd4525ab22f1bfd83d854b8ff8de590509c6ea03df85466269091e29fe07e", "test/fixtures/sheet-text/sheet-text.arch"], // RM1.5b: a printed negative half rounds away from zero (was 31fdd59a)
  ["69b622b36dbb5221eaa58ddf67a7cdd39fb96916c75720aa4fcb4ed281bc68c2", "test/fixtures/storeys-eaves-overflow.arch"], // RM1.5b: a printed negative half rounds away from zero; RM9.516: a default sill is marked `sill_default`; RM9.551: lint hints name a change that was tried (was 3302ed71). RM9.438: lint gains W_FURN_CLEARANCE (was 9cf9db2b)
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
