/**
 * A stair under the roof of a storey below (card RM9.298): the byte-identity law.
 *
 * It adds no syntax. A plan with no stair arriving under a roof carried up from a storey below draws, describes
 * and lints as it did: over {@link stairUnderRoofLawRows} (`test/helpers/stair-under-roof-law.ts`, every top-level
 * example and the five plans of the carried roof's law whose upper storey stands under a lower storey's roof
 * or writes its own), every storey's SVG, `describe()`, `lint()`, `compile().diagnostics` and
 * `describe --facts stairs` are what they were. No row has such a stair, which is asserted, not assumed.
 *
 * The digests were measured against `main`'s `src/` from before the change, that tree's compiler handed these
 * very rows and this very body.
 *
 * Proved able to fail, once: with an `under_roof` printed on every `dir down` stop, carried roof or not
 * (`stairStepFacts` in `src/lint/stair-step-facts.ts`), the five examples with a stair to an upper storey go red
 * (`garden-house`, `hillside-villa`, `townhouse`, `turning-stair`, `two-storey`) and no other row.
 *
 * A digest here moving is a finding to explain before it is a diff to re-measure.
 */

import { describe as suite, expect, it } from "vitest";
import { compile, describe as describePlan, lint, resolvePlan } from "../src/index.js";
import { carrier } from "../src/analyze/carried-roof.js";
import { stairArrivals } from "../src/analyze/stair-headroom.js";
import { makeNodeWorld } from "../src/cli/io.js";
import type { CompilerApi } from "./helpers/byte-identity-payload.js";
import { stairUnderRoofDigest, stairUnderRoofLawRows } from "./helpers/stair-under-roof-law.js";

const API: CompilerApi = { compile, describe: describePlan, lint };

/** `[row, digest]`, measured as the header says. */
// biome-ignore format: a row stays alone on its line, the one shape the secret scan reads as a digest row.
const BASELINE: [string, string][] = [
  ["examples/accessible.arch", "2aa5327d662e5383f694c453c26198c3a7aa1644738d4a7a3493007a51c44570"],
  ["examples/aquarium.arch", "1e48f2bc11752594e8f0adc990f520d142725af0781dd518dc2e955d776863d7"],
  ["examples/attached.arch", "804cc1478145c6f2d4bc4d6a07913264bcd8b57f077259b8b8451d383de4591d"],
  ["examples/bungalow.arch", "db145aafedff4319abeaced8501eee03bb0bb5c270b0fe919aee5f8bf5e92138"],
  ["examples/classroom-block.arch", "58ef2a52f7675bea25042db13ba34c88a0b2e99529599324189278af1d0a1129"],
  ["examples/clinic.arch", "517bc71353aa193d7ffe28de4475435289db3814cbf1ff30bba3e26efb97f188"],
  ["examples/corner-cafe.arch", "48c5f429846edeab960f581da183a2c0b097d590bf7e6b73bd63e06052d6d5b7"],
  ["examples/courtyard-family.arch", "ed6d4d2f42776ef4187d429b734718ae3fff0bbf87616ac9520ef651905c8654"],
  ["examples/courtyard-house.arch", "1ee0b14073b570ab8094246a32a6d3136a91850060096cc2e290479e2e3f02cb"],
  ["examples/furnished-flat.arch", "524b290eb3abc28a7e5d87bec91cace8873ad13729709caee12cf0b146db5e7c"],
  ["examples/gallery-l.arch", "9e1afae652f470881a49fa5464fba057da8810cdfb1bfbba3bdcf0263888ef7e"],
  ["examples/garden-house.arch", "f0440a3415167da529da17408efcf448322440ec80b4a8f9e789b451850d3e59"],
  ["examples/garden-loft.arch", "7230ddcbdc17c2f2974693840a80711e5ef454ad46e06691e7fe7da7ccbd1950"],
  ["examples/hexagon-pavilion.arch", "443f24d58c0c8d39981dbd63f10fff503977eb62bd0842e102c1936d58873f45"],
  ["examples/hillside-villa.arch", "5418422df866e9cf7c99b1e15f7832d66aa31b6d8bc0c3972e73c514632685d5"],
  ["examples/imports.arch", "5f2a5ca7f609328ce8b6edc0fc940dc37329b4d537eba36c9857af755b500fd0"],
  ["examples/knob-flat.arch", "c4296f341ebf382fc15ee5db597b156192008f328bdd10dc5d08c67649f1c535"],
  ["examples/laneway-house.arch", "1b641b6ddf263ca5a6b43cd4ec00fc353599baf91dd5d58827be8a9daa0bc193"],
  ["examples/library.arch", "16c5ee0dd20f170872fbd04f27a3003b109658e93205a201eb05f5800a65ca45"],
  ["examples/materials.arch", "b189001de8d675f850001be4c1c7f8e7780546008a0251da3f63cf7ce6f6438d"],
  ["examples/museum-wing.arch", "f246eca09a24b7c2080ff2700fd94975200868c4b5d02f5da4e3d0fb5dfff8cb"],
  ["examples/museum-wings.arch", "450e567f4b788040160bcd812ac55c7de5cbe43774ef5d58af74d7a0ac1f5196"],
  ["examples/museum.arch", "02b968030154adcc8f2ca5ba086b1920a95fcf5b41ea13ace41198957742c94a"],
  ["examples/one-room.arch", "aea4cedd413f770ebe4501dadfce219ce31cc758d0f722f04db758291b53a661"],
  ["examples/parametric.arch", "f4332d48670c9ebbf1383cee34c41789059dc0ff13c93b35977d44143a5d8812"],
  ["examples/practice-office.arch", "415ae3a8aeffb84f20d8bcfa7b0e83f25779c5cf1e0f64be234bcbc42d15fbe5"],
  ["examples/relational.arch", "e67326b0198b404f958c6fe35dbcdd3cf90ff83abda3c89f3d919edbd4d5039d"],
  ["examples/remodel.arch", "0ee783bec36d7edd75b35b07dbe988043a0cffb28238be5674e1d177bb08b547"],
  ["examples/sheet-notes.arch", "9257209622789a0d1de4be69fdb748c6c52939db07795e480381cfd66adc1587"],
  ["examples/studio.arch", "3c60299cb7da092c0d2f92b957dc94a69d33aaff6bd086609f076975234eaee1"],
  ["examples/terrace-row.arch", "f562484c6f46e7d02bc415b291c8dd3937cad45f7f961d2949ab58b1df228b83"],
  ["examples/themed.arch", "8c4cd1a8dafb131413f306ab6a47904da78782dfe6067f84b79823604e955684"],
  ["examples/tiny-house.arch", "611b27f596db076043e38e042417a527ba993c396f5ffb6a89c424ad170d2fcf"],
  ["examples/townhouse.arch", "0c25bd4207afc6ba6b9c375ce1bf0aa0de0c29bc2c68f23ebaf20e38fbbd85df"],
  ["examples/transit-hall.arch", "5652bd9f413d767d6553c0c658082262ad0bd86abc2cf41237820362d720c5fc"],
  ["examples/turning-stair.arch", "9b80e9ab109a3b2826d4821261407eaaa04b6c71879cd28552fc7f8bcc5d6071"],
  ["examples/two-bed.arch", "68e2ed0b76753ceb10b0c0416b70ce9c9acc2876ab3e382be8a37e5c1b2a4c94"],
  ["examples/two-storey.arch", "8270a50214426c8ef16e3f10979c9ac4bc4a37b368f78f148343026039b93e3b"],
  ["inline:gable-attic", "ee2ab80e45769be8ded74094de7606da8df91244278880695f11e06c9dabae97"],
  ["inline:wing-attic", "5d4215475af0107e39f5492d13e81116c8f457d51fc6b928ccacc5a98678d4cd"],
  ["inline:section-attic", "a8bea86d877d39011a12b99952b0b07660fd163c79c70fa3bff88237ba04794b"],
  ["inline:low-attic", "1741153f5276ae35850451622badf56c3e8e5782499dd121211bffde3bbfae65"],
  ["inline:two-own-roofs", "e508b07fa6086e45909e7cdcb5488b4d9c512d0f72a4ab9ad920d64790c020b0"],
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
      storeys.forEach((_, i) => {
        const under = i > 0 && onto(i) !== undefined;
        const arrive = stairArrivals(storeys, i).length > 0;
        if (under) carried++;
        if (arrive) arriving++;
        expect(under && arrive, `${name} storey ${i}`).toBe(false);
      });
    }
    expect(carried, "storeys a roof is carried onto").toBeGreaterThan(0);
    expect(arriving, "storeys a stair arrives on").toBeGreaterThan(0);
  }, 60_000);

  it.each(BASELINE)(
    "%s: the surfaces measured before a stair was read under a roof",
    (name, digest) => {
      expect(stairUnderRoofDigest(API, ROWS.get(name)!.src, worldOf(name))).toBe(digest);
    },
    30_000,
  );
});
