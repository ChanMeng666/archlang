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
  ["8b38509c80545ae419b96083f6cc9f1fcd89e429ba665d2e863a9790452977d0", "examples/accessible.arch"],
  ["87c006704c06f204f3b3b70909a78ac774251cc2c8123dfdfdcd7b4ba2bf638c", "examples/aquarium.arch"],
  ["0da97f1c4b19cd52a85855cd9e38f3047d205cec8337ac44578f34471af1a753", "examples/attached.arch"],
  // RM9.299: fridge redrawn (was f921f806)
  ["88300afc11aa5e0a2b4ded535cbda68221a0db1c14454f366543433405cdc2c9", "examples/bungalow.arch"],
  ["dd094d6b27db962905bbab38938e96a6fd1faf18827ef6b4f6af19939f71fd43", "examples/classroom-block.arch"],
  ["598648f948802be6e284e902322cf385c7636fa36451a8bfcb4c6e6bd9970206", "examples/clinic.arch"],
  // RM9.299: fridge redrawn (was 924c0e21)
  ["74bbde8d39ff9775c76e2c3c2a265d2fd240f3d2e4f2fd0447c93faaa753df1e", "examples/corner-cafe.arch"],
  ["2adff979d3a549d6e0c8d83cd360553b84c9011e8c67d05ed4e09377c638976f", "examples/courtyard-family.arch"], // RM9.299: fridge redrawn (was e4f90dbc)
  // RM9.299: fridge redrawn (was e6a8bce6)
  ["836c46b92bbf9f08640ab2b0c845ea264db0bb1f384ace87568880cff0893246", "examples/courtyard-house.arch"],
  ["98ddb6f8b805c247fa5b36ded98043584616114f18ba9f59f29d8e3300bf317f", "examples/furnished-flat.arch"], // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was b5188a34)
  ["22949af166f83c1bb014792294aa7bef1e930e9a3dfcb704f61901c3f9972650", "examples/gallery-l.arch"],
  ["e790a2d8c118b06bdbeea82c61456d383f94e3385a484a93531291221c8cdc70", "examples/garden-house.arch"], // RM9.299: dryer, fridge redrawn (was 065a05ff)
  // RM9.299: fridge redrawn (was e31bd732)
  ["9a2f3534ece73238e5c90d0c6c72d0233365fd1f1fbbb980daa4722082b05b24", "examples/garden-loft.arch"],
  ["9c421fb0e36afba7711e384068be90b52dc6ee9082e8ffd9f9c88b83de68685a", "examples/hexagon-pavilion.arch"],
  // RM9.299: dishwasher, dryer, fridge redrawn (was 11d02fc0)
  ["a02f7c91740fbc18d78fcce1e5fab77dc6ac4c0a238498b4ee9b7f72da5191d0", "examples/hillside-villa.arch"],
  ["b5f12eb41bdf007abfdcf33bf3348d67d0eb381d8760e5a4adb1553745716572", "examples/imports.arch"],
  ["1c1b50a07ea70a3f973ff16740512432efda9ce9678e7d4c550b57ffab2b1b7b", "examples/knob-flat.arch"],
  // RM9.299: fridge redrawn (was 1b3de0af)
  ["1f75d3446bdbfbfd9d167f1d32f52ce1ef3109993fa21d6d8273552d69acfda8", "examples/laneway-house.arch"],
  // RM9.299: fridge redrawn (was 90d1377d)
  ["e74f5d4553525203be21da2cece7882643db2db3256873fb6976f7a9e341c49c", "examples/library.arch"],
  ["c2398a6ff2582768111df7fd9ef8d0d7e9c56ea112b16f17c11216216f278f46", "examples/materials.arch"],
  ["0a22b195f2365cd493d6a757dc68e660cab82bd7454ad71a50ac61129f5b99ee", "examples/museum-wing.arch"],
  ["f2f259fc28d02da0a1dc793d640f64ae7dd0aed81d56553fe2ad565cdb12716d", "examples/museum-wings.arch"],
  ["6b52488585a1711b5aed3f796f581c3d43cdd7197afb5fe5016524c0575796bf", "examples/museum.arch"],
  ["14f784bbc0e84e870fd17baeb4cf8c9f209cf1b13806dabd6fc0042202f02f1a", "examples/one-room.arch"],
  ["6f0189c3dcf57fcf7ce0152a88578d56e729e0a28ecf0bbb7e0628c1a591222d", "examples/parametric.arch"],
  // RM9.299: fridge redrawn (was af784f78)
  ["039c3641f5d2433e5882cd40c7be3461aa3544bec0461716765159864eb28ef6", "examples/practice-office.arch"],
  // RM9.299: fridge redrawn (was ff6bc6f9)
  ["0168818c81e5597b93175d3bc0331d798004cc6b9cc83321b2292a750c9427f0", "examples/relational.arch"],
  // RM9.299: fridge redrawn (was 8c6d3ef3)
  ["3622d1ec78e2f83237b02043e73b1f4bc36c70fe064b74ec2a6877b10f424f8c", "examples/remodel.arch"],
  ["e9ec0975734db25c8a2e2b46a0edacb94c38f0a617a1fbfd23819d959ff3c8ba", "examples/sheet-notes.arch"],
  // RM9.299: fridge redrawn (was f9f4f0c6)
  ["1e8405157708a8f50f5a73d1926364ca23847acae1433cccf6d62a6c78339495", "examples/studio.arch"],
  // RM9.299: fridge redrawn (was 9c1a09ed)
  ["3280a00f748e98416442c3570614d371c401b0280c394810470bdcedbc8d30b8", "examples/terrace-row.arch"],
  ["e2650d1ae0d2a7d9f73082f99377b8f9adf965a6ca1fb36415d205384d1a8190", "examples/themed.arch"],
  // RM9.299: fridge redrawn (was fbc79fae)
  ["fc2f847ffc7c6ab81da75e7de403af6d19a3a7f413583b7ea85f8fc61a3f0edd", "examples/tiny-house.arch"],
  // RM9.299: fridge redrawn (was 83127768)
  ["42400fb12a624b811bf4bb0f109c4099764ffb491c8f628684bfc6ee1cac4bcc", "examples/townhouse.arch"],
  ["adec7405168864e02b506918f65d67887eebc8b0c69090bcd8d88414e96d8a39", "examples/transit-hall.arch"],
  ["6d5968b404385c056178aad476d810dfaac95a69263663ef52f4b21b44826239", "examples/turning-stair.arch"],
  // RM9.299: fridge redrawn (was 2f57a225)
  ["0952032d05302888154dd0c90dc15034dc9b8ac4ed726be4fd89594707e88710", "examples/two-bed.arch"],
  // RM9.299: fridge redrawn (was bb2b156a)
  ["96a43a77661c1969d8e07358c26d09e0d69a18cd995dd571beb3259fed1647ec", "examples/two-storey.arch"],
  ["16abd04dcd0c9aac4fe64cc96c90f3d79aba8a2def51ec325a374dea4075f67d", "test/fixtures/roof-planes/entry-canopy.arch"],
  ["1d8f3940588b712cc53f73e5c58796989680ff1e005fb1b624620d4a5f0c316b", "test/fixtures/roof-planes/gable-room.arch"],
  [
    "3faa7a4844d9fb2d0c5978e4ae28cfe2674ec6d3954fd077db69749b41c35eb4",
    "test/fixtures/roof-planes/measured-living-room.arch",
  ], // RM9.210
  ["b863e927fbdce469d07f089033ec4457d9c59a3d68615e55e9bea82ad510754d", "inline:gable-ceiling"],
  ["b863e927fbdce469d07f089033ec4457d9c59a3d68615e55e9bea82ad510754d", "inline:gable-ceiling-flat"],
  ["260b0d9f3b78113d0f2019c9619247137288cca57d7e8acf5831f686ad94d35a", "inline:mono-ceiling-flat"],
  ["dc6eed061af4df75eb55c7033faad9ed57956933f8554f677d52b5e27e68eb01", "inline:constructed-section-degrees"],
  ["d72272cedf22473fb503c781012fee0646cdba7aea41cdbf15738e49e54a9e10", "inline:polygon-rise"],
  ["24d4c94001ecebdfe1d2b7862127f8b2b6a3d755ff4a5db766ef192b491fe320", "inline:refused-kneewall"],
  ["ded4bab0782f1764e8c6ae7f8b1347292d0e6974591d526ccdef94c8d8762519", "inline:refused-collar"],
  ["394f29eaa0da069799c5d794e06791023cc9a5303fc7f7dc219be7b373512bd2", "inline:slope-as-names"],
  ["60317dad26be4a8ba124ca4be0259574625f2bffc61b173ebd2b71b5d4b54194", "inline:slope-reassigned-after-roof"],
  ["d1c3d1255461894eb36af9210cc2f6b6d50a02b124869c5e6c130f923e2928b8", "inline:slope-called-after-roof"],
  ["afa9482a29b016126b36e4c2b82efed65a1fa8268bf6a5855ece25a719212123", "inline:slope-after-flat"], // RM9.146 (was 26f5a7ea): its `E_PARSE.expected` gains `roof_window`, a new statement keyword; taking it back out of every `expected` gives 26f5a7ea · then roof status (was 4c4e57b2): its `E_PARSE.expected` gains `status`, a new roof clause; taking it back out of every `expected` gives 4c4e57b2
  ["37dc8f5e3bc2b392e39b2d925957215ec4d964ef0cbd5cc4124816a610738527", "inline:malformed-after-ceiling"], // RM9.146 (was 0224ab7e): its `E_PARSE.expected` gains `roof_window`, a new statement keyword; taking it back out of every `expected` gives 0224ab7e · then roof status (was 2b38132b): its `E_PARSE.expected` gains `status`, a new roof clause; taking it back out of every `expected` gives 2b38132b
  ["140183546f4f7a7db2de167bf55e10c883ff26a2c72027201e3e12a58f4731bd", "inline:placed-gable-turned"],
  ["5132b815de854d02e960ea2fb43dc7a72b2b0bfec6a3cc0c40dfd3f95b983007", "inline:collar-edge-snap"],
  ["a59352f5d0e9f71960c0cc0ca42b906d55c94fdced588d04343961f1efb5a6ef", "inline:attic-before"],
  ["a59352f5d0e9f71960c0cc0ca42b906d55c94fdced588d04343961f1efb5a6ef", "inline:attic-flat-2000"],
  ["06bc5ca1864f490a1372a33ef52b187b64f33563614619fe7da3497c41470d6e", "inline:attic-partition-void"],
  ["5222d8222f5bd4819992235ab7764683918a6cb4d8de80beb516effb45e7ad43", "inline:attic-partly-covered"],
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
