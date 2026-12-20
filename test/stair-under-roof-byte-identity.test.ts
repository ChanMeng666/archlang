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
  // RM9.299: fridge redrawn (was 9972c649) — lint work on the new marks 5769 → 5805
  ["examples/bungalow.arch", "742c700809551b30b524c12876d036e18d431eab0d73c324c8d6c7bb7994de9e"],
  ["examples/classroom-block.arch", "b91177dba50c86318a450b3c4fdb1a66a285063bbbd76e1fc9a07413100a53d6"],
  ["examples/clinic.arch", "4b01d88462c55ed7d9a46a4d4499f6d494159d519b90d02049a9dde9558210c3"],
  // RM9.299: fridge redrawn (was 83441bd6) — lint work on the new marks 3374 → 3381
  ["examples/corner-cafe.arch", "211aa2a4e5c76fc5294de5b4fe5f4c29348c4f16e54eb0e0f6df1760766d4a38"],
  ["examples/courtyard-family.arch", "c85f3dcf14c6adc9e593fadcdedce06b72abae308f5ec5dd3b56292db1465141"], // RM9.299: fridge redrawn (was f11e589b) — lint work on the new marks 8726 → 8754
  // RM9.299: fridge redrawn (was f3d6ea5f) — lint work on the new marks 6056 → 6094
  ["examples/courtyard-house.arch", "3440c861d86dac6eb897282e8ff3bac0d63bc1d8d051f486c82f9c424e3c96cd"],
  ["examples/furnished-flat.arch", "dc12ba42cad26ca1e9b0c0fd1e4c057fcf79db88e8bc0e135025dfc06deb8f50"], // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 3c252a21) — lint work on the new marks 4999 → 5165
  ["examples/gallery-l.arch", "278e66da76b201d7d6cb072d05379a6266028332378676538ac8b5efcf8ac33e"],
  ["examples/garden-house.arch", "3dc6562aee0e591bc80adfd84d324289f459ff4108bd8f5312a299ffa540bef5"], // RM9.299: dryer, fridge redrawn (was a22be6d9) — lint work on the new marks 14605 → 14608
  // RM9.299: fridge redrawn (was 3ce7c1a5) — lint work on the new marks 3152 → 3121
  ["examples/garden-loft.arch", "bde0c0b5ca651c524f3e7558fdd16bb00e59d95fb705bb4d2f6bd9fafae1d383"],
  ["examples/hexagon-pavilion.arch", "848edfc64561d381c09b55610c0fcb8a2dd658c7957def23d9e9fc3c4b5fdecd"],
  // RM9.299: dishwasher, dryer, fridge redrawn (was a1c3842c) — lint work on the new marks 14239 → 14364
  ["examples/hillside-villa.arch", "2981617f8aa63420b19c7935bdc6debe2cd47b8d403740899fcab803e73de6fc"],
  ["examples/imports.arch", "0d6e470b94e921870ed529f3d190cd6f50a1e235f07fe9d0a039ec8930e4149c"],
  ["examples/knob-flat.arch", "933918f9eb8723250b796fb07fcb7af8c64d963facd6f56cb18f1f06b718fd04"],
  // RM9.299: fridge redrawn (was 1fd90218) — lint work on the new marks 2103 → 2138
  ["examples/laneway-house.arch", "b1f3714d10481974a97dfa78817b2310e3d6320045bfa520fe52165d8191ec42"],
  // RM9.299: fridge redrawn (was 88d30042) — lint work on the new marks 7431 → 7541
  ["examples/library.arch", "fe26d2a87b0c7e1d8e7f25a8248575284ef87e72113de85717731bf1b081be07"],
  ["examples/materials.arch", "22684d75b139e909c192622b28ccecf154598fddfd211d6f561535a717e315b8"],
  ["examples/museum-wing.arch", "d1f084134b53bcaf8485d2786c13fa7e3cd5d4fce307b339c580ba8a480a48c8"],
  ["examples/museum-wings.arch", "398434401fb5c4986ab1ebc4c1f2aa872b1f675f739116aba83ec812ee02002b"],
  ["examples/museum.arch", "570fba947b55a58b58028f19d357a2c68d15268ac471e5a6d5c25dc06e300f73"],
  ["examples/one-room.arch", "57acd334259281617f6d33ff232d116d544f6d0285bc817582ced5ae9e5f3086"],
  ["examples/parametric.arch", "e792a361cacdea2658991ad78930ee92a6dede5a50f23f5cac295f0928e9bd01"],
  // RM9.299: fridge redrawn (was fc94c116) — lint work on the new marks 5563 → 5586
  ["examples/practice-office.arch", "7b57295c260295403222623ee35f848f3d3735413c13f8f51a5e46843e3d646e"],
  // RM9.299: fridge redrawn (was 8e16d3e3) — lint work on the new marks 1833 → 1827
  ["examples/relational.arch", "387600de009397f033320b5392dbe0f331e10556fc27676a42cca8399e58e164"],
  // RM9.299: fridge redrawn (was d65e0c51) — lint work on the new marks 1816 → 1832
  ["examples/remodel.arch", "a5f27f564cf66aa81c477999690234a96a108f9d0595d520bfa452ec2a661cc1"],
  ["examples/sheet-notes.arch", "9396334c806c1a7a9eb4aae41af2e2fdc69cae0b911c491ba9da17036584c6a4"],
  // RM9.299: fridge redrawn (was e76cbdc8)
  ["examples/studio.arch", "e8b41f63fef511c61d127fc4824993aa0c69b48b75ef6fc397e102d40b5326ec"],
  // RM9.299: fridge redrawn (was 856a3970) — lint work on the new marks 6394 → 6376
  ["examples/terrace-row.arch", "15b658a9b18953d82b97ddb8136872c556ec6c3dc0d549240725da5532379ae9"],
  ["examples/themed.arch", "de96a131cac1e48f114354b8dcf0a3be336e94bab4dc27f200ac4a96edf70482"],
  // RM9.299: fridge redrawn (was 9e7f91ae) — lint work on the new marks 570 → 585
  ["examples/tiny-house.arch", "e40f5d93d84b89d2eb024fcf13f8af59c22eab9d9e024e5e0751da8b0b96207c"],
  // RM9.299: fridge redrawn (was 583b5f6a) — lint work on the new marks 5233 → 5213
  ["examples/townhouse.arch", "ea7d195b9a14e0bd37c4f39c66bae2e0728585d2ebc609b726ff147d13582e75"],
  ["examples/transit-hall.arch", "61aab48d98f8ce760c76e56cbee120dd8a54bc6081627ae495d200320dccf0de"],
  ["examples/turning-stair.arch", "74ece5db0365583485ad3787f6b9535de9c047f5724250b040a832339f353c09"],
  // RM9.299: fridge redrawn (was 3de41e72) — lint work on the new marks 2690 → 2708
  ["examples/two-bed.arch", "b0a8f05423694873c529d7244caaa84785ff4f4a8314cba93f125d6b62ef367d"],
  // RM9.299: fridge redrawn (was 6a0a81f6) — lint work on the new marks 4091 → 4110
  ["examples/two-storey.arch", "8fe539d1478e57f4504ed77b7a973b9752c16f56e0b12eb259c4f1b1f7939952"],
  ["inline:gable-attic", "1bd6df5d3c2f9eb2215561eafcdcb683091a04c822f284e1305d5cfa668ca11f"],
  ["inline:wing-attic", "7c1a0e73fccc089d6facf509eaa10ce95603d39dfce4cd29c3e0f5bc862902f7"],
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

  it("an attic with no stair costs `lint()` the analysis steps it did: 321, measured on `main` before the change", () => {
    expect(countAnalysisSteps(() => lint(GABLE_ATTIC)).steps).toBe(321);
  });

  it.each(BASELINE)(
    "%s: the surfaces measured before a stair was read under a roof",
    (name, digest) => {
      expect(stairUnderRoofDigest(API, ROWS.get(name)!.src, worldOf(name))).toBe(digest);
    },
    30_000,
  );
});
