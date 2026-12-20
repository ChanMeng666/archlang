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
  ["8b38509c80545ae419b96083f6cc9f1fcd89e429ba665d2e863a9790452977d0", "examples/accessible.arch"],
  ["87c006704c06f204f3b3b70909a78ac774251cc2c8123dfdfdcd7b4ba2bf638c", "examples/aquarium.arch"],
  ["0da97f1c4b19cd52a85855cd9e38f3047d205cec8337ac44578f34471af1a753", "examples/attached.arch"],
  ["f921f806aea5157337e999e5214f80f3f9d393d1de28077b683dee5208476ffe", "examples/bungalow.arch"],
  ["dd094d6b27db962905bbab38938e96a6fd1faf18827ef6b4f6af19939f71fd43", "examples/classroom-block.arch"],
  ["598648f948802be6e284e902322cf385c7636fa36451a8bfcb4c6e6bd9970206", "examples/clinic.arch"],
  ["924c0e21b82b90c24f62ffb9705731dfe13fd3dce3b05392a266e5d4ff0d3bfb", "examples/corner-cafe.arch"],
  // RM9.299: bunk_bed, crib redrawn (was f634734e). RM9.299: bunk_bed, crib redrawn (was 5b8a15c3)
  ["e4f90dbc4b1c72ca671f84877c1fcacb642cb331ae90f33d367b7f12823f64ce", "examples/courtyard-family.arch"],
  ["e6a8bce6da3e0df06945baefacf2254102ce6cd17d5101e116f17d165d01afae", "examples/courtyard-house.arch"],
  ["b5188a34b7de79dd699169d3dfcfd72fea19bac27608a1c2ce5a14d7af6e59e7", "examples/furnished-flat.arch"], // RM9.299: vanity redrawn (was 0f89ef77). RM9.299: the bidet redrawn (was 0e77c20c)
  ["22949af166f83c1bb014792294aa7bef1e930e9a3dfcb704f61901c3f9972650", "examples/gallery-l.arch"],
  ["95168debf7171dc7649925ffef9889799ba13e1ae3a3c5b2adbe45145f42b93c", "examples/garden-house.arch"],
  ["e31bd732518ef31610fae4feda1a04c81cac6786384b8efb351d09033f173c10", "examples/garden-loft.arch"],
  ["9c421fb0e36afba7711e384068be90b52dc6ee9082e8ffd9f9c88b83de68685a", "examples/hexagon-pavilion.arch"],
  ["11d02fc08c3f6d87483d285c624881cbace9d570a6af4a6253f797e26a8fae49", "examples/hillside-villa.arch"],
  ["b5f12eb41bdf007abfdcf33bf3348d67d0eb381d8760e5a4adb1553745716572", "examples/imports.arch"],
  ["1c1b50a07ea70a3f973ff16740512432efda9ce9678e7d4c550b57ffab2b1b7b", "examples/knob-flat.arch"],
  ["1b3de0af197c5b03cc26e06c785348ea625cc3ce6682e673218d96813799fd28", "examples/laneway-house.arch"],
  ["90d1377d3d118505155fc2c3f22aadebeabce92b22c1da26b35900b348bfa15f", "examples/library.arch"],
  ["c2398a6ff2582768111df7fd9ef8d0d7e9c56ea112b16f17c11216216f278f46", "examples/materials.arch"],
  ["0a22b195f2365cd493d6a757dc68e660cab82bd7454ad71a50ac61129f5b99ee", "examples/museum-wing.arch"],
  ["f2f259fc28d02da0a1dc793d640f64ae7dd0aed81d56553fe2ad565cdb12716d", "examples/museum-wings.arch"],
  ["6b52488585a1711b5aed3f796f581c3d43cdd7197afb5fe5016524c0575796bf", "examples/museum.arch"],
  ["14f784bbc0e84e870fd17baeb4cf8c9f209cf1b13806dabd6fc0042202f02f1a", "examples/one-room.arch"],
  ["6f0189c3dcf57fcf7ce0152a88578d56e729e0a28ecf0bbb7e0628c1a591222d", "examples/parametric.arch"],
  ["af784f78c07050fbf878144978dcba778ddff026ce401eb51fd84ce4025bb3fe", "examples/practice-office.arch"],
  ["ff6bc6f998db05cefb1361f0ebd1cd4154f333d84f45ac6b70e1e90dcd49906d", "examples/relational.arch"],
  ["8c6d3ef3805ad07ff0a0e07df67683f5abddf30ab4d58febc98ec2f3fc9d5a8f", "examples/remodel.arch"],
  ["e9ec0975734db25c8a2e2b46a0edacb94c38f0a617a1fbfd23819d959ff3c8ba", "examples/sheet-notes.arch"],
  ["f9f4f0c67c6dc8e85f5810c44948aa3b58cd661c14cf78d54f04f1a2cd875294", "examples/studio.arch"],
  ["9c1a09ed1f10727fc5069a84d14f3ff54378beaee5b0b5f432e205647e2c2aa1", "examples/terrace-row.arch"],
  ["e2650d1ae0d2a7d9f73082f99377b8f9adf965a6ca1fb36415d205384d1a8190", "examples/themed.arch"],
  ["fbc79faed52d4a087fe930c5e33c03e8d71e58285ced0707c7da581e04b0d0f6", "examples/tiny-house.arch"],
  ["831277689625efce2bd6d5500e4d46ddfcb7fbd79b3703bfee35760728ed2a1e", "examples/townhouse.arch"],
  ["adec7405168864e02b506918f65d67887eebc8b0c69090bcd8d88414e96d8a39", "examples/transit-hall.arch"],
  ["6d5968b404385c056178aad476d810dfaac95a69263663ef52f4b21b44826239", "examples/turning-stair.arch"],
  ["2f57a225ef44125e72f81be7dedb37741f6e15616f5bbd9900531355a5e0e9c2", "examples/two-bed.arch"],
  ["bb2b156aa662ed4e36ad6ea572336b2f3e40284060d622bbc71cd5e0bd6166d0", "examples/two-storey.arch"],
  ["16abd04dcd0c9aac4fe64cc96c90f3d79aba8a2def51ec325a374dea4075f67d", "test/fixtures/roof-planes/entry-canopy.arch"],
  ["1d8f3940588b712cc53f73e5c58796989680ff1e005fb1b624620d4a5f0c316b", "test/fixtures/roof-planes/gable-room.arch"],
  [
    "3faa7a4844d9fb2d0c5978e4ae28cfe2674ec6d3954fd077db69749b41c35eb4",
    "test/fixtures/roof-planes/measured-living-room.arch",
  ], // RM9.210
  ["b863e927fbdce469d07f089033ec4457d9c59a3d68615e55e9bea82ad510754d", "inline:gable-ceiling"],
  ["b863e927fbdce469d07f089033ec4457d9c59a3d68615e55e9bea82ad510754d", "inline:gable-ceiling-flat"],
  ["260b0d9f3b78113d0f2019c9619247137288cca57d7e8acf5831f686ad94d35a", "inline:mono-ceiling-flat"],
  ["dc6eed061af4df75eb55c7033faad9ed57956933f8554f677d52b5e27e68eb01", "inline:constructed-section-degrees"],
  ["d72272cedf22473fb503c781012fee0646cdba7aea41cdbf15738e49e54a9e10", "inline:polygon-rise"],
  ["24d4c94001ecebdfe1d2b7862127f8b2b6a3d755ff4a5db766ef192b491fe320", "inline:refused-kneewall"],
  ["ded4bab0782f1764e8c6ae7f8b1347292d0e6974591d526ccdef94c8d8762519", "inline:refused-collar"],
  ["394f29eaa0da069799c5d794e06791023cc9a5303fc7f7dc219be7b373512bd2", "inline:slope-as-names"],
  ["60317dad26be4a8ba124ca4be0259574625f2bffc61b173ebd2b71b5d4b54194", "inline:slope-reassigned-after-roof"],
  ["d1c3d1255461894eb36af9210cc2f6b6d50a02b124869c5e6c130f923e2928b8", "inline:slope-called-after-roof"],
  ["afa9482a29b016126b36e4c2b82efed65a1fa8268bf6a5855ece25a719212123", "inline:slope-after-flat"], // RM9.146 (was 26f5a7ea): its `E_PARSE.expected` gains `roof_window`, a new statement keyword; taking it back out of every `expected` gives 26f5a7ea · then roof status (was 4c4e57b2): its `E_PARSE.expected` gains `status`, a new roof clause; taking it back out of every `expected` gives 4c4e57b2
  ["37dc8f5e3bc2b392e39b2d925957215ec4d964ef0cbd5cc4124816a610738527", "inline:malformed-after-ceiling"], // RM9.146 (was 0224ab7e): its `E_PARSE.expected` gains `roof_window`, a new statement keyword; taking it back out of every `expected` gives 0224ab7e · then roof status (was 2b38132b): its `E_PARSE.expected` gains `status`, a new roof clause; taking it back out of every `expected` gives 2b38132b
  ["140183546f4f7a7db2de167bf55e10c883ff26a2c72027201e3e12a58f4731bd", "inline:placed-gable-turned"],
  ["5132b815de854d02e960ea2fb43dc7a72b2b0bfec6a3cc0c40dfd3f95b983007", "inline:collar-edge-snap"],
  ["a59352f5d0e9f71960c0cc0ca42b906d55c94fdced588d04343961f1efb5a6ef", "inline:attic-before"],
  ["a59352f5d0e9f71960c0cc0ca42b906d55c94fdced588d04343961f1efb5a6ef", "inline:attic-flat-2000"],
  ["06bc5ca1864f490a1372a33ef52b187b64f33563614619fe7da3497c41470d6e", "inline:attic-partition-void"],
  ["5222d8222f5bd4819992235ab7764683918a6cb4d8de80beb516effb45e7ad43", "inline:attic-partly-covered"],
];

const ROWS = new Map(headroomLawRows(ROOT).map((r) => [r.name, r]));

suite("headroom fact — the byte-identity law with the fact off", () => {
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
