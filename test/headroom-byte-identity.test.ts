/**
 * `describe --facts headroom` (card RM9.73): the byte-identity law with the fact OFF.
 *
 * The fact is opt-in and adds no syntax, so without it nothing moves: every storey's SVG, `describe()`,
 * `lint()` and `compile().diagnostics`, and `describe()` with every OTHER opt-in fact asked for
 * ({@link headroomLawDigest}, `test/helpers/headroom-law.ts`), over every top-level example, the roof-plane
 * fixtures, the roof-lining law's inline plans and the headroom tests' attic plans (59 rows).
 *
 * The digests were **measured against `src/` at `bceea2334`** (`main` before the fact), that tree's compiler
 * handed this suite's own digest body and these very rows; the head gives the same 59.
 *
 * Proved able to fail: with the fact computed whenever `stairs` was asked for too (a gate that leaks into
 * another fact's request), 54 of the first 58 rows went red (the four that stayed are plans that do not resolve),
 * and so does the measured room, the row added since.
 *
 * A digest here moving is a finding to explain before it is a diff to re-measure.
 */

import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe as suite, expect, it } from "vitest";
import { compile, describe as describePlan, lint } from "../src/index.js";
import { makeNodeWorld } from "../src/cli/io.js";
import type { CompilerApi } from "./helpers/byte-identity-payload.js";
import { headroomLawDigest, headroomLawRows } from "./helpers/headroom-law.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const API: CompilerApi = { compile, describe: describePlan, lint };

/** Measured with `src/` at `bceea2334` (see the header): `[digest, row]`. */
const BASELINE: [string, string][] = [
  // Keep a blank line between digest rows (corpus-digests.test.ts).
  ["8b38509c80545ae419b96083f6cc9f1fcd89e429ba665d2e863a9790452977d0", "examples/accessible.arch"],

  ["87c006704c06f204f3b3b70909a78ac774251cc2c8123dfdfdcd7b4ba2bf638c", "examples/aquarium.arch"],

  // RM9.458: `depends` lists what a room in a `strip` reads (`on`, `params`); owner agreed 2026-12-24 (was 0da97f1c)
  ["4476ab1871ddc63037064bdc3dc355cefafb463d6492433d4a70b1a2aa49d255", "examples/attached.arch"],

  // RM9.299: fridge redrawn (was f921f806)
  ["129354feb6697d99ee60f48f87fb9d5ac6c145f7a4551f39f71eb22e3c194ec8", "examples/bungalow.arch"],

  ["6f5009432527bf72fbf41877b7f590ec638a43fad3b4bc21ebb78820208bcb18", "examples/classroom-block.arch"], // RM9.510: a free wall end stops on its last point (was fa8be947). RM9.542: classroom-block's first pupil pan stands 25 mm along its wall (was dd094d6b)

  ["598648f948802be6e284e902322cf385c7636fa36451a8bfcb4c6e6bd9970206", "examples/clinic.arch"],

  // RM9.299: fridge redrawn (was 924c0e21)
  ["664d8bbc6c04a13a3946607f892b18d54a7eacfe69e4e7781b76ceafeaa24d85", "examples/corner-cafe.arch"],

  ["cf283b7f936a6f9a3405039142b1a5a8ea90c88cb422f6559d529bf09e66c088", "examples/courtyard-family.arch"], // RM9.299: fridge redrawn (was e4f90dbc). RM9.299: bunk_bed and crib redrawn (was 5b8a15c3); RM9.613: a door onto a walled-in court is no entrance (was fdd5bd0d)

  // RM9.299: fridge redrawn (was e6a8bce6)
  ["e135049b0b04641261e337da569ade753d4174849cc3b68263ae6e9551e424b4", "examples/courtyard-house.arch"],

  ["58a9de130749264f07bef13c669effd44ecf8ef13c4929457da3e4dd2bc9a415", "examples/furnished-flat.arch"], // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was b5188a34). RM9.299: vanity redrawn (was 0f89ef77); RM9.299: the bidet redrawn (was 0e77c20c)

  ["22949af166f83c1bb014792294aa7bef1e930e9a3dfcb704f61901c3f9972650", "examples/gallery-l.arch"],

  ["1173c14cc7bd85d32f9d163cdab6e98a00e9712171fdeebc3e7506744a2b6855", "examples/garden-house.arch"], // RM9.299: dryer, fridge redrawn (was 065a05ff). RM9.299: the bicycle redrawn (was 95168deb)

  // RM9.299: fridge redrawn (was e31bd732)
  ["059c664d3c9bfe75ebf30a3ad458938ee2ab36e8a361a99a3d9c3d293e703c47", "examples/garden-loft.arch"], // RM9.438: example source edited (was 14b30258)

  ["5a4556584efdff9b2a3179d3ad0d9b0ae2cca60f96193b57dce88f90ba3c53bd", "examples/hexagon-pavilion.arch"], // RM9.609: hexagon-pavilion's east and west partitions run into the drum (was 9d45efcd). RM9.510: a free wall end stops on its last point (was 07ab7d29). RM9.367: remove duplicate φ6000 (was 9c421fb0)

  // RM9.299: dishwasher, dryer, fridge redrawn (was 11d02fc0)
  ["87c812dd6fdcdd8d3ecd5f8de3dbb70cabec09b6a8e77ac94e29816101e012c7", "examples/hillside-villa.arch"],

  ["b5f12eb41bdf007abfdcf33bf3348d67d0eb381d8760e5a4adb1553745716572", "examples/imports.arch"],

  ["1c1b50a07ea70a3f973ff16740512432efda9ce9678e7d4c550b57ffab2b1b7b", "examples/knob-flat.arch"],

  // RM9.299: fridge redrawn (was 1b3de0af)
  // RM9.458: `depends` lists what a room in a `strip` reads (`on`, `params`); owner agreed 2026-12-24 (was 215f35cf)
  ["20cb90bd8119d02eb14f0d665bebeb8e0ba0c69294e62cb5194b0d116a2ec4bb", "examples/laneway-house.arch"], // RM1.5b: the north arrow's last decimal rounds a half away from zero (was 47890b83)

  // RM9.299: fridge redrawn (was 90d1377d)
  ["515142ca3163494e808dbfc7acc0c850e9023502e1fd8cc6da408ccfd00162f3", "examples/library.arch"], // RM9.367: remove duplicate R8000 and φ16000 (was 220417b4)

  ["1edaa9d29928015671e44ba6c861954dfc48cf0d89e77da27857e455c948e1d7", "examples/materials.arch"], // RM9.424: the corner of two walls is mitred (was c2398a6f); RM9.460: bbox_outer follows the drawn corner; owner agreed 2026-12-25 (was 90ec665d)

  ["0a22b195f2365cd493d6a757dc68e660cab82bd7454ad71a50ac61129f5b99ee", "examples/museum-wing.arch"],

  ["226638b23d734fdafcbf29878760ce20e7b25767454dabe8cf6ac3463264e9c7", "examples/museum-wings.arch"], // RM1.3c: museum-wings' two main leaves are one doorway (was f2f259fc)

  ["6b52488585a1711b5aed3f796f581c3d43cdd7197afb5fe5016524c0575796bf", "examples/museum.arch"],

  ["14f784bbc0e84e870fd17baeb4cf8c9f209cf1b13806dabd6fc0042202f02f1a", "examples/one-room.arch"],

  ["6f0189c3dcf57fcf7ce0152a88578d56e729e0a28ecf0bbb7e0628c1a591222d", "examples/parametric.arch"],

  // RM9.299: fridge redrawn (was af784f78)
  ["64b450e59cdaf9d3e18d5b45f1ab0174a765ae30522deca59b22234f14239687", "examples/practice-office.arch"],

  // RM9.299: fridge redrawn (was ff6bc6f9)
  ["293379db7a0c0a27e14d9da4a619e4a3371724abb82bbd7584153e35b161982c", "examples/relational.arch"],

  // RM9.299: fridge redrawn (was 8c6d3ef3)
  ["c31b9478c531b03efb66a1bac9101d5a732d56335daffedfb716755f33d33d23", "examples/remodel.arch"],

  ["e9ec0975734db25c8a2e2b46a0edacb94c38f0a617a1fbfd23819d959ff3c8ba", "examples/sheet-notes.arch"],

  // RM9.299: fridge redrawn (was f9f4f0c6)
  ["da5fcbd54df469db44fee9d28cd220d0d1295ce9dca08ff92a202bb413f8e2b2", "examples/studio.arch"],

  // RM9.299: fridge redrawn (was 9c1a09ed)
  ["cd71a04f1dbf7bb2d726e5b6a894eeaad03145bc23796ad25d530e8b8b87dce4", "examples/terrace-row.arch"], // RM1.5b: the north arrow's last decimal rounds a half away from zero (was 036bc363)

  ["325e87a2136e6c7ec5a62e026197bb088100a8d1a0aca74553464e224bb02098", "examples/themed.arch"], // RM1.5b: a printed negative half rounds away from zero (was e2650d1a)

  // RM9.299: fridge redrawn (was fbc79fae)
  ["28c6e60ebfc68af7bdd2f2b8e7c02385475c9f950ce916c99b3e383830c43a91", "examples/tiny-house.arch"], // RM9.438: example source edited (was 8a24f719)

  // RM9.299: fridge redrawn (was 83127768)
  ["2529c5a94b356292bbe3b5f77fbd94631b0765561cc017743434e7058082a298", "examples/townhouse.arch"],

  // RM9.458: `depends` lists what a room in a `strip` reads (`on`, `params`); owner agreed 2026-12-24 (was adec7405)
  ["f04a006fb8fdc282128dbde843987d0b833d5a529344707690ad203954024109", "examples/transit-hall.arch"],

  // #2264: `stairs` landings gain `after_riser`, `level_mm`, `level_omitted`; owner agreed 2026-12-24 (was 6d5968b4)
  ["f011d7f15def8710ddd1f25271984a1500bc32a3dfd1096760dc261fb6fc3848", "examples/turning-stair.arch"], // RM9.516: a default sill is marked `sill_default` (was c3d992e1)

  // RM9.299: fridge redrawn (was 2f57a225)
  ["b820e6b5dfc92957cdfae950be2447f894898326332fe6315d11eda29d89a106", "examples/two-bed.arch"],

  // RM9.299: fridge redrawn (was bb2b156a)
  ["c3e47a056ab9a7bf24548815a36378bd459fbbb70437ebc5c6224f7662855766", "examples/two-storey.arch"], // RM9.516: a default sill is marked `sill_default` (was 790222dc). RM9.438: example source edited (was d78f7e11)

  ["16abd04dcd0c9aac4fe64cc96c90f3d79aba8a2def51ec325a374dea4075f67d", "test/fixtures/roof-planes/entry-canopy.arch"],

  ["1d8f3940588b712cc53f73e5c58796989680ff1e005fb1b624620d4a5f0c316b", "test/fixtures/roof-planes/gable-room.arch"],

  [
    "5194d29186cdf1dbe576da168865abdd56ad7ecaa0869776513ee6f51ad6e217", // RM9.516: a default sill is marked `sill_default` (was 3faa7a48)
    "test/fixtures/roof-planes/measured-living-room.arch",
  ], // RM9.210

  ["b863e927fbdce469d07f089033ec4457d9c59a3d68615e55e9bea82ad510754d", "inline:gable-ceiling"],

  ["b863e927fbdce469d07f089033ec4457d9c59a3d68615e55e9bea82ad510754d", "inline:gable-ceiling-flat"],

  ["260b0d9f3b78113d0f2019c9619247137288cca57d7e8acf5831f686ad94d35a", "inline:mono-ceiling-flat"],

  ["dc6eed061af4df75eb55c7033faad9ed57956933f8554f677d52b5e27e68eb01", "inline:constructed-section-degrees"],

  ["d72272cedf22473fb503c781012fee0646cdba7aea41cdbf15738e49e54a9e10", "inline:polygon-rise"],

  ["24d4c94001ecebdfe1d2b7862127f8b2b6a3d755ff4a5db766ef192b491fe320", "inline:refused-kneewall"],

  ["ca33ce7e59d584233983c63a44ccb4b26d0b1254a767c0cf51d08b0859025073", "inline:refused-collar"], // RM9.464 (was ded4bab0): only the refusal's sentence moved, "must lie above `ceiling`" to "must lie no lower than `ceiling`"; swapping it back gives ded4bab0

  ["394f29eaa0da069799c5d794e06791023cc9a5303fc7f7dc219be7b373512bd2", "inline:slope-as-names"],

  ["60317dad26be4a8ba124ca4be0259574625f2bffc61b173ebd2b71b5d4b54194", "inline:slope-reassigned-after-roof"],

  ["d1c3d1255461894eb36af9210cc2f6b6d50a02b124869c5e6c130f923e2928b8", "inline:slope-called-after-roof"],

  ["afa9482a29b016126b36e4c2b82efed65a1fa8268bf6a5855ece25a719212123", "inline:slope-after-flat"], // RM9.146 (was 26f5a7ea): its `E_PARSE.expected` gains `roof_window`, a new statement keyword; taking it back out of every `expected` gives 26f5a7ea · then roof status (was 4c4e57b2): its `E_PARSE.expected` gains `status`, a new roof clause; taking it back out of every `expected` gives 4c4e57b2

  ["37dc8f5e3bc2b392e39b2d925957215ec4d964ef0cbd5cc4124816a610738527", "inline:malformed-after-ceiling"], // RM9.146 (was 0224ab7e): its `E_PARSE.expected` gains `roof_window`, a new statement keyword; taking it back out of every `expected` gives 0224ab7e · then roof status (was 2b38132b): its `E_PARSE.expected` gains `status`, a new roof clause; taking it back out of every `expected` gives 2b38132b

  ["140183546f4f7a7db2de167bf55e10c883ff26a2c72027201e3e12a58f4731bd", "inline:placed-gable-turned"],

  ["5132b815de854d02e960ea2fb43dc7a72b2b0bfec6a3cc0c40dfd3f95b983007", "inline:collar-edge-snap"],

  ["a59352f5d0e9f71960c0cc0ca42b906d55c94fdced588d04343961f1efb5a6ef", "inline:attic-before"],

  ["a59352f5d0e9f71960c0cc0ca42b906d55c94fdced588d04343961f1efb5a6ef", "inline:attic-flat-2000"],

  ["bfc6d407e1ed395b962afb9979678cbc355b79705bb4e7ac6486eebdeebb3c7e", "inline:attic-partition-void"], // RM9.510: a free wall end stops on its last point (was 06bc5ca1).

  ["efc6a7cba3ce25d4d750867eea50cc466bde4c388160195b0b112d630156c0fc", "inline:attic-partly-covered"], // RM1.5b: a printed negative half rounds away from zero (was 5222d822)
];

const ROWS = new Map(headroomLawRows(ROOT).map((r) => [r.name, r]));

suite("headroom fact — the byte-identity law with the fact off", () => {
  it("the table and the rows are the same set", () => {
    expect(BASELINE.map(([, name]) => name)).toEqual([...ROWS.keys()]);
  });

  it.each(BASELINE.map(([digest, name]) => [name, digest]))(
    "%s: the payload measured before the fact existed",
    (name, digest) => {
      const row = ROWS.get(name)!;
      const world = row.dir ? makeNodeWorld(row.dir) : undefined;
      expect(headroomLawDigest(API, row.src, world)).toBe(digest);
    },
    30_000,
  );
});
