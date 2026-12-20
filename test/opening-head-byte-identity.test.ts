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
  ["46d1fc3181380b0d86051e117c2ec9e89e29fc5682e2d113db2d8704015c3fb1", "examples/bungalow.arch"],
  ["4dd6f6f6e68ec10aadd48e848e416c0b9ed93e3a4d64794d6e3d04d944a3ed46", "examples/classroom-block.arch"],
  ["06d99f2d9c022d1e3eceb8f6c5e47ed2c1e6e8b73fd68f6b1fa9130af9c1b49f", "examples/clinic.arch"],
  ["168679f2d4dbce2e671c8d3cdfe59682a9d8810167fc5720a7c5723d0e2c1175", "examples/corner-cafe.arch"],
  ["a1daf51f7cd8f759e8eab3cffe67ba9ee41d0c9b16c442be05d5585f4cec37b1", "examples/courtyard-family.arch"], // RM9.299: bunk_bed and crib redrawn (was 555ef9c4)
  ["9ee03ea8c4588634b4fb67c980ace0ae88d25f94f754348b26b75fc32e686db6", "examples/courtyard-house.arch"],
  ["52341b91e1fd027e9922b0811e087afc0c15c84299c4ef9e5a978eac8af26af3", "examples/furnished-flat.arch"], // RM9.299: vanity redrawn (was d17b1f9e); RM9.299: the bidet redrawn (was ddabda9a)
  ["aca4fcceef9b48e09353afbb22f63b9e379d617d9e9f1bfe2f55d8a134ab71d1", "examples/gallery-l.arch"],
  ["95ea81003d43dc6fa243e2233929370c62be8d52af6edc438d23450ff637d369", "examples/garden-house.arch"], // RM9.299: the bicycle redrawn (was abca859e)
  ["98c317c31ff59af9f0eb222cbad6174a1cc4536ecc4872d1336fbbf6fd4ec03b", "examples/garden-loft.arch"],
  ["43607b69a6035a22da403016dfe3e4e3e4e406e91d334ed223a96c75651ea0d9", "examples/hexagon-pavilion.arch"],
  ["e1f15f29b1950b0c8405868a0dcbbc2d38681c58bca90c0418b1f2783583d374", "examples/hillside-villa.arch"],
  ["0fec015f7527bfe4366243eb66712399c6253f90f258689dfe24e85fbaf04ceb", "examples/imports.arch"],
  ["8c80c7447ca6d1c830b2367978c994c589465a5457fb4155e8f397b4df0e0478", "examples/knob-flat.arch"],
  ["ed4ae8f2f8b2b7454ea9f66a9ef1927ec3e7c4ca70ef7d16d329be80b36740e7", "examples/laneway-house.arch"],
  ["53fa1c79091c58c326cae8a6583fc531b3aa31e6b2f4a9a8efc7c731f7303303", "examples/library.arch"],
  ["1554bde812a46458e0f30eb9bb3543b707ace56b3da50538f7dab8e21a0e0fd4", "examples/materials.arch"],
  ["fdaadb056c44dc78a04c1d722e90c3454e236d5581e0556116a64a585f92578f", "examples/museum-wing.arch"],
  ["1d221884da2abe21068109e8f1aa4c587086860c4f6777520a70a154a6ec7fba", "examples/museum-wings.arch"],
  ["67822294f7e7a0f1178f525800b7fedf13acb192a75b3bc2daaeedb753640aeb", "examples/museum.arch"],
  ["9fa0a69ffa5b9b940f04d99fab5dcfff72af45a53116b9c8f97549f19a7ecc86", "examples/one-room.arch"],
  ["637585bb9685299bd45990862c4af5eb8d6e41a0a9fc9a967f3bece6dbfa3b9e", "examples/parametric.arch"],
  ["68de243b4a881c67bd8dab51a8750649f6c247cf22db909181f3298d0b1f0d96", "examples/practice-office.arch"],
  ["5e02ae1e0a25254929f2620db911bddc3459a294cb0915030caa6d59648d7f57", "examples/relational.arch"],
  ["c8361ca3eb7ea4f012e35013ac5636e119680204de23ab970e1f3c6e6df4b637", "examples/remodel.arch"],
  ["524712128864f57e757eb22a4da13a97cd5933c660e51f973e715a40a4d2a19d", "examples/sheet-notes.arch"],
  ["d1a372b613313e37e17bf94553ae32e4ff8fbbac14f927516571f62bf86f6ef7", "examples/studio.arch"],
  ["9d92daa87456539db9f1baef8108e948fdd1a50fa67fadd3146837dfa4957253", "examples/terrace-row.arch"],
  ["80728759bccb1f2ca7066080cbf1c57b3aebd30e69410351e2df40e582d1609a", "examples/themed.arch"],
  ["0accdf6750333665fd855e4a8263204fe25d9dce1de12fcb29868c9c0211b820", "examples/tiny-house.arch"],
  ["8f91b7a519083709b6c4f5f05f9f9081f44fb4560f81f4079118c3008abc57e2", "examples/townhouse.arch"],
  ["2db4b6089eae0182b5ec66642585d58dd41e04baf5c001e1bf392e609bcfdd1e", "examples/transit-hall.arch"],
  ["0deabf139c1e5e63e8b45a5885f56e3aceb04a749df5a6ada9f4fb28fd83d41f", "examples/turning-stair.arch"],
  ["0d5f0f8c60ea3ec308c350b3d123f131054d41e8858f02f162a614228d0c6338", "examples/two-bed.arch"],
  ["c8b6167edf187945e8cfe0846acd49f33a085d7657837726c443acd8b017194f", "examples/two-storey.arch"],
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
