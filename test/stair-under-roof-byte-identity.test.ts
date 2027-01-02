/**
 * A stair under the roof of a storey below (card RM9.298): the byte-identity law.
 *
 * It adds no syntax. A plan with no stair arriving under a roof carried up from a storey below draws, describes
 * and lints as it did: over {@link stairUnderRoofLawRows} (`test/helpers/stair-under-roof-law.ts`, every top-level
 * example and the five plans of the carried roof's law whose upper storey stands under a lower storey's roof
 * or writes its own), every storey's SVG, `describe()`, `lint()`, `compile().diagnostics`,
 * `describe --facts stairs`, `lintWithCoverage()`'s coverage document and the analysis steps `lint()` notes for
 * `reroll()` are what they were. No row has such a stair, which is asserted, not assumed.
 *
 * The digests were measured against `main`'s `src/` from before the change, that tree's compiler handed these
 * very rows and this very body.
 *
 * Proved able to fail, twice: with an `under_roof` printed on every `dir down` stop, carried roof or not
 * (`stairStepFacts` in `src/lint/stair-step-facts.ts`), the five examples with a stair to an upper storey go red
 * (`garden-house`, `hillside-villa`, `townhouse`, `turning-stair`, `two-storey`) and no other row; and with the
 * stair rule asking for the stairs under the roof on a storey none arrives on, which noted 3 more analysis steps
 * on each storey a roof is carried onto, the five inline plans go red and no other row.
 *
 * The steps include the label search, where columns were added and a second read removed (RM9.183), so a row can be the net of the two.
 *
 * A digest here moving is a finding to explain before it is a diff to re-measure.
 */

import { describe as suite, expect, it } from "vitest";
import { compile, describe as describePlan, lint, lintWithCoverage, resolvePlan } from "../src/index.js";
import { countAnalysisSteps } from "../src/analysis-steps.js";
import { carrier } from "../src/analyze/carried-roof.js";
import { stairArrivalsByStorey } from "../src/analyze/stair-headroom.js";
import { makeNodeWorld } from "../src/cli/io.js";
import { type StairLawApi, stairUnderRoofDigest, stairUnderRoofLawRows } from "./helpers/stair-under-roof-law.js";
import { GABLE_ATTIC } from "./tables/roof-storeys-plans.js";

const API: StairLawApi = {
  compile,
  describe: describePlan,
  lint,
  coverage: (src, opts) => lintWithCoverage(src, opts).coverage,
  lintSteps: (src, opts) => countAnalysisSteps(() => lint(src, opts)).steps,
};

/** `[row, digest]`, measured as the header says. */
// biome-ignore format: a row stays alone on its line, the one shape the secret scan reads as a digest row.
const BASELINE: [string, string][] = [
  // Keep a blank line between digest rows (corpus-digests.test.ts).
  // RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 958 to 1225, for the index's columns (was 2c14a8fa)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was e5ab913b).
  ["examples/accessible.arch", "f756b8fccef84a178ba1f5613d8890e54ea83045d2aaa6b4385964696eec0810"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was b2faf6f0). RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 5904 to 7021, for the index's columns (was bdc06201)
  // RM9.630: parallel jambs on curved doorways (was c59838a5).
  ["examples/aquarium.arch", "a3608721e7785994d51a756b51f206ba7ba138becc6e43f6fc9226de05e91602"],

  // RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 635 to 670, for the index's columns (was 351e1f23)
  ["examples/attached.arch", "c2af278cce4bf7a2932fc292e264e6712c1f5cea68c8e9b990680ea8ca1cc234"],

  // RM9.299: fridge redrawn (was 9972c649) — lint work on the new marks 5769 → 5808
  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 91589cd3). RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 5808 to 6693, for the index's columns (was a6b41bef)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 59eb119d).
  ["examples/bungalow.arch", "d5a0191f4156b1c86c89262dc463c5d2e71c2b88428884cd9fb6f655c1876b7c"], // RM9.949 (was 59eb119d)

  // RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 5557 to 7225, for the index's columns (was b91177db). RM9.600: 7225 to 7221, two free wall ends are indexed shorter
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 08e2b256).
  ["examples/classroom-block.arch", "6c1191e62fc2bba88d72e9fd22b2ab1c7b94eeadc6ae5b6134a326c9d82f4e26"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was e1379039). RM9.600 (decision on #2452): only the step count (was 5eae756e). RM9.510: a free wall end stops on its last point (was 3380e1d3). RM9.542: classroom-block's first pupil pan stands 25 mm along its wall (was f3640271)

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 0528cdd5). RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 7391 to 9042, for the index's columns (was 4b01d884)
  // RM9.667: round deducted stamps once (was 0d9296ba).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 3bba19c9).
  ["examples/clinic.arch", "46a66ddb28f8a7ad4078e0b769d0bd17ae8a1c5e869f70d40c2cdff0206d8f33"], // RM9.949 (was 3bba19c9)

  // RM9.299: fridge redrawn (was 83441bd6) — lint work on the new marks 3374 → 3381
  // RM9.621: the wall-thickness figures leave the floor for one line of words (was cdfb12f0). RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 3381 to 4351, for the index's columns (was 976188b7)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was ffe82ee6).
  ["examples/corner-cafe.arch", "c40c476c941c19cc79a3488098595ce027a713f3109ba86b7688b0cdc73fd9b2"],

  // RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 8754 to 10553, for the index's columns (was c306fb6e)
  // RM9.347: courtyard-family bedroom window moved along the wall (was b5e7a0b1).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was a578e10a).
  ["examples/courtyard-family.arch", "286bbc03fc6407f7cfdc4965616e83496529c77ab15b3b8084d948e1ff1344c4"], // RM9.949 (was a578e10a); RM9.299: fridge redrawn (was f11e589b) — lint work on the new marks 8726 → 8754. RM9.299: bunk_bed and crib redrawn (was b5a0fd53); RM9.613: a door onto a walled-in court is no entrance (was fffad0e2)

  // RM9.299: fridge redrawn (was f3d6ea5f) — lint work on the new marks 6056 → 6094
  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 00a6e0ff). RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 6094 to 7568, for the index's columns (was 305a1d90)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 1d9aa87d).
  ["examples/courtyard-house.arch", "a503e73411f7a65bfa77a2393fd2e3f4922e869ecc73297cb8c1c848c5c9e009"], // RM9.949 (was 1d9aa87d)

  // RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 4998 to 6234, for the index's columns (was 5ce7b3f0)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 764fa581).
  ["examples/furnished-flat.arch", "439dc84b43388f842d36c1696701d95280e37caf0f824cdea154c837698813a5"], // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 3c252a21) — lint work on the new marks 4999 → 4998. RM9.299: vanity redrawn (was ac07cb50); RM9.299: the bidet redrawn (was c33ace06)

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was b559225a). RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 470 to 769, for the index's columns (was 278e66da)
  // RM9.667: round deducted stamps once (was ddcdd97b).
  // RM9.820: overall size rounded to 0.01 mm (was 5e7e807c).
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 5e7e807c).
  ["examples/gallery-l.arch", "f7b510576b08679b488c3a93a471117440dbebd72e4efd1394ef0d64da5b9e1b"],

  // RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 14614 to 16313, for the index's columns (was 0731eb94)
  // RM9.667: round deducted stamps once (was 987f2b4d).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 8336fdbf).
  ["examples/garden-house.arch", "5c5cda295f1669dddd893b19ccc7aa4f6762b1b9578aa7aa266bddeb2c15f71e"], // RM9.949 (was 8336fdbf); RM9.735: pool fence over lawn (was e264999e). RM9.299: dryer, fridge redrawn (was a22be6d9) — lint work on the new marks 14605 → 14614. RM9.299: the bicycle redrawn (was 1bef36de)

  // RM9.299: fridge redrawn (was 3ce7c1a5) — lint work on the new marks 3152 → 3121
  // RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 3138 to 3735, for the index's columns (was 94614203)
  ["examples/garden-loft.arch", "d54fe13d4ec86cd38279e50238e3b94a2d8e09b28227eb8ddccfeb9ccdd07f81"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 88211fa6). RM9.438: example source edited (was 75cb61ec)

  // RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 577 to 662, for the index's columns (was cacc16da)
  // RM9.630: parallel jambs on curved doorways (was 35d9fc4b).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 5e915de2).
  // RM9.1103: this example's sliding door writes `slide right` (was 5b4c2459).
  ["examples/hexagon-pavilion.arch", "c54c0ac9732a804d6e60639489c75996a965c5e281105a916d6c089d111bda72"], // RM9.949 (was 5e915de2); RM9.789: skip oblique approaches (was c164eaee). RM9.609: hexagon-pavilion's east and west partitions run into the drum (was 2efefa7a). RM9.510: a free wall end stops on its last point (was d77b9df2). RM9.367: remove duplicate φ6000 (was 848edfc6)

  // RM9.1013: a `sofa_l` is checked by the L it draws (was fb08b04e). RM9.299: dishwasher, dryer, fridge redrawn (was a1c3842c) — lint work on the new marks 14239 → 14231
  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 0eec775a). RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 14231 to 17480, for the index's columns (was 742778c4)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 91b369b5).
  // RM9.936 (RM-D487, was 91b369b5): hillside-villa's garage is 200 mm short of two bays and says `expect`.
  // RM9.949 (was 97211582): a sliding door is read by its one moving panel, or the example door changed.
  // RM9.820 (was 97211582): overall size rounded to 0.01 mm.
  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was f519be66).
  // RM9.1069: the opening over a stair is drawn over it (was 5423685d).
  // RM-D488: `detourRatio` counts from the door's inner wall face, on the tree joined with the third batch's paint order (RM9.1069) (was 16ad8dd2).
  ["examples/hillside-villa.arch", "1453c5139f4bdbf7a70c50c53bd5a403f645f89796cea71e4611cfe4a66fee8d"],

  // RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 926 to 1157, for the index's columns (was 0d6e470b)
  ["examples/imports.arch", "0d2a0c75325dbcf30a42a0cacb581e5cdb46d2f8021687dec643a13bc86d5ebf"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was dc75c5f1). RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 2453 to 2998, for the index's columns (was 933918f9)
  // RM9.347: knob-flat bedroom window moved to the right wall (was 3878f3ce).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 2fffaac2).
  ["examples/knob-flat.arch", "2fafe628531e94970006279a6ed365b6537b4f3968d6df3e1b4c8ce18b4d5b01"],

  // RM9.299: fridge redrawn (was 1fd90218) — lint work on the new marks 2103 → 2139
  // RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 2139 to 2731, for the index's columns (was a726597b)
  ["examples/laneway-house.arch", "6746aa65b3e44e8e250e03a891d3805d38f7c15e58dbb29df728e55153c79c54"], // RM9.949 (was 6b59b8d6); RM9.621: the wall-thickness figures leave the floor for one line of words (was f6ac1cbe). RM1.5b: the north arrow's last decimal rounds a half away from zero (was 0cb4856a)

  // RM9.299: fridge redrawn (was 88d30042) — lint work on the new marks 7431 → 7541
  // RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 7534 to 10772, for the index's columns (was e038f310)
  // RM9.630: parallel jambs on curved doorways (was 54a7680e).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 74c02ebb).
  ["examples/library.arch", "016fa0c1d5332af574ca99df0a021c8d20be3ab8f439bd4cd3645ba14b16232a"], // RM9.789: measure axial approaches on the drum (was 14cddecc). RM9.621: the wall-thickness figures leave the floor for one line of words (was 1bb4d6c7). RM9.367: remove duplicate R8000 and φ16000 (was 2023cea3)

  // RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 2551 to 3249, for the index's columns (was c7adfe92)
  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was 3f710251).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 59df625f).
  ["examples/materials.arch", "5388d61c71e2ed7d2e13edd3495da64e19130aa90612ce4ef3b96f7ba516ebbc"], // RM9.949 (was 59df625f); RM9.621: the wall-thickness figures leave the floor for one line of words (was 425e7dae). RM9.424: the corner of two walls is mitred (was 22684d75); RM9.460: bbox_outer follows the drawn corner; owner agreed 2026-12-25 (was e75f66bf)

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 627bfd16). RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 570 to 883, for the index's columns (was d1f08413)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 9814ce28).
  ["examples/museum-wing.arch", "726593f6755ede20ade35c5ca7f89a4c20343925beeec5e6aa8d8dcc0e9a9282"],

  // RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 1695 to 2500, for the index's columns (was d684dc60)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 889646f5).
  ["examples/museum-wings.arch", "90bbf79b350e26b10f9e3450bf7f5575ed580849c5da63aae68d71ac2844ad85"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was e23a2a8d). RM1.3c: museum-wings' two main leaves are one doorway (was 39843440)

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was f0eae19c). RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 5033 to 6524, for the index's columns (was 570fba94)
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was d230c713).
  ["examples/museum.arch", "50b6530d4d8c36f05943898d5af07a0d5ab0757bc133b8a3fedbd285b390beba"],

  ["examples/one-room.arch", "57acd334259281617f6d33ff232d116d544f6d0285bc817582ced5ae9e5f3086"],

  // RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 2328 to 2671, for the index's columns (was e792a361)
  ["examples/parametric.arch", "a94e47f600a219ccc421269def79084ba30efead087923d92cb9137e587aff39"],

  // RM9.299: fridge redrawn (was fc94c116) — lint work on the new marks 5563 → 5586
  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 811f21e1). RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 5586 to 7080, for the index's columns (was a5343711)
  // RM9.667: round deducted stamps once (was 8e73e5b3).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was c80c90e2).
  ["examples/practice-office.arch", "ddb5137395070f7f07967286fafab02f0d02bdc16093aa2d10399557e6ae1e72"],

  // RM9.299: fridge redrawn (was 8e16d3e3) — lint work on the new marks 1833 → 1827
  // RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 1827 to 2445, for the index's columns (was 801a813c)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was b0707ce9).
  ["examples/relational.arch", "79672a4cd85c2e9db06c455395bf003f460318fc22073b98247c4ec11320a101"],

  // RM9.299: fridge redrawn (was d65e0c51) — lint work on the new marks 1816 → 1832
  // RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 1832 to 2431, for the index's columns (was 1825f64a)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was a93eafbf).
  ["examples/remodel.arch", "250b1f3aea7845dca504788a8c521735f9d05f0b4413a2ce43d3ec738d245521"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 9f47d5e7). RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 611 to 938, for the index's columns (was 9396334c)
  ["examples/sheet-notes.arch", "9a78c5a4d201e167441d94e7d0a2a3fe4f4200ec4740e4d94881740733a6b6a0"], // RM9.949 (was f089edf4)

  // RM9.299: fridge redrawn (was e76cbdc8)
  // RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 1537 to 1968, for the index's columns (was b76d3110)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was d1bfa0e9).
  ["examples/studio.arch", "a6f32e17e0fb0066036f9c447ca336971cc69e531a38aa3e6a8b239d3940b977"],

  // RM9.299: fridge redrawn (was 856a3970) — lint work on the new marks 6394 → 6385
  // RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 6385 to 8190, for the index's columns (was 756ab4e1)
  // RM9.667: round deducted stamps once (was 99b969ed).
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was e2aeb984).
  ["examples/terrace-row.arch", "19b8af022589a1a33f0ec3f7e995a855e4c6a8ada74ce72800e3b5594d3881a0"], // RM9.949 (was e2aeb984); RM1.5b: the north arrow's last decimal rounds a half away from zero (was 737cc7d8)

  // RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 884 to 1108, for the index's columns (was de96a131)
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 59c29418).
  ["examples/themed.arch", "f74070864baeeb6a263284d48929a74697c2da0aa4ba8f94b3ebd6d54d7bbce2"], // RM1.5b: a printed negative half rounds away from zero (was d6001213)

  // RM9.299: fridge redrawn (was 9e7f91ae) — lint work on the new marks 570 → 585
  // RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 581 to 1052, for the index's columns (was ba0da526)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was ea577d4e).
  ["examples/tiny-house.arch", "f0ab5193d5c3ebc0a8f91bcc334a10a25a8933d2995d06ed3f6d93777bf9c4d0"], // RM9.438: example source edited (was 5ae03abd)

  // RM9.299: fridge redrawn (was 583b5f6a) — lint work on the new marks 5233 → 5213
  // RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was db8127eb). RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 5213 to 6666, for the index's columns (was b76b2302)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 62356006).
  ["examples/townhouse.arch", "d4279046625873cc9ce5b036f44bc92e7147cdeaca3c6f2435fc4e586c6da0aa"], // RM9.949 (was 62356006)

  // RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was d7f9d081). RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 5789 to 7800, for the index's columns (was 61aab48d)
  // RM9.651: 65.475 m² rounds to 65.48 in the unpaid zone and adds 0.01 to both totals (was bea39d4b).
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was eb5c3da2).
  ["examples/transit-hall.arch", "42bd0845284553bd967aba409ac3f7182ce3ba8bc02e99a24a2dbd8a86771bf4"], // RM9.949 (was eb5c3da2)

  // #2264: `stairs` landings gain `after_riser`, `level_mm`, `level_omitted`; owner agreed 2026-12-24 (was 74ece5db)
  // RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 481 to 740, for the index's columns (was 1e1fe712)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 8ae13a3b).
  ["examples/turning-stair.arch", "617c9366a2047d381e03418d2f6554ca8b7828b3aa499c30f686fcd8fbb411dc"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 1a81e258). RM9.516: a default sill is marked `sill_default` (was d323fe70)

  // RM9.299: fridge redrawn (was 3de41e72) — lint work on the new marks 2690 → 2708
  // RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 2708 to 3246, for the index's columns (was e0ab97d3)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 452b0c07).
  ["examples/two-bed.arch", "558cd2e96dcdf5509e735e58116994c50441c4c3fdcc7e1ae638ac8c19bb4451"],

  // RM9.299: fridge redrawn (was 6a0a81f6) — lint work on the new marks 4091 → 4110
  // RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 4113 to 4964, for the index's columns (was 724cc795)
  ["examples/two-storey.arch", "85c7001265a81773eb68e0dac57422eda96fd76fcca1992702d6f8cebbeebe65"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 7d4746cc). RM9.516: a default sill is marked `sill_default` (was b3cc75bb). RM9.438: example source edited (was 9b616634)

  // RM9.290 (decision on #2360): only the analysis steps `lint()` notes, 321 to 879, for comparing the attic window with the roof below (was 1bd6df5d)
  ["inline:gable-attic", "d56acd42f5d09e22f6a6b78a450694b84858c0fe424afb969804cdbe188952e1"],

  // RM9.208: the roof conflict check reads both roofs of the wing (was 7c1a0e73) — lint work 955 → 1041, no drawn byte moved. Owner ruling RM-D361.
  // RM9.314: the opening-head check joins the wing's roof to the main roof (was 3ab8bdbe) — lint work 1041 → 1307, no drawn byte, fact or warning moved. Owner ruling RM-D343.
  // RM9.485 (decision on #2299): only the analysis steps `lint()` notes, 1307 to 1757, for joining the two roofs (was 55d77ca2)
  // RM9.290 (decision on #2360): only the analysis steps `lint()` notes, 1757 to 2335, for the same comparison (was 7e4278a2)
  // RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 2335 to 2386, for the index's columns (was 54713ebc)
  ["inline:wing-attic", "1990cebb33e94affddcaa214bc207ac30a7544acce9ef9f77bb1d8d5dce22211"], // RM1.5b: a printed negative half rounds away from zero (was 04e77970)

  ["inline:section-attic", "ada2ddb4ec650a85107a24b1104a8ac4ddea35f0c80bd88f47e20c1e77e93760"],

  ["inline:low-attic", "f60d68e306cd4e5a0fa614fc888a6375ced2006686303c04144bdbb0d04ab4d3"],

  ["inline:two-own-roofs", "6d6b27a3e3861c6ee7b760a50aaaf644f0c9fd0dab6169f6e03ec7c6077c8a3d"],
];

const ROWS = new Map(stairUnderRoofLawRows().map((r) => [r.name, r]));

const worldOf = (name: string) => {
  const { dir } = ROWS.get(name)!;
  return dir ? makeNodeWorld(dir) : undefined;
};

suite("a stair under the roof of a storey below — the byte-identity law", () => {
  it("the table and the rows are the same set", () => {
    expect(BASELINE.map(([name]) => name)).toEqual([...ROWS.keys()]);
  });

  it("no row has a stair arriving on a storey a roof is carried onto, and some have each", () => {
    let carried = 0;
    let arriving = 0;
    for (const [name] of BASELINE) {
      const { levels } = resolvePlan(ROWS.get(name)!.src, { world: worldOf(name) });
      const storeys = levels.map((l) => l.ir);
      const onto = carrier(storeys);
      const arrivals = stairArrivalsByStorey(storeys);
      storeys.forEach((_, i) => {
        const under = i > 0 && onto(i) !== undefined;
        const arrive = arrivals[i]!.length > 0;
        if (under) carried++;
        if (arrive) arriving++;
        expect(under && arrive, `${name} storey ${i}`).toBe(false);
      });
    }
    expect(carried, "storeys a roof is carried onto").toBeGreaterThan(0);
    expect(arriving, "storeys a stair arrives on").toBeGreaterThan(0);
  }, 60_000);

  it("an attic with no stair costs `lint()` the analysis steps it did: 879, of which 558 compare its window with the roof below (RM9.290)", () => {
    expect(countAnalysisSteps(() => lint(GABLE_ATTIC)).steps).toBe(879);
  });

  it.each(BASELINE)(
    "%s: the surfaces measured before a stair was read under a roof",
    (name, digest) => {
      expect(stairUnderRoofDigest(API, ROWS.get(name)!.src, worldOf(name))).toBe(digest);
    },
    30_000,
  );
});
