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
  ["inline:gable", "8118cf9a4259fd0ec8fdfb996b9d2399c42572a836397eef8f0a470d3c2109f7"],
  ["inline:gable-lined", "82e39d459d03629c03641de2293c040eb7135e14a9356c7df106cc623ef53381"],
  ["inline:gable-collar", "65005eb89a1558dcdbbc8a8634736cc18490586869f123a0b2c390ed742cd3a3"],
  ["inline:gable-sides", "44020f4b11b3bd0a2f065a239dcfa81459bb1e078f1b69fea67f791ad824d94f"],
  ["inline:gable-polygon-status", "eb0851c9edf310a81d0affd68569a1c83b0db1b19f3ac8e9c0d83ea732a6280b"],
  ["inline:mono", "9452867e737d4d3d09033a2fd2573967e94f379114b191f701b8745a2060825e"],
  ["inline:edges", "da06417114d1d14cc69612497aa921ba9e8e476245ebec0f80d37efe50a40eb9"],
  ["inline:gable-window", "305cdba3b5afd3055df639b5d4f6f2c20270f6eeb6b6c18833292187e9288383"],
  ["inline:wing", "ca3e624ee60abbd1f845d14f331a828e97dbb360cd9c96569d6a998efc40d6da"],
  ["inline:attic-above", "3d5f7216a3ce0a1af54c37c79818199cb1db7eeb0fb2d5487ab8ea01d4c07446"],
  ["inline:dormer-as-a-name", "ef2103ead25afa047a10f2754ebef4b9aea2506bf1e43bf2ca873669a0765f8e"],
  ["inline:dormer-reassigned-after-roof", "80ea0fb33cf1dd03bfeb386e580f4677f29c6199c0533be7b3400ffb37f83863"],
  ["inline:dormer-called-after-roof", "9bb4d318e2f9e7f93a724bae1d6d5568e39c8f440e50b4221f5cb8d3205abff8"],
  ["inline:malformed-after-gable", "e916693318a13128918ce9338bd26394309ad920968ebbb8d96be3798d00ad9b"],
  ["inline:malformed-after-side", "c916fb08f3467dbab72bf3fa1c02e20f30681c089b6df1c03a25d1e6bbe55af7"],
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
