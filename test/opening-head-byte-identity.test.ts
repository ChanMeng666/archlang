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
  // Keep a blank line between digest rows (corpus-digests.test.ts).
  ["4a512ebc5602df4bd5b9cffe28773ee25f717a6890c48eeff03bc50253901dc7", "examples/accessible.arch"],

  ["f36ff9bdbb47f65746de6f67ba3487b6d267d18ffc9f977eb3b52166238cec8b", "examples/aquarium.arch"],

  ["db426e6de225b6e3f598dd143a298ae6c849f9f2170f48bc49912097ac2de144", "examples/attached.arch"],

  // RM9.299: fridge redrawn (was 46d1fc31)
  ["a80277a9c61433dd558fb37531d8490082f7cb703fde6b3cdb606b1081c10ee7", "examples/bungalow.arch"],

  ["526a2bb576908f431279d8685b788b3fc37b5cd0dd11007c43f6864f1a9ccb2c", "examples/classroom-block.arch"], // RM9.510: a free wall end stops on its last point (was f6ff45f4). RM9.542: classroom-block's first pupil pan stands 25 mm along its wall (was 4dd6f6f6)

  ["06d99f2d9c022d1e3eceb8f6c5e47ed2c1e6e8b73fd68f6b1fa9130af9c1b49f", "examples/clinic.arch"],

  // RM9.299: fridge redrawn (was 168679f2)
  ["e9fcd4861108e82cd0054ae817e4e670d0ce0398b3a3209393dc9d6b6a2c23e3", "examples/corner-cafe.arch"],

  ["4b76ab22a26c15a3d3aeb891aa09c2c14a36edb831e7b77cd2509cf6648f6386", "examples/courtyard-family.arch"], // RM9.299: fridge redrawn (was a1daf51f). RM9.299: bunk_bed and crib redrawn (was 555ef9c4); RM9.613: a door onto a walled-in court is no entrance (was 52fac050)

  // RM9.299: fridge redrawn (was 9ee03ea8)
  ["a82450ff0216801a372e8e370a5d638660bf94deaf57c7b3dfe373f535817f9b", "examples/courtyard-house.arch"],

  ["28aeea817496c042c17aafcd375384ff6763c182ee0817b353bf37aabaa2fbe6", "examples/furnished-flat.arch"], // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 52341b91). RM9.299: vanity redrawn (was d17b1f9e); RM9.299: the bidet redrawn (was ddabda9a)

  ["aca4fcceef9b48e09353afbb22f63b9e379d617d9e9f1bfe2f55d8a134ab71d1", "examples/gallery-l.arch"],

  ["90b0d8f83d924a2104e4a18827b96d5e61ee1af58edb8c845b100a09275cc8f4", "examples/garden-house.arch"], // RM9.299: dryer, fridge redrawn (was 95ea8100). RM9.299: the bicycle redrawn (was abca859e)

  // RM9.299: fridge redrawn (was 98c317c3)
  ["af4ed8fc0aabfab5e12139624303d818ee18a6e85c80ce8f2d0e6b0f73c2e484", "examples/garden-loft.arch"], // RM9.438: example source edited (was 89b9b1a3)

  ["14542a62c7f4ccc6793fb8d589dd06f2a44e77ef28e7cad7ced9b902502b2c13", "examples/hexagon-pavilion.arch"], // RM9.609: hexagon-pavilion's east and west partitions run into the drum (was 6b8272b9). RM9.510: a free wall end stops on its last point (was 61e4530f). RM9.367: remove duplicate φ6000 (was 43607b69)

  // RM9.299: dishwasher, dryer, fridge redrawn (was e1f15f29)
  ["93cf6747a45e3c4bf90821f0428480491baf9df6b32e5350ac91c0470fa5efb6", "examples/hillside-villa.arch"],

  ["0fec015f7527bfe4366243eb66712399c6253f90f258689dfe24e85fbaf04ceb", "examples/imports.arch"],

  ["8c80c7447ca6d1c830b2367978c994c589465a5457fb4155e8f397b4df0e0478", "examples/knob-flat.arch"],

  // RM9.299: fridge redrawn (was ed4ae8f2)
  ["8880ac5789c22df6e1ae00b05fae1e641d9d2b84e4d3bac58e39ec388d9a014e", "examples/laneway-house.arch"], // RM1.5b: the north arrow's last decimal rounds a half away from zero (was dab7ae7f)

  // RM9.299: fridge redrawn (was 53fa1c79)
  ["9e2778e8b7ab15aced5c43cbfdc384198cb0d1f5b8d5c5503f0c9014c0dc1cc0", "examples/library.arch"], // RM9.367: remove duplicate R8000 and φ16000 (was f6dcd777)

  ["ecacdaa294704727267665fdd4b254cae393b2bdc9629fc0667ec2edf7257be7", "examples/materials.arch"], // RM9.424: the corner of two walls is mitred (was 1554bde8); RM9.460: bbox_outer follows the drawn corner; owner agreed 2026-12-25 (was 91e0001f)

  ["fdaadb056c44dc78a04c1d722e90c3454e236d5581e0556116a64a585f92578f", "examples/museum-wing.arch"],

  ["6c4fecc66e147bd398c5537937657ef6c845295b332f95881427e092770fabea", "examples/museum-wings.arch"], // RM1.3c: museum-wings' two main leaves are one doorway (was 1d221884)

  ["67822294f7e7a0f1178f525800b7fedf13acb192a75b3bc2daaeedb753640aeb", "examples/museum.arch"],

  ["9fa0a69ffa5b9b940f04d99fab5dcfff72af45a53116b9c8f97549f19a7ecc86", "examples/one-room.arch"],

  ["637585bb9685299bd45990862c4af5eb8d6e41a0a9fc9a967f3bece6dbfa3b9e", "examples/parametric.arch"],

  // RM9.299: fridge redrawn (was 68de243b)
  ["2af50d1b638774fe3214f789ba3e7ee8768eda2388d482d5894f1bd08ced1ae5", "examples/practice-office.arch"],

  // RM9.299: fridge redrawn (was 5e02ae1e)
  ["b4bc3b9a3b432af215cb226d341889c3c30e0fd7b8f5e31ab8cbab00e81fb147", "examples/relational.arch"],

  // RM9.299: fridge redrawn (was c8361ca3)
  ["68fcd0d27cd239c66e675216806e2bd05a844553104d0309cd9f741e819c57ec", "examples/remodel.arch"],

  ["524712128864f57e757eb22a4da13a97cd5933c660e51f973e715a40a4d2a19d", "examples/sheet-notes.arch"],

  // RM9.299: fridge redrawn (was d1a372b6)
  ["f7d33bbf1ac1341419cbccb27f7eb4798bd396060e2ccc5e4cc690ee499cb891", "examples/studio.arch"],

  // RM9.299: fridge redrawn (was 9d92daa8)
  ["03f19e6ed9c1fd9d10415ce677a22736fcdb24721db261a0772b8931c855989b", "examples/terrace-row.arch"], // RM1.5b: the north arrow's last decimal rounds a half away from zero (was 87a4d1ab)

  ["90c98e7dc3951ba90eba8a8d88d0e9968c03c7507d10dc8d8bc7a3d448f620a4", "examples/themed.arch"], // RM1.5b: a printed negative half rounds away from zero (was 80728759)

  // RM9.299: fridge redrawn (was 0accdf67)
  ["ec10f5de8b75384742e2c6c9c64fa38a7cb15bca9d109a4daadbcd0347dc4365", "examples/tiny-house.arch"], // RM9.438: example source edited (was d508c37f)

  // RM9.299: fridge redrawn (was 8f91b7a5)
  ["6f52194202a8c941f1d16d6f3db71ec3914bf2f2e04ac5a6058cd92e1580896c", "examples/townhouse.arch"],

  ["2db4b6089eae0182b5ec66642585d58dd41e04baf5c001e1bf392e609bcfdd1e", "examples/transit-hall.arch"],

  ["03c4351a02c81a41baa934be60e8bcb5b3142b35b9b1da786637075c4a6ad851", "examples/turning-stair.arch"], // RM9.516: a default sill is marked `sill_default` (was 0deabf13)

  // RM9.299: fridge redrawn (was 0d5f0f8c)
  ["164e34140efac9fc88d5b15ccf16300686f3af8fc3481de7ca9608e1a4a37d7e", "examples/two-bed.arch"],

  // RM9.299: fridge redrawn (was c8b6167e)
  ["c9b24ef15f02d65044f2175bfeecf0f279f37176bfc0908bc4c67e156473f89d", "examples/two-storey.arch"], // RM9.516: a default sill is marked `sill_default` (was 5ab6c32a). RM9.438: example source edited (was 33e5dca2)

  ["4eec2c5562174238d7a2fcaba587a7d9adaeadceadccfbdd7f05a2e0e06ab8af", "inline:written-heads"],

  ["940d925248ccef0a291245bbcf07d6befe1734848cc8b968dcfc5898ca37e41c", "inline:written-heads-bare-overhang"],

  ["5aa6ab767fa8004207893c01ea0777dd4849c2b2df71a6a354f6739490f03820", "inline:written-heads-bare-polygon"],

  ["06ef00f4393d61ab545f2442e0a204718261ba7ce72c53f20f6906eb2244b4e6", "inline:head-above-wall"],

  ["2b0a9ad1217aaec3717a79fa92195bff7e9c2c881d2a0ec07a6cf26da34347c9", "inline:head-refused"], // RM9.551: the fix of E_SILL_ABOVE_HEAD exchanges a sill and a head written the wrong way round (was 2119572b)

  ["7c81753fc5437d7f374a08a7d1befc02f35b514694b96ca684945a95b2d83252", "inline:head-on-placed-instance"], // RM9.516: a default sill is marked `sill_default` (was 9363caa1)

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
