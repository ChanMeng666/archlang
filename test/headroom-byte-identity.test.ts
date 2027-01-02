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
  ["8b38509c80545ae419b96083f6cc9f1fcd89e429ba665d2e863a9790452977d0", "examples/accessible.arch"],

  // RM9.630: parallel jambs on curved doorways (was 2b13cc28).
  ["01489fc508b949f4ab8c562398f8f35894c959de46993cca23bd0bbdaa26cb6b", "examples/aquarium.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 87c00670)

  // RM9.458: `depends` lists what a room in a `strip` reads (`on`, `params`); owner agreed 2026-12-24 (was 0da97f1c)
  ["4476ab1871ddc63037064bdc3dc355cefafb463d6492433d4a70b1a2aa49d255", "examples/attached.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 129354fe). RM9.299: fridge redrawn (was f921f806)
  ["831ed7ea45a100a135b5d760d5992106cce29a033b8837f0e095185486e9eece", "examples/bungalow.arch"], // RM9.949 (was 2f138ed2)

  ["0cabcede722030f38cb5057f22924cc7778b93870728ed86fa1d5baebeafd30d", "examples/classroom-block.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 6f500943). RM9.510: a free wall end stops on its last point (was fa8be947). RM9.542: classroom-block's first pupil pan stands 25 mm along its wall (was dd094d6b)

  // RM9.667: round deducted stamps once (was 414f15c3).
  ["e1601e3da15a609328bbff342cbf621e019a383fcb0dbd5092b7a116af9211a7", "examples/clinic.arch"], // RM9.949 (was c7e961c5); RM9.621: the wall-thickness figures leave the floor for one line of words (was 598648f9)

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 664d8bbc). RM9.299: fridge redrawn (was 924c0e21)
  ["1687b82a6a8a2d6bc5c01226dec6bfca179ea4a22bde7251d1229d04e55175f1", "examples/corner-cafe.arch"],

  // RM9.347: courtyard-family bedroom window moved along the wall (was cf283b7f).
  ["aa00ba362cc92ebb13962085b4fb5a93bc81202822343891a0518927258d4c0e", "examples/courtyard-family.arch"], // RM9.949 (was 0359d41f); RM9.299: fridge redrawn (was e4f90dbc). RM9.299: bunk_bed and crib redrawn (was 5b8a15c3); RM9.613: a door onto a walled-in court is no entrance (was fdd5bd0d)

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was e135049b). RM9.299: fridge redrawn (was e6a8bce6)
  ["c41147a3a67fc6a8a5a4245fad5bc6b5edc50cfa28c7bfab3105a80d661afce0", "examples/courtyard-house.arch"], // RM9.949 (was ee5d752e)

  ["58a9de130749264f07bef13c669effd44ecf8ef13c4929457da3e4dd2bc9a415", "examples/furnished-flat.arch"], // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was b5188a34). RM9.299: vanity redrawn (was 0f89ef77); RM9.299: the bidet redrawn (was 0e77c20c)

  // RM9.667: round deducted stamps once (was 812c3526).
  ["3693f4391aa0fc183b52fb2f5b66800f3ec494ee981132872c8dfbcd25730256", "examples/gallery-l.arch"], // RM9.820: overall size rounded to 0.01 mm (was 06b8cc4b). RM9.621: the wall-thickness figures leave the floor for one line of words (was 22949af1)

  // RM9.667: round deducted stamps once (was 1173c14c).
  ["40e617634f21d55d3a36b9251a67354e6a35a0f7149e9f32ff07013f35cb323d", "examples/garden-house.arch"], // RM9.949 (was 425d440b); RM9.735: pool fence over lawn (was 26711f13). RM9.299: dryer, fridge redrawn (was 065a05ff). RM9.299: the bicycle redrawn (was 95168deb)

  // RM9.299: fridge redrawn (was e31bd732)
  ["39a09c0d56f1bbc0a9b90f661a04f90352bc339ccbe5b278e1455e50c48dfa75", "examples/garden-loft.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 059c664d). RM9.438: example source edited (was 14b30258)

  // RM9.630: parallel jambs on curved doorways (was 5a455658).
  // RM9.1120: hexagon-pavilion's witness lines start at its corners (was a9a998fa).
  ["c1472ae6dc85b3bd30334034ef172bfbfa7576d02d7a0c3955c2d9693bc97f66", "examples/hexagon-pavilion.arch"], // RM9.949 (was cd0be840); RM9.789: `clearances` measures a curved door at the door, or says it cannot (was 41d5546c). RM9.609: hexagon-pavilion's east and west partitions run into the drum (was 9d45efcd). RM9.510: a free wall end stops on its last point (was 07ab7d29). RM9.367: remove duplicate φ6000 (was 9c421fb0)

  // RM9.1013: a `sofa_l` is checked by the L it draws (was eedadfa6). RM9.621: the wall-thickness figures leave the floor for one line of words (was 87c812dd). RM9.299: dishwasher, dryer, fridge redrawn (was 11d02fc0)
  // RM9.936 (RM-D487, was 5853b8e1): hillside-villa's garage is 200 mm short of two bays and says `expect`.
  // RM9.949 (was 4ed0b95c): a sliding door is read by its one moving panel, or the example door changed.
  // RM9.820 (was 4ed0b95c): overall size rounded to 0.01 mm.
  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was 97260fac).
  // RM9.1069: the opening over a stair is drawn over it (was 3417f927).
  ["6d15808c556fc1f31abcc1894330660adcbf1644436e42c9ec6aff07fd4960b2", "examples/hillside-villa.arch"],

  ["b5f12eb41bdf007abfdcf33bf3348d67d0eb381d8760e5a4adb1553745716572", "examples/imports.arch"],

  // RM9.347: knob-flat bedroom window moved to the right wall (was 96095e48).
  ["f6c04135f80499b85279002f571f11f79f035ed9c262e06aae7f428011e4b1ae", "examples/knob-flat.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 1c1b50a0)

  // RM9.299: fridge redrawn (was 1b3de0af)
  // RM9.458: `depends` lists what a room in a `strip` reads (`on`, `params`); owner agreed 2026-12-24 (was 215f35cf)
  ["732728fb54694d61fbb0d3466e23504927c66e514174d682d0f40e4ab33f12d2", "examples/laneway-house.arch"], // RM9.949 (was b446dbbb); RM9.621: the wall-thickness figures leave the floor for one line of words (was 20cb90bd). RM1.5b: the north arrow's last decimal rounds a half away from zero (was 47890b83)

  // RM9.299: fridge redrawn (was 90d1377d)
  // RM9.630: parallel jambs on curved doorways (was 98bf2104).
  ["f6bdb0ac9f170bdec7b5b3052d3b2d141b18b9b0e8ab2e51e59dc322111552c6", "examples/library.arch"], // RM9.789: `clearances` measures a curved door at the door, or says it cannot (was 98bb83e7). RM9.621: the wall-thickness figures leave the floor for one line of words (was 515142ca). RM9.367: remove duplicate R8000 and φ16000 (was 220417b4)

  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was 397a6fae).
  ["73020f66f107adedeeccfd7bb3ee349b2ba4540160f2adb4ad28263c3ae1696c", "examples/materials.arch"], // RM9.949 (was 7ca85f3c); RM9.621: the wall-thickness figures leave the floor for one line of words (was 1edaa9d2). RM9.424: the corner of two walls is mitred (was c2398a6f); RM9.460: bbox_outer follows the drawn corner; owner agreed 2026-12-25 (was 90ec665d)

  ["6eed412cfcfa92be047630991616c33a1c74c4c3903e61666d1d631738353c22", "examples/museum-wing.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 0a22b195)

  ["bb8f697f4f73e081b70ae203e05c5aa3a32b2bf346254571d7ac29e2e541c6d9", "examples/museum-wings.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 226638b2). RM1.3c: museum-wings' two main leaves are one doorway (was f2f259fc)

  ["8100991ee3c44e801fe836d2bb4f3a7ac2e6b836534692be86ec65352bba61c4", "examples/museum.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 6b524885)

  ["14f784bbc0e84e870fd17baeb4cf8c9f209cf1b13806dabd6fc0042202f02f1a", "examples/one-room.arch"],

  ["6f0189c3dcf57fcf7ce0152a88578d56e729e0a28ecf0bbb7e0628c1a591222d", "examples/parametric.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 64b450e5). RM9.299: fridge redrawn (was af784f78)
  // RM9.667: round deducted stamps once (was 635ca1b7).
  ["681b4a7a3776f0080a44bc5b835e8a7c6a5906a6c5c0f570aa68ca8d0e981789", "examples/practice-office.arch"],

  // RM9.299: fridge redrawn (was ff6bc6f9)
  ["293379db7a0c0a27e14d9da4a619e4a3371724abb82bbd7584153e35b161982c", "examples/relational.arch"],

  // RM9.299: fridge redrawn (was 8c6d3ef3)
  ["c31b9478c531b03efb66a1bac9101d5a732d56335daffedfb716755f33d33d23", "examples/remodel.arch"],

  ["8f2d62d4ef2efa6f0b2f6e6b250733eb633fd0c2ac559bb93f1b66c272a2b578", "examples/sheet-notes.arch"], // RM9.949 (was e0282014); RM9.621: the wall-thickness figures leave the floor for one line of words (was e9ec0975)

  // RM9.299: fridge redrawn (was f9f4f0c6)
  ["da5fcbd54df469db44fee9d28cd220d0d1295ce9dca08ff92a202bb413f8e2b2", "examples/studio.arch"],

  // RM9.299: fridge redrawn (was 9c1a09ed)
  // RM9.667: round deducted stamps once (was cd71a04f).
  ["59f5d232fbf425a3e73606a7348c8eb07ba0d3e208a678aae3b47fa0bcbcd3f0", "examples/terrace-row.arch"], // RM9.949 (was 2d74db66); RM1.5b: the north arrow's last decimal rounds a half away from zero (was 036bc363)

  ["325e87a2136e6c7ec5a62e026197bb088100a8d1a0aca74553464e224bb02098", "examples/themed.arch"], // RM1.5b: a printed negative half rounds away from zero (was e2650d1a)

  // RM9.299: fridge redrawn (was fbc79fae)
  ["28c6e60ebfc68af7bdd2f2b8e7c02385475c9f950ce916c99b3e383830c43a91", "examples/tiny-house.arch"], // RM9.438: example source edited (was 8a24f719)

  // RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was 2529c5a9). RM9.299: fridge redrawn (was 83127768)
  ["ef67ef2b8c4223fdd7a838b67dc8c5256a2c45bbefcbca8b419141a73e86efa0", "examples/townhouse.arch"], // RM9.949 (was 5732b854)

  // RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was f04a006f). RM9.458: `depends` lists what a room in a `strip` reads (`on`, `params`); owner agreed 2026-12-24 (was adec7405)
  // RM9.651: 65.475 m² rounds to 65.48 in the unpaid zone and adds 0.01 to both totals (was 9d686bd2).
  ["f34a43be1687bad4aa0cd7c2ef5328d5e625391f895dc0abc02573c0121e5ba0", "examples/transit-hall.arch"], // RM9.949 (was fb015da0)

  // #2264: `stairs` landings gain `after_riser`, `level_mm`, `level_omitted`; owner agreed 2026-12-24 (was 6d5968b4)
  ["af0ce49cf6b6ba7dd2709d02c05e861ec4b9d0b0f8b62f9738bbc8209eb896b2", "examples/turning-stair.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was f011d7f1). RM9.516: a default sill is marked `sill_default` (was c3d992e1)

  // RM9.299: fridge redrawn (was 2f57a225)
  ["b820e6b5dfc92957cdfae950be2447f894898326332fe6315d11eda29d89a106", "examples/two-bed.arch"],

  // RM9.299: fridge redrawn (was bb2b156a)
  ["84628d147fc3bb75c67ae9aa3d016b5ba69d05a041077c989d0c9f3ce932660f", "examples/two-storey.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was c3e47a05). RM9.516: a default sill is marked `sill_default` (was 790222dc). RM9.438: example source edited (was d78f7e11)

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
