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
  ["examples/accessible.arch", "e5ab913bb64bc0f2affb9480c9615d015b82daf01c7886764b6a2d6605fea53e"],

  // RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 5904 to 7021, for the index's columns (was bdc06201)
  ["examples/aquarium.arch", "b2faf6f0ff49a9e781ccdddc4ddef371da144fb9077cf223fb5d397a662d7fbb"],

  // RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 635 to 670, for the index's columns (was 351e1f23)
  ["examples/attached.arch", "c2af278cce4bf7a2932fc292e264e6712c1f5cea68c8e9b990680ea8ca1cc234"],

  // RM9.299: fridge redrawn (was 9972c649) — lint work on the new marks 5769 → 5808
  // RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 5808 to 6693, for the index's columns (was a6b41bef)
  ["examples/bungalow.arch", "91589cd3fbfd148237d8f07d9cdf662a851bdb66c9dbef66d496c4df8e5ea047"],

  // RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 5557 to 7225, for the index's columns (was b91177db). RM9.600: 7225 to 7221, two free wall ends are indexed shorter
  ["examples/classroom-block.arch", "e1379039bffecec74ffaec3f52b8b93f36a2f53a79335e6d86e7205af3f6cf33"], // RM9.600 (decision on #2452): only the step count (was 5eae756e). RM9.510: a free wall end stops on its last point (was 3380e1d3). RM9.542: classroom-block's first pupil pan stands 25 mm along its wall (was f3640271)

  // RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 7391 to 9042, for the index's columns (was 4b01d884)
  ["examples/clinic.arch", "0528cdd5cf977733a27171959ef613bcab1382e35ca61eb2ca43f5b21f0cd201"],

  // RM9.299: fridge redrawn (was 83441bd6) — lint work on the new marks 3374 → 3381
  // RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 3381 to 4351, for the index's columns (was 976188b7)
  ["examples/corner-cafe.arch", "cdfb12f06735991267901e11586042aa437322bbda0cdbe06fa58f8f8be7db11"],

  // RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 8754 to 10553, for the index's columns (was c306fb6e)
  ["examples/courtyard-family.arch", "b5e7a0b132593bb79e4c23273ae1bb574744084b0f8c5bb1672e806f09857c92"], // RM9.299: fridge redrawn (was f11e589b) — lint work on the new marks 8726 → 8754. RM9.299: bunk_bed and crib redrawn (was b5a0fd53); RM9.613: a door onto a walled-in court is no entrance (was fffad0e2)

  // RM9.299: fridge redrawn (was f3d6ea5f) — lint work on the new marks 6056 → 6094
  // RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 6094 to 7568, for the index's columns (was 305a1d90)
  ["examples/courtyard-house.arch", "00a6e0ffaf7451101699bfa3bb370f007ff4951ee7403cffcee858be80274147"],

  // RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 4998 to 6234, for the index's columns (was 5ce7b3f0)
  ["examples/furnished-flat.arch", "764fa581ec1632ad04827e53a34250b306a00fe39d32fd5fc3d57dcefd60b829"], // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 3c252a21) — lint work on the new marks 4999 → 4998. RM9.299: vanity redrawn (was ac07cb50); RM9.299: the bidet redrawn (was c33ace06)

  // RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 470 to 769, for the index's columns (was 278e66da)
  ["examples/gallery-l.arch", "b559225a382d31a36573c3493b9db9fcd16482b351e3f0ee84b1ac2ef4b6b14a"],

  // RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 14614 to 16313, for the index's columns (was 0731eb94)
  ["examples/garden-house.arch", "987f2b4d1bd188fc6bf6fee934cdd686bd3a614d95162945e3dc105971152bf2"], // RM9.299: dryer, fridge redrawn (was a22be6d9) — lint work on the new marks 14605 → 14614. RM9.299: the bicycle redrawn (was 1bef36de)

  // RM9.299: fridge redrawn (was 3ce7c1a5) — lint work on the new marks 3152 → 3121
  // RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 3138 to 3735, for the index's columns (was 94614203)
  ["examples/garden-loft.arch", "88211fa604a4d8c4faa0bd498481cd602a24972f0559441d4d3f39999027e203"], // RM9.438: example source edited (was 75cb61ec)

  // RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 577 to 662, for the index's columns (was cacc16da)
  ["examples/hexagon-pavilion.arch", "35d9fc4b21f7cfa43aea652b8ce333a0903c985c892f021958f8a4842d7adf58"], // RM9.609: hexagon-pavilion's east and west partitions run into the drum (was 2efefa7a). RM9.510: a free wall end stops on its last point (was d77b9df2). RM9.367: remove duplicate φ6000 (was 848edfc6)

  // RM9.299: dishwasher, dryer, fridge redrawn (was a1c3842c) — lint work on the new marks 14239 → 14231
  // RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 14231 to 17480, for the index's columns (was 742778c4)
  ["examples/hillside-villa.arch", "0eec775aaf5c4314518c4ae9d50a8d0122b70a513184ad9632e76beedb21c2b3"],

  // RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 926 to 1157, for the index's columns (was 0d6e470b)
  ["examples/imports.arch", "0d2a0c75325dbcf30a42a0cacb581e5cdb46d2f8021687dec643a13bc86d5ebf"],

  // RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 2453 to 2998, for the index's columns (was 933918f9)
  ["examples/knob-flat.arch", "dc75c5f186017e7c7cffd29a206d4d217c3a925799344035baa7b86bbd973f74"],

  // RM9.299: fridge redrawn (was 1fd90218) — lint work on the new marks 2103 → 2139
  // RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 2139 to 2731, for the index's columns (was a726597b)
  ["examples/laneway-house.arch", "f6ac1cbe431e7eb3cd9a48eede411a547d9d4f47dd5ce8eda201ca26a70f66b7"], // RM1.5b: the north arrow's last decimal rounds a half away from zero (was 0cb4856a)

  // RM9.299: fridge redrawn (was 88d30042) — lint work on the new marks 7431 → 7541
  // RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 7534 to 10772, for the index's columns (was e038f310)
  ["examples/library.arch", "1bb4d6c7dc60619b9e99faab360d39ab049605a990ff4a0caf794d87cae2314f"], // RM9.367: remove duplicate R8000 and φ16000 (was 2023cea3)

  // RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 2551 to 3249, for the index's columns (was c7adfe92)
  ["examples/materials.arch", "425e7daed6da09420afa1b975168e8d611a7748b5e9e86e05c3378f283fe588f"], // RM9.424: the corner of two walls is mitred (was 22684d75); RM9.460: bbox_outer follows the drawn corner; owner agreed 2026-12-25 (was e75f66bf)

  // RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 570 to 883, for the index's columns (was d1f08413)
  ["examples/museum-wing.arch", "627bfd166c19531da876baf39442627f1ba46813ee0c942dc85f5c779811eeb0"],

  // RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 1695 to 2500, for the index's columns (was d684dc60)
  ["examples/museum-wings.arch", "e23a2a8d97a86a16ab2c2eb66821392350c9b35a8ea385086da1dc21305fc22b"], // RM1.3c: museum-wings' two main leaves are one doorway (was 39843440)

  // RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 5033 to 6524, for the index's columns (was 570fba94)
  ["examples/museum.arch", "f0eae19c3ba99d8e51cfa7180eef5d50ac78aafd0f6233a26f979220bcc0754a"],

  ["examples/one-room.arch", "57acd334259281617f6d33ff232d116d544f6d0285bc817582ced5ae9e5f3086"],

  // RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 2328 to 2671, for the index's columns (was e792a361)
  ["examples/parametric.arch", "a94e47f600a219ccc421269def79084ba30efead087923d92cb9137e587aff39"],

  // RM9.299: fridge redrawn (was fc94c116) — lint work on the new marks 5563 → 5586
  // RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 5586 to 7080, for the index's columns (was a5343711)
  ["examples/practice-office.arch", "811f21e16bffd52dc39f9e71c2da6c7adf23e11eaeb31c6e297b95cb6c11a662"],

  // RM9.299: fridge redrawn (was 8e16d3e3) — lint work on the new marks 1833 → 1827
  // RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 1827 to 2445, for the index's columns (was 801a813c)
  ["examples/relational.arch", "b0707ce94dd5557dc966d8c04e4903212707ce63bb5ac2033a3e4a4588b3c168"],

  // RM9.299: fridge redrawn (was d65e0c51) — lint work on the new marks 1816 → 1832
  // RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 1832 to 2431, for the index's columns (was 1825f64a)
  ["examples/remodel.arch", "a93eafbf2d6ee543b159738ba10f229c84f2de563d6595d200065e842f5a63cc"],

  // RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 611 to 938, for the index's columns (was 9396334c)
  ["examples/sheet-notes.arch", "9f47d5e738ab7fe921bf06b1518f9402b5e184be88b915229d337110aab93d3a"],

  // RM9.299: fridge redrawn (was e76cbdc8)
  // RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 1537 to 1968, for the index's columns (was b76d3110)
  ["examples/studio.arch", "d1bfa0e907be945eff94fe0e874f0c63694b15e5a3263a5121cbad0133aa6680"],

  // RM9.299: fridge redrawn (was 856a3970) — lint work on the new marks 6394 → 6385
  // RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 6385 to 8190, for the index's columns (was 756ab4e1)
  ["examples/terrace-row.arch", "99b969edc9de0afdb3b23e1c4f12e678b5ef2694d8f795ba5bbbe4272803c3f8"], // RM1.5b: the north arrow's last decimal rounds a half away from zero (was 737cc7d8)

  // RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 884 to 1108, for the index's columns (was de96a131)
  ["examples/themed.arch", "59c294183ce8c335be3e3cbebaad598b21bb1ee2d99e06b12fb376703bc66dc3"], // RM1.5b: a printed negative half rounds away from zero (was d6001213)

  // RM9.299: fridge redrawn (was 9e7f91ae) — lint work on the new marks 570 → 585
  // RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 581 to 1052, for the index's columns (was ba0da526)
  ["examples/tiny-house.arch", "ea577d4e630ab6a4999cd11ff0447ee8c7bb8afa58ab87db9a51e15ead2dc87a"], // RM9.438: example source edited (was 5ae03abd)

  // RM9.299: fridge redrawn (was 583b5f6a) — lint work on the new marks 5233 → 5213
  // RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 5213 to 6666, for the index's columns (was b76b2302)
  ["examples/townhouse.arch", "db8127ebcf891e5a5968d445318ff2f33508b991312f7446d6813bcc207bad81"],

  // RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 5789 to 7800, for the index's columns (was 61aab48d)
  ["examples/transit-hall.arch", "d7f9d0815aab08861df0daeef07a8c651394f8ce5aec4f8a93454e7c818ea03c"],

  // #2264: `stairs` landings gain `after_riser`, `level_mm`, `level_omitted`; owner agreed 2026-12-24 (was 74ece5db)
  // RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 481 to 740, for the index's columns (was 1e1fe712)
  ["examples/turning-stair.arch", "1a81e258883825249d170b954960ffdb89b62bbcc3fe5c9f85100e0bce07096f"], // RM9.516: a default sill is marked `sill_default` (was d323fe70)

  // RM9.299: fridge redrawn (was 3de41e72) — lint work on the new marks 2690 → 2708
  // RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 2708 to 3246, for the index's columns (was e0ab97d3)
  ["examples/two-bed.arch", "452b0c076086389f02e54cc2d6a39ac1595fed116fa70f7348e31b0b60808c2c"],

  // RM9.299: fridge redrawn (was 6a0a81f6) — lint work on the new marks 4091 → 4110
  // RM9.183 (decision on #2401): only the analysis steps `lint()` notes, 4113 to 4964, for the index's columns (was 724cc795)
  ["examples/two-storey.arch", "7d4746cc4b61b32379ff9d31af90ca1eedce1fb1d2ec8012d3ec746693215c9f"], // RM9.516: a default sill is marked `sill_default` (was b3cc75bb). RM9.438: example source edited (was 9b616634)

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
