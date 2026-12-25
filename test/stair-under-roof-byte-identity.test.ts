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
  ["examples/accessible.arch", "2c14a8fa27a30a54d3193d7e8427aa69ea927903fe4827a47bf1a9d59481eae1"],
  ["examples/aquarium.arch", "bdc0620165e3917bb3404a41fdf0e89951d40c7d241ada1eea43773ef6d3bef9"],
  ["examples/attached.arch", "351e1f233db3dea739d85a9c5d029b6188bb8e00299847245b8b8b22f461983e"],
  // RM9.299: fridge redrawn (was 9972c649) — lint work on the new marks 5769 → 5808
  ["examples/bungalow.arch", "a6b41bef6c9e166625ced2e7c87db89674b27f230480a3158b8d8b2a2ecf8b6e"],
  ["examples/classroom-block.arch", "b91177dba50c86318a450b3c4fdb1a66a285063bbbd76e1fc9a07413100a53d6"],
  ["examples/clinic.arch", "4b01d88462c55ed7d9a46a4d4499f6d494159d519b90d02049a9dde9558210c3"],
  // RM9.299: fridge redrawn (was 83441bd6) — lint work on the new marks 3374 → 3381
  ["examples/corner-cafe.arch", "976188b785ba1098e5b5e8f77bf841f7cd1f21f2b63678e769cd0aee3e90154d"],
  ["examples/courtyard-family.arch", "c306fb6eef2447807557e53bee9e716a59c0a4536384d5d6d127826b59e02bf6"], // RM9.299: fridge redrawn (was f11e589b) — lint work on the new marks 8726 → 8754. RM9.299: bunk_bed and crib redrawn (was b5a0fd53)
  // RM9.299: fridge redrawn (was f3d6ea5f) — lint work on the new marks 6056 → 6094
  ["examples/courtyard-house.arch", "305a1d90dfe267927ddbf0f25d0680b87770577c9cb1043df0bbc8243e086ec8"],
  ["examples/furnished-flat.arch", "5ce7b3f0ae93e2051f572cf1bb874579b81d3fbb79ddedea5690b8fc5916ab84"], // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 3c252a21) — lint work on the new marks 4999 → 4998. RM9.299: vanity redrawn (was ac07cb50); RM9.299: the bidet redrawn (was c33ace06)
  ["examples/gallery-l.arch", "278e66da76b201d7d6cb072d05379a6266028332378676538ac8b5efcf8ac33e"],
  ["examples/garden-house.arch", "0731eb94199e4e0e63ddc14fa09135a738932ecb58ee04eab74aa8742321307f"], // RM9.299: dryer, fridge redrawn (was a22be6d9) — lint work on the new marks 14605 → 14614. RM9.299: the bicycle redrawn (was 1bef36de)
  // RM9.299: fridge redrawn (was 3ce7c1a5) — lint work on the new marks 3152 → 3121
  ["examples/garden-loft.arch", "9461420385447560e8020396b6ea7686e2137a0ff077a3f5bb724a23127031b7"], // RM9.438: example source edited (was 75cb61ec)
  ["examples/hexagon-pavilion.arch", "cacc16dadef2666396e5be2f2cdba66865933e333f31bed3e988606a681d0d21"], // RM9.367: remove duplicate φ6000 (was 848edfc6)
  // RM9.299: dishwasher, dryer, fridge redrawn (was a1c3842c) — lint work on the new marks 14239 → 14231
  ["examples/hillside-villa.arch", "742778c46e1ef39e9670da5b7626074f95f93668d9ad9f0fe27dcc78c91691e2"],
  ["examples/imports.arch", "0d6e470b94e921870ed529f3d190cd6f50a1e235f07fe9d0a039ec8930e4149c"],
  ["examples/knob-flat.arch", "933918f9eb8723250b796fb07fcb7af8c64d963facd6f56cb18f1f06b718fd04"],
  // RM9.299: fridge redrawn (was 1fd90218) — lint work on the new marks 2103 → 2139
  ["examples/laneway-house.arch", "a726597b1d5d5c3f423721eed1774ce057cf0ce83539aacf8d451ab9db05ba79"],
  // RM9.299: fridge redrawn (was 88d30042) — lint work on the new marks 7431 → 7541
  ["examples/library.arch", "e038f310de5f795aff079cf8f9c4d78e63ab0de2f2cec20e7871047b6538cab2"], // RM9.367: remove duplicate R8000 and φ16000 (was 2023cea3)
  ["examples/materials.arch", "c7adfe9235281c78df6b422f0544865686fe7320d35256f2261fd65254b27e29"], // RM9.424: the corner of two walls is mitred (was 22684d75); RM9.460: bbox_outer follows the drawn corner; owner agreed 2026-12-25 (was e75f66bf)
  ["examples/museum-wing.arch", "d1f084134b53bcaf8485d2786c13fa7e3cd5d4fce307b339c580ba8a480a48c8"],
  ["examples/museum-wings.arch", "d684dc60b88e50c0b354f3cac3c22e3fccb53d89fc7d9ee0ce75df3ea49ec2a3"], // RM1.3c: museum-wings' two main leaves are one doorway (was 39843440)
  ["examples/museum.arch", "570fba947b55a58b58028f19d357a2c68d15268ac471e5a6d5c25dc06e300f73"],
  ["examples/one-room.arch", "57acd334259281617f6d33ff232d116d544f6d0285bc817582ced5ae9e5f3086"],
  ["examples/parametric.arch", "e792a361cacdea2658991ad78930ee92a6dede5a50f23f5cac295f0928e9bd01"],
  // RM9.299: fridge redrawn (was fc94c116) — lint work on the new marks 5563 → 5586
  ["examples/practice-office.arch", "a534371103777db36fa4bb375a1482c1e39a01d9b88fdbc0303911eea4700be6"],
  // RM9.299: fridge redrawn (was 8e16d3e3) — lint work on the new marks 1833 → 1827
  ["examples/relational.arch", "801a813cfc280b14aff0200d7fd277a7a72310f6792c3b2f59d837b04d74ad64"],
  // RM9.299: fridge redrawn (was d65e0c51) — lint work on the new marks 1816 → 1832
  ["examples/remodel.arch", "1825f64ae808f8521e7bc45a3fdbb0d593601a4e46424e2837c547f3ec652911"],
  ["examples/sheet-notes.arch", "9396334c806c1a7a9eb4aae41af2e2fdc69cae0b911c491ba9da17036584c6a4"],
  // RM9.299: fridge redrawn (was e76cbdc8)
  ["examples/studio.arch", "b76d31108a36d527f1004ff9eae999e1bac6c7ccd9937f4978b07985516a1806"],
  // RM9.299: fridge redrawn (was 856a3970) — lint work on the new marks 6394 → 6385
  ["examples/terrace-row.arch", "756ab4e13e4cf680d06dcd4d91e809c5e8efa4da021e53652d4fe35938c99e1b"],
  ["examples/themed.arch", "de96a131cac1e48f114354b8dcf0a3be336e94bab4dc27f200ac4a96edf70482"],
  // RM9.299: fridge redrawn (was 9e7f91ae) — lint work on the new marks 570 → 585
  ["examples/tiny-house.arch", "ba0da5264a38da57b0015f4d0172d3475157043728fb8360bc84eb091b0a805f"], // RM9.438: example source edited (was 5ae03abd)
  // RM9.299: fridge redrawn (was 583b5f6a) — lint work on the new marks 5233 → 5213
  ["examples/townhouse.arch", "b76b23020c1ca72da00b850acafbd402b27b0cbc88a2f405db226ca2cf5fce66"],
  ["examples/transit-hall.arch", "61aab48d98f8ce760c76e56cbee120dd8a54bc6081627ae495d200320dccf0de"],
  // #2264: `stairs` landings gain `after_riser`, `level_mm`, `level_omitted`; owner agreed 2026-12-24 (was 74ece5db)
  ["examples/turning-stair.arch", "1e1fe7128123f3cf10537203e7dbba4206ebc9730be1655d3143fea8bab322de"],
  // RM9.299: fridge redrawn (was 3de41e72) — lint work on the new marks 2690 → 2708
  ["examples/two-bed.arch", "e0ab97d3030f9eaf939b5bfb5f62ed7dd63cfa96a45d900c48b9bc08b80c0aa4"],
  // RM9.299: fridge redrawn (was 6a0a81f6) — lint work on the new marks 4091 → 4110
  ["examples/two-storey.arch", "724cc795e8cea19bc10eff0e37609eafe8100319300cdab57419c3903bc51caa"], // RM9.438: example source edited (was 9b616634)
  // RM9.290 (decision on #2360): only the analysis steps `lint()` notes, 321 to 879, for comparing the attic window with the roof below (was 1bd6df5d)
  ["inline:gable-attic", "d56acd42f5d09e22f6a6b78a450694b84858c0fe424afb969804cdbe188952e1"],
  // RM9.208: the roof conflict check reads both roofs of the wing (was 7c1a0e73) — lint work 955 → 1041, no drawn byte moved. Owner ruling RM-D361.
  // RM9.314: the opening-head check joins the wing's roof to the main roof (was 3ab8bdbe) — lint work 1041 → 1307, no drawn byte, fact or warning moved. Owner ruling RM-D343.
  // RM9.485 (decision on #2299): only the analysis steps `lint()` notes, 1307 to 1757, for joining the two roofs (was 55d77ca2)
  // RM9.290 (decision on #2360): only the analysis steps `lint()` notes, 1757 to 2335, for the same comparison (was 7e4278a2)
  ["inline:wing-attic", "54713ebccb5da4004aa60a3043b320516b276816ff090f012f2a1d314399ddb0"],
  ["inline:section-attic", "46da5eaaf750b3ae8647c20dece00904e44efb702974ba5c6201338b712c9bdb"],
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
