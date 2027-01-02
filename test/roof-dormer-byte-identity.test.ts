/**
 * Wall dormers (`roof … ridge x|y … dormer <side> <from> <to> eaves <mm> pitch <deg> [ceiling <mm>]`, card
 * RM9.430): the byte-identity law.
 *
 * A plan that writes no `dormer` parses, resolves, draws, describes and lints exactly as before the form existed.
 * The rows are every top-level example and `test/tables/roof-dormer-plans.ts`.
 *
 * Each digest is {@link liningDigest} (every storey's SVG, `describe()`, `lint()`, `compile().diagnostics`, then
 * every storey's resolved roofs, their planes included), **measured against `src/` at `c8ec4d2`** (`main` before the
 * form), that tree's compiler handed that very digest body and these very rows (`test/helpers/roof-dormer-law.ts`).
 * No row moved.
 *
 * A digest here moving is a finding to explain before it is a diff to re-measure.
 */

import { withoutExpect } from "./helpers/without-expect.js";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe as suite, expect, it } from "vitest";
import { compile, describe as describePlan, lint, resolvePlan } from "../src/index.js";
import { makeNodeWorld } from "../src/cli/io.js";
import { parse } from "../src/parser.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { type LiningApi, liningDigest } from "./helpers/roof-lining-law.js";
import { roofDormerLawRows } from "./helpers/roof-dormer-law.js";
import { LINING } from "./corpus-digests/lining.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const API: LiningApi = { compile, describe: describePlan, lint, resolvePlan };

/** Measured at `c8ec4d2` (see the header): `[digest, row]`. */
const BASELINE: [string, string][] = LINING.digestFirst([
  "examples/accessible.arch",
  "examples/aquarium.arch",
  "examples/attached.arch",
  "examples/bungalow.arch",
  "examples/classroom-block.arch",
  "examples/clinic.arch",
  "examples/corner-cafe.arch",
  "examples/courtyard-family.arch",
  "examples/courtyard-house.arch",
  "examples/furnished-flat.arch",
  "examples/gallery-l.arch",
  "examples/garden-house.arch",
  "examples/garden-loft.arch",
  "examples/hexagon-pavilion.arch",
  "examples/hillside-villa.arch",
  "examples/imports.arch",
  "examples/knob-flat.arch",
  "examples/laneway-house.arch",
  "examples/library.arch",
  "examples/materials.arch",
  "examples/museum-wing.arch",
  "examples/museum-wings.arch",
  "examples/museum.arch",
  "examples/one-room.arch",
  "examples/parametric.arch",
  "examples/practice-office.arch",
  "examples/relational.arch",
  "examples/remodel.arch",
  "examples/sheet-notes.arch",
  "examples/studio.arch",
  "examples/terrace-row.arch",
  "examples/themed.arch",
  "examples/tiny-house.arch",
  "examples/townhouse.arch",
  "examples/transit-hall.arch",
  "examples/turning-stair.arch",
  "examples/two-bed.arch",
  "examples/two-storey.arch",
  // RM1.5b: a printed negative half rounds away from zero (was 8118cf9a)
  // RM9.923 F2, the walk's cells stand in the middle of the plan (was 4f16e495).
  ["inline:gable", "60d3408bff37ad2081e13386398c5ee8b0fd286b1756ad29add85f7bf0a0dc93"],
  // RM1.5b: a printed negative half rounds away from zero (was 82e39d45)
  // RM9.923 F2, the walk's cells stand in the middle of the plan (was 0fd353b5).
  ["inline:gable-lined", "4c29d04a370ee7f7999d863543615e13d398f389981b7fa9ea9f9241df6153d9"],
  // RM1.5b: a printed negative half rounds away from zero (was 65005eb8)
  // RM9.923 F2, the walk's cells stand in the middle of the plan (was d215d7ac).
  ["inline:gable-collar", "77ab2958207fee270bf8189e75e50cf7187ded6d77e33b42b95dc8ce2e6f18f2"],
  // RM1.5b: a printed negative half rounds away from zero (was 44020f4b)
  // RM9.923 F2, the walk's cells stand in the middle of the plan (was 55a5033f).
  ["inline:gable-sides", "834bd73b91e5ff38ad5dc14825f88e7297c332f8adccaa2c9fb96575702c58b2"],
  // RM9.923 F2, the walk's cells stand in the middle of the plan (was eb0851c9).
  ["inline:gable-polygon-status", "254bd55fd7372ec0d46cc6ad7bc01fea13dcf5e2c19cf5f043ff3ea7ac77847f"],
  // RM1.5b: a printed negative half rounds away from zero (was 9452867e)
  // RM9.923 F2, the walk's cells stand in the middle of the plan (was 870af478).
  ["inline:mono", "5eb15972dc76f9df46b91ebfd699b27d90e6781d0fd0103ef98412b71208cc78"],
  // RM1.5b: a printed negative half rounds away from zero (was da064171)
  // RM9.923 F2, the walk's cells stand in the middle of the plan (was c0202d68).
  ["inline:edges", "37c5ebcf2cbac9dd39bb3969ba576bd22da64bfc7f198a5d7c7f0a7a891d0d6f"],
  // RM1.5b: a printed negative half rounds away from zero (was 305cdba3)
  // RM9.923 F2, the walk's cells stand in the middle of the plan (was 49219938).
  ["inline:gable-window", "76610cff25836d74f838b97e879fdbf8f227bcb576ae53b5a1e72da1c1ccaea7"],
  // RM1.5b: a printed negative half rounds away from zero (was ca3e624e)
  // RM9.718 (was e3f9cd5a). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 1d64ce14). W_HABITABLE_NO_WINDOW hint only.
  ["inline:wing", "abcf5ee58bf4ebd9470561782d5e9bb1c88bd770c2ce6af6218c8d1b258750e9"],
  // RM1.5b: a printed negative half rounds away from zero (was 3d5f7216)
  // RM9.923 F2, the walk's cells stand in the middle of the plan (was 2c091eda).
  ["inline:attic-above", "965f5493a6c5cbfa474a41fa25572a82c547d1aa02fc8a89aae07bf7d2ed533e"],
  // RM1.5b: a printed negative half rounds away from zero (was ef2103ea)
  // RM9.923 F2, the walk's cells stand in the middle of the plan (was 0f254046).
  ["inline:dormer-as-a-name", "4ef9ce5ac2f8a0373402d119a48760a210b981014c570c0cf522eda0f4019595"],
  // RM1.5b: a printed negative half rounds away from zero (was 80ea0fb3)
  // RM9.923 F2, the walk's cells stand in the middle of the plan (was b74d2c88).
  ["inline:dormer-reassigned-after-roof", "27d7e565fd70400cdb60c86cab7c42b680eb98f31fec770148aa21d6bd70b74b"],
  // RM1.5b: a printed negative half rounds away from zero (was 9bb4d318)
  // RM9.667: round deducted stamps once (was c385834d).
  // RM9.923 F2, the walk's cells stand in the middle of the plan (was e60131a2).
  ["inline:dormer-called-after-roof", "3d114954057f9e880b40982e3abfb806c8ad0bb26eef099e304c49e92748b1ef"],
  // AF12b (was e9166933, now 0dd3690b): `expect` can start a plan statement here. Removing it from `E_PARSE.expected` restores the old digest.
  ["inline:malformed-after-gable", "0dd3690b2197a1401135b798c8ba60d48fd55ef876fa4b14cd05c51cb5ec5139"],
  // AF12b (was c916fb08, now e013ad87): `expect` can start a plan statement here. Removing it from `E_PARSE.expected` restores the old digest.
  ["inline:malformed-after-side", "e013ad871d206d4da4c128bf0a1ca731e9738cabfbbb9d8cbd8956d8929c7cb3"],
]);

/** Does any roof of the plan, at any depth, write a `dormer`? */
function writesDormer(x: unknown): boolean {
  if (Array.isArray(x)) return x.some(writesDormer);
  if (typeof x !== "object" || x === null) return false;
  const o = x as Record<string, unknown>;
  return (o.kind === "roof" && o.dormers !== undefined) || Object.values(o).some(writesDormer);
}

const ROWS = new Map(roofDormerLawRows(ROOT).map((r) => [r.name, r]));

suite("wall dormers — the byte-identity law", () => {
  it.each([
    ["inline:malformed-after-gable", "e916693318a13128918ce9338bd26394309ad920968ebbb8d96be3798d00ad9b"],
    ["inline:malformed-after-side", "c916fb08f3467dbab72bf3fa1c02e20f30681c089b6df1c03a25d1e6bbe55af7"],
  ])("%s: restores the pre-expect digest", (name, was) => {
    const row = ROWS.get(name)!;
    const world = row.dir ? makeNodeWorld(row.dir) : undefined;
    expect(liningDigest(withoutExpect(API), row.src, world)).toBe(was);
  });

  it("the table and the rows are the same set", () => {
    expect(BASELINE.map(([, name]) => name)).toEqual([...ROWS.keys()]);
  });

  it.each(BASELINE.map(([digest, name]) => [name, digest]))(
    "%s: the payload measured before the form existed",
    (name, digest) => {
      const row = ROWS.get(name)!;
      expect(writesDormer(parse(row.src, BUILTIN_REGISTRY).plan?.body)).toBe(false);
      const world = row.dir ? makeNodeWorld(row.dir) : undefined;
      expect(liningDigest(API, row.src, world)).toBe(digest);
    },
    30_000,
  );
});
