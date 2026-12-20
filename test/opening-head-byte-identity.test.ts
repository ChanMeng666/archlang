/**
 * An opening's head against the roof slopes over it (card RM9.76; `src/lint/rules/opening-head.ts`): the
 * byte-identity law.
 *
 * A plan whose roofs declare no plane draws, describes, lints and reports coverage exactly as before the rule
 * existed, and so does its `compile().diagnostics`, whatever heads it writes: the resolver now keeps each
 * written head beside the clamped one, and nothing but this rule reads it. The rows are every top-level example
 * and the inline plans of `test/helpers/opening-head-law.ts`: written heads on a door, a window and a cased
 * opening, alone and under a bare roof outline of either spelling, one the host wall clamps (an error, its
 * message and fix included), two refused, one on turned and mirrored instances, and on two storeys.
 *
 * Each digest is {@link openingHeadDigest} (every storey's SVG, `describe()`, `lint()`,
 * `compile().diagnostics`, then the lint coverage report), **measured against `src/` at `9d2df988e`** (`main`
 * before the rule), that tree's compiler handed this suite's own digest body and these very rows.
 *
 * Proved able to fail: with the rule's first line (a storey that declares no plane is not read) taken out, six
 * rows went red, `examples/two-storey.arch` and the five inline rows that resolve.
 *
 * A digest here moving is a finding to explain before it is a diff to re-measure.
 */

import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe as suite, expect, it } from "vitest";
import { makeNodeWorld } from "../src/cli/io.js";
import { compile, describe as describePlan, lint, lintWithCoverage, type RRoof, resolvePlan } from "../src/index.js";
import { type OpeningHeadApi, openingHeadDigest, openingHeadLawRows } from "./helpers/opening-head-law.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const API: OpeningHeadApi = { compile, describe: describePlan, lint, lintWithCoverage };

/** Measured at `9d2df988e` (see the header): `[digest, row]`. */
const BASELINE: [string, string][] = [
  ["4a512ebc5602df4bd5b9cffe28773ee25f717a6890c48eeff03bc50253901dc7", "examples/accessible.arch"],
  ["f36ff9bdbb47f65746de6f67ba3487b6d267d18ffc9f977eb3b52166238cec8b", "examples/aquarium.arch"],
  ["db426e6de225b6e3f598dd143a298ae6c849f9f2170f48bc49912097ac2de144", "examples/attached.arch"],
  // RM9.299: fridge redrawn (was 46d1fc31)
  ["d7d3c346e473fae910a4fa9a10ad2c4b9e83b87d3eee8f7039f464f1e7f894d3", "examples/bungalow.arch"],
  ["4dd6f6f6e68ec10aadd48e848e416c0b9ed93e3a4d64794d6e3d04d944a3ed46", "examples/classroom-block.arch"],
  ["06d99f2d9c022d1e3eceb8f6c5e47ed2c1e6e8b73fd68f6b1fa9130af9c1b49f", "examples/clinic.arch"],
  // RM9.299: fridge redrawn (was 168679f2)
  ["1f871a4878f1f74edd17f5995d61cd02ee8e8cf388a2165efc28bb8e0c2836ec", "examples/corner-cafe.arch"],
  ["4e1b607b07afad53a12967545376091e3545fcbbcf870c6d64843a4470fb7990", "examples/courtyard-family.arch"], // RM9.299: fridge redrawn (was a1daf51f)
  // RM9.299: fridge redrawn (was 9ee03ea8)
  ["c7872bde5a2b36161803eae0cc616cae54e1ee1cd099e5401f796abba0ed25c1", "examples/courtyard-house.arch"],
  ["4b81b51c4a4e0745ad0f36672332e8bd2de0ce75b661d27c2944de133816fabb", "examples/furnished-flat.arch"], // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 52341b91)
  ["aca4fcceef9b48e09353afbb22f63b9e379d617d9e9f1bfe2f55d8a134ab71d1", "examples/gallery-l.arch"],
  ["bcdcf21d6ee4bebdfe0e1bc88797b1fac04deef3b1b071d584e370b4e940e1a7", "examples/garden-house.arch"], // RM9.299: dryer, fridge redrawn (was 95ea8100)
  // RM9.299: fridge redrawn (was 98c317c3)
  ["09c8f782af08700a0465b7146a7e8b9de95b330b2ee80275f29409803ed85d27", "examples/garden-loft.arch"],
  ["43607b69a6035a22da403016dfe3e4e3e4e406e91d334ed223a96c75651ea0d9", "examples/hexagon-pavilion.arch"],
  // RM9.299: dishwasher, dryer, fridge redrawn (was e1f15f29)
  ["7fa6dddecdeda3a6208020435bcccdc5fc58a93bad2eda4231cfd0b920486320", "examples/hillside-villa.arch"],
  ["0fec015f7527bfe4366243eb66712399c6253f90f258689dfe24e85fbaf04ceb", "examples/imports.arch"],
  ["8c80c7447ca6d1c830b2367978c994c589465a5457fb4155e8f397b4df0e0478", "examples/knob-flat.arch"],
  // RM9.299: fridge redrawn (was ed4ae8f2)
  ["d65b6ab60ece2842cbbd50759b25ef8057256af3fe2c5d38b76d55eb9dc902ee", "examples/laneway-house.arch"],
  // RM9.299: fridge redrawn (was 53fa1c79)
  ["2c11f623584fccd813e4e11fbfeaef1d022814919d226ae24a11bf256aa2748c", "examples/library.arch"],
  ["1554bde812a46458e0f30eb9bb3543b707ace56b3da50538f7dab8e21a0e0fd4", "examples/materials.arch"],
  ["fdaadb056c44dc78a04c1d722e90c3454e236d5581e0556116a64a585f92578f", "examples/museum-wing.arch"],
  ["1d221884da2abe21068109e8f1aa4c587086860c4f6777520a70a154a6ec7fba", "examples/museum-wings.arch"],
  ["67822294f7e7a0f1178f525800b7fedf13acb192a75b3bc2daaeedb753640aeb", "examples/museum.arch"],
  ["9fa0a69ffa5b9b940f04d99fab5dcfff72af45a53116b9c8f97549f19a7ecc86", "examples/one-room.arch"],
  ["637585bb9685299bd45990862c4af5eb8d6e41a0a9fc9a967f3bece6dbfa3b9e", "examples/parametric.arch"],
  // RM9.299: fridge redrawn (was 68de243b)
  ["defbdfdc7ad9f2b33a43a00bd76db6558d730c9d8f7a9f0f34dff3083ef03d59", "examples/practice-office.arch"],
  // RM9.299: fridge redrawn (was 5e02ae1e)
  ["7b3ee5de15c0aaa1184e0165b5cda83622cc82401f08eb3f362a37d38b910d7b", "examples/relational.arch"],
  // RM9.299: fridge redrawn (was c8361ca3)
  ["374c4c8fb07c054fb98dd36804692b01db2a743d89bb37d939d8a5d40bffd1c4", "examples/remodel.arch"],
  ["524712128864f57e757eb22a4da13a97cd5933c660e51f973e715a40a4d2a19d", "examples/sheet-notes.arch"],
  // RM9.299: fridge redrawn (was d1a372b6)
  ["b40f19d0dbe88b1615a5ae2c967e1f5bc4831b927a30cebe27f8c1a2f97ca538", "examples/studio.arch"],
  // RM9.299: fridge redrawn (was 9d92daa8)
  ["0b9018f0f18c9f0be4d89b491b6ab00b1df41265401e16a05c49d090a49e0120", "examples/terrace-row.arch"],
  ["80728759bccb1f2ca7066080cbf1c57b3aebd30e69410351e2df40e582d1609a", "examples/themed.arch"],
  // RM9.299: fridge redrawn (was 0accdf67)
  ["8e5a5c0c709d0f153010e90e83ef6985b6060bbba1a42154fbe7f8207599672a", "examples/tiny-house.arch"],
  // RM9.299: fridge redrawn (was 8f91b7a5)
  ["280054ea187a215fc02f58adb8e31ba8bbdc28873871dc49b34f651df9034664", "examples/townhouse.arch"],
  ["2db4b6089eae0182b5ec66642585d58dd41e04baf5c001e1bf392e609bcfdd1e", "examples/transit-hall.arch"],
  ["0deabf139c1e5e63e8b45a5885f56e3aceb04a749df5a6ada9f4fb28fd83d41f", "examples/turning-stair.arch"],
  // RM9.299: fridge redrawn (was 0d5f0f8c)
  ["1d0d4bb0a2da22773f04232f1d6252760312bce9c9b593c4a1c4e743af3a9da4", "examples/two-bed.arch"],
  // RM9.299: fridge redrawn (was c8b6167e)
  ["97c37ca0c1bf09a6d5cd6faf6aec3b282c2acffbd189931bbd2d350f6583293a", "examples/two-storey.arch"],
  ["4eec2c5562174238d7a2fcaba587a7d9adaeadceadccfbdd7f05a2e0e06ab8af", "inline:written-heads"],
  ["940d925248ccef0a291245bbcf07d6befe1734848cc8b968dcfc5898ca37e41c", "inline:written-heads-bare-overhang"],
  ["5aa6ab767fa8004207893c01ea0777dd4849c2b2df71a6a354f6739490f03820", "inline:written-heads-bare-polygon"],
  ["06ef00f4393d61ab545f2442e0a204718261ba7ce72c53f20f6906eb2244b4e6", "inline:head-above-wall"],
  ["2119572bfd9397ea2411ee9c2c005b08cd86d40b32be7afddc57c41497ec52b0", "inline:head-refused"],
  ["9363caa1fe6d727fddfc2d8e1b97883f393b5fb5c842225a26a566337be98fe2", "inline:head-on-placed-instance"],
  ["6bcfce22d3f69a1e72337db4590aa6cf8b5349a198a7444e9d0724f82ca62b4b", "inline:heads-on-two-storeys"],
];

const ROWS = new Map(openingHeadLawRows(ROOT).map((r) => [r.name, r]));

suite("opening heads under no declared slope: the byte-identity law", () => {
  it("the table and the rows are the same set", () => {
    expect(BASELINE.map(([, name]) => name)).toEqual([...ROWS.keys()]);
  });

  it.each(BASELINE.map(([digest, name]) => [name, digest]))(
    "%s: the payload measured before the rule existed",
    (name, digest) => {
      const row = ROWS.get(name)!;
      const world = row.dir ? makeNodeWorld(row.dir) : undefined;
      // The law is about plans with no slope: a row that gains one belongs in the rule's own test.
      const { ir, levels } = resolvePlan(row.src, world ? { world } : {});
      const storeys = levels.length > 0 ? levels.map((l) => l.ir) : ir ? [ir] : [];
      const planes = storeys.flatMap((s) => s.elements.filter((e) => e.kind === "roof" && (e as RRoof).surfaces));
      expect(planes).toEqual([]);
      expect(openingHeadDigest(API, row.src, world)).toBe(digest);
    },
    30_000,
  );
});
