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

import { withoutExpect } from "./helpers/without-expect.js";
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
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 8b38509c).
  ["de05bd0080ebc4968472f4e05406e0c6626636847de57a6f8a3d737753bc399d", "examples/accessible.arch"],

  // RM9.630: parallel jambs on curved doorways (was 2b13cc28).
  ["01489fc508b949f4ab8c562398f8f35894c959de46993cca23bd0bbdaa26cb6b", "examples/aquarium.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 87c00670)

  // RM9.458: `depends` lists what a room in a `strip` reads (`on`, `params`); owner agreed 2026-12-24 (was 0da97f1c)
  ["4476ab1871ddc63037064bdc3dc355cefafb463d6492433d4a70b1a2aa49d255", "examples/attached.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 129354fe). RM9.299: fridge redrawn (was f921f806)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 2f138ed2).
  ["4d1b5638fd57b2bed53f89cb9d0e40fa60a15b82854a45c3e88595c16dc5c9f8", "examples/bungalow.arch"], // RM9.949 (was 2f138ed2)

  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 0cabcede).
  ["2a7dfa970631549abbf75a3ac74fda6a0fac4e6d1dccf554e0fec2d04f235392", "examples/classroom-block.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 6f500943). RM9.510: a free wall end stops on its last point (was fa8be947). RM9.542: classroom-block's first pupil pan stands 25 mm along its wall (was dd094d6b)

  // RM9.667: round deducted stamps once (was 414f15c3).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was c7e961c5).
  ["befa18c977553f5de5eb9f724bf061d61c04515e7a192f8332b49edaf49a2010", "examples/clinic.arch"], // RM9.949 (was c7e961c5); RM9.621: the wall-thickness figures leave the floor for one line of words (was 598648f9)

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 664d8bbc). RM9.299: fridge redrawn (was 924c0e21)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 1687b82a).
  ["af976da337dce14c80e600b6e65c8a350a7567fd7c55ea3e6a57c8373710dae4", "examples/corner-cafe.arch"],

  // RM9.347: courtyard-family bedroom window moved along the wall (was cf283b7f).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 0359d41f).
  ["e7eaf3ee5ab80c85c79aa4e8bdddfdb5cadad159f7ffef2adbd6fd20ab48e4e2", "examples/courtyard-family.arch"], // RM9.949 (was 0359d41f); RM9.299: fridge redrawn (was e4f90dbc). RM9.299: bunk_bed and crib redrawn (was 5b8a15c3); RM9.613: a door onto a walled-in court is no entrance (was fdd5bd0d)

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was e135049b). RM9.299: fridge redrawn (was e6a8bce6)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was ee5d752e).
  ["e382bb6b671871b038fd4ef4b0f552f8a312bfefb113bd5e1aa18100f4a6468a", "examples/courtyard-house.arch"], // RM9.949 (was ee5d752e)

  // RM-D488: `detourRatio` counts from the door's inner wall face (was 58a9de13).
  ["b10a7ee31e98c03593b8f44bc2cb5df19f30892f20bc86bddbc0767ba1d90bfe", "examples/furnished-flat.arch"], // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was b5188a34). RM9.299: vanity redrawn (was 0f89ef77); RM9.299: the bidet redrawn (was 0e77c20c)

  // RM9.667: round deducted stamps once (was 812c3526).
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 06b8cc4b).
  ["e832ba7724f529d2cf1bc5be62a1dc50e52abdbdf5b6178988761b9bddad5409", "examples/gallery-l.arch"], // RM9.820: overall size rounded to 0.01 mm (was 06b8cc4b). RM9.621: the wall-thickness figures leave the floor for one line of words (was 22949af1)

  // RM9.667: round deducted stamps once (was 1173c14c).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 425d440b).
  ["406f9917c988649c305e9f11607244b32bb2724959eccc3b5e7751686e0c8d37", "examples/garden-house.arch"], // RM9.949 (was 425d440b); RM9.735: pool fence over lawn (was 26711f13). RM9.299: dryer, fridge redrawn (was 065a05ff). RM9.299: the bicycle redrawn (was 95168deb)

  // RM9.299: fridge redrawn (was e31bd732)
  ["39a09c0d56f1bbc0a9b90f661a04f90352bc339ccbe5b278e1455e50c48dfa75", "examples/garden-loft.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 059c664d). RM9.438: example source edited (was 14b30258)

  // RM9.630: parallel jambs on curved doorways (was 5a455658).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was cd0be840).
  // RM9.1103: this example's sliding door writes `slide right` (was 1a88d93f).
  ["8c6f0aadf905bc5a704bcae2347c7d3459a59c30a47370d4f4a7a6981badbc47", "examples/hexagon-pavilion.arch"], // RM9.949 (was cd0be840); RM9.789: `clearances` measures a curved door at the door, or says it cannot (was 41d5546c). RM9.609: hexagon-pavilion's east and west partitions run into the drum (was 9d45efcd). RM9.510: a free wall end stops on its last point (was 07ab7d29). RM9.367: remove duplicate φ6000 (was 9c421fb0)

  // RM9.1013: a `sofa_l` is checked by the L it draws (was eedadfa6). RM9.621: the wall-thickness figures leave the floor for one line of words (was 87c812dd). RM9.299: dishwasher, dryer, fridge redrawn (was 11d02fc0)
  // RM9.936 (RM-D487, was 5853b8e1): hillside-villa's garage is 200 mm short of two bays and says `expect`.
  // RM9.949 (was 4ed0b95c): a sliding door is read by its one moving panel, or the example door changed.
  // RM9.820 (was 4ed0b95c): overall size rounded to 0.01 mm.
  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was 97260fac).
  // RM9.1069: the opening over a stair is drawn over it (was 3417f927).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 5853b8e1).
  // RM-D488: `detourRatio` counts from the door's inner wall face, on the tree joined with the third batch's paint order (RM9.1069) (was 6d15808c).
  ["1f85ce7ffa3d62369e846415691cfafed47f2b7ce02e8435070c260f4b05700b", "examples/hillside-villa.arch"],

  ["b5f12eb41bdf007abfdcf33bf3348d67d0eb381d8760e5a4adb1553745716572", "examples/imports.arch"],

  // RM9.347: knob-flat bedroom window moved to the right wall (was 96095e48).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was f6c04135).
  ["2d15670c726b31d0c8de90387b0f1c79fbec4af88ca07236ea721aa99471fc4d", "examples/knob-flat.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 1c1b50a0)

  // RM9.299: fridge redrawn (was 1b3de0af)
  // RM9.458: `depends` lists what a room in a `strip` reads (`on`, `params`); owner agreed 2026-12-24 (was 215f35cf)
  ["732728fb54694d61fbb0d3466e23504927c66e514174d682d0f40e4ab33f12d2", "examples/laneway-house.arch"], // RM9.949 (was b446dbbb); RM9.621: the wall-thickness figures leave the floor for one line of words (was 20cb90bd). RM1.5b: the north arrow's last decimal rounds a half away from zero (was 47890b83)

  // RM9.299: fridge redrawn (was 90d1377d)
  // RM9.630: parallel jambs on curved doorways (was 98bf2104).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was f6bdb0ac).
  ["c0fe465f55215927b8d47549a170e366c0b823909c97efff0957c7390676da48", "examples/library.arch"], // RM9.789: `clearances` measures a curved door at the door, or says it cannot (was 98bb83e7). RM9.621: the wall-thickness figures leave the floor for one line of words (was 515142ca). RM9.367: remove duplicate R8000 and φ16000 (was 220417b4)

  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was 397a6fae).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 7ca85f3c).
  ["961861fc797094e4c8c026fd062a305bade7fa0b6274fb8c126177d2ea7a406c", "examples/materials.arch"], // RM9.949 (was 7ca85f3c); RM9.621: the wall-thickness figures leave the floor for one line of words (was 1edaa9d2). RM9.424: the corner of two walls is mitred (was c2398a6f); RM9.460: bbox_outer follows the drawn corner; owner agreed 2026-12-25 (was 90ec665d)

  // RM-D488: `detourRatio` counts from the door's inner wall face (was 6eed412c).
  ["09f08901c79267bcf2a4e1bc2788a468902bd6d94adb56a5173b150a3478b2a1", "examples/museum-wing.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 0a22b195)

  // RM-D488: `detourRatio` counts from the door's inner wall face (was bb8f697f).
  ["d08cee61998dc0faedfd69fa8ba3414b64a644c28fdb3c10fd741880e7ad9a6f", "examples/museum-wings.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 226638b2). RM1.3c: museum-wings' two main leaves are one doorway (was f2f259fc)

  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 8100991e).
  ["b2d46bb87665c7748ff85d8e98c07d00adfe8b11f12f23efcffea485313f5a3e", "examples/museum.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 6b524885)

  ["14f784bbc0e84e870fd17baeb4cf8c9f209cf1b13806dabd6fc0042202f02f1a", "examples/one-room.arch"],

  ["6f0189c3dcf57fcf7ce0152a88578d56e729e0a28ecf0bbb7e0628c1a591222d", "examples/parametric.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 64b450e5). RM9.299: fridge redrawn (was af784f78)
  // RM9.667: round deducted stamps once (was 635ca1b7).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 681b4a7a).
  ["21d820ab86dacf998e368f2d12415b9d8fbea61156cab150d280100cc8b4375c", "examples/practice-office.arch"],

  // RM9.299: fridge redrawn (was ff6bc6f9)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 293379db).
  ["05e32b1c72d25b86185abbfde6d69c755e88dad1ed5336d71067b0cf53c2d6e9", "examples/relational.arch"],

  // RM9.299: fridge redrawn (was 8c6d3ef3)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was c31b9478).
  ["5646d0affb4f64253046c19723761088ab82d1446dea2d7fc6f8fc24004d3e6a", "examples/remodel.arch"],

  ["8f2d62d4ef2efa6f0b2f6e6b250733eb633fd0c2ac559bb93f1b66c272a2b578", "examples/sheet-notes.arch"], // RM9.949 (was e0282014); RM9.621: the wall-thickness figures leave the floor for one line of words (was e9ec0975)

  // RM9.299: fridge redrawn (was f9f4f0c6)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was da5fcbd5).
  ["1587195116fbeb0394071f85b38f3afb4a78abd144a473298959f631d178fed3", "examples/studio.arch"],

  // RM9.299: fridge redrawn (was 9c1a09ed)
  // RM9.667: round deducted stamps once (was cd71a04f).
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 2d74db66).
  ["546e03fcf88cdb3ce36b0575ca65669e42d21e8182d46bc38cfd06285a836da5", "examples/terrace-row.arch"], // RM9.949 (was 2d74db66); RM1.5b: the north arrow's last decimal rounds a half away from zero (was 036bc363)

  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 325e87a2).
  ["19acbd0bdcfa7f6d9618a90d732716ad4c567e1ed7390ebab82cdd91687811e3", "examples/themed.arch"], // RM1.5b: a printed negative half rounds away from zero (was e2650d1a)

  // RM9.299: fridge redrawn (was fbc79fae)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 28c6e60e).
  ["70c761ccb7d30d3eebe9f22d8b65b659c7b69718a77dfe9ae144294693c06e7d", "examples/tiny-house.arch"], // RM9.438: example source edited (was 8a24f719)

  // RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was 2529c5a9). RM9.299: fridge redrawn (was 83127768)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 5732b854).
  ["042a47e540b22c8d6b40fd4a3f00201ca0fa492036fc9b6a2842f878254b8d59", "examples/townhouse.arch"], // RM9.949 (was 5732b854)

  // RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was f04a006f). RM9.458: `depends` lists what a room in a `strip` reads (`on`, `params`); owner agreed 2026-12-24 (was adec7405)
  // RM9.651: 65.475 m² rounds to 65.48 in the unpaid zone and adds 0.01 to both totals (was 9d686bd2).
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was fb015da0).
  ["72f46f93779467d7fa966ba7b5c4676f154b5ad286a3344ebfff8809e39dc162", "examples/transit-hall.arch"], // RM9.949 (was fb015da0)

  // #2264: `stairs` landings gain `after_riser`, `level_mm`, `level_omitted`; owner agreed 2026-12-24 (was 6d5968b4)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was af0ce49c).
  ["6f76f56e52429dc8874f6e378e7c18c5d9ec116a3be429c6bd54adde52b67bd4", "examples/turning-stair.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was f011d7f1). RM9.516: a default sill is marked `sill_default` (was c3d992e1)

  // RM9.299: fridge redrawn (was 2f57a225)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was b820e6b5).
  ["813d88dd47aec5b4462ce4a0883b162485d56911c180750b6ba656600af70b6b", "examples/two-bed.arch"],

  // RM9.299: fridge redrawn (was bb2b156a)
  ["84628d147fc3bb75c67ae9aa3d016b5ba69d05a041077c989d0c9f3ce932660f", "examples/two-storey.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was c3e47a05). RM9.516: a default sill is marked `sill_default` (was 790222dc). RM9.438: example source edited (was d78f7e11)

  ["16abd04dcd0c9aac4fe64cc96c90f3d79aba8a2def51ec325a374dea4075f67d", "test/fixtures/roof-planes/entry-canopy.arch"],

  ["1d8f3940588b712cc53f73e5c58796989680ff1e005fb1b624620d4a5f0c316b", "test/fixtures/roof-planes/gable-room.arch"],

  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 5194d291).
  [
    "110669a0dfa4701767e05bdeb21a5b5553e79c1f5f44fbd1ea3066121f58876e", // RM9.516: a default sill is marked `sill_default` (was 3faa7a48)
    "test/fixtures/roof-planes/measured-living-room.arch",
  ], // RM9.210

  ["b863e927fbdce469d07f089033ec4457d9c59a3d68615e55e9bea82ad510754d", "inline:gable-ceiling"],

  ["b863e927fbdce469d07f089033ec4457d9c59a3d68615e55e9bea82ad510754d", "inline:gable-ceiling-flat"],

  ["260b0d9f3b78113d0f2019c9619247137288cca57d7e8acf5831f686ad94d35a", "inline:mono-ceiling-flat"],

  ["dc6eed061af4df75eb55c7033faad9ed57956933f8554f677d52b5e27e68eb01", "inline:constructed-section-degrees"],

  ["d72272cedf22473fb503c781012fee0646cdba7aea41cdbf15738e49e54a9e10", "inline:polygon-rise"],

  ["24d4c94001ecebdfe1d2b7862127f8b2b6a3d755ff4a5db766ef192b491fe320", "inline:refused-kneewall"],

  ["ca33ce7e59d584233983c63a44ccb4b26d0b1254a767c0cf51d08b0859025073", "inline:refused-collar"], // RM9.464 (was ded4bab0): only the refusal's sentence moved, "must lie above `ceiling`" to "must lie no lower than `ceiling`"; swapping it back gives ded4bab0

  // RM9.718 (was 394f29ea). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was dd99f02a). W_HABITABLE_NO_WINDOW hint only.
  ["cbf78f91ca4a219159e04c344150f915bd34205cc1b33ccfbf5b0459f352d5a2", "inline:slope-as-names"],

  ["60317dad26be4a8ba124ca4be0259574625f2bffc61b173ebd2b71b5d4b54194", "inline:slope-reassigned-after-roof"],

  ["d1c3d1255461894eb36af9210cc2f6b6d50a02b124869c5e6c130f923e2928b8", "inline:slope-called-after-roof"],

  // AF12b (was afa9482a, now cfdb90d9): `expect` can start a plan statement here. Removing it from `E_PARSE.expected` restores the old digest.
  ["cfdb90d96114a3dc584751f7312ea244feb9e666d1b5836d2fc82abcdb0c85ce", "inline:slope-after-flat"], // RM9.146 (was 26f5a7ea): its `E_PARSE.expected` gains `roof_window`, a new statement keyword; taking it back out of every `expected` gives 26f5a7ea · then roof status (was 4c4e57b2): its `E_PARSE.expected` gains `status`, a new roof clause; taking it back out of every `expected` gives 4c4e57b2

  // AF12b (was 37dc8f5e, now ba14490d): `expect` can start a plan statement here. Removing it from `E_PARSE.expected` restores the old digest.
  ["ba14490d5811b115b0c27284979e1d8f5a7812d3cda54248cabdc55d160c6d4a", "inline:malformed-after-ceiling"], // RM9.146 (was 0224ab7e): its `E_PARSE.expected` gains `roof_window`, a new statement keyword; taking it back out of every `expected` gives 0224ab7e · then roof status (was 2b38132b): its `E_PARSE.expected` gains `status`, a new roof clause; taking it back out of every `expected` gives 2b38132b

  ["1401e3c0535298b1f9de9dc73ac616b3cb44bb9e6ced488bcd19a450cc97484f", "inline:placed-gable-turned"],

  // RM9.718 (was 5132b815). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was aa97adb6). W_HABITABLE_NO_WINDOW hint only.
  ["9852352d01491423e6680af0dc06211d9f48b553826df32bb0eaed445d00a2c9", "inline:collar-edge-snap"],

  ["a59352f5d0e9f71960c0cc0ca42b906d55c94fdced588d04343961f1efb5a6ef", "inline:attic-before"],

  ["a59352f5d0e9f71960c0cc0ca42b906d55c94fdced588d04343961f1efb5a6ef", "inline:attic-flat-2000"],

  ["bfc6d407e1ed395b962afb9979678cbc355b79705bb4e7ac6486eebdeebb3c7e", "inline:attic-partition-void"], // RM9.510: a free wall end stops on its last point (was 06bc5ca1).

  ["efc6a7cba3ce25d4d750867eea50cc466bde4c388160195b0b112d630156c0fc", "inline:attic-partly-covered"], // RM1.5b: a printed negative half rounds away from zero (was 5222d822)
];

const ROWS = new Map(headroomLawRows(ROOT).map((r) => [r.name, r]));

suite("headroom fact — the byte-identity law with the fact off", () => {
  it.each([
    ["inline:slope-after-flat", "afa9482a29b016126b36e4c2b82efed65a1fa8268bf6a5855ece25a719212123"],

    ["inline:malformed-after-ceiling", "37dc8f5e3bc2b392e39b2d925957215ec4d964ef0cbd5cc4124816a610738527"],
  ])("%s: restores the pre-expect digest", (name, was) => {
    const row = ROWS.get(name)!;
    const world = row.dir ? makeNodeWorld(row.dir) : undefined;
    expect(headroomLawDigest(withoutExpect(API), row.src, world)).toBe(was);
  });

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
