/**
 * `wall … load_bearing` (RM9.63, RM-D163): the byte-identity law.
 *
 * A plan that does not write the annotation compiles, describes, lints and exports exactly as before
 * the word existed. The digests below are {@link loadBearingLawDigest}: every storey's SVG,
 * `describe()` and `lint()`, `compile().diagnostics`, every page's Scene as JSON (a PDF is a function
 * of the Scene alone) and every page's DXF as the CLI writes it. They were **measured against `src/`
 * at `192bbca6c`** (the tree this branch starts from: `main` with the wave-2 integration merged),
 * before any source change, by this suite's own digest body and rows ({@link loadBearingLawRows}):
 * the corpus (`examples/`, `test/fixtures/`, gerontec's house) and this card's own inline plans.
 *
 * The sweep was proved able to fail before it was trusted: with the core band planted on every wall,
 * 101 of the 111 rows went red; the other ten draw no wall this body reaches: modules, plans that `import`
 * one (compiled here without a world), and one fixture that has no wall. After the change, before
 * the plant, all 111 matched.
 *
 * Why the rows hold: `load_bearing` is read only between a wall's head clauses and its body, where
 * every plan that parsed had none of it; an unmarked wall carries no new field, so the Scene, the
 * legend's rows and the DXF's classes are built from what they always were.
 *
 * Re-taken once, at the sixth wave-2 integration branch: 47 rows, for two reasons, each proved by
 * undoing it. RM4.2 draws a cased opening as a DXF block; with those blocks taken off
 * (`withoutOpeningBlocks`, `test/helpers/dxf-projection.ts`) 46 rows are the values of `192bbca6c`
 * again. `haus_winders` also holds the staircase facts of RM9.568: with the blocks off it is the value
 * the third integration branch gives, which has no `load_bearing`. SVG, `describe()`, `lint()` and
 * Scene are what they were on the two plans compared part by part.
 *
 * Three rows re-taken at the fifth wave-2 integration branch, which `main` took after the sixth: `describe()`
 * alone moved on two (the ways in of RM1.3e) and one `lint()` warning's hints on the third (RM9.552). SVG,
 * diagnostics, Scene and DXF are byte for byte those of `6005851b7`, compared part by part.
 *
 * A digest here moving is a finding to explain before it is a diff to re-measure.
 */

import { describe as suite, expect, it } from "vitest";
import { compile, describe as describePlan, lint, toDxf } from "../src/index.js";
import { parse } from "../src/parser.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { type LoadBearingLawApi, loadBearingLawDigest } from "./helpers/load-bearing-law.js";
import { LOAD_BEARING_INLINE_ROWS, loadBearingLawRows } from "./tables/load-bearing-plans.js";

const API = { compile, describe: describePlan, lint, toDxf } as unknown as LoadBearingLawApi;
const ROWS = new Map(loadBearingLawRows().map((r) => [r.name, r.src]));

/** Does a source write the annotation? Read off the parse: any wall node, at any depth, carrying it. */
const writesTheWord = (src: string): boolean => {
  const seen = new Set<unknown>();
  const walk = (v: unknown): boolean => {
    if (v === null || typeof v !== "object" || seen.has(v)) return false;
    seen.add(v);
    if ((v as { kind?: unknown }).kind === "wall" && "loadBearing" in v) return true;
    return Object.values(v).some(walk);
  };
  return walk(parse(src, BUILTIN_REGISTRY).plan);
};

/** Measured at `192bbca6c` (see the header). */
const BASELINE: [string, string][] = [
  // Keep a blank line between digest rows (corpus-digests.test.ts).
  ["examples/accessible.arch", "e7a38f246ff6d2f558f12ba37a01667105eefc28cb65ff40c3d373a2e3af4ec3"],

  // RM9.630: parallel jambs on curved doorways (was 2fb68fd6).
  ["examples/aquarium.arch", "8c1d60fcb28e18dd6bb51f860a0c1dd55686345f29b9c606430edf909b25b90c"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 2ad1bf70)

  ["examples/attached.arch", "80e743735f2cfcb2ef2e2e00b237f0843afb987c82459d830cddad1f67296fac"],

  ["examples/bungalow.arch", "79d8bafa8a8989efc308295e3d8eaf1cbdec8fc75d2d86cb3b9d32f2f688e476"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was decdffcb)

  ["examples/classroom-block.arch", "58c939a2d34d59d5654d2f94256f224ca57051b533d4fd36ccf7c0861b99fec0"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 344493fb). RM9.510: a free wall end stops on its last point (was f457e50a). RM9.542: classroom-block's first pupil pan stands 25 mm along its wall (was cd519559)

  ["examples/clinic.arch", "28cd4ade96074ef6bdc61891fcccba129d5985f122d0896c19861452e5b08778"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 24aa1e56)

  ["examples/corner-cafe.arch", "f92e57907d3980dd3912457f7370c07d09d7bb4cfc4944febbe315d82d84869c"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was b4a0a0bb)

  ["examples/courtyard-family.arch", "9a369def14c2aa92f8eac06559d25f8ba5bdab6ca823389d498db5449d5b334c"], // RM9.613: a door onto a walled-in court is no entrance (was 9e5c2e80)

  ["examples/courtyard-house.arch", "915c4fda130e49722d05e161e4fcee628c2903edc53dc09bacc6fe296e4868cd"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 8f4d344a)

  ["examples/furnished-flat.arch", "b3c41458e096fcd6fe22aa0939b985d53697a86ed9c841743dc93638fe794934"],

  ["examples/gallery-l.arch", "bcdf9cd8aae3ba887329e53992762acc8341450a07e07796b535253c1ac9af8a"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was aa844599)

  ["examples/garden-house.arch", "5948c56449908133af41a3f3f82dc70dccc5804c6454922b6b17cb2488ed10ca"], // RM1.5b: a printed negative half rounds away from zero (was 4f274d93)

  ["examples/garden-loft.arch", "87be3e2caf9f61f306e3199ed78200e68580f68005ee545225d36a812a56657f"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 19dbd5f0)

  // RM9.630: parallel jambs on curved doorways (was c3d47284).
  ["examples/hexagon-pavilion.arch", "245ea89ef253deeabe505f2146bd279b5f5efb0056c2ef3c7ae1407f7ade82a3"], // RM9.609: hexagon-pavilion's east and west partitions run into the drum (was 2906b26d). RM9.510: a free wall end stops on its last point (was 55678959).

  ["examples/hillside-villa.arch", "b00f94c8f7048a4de815958c2232a105e6ce6fc4662237e8c226baa7429f6302"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 96124579)

  ["examples/imports.arch", "606a46ebbf5997dbedf7745a2961556348755e6c6154d2f192d83e8b0cdf9fdb"],

  ["examples/knob-flat.arch", "dd2049d0c5f20cd24b03cf4ecd9deb802a1f6666b4a632447c5b33ecf01ec732"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 6067e76c)

  ["examples/laneway-house.arch", "250d412adcabab3e79cc0b0217e730b8b6dcfc7017c575e77b29105442792acf"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was ee2ecc1c). RM1.5b: a printed negative half rounds away from zero (was ddfbcd18)

  ["examples/lib/doors.arch", "0c4f4d715db8324c7c4ff39c02f6a1a63502d1df275491cf16940aec24d577a3"],

  ["examples/lib/fixtures.arch", "3b769ae12daeb64e22a53f5bfa1d4fb54f2ea27027be94f45a6a0d1925ee0802"],

  ["examples/lib/furniture.arch", "6aafcd726095ba99cf2fbad59e5c2d00134dfe88d24a1dba72aad7a369eef6b5"],

  // RM9.630: parallel jambs on curved doorways (was 9565a275).
  ["examples/library.arch", "f8f15fe0e4c9bfb6c7f3d35ab98f7a399fefe1e350f6ec7c99c53da51f6bced8"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 8065ddde)

  ["examples/materials.arch", "40000fd0849430d45de57c5e1d89da02e7fdb0b379e2c5675b7be62f85058f69"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 1f8b3a84)

  ["examples/museum-wing.arch", "736c56d1304b6e30993fae442fa82ca99d9f2709c89701c479395703e24b77a7"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was fd6b9dcf)

  ["examples/museum-wings.arch", "1c23198850668a56984e595ab76cd23fee33895572b49ce8ee23c7d9f8d0e8cd"],

  ["examples/museum.arch", "a9e527687fc6484235183f886726000ce31a9c3b8926d1c3102339fb9347d6da"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 2321118e)

  ["examples/one-room.arch", "ff0aae1aa951b93f6bd417c4f03c120c22da11df9dff391b349b564c935e7ac9"],

  ["examples/parametric.arch", "15f78ae8ce8568f84d71628dc20b8c40a12f037453363fe899d5564d71902530"],

  ["examples/practice-office.arch", "8c835e5aa1367dad057435bb206fb6b1a296d0184fea0950fc1240767c578de1"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 4f834467)

  ["examples/relational.arch", "941f05ce48a2be7594f537c93cbe23b562d516cbeeaaeb02c3f9d1a83a7da80d"],

  ["examples/remodel.arch", "5f666e4239158c7daf36786c1f4fe4017396b1caae93265502b656a0a59789bb"], // RM9.510: no wall moves; the Scene marks an end that keeps its cap (was f8d5d277).

  ["examples/sheet-notes.arch", "79c16050f51c57a5f402c05405257ba4e5adbc35b92106f63d8bad0ef259b691"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 5486a969)

  ["examples/showcase/cafe-bakery.arch", "7b9bb02fac1488321e9c6d18e469dcd10dad9f3b2ae83f89753cc6712b706718"], // RM9.516: a default sill is marked `sill_default` (was 15b7e1b5)

  ["examples/showcase/city-apartment.arch", "279b10fcee6ab68657e2ee37104679b5834c2f063ac84762ddfe3487b4783a4e"], // RM1.5b: a printed negative half rounds away from zero; RM9.516: a default sill is marked `sill_default` (was 291d151f)

  // RM9.630: parallel jambs on curved doorways (was 871f5362).
  ["examples/showcase/courtyard-home.arch", "7a6fe088979b7ffa4db85e475f76e9475ddb52bcfb6856142bc89c67a41db751"], // RM9.516: a default sill is marked `sill_default` (was b46ad65c). RM1.3e: the three doors onto the courtyard the house shuts in are no entrances (was 95c933bf).

  ["examples/showcase/drafting-sheets.arch", "8e2c61fb0127a8472575973c2628ed0e42931488970544ea2297348f44b50f3b"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 0089e632). RM9.516: a default sill is marked `sill_default` (was 7a4a5c1b)

  [
    "examples/showcase/drafting-sheets.blueprint.arch",
    "b918ca760acf51d508975235fc10f701cb98eb767cc75e7a3670847099e4162b", // RM9.621: the wall-thickness figures leave the floor for one line of words (was 23a9f5d6). RM9.516: a default sill is marked `sill_default` (was a73aa26f)
  ],

  ["examples/showcase/drafting-sheets.dark.arch", "591d4cf0b9875f65072b4c648c24bda692d598a8b117604838c4612bcafdb932"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 69194615). RM9.516: a default sill is marked `sill_default` (was 88f8c5a1)

  [
    "examples/showcase/drafting-sheets.materials.arch",
    "c733a1c7a93154f04178ea3fa93f91490bbcafd37c864295755d70231b9d1a5e", // RM9.621: the wall-thickness figures leave the floor for one line of words, and door tag D09 stands where it does with no figure (was 22dea6bb). RM9.516: a default sill is marked `sill_default` (was 8b41fb06)
  ],

  ["examples/showcase/drafting-sheets.mono.arch", "df286a09a5ca9f52a6382f494d0ddc3c0589049c63916cbc105f6d1b0e24165c"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 50490a87). RM9.516: a default sill is marked `sill_default` (was 0ac333d9)

  [
    "examples/showcase/drafting-sheets.presentation.arch",
    "7f6dfece9bb76395a6c106d8afea722121d90ef5c1b59f12d53c10211b25bcc4", // RM9.621: the wall-thickness figures leave the floor for one line of words (was db2f26cf). RM9.516: a default sill is marked `sill_default` (was 37112b7f)
  ],

  [
    "examples/showcase/drafting-sheets.rendered.arch",
    "24998266add37e071abea238456f36bba2deb4968088661cbf10ab7878beb3cf", // RM9.621: the wall-thickness figures leave the floor for one line of words (was 39c7f572). RM9.516: a default sill is marked `sill_default` (was 3ca008ff)
  ],

  [
    "examples/showcase/drafting-sheets.theme-from.arch",
    "9ade66c74f1a0229636fecf4ac603c1485a7de4f82abad65bdfd271b286540fb", // RM9.621: the wall-thickness figures leave the floor for one line of words (was 029ecfb2). RM9.516: a default sill is marked `sill_default` (was 35442655)
  ],

  [
    "examples/showcase/drafting-sheets.theme-override.arch",
    "1050f2c2e2dd7a7ac4e08430d6e253cdcc9c3e130cd6a04e27969e39be92767d", // RM9.621: the wall-thickness figures leave the floor for one line of words (was 599bbc7c). RM9.516: a default sill is marked `sill_default` (was 2ff4a35e)
  ],

  ["examples/showcase/ferry-terminal.arch", "fe3a1983a9d56e81e3c7909a1b85da99e33a4c50738a91ef601f026c678b459b"], // RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was 6a6f6edc). RM9.516: a default sill is marked `sill_default` (was 7aa41043)

  ["examples/showcase/first-room.arch", "4b388c40e9ba3cf0f459e294f7673fc8bbe108b6af9fef41a6e1bd2befe629b2"],

  ["examples/showcase/garden-cottage.arch", "4a51659672dafdc49b7328bd1fe5eaf911cc1bf9f961325ef8b1bb0791c15ecc"], // RM9.516: a default sill is marked `sill_default` (was 220eaad3)

  ["examples/showcase/garden-courtyard.arch", "14354da943065ca433dc31b351e2639b7d632deba6d1606de5af2464525b0de1"],

  ["examples/showcase/health-centre.arch", "827dc1dbee81e54204750d7768de131da0682975f25ef5a62c080774e7412203"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 87dd1c65). RM9.516: a default sill is marked `sill_default` (was 0493b342)

  ["examples/showcase/kit-of-parts.arch", "54291adad4b53663fd5c4a323b93f48ac4400b7521b4a1523700bb8891a8f31e"],

  ["examples/showcase/kit-of-parts.inline.arch", "1c3048c1ca051a94dac78a2b740270c2f9feb0722edddd024a49136cf55314af"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 60ce3577). RM9.516: a default sill is marked `sill_default` (was d9b8850a)

  ["examples/showcase/lib/bathrooms.arch", "05856f83a8f93873fd8e112087617444b130bdb8d1c4648aff5134000caec9ee"],

  ["examples/showcase/lib/furniture-sets.arch", "1256f68fe55ae6907786ffa379fe8081c719d17bea5322e0d2880d02fcc550e9"],

  ["examples/showcase/lib/kitchens.arch", "e151ccbbe1b53fad18d20cf67f787c7ea1d8e5d5581555cce800617a30b1a10b"],

  // RM9.630: parallel jambs on curved doorways (was fb7a8f7d).
  ["examples/showcase/library-pavilion.arch", "40a7b19f1de1ef61066f39a89c708fb3042b92f9f46d7f29d8b7eb8304179972"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 59239215). RM9.516: a default sill is marked `sill_default` (was 06277223)

  ["examples/showcase/renovation.arch", "9e21738ef864e3e0a5305f79a87c755b7a8081d24dace2d30c010eb846ce1e33"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 2df7495e). RM9.510: no wall moves; the Scene marks an end that keeps its cap (was 1c88ff29). RM9.516: a default sill is marked `sill_default` (was 9d1ababe)

  ["examples/showcase/riverside-house.arch", "12b7a314082521d4e962eb6147fa04fe183a8026b5c3610a0bad563d5abf0a7e"], // RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was 45c0cf1c). RM1.5b: a printed negative half rounds away from zero; RM9.516: a default sill is marked `sill_default` (was f1fc41f4)

  ["examples/showcase/row-houses.arch", "b1b87fc501aba6162832e1c3ff0f31abd04346f5d168d1e6764d210de4447c7e"], // RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was 6caf14b6). RM9.516: a default sill is marked `sill_default` (was 50db4aeb). RM1.3e: the garden doors of h2, h3 and h4 open onto fenced-in patios, so are no entrances (was 9206a924).

  ["examples/showcase/studio-office.arch", "736dc9fa6d5bccd64b67b21ed607d9ed3e12671b65e386ff7c57ef118146642a"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was dc70e2df). RM9.516: a default sill is marked `sill_default` (was 213a1358)

  ["examples/studio.arch", "87d6a33e8c1778b23a4224d0b4c10758e184ffd6a37cce5bf7b9a9aeeee927e5"],

  ["examples/terrace-row.arch", "01e4978e49a0f8e8ddc36a9d05f9b6408982c2c19c292ec689b2efa82df723aa"], // RM1.5b: a printed negative half rounds away from zero (was a62dd144)

  ["examples/themed.arch", "6577551e2fdb51b091041e47576c32fffbdf9ccae3f98dae58e293fdb69effea"], // RM1.5b: a printed negative half rounds away from zero (was 0fcc4e60)

  ["examples/tiny-house.arch", "8ffc4a48465ea387d7c7a1afc38db8c611b14a8ba45a19b7006dc48fa3d16c0d"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was 5b4357f6)
  ["examples/townhouse.arch", "4ef69391ce067e83f7e4a6359fcb7003907beeeee9e757cc200f7b00c1859716"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was 367ae211)
  ["examples/transit-hall.arch", "067ce5ff3e11439c415e12db9d57757ec8a5e33ea3190f27afef3b50877ee688"],

  ["examples/turning-stair.arch", "7fff1e6108909b0c5112c64c85a6667bc5ebfcf4af052451796d2b9ee57d1529"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 4595fd16). RM9.516: a default sill is marked `sill_default` (was 6df3d306)

  ["examples/two-bed.arch", "ef8e7ea323dc7e23e556ae46a45705dbeba60a429b0bf417c9b6239fbd9cd4b0"],

  ["examples/two-storey.arch", "941389c9b0c3823788bf1be71755bac8a9d569d1f336f9b4d0f07b6ba4e79c72"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was c74458e3). RM9.516: a default sill is marked `sill_default` (was cd6bf49c)

  ["test/fixtures/axes-grid.arch", "077ddd411aaa92a75e460ce21cd4e78a9b1383ed071463edd87552138789823e"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 23acc16e)

  ["test/fixtures/chain30.arch", "d23fee28667dbe9751ac7d2a4c00012a68d62c2e0254df906bbf1277b8984cef"],

  [
    "test/fixtures/corner-window/corner-window.arch",
    "2d052a1e159223c9a44e3881ab0bd015ae467bc528317a71f5bf8df591d239c7", // RM9.621: the wall-thickness figures leave the floor for one line of words (was 5ac896e0). RM9.516: a default sill is marked `sill_default` (was bc8fa037)
  ],

  ["test/fixtures/dense-bays.arch", "f8b2c12aea6a7160100ddc41df7292bff1f0e5da85d4bd664485c1b080faf6cd"], // RM1.5b: a printed negative half rounds away from zero (was 1d13d546)

  ["test/fixtures/dense-office.arch", "073427f2d0a5c48c43801f1486c3b869809d2d8e32d24f9470aef9436dc298dd"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was d605e065)

  ["test/fixtures/diff-a.arch", "633a0f1075e149eeb35924d86e5e1a8b901df104ffbddb55f7a438252cd679f6"],

  ["test/fixtures/diff-b.arch", "09504002e135cb3b2c442b98bfe69ebbbad808187bedbf3c033412acde0a8214"],

  ["test/fixtures/diff-circ-a.arch", "5f421d16713a0e45aef328b4fcf3958c45ebdb844e412b967527b7b5163474b8"],

  ["test/fixtures/diff-circ-b.arch", "2beccd583a6a5d821091504c78016cca0a1e43beed222abb7a40f9ed54eaa8e4"],

  ["test/fixtures/gaps/gaps.arch", "93281daf468101bbb62e424fbe625a63dfbb28a3301ad0a5bf5dc6c7abf757ca"],

  ["test/fixtures/lock-before.arch", "55031a19ab4c592dfb28373b0300fcb9a100919d2bf3c571e9f278a1227e7ce2"],

  ["test/fixtures/lock-partition-moved.arch", "ed173c20e478f67ad9d1c1b55dc1de062f597e69d15f226057635946104b8454"],

  ["test/fixtures/lock-window-moved.arch", "291db6c1564f41c396a3ee72f19303a73ca27faabbb522104e8b93b326a34d44"],

  ["test/fixtures/off-path-bypass.arch", "930784f8135094f528e1cbdbba6ba4754639d42b86cfe2c5ee456e3a94e0dc95"], // RM9.551: lint hints name a change that was tried (was ef03db22). RM9.552: door hints offer only what fits (was 64ab5071).

  ["test/fixtures/roof-planes/entry-canopy.arch", "31dbeadf1842bbaf1b9eb82388f941967d23e05cb46eadf0adc31d2fa2cd89ee"],

  ["test/fixtures/roof-planes/gable-room.arch", "63c33f2bbbead519b338b3ad4c5f10e7fe3d4546988765ccc2d2961ff90ef7db"],

  [
    "test/fixtures/roof-planes/measured-living-room.arch",
    "adff833bc6127776ea790696a3f83b8221ffb6c8c510d26b50aba057df67efac", // RM9.516: a default sill is marked `sill_default` (was c612a8de)
  ],

  ["test/fixtures/schedule-sheet.arch", "879976e7f7efbe5404d2456aca934172674fef4df1f92d7c74347865792b05ed"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 51e7435c)

  ["test/fixtures/section/marks.arch", "a053b9b561a56cf929853d2821bb6f3f769c7813599dcef376f50bdbb75b53f2"], // RM9.516: a default sill is marked `sill_default` (was 1c2b3448)

  ["test/fixtures/shared-grid/shared-grid.arch", "ecb2d730cff9a9b670ee26884be93e637fbba3eba582d19d12f929117e9a71d5"],

  ["test/fixtures/sheet-text/sheet-text.arch", "d774060058075095a39230d99d46cee47fec2b035f5b53d1dd0a943fc81a0ecc"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 8ec603be). RM1.5b: a printed negative half rounds away from zero (was 8e7d6c92)

  ["test/fixtures/slab-clear/levels.arch", "6c6e6da325e125215ac919db0f0b8f0a276391b13937fbf8cf73e0d2c3fd4cfd"], // RM1.5b: a printed negative half rounds away from zero (was 9a322ece)

  ["test/fixtures/slab-clear/single.arch", "f70d244f69c11db789e70fc06547430f173f8a5dbe64f04fc74d9fb17789dfd8"],

  ["test/fixtures/star30.arch", "88fecbd9b21a3a62713bcf91a15cb736be1f28f259d2cd69efb81aa9167ab33d"],

  ["test/fixtures/storeys-eaves-overflow.arch", "59b20232ac823b5e52b1fdb7437b35df8c16dcac22b7ac8f523a68e088341ce9"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 56e36c71). RM1.5b: a printed negative half rounds away from zero; RM9.516: a default sill is marked `sill_default`; RM9.551: lint hints name a change that was tried (was fc0be8ba)

  ["test/fixtures/wall-closure/annex-garage.arch", "b9a594bca55374cc910ca27082ec5d386bda6ffdc2ace74f9354891b2ed3ad64"], // RM9.510: a free wall end stops on its last point (was 9906d40d). RM1.5b: a printed negative half rounds away from zero (was 34d69cad)

  ["test/fixtures/wall-closure/annex-porch.arch", "56df68a56907bbacd02f126387465035be30391e366db28135131a1f44010ebb"], // RM9.510: a free wall end stops on its last point (was a82f4726).

  [
    "test/fixtures/wall-closure/not-boundary-wall.arch",
    "412bee4daa3665a242198954ab9c211a10e81b27e16a007ef61280af34d1035d", // RM9.510: a free wall end stops on its last point (was 8a38c9b3).
  ],

  ["test/fixtures/wall-closure/not-fence.arch", "0cada21c7788c7975ba294b38c701538d507b8e742b47ec1b5e8e4d382c1c3a8"],

  [
    "test/fixtures/wall-closure/not-free-standing.arch",
    "02cffd975f48a739af2ddb98977cf9cae4c923644d2d073ebc0327cbf313b94a", // RM9.510: a free wall end stops on its last point (was 1dece8fa).
  ],

  [
    "test/fixtures/wall-closure/not-garden-wall.arch",
    "8719b87d7af9e4c75343ff6bb6ca24eb2f2e1a448647e86bb30efb0c785bbdd4", // RM9.510: a free wall end stops on its last point (was e70c53cc).
  ],

  ["test/fixtures/wall-closure/not-parapet.arch", "5aca05c7852974cd9038f9058049e8d1453307b675f6794a14a1bc887cee44f6"], // RM9.510: a free wall end stops on its last point (was 427c8c8c). RM1.5b: a printed negative half rounds away from zero; RM9.516: a default sill is marked `sill_default` (was ff7b4a37)

  [
    "test/fixtures/wall-closure/not-roof-terrace.arch",
    "e5555ea414a152efc5c63815ad9965dd49127728dbbc2a749aeeec5c0c56c247", // RM9.510: a free wall end stops on its last point (was 6fdaf224). RM1.5b: a printed negative half rounds away from zero (was 2e0d7264)
  ],

  ["test/fixtures/wall-closure/open-ring.arch", "175c37a94f6572e0ec595f804f0342c56c8761eaa14074e9ddef2fa32e930e58"], // RM9.510: a free wall end stops on its last point (was fc40b1fc).

  ["test/fixtures/window-kinds/window-kinds.arch", "889385bf32b989d6c689cc013e03c936ffa0632c84a27ec0e75f72b760dab620"], // RM9.516: a default sill is marked `sill_default` (was 1fe86358)

  ["test/fixtures/zones-levels.arch", "5965da4d4b0477608a3ef88a7d445f67d336038f520c240da90181046a7a5c97"],

  ["test/fixtures/zones-wings.arch", "e4c1fdaf43adac40909cc5c42dc654542d4f48ac591ff4f035165457c2549330"],

  ["test/stair-facts-fixtures/haus_winders.arch", "3c6ec179820c1882a7899ef01f59d9b4ca2559eda75481961019bd99a00ef4a6"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 6c8bba84). RM9.516: a default sill is marked `sill_default` (was 71eaf509)

  ["inline:load-bearing-words-as-names", "6ce68c5d54d952af9c63bc0a338ebcdc652fc6fa72734594ab86eb6816ef7bbb"],

  ["inline:load-bearing-other-head-clauses", "a3b1216ab4f272a034927d0b007c0314a2b7f356b24df4ee2e20769a42c2c0ca"], // RM9.510: a free wall end stops on its last point (was 5d701974). RM1.5b: a printed negative half rounds away from zero; RM9.516: a default sill is marked `sill_default` (was c067d0b8)

  ["inline:load-bearing-remodel-legend-all", "97f11e08201a38f051b4d542ff9037a3ab1ad1e62b05a446a284354d1124de1b"], // RM9.510: no wall moves; the Scene marks an end that keeps its cap (was a5c432a4). RM9.551: lint hints name a change that was tried (was b613c966)

  ["inline:load-bearing-pairwise-and-derived", "b9457f489cf975ab8472c28fe337c1e2587e8012afe92985597f8c55910b51fa"],

  ["inline:load-bearing-mirrored-component-levels", "7026dc5aed499a23dee0a702e01d866cf79277abce32bee548363a550383bc1b"], // RM9.510: a free wall end stops on its last point, and the Scene marks one that keeps its cap (was c12d88f1). RM1.5b: a printed negative half rounds away from zero (was 5233b127)
];

suite("`wall … load_bearing`: the byte-identity law", () => {
  it.each(BASELINE)(
    "%s: the payload is the one measured before the word existed",
    (row, digest) => {
      const src = ROWS.get(row);
      expect(src).toBeDefined();
      expect(writesTheWord(src!)).toBe(false);
      expect(loadBearingLawDigest(API, src!)).toBe(digest);
    },
    30_000,
  );

  it("every row has a digest, and every digest a row", () => {
    const pinned = new Set(BASELINE.map(([row]) => row));
    expect([...ROWS.keys()].filter((row) => !pinned.has(row))).toEqual([]);
    expect([...pinned].filter((row) => !ROWS.has(row))).toEqual([]);
    expect(LOAD_BEARING_INLINE_ROWS.every((r) => pinned.has(r.name))).toBe(true);
  });
});
