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
  ["inline:gable", "4f16e495fcd9f483f4e6bc1e7d27d1962141d440b1fc264216930731e3257771"],
  // RM1.5b: a printed negative half rounds away from zero (was 82e39d45)
  ["inline:gable-lined", "0fd353b5878d7de0e38e9194719d9c405c41f327ddf32192653cf847ecf14496"],
  // RM1.5b: a printed negative half rounds away from zero (was 65005eb8)
  ["inline:gable-collar", "d215d7ac9be87a40177fd94f9a0e9f9aaa8d1077480d04ab38816590a1abc47d"],
  // RM1.5b: a printed negative half rounds away from zero (was 44020f4b)
  ["inline:gable-sides", "55a5033ff36c7b7694f55da214289655f4f94bd789e127b0b75cb444b6b47323"],
  ["inline:gable-polygon-status", "eb0851c9edf310a81d0affd68569a1c83b0db1b19f3ac8e9c0d83ea732a6280b"],
  // RM1.5b: a printed negative half rounds away from zero (was 9452867e)
  ["inline:mono", "870af4787092f96871151b93f42c0299c8310ad795ad5eff80530bd6dbbb0964"],
  // RM1.5b: a printed negative half rounds away from zero (was da064171)
  ["inline:edges", "c0202d68da982c78a94b2da705ca1ceeb0968c380a93287ed9b8161be32c6c45"],
  // RM1.5b: a printed negative half rounds away from zero (was 305cdba3)
  ["inline:gable-window", "492199383ef102495a0df21038f4ef1d96c6b22fb472bf3b515a4dc04cfa32b6"],
  // RM1.5b: a printed negative half rounds away from zero (was ca3e624e)
  // RM9.718 (was e3f9cd5a). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 1d64ce14). W_HABITABLE_NO_WINDOW hint only.
  ["inline:wing", "abcf5ee58bf4ebd9470561782d5e9bb1c88bd770c2ce6af6218c8d1b258750e9"],
  // RM1.5b: a printed negative half rounds away from zero (was 3d5f7216)
  ["inline:attic-above", "2c091edafca4cf0d452c45221306aa47bd90431df2e550a0c31b4d67b855b0ea"],
  // RM1.5b: a printed negative half rounds away from zero (was ef2103ea)
  ["inline:dormer-as-a-name", "0f254046f884524ae36f3ac977a31b55ee470deca30d8be1d229c41984562f61"],
  // RM1.5b: a printed negative half rounds away from zero (was 80ea0fb3)
  ["inline:dormer-reassigned-after-roof", "b74d2c88fb1e1b78bd8d7d8eba73fcb169c7700851d07175021b33f5b1bb74ba"],
  // RM1.5b: a printed negative half rounds away from zero (was 9bb4d318)
  // RM9.667: round deducted stamps once (was c385834d).
  ["inline:dormer-called-after-roof", "e60131a2ae04beab1d531e95c504726f1dd88d65522557d5ac020b0dde5c8ff8"],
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
