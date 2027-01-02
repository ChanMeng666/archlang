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

  // RM9.630: parallel jambs on curved doorways (was d7a0fe9c).
  ["0eba178e693a60791b08d2912a7671ac48206a1c4ade98215c806f1e24603a2b", "examples/aquarium.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was f36ff9bd)

  ["db426e6de225b6e3f598dd143a298ae6c849f9f2170f48bc49912097ac2de144", "examples/attached.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was a80277a9). RM9.299: fridge redrawn (was 46d1fc31)
  ["408cb1681088749bfa4a98f003d05efc660258681ce9e5cee49e39a4b8272f18", "examples/bungalow.arch"], // RM9.949 (was 744ce358)

  ["11ebf40758e4258ae8a8422a8846974182c292d231859a0f4760e11c1730fac9", "examples/classroom-block.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 526a2bb5). RM9.510: a free wall end stops on its last point (was f6ff45f4). RM9.542: classroom-block's first pupil pan stands 25 mm along its wall (was 4dd6f6f6)

  // RM9.667: round deducted stamps once (was df745c6a).
  ["74e434fb7ce9f5b860314b7e9edeffc0bddb80a6c5ab927978dba5861cd9c4c6", "examples/clinic.arch"], // RM9.949 (was ebd19f1f); RM9.621: the wall-thickness figures leave the floor for one line of words (was 06d99f2d)

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was e9fcd486). RM9.299: fridge redrawn (was 168679f2)
  ["bc20db501c1eb59977b33ccd359798c2d60b76c4268a9fe4d48654192c3a803e", "examples/corner-cafe.arch"],

  // RM9.347: courtyard-family bedroom window moved along the wall (was 4b76ab22).
  ["778b193d3fb46bc0a3be088d4ce9bdac87cee93a3d6fcd85d8cabbd04b8a40b4", "examples/courtyard-family.arch"], // RM9.949 (was c18a8386); RM9.299: fridge redrawn (was a1daf51f). RM9.299: bunk_bed and crib redrawn (was 555ef9c4); RM9.613: a door onto a walled-in court is no entrance (was 52fac050)

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was a82450ff). RM9.299: fridge redrawn (was 9ee03ea8)
  ["366aa32987492119264a14655e98c33cd8f77d346f066bac486e69f194d0abb8", "examples/courtyard-house.arch"], // RM9.949 (was fff59d59)

  ["28aeea817496c042c17aafcd375384ff6763c182ee0817b353bf37aabaa2fbe6", "examples/furnished-flat.arch"], // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 52341b91). RM9.299: vanity redrawn (was d17b1f9e); RM9.299: the bidet redrawn (was ddabda9a)

  // RM9.667: round deducted stamps once (was 4909d174).
  ["c2745a8695dd8baf19b001d70a1598567252e60e9e2b2b322ba8680bf2cfc1b1", "examples/gallery-l.arch"], // RM9.820: overall size rounded to 0.01 mm (was 93f4eeac). RM9.621: the wall-thickness figures leave the floor for one line of words (was aca4fcce)

  // RM9.667: round deducted stamps once (was 90b0d8f8).
  ["955ce374802cd36e96b6707f5878e1f0ed6ab23c8bb865c6ca12e97a22bf6623", "examples/garden-house.arch"], // RM9.949 (was d9b9471c); RM9.735: pool fence over lawn (was fffe28aa). RM9.299: dryer, fridge redrawn (was 95ea8100). RM9.299: the bicycle redrawn (was abca859e)

  // RM9.299: fridge redrawn (was 98c317c3)
  ["142544335290f65a1bb9e79799572656d02bd565a043987f72a761efd25d602f", "examples/garden-loft.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was af4ed8fc). RM9.438: example source edited (was 89b9b1a3)

  // RM9.630: parallel jambs on curved doorways (was 14542a62).
  // RM9.1120: hexagon-pavilion's witness lines start at its corners (was 66848aed).
  ["7729ac89a5bacf3d6e7e008d84aa8273b8a9991bcfba235d87a6d1070eb1c7ab", "examples/hexagon-pavilion.arch"], // RM9.949 (was 0e90bcf8); RM9.789: skip oblique approaches (was bcb8f694). RM9.609: hexagon-pavilion's east and west partitions run into the drum (was 6b8272b9). RM9.510: a free wall end stops on its last point (was 61e4530f). RM9.367: remove duplicate φ6000 (was 43607b69)

  // RM9.1013: a `sofa_l` is checked by the L it draws (was f2827452). RM9.621: the wall-thickness figures leave the floor for one line of words (was 93cf6747). RM9.299: dishwasher, dryer, fridge redrawn (was e1f15f29)
  // RM9.936 (RM-D487, was b7d4af66): hillside-villa's garage is 200 mm short of two bays and says `expect`.
  // RM9.949 (was 060f3eaa): a sliding door is read by its one moving panel, or the example door changed.
  // RM9.820 (was 060f3eaa): overall size rounded to 0.01 mm.
  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was 2677cdc6).
  // RM9.1069: the opening over a stair is drawn over it (was f8b65b65).
  ["59e216cc7455de4a13434b34d1fcc671ba75bfa0ddad5b43541de466292bf2ad", "examples/hillside-villa.arch"],

  ["0fec015f7527bfe4366243eb66712399c6253f90f258689dfe24e85fbaf04ceb", "examples/imports.arch"],

  // RM9.347: knob-flat bedroom window moved to the right wall (was 1d9e9d06).
  ["8f560e5a1fe17848b8158a3b1277d43cee885fd18ac615ebabd73c0d167fd142", "examples/knob-flat.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 8c80c744)

  // RM9.299: fridge redrawn (was ed4ae8f2)
  ["5b357d49e33795a23dc841d32ceaf63bd51a894d5c6fd416d0ba2c81ba87374e", "examples/laneway-house.arch"], // RM9.949 (was bb19e951); RM9.621: the wall-thickness figures leave the floor for one line of words (was 8880ac57). RM1.5b: the north arrow's last decimal rounds a half away from zero (was dab7ae7f)

  // RM9.299: fridge redrawn (was 53fa1c79)
  // RM9.630: parallel jambs on curved doorways (was c7ab2e9b).
  ["0f7a22ef7a1e5ac7bb1b470c0b99e93b32e1cd1badef85bd7dd64113c8313672", "examples/library.arch"], // RM9.789: measure axial approaches on the drum (was b44a5d04). RM9.621: the wall-thickness figures leave the floor for one line of words (was 9e2778e8). RM9.367: remove duplicate R8000 and φ16000 (was f6dcd777)

  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was 602e97f8).
  ["4b8b927cf99c9e948a9fb1b257bf0a6924aa8dee1b9db5a30236eee5b2d7f167", "examples/materials.arch"], // RM9.949 (was 44009945); RM9.621: the wall-thickness figures leave the floor for one line of words (was ecacdaa2). RM9.424: the corner of two walls is mitred (was 1554bde8); RM9.460: bbox_outer follows the drawn corner; owner agreed 2026-12-25 (was 91e0001f)

  ["476982cf97a31e7331a6e1172d5669fa09a9068d32eb02cd11a8dab9b5e4b20b", "examples/museum-wing.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was fdaadb05)

  ["9fc1c5e8ae46b46e72644d56cf573cbe30aebd8081d661f85ad317cedd89d4b0", "examples/museum-wings.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 6c4fecc6). RM1.3c: museum-wings' two main leaves are one doorway (was 1d221884)

  ["2ae453a0f05e292ee615bf2e1a1a291ede71e6aed482932b1ef972eb35a62751", "examples/museum.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 67822294)

  ["9fa0a69ffa5b9b940f04d99fab5dcfff72af45a53116b9c8f97549f19a7ecc86", "examples/one-room.arch"],

  ["637585bb9685299bd45990862c4af5eb8d6e41a0a9fc9a967f3bece6dbfa3b9e", "examples/parametric.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 2af50d1b). RM9.299: fridge redrawn (was 68de243b)
  // RM9.667: round deducted stamps once (was 61005615).
  ["9b36661cc237ec5e581b187b6dd45ddc7b946a2b7133e117584bd0f7b836de9a", "examples/practice-office.arch"],

  // RM9.299: fridge redrawn (was 5e02ae1e)
  ["b4bc3b9a3b432af215cb226d341889c3c30e0fd7b8f5e31ab8cbab00e81fb147", "examples/relational.arch"],

  // RM9.299: fridge redrawn (was c8361ca3)
  ["68fcd0d27cd239c66e675216806e2bd05a844553104d0309cd9f741e819c57ec", "examples/remodel.arch"],

  ["78851609c72220fcf37d376990f4977607ec07b2cd7d34f05b1d6a905b68c4e6", "examples/sheet-notes.arch"], // RM9.949 (was 03668d19); RM9.621: the wall-thickness figures leave the floor for one line of words (was 52471212)

  // RM9.299: fridge redrawn (was d1a372b6)
  ["f7d33bbf1ac1341419cbccb27f7eb4798bd396060e2ccc5e4cc690ee499cb891", "examples/studio.arch"],

  // RM9.299: fridge redrawn (was 9d92daa8)
  // RM9.667: round deducted stamps once (was 03f19e6e).
  ["9580ab836c80cae994476c99c9ba9c2384b33c2ceed2a123b119eec7b31b5031", "examples/terrace-row.arch"], // RM9.949 (was ef364a5a); RM1.5b: the north arrow's last decimal rounds a half away from zero (was 87a4d1ab)

  ["90c98e7dc3951ba90eba8a8d88d0e9968c03c7507d10dc8d8bc7a3d448f620a4", "examples/themed.arch"], // RM1.5b: a printed negative half rounds away from zero (was 80728759)

  // RM9.299: fridge redrawn (was 0accdf67)
  ["ec10f5de8b75384742e2c6c9c64fa38a7cb15bca9d109a4daadbcd0347dc4365", "examples/tiny-house.arch"], // RM9.438: example source edited (was d508c37f)

  // RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was 6f521942). RM9.299: fridge redrawn (was 8f91b7a5)
  ["c73dd15993e575f720b2949f3ca35f9e1f826e9404e95f52526b759f26caa7e5", "examples/townhouse.arch"], // RM9.949 (was 955304e9)

  // RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was 2db4b608)
  // RM9.651: 65.475 m² rounds to 65.48 in the unpaid zone and adds 0.01 to both totals (was 4816772b).
  ["d8216c18bfb604271ab674fca0c1afcaf4e7c35229ee7953efb8cb3dc20856dc", "examples/transit-hall.arch"], // RM9.949 (was 46d63b17)

  ["80599b4f34839c93863bd2d2b77a2bb34f0b97490827e30cb90c449af2720813", "examples/turning-stair.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 03c4351a). RM9.516: a default sill is marked `sill_default` (was 0deabf13)

  // RM9.299: fridge redrawn (was 0d5f0f8c)
  ["164e34140efac9fc88d5b15ccf16300686f3af8fc3481de7ca9608e1a4a37d7e", "examples/two-bed.arch"],

  // RM9.299: fridge redrawn (was c8b6167e)
  ["ecab6ca375a6061d7d5b4cad7f3c8352f53da5b716505c14782641ff39438bc3", "examples/two-storey.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was c9b24ef1). RM9.516: a default sill is marked `sill_default` (was 5ab6c32a). RM9.438: example source edited (was 33e5dca2)

  ["4eec2c5562174238d7a2fcaba587a7d9adaeadceadccfbdd7f05a2e0e06ab8af", "inline:written-heads"],

  ["940d925248ccef0a291245bbcf07d6befe1734848cc8b968dcfc5898ca37e41c", "inline:written-heads-bare-overhang"],

  ["5aa6ab767fa8004207893c01ea0777dd4849c2b2df71a6a354f6739490f03820", "inline:written-heads-bare-polygon"],

  ["06ef00f4393d61ab545f2442e0a204718261ba7ce72c53f20f6906eb2244b4e6", "inline:head-above-wall"],

  ["2b0a9ad1217aaec3717a79fa92195bff7e9c2c881d2a0ec07a6cf26da34347c9", "inline:head-refused"], // RM9.551: the fix of E_SILL_ABOVE_HEAD exchanges a sill and a head written the wrong way round (was 2119572b)

  ["fa0f65391bc0294fc7acfaec88dcff1ef416b257e1314655618d65fda82f0705", "inline:head-on-placed-instance"], // RM9.516: a default sill is marked `sill_default` (was 9363caa1)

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
