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

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const API: CompilerApi = { compile, describe: describePlan, lint };

/** Digest first, as in `test/stair-rail-byte-identity.test.ts`. */
const BASELINE: [digest: string, row: string][] = [
  ["d2e64d738d6b768b9ffe27dd4ae6546ee1753bc4d97cac71137541683c00f68c", "examples/garden-house.arch"],
  ["96602d892eb43b05ede4aae195ed151e02c53d60a301d1f572d64884157ac6c4", "examples/hillside-villa.arch"],
  ["d14896a61e680552837bd3f818930faf57fbe462dd8eef32cb6c68cad0e2e5e4", "examples/library.arch"],
  ["f78b325e4dbb6a96c5955b086686be42d7dd92accd7799c4623b4b69c937555b", "examples/showcase/ferry-terminal.arch"], // RM9.516: a default sill is marked `sill_default` (was 7d660985)
  ["5b1d2ad0761ec492ebc628eadb62dfac9034ddd9f8f681d298e78495ca1ae207", "examples/showcase/library-pavilion.arch"], // RM9.516: a default sill is marked `sill_default` (was fea2963c)
  ["8568f6eb92a2517dcc15900586d4189195a14fe66f61935a6136ec1b8cfd2417", "examples/showcase/riverside-house.arch"], // RM9.516: a default sill is marked `sill_default` (was 662f3280)
  ["5f2ba23ba3c94daf23d7062d6b08f67cf69a3439059980654d6d9dd60d48b192", "examples/showcase/row-houses.arch"], // RM9.516: a default sill is marked `sill_default` (was 6d6e8c88). RM1.3e: the garden doors of h2, h3 and h4 open onto fenced-in patios, so are no entrances (was 16d6229c).
  ["ce645eaa1baafe8d6b58d8e8c50ac5d2b6ea372462316deb40a731056ab4f453", "examples/townhouse.arch"],
  ["00bd01aeb6e80a8503aa6a592cbda9ea530b044b7b9fd49a05d444e8a7dff80c", "examples/turning-stair.arch"], // RM9.516: a default sill is marked `sill_default` (was 96bc8c1a)
  ["02be4d1f4d1ac70eaca541abdeaedf2d5320d1fd085e7fa73e48f9706810898a", "examples/two-storey.arch"], // RM9.516: a default sill is marked `sill_default` (was e40b0696)
  ["55527fbbf22a6cb16145ee00c347c02202c098c4d60b91f3ca3609b76e7d1506", "component on after a door"],
  ["a63ec8c5626fb385461943c575d2408bfabe924bf11a17424919b75de2435fcb", "bindings on and landing after a door"],
  ["6a21f476963b16b9b9dd161ff40ebbac45297c66f1d7ae31296a129c3e612821", "door beside a turning stair"],
];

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
