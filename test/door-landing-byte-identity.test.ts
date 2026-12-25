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
  ["7d6609852a31ab5814328cdfdc8dab1af162d50e6e0dd4396695ae6f1c8bb756", "examples/showcase/ferry-terminal.arch"],
  ["fea2963c3ded2b7ab068626ecc150591d444a7eec93fd1f2e1b651baf04fcad7", "examples/showcase/library-pavilion.arch"],
  ["662f32808d4200ddbb586ef41000f848ac6f3cb9bd060b765cd10ba4d70757cd", "examples/showcase/riverside-house.arch"],
  ["6d6e8c88416ff75f146421f2038a756892bc39b0ce6e06ebb8a511a144b6d94e", "examples/showcase/row-houses.arch"], // RM1.3e: the garden doors of h2, h3 and h4 open onto fenced-in patios, so are no entrances (was 16d6229c).
  ["ce645eaa1baafe8d6b58d8e8c50ac5d2b6ea372462316deb40a731056ab4f453", "examples/townhouse.arch"],
  ["96bc8c1a796d342ba4815ffec3efe494ac9bef300ccfa4f80a2815d994ebe4af", "examples/turning-stair.arch"],
  ["e40b0696d564fc6aa1fc48b53487922cd635cabcebdb1fd1e40b6c59edf50644", "examples/two-storey.arch"],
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
