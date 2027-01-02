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
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 4a512ebc).
  ["c705dd698b1e81e9d9d0022b0de9cb2d27f9591ca529ce42de4e69ed36cafbf1", "examples/accessible.arch"],

  // RM9.630: parallel jambs on curved doorways (was d7a0fe9c).
  ["0eba178e693a60791b08d2912a7671ac48206a1c4ade98215c806f1e24603a2b", "examples/aquarium.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was f36ff9bd)

  ["db426e6de225b6e3f598dd143a298ae6c849f9f2170f48bc49912097ac2de144", "examples/attached.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was a80277a9). RM9.299: fridge redrawn (was 46d1fc31)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 744ce358).
  ["3c7f0d196f1cd1dbf74072fadd223976242203412cae62dead8b0a2789523ed1", "examples/bungalow.arch"], // RM9.949 (was 744ce358)

  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 11ebf407).
  ["2e4af10399c9bb7b3f5ad2015d3d4398bac59766d501f483aa47dc1e41ac0046", "examples/classroom-block.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 526a2bb5). RM9.510: a free wall end stops on its last point (was f6ff45f4). RM9.542: classroom-block's first pupil pan stands 25 mm along its wall (was 4dd6f6f6)

  // RM9.667: round deducted stamps once (was df745c6a).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was ebd19f1f).
  ["8c679d7596f802b796f5ff123ccaaec6f2619eed9322d7acba62c68605c3a033", "examples/clinic.arch"], // RM9.949 (was ebd19f1f); RM9.621: the wall-thickness figures leave the floor for one line of words (was 06d99f2d)

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was e9fcd486). RM9.299: fridge redrawn (was 168679f2)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was bc20db50).
  ["10e2788e090ac5f20f84cd7e839dd9ca96ff95a494672d8828aaded0d0f11152", "examples/corner-cafe.arch"],

  // RM9.347: courtyard-family bedroom window moved along the wall (was 4b76ab22).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was c18a8386).
  ["716d64d850171d7cb365d250e4113fc9f12fb5798ef7a89bcf6d71290d2008a0", "examples/courtyard-family.arch"], // RM9.949 (was c18a8386); RM9.299: fridge redrawn (was a1daf51f). RM9.299: bunk_bed and crib redrawn (was 555ef9c4); RM9.613: a door onto a walled-in court is no entrance (was 52fac050)

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was a82450ff). RM9.299: fridge redrawn (was 9ee03ea8)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was fff59d59).
  ["4cbd7955ae1a8079384fff1f90870bd93b198d225d6afc7c92fc6cf1f2ad95e4", "examples/courtyard-house.arch"], // RM9.949 (was fff59d59)

  // RM-D488: `detourRatio` counts from the door's inner wall face (was 28aeea81).
  ["5c5c1dec05ef91f97400b32ced382ee6394f496d6b7d03d024ff5282a38e1ec2", "examples/furnished-flat.arch"], // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 52341b91). RM9.299: vanity redrawn (was d17b1f9e); RM9.299: the bidet redrawn (was ddabda9a)

  // RM9.667: round deducted stamps once (was 4909d174).
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 93f4eeac).
  ["55e00a90e3180c43f818bb8e6b19fb971075b57e42346452ec88ac58afd19910", "examples/gallery-l.arch"], // RM9.820: overall size rounded to 0.01 mm (was 93f4eeac). RM9.621: the wall-thickness figures leave the floor for one line of words (was aca4fcce)

  // RM9.667: round deducted stamps once (was 90b0d8f8).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was d9b9471c).
  ["22cdb2690cd70e4c5f5c94ab522970ef4c1544472865023f80e388cac61c00dc", "examples/garden-house.arch"], // RM9.949 (was d9b9471c); RM9.735: pool fence over lawn (was fffe28aa). RM9.299: dryer, fridge redrawn (was 95ea8100). RM9.299: the bicycle redrawn (was abca859e)

  // RM9.299: fridge redrawn (was 98c317c3)
  ["142544335290f65a1bb9e79799572656d02bd565a043987f72a761efd25d602f", "examples/garden-loft.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was af4ed8fc). RM9.438: example source edited (was 89b9b1a3)

  // RM9.630: parallel jambs on curved doorways (was 14542a62).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 0e90bcf8).
  // RM9.1103: this example's sliding door writes `slide right` (was 9001592b).
  ["0112f9dc2a73e747d33bcbb5b935dca16d7f860b1dffa18e97835c7a98f297e5", "examples/hexagon-pavilion.arch"], // RM9.949 (was 0e90bcf8); RM9.789: skip oblique approaches (was bcb8f694). RM9.609: hexagon-pavilion's east and west partitions run into the drum (was 6b8272b9). RM9.510: a free wall end stops on its last point (was 61e4530f). RM9.367: remove duplicate φ6000 (was 43607b69)

  // RM9.1013: a `sofa_l` is checked by the L it draws (was f2827452). RM9.621: the wall-thickness figures leave the floor for one line of words (was 93cf6747). RM9.299: dishwasher, dryer, fridge redrawn (was e1f15f29)
  // RM9.936 (RM-D487, was b7d4af66): hillside-villa's garage is 200 mm short of two bays and says `expect`.
  // RM9.949 (was 060f3eaa): a sliding door is read by its one moving panel, or the example door changed.
  // RM9.820 (was 060f3eaa): overall size rounded to 0.01 mm.
  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was 2677cdc6).
  // RM9.1069: the opening over a stair is drawn over it (was f8b65b65).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was b7d4af66).
  // RM-D488: `detourRatio` counts from the door's inner wall face, on the tree joined with the third batch's paint order (RM9.1069) (was 59e216cc).
  ["781206f1050eda5ee3554300b2a38d4db13eaaeb91006fc70172a3750b45faf8", "examples/hillside-villa.arch"],

  ["0fec015f7527bfe4366243eb66712399c6253f90f258689dfe24e85fbaf04ceb", "examples/imports.arch"],

  // RM9.347: knob-flat bedroom window moved to the right wall (was 1d9e9d06).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 8f560e5a).
  ["9d56d143e860571b69dff2a466dcff045c7bdec83569c5eaaa58430ee273b5ae", "examples/knob-flat.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 8c80c744)

  // RM9.299: fridge redrawn (was ed4ae8f2)
  ["5b357d49e33795a23dc841d32ceaf63bd51a894d5c6fd416d0ba2c81ba87374e", "examples/laneway-house.arch"], // RM9.949 (was bb19e951); RM9.621: the wall-thickness figures leave the floor for one line of words (was 8880ac57). RM1.5b: the north arrow's last decimal rounds a half away from zero (was dab7ae7f)

  // RM9.299: fridge redrawn (was 53fa1c79)
  // RM9.630: parallel jambs on curved doorways (was c7ab2e9b).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 0f7a22ef).
  ["e21b0e6853a353e40322d37e6c8f3f1fcafdfb48fff4ae7dcc6cb5f0aab0495c", "examples/library.arch"], // RM9.789: measure axial approaches on the drum (was b44a5d04). RM9.621: the wall-thickness figures leave the floor for one line of words (was 9e2778e8). RM9.367: remove duplicate R8000 and φ16000 (was f6dcd777)

  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was 602e97f8).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 44009945).
  ["8cedc0e851003551e8f4e79005178698e4c509f3450894ba0437116c2a4301c2", "examples/materials.arch"], // RM9.949 (was 44009945); RM9.621: the wall-thickness figures leave the floor for one line of words (was ecacdaa2). RM9.424: the corner of two walls is mitred (was 1554bde8); RM9.460: bbox_outer follows the drawn corner; owner agreed 2026-12-25 (was 91e0001f)

  // RM-D488: `detourRatio` counts from the door's inner wall face (was 476982cf).
  ["cecd59214160a3fbaf041cf70c19035d3f38d6da622e0ab939bd4a85cf09ec89", "examples/museum-wing.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was fdaadb05)

  // RM-D488: `detourRatio` counts from the door's inner wall face (was 9fc1c5e8).
  ["448b1533a95a0cc3d6a7e635c36149d99e9c465256704475c54e4318ae7c06ea", "examples/museum-wings.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 6c4fecc6). RM1.3c: museum-wings' two main leaves are one doorway (was 1d221884)

  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 2ae453a0).
  ["19861cac5d4887d37f84e55b9ec36491ae76699e953e9f3e8fb58b2f7e3ebc3e", "examples/museum.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 67822294)

  ["9fa0a69ffa5b9b940f04d99fab5dcfff72af45a53116b9c8f97549f19a7ecc86", "examples/one-room.arch"],

  ["637585bb9685299bd45990862c4af5eb8d6e41a0a9fc9a967f3bece6dbfa3b9e", "examples/parametric.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 2af50d1b). RM9.299: fridge redrawn (was 68de243b)
  // RM9.667: round deducted stamps once (was 61005615).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 9b36661c).
  ["092c897002ce55ab974573833bbb84dd20a73ba65ffc546353ba6f12d0f7fe6c", "examples/practice-office.arch"],

  // RM9.299: fridge redrawn (was 5e02ae1e)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was b4bc3b9a).
  ["bc780987856db2fbb9896c0fc9c11a98301012ca121b27025da624461175169e", "examples/relational.arch"],

  // RM9.299: fridge redrawn (was c8361ca3)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 68fcd0d2).
  ["2e53021277c71df9075aec8d2d6e7ce1423bdcc489856383f62921810b7a042b", "examples/remodel.arch"],

  ["78851609c72220fcf37d376990f4977607ec07b2cd7d34f05b1d6a905b68c4e6", "examples/sheet-notes.arch"], // RM9.949 (was 03668d19); RM9.621: the wall-thickness figures leave the floor for one line of words (was 52471212)

  // RM9.299: fridge redrawn (was d1a372b6)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was f7d33bbf).
  ["5f3307d3c2d2d4bf21fb0c19e50f0e9656b531dae43c17ed7fa9f4b9d6d7ab5f", "examples/studio.arch"],

  // RM9.299: fridge redrawn (was 9d92daa8)
  // RM9.667: round deducted stamps once (was 03f19e6e).
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was ef364a5a).
  ["bde04fe5bcd6539387d874ce618d4009adc07b5ea5fce9ab49eb729710d6cfeb", "examples/terrace-row.arch"], // RM9.949 (was ef364a5a); RM1.5b: the north arrow's last decimal rounds a half away from zero (was 87a4d1ab)

  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 90c98e7d).
  ["08e795fc735bc2d7b729ede4261c02c05c85eb5cdab438ba0be3c9d2943f1a6d", "examples/themed.arch"], // RM1.5b: a printed negative half rounds away from zero (was 80728759)

  // RM9.299: fridge redrawn (was 0accdf67)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was ec10f5de).
  ["aaa45ece5bd0bf64724293219a32f55222dc2671fcbe4759b54bd53dd5ecf8b5", "examples/tiny-house.arch"], // RM9.438: example source edited (was d508c37f)

  // RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was 6f521942). RM9.299: fridge redrawn (was 8f91b7a5)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 955304e9).
  ["6a567f77027820f392b09c749ad6bb9a6f9835676ae9416c60ea2a75913266ac", "examples/townhouse.arch"], // RM9.949 (was 955304e9)

  // RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was 2db4b608)
  // RM9.651: 65.475 m² rounds to 65.48 in the unpaid zone and adds 0.01 to both totals (was 4816772b).
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 46d63b17).
  ["82dc35ad5d70cc372ddd8acdb6d976cea90d0a4532b35efdb7cad86c772563ca", "examples/transit-hall.arch"], // RM9.949 (was 46d63b17)

  // RM-D488: `detourRatio` counts from the door's inner wall face (was 80599b4f).
  ["6ff94a7f9b4bff8d1cef6dbb0af57902bb4832750df739f343771edc17187e30", "examples/turning-stair.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 03c4351a). RM9.516: a default sill is marked `sill_default` (was 0deabf13)

  // RM9.299: fridge redrawn (was 0d5f0f8c)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 164e3414).
  ["b1dbc9bd7eb360e6b26a9b13b807da6c495b93309e2daeccfcf115329b3e670f", "examples/two-bed.arch"],

  // RM9.299: fridge redrawn (was c8b6167e)
  ["ecab6ca375a6061d7d5b4cad7f3c8352f53da5b716505c14782641ff39438bc3", "examples/two-storey.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was c9b24ef1). RM9.516: a default sill is marked `sill_default` (was 5ab6c32a). RM9.438: example source edited (was 33e5dca2)

  // RM-D488: `detourRatio` counts from the door's inner wall face (was 4eec2c55).
  ["6929226d36530fa903c3aac394d0f0f004f3cb5924a0daff036e3dff9a18072d", "inline:written-heads"],

  // RM-D488: `detourRatio` counts from the door's inner wall face (was 940d9252).
  ["1c35ea0feef8584eb58c862a26b0060d8e4fab5d89ee37909d07de23b7078212", "inline:written-heads-bare-overhang"],

  // RM-D488: `detourRatio` counts from the door's inner wall face (was 5aa6ab76).
  ["fa08d4f9423e1ccccd82365686d58034b5ab480fb3561e82045cac7b2b3ffc23", "inline:written-heads-bare-polygon"],

  ["06ef00f4393d61ab545f2442e0a204718261ba7ce72c53f20f6906eb2244b4e6", "inline:head-above-wall"],

  ["2b0a9ad1217aaec3717a79fa92195bff7e9c2c881d2a0ec07a6cf26da34347c9", "inline:head-refused"], // RM9.551: the fix of E_SILL_ABOVE_HEAD exchanges a sill and a head written the wrong way round (was 2119572b)

  ["fa0f65391bc0294fc7acfaec88dcff1ef416b257e1314655618d65fda82f0705", "inline:head-on-placed-instance"], // RM9.516: a default sill is marked `sill_default` (was 9363caa1)

  // RM-D488: `detourRatio` counts from the door's inner wall face (was 6bcfce22).
  ["1e999849414dda13541ee1b2a95cdbdf2ad3bad52d8143bf070dcb42ec12abb9", "inline:heads-on-two-storeys"],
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
