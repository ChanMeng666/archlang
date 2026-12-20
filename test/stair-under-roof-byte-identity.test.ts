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
  ["examples/bungalow.arch", "9972c649106f7d89c51948963b00666454d26e75572e9ff284084a4d61245346"],
  ["examples/classroom-block.arch", "b91177dba50c86318a450b3c4fdb1a66a285063bbbd76e1fc9a07413100a53d6"],
  ["examples/clinic.arch", "4b01d88462c55ed7d9a46a4d4499f6d494159d519b90d02049a9dde9558210c3"],
  ["examples/corner-cafe.arch", "83441bd6d3b2d1a0cfe44080a075a975f8ab45c7cfc42e460bf0f9d81b104c59"],
  // RM9.299: bunk_bed, crib redrawn (was 7a3c517e). RM9.299: bunk_bed, crib redrawn (was b5a0fd53). The open ladder and denser bars change the SVG and bring the analysis count from 8740 to 8726. The lint result and coverage reproduce.
  ["examples/courtyard-family.arch", "f11e589b6afacd290acb0a40c2b344a73ea2d8db402b6e1ac30f2c91d1ebb786"],
  ["examples/courtyard-house.arch", "f3d6ea5f78a9f26ebbbee762bf5a90de585ac8964dc576525e4f2313eff54ce6"],
  // RM9.299: vanity redrawn (was ac07cb50)
  ["examples/furnished-flat.arch", "3c252a2142c914a2617e714fbf5d5afeeb71291296087c4de52c646e6feb392d"],
  ["examples/gallery-l.arch", "278e66da76b201d7d6cb072d05379a6266028332378676538ac8b5efcf8ac33e"],
  ["examples/garden-house.arch", "1bef36de6e6bd03858bea2a62094a51cbbc5786da1e80386cb828fef87cfcdd9"],
  ["examples/garden-loft.arch", "3ce7c1a53cbdeb6c4c12514c8d5a7613870a038bc9ac1327166cab501644adb5"],
  ["examples/hexagon-pavilion.arch", "848edfc64561d381c09b55610c0fcb8a2dd658c7957def23d9e9fc3c4b5fdecd"],
  ["examples/hillside-villa.arch", "a1c3842ce557329ca8d8b87e218faa30777e432230fcca6d22343b2ada175f0d"],
  ["examples/imports.arch", "0d6e470b94e921870ed529f3d190cd6f50a1e235f07fe9d0a039ec8930e4149c"],
  ["examples/knob-flat.arch", "933918f9eb8723250b796fb07fcb7af8c64d963facd6f56cb18f1f06b718fd04"],
  ["examples/laneway-house.arch", "1fd9021818878bfd34aee62259e9b1da578b4aa8d6909e7793e3ac31c8644be6"],
  ["examples/library.arch", "88d300424ae55c7663b1dd0681c11c717045523fe3b9ea314fadfe7e3d45ea40"],
  ["examples/materials.arch", "22684d75b139e909c192622b28ccecf154598fddfd211d6f561535a717e315b8"],
  ["examples/museum-wing.arch", "d1f084134b53bcaf8485d2786c13fa7e3cd5d4fce307b339c580ba8a480a48c8"],
  ["examples/museum-wings.arch", "398434401fb5c4986ab1ebc4c1f2aa872b1f675f739116aba83ec812ee02002b"],
  ["examples/museum.arch", "570fba947b55a58b58028f19d357a2c68d15268ac471e5a6d5c25dc06e300f73"],
  ["examples/one-room.arch", "57acd334259281617f6d33ff232d116d544f6d0285bc817582ced5ae9e5f3086"],
  ["examples/parametric.arch", "e792a361cacdea2658991ad78930ee92a6dede5a50f23f5cac295f0928e9bd01"],
  ["examples/practice-office.arch", "fc94c116d7c069924168bc549e9400aab7c6be67b6737596303aef871d75db80"],
  ["examples/relational.arch", "8e16d3e34af5ae18c864e31b0960d731254a78b0c72ceb6b6fed23ab65fed5a5"],
  ["examples/remodel.arch", "d65e0c51401efd06d14b9ce149aad8899b6b7bc2d5f6806090af5fa86b16a259"],
  ["examples/sheet-notes.arch", "9396334c806c1a7a9eb4aae41af2e2fdc69cae0b911c491ba9da17036584c6a4"],
  ["examples/studio.arch", "e76cbdc872ef9b0ed012c1325466c7f05ac74ddc17c0fabafce6af002dd6654c"],
  ["examples/terrace-row.arch", "856a397087064797caa90f8e3e9cc56d0f870f1c90e3f35b915d72a49eaf8168"],
  ["examples/themed.arch", "de96a131cac1e48f114354b8dcf0a3be336e94bab4dc27f200ac4a96edf70482"],
  ["examples/tiny-house.arch", "9e7f91ae46f8d27861abe4aed1b4e7cb0fcc8e4156ca5a657fc5b4f6aa4fc574"],
  ["examples/townhouse.arch", "583b5f6af68917bc95f484f6f3a03491e0230f1c9f57395872d5385ec7239235"],
  ["examples/transit-hall.arch", "61aab48d98f8ce760c76e56cbee120dd8a54bc6081627ae495d200320dccf0de"],
  ["examples/turning-stair.arch", "74ece5db0365583485ad3787f6b9535de9c047f5724250b040a832339f353c09"],
  ["examples/two-bed.arch", "3de41e726c6d4c8f4addf11ed1998cf4b17077abcc854aaa24d4308cf8d8e5b2"],
  ["examples/two-storey.arch", "6a0a81f6b145fe8bbae65fe8097b088958c94727a4a28a15ab97207425572b34"],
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
