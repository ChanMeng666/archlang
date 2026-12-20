/**
 * `describe --facts woflv` (card RM9.75, owner ruling RM-D189): the byte-identity law with the fact OFF,
 * and with it ON nothing but its own key.
 *
 * The fact is opt-in and adds no syntax, so without it nothing moves: every storey's SVG, `describe()`,
 * `lint()` and `compile().diagnostics`, and `describe()` with every OTHER opt-in fact asked for
 * ({@link woflvLawDigest}, `test/helpers/woflv-law.ts`), over the headroom law's rows and every plan of
 * `test/describe-woflv.test.ts` (83 rows).
 *
 * The digests were **measured against `src/` at `b3c0f3950`** (`main` before the fact; its `src/` is
 * `774d0512a`'s, against which the first 64 rows were measured and read the same): that tree's compiler
 * handed this suite's own digest body and these very rows; the head gives the same 83.
 *
 * Proved able to fail: with the fact computed whenever `headroom` was asked for too (a gate that leaks into
 * another fact's request), 78 of the first 82 rows went red, and so does the measured room, the row added
 * since. The four that stayed green are the four plans that do not resolve (`refused-kneewall`, `refused-collar`, `slope-after-flat`, `malformed-after-ceiling`),
 * whose summary carries no facts.
 *
 * A digest here moving is a finding to explain before it is a diff to re-measure.
 */

import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe as suite, expect, it } from "vitest";
import { compile, describe as describePlan, lint, type SceneSummary } from "../src/index.js";
import { makeNodeWorld } from "../src/cli/io.js";
import type { CompilerApi } from "./helpers/byte-identity-payload.js";
import { OTHER_FACTS, woflvLawDigest, woflvLawRows } from "./helpers/woflv-law.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const API: CompilerApi = { compile, describe: describePlan, lint };

/** Measured with `src/` at `b3c0f3950` (see the header): `[digest, row]`. */
const BASELINE: [string, string][] = [
  ["3ef8cc94a404d0c94148de8bf87c15607feb1b0ed7191b8702423449777a53b3", "examples/accessible.arch"],
  ["1c18dd013a66927e39ffe1e6ea7df9e53fe3d326a15871b8e6a316f0d2183e5f", "examples/aquarium.arch"],
  ["a8411824cbf0fe38788d47c8f84fe4a1611da5413019b59107f9985bdcf94868", "examples/attached.arch"],
  // RM9.299: fridge redrawn (was d55a9804)
  ["962ccf0376c0ea419038fe0db479ffdec2fe83dc4b7c9feef48434069f5b83d1", "examples/bungalow.arch"],
  ["af666d9a6282dbb7f196b23b962aa6e45387462c6fb12e7e8518d275028ea7a1", "examples/classroom-block.arch"],
  ["d53c7a97b58433df7c0a848a8c35ec285e47797e34fa2d1c54556c8410a7318a", "examples/clinic.arch"],
  // RM9.299: fridge redrawn (was 743258ab)
  ["9f26c0320472387835c8d3eb4ed300e76aa7f6d22597df4ee4101cc4c0d57d2f", "examples/corner-cafe.arch"],
  ["186794e9d6a8b878e89c2ec11fc602322e27cffd4f84411ff1b379a65734b587", "examples/courtyard-family.arch"], // RM9.299: fridge redrawn (was 9260b3cb)
  // RM9.299: fridge redrawn (was 31734559)
  ["6cf7a101b5fcf0e5ff7c7473695dca4924da1e0a71e26de49cae927a395efea4", "examples/courtyard-house.arch"],
  ["feb1c8a92b335c3c4cf8a5d9f2af4ae9ece31fa2f10f90551df7343af89118a3", "examples/furnished-flat.arch"], // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 26a14ebe)
  ["7acc826a8c356236bc38f12a0d927fb59c815ab0edc5bd8429a7065dc0c0f200", "examples/gallery-l.arch"],
  ["744ac8172de3eca305b84b8a34b7f9e18883eae6109fa2723b1d7f615403e29a", "examples/garden-house.arch"], // RM9.299: dryer, fridge redrawn (was 55ed73fe)
  // RM9.299: fridge redrawn (was 8ba6c517)
  ["a1de30026aeda069cd76f02e55e6b4b235bf1e03ee6f69b3b92f729d157728de", "examples/garden-loft.arch"],
  ["9eddcbddb3495a93e8e9915bdc29e6f3686a46fed4cd1cbc83167122afdf63aa", "examples/hexagon-pavilion.arch"],
  // RM9.299: dishwasher, dryer, fridge redrawn (was aa47d59c)
  ["fb6ceab2ec6ecacec2a276b1a334decf03831caf9a853202ce4ce8566ddf7bb4", "examples/hillside-villa.arch"],
  ["a904a0c59a28698c81228b3da7a617202f0130b14b47840781ccea9f1e59c42d", "examples/imports.arch"],
  ["1190dab0da097b3d3d184c9ffd5423c072a0ff1547d5c167b1be1885003d8b92", "examples/knob-flat.arch"],
  // RM9.299: fridge redrawn (was 20e7a99a)
  ["69b2d0f0f9557089d870e573108b811a2dfda1d464df3746f00344140e7e6297", "examples/laneway-house.arch"],
  // RM9.299: fridge redrawn (was 32ab5139)
  ["eecc256442feebbd398d47025fa6cf4627ea0d00164983d2e17addd8b554c962", "examples/library.arch"],
  ["6683dfe607f0d3d38e77723044c5058f3f87375154764ffc8e2c8c6415e0e02e", "examples/materials.arch"],
  ["71f6e729f30fc682ac207b59f2cc05e7082e75ec1d2105721eb6d4c1f6d8a6fb", "examples/museum-wing.arch"],
  ["fa23c2224b1946a3a2131b8aa3dd1b50e8812f7e6c59faaef342eeb56c3de85a", "examples/museum-wings.arch"],
  ["a2dd4459624f5c28cab0b5330d9d80d751fdde7497965cf519d1e28055ec6036", "examples/museum.arch"],
  ["1574ef16909ab0399128eb7456e4fb4494bf17d5fd7f53a239b4b4d5b44d21cf", "examples/one-room.arch"],
  ["9bd80bfd1638522146b724166968d33aab97165019c0683b3eb9ba2e774663c0", "examples/parametric.arch"],
  // RM9.299: fridge redrawn (was d6820143)
  ["58627b135d134889c86d29bad40ed47edbedb9215e9c271082a8f1b6e2255c03", "examples/practice-office.arch"],
  // RM9.299: fridge redrawn (was e1686eb4)
  ["828a9f64eb85b9a9b417a984c27f4c3838ed19fee37f8a9c661017d286fe87c9", "examples/relational.arch"],
  // RM9.299: fridge redrawn (was 696f35c5)
  ["1a4fe47a72b2299101f70c0e8e45a1bb0a30069f4aa177389cfc5e8612fe59ab", "examples/remodel.arch"],
  ["ac6247943c12eea8b6518f7026192208fd44fe5ba029dec6bfca17aec0daa949", "examples/sheet-notes.arch"],
  // RM9.299: fridge redrawn (was d068b5c2)
  ["674a5fd407af82d0aa57789b4b4f436978e08ad035eba5c0b13969212389907c", "examples/studio.arch"],
  // RM9.299: fridge redrawn (was 4091a3ad)
  ["79158f253b7340165a9784b81ce96797d5298a516fae7b311a88da9fa1cb077b", "examples/terrace-row.arch"],
  ["c34cba443d334c67e2aa0591f188cae20fe14639f9b740a27a1504f33c9db5cf", "examples/themed.arch"],
  // RM9.299: fridge redrawn (was a5010d75)
  ["d17f4266076182f9b2446bb6db4d45b8083db7f0c039bc40702ff12039a186ee", "examples/tiny-house.arch"],
  // RM9.299: fridge redrawn (was bae36792)
  ["044627c35ceb187daa2cfd83cb6bf8af3e403c06d64e2ea0e7a205c4e364c170", "examples/townhouse.arch"],
  ["0920f604f8071524dc25dc7b632acddf23a1d85c0aeec1761cebc34c5faeb3f4", "examples/transit-hall.arch"],
  ["ae16a064afa466c125b93a3f44b666491ba922548c0bdbec4d292db8325148f9", "examples/turning-stair.arch"],
  // RM9.299: fridge redrawn (was 471ee7c2)
  ["e8a5adc998a932e9e44be986670a37d39f55f685c233192c81c5754e26fe6c91", "examples/two-bed.arch"],
  // RM9.299: fridge redrawn (was d98082c9)
  ["8d65c301c1ea5cf9289180f20348b5a87cb1cfd750eb19f56185d3a006ba5f7a", "examples/two-storey.arch"],
  ["0c346a892c76c77a5b0a38968ff503056f09f6a547c46a2463e0558640229cef", "test/fixtures/roof-planes/entry-canopy.arch"],
  ["34b54058d9ccd45212621adc4217620a85fdd89fa554a7a0a9fe1b6e07ed1fca", "test/fixtures/roof-planes/gable-room.arch"],
  [
    "8a209a52d647acac95acaf179e6d2e61706afc3251651cd5f55858308fe743e6",
    "test/fixtures/roof-planes/measured-living-room.arch",
  ], // RM9.210
  ["53f8c5783436374ccca27524f84a9a15f74cb62f4db34f70e283874d5e3edaf2", "inline:gable-ceiling"],
  ["8a881cfabb83af0bfd07d2c67675f512cf39254cc7610b902a64a60c86a7b72b", "inline:gable-ceiling-flat"],
  ["2baf82ebd34f7a9d7b8f1401a0b06cb1e55a230083288fa89c6fa59510f1ca8d", "inline:mono-ceiling-flat"],
  ["fa6ac325e3f3c542319261819f58213dd87bb103ad7a3e0a038585c9b6b39f03", "inline:constructed-section-degrees"],
  ["f73340084b242997ee70f72046b324092400fa240bb4710e3f3dfa1bc190a194", "inline:polygon-rise"],
  ["24d4c94001ecebdfe1d2b7862127f8b2b6a3d755ff4a5db766ef192b491fe320", "inline:refused-kneewall"],
  ["ded4bab0782f1764e8c6ae7f8b1347292d0e6974591d526ccdef94c8d8762519", "inline:refused-collar"],
  ["cac0f4a3b7272be9b93362b5d009c455f039ba8f1dbd3e877a09dcb795f66677", "inline:slope-as-names"],
  ["eb5e8761d353dadf3350eb1b5a3ef74102b13ada30de299268e6fde6d94a3755", "inline:slope-reassigned-after-roof"],
  ["a70a8ea3ac492ff408550bb4925c71565b52e3f9389978910d2610ce8f2537df", "inline:slope-called-after-roof"],
  ["afa9482a29b016126b36e4c2b82efed65a1fa8268bf6a5855ece25a719212123", "inline:slope-after-flat"], // RM9.146 (was 26f5a7ea): its `E_PARSE.expected` gains `roof_window`, a new statement keyword; taking it back out of every `expected` gives 26f5a7ea · then roof status (was 4c4e57b2): its `E_PARSE.expected` gains `status`, a new roof clause; taking it back out of every `expected` gives 4c4e57b2
  ["37dc8f5e3bc2b392e39b2d925957215ec4d964ef0cbd5cc4124816a610738527", "inline:malformed-after-ceiling"], // RM9.146 (was 0224ab7e): its `E_PARSE.expected` gains `roof_window`, a new statement keyword; taking it back out of every `expected` gives 0224ab7e · then roof status (was 2b38132b): its `E_PARSE.expected` gains `status`, a new roof clause; taking it back out of every `expected` gives 2b38132b
  ["7e3284d6f78b2638c2216cde86d40648c0b8b04e144e89c48601b3a26196a76a", "inline:placed-gable-turned"],
  ["fa868998760fd058ce4a6c8219f0b945218b440a497563aeec0b59412a45919a", "inline:collar-edge-snap"],
  ["1bdb9ebccc1074f7e43d39888c21ca81c886a3801731621cd920b58d35e64f2c", "inline:attic-before"],
  ["3307df75cb949c4904814c7655b6451e230746418081e0250f24a4cd87f87a1e", "inline:attic-flat-2000"],
  ["0198e778c5233e38f017b84942a0489501d48165aefb49bec560f41c4c4265fe", "inline:attic-partition-void"],
  ["0eacb329728b9001ed1d3726bf3087fc4edbd1e83805d81bf27eccd0518c4c9b", "inline:attic-partly-covered"],
  ["567e576aa245e8d46edff5edce0abbf72c45ed2a825379a8b7fcd071f69cb744", "inline:woflv-no-use"],
  ["61ac5774d8008bfca6e3dfbc4c30ae1f505f17a1c54f1bfd38f72603379badf3", "inline:woflv-storage"],
  ["c33adbc037203fc63077ab6d5416d366ae67283f50723c4a3da073c7e10740ab", "inline:woflv-terrace"],
  ["65c636a9a80332c8b598520677a346146c16cc405b06a7cf4373cbb8bf73a47e", "inline:woflv-stair"],
  ["ae1e87a77195db1c1c71d4e8be23b515f71672910e4e64d19dda3dcdfee3f155", "inline:woflv-column"],
  ["4362377d86a985208e9108a3833278ee2b6862edfd9f67bd289a66646cac7bfc", "inline:woflv-fireplace"],
  ["35a875eb5213ccaf191a42a1d5a0110899b96d65f34cf3c29708eac19185ddc5", "inline:woflv-raised"],
  ["0b0bf8f793901196cd243f2c61811d6c8e909745f954b58fa63e02e367553ea5", "inline:woflv-attic-before"],
  ["90ccad8b6f8cc595eb3248f875fd0a0bc9c9fbf694fa865317724fa25289a34e", "inline:woflv-attic-after"],
  ["08a9d5d04d7724d6a14437bbebfb8ef4ce9f6a7c2d120d21ba407d2447676a13", "inline:woflv-partition"],
  ["400dc8d3c8164afcb1c80949f9ca20e215cc08613f6a5d0e266eb34dbd90e353", "inline:woflv-partly-covered"],
  ["718e92032c611796a6ea08ae59c187a3174828be05c1f321ef9d962ff5026c3a", "inline:woflv-round-room"],
  ["cda1c483c76334a58bd5cd7d8ea129d8eeb765eb197f82c164452b7f544f9f85", "inline:woflv-overlap"],
  ["b66b55a58e2f9e53dc4b8b3a10bc7ef4e00f2b7c7279e636ffb1f3a56e8ce13e", "inline:woflv-lift"],
  ["3750fca5284b560cecaf8a35a17717f8b749f52af7f931a8862767bcc34ee38b", "inline:woflv-escalator"],
  ["d68129e9bf7770234330305512cc1a245e44bcd945056893ce37e9fc41aa9414", "inline:woflv-sliver"],
  ["3fd8e793bfebea82d9c1cd80405e4272af8060d73fb559a2e431cb885f4a2a16", "inline:woflv-l-stair"],
  ["aea26a2d99286251696c6143240ce53f26a0cf66c3dc90b250e3a15293ba1632", "inline:woflv-column-in-wall"],
  ["0496ebacaa92ae85fa3a4181b2ab0aa14d1b881fc4f4393569103d53514841e0", "inline:woflv-column-in-partition"],
  ["4be1d68c2ff7abd247fbfff10040ac1165571ff2d4983e57fb05912e13f342a1", "inline:woflv-stair-in-partition"],
  ["7b76ee9b45708bcf466647d4c96ab628a336a9bfc2e344b6635f125f3633dc6f", "inline:woflv-column-on-floor"],
  ["5789068856d319cc8f6f07122a23546ef2233de1a554bca98ea389289668d2f3", "inline:woflv-pile-400"],
  ["8f3b32487f5372ec6ee27814f256358fa6b3b3e1effecaffd5da65b2758baddd", "inline:woflv-pile-720"],
  ["a8437d281f9bcfc14a7d25cff32edca65105518f9f240b69bfff959dd0ec89df", "inline:woflv-turning-stair-roof"],
];

const ROWS = new Map(woflvLawRows(ROOT).map((r) => [r.name, r]));

/** The summary without its `woflv` keys, at the top level and per storey. */
function withoutWoflv(s: SceneSummary): string {
  const { woflv: _top, ...top } = s;
  return JSON.stringify(s.levels ? { ...top, levels: s.levels.map(({ woflv: _l, ...l }) => l) } : top);
}

suite("woflv fact — the byte-identity law", () => {
  it("the table and the rows are the same set", () => {
    expect(BASELINE.map(([, name]) => name)).toEqual([...ROWS.keys()]);
  });

  it.each(BASELINE.map(([digest, name]) => [name, digest]))(
    "%s: off, the payload measured before the fact existed",
    (name, digest) => {
      const row = ROWS.get(name)!;
      const world = row.dir ? makeNodeWorld(row.dir) : undefined;
      expect(woflvLawDigest(API, row.src, world)).toBe(digest);
    },
    30_000,
  );

  it.each([...ROWS.keys()])(
    "%s: on, only the `woflv` keys are added",
    (name) => {
      const row = ROWS.get(name)!;
      const opts = row.dir ? { world: makeNodeWorld(row.dir) } : {};
      const off = describePlan(row.src, { ...opts, facts: OTHER_FACTS });
      const on = describePlan(row.src, { ...opts, facts: [...OTHER_FACTS, "woflv"] });
      expect(withoutWoflv(on)).toBe(JSON.stringify(off));
      if (on.ok) expect(on.woflv).toBeDefined();
    },
    30_000,
  );
});
