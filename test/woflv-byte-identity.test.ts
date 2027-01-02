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

import { withoutExpect } from "./helpers/without-expect.js";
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
  // Keep a blank line between digest rows (corpus-digests.test.ts).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 3ef8cc94).
  ["c66c8c700f8b91fba43841793aad58daeb27735ebbfa4694b4e3a4031a4ac7a5", "examples/accessible.arch"],

  // RM9.630: parallel jambs on curved doorways (was cafa8591).
  ["e49ca4cf074d27597d0b5b606af992fbcd4fc2615d4926e581a7150776930d26", "examples/aquarium.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 1c18dd01)

  // RM9.458: `depends` lists what a room in a `strip` reads (`on`, `params`); owner agreed 2026-12-24 (was a8411824)
  ["4c7d5b3bfb82349922fba1699634325cffdb7ceddc2ad7ea1e7f25dc051a1dd8", "examples/attached.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 3bc4d089). RM9.299: fridge redrawn (was d55a9804)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 22c9a94d).
  ["845a67aa8c8b6b6f206d245a239a2867bc31a76e6763d6de8df3001820a663e4", "examples/bungalow.arch"], // RM9.949 (was 22c9a94d)

  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 49594b3f).
  ["23cc127f5bb067c451b6dc450bc02bc00c034365c37d4921760187c164ff1c03", "examples/classroom-block.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was fe1f88dc). RM9.510: a free wall end stops on its last point (was da7b5417). RM9.542: classroom-block's first pupil pan stands 25 mm along its wall (was af666d9a)

  // RM9.667: round deducted stamps once (was 4eb92c72).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 512acd2e).
  ["82b6b74575237e386620072075fe49f845d5846efbdd069f39b8f99347b70dde", "examples/clinic.arch"], // RM9.949 (was 512acd2e); RM9.621: the wall-thickness figures leave the floor for one line of words (was d53c7a97)

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was ad9ff1e8). RM9.299: fridge redrawn (was 743258ab)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was a52beba6).
  ["b9f2405d9ca443831ff4c76a7210abd5da716fe2548dcdd9730044d4b04d66fc", "examples/corner-cafe.arch"],

  // RM9.347: courtyard-family bedroom window moved along the wall (was 472b4d2e).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was fc684c40).
  ["0f4c6fc19e139af5a2eee3dd44a8ec8548d57d1603f863fc5c0668390eb77d87", "examples/courtyard-family.arch"], // RM9.949 (was fc684c40); RM9.299: fridge redrawn (was 9260b3cb). RM9.299: bunk_bed and crib redrawn (was ed453860); RM9.613: a door onto a walled-in court is no entrance (was 2de0578e)

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 07d04246). RM9.299: fridge redrawn (was 31734559)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was d366d0de).
  ["66a759fc0b6bb85ae05f4f32cf1f2ed3c95a97531f6326d956cf9447952c3307", "examples/courtyard-house.arch"], // RM9.949 (was d366d0de)

  // RM-D488: `detourRatio` counts from the door's inner wall face (was 4d3336de).
  ["1b8e2da1ec3657c476d4381ea15d7a5d6ff9c028f2062c3e870ae1a71f467bb8", "examples/furnished-flat.arch"], // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 26a14ebe). RM9.299: vanity redrawn (was 83a0147d); RM9.299: the bidet redrawn (was 1a11ebbd)

  // RM9.667: round deducted stamps once (was c1eabf92).
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was bef9a07f).
  ["3b2e6b6ea2f35e213b7695374a4bad3ba94a52d8a47acefc6882988d91d033c0", "examples/gallery-l.arch"], // RM9.820: overall size rounded to 0.01 mm (was bef9a07f). RM9.621: the wall-thickness figures leave the floor for one line of words (was 7acc826a)

  // RM9.667: round deducted stamps once (was c11b3475).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 2433ac89).
  ["d55c1f6c0231c9a32ef4d4295d14337314c239b81c9900bc1409c2d227e208c7", "examples/garden-house.arch"], // RM9.949 (was 2433ac89); RM9.735: pool fence over lawn (was 43b01614). RM9.299: dryer, fridge redrawn (was 55ed73fe). RM9.299: the bicycle redrawn (was 8b57eed1)

  // RM9.299: fridge redrawn (was 8ba6c517)
  ["467126bce8a4336298c1895859429fa643adee8f3a30e2374e8daa70b9e51d1f", "examples/garden-loft.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 2da983ea). RM9.438: example source edited (was d7d7c74e)

  // RM9.630: parallel jambs on curved doorways (was 297c1589).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 7c20bcb2).
  // RM9.1103: this example's sliding door writes `slide right` (was e00993b0).
  ["9af71514803ba9d4fa61ffde171c5ec0cc15d6617edab1b6b8b11fe04758e07c", "examples/hexagon-pavilion.arch"], // RM9.949 (was 7c20bcb2); RM9.789: `clearances` measures a curved door at the door, or says it cannot (was 9a61f22b). RM9.609: hexagon-pavilion's east and west partitions run into the drum (was 9f21d313). RM9.510: a free wall end stops on its last point (was fa96dd17). RM9.367: remove duplicate φ6000 (was 9eddcbdd)

  // RM9.1013: a `sofa_l` is checked by the L it draws (was 1215af82). RM9.621: the wall-thickness figures leave the floor for one line of words (was f9122914). RM9.299: dishwasher, dryer, fridge redrawn (was aa47d59c)
  // RM9.936 (RM-D487, was 7350d953): hillside-villa's garage is 200 mm short of two bays and says `expect`.
  // RM9.949 (was 806ecc06): a sliding door is read by its one moving panel, or the example door changed.
  // RM9.820 (was 806ecc06): overall size rounded to 0.01 mm.
  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was 96a5525d).
  // RM9.1069: the opening over a stair is drawn over it (was 12261cef).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 7350d953).
  // RM-D488: `detourRatio` counts from the door's inner wall face, on the tree joined with the third batch's paint order (RM9.1069) (was b966da73).
  ["87b162db31b19c0444e2153e9cdd68a527fde6402f174500c1acd08aa0b9cfcf", "examples/hillside-villa.arch"],

  ["a904a0c59a28698c81228b3da7a617202f0130b14b47840781ccea9f1e59c42d", "examples/imports.arch"],

  // RM9.347: knob-flat bedroom window moved to the right wall (was be690e17).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was e92885a7).
  ["b0864b7c8502ea7a8285f1b71dd8dcec1ede517bc4aca89782a5de448ef3ab84", "examples/knob-flat.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 1190dab0)

  // RM9.299: fridge redrawn (was 20e7a99a)
  // RM9.458: `depends` lists what a room in a `strip` reads (`on`, `params`); owner agreed 2026-12-24 (was 3376dc4b)
  ["42d3ed3e71f8ad375707ee71b685866361ba8b2e14e5e74df187914ec2b11c22", "examples/laneway-house.arch"], // RM9.949 (was 003031eb); RM9.621: the wall-thickness figures leave the floor for one line of words (was 77983446). RM1.5b: the north arrow's last decimal rounds a half away from zero (was e9d44294)

  // RM9.299: fridge redrawn (was 32ab5139)
  // RM9.630: parallel jambs on curved doorways (was a05841c2).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was f7840552).
  ["ef489fe714153db7f3f17904ae865f238f3ff221fd17b2a307d908c64ac254bc", "examples/library.arch"], // RM9.789: `clearances` measures a curved door at the door, or says it cannot (was ef5b42b8). RM9.621: the wall-thickness figures leave the floor for one line of words (was 696f1722). RM9.367: remove duplicate R8000 and φ16000 (was 8e87a154)

  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was 99011d92).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was ee5b94ab).
  ["742dfe2712ca93736f2b9c372b22a219b2cd9391c7cd366cfa3da6bd98f9176e", "examples/materials.arch"], // RM9.949 (was ee5b94ab); RM9.621: the wall-thickness figures leave the floor for one line of words (was dc9ab6b3). RM9.424: the corner of two walls is mitred (was 6683dfe6); RM9.460: bbox_outer follows the drawn corner; owner agreed 2026-12-25 (was 8b0d689b)

  // RM-D488: `detourRatio` counts from the door's inner wall face (was 2f27edbd).
  ["c7b48d9373ec4431c02f2e761fdb3436512a1f8fbd5ad008f744cb7949f8ab10", "examples/museum-wing.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 71f6e729)

  // RM-D488: `detourRatio` counts from the door's inner wall face (was ad251f74).
  ["60858ab69e1e7c3fb46fae8dc74a83378a70b92fb198bfd28ad642f6e642cfdb", "examples/museum-wings.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 9099a3a2). RM1.3c: museum-wings' two main leaves are one doorway (was fa23c222)

  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was f0fb84b7).
  ["7929cfbc68bb036815019e14ceee1815d2b1c5e3ad0ca8ea9daf10c877e13313", "examples/museum.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was a2dd4459)

  ["1574ef16909ab0399128eb7456e4fb4494bf17d5fd7f53a239b4b4d5b44d21cf", "examples/one-room.arch"],

  ["9bd80bfd1638522146b724166968d33aab97165019c0683b3eb9ba2e774663c0", "examples/parametric.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 34b351cc). RM9.299: fridge redrawn (was d6820143)
  // RM9.667: round deducted stamps once (was fabb8ee2).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 332accab).
  ["a9bbab1d4dad05efa7ccc3ef3969f18ab785abcad0acd4bb5f9d2d98bd8c7317", "examples/practice-office.arch"],

  // RM9.299: fridge redrawn (was e1686eb4)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 07433e1d).
  ["46cadf65e8bb375ba1c69cf27604b870929b602dff271682aa28f15f55b64bdc", "examples/relational.arch"],

  // RM9.299: fridge redrawn (was 696f35c5)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was ded23787).
  ["a650e24612c05d00ea872d5984406c6519ac040e28346dd7b38e6fa6a5b8196b", "examples/remodel.arch"],

  ["eff4e08255cd68f0f8b356c40f694f0bcfccd1f78d7ce73cbb69ae7efa657702", "examples/sheet-notes.arch"], // RM9.949 (was 94534327); RM9.621: the wall-thickness figures leave the floor for one line of words (was ac624794)

  // RM9.299: fridge redrawn (was d068b5c2)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 897b25c2).
  ["45e163a68c55a2de64032a3a47a1c188c8edaa872b4282018c2c7f15f113af61", "examples/studio.arch"],

  // RM9.299: fridge redrawn (was 4091a3ad)
  // RM9.667: round deducted stamps once (was b602f686).
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was f8adb7c8).
  ["789f5beec1c1e9062c4f73b83710eca2b9ceb90deae1aa1fc600d50e3618e04d", "examples/terrace-row.arch"], // RM9.949 (was f8adb7c8); RM1.5b: the north arrow's last decimal rounds a half away from zero (was 7cbe7e67)

  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 71c10ad1).
  ["5fe96758e814d85ee554b13361cd90237123f1de200cc6fe780363c1a30e6810", "examples/themed.arch"], // RM1.5b: a printed negative half rounds away from zero (was c34cba44)

  // RM9.299: fridge redrawn (was a5010d75)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 9856c644).
  ["a82b94009de50008d602aaee1dd218c90d41b4ddde2ab3f43bb261b501259047", "examples/tiny-house.arch"], // RM9.438: example source edited (was 5eb8986d)

  // RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was 0a10d28e). RM9.299: fridge redrawn (was bae36792)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was a90b012e).
  ["ac175b0fa2223979aa7f69623e937774e3c7cfeadb531985cbffac514dfa5c0f", "examples/townhouse.arch"], // RM9.949 (was a90b012e)

  // RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was fc994ab7). RM9.458: `depends` lists what a room in a `strip` reads (`on`, `params`); owner agreed 2026-12-24 (was 0920f604)
  // RM9.651: 65.475 m² rounds to 65.48 in the unpaid zone and adds 0.01 to both totals (was aae4afe0).
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 41c693b7).
  ["911635dde342a934f6d6000908f635b5c615f0b5351d48a913d83e48902cc4c1", "examples/transit-hall.arch"], // RM9.949 (was 41c693b7)

  // #2264: `stairs` landings gain `after_riser`, `level_mm`, `level_omitted`; owner agreed 2026-12-24 (was ae16a064)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was fc114e14).
  ["0bc4c02d027a6ae8d227977e1565d8b04eac307e134b9c289ccefa269d300c21", "examples/turning-stair.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 2ac33c33). RM9.516: a default sill is marked `sill_default` (was 81d5ce39)

  // RM9.299: fridge redrawn (was 471ee7c2)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was bcdc7dae).
  ["978002ef8911abf2169cdfdaceb76b2e4411e56a1ceadb79a23f9b4f1078b53c", "examples/two-bed.arch"],

  // RM9.299: fridge redrawn (was d98082c9)
  ["877c501649e323508f9a461a05f8a443e75b89cd627799837bf6213bf378a32d", "examples/two-storey.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was a64a9581). RM9.516: a default sill is marked `sill_default` (was 209f5c55). RM9.438: example source edited (was 02a3d326)

  ["0c346a892c76c77a5b0a38968ff503056f09f6a547c46a2463e0558640229cef", "test/fixtures/roof-planes/entry-canopy.arch"],

  ["34b54058d9ccd45212621adc4217620a85fdd89fa554a7a0a9fe1b6e07ed1fca", "test/fixtures/roof-planes/gable-room.arch"],

  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 19441f7e).
  [
    "1b13d95fde24af69c2e889b625f82c7598ee56a7a6b1ac7fa602446c0ee9fef6", // RM9.516: a default sill is marked `sill_default` (was 8a209a52)
    "test/fixtures/roof-planes/measured-living-room.arch",
  ], // RM9.210

  ["53f8c5783436374ccca27524f84a9a15f74cb62f4db34f70e283874d5e3edaf2", "inline:gable-ceiling"],

  ["8a881cfabb83af0bfd07d2c67675f512cf39254cc7610b902a64a60c86a7b72b", "inline:gable-ceiling-flat"],

  ["2baf82ebd34f7a9d7b8f1401a0b06cb1e55a230083288fa89c6fa59510f1ca8d", "inline:mono-ceiling-flat"],

  ["fa6ac325e3f3c542319261819f58213dd87bb103ad7a3e0a038585c9b6b39f03", "inline:constructed-section-degrees"],

  ["f73340084b242997ee70f72046b324092400fa240bb4710e3f3dfa1bc190a194", "inline:polygon-rise"],

  ["24d4c94001ecebdfe1d2b7862127f8b2b6a3d755ff4a5db766ef192b491fe320", "inline:refused-kneewall"],

  ["ca33ce7e59d584233983c63a44ccb4b26d0b1254a767c0cf51d08b0859025073", "inline:refused-collar"], // RM9.464 (was ded4bab0): only the refusal's sentence moved, "must lie above `ceiling`" to "must lie no lower than `ceiling`"; swapping it back gives ded4bab0

  // RM9.718 (was cac0f4a3). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was a187b32d). W_HABITABLE_NO_WINDOW hint only.
  ["41184f30cc32ef2cb29ef14e5b53231b62e279b14853de13dfee853f4459f0bd", "inline:slope-as-names"],

  ["eb5e8761d353dadf3350eb1b5a3ef74102b13ada30de299268e6fde6d94a3755", "inline:slope-reassigned-after-roof"],

  ["a70a8ea3ac492ff408550bb4925c71565b52e3f9389978910d2610ce8f2537df", "inline:slope-called-after-roof"],

  // AF12b (was afa9482a, now cfdb90d9): `expect` can start a plan statement here. Removing it from `E_PARSE.expected` restores the old digest.
  ["cfdb90d96114a3dc584751f7312ea244feb9e666d1b5836d2fc82abcdb0c85ce", "inline:slope-after-flat"], // RM9.146 (was 26f5a7ea): its `E_PARSE.expected` gains `roof_window`, a new statement keyword; taking it back out of every `expected` gives 26f5a7ea · then roof status (was 4c4e57b2): its `E_PARSE.expected` gains `status`, a new roof clause; taking it back out of every `expected` gives 4c4e57b2

  // AF12b (was 37dc8f5e, now ba14490d): `expect` can start a plan statement here. Removing it from `E_PARSE.expected` restores the old digest.
  ["ba14490d5811b115b0c27284979e1d8f5a7812d3cda54248cabdc55d160c6d4a", "inline:malformed-after-ceiling"], // RM9.146 (was 0224ab7e): its `E_PARSE.expected` gains `roof_window`, a new statement keyword; taking it back out of every `expected` gives 0224ab7e · then roof status (was 2b38132b): its `E_PARSE.expected` gains `status`, a new roof clause; taking it back out of every `expected` gives 2b38132b

  ["4f031d0397c70f2fe5f40cb2ca573932cc67b9833ceb0744fb7f643126dd5e36", "inline:placed-gable-turned"],

  // RM9.718 (was fa868998). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 628dbef2). W_HABITABLE_NO_WINDOW hint only.
  ["e9ee3bc0809ae53e912d3dd72268e50582caa20b7d46e1d8398833c29d5cce24", "inline:collar-edge-snap"],

  ["1bdb9ebccc1074f7e43d39888c21ca81c886a3801731621cd920b58d35e64f2c", "inline:attic-before"],

  ["3307df75cb949c4904814c7655b6451e230746418081e0250f24a4cd87f87a1e", "inline:attic-flat-2000"],

  ["73e24a47bc417f9428c438179e2034e29903b65a83eff779374ba81c983777fa", "inline:attic-partition-void"], // RM9.510: a free wall end stops on its last point (was 0198e778).

  ["0998538752352ea47a2549b36c81c08ba4f44c8d32ca5427232fb39c5944319a", "inline:attic-partly-covered"], // RM1.5b: a printed negative half rounds away from zero (was 0eacb329)

  ["567e576aa245e8d46edff5edce0abbf72c45ed2a825379a8b7fcd071f69cb744", "inline:woflv-no-use"],

  ["61ac5774d8008bfca6e3dfbc4c30ae1f505f17a1c54f1bfd38f72603379badf3", "inline:woflv-storage"],

  ["c33adbc037203fc63077ab6d5416d366ae67283f50723c4a3da073c7e10740ab", "inline:woflv-terrace"],

  ["3a8b6e129f9a2ebf793a6bb227a4a49483117dc35bf13738760753c3fbd35b85", "inline:woflv-stair"], // RM9.949 (was 65c636a9): a sliding door is read by its one moving panel, or the example door changed

  ["3680a378bc5c1827f1456d393139073fc91d57cb189ace6ef6b00e309ffd9672", "inline:woflv-column"], // RM9.469: overlay walk goes round columns (was ae1e87a7)

  ["4362377d86a985208e9108a3833278ee2b6862edfd9f67bd289a66646cac7bfc", "inline:woflv-fireplace"],

  ["35a875eb5213ccaf191a42a1d5a0110899b96d65f34cf3c29708eac19185ddc5", "inline:woflv-raised"],

  ["0b0bf8f793901196cd243f2c61811d6c8e909745f954b58fa63e02e367553ea5", "inline:woflv-attic-before"],

  ["90ccad8b6f8cc595eb3248f875fd0a0bc9c9fbf694fa865317724fa25289a34e", "inline:woflv-attic-after"],

  // RM9.718 (was 08a9d5d0). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was c5dc729e). W_HABITABLE_NO_WINDOW hint only.
  ["c214bd5002b31cebc1bd30b733c1041403a6054e86041f3e5032bb124ed670bf", "inline:woflv-partition"],

  ["2728dbbf5dce66a3d20cccdffccfaf52deee117023470477b431be969d53c3ac", "inline:woflv-partly-covered"], // RM1.5b: a printed negative half rounds away from zero (was 400dc8d3)

  ["718e92032c611796a6ea08ae59c187a3174828be05c1f321ef9d962ff5026c3a", "inline:woflv-round-room"],

  ["cda1c483c76334a58bd5cd7d8ea129d8eeb765eb197f82c164452b7f544f9f85", "inline:woflv-overlap"],

  // RM-D488: `detourRatio` counts from the door's inner wall face (was b66b55a5).
  ["f7dd8a217ba2635c7ca4da928d8ece8b54e7387524f998c15cfc3cc10eb58818", "inline:woflv-lift"],

  ["3750fca5284b560cecaf8a35a17717f8b749f52af7f931a8862767bcc34ee38b", "inline:woflv-escalator"],

  // RM9.923 F2, the walk's cells stand in the middle of the plan (was d68129e9).
  ["bb6a265c2a4a8dfbd40dc41a704de2a8a9b67194747739e791a097c991c344be", "inline:woflv-sliver"],

  // #2264: `stairs` landings gain `after_riser`, `level_mm`, `level_omitted`; owner agreed 2026-12-24 (was 3fd8e793)
  // RM9.667: round deducted stamps once (was e2c1e2d9).
  ["b362317c4eabe0d79fbfc73bcbaf35779131901d37e5461a1b7634b7c70c110c", "inline:woflv-l-stair"],

  // RM9.718 (was aea26a2d). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 8069f2ac). W_HABITABLE_NO_WINDOW hint only.
  ["779a4ea3f8dd60bb24a818f8d37ae05a69dd240b6cccd9e9aa847b30c87eecd2", "inline:woflv-column-in-wall"],

  // RM9.718 (was 0496ebac). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was dfdfd537). W_HABITABLE_NO_WINDOW hint only.
  ["d505bda490feba171a9b34c82459d716ccdc9168b096d494700755fc1ce5d3a0", "inline:woflv-column-in-partition"],

  // RM9.718 (was 4be1d68c). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was fb53a8d0). W_HABITABLE_NO_WINDOW hint only.
  ["4930ca7aae2e01dee637efded8b2490a067103a7323e89d617b866abb90eca30", "inline:woflv-stair-in-partition"],

  // RM9.718 (was 7b76ee9b). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was b2d457d5). W_HABITABLE_NO_WINDOW hint only.
  ["7249cf957e599f818b2bfc8955b829d76233a6c27c210e11abb5418e5f547fde", "inline:woflv-column-on-floor"],

  // RM9.651: the 9.15 and 9.45 m² outlines print as 9.2 and 9.5 (was 57890688).
  ["81afb61d5069b076ea4228b0c00b4a91470d41411446e6f663f34b92ef6fd473", "inline:woflv-pile-400"],

  // RM9.651: the 9.15, 9.45, 10.65 and 10.95 m² outlines round up at tenths (was 8f3b3248).
  ["3ed23fbd3a2d03db5b3bbb28b0bbb6d20e49684e28e9b6bac2efa24c0eed58ba", "inline:woflv-pile-720"],

  // #2264: `stairs` landings gain `after_riser`, `level_mm`, `level_omitted`; owner agreed 2026-12-24 (was a8437d28)
  // RM9.533: the roof written on level 2 is read over the stair that arrives there: one W_STAIR_HEADROOM_LOW (1500 mm
  // at its head) and that stair's `under_roof`; without those two the digest is the old one (was 01d193df)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 0d6a9408).
  ["ec1780a2cd0da778481b8dd408daee5aeb44782ae4d1aaff4cbdd24e5ba74737", "inline:woflv-turning-stair-roof"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was ed36893c). RM9.516: a default sill is marked `sill_default` (was a846a527)
];

const ROWS = new Map(woflvLawRows(ROOT).map((r) => [r.name, r]));

/** The summary without its `woflv` keys, at the top level and per storey. */
function withoutWoflv(s: SceneSummary): string {
  const { woflv: _top, ...top } = s;
  return JSON.stringify(s.levels ? { ...top, levels: s.levels.map(({ woflv: _l, ...l }) => l) } : top);
}

suite("woflv fact — the byte-identity law", () => {
  it.each([
    ["inline:slope-after-flat", "afa9482a29b016126b36e4c2b82efed65a1fa8268bf6a5855ece25a719212123"],

    ["inline:malformed-after-ceiling", "37dc8f5e3bc2b392e39b2d925957215ec4d964ef0cbd5cc4124816a610738527"],
  ])("%s: restores the pre-expect digest", (name, was) => {
    const row = ROWS.get(name)!;
    const world = row.dir ? makeNodeWorld(row.dir) : undefined;
    expect(woflvLawDigest(withoutExpect(API), row.src, world)).toBe(was);
  });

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
