/**
 * The WoFlV table (card RM9.75; layout RM-D250, delegated by the owner; RM-D251, the owner's): the byte-identity law with the option OFF, for the two
 * writers the table touches. Without `overlays: ["woflv"]` every storey's DXF and every storey's PDF is the
 * one before the table existed, over the woflv law's 83 rows (`test/helpers/woflv-law.ts`: every
 * top-level example, the roof-plane fixtures, the lining plans, the headroom and woflv tests' plans). The SVG,
 * `describe()` and `lint()` with the option off are the woflv fact's own law over the same rows
 * (`test/woflv-byte-identity.test.ts`), which this change leaves green.
 *
 * The digests were **measured against `src/` at `e3e2265a4`** (the woflv fact's head, before the table), that
 * tree's compiler and writers handed this suite's own digest bodies (`test/helpers/woflv-table-law.ts`); the head
 * gives the same 83 pairs.
 *
 * Proved able to fail: with the roof's layer `A-ROOF` also written after everything else (the table's own
 * route, leaking to a layer the option-off drawing has), 49 of the first 82 DXF rows and 49 of the PDF rows went
 * red: every row that draws a roof. The measured room, the row added since, goes red in both when its table is
 * drawn unasked.
 *
 * A digest here moving is a finding to explain before it is a diff to re-measure.
 *
 * Re-taken by cards RM9.535 (PDF) and RM9.536 (DXF). With `beforeCoversAndExtents`
 * (`test/helpers/dxf-projection.ts`) every DXF row is the digest it held before, and with the PDF writer of
 * before the card every PDF row is.
 */

import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe as suite, expect, it } from "vitest";
import { compile } from "../src/index.js";
import { makeNodeWorld } from "../src/cli/io.js";
import { toDxf } from "../src/export/dxf.js";
import { woflvLawRows } from "./helpers/woflv-law.js";
import { dxfDigest, pdfDigest } from "./helpers/woflv-table-law.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

/** Measured with `src/` at `e3e2265a4` (see the header): `[row, DXF digest, PDF digest]`. */
const BASELINE: [string, string, string][] = [
  [
    "examples/accessible.arch",
    // RM9.536: no line across a doorway; extents and view (was a4129468) — DXF
    "554f555863ce366004312e06d6a03a1b41c613fbb468d9279de6e3233b7552e2",
    // RM9.535: no box round a doorway (was cf7fb697) — PDF
    "68c231a1e2e5571fd87e47e0401560456d07c5577368b1e57dffa6c596d33dec",
  ],
  [
    "examples/aquarium.arch",
    // RM9.536: no line across a doorway; extents and view (was d8653a51) — DXF
    "4ec55c3a8b4ae151e3130105b422cc6eb58d0dd3a136d59e7db21260e279b3c9",
    // RM9.535: no box round a doorway, dashed line types, page at most 14,400 pt (was 407c70af) — PDF
    "8de962ad3847dd2ce8203532b9f0050ee253fa90636808b795d580b35feaca39",
  ],
  [
    "examples/attached.arch",
    // RM9.536: no line across a doorway; extents and view (was 856a7a69) — DXF
    "a5f488bc100588cf571152fee1a780d5ea2f032c765c7cf60203930041414fc7",
    // RM9.535: no box round a doorway (was 6c55b829) — PDF
    "67dc5a021135bca90aa0b0068867c2285c9747256d3c5aeca8667150f0e2da0d",
  ],
  [
    "examples/bungalow.arch",
    // RM9.299: fridge redrawn (was 0bb34a44) — DXF
    // RM9.536: no line across a doorway; extents and view (was f79a98bc) — DXF
    "b3b80b379f4857241ed5c7332b0840d47de9daf18d03a6043a5201355c83a0d1",
    // RM9.299: fridge redrawn (was 3ace0f04) — PDF
    // RM9.535: no box round a doorway, page at most 14,400 pt (was 4c668b99) — PDF
    "82e34066840ea95445dbd73062c3beeeb7dd629ef44d7ca4f9480eecf8224be6",
  ],
  [
    "examples/classroom-block.arch",
    // RM9.536: no line across a doorway; extents and view (was 3f4240d6) — DXF
    "caed0e9bc156c1afbf4aa1fd315a7f19b7772b59f3b881fae9e19bf02a84824c",
    // RM9.535: no box round a doorway, page at most 14,400 pt (was d14627e5) — PDF
    "d0171c4a92f55fa314a82fc4088187b4fd3e6d69fd6cd46b237851d211e7015f",
  ],
  [
    "examples/clinic.arch",
    // RM9.536: no line across a doorway; extents and view (was bb0307e8) — DXF
    "48bbd161bddfaaade0dc9f13702bf96b94a4a1859b8931abd52f93df4bd957dd",
    // RM9.535: no box round a doorway, page at most 14,400 pt (was 3c5998d1) — PDF
    "cfd55eb8722117fece7f040a3e59eeaa3d3afb6346a3f44de743d6986c24e3ba",
  ],
  [
    "examples/corner-cafe.arch",
    // RM9.299: fridge redrawn (was 27dd0fd3) — DXF
    // RM9.536: no line across a doorway; extents and view (was 8714677b) — DXF
    "d352857e761c24130bb12053ed91bccbb77a08194724979b51cbc31537e47983",
    // RM9.299: fridge redrawn (was 4d62c3ac) — PDF
    // RM9.535: no box round a doorway, page at most 14,400 pt (was 782d5e56) — PDF
    "5c74bf284479aa8d5df8c5ff2f682a784c4e25a8b7cc069e9a83fa65a4cb430f",
  ],
  [
    "examples/courtyard-family.arch",
    // RM9.299: fridge redrawn (was fd419127) — DXF
    // RM9.299: bunk_bed and crib redrawn (was e50ba601) — DXF
    // RM9.536: no line across a doorway; extents and view (was 23d176ce) — DXF
    "70205890b9047ee9a3e2ec47aa4650b1488d194b756b5a7ce8f1bf659d35c7e9",
    // RM9.299: fridge redrawn (was 6686358a) — PDF
    // RM9.299: bunk_bed and crib redrawn (was 1f6235e1) — PDF
    // RM9.535: no box round a doorway, page at most 14,400 pt (was f64d14cc) — PDF
    "fe0ee96d1315df9c0813a0d4a7272c3bb4e4cf47d3e514b06122db387b2bc64d",
  ],
  [
    "examples/courtyard-house.arch",
    // RM9.299: fridge redrawn (was 7b3ad1aa) — DXF
    // RM9.536: no line across a doorway; extents and view (was d2b9ae69) — DXF
    "873bf6517cadb2ebb4dd59133a2debc002d61ac2dbc81508b08feb781c55fb34",
    // RM9.299: fridge redrawn (was ca7a1f2e) — PDF
    // RM9.535: no box round a doorway, page at most 14,400 pt (was 5a476288) — PDF
    "fd0bb52d1abd14128ac71e1fd301745d493f266a0e9db12011df8511603f61f6",
  ],
  [
    "examples/furnished-flat.arch", // RM9.299: the bidet redrawn (was 9fcf88d7, 8eaec7df)
    // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 96af6ee5) — DXF
    // RM9.299: vanity redrawn (was 6fb73aab) — DXF
    // RM9.536: no line across a doorway; extents and view (was ccdebc3e) — DXF
    "13326d8e05fb0d1fd3f6d025a22f0c23b1926f72c142021d9eb794fecd6b1a06",
    // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 46e94ca2) — PDF
    // RM9.299: vanity redrawn (was 87317e81) — PDF
    // RM9.535: no box round a doorway, page at most 14,400 pt (was 65068111) — PDF
    "0a58c1ef3f1d4599b9a767f36054fba8662f2ee6322126e2584e04b6a6ddcb14",
  ],
  [
    "examples/gallery-l.arch",
    // RM9.536: no line across a doorway; extents and view (was 26e63719) — DXF
    "bce2c3a4a0e53272f920231f16ac6420cc84bd66d6d3c5dc869fa31ca9e4720a",
    // RM9.535: no box round a doorway, page at most 14,400 pt (was c4e0ffab) — PDF
    "685f64dc55dbd40a307ac063de8f4346ea7147a931821924c32f3097e4788271",
  ],
  [
    "examples/garden-house.arch", // RM9.299: the bicycle redrawn (was 24632571, 3351890f)
    // RM9.299: dryer, fridge redrawn (was 1e41e8e2) — DXF
    // RM9.536: no line across a doorway; extents and view (was ad9ad0a7) — DXF
    "b40e97d52462459fb4b38e5345fe15cde958852608cc65e2ce4f3089717dc073",
    // RM9.299: dryer, fridge redrawn (was 47aeea63) — PDF
    // RM9.535: no box round a doorway, page at most 14,400 pt (was 21a17057) — PDF
    "a15d0d378e6e59ebd6707da4ba7f4e026169c330646b54e91d0b595a67075f9b",
  ],
  [
    "examples/garden-loft.arch",
    // RM9.299: fridge redrawn (was 7a20fc59) — DXF
    // RM9.536: no line across a doorway; extents and view (was 3741f49d) — DXF
    "13ed0e74efa9d32afdb2e843ea129be59d3565e46b41d1322ef870d4ab0cee99", // RM9.438: example source edited (was 59f7f50c)
    // RM9.299: fridge redrawn (was db621a31) — PDF
    // RM9.535: no box round a doorway (was 9cc264ef) — PDF
    "300d7cdf33056c15216588031272d48637b4d2dfe30959c8ce145742b317a320", // RM9.438: example source edited (was b5455276)
  ],
  [
    "examples/hexagon-pavilion.arch",
    // RM9.536: no line across a doorway; extents and view (was 62e33d1d) — DXF
    "e332183710802f05370266b450c60c9092e9c0f00e1c28a0ed793fc40bc829bd", // RM9.367: remove duplicate φ6000 (was 114a888c)
    // RM9.535: no box round a doorway, page at most 14,400 pt (was eb81ceac) — PDF
    "c93804d64fffbd6b17883a447555f26cff9d6675b6a53a7def2edb00caebe441", // RM9.367: remove duplicate φ6000 (was f04f6e01)
  ],
  [
    "examples/hillside-villa.arch",
    // RM9.299: dishwasher, dryer, fridge redrawn (was 1e309ce0) — DXF
    // RM9.536: no line across a doorway; extents and view (was e738f4c9) — DXF
    "1049e45e722c8fe1fb6d65cb764ad7692c60e1bff497b3ecfe97b5657b13340f",
    // RM9.299: dishwasher, dryer, fridge redrawn (was 78b27ced) — PDF
    // RM9.535: no box round a doorway, dashed line types, page at most 14,400 pt (was de2f9466) — PDF
    "db05432cd073e794e2acde3fc418daba87f948febefc0cfef83a9f901010d172",
  ],
  [
    "examples/imports.arch",
    // RM9.536: no line across a doorway; extents and view (was e37d05c4) — DXF
    "01cdabd9e29f4c6ca93e5c820b46062206e5eacdb27865237ee136eb60848ac7",
    // RM9.535: no box round a doorway (was 429f10b7) — PDF
    "15372cf4b530b15369ad191797559963b49ef1c4c787de4286804ff680f187c8",
  ],
  [
    "examples/knob-flat.arch",
    // RM9.536: no line across a doorway; extents and view (was 6e320719) — DXF
    "d4eb7806e22acecd8e4658fe3a296a4e9fd76f2f653c4d8fb3f9b1315817fb88",
    // RM9.535: no box round a doorway (was f2e23293) — PDF
    "5fdee4246ca2837655d44750ef70f9d9a81dcaca1f44562720a843a41a499622",
  ],
  [
    "examples/laneway-house.arch",
    // RM9.299: fridge redrawn (was 4f1ee650) — DXF
    // RM9.536: no line across a doorway; extents and view (was 2b51d133) — DXF
    "0aefd576273572d0d8b8daa8eeb0c1ece94928ae03f62d5cfaab32d755438e65",
    // RM9.299: fridge redrawn (was d0b1de8f) — PDF
    // RM9.535: no box round a doorway (was 283753f6) — PDF
    "af9b42e6b098e79917cc6fc98af5df8ae770d4d0561970cddfb1c1b864dc54a0",
  ],
  [
    "examples/library.arch",
    // RM9.299: fridge redrawn (was e80db5cf) — DXF
    // RM9.536: no line across a doorway; extents and view (was 85ab7bee) — DXF
    "b6adc214cb4cb0554f4111ced15078fe0bd2947ab8ca29115bbf2ad29906c468", // RM9.367: remove duplicate R8000 and φ16000 (was 90a868c8)
    // RM9.299: fridge redrawn (was 3e3cf9ab) — PDF
    // RM9.535: no box round a doorway, dashed line types, page at most 14,400 pt (was b420e738) — PDF
    "d9b01361181b752ba1e0a31642e8345547b53995d275012084600bf12cbb827f", // RM9.367: remove duplicate R8000 and φ16000 (was 3448b3c5)
  ],
  [
    "examples/materials.arch",
    // RM9.536: no line across a doorway; extents and view (was dc163494) — DXF
    "9a9f2f131f0530e6dcce6170755fa81d94b6a6d34ec5a50a188eb4b6989c0777", // RM9.424: the corner of two walls is mitred (was bbe38da7)
    // RM9.535: no box round a doorway, page at most 14,400 pt (was 86d35b75) — PDF
    "84f8f9e30fb9a7783ce587295951cb17d3bd8a07fb52c38962417c78abb58ad4", // RM9.424: the corner of two walls is mitred (was 52b38313)
  ],
  [
    "examples/museum-wing.arch",
    // RM9.536: no line across a doorway; extents and view (was dc855079) — DXF
    "53def6ef8e30e92716a0c476e44e2b32244ca18bc91569a08f7b170642be19d0",
    // RM9.535: no box round a doorway, page at most 14,400 pt (was c6f479fe) — PDF
    "eee55566be8f997eafbf98efd7b1357bab2062943f9b613778163595ef9e2b2d",
  ],
  [
    "examples/museum-wings.arch",
    // RM9.536: no line across a doorway; extents and view (was 1d234ef9) — DXF
    "73af9ea7540165238575468269abec7c261249288fd4b27a584df693c729dce9",
    // RM9.535: no box round a doorway, dashed line types, page at most 14,400 pt (was 1fabfde5) — PDF
    "5c193b797f524afcc8aec6aad422d5f77dfbcbb3a32929ad75e4c69243c0cbc3",
  ],
  [
    "examples/museum.arch",
    // RM9.536: no line across a doorway; extents and view (was cd1321f0) — DXF
    "49044339d33b13babdc3fbb0d4fc1fdd0b65ea1d84fa316d83908d71413d48b5",
    // RM9.535: no box round a doorway, page at most 14,400 pt (was 81bbf59d) — PDF
    "d3a71c6435f8f41b30cffa52bd09fe5682cbf90a6499be41c735586dd38b2cc7",
  ],
  [
    "examples/one-room.arch",
    // RM9.536: no line across a doorway; extents and view (was a266f59d) — DXF
    "2cbc7f9620a5a1755097be59634f8e2c7957239bc219ee05111279282da2d2c7",
    // RM9.535: no box round a doorway (was 457ef21b) — PDF
    "6a2197744e30bf09f810a45c910c2e6591a7ffeac70e6bb36cc1e441d2d2e917",
  ],
  [
    "examples/parametric.arch",
    // RM9.536: no line across a doorway; extents and view (was b85b0384) — DXF
    "9e6b9917197b428024dfdfed751cc6e8229b416280d38d112e28b7169dd6e3dc",
    // RM9.535: no box round a doorway, page at most 14,400 pt (was f4b17844) — PDF
    "049e1f7b8185fe056804512c2747d1a0b8c1502a6879cda9f467b7d7e6ad793a",
  ],
  [
    "examples/practice-office.arch",
    // RM9.299: fridge redrawn (was 8ebd88a1) — DXF
    // RM9.536: no line across a doorway; extents and view (was d3314251) — DXF
    "0e69c4535a0e9ef7c322df81f98cc589790d8a2715f300f0bfdf5e3ff1f229f5",
    // RM9.299: fridge redrawn (was 5ef5c481) — PDF
    // RM9.535: no box round a doorway, page at most 14,400 pt (was 32de14c9) — PDF
    "600d939d138d176b079c85dad2d4e9ae4ee437c6bafa19a92c1e5e081506eac8",
  ],
  [
    "examples/relational.arch",
    // RM9.299: fridge redrawn (was 913b5883) — DXF
    // RM9.536: no line across a doorway; extents and view (was bd380d0b) — DXF
    "4c4c60bfde47d52a87109e7dceeeaff870c07763e0a96ceb3588a02692c2c197",
    // RM9.299: fridge redrawn (was 88b62702) — PDF
    // RM9.535: no box round a doorway (was 9644b507) — PDF
    "8bc91ea8ba2ad8a9220ac9f7c8eb9551badbbaa233f602440c7f47b770589140",
  ],
  [
    "examples/remodel.arch",
    // RM9.299: fridge redrawn (was cf7d1b1c) — DXF
    // RM9.536: no line across a doorway; extents and view (was 9bc9c03d) — DXF
    "3986cf9c20bca6b314cd7646d915097538e2467f6f839f55f24d1f37958df73d",
    // RM9.299: fridge redrawn (was aedd1418) — PDF
    // RM9.535: no box round a doorway, dashed line types, page at most 14,400 pt (was e8cf7d1f) — PDF
    "3e0798cca5758b657a753f6e1de0d22a40551b754ca9d02846d24a4bea522ba4",
  ],
  [
    "examples/sheet-notes.arch",
    // RM9.536: no line across a doorway; extents and view (was 4369e301) — DXF
    "452751acc36bfd3c6d0d5d31aec41b51006ccbecf5ee9d254494d863f72a0f4e",
    // RM9.535: no box round a doorway, page at most 14,400 pt (was b783c5ae) — PDF
    "024cc64aa2024f82592a41a03676ef67818cd161d7a20b996e1e53b16bb6a7a2",
  ],
  [
    "examples/studio.arch",
    // RM9.299: fridge redrawn (was f86d0c3f) — DXF
    // RM9.536: no line across a doorway; extents and view (was d65e6bc4) — DXF
    "b272f1ef7d534e8dab36bbd168b501f0f009c93f00fce2ac57a28b8cf1045419",
    // RM9.299: fridge redrawn (was 6e0b05ab) — PDF
    // RM9.535: no box round a doorway (was 3e022c8f) — PDF
    "3f26df456c148f07eb5ba1727e258c4e738b8e00c27a5b239f729799cb7f9c19",
  ],
  [
    "examples/terrace-row.arch",
    // RM9.299: fridge redrawn (was ae74fd13) — DXF
    // RM9.536: no line across a doorway; extents and view (was 1beaa037) — DXF
    "28e0ad5cd16407340d9f3c0c8a1d2325d5b3d9612043bd8a6621fee2be0dc9ef",
    // RM9.299: fridge redrawn (was 379e78b4) — PDF
    // RM9.535: no box round a doorway, page at most 14,400 pt (was 6f830389) — PDF
    "298889d8a97606bf289b195d8c22f33a4ee56faae59e684933f73cf05b2b5a77",
  ],
  [
    "examples/themed.arch",
    // RM9.536: no line across a doorway; extents and view (was 9e4d8403) — DXF
    "e1b7936b18213358c75587035207298b8a47e82817a2b551ceceaebee678d3f1",
    // RM9.535: no box round a doorway (was a6e100d8) — PDF
    "f4a5d85a5cbc518bae5220b09ae7c8163c537f5e9ff8b2081ec7b42e830f90c8",
  ],
  [
    "examples/tiny-house.arch",
    // RM9.299: fridge redrawn (was b525afbb) — DXF
    // RM9.536: no line across a doorway; extents and view (was 5bcc0055) — DXF
    "109c6a769df077f8ba8f3bc8809d999f5c8736d9096c1676583990167055abfa", // RM9.438: example source edited (was b64afb0e)
    // RM9.299: fridge redrawn (was ed34b5cf) — PDF
    // RM9.535: no box round a doorway (was 2283bfb1) — PDF
    "d864f1a8c1a00ca2609bce6161adae05e2da390828352209c1aba8d468689e1c", // RM9.438: example source edited (was b963ba23)
  ],
  [
    "examples/townhouse.arch",
    // RM9.299: fridge redrawn (was 7461e840) — DXF
    // RM9.536: no line across a doorway; extents and view (was d4179a71) — DXF
    "8c6b9b162de4d932d8ba444db8420f4815bd09ff3d9b9da2a9ae999cec4b4332",
    // RM9.299: fridge redrawn (was 2c7d98cb) — PDF
    // RM9.535: no box round a doorway, page at most 14,400 pt (was 71383548) — PDF
    "fb67d6960935bb60ab621aff2b936685bd0f4eface3bb1b024ae707b7047761d",
  ],
  [
    "examples/transit-hall.arch",
    // RM9.536: no line across a doorway; extents and view (was f9348ac0) — DXF
    "7f54fbd3aaa2dc44c89e26040e947aafbb4ff2b430494f50273e367752907c59",
    // RM9.535: no box round a doorway, dashed line types, page at most 14,400 pt (was 772616a7) — PDF
    "8dc72a9a30c255bd52873869df68303a1aeef7a7b7ca2ef19723e2e59653aacc",
  ],
  [
    "examples/turning-stair.arch",
    // RM9.536: no line across a doorway; extents and view (was 680f5ac4) — DXF
    "d0c145f7b108e1d5a9f9db2376a95d07782717b51302bbb0c64a6bfe648b5e2d",
    // RM9.535: no box round a doorway, page at most 14,400 pt (was 80ce9315) — PDF
    "d72f4e7e3d35d6b5ba6b277406f5484ae01586771cbc0ea66ddf0c6414dac419",
  ],
  [
    "examples/two-bed.arch",
    // RM9.299: fridge redrawn (was e5aa6504) — DXF
    // RM9.536: no line across a doorway; extents and view (was 22963798) — DXF
    "b6b6ffdccd3e93aa8d155c6309aea64cdcaaf8732244a46ad77d27d85b029b25",
    // RM9.299: fridge redrawn (was 4f98c16b) — PDF
    // RM9.535: no box round a doorway, page at most 14,400 pt (was ac48f795) — PDF
    "d7dbe460b4f2c7ef360f61c774adedb36f2c19ad42e1de31d3b9edb971281a72",
  ],
  [
    "examples/two-storey.arch",
    // RM9.299: fridge redrawn (was f63da5fe) — DXF
    // RM9.536: no line across a doorway; extents and view (was fddd7b21) — DXF
    "b51f58a487bf640b903ba4daf72cc5a1029b728c35b5ff99f198e40f2a969ebd", // RM9.438: example source edited (was 5eb468fd)
    // RM9.299: fridge redrawn (was b3ec0d78) — PDF
    // RM9.535: no box round a doorway, page at most 14,400 pt (was 54e86b1f) — PDF
    "fecf06921ca4cab2800951135a4e1c63f7363029cd1b450d507b96b3732e3f56", // RM9.438: example source edited (was 0eec74a0)
  ],
  [
    "test/fixtures/roof-planes/entry-canopy.arch",
    // RM9.536: no line across a doorway; extents and view (was eaf6a490) — DXF
    "2c89c43cf52255e4f543939c7404903e1690e2f5deeac6fb5d6fcbbf20142fb6",
    // RM9.535: no box round a doorway (was 9d1431fb) — PDF
    "f76b8930a3b15fb19e9c753955fb1f15e4f773b8b61d3f61a47dae190fb2e6c9",
  ],
  [
    "test/fixtures/roof-planes/gable-room.arch",
    // RM9.536: no line across a doorway; extents and view (was b8acfde6) — DXF
    "c697062fc50fff855edd159dc740da9e5e9106990a679b752f401254c8da00c6",
    // RM9.535: no box round a doorway (was 3688902c) — PDF
    "4a64364bea67050ad364dacf6b13b4688b3a537a17fc724ce593a1f103faf7c6",
  ],
  [
    "test/fixtures/roof-planes/measured-living-room.arch", // RM9.210
    // RM9.536: no line across a doorway; extents and view (was dad4a40b) — DXF
    "60c74d533ebcdb3f17a12f6b2b99bb23367849d6248000b1266dc9e821976856",
    // RM9.535: no box round a doorway (was 37aa7f22) — PDF
    "8f34563da07809dbc7c7599f8db6c4eaff0bc06e094cc49dc2569509b0646601",
  ],
  [
    "inline:gable-ceiling",
    // RM9.536: no line across a doorway; extents and view (was 1b6f4727) — DXF
    "58a9a884674add4c7c1509e52464510c5be42a173c150383fa6360b5eaad6d2f",
    // RM9.535: no box round a doorway (was 6b538665) — PDF
    "b0fe51993f505998e1b619ca73babefcb9cf22dc5f0986620968be38c2ad3a61",
  ],
  [
    "inline:gable-ceiling-flat",
    // RM9.536: no line across a doorway; extents and view (was 1b6f4727) — DXF
    "58a9a884674add4c7c1509e52464510c5be42a173c150383fa6360b5eaad6d2f",
    // RM9.535: no box round a doorway (was 6b538665) — PDF
    "b0fe51993f505998e1b619ca73babefcb9cf22dc5f0986620968be38c2ad3a61",
  ],
  [
    "inline:mono-ceiling-flat",
    // RM9.536: no line across a doorway; extents and view (was 5b59f182) — DXF
    "ca3f899e8e69f24e24606b0932a46122fbe5b6b1ffa54f561fe15a2efec51df7",
    // RM9.535: no box round a doorway (was f0beabe7) — PDF
    "fd94f142b36f5004d541f47d484e631e21bd9a6d01a046b960f4c3cc2525055d",
  ],
  [
    "inline:constructed-section-degrees",
    // RM9.536: extents and view (was 193af530) — DXF
    "59987ea60e109253c679336ab649fecc8358ea5c5d5c1720f1654785ea46117a",
    "81b66262737b939ecb113d0a22403270a6c60be43faeb486dd8ef8b3be093941",
  ],
  [
    "inline:polygon-rise",
    // RM9.536: no line across a doorway; extents and view (was 2d2b98dd) — DXF
    "0661cba53dbf87472dac295a5391d7948d375143c6d92862ff0de906715b751e",
    // RM9.535: no box round a doorway (was 40d2f71e) — PDF
    "241c92f9f32a5d5f19531ea1ea62c03f28ba1f609cf436eb3549da7b070505be",
  ],
  [
    "inline:refused-kneewall",
    "066fc24ccedae4f7faff925aa42f7087821fb58a4ce5ebfe21a99debfc403d51",
    "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  ],
  [
    "inline:refused-collar",
    "066fc24ccedae4f7faff925aa42f7087821fb58a4ce5ebfe21a99debfc403d51",
    "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  ],
  [
    "inline:slope-as-names",
    // RM9.536: extents and view (was 9af2a948) — DXF
    "1286af36add13c435d36a0544d07d3997176d7dcfe6cb2928816ef455e20d4bc",
    "00144f72a8b6623f076a62d05183676975e1bf19afb550c86cb33457aa3f041c",
  ],
  [
    "inline:slope-reassigned-after-roof",
    // RM9.536: no line across a doorway; extents and view (was 61247eab) — DXF
    "158fc2fe0f68989ab28e665c228141d4ac921a28b083a460758a00569d973284",
    // RM9.535: no box round a doorway (was bec2003b) — PDF
    "ce26eb0ca3ed823e8bd8e5519eeba89eaf34bdc7bed615cd200f7f379597593e",
  ],
  [
    "inline:slope-called-after-roof",
    // RM9.536: no line across a doorway; extents and view (was abc4a0ba) — DXF
    "30fdfaa32748ddb6339ef25c01133e82cc0601974236955ada257f9ce401cc4e",
    // RM9.535: no box round a doorway (was 39ef726a) — PDF
    "4128cbdd051a9a1ea64dea45459bcceb4389d0c207c973ec54410d844c973168",
  ],
  [
    "inline:slope-after-flat",
    "b578cdb1fc15fedd9b679fed997781bb2a4ae4516b68b1e5d16f2765ff107faa",
    "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  ],
  [
    "inline:malformed-after-ceiling",
    "b578cdb1fc15fedd9b679fed997781bb2a4ae4516b68b1e5d16f2765ff107faa",
    "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  ],
  [
    "inline:placed-gable-turned",
    // RM9.536: no line across a doorway; extents and view (was 0db77e98) — DXF
    "669fd05fe4ad1d6c220f245e7c0edd538a6d16a9b3fdceb40497553d7b89fcbb",
    // RM9.535: no box round a doorway (was 32dfa0c1) — PDF
    "3bd554fcf96ad2d736e9456da55a0d6988e838bf9beeafd61197cfe38ea35c46",
  ],
  [
    "inline:collar-edge-snap",
    // RM9.536: extents and view (was 0d749388) — DXF
    "3d005359eabf681cfea424abcd3fea1d90393375f44528c9a26222343ab9ff0b",
    "c106d0ca44b95fd600c0d5393222e9bab2d7ab7d6c821964631ebb81d4ea4efe",
  ],
  [
    "inline:attic-before",
    // RM9.536: extents and view (was 193af530) — DXF
    "59987ea60e109253c679336ab649fecc8358ea5c5d5c1720f1654785ea46117a",
    "81b66262737b939ecb113d0a22403270a6c60be43faeb486dd8ef8b3be093941",
  ],
  [
    "inline:attic-flat-2000",
    // RM9.536: extents and view (was 193af530) — DXF
    "59987ea60e109253c679336ab649fecc8358ea5c5d5c1720f1654785ea46117a",
    "81b66262737b939ecb113d0a22403270a6c60be43faeb486dd8ef8b3be093941",
  ],
  [
    "inline:attic-partition-void",
    // RM9.536: extents and view (was 99393791) — DXF
    "192e27b4e5f0bfb9267506d8235ba29bee6c8e8311033b7c1ac06ac2b8b020a4",
    "be0d8beb505667811373c23538667e25b07b658a53e405b354badf25838c9c34",
  ],
  [
    "inline:attic-partly-covered",
    // RM9.536: extents and view (was 2cb9b7c5) — DXF
    "f60a9d714665bfb4ba9f2c804ae1a9b00bd696a0c4af7c731b12fb8af7d31059",
    "518eea28dcba3592b4a99799afb0e6b84eb4ffaf05b67d9f9323bc9fbe464bfe",
  ],
  [
    "inline:woflv-no-use",
    // RM9.536: no line across a doorway; extents and view (was a1aae370) — DXF
    "acd9788be9b625b0e6d3efa1687e7b051aae6898cda2083f6bf728d94ec0e988",
    // RM9.535: no box round a doorway (was e13c6be0) — PDF
    "2c82cd625b6e1552618d2ba8dda5999c09088d0486dec845e28a316cae560c3e",
  ],
  [
    "inline:woflv-storage",
    // RM9.536: no line across a doorway; extents and view (was b8acfde6) — DXF
    "c697062fc50fff855edd159dc740da9e5e9106990a679b752f401254c8da00c6",
    // RM9.535: no box round a doorway (was 3688902c) — PDF
    "4a64364bea67050ad364dacf6b13b4688b3a537a17fc724ce593a1f103faf7c6",
  ],
  [
    "inline:woflv-terrace",
    // RM9.536: no line across a doorway; extents and view (was edf20163) — DXF
    "11e5fb4a08a945fe774a2370e1771b5deab19b944715395be39294093188bbf8",
    // RM9.535: no box round a doorway (was 44163b82) — PDF
    "bb5f945d8a61541a056e0d7b8ac915d673c2d8bfb95bff5b996a4b63d2dbc884",
  ],
  [
    "inline:woflv-stair",
    // RM9.536: no line across a doorway; extents and view (was af67df8b) — DXF
    "1a5697a43f0cb41f2d65853586f7572e47320c9538f7df79a5df8be8cc4cd8e0",
    // RM9.535: no box round a doorway (was 4260b041) — PDF
    "ca18df384ebe3d6c7304e2fc79749066eeaa98e51c9ad15961252e18a0fff9be",
  ],
  [
    "inline:woflv-column",
    // RM9.536: no line across a doorway; extents and view (was 73c8af95) — DXF
    "d1c6ddf9bb393245fe644695a07d7595e66154b8257e7b6f71be9349d726be84",
    // RM9.535: no box round a doorway (was 5b5fec4e) — PDF
    "7c8f358145b0519f243cf7eea40aa10702160ca246516a13e2bc3cb57b59596f",
  ],
  [
    "inline:woflv-fireplace",
    // RM9.536: no line across a doorway; extents and view (was 075467e8) — DXF
    "d908955b7e720dfaa5f9913baa7c3a929e990663650a5dd601ee07a0434e1c22",
    // RM9.535: no box round a doorway (was c398a38b) — PDF
    "493a68095e80b2b05022b1f35ef01fa65320b099dec82feb5d91a1baccdca96a",
  ],
  [
    "inline:woflv-raised",
    // RM9.536: no line across a doorway; extents and view (was b8acfde6) — DXF
    "c697062fc50fff855edd159dc740da9e5e9106990a679b752f401254c8da00c6",
    // RM9.535: no box round a doorway (was 3688902c) — PDF
    "4a64364bea67050ad364dacf6b13b4688b3a537a17fc724ce593a1f103faf7c6",
  ],
  [
    "inline:woflv-attic-before",
    // RM9.536: extents and view (was 563998d9) — DXF
    "56fe838ecaf81d1ce58311a318dc8cf9e00d136ea791e501463c477d5e9f4b4b",
    "3ee4a6eb27fb221691400f0454b26254aec25baea08d401e487e5927806d3210",
  ],
  [
    "inline:woflv-attic-after",
    // RM9.536: extents and view (was 563998d9) — DXF
    "56fe838ecaf81d1ce58311a318dc8cf9e00d136ea791e501463c477d5e9f4b4b",
    "3ee4a6eb27fb221691400f0454b26254aec25baea08d401e487e5927806d3210",
  ],
  [
    "inline:woflv-partition",
    // RM9.536: extents and view (was ee251def) — DXF
    "077bdf569d0baabe93027725ef3f31ce01de29bc7edd67e6829d4b3447351f74",
    "a518f03b76c8fe09a8d0e5bdb9932523421a612dfc6003d8265f064371f88b6d",
  ],
  [
    "inline:woflv-partly-covered",
    // RM9.536: extents and view (was e753dc6b) — DXF
    "9bccb0c6615159fa8e7b9651208657e7667a097ec6ca1ede803c290d31730f26",
    "09eb2100b9d051a74d05f5ccb0d3ca65ed47b47fbed619317f27e5f6fd08a85c",
  ],
  [
    "inline:woflv-round-room",
    // RM9.536: extents and view (was be5b59d9) — DXF
    "ba2438fed23962b3aec3aebd140669515d450665a32a86efc9dac2780c5b0eac",
    "ac5627b0b93e9312d967c1a9e8ec72b046d850732b1880fea68b47b870e4d44d",
  ],
  [
    "inline:woflv-overlap",
    // RM9.536: no line across a doorway; extents and view (was 6e771169) — DXF
    "93de8b124deca0e459f30a019d5f98e1f127ebfdf134044920bc22a949d6e803",
    // RM9.535: no box round a doorway (was 75a1b108) — PDF
    "2a22ea3208fe9c90053d438cc802d4220a0e577363e394110c1a4e4d808e69e6",
  ],
  [
    "inline:woflv-lift",
    // RM9.536: no line across a doorway; extents and view (was 2dfbcaa1) — DXF
    "1ad3cc56c5f5dda4356ba458ce19bddc41a0f0b29c0384752621549389268334",
    // RM9.535: no box round a doorway (was 4a73cfdf) — PDF
    "64473395bc556e81bc26c1e894b557ad14403341e1364a7a6d0038df790ce1ec",
  ],
  [
    "inline:woflv-escalator",
    // RM9.536: no line across a doorway; extents and view (was 9f70f19c) — DXF
    "a54ddd39dc9925ec06e997a890359cf8ea621fe36f4c84bb0b1de3ffd9088ff5",
    // RM9.535: no box round a doorway (was 7a4503d6) — PDF
    "501305ec1535af9d535c16b8f0aa98cd4f0649c62b39dcf422c1870027cbbcb7",
  ],
  [
    "inline:woflv-sliver",
    // RM9.536: no line across a doorway; extents and view (was 06772c60) — DXF
    "217857040f2c9fea5cd0ddfb7f0cbd361f0a2ce4e3b6aeb693d07653522d0895",
    // RM9.535: no box round a doorway (was cca731ea) — PDF
    "64779c88d2a0f8783f4d44d8fa48be09cb987ec8cf46cfc63ead6ef0f66d63c5",
  ],
  [
    "inline:woflv-l-stair",
    // RM9.536: extents and view (was 1af62f10) — DXF
    "d4504b0d26cfe234e9b4b4942e06d89c1987671416b7fd1c8186b18bd43d1b03",
    "4e448a2066f4783942aa9dd47e5bb56ab80bbdd457e594a315c0804f4dcba65a",
  ],
  [
    "inline:woflv-column-in-wall",
    // RM9.536: extents and view (was 3a58978f) — DXF
    "37427d197fc78168bb9ca678df4a153c98e8efe535193d615984fd71eefe2187",
    "789139ddb9b0e5c5b736a910b04f9401f539079169c168a6fe3e28cf533ed348",
  ],
  [
    "inline:woflv-column-in-partition",
    // RM9.536: extents and view (was 032eca92) — DXF
    "3a1d9c79f80aafe8f4f2f3aa774bb16b847c4aabe0fa143f9397a29fc923109e",
    "0e817a520a740a26805b4fabf50bc2237169aeba6b9e9159c12e537333d1c7ca",
  ],
  [
    "inline:woflv-stair-in-partition",
    // RM9.536: extents and view (was 40805017) — DXF
    "c0d10615bed93825ffcb5cb26bbe85eb45e82722a0090714e31b7a53018380ba",
    "774ed4643f076c6e6454d7767719f3b3f7fd8f0d24329e05db709c0bc6bd97cd",
  ],
  [
    "inline:woflv-column-on-floor",
    // RM9.536: extents and view (was 06cb9c66) — DXF
    "403332cb63ad8fb874a67d211dd30a4217aa2ec79a32727aefceca12a921b7e6",
    "5c65d5b212cc6d4ff4e82665005ea8181cd15c64306981ec590b612f1a4952e4",
  ],
  [
    "inline:woflv-pile-400",
    // RM9.536: extents and view (was 306de29a) — DXF
    "57664d70fcf2258d7059565910fe91dd80256dd6bb8323d5c39ab15d09afc363",
    "3684fef3558e5750161aa13f77bdd9866950f579783cee96c124fa7190d35993",
  ],
  [
    "inline:woflv-pile-720",
    // RM9.536: extents and view (was 090c967d) — DXF
    "f805460a25e8d64b671bea45f2e78c9917ff1fcc2eb7b44987bf0a9b13584ce9",
    "aaf096d4b404d2c1c994925111ab29c40fbfff0cb2630310ea2035a8cd0b4756",
  ],
  [
    "inline:woflv-turning-stair-roof",
    // RM9.536: no line across a doorway; extents and view (was 680f5ac4) — DXF
    "d0c145f7b108e1d5a9f9db2376a95d07782717b51302bbb0c64a6bfe648b5e2d",
    // RM9.535: no box round a doorway, page at most 14,400 pt (was 80ce9315) — PDF
    "d72f4e7e3d35d6b5ba6b277406f5484ae01586771cbc0ea66ddf0c6414dac419",
  ],
];

const ROWS = new Map(woflvLawRows(ROOT).map((r) => [r.name, r]));
const worldOf = (name: string) => {
  const dir = ROWS.get(name)!.dir;
  return dir ? makeNodeWorld(dir) : undefined;
};

/** The optional `pdfkit` probe, once at collection time (see `test/roof.test.ts`). */
async function hasPdfkit(): Promise<boolean> {
  try {
    await import("pdfkit" as string);
    return true;
  } catch {
    return false;
  }
}
const HAS_PDFKIT = await hasPdfkit();

suite("the WoFlV table — the export byte-identity law with the option off", () => {
  it("the table and the rows are the same set", () => {
    expect(BASELINE.map(([name]) => name)).toEqual([...ROWS.keys()]);
  });

  it.each(BASELINE.map(([name, dxf]) => [name, dxf]))(
    "%s: every storey's DXF measured before the table",
    (name, digest) => {
      expect(dxfDigest({ compile, toDxf }, ROWS.get(name)!.src, worldOf(name))).toBe(digest);
    },
    30_000,
  );

  it.skipIf(!HAS_PDFKIT && !process.env.CI)(
    "every row: every storey's PDF measured before the table",
    async () => {
      if (!HAS_PDFKIT) throw new Error("optional dep pdfkit missing in CI — the install step is broken");
      const { toPdf } = await import("../src/export/pdf.js");
      const moved: string[] = [];
      for (const [name, , digest] of BASELINE) {
        if ((await pdfDigest({ compile, toDxf, toPdf }, ROWS.get(name)!.src, worldOf(name))) !== digest)
          moved.push(name);
      }
      expect(moved).toEqual([]);
    },
    120_000,
  );
});
