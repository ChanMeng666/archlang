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
import { type ByteRow, expectByteRows } from "./helpers/byte-rows.js";
import { compile, type Scene } from "../src/index.js";
import { makeNodeWorld } from "../src/cli/io.js";
import { toDxf } from "../src/export/dxf.js";
import { woflvLawRows } from "./helpers/woflv-law.js";
import { sha256 } from "./helpers/byte-identity-digest.js";
import { dxfDigest, pdfContent, pdfDigest } from "./helpers/woflv-table-law.js";
import { PINNED_ZLIB } from "./helpers/zlib-bytes.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

/** Measured with `src/` at `e3e2265a4` (see the header): `[row, DXF digest, PDF digest]`. */
const BASELINE: [string, string, string][] = [
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was 75f3a57d)
  [
    "examples/accessible.arch",
    // RM9.536: no line across a doorway; extents and view (was a4129468) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 649cc5e5) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 4fdbd158) — DXF
    "86d9d34271096b6a98e44743c09c4eef9a869eb21b4dba9dee36396d6e4a59d6",
    // RM9.535: no box round a doorway (was cf7fb697) — PDF
    "68c231a1e2e5571fd87e47e0401560456d07c5577368b1e57dffa6c596d33dec",
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was f39d16a7)
  [
    "examples/aquarium.arch",
    // RM9.520: two openings on arcs move 21 mm onto them (was d8653a51) — DXF
    // RM9.536: no line across a doorway; extents and view (was d8653a51) — DXF
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 6a95383d). RM4.2 (J18): a cased opening is a block, at the point RM9.520 moves onto the wall's line; with its blocks taken off it is the previous digest (was 136f783e) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 2bfc7452) — DXF
    // RM9.630: parallel jambs on curved doorways (was 2bfc7452).
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was fb1d2c57) — DXF
    "50c958ce8996351ad44b4f984ab0512e6dbdbd8c8c7a7874fc7fed8218681a22",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 8de962ad). RM9.535: no box round a doorway, dashed line types, page at most 14,400 pt (was 407c70af) — PDF
    // RM9.630: parallel jambs on curved doorways (was 50374c89).
    "794921fb00da67bedf7986d2c54d556d1f9b897633a695d08b02cf3e39d0e3aa",
  ],
  [
    "examples/attached.arch",
    // RM9.536: no line across a doorway; extents and view (was 856a7a69) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 70514fb7) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was a90cbf6f) — DXF
    "c2f16cb3e040c1260ae7d9742ddcea08db5fbf6b8ca07f86b0aef2bc8c416641",
    // RM9.535: no box round a doorway (was 6c55b829) — PDF
    "67dc5a021135bca90aa0b0068867c2285c9747256d3c5aeca8667150f0e2da0d",
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was 42cc0795)
  [
    "examples/bungalow.arch",
    // RM9.299: fridge redrawn (was 0bb34a44) — DXF
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was a4258db3). RM9.536: no line across a doorway; extents and view (was f79a98bc) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 34b2eb12) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 1f8dec75) — DXF
    "b4e77488d1512e07649404f9ef127c0a2ee18737f6d37e146c68133604bb35e3",
    // RM9.299: fridge redrawn (was 3ace0f04) — PDF
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 82e34066). RM9.535: no box round a doorway, page at most 14,400 pt (was 4c668b99) — PDF
    "570674ec585969bd0ffae6b6bc68eedaf7a8ed477f42dcca3f7eab635397f163",
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was 6db17038)
  [
    "examples/classroom-block.arch",
    // RM9.536: no line across a doorway; extents and view (was 3f4240d6) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 1072b310) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was a1eca818) — DXF
    "3ba63dde2404a9d7ad632eed49c3ffc7aad03e57c94c8b72d73c43223f1b2774", // RM9.621: the wall-thickness figures leave the floor for one line of words (was 677bee6f). RM9.510: a free wall end stops on its last point (was 68631ad3). RM9.542: classroom-block's first pupil pan stands 25 mm along its wall (was 711a467c)
    // RM9.535: no box round a doorway, page at most 14,400 pt (was d14627e5) — PDF
    "74de1752e50b67b44c84f487117a4fcc8e4e8c8cf80211444463e22656ae0941", // RM9.621: the wall-thickness figures leave the floor for one line of words (was bde7296a). RM9.510: a free wall end stops on its last point (was 41d644f0) — PDF. RM9.542: its first pupil pan stands 25 mm along its wall (was d0171c4a) — PDF
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was de258ee2)
  [
    "examples/clinic.arch",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 59d01525). RM9.536: no line across a doorway; extents and view (was bb0307e8) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was b7387811) — DXF
    // RM9.667: round deducted stamps once (was bc9842c9).
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was b045b34e) — DXF
    "547c62555058180a525716f79df679153f9be05fc5a333e510cd2b3fd516859a",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was cfd55eb8). RM9.535: no box round a doorway, page at most 14,400 pt (was 3c5998d1) — PDF
    // RM9.667: round deducted stamps once (was 183aa118).
    "6387f0ce67d731a01cdbd069ffdbd17cfe69ac45a6ebf3a03bf4f51131b41863",
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was 391bd7f8)
  [
    "examples/corner-cafe.arch",
    // RM9.299: fridge redrawn (was 27dd0fd3) — DXF
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was d6989ed4). RM9.536: no line across a doorway; extents and view (was 8714677b) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 85e40620) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 8d98b16d) — DXF
    "e17aed7d6140be41b8716c3dcf1be5b2d049baf653cf6df356c23ff2baf947e0",
    // RM9.299: fridge redrawn (was 4d62c3ac) — PDF
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 5c74bf28). RM9.535: no box round a doorway, page at most 14,400 pt (was 782d5e56) — PDF
    "25abf0982e2f68f39b781ab5dbb966163a8cfa921dc4dcad1b15ee249423ac9d",
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was 7cb88d18)
  [
    "examples/courtyard-family.arch",
    // RM9.299: fridge redrawn (was fd419127) — DXF
    // RM9.299: bunk_bed and crib redrawn (was e50ba601) — DXF
    // RM9.536: no line across a doorway; extents and view (was 23d176ce) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 1c8b7e12) — DXF
    // RM9.347: courtyard-family bedroom window moved along the wall (was 1c8b7e12).
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 726282be) — DXF
    "820f09306659e47fd5515fc6efb1cae391de4ab92b2eb7efcae990eeb4e613cc",
    // RM9.299: fridge redrawn (was 6686358a) — PDF
    // RM9.299: bunk_bed and crib redrawn (was 1f6235e1) — PDF
    // RM9.535: no box round a doorway, page at most 14,400 pt (was f64d14cc) — PDF
    // RM9.347: courtyard-family bedroom window moved along the wall (was fe0ee96d).
    "50df9416854296b4fcd9c548ba6719a694412b632461adb4b1d55e6ea3c2d191",
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was 0f4e8d4f)
  [
    "examples/courtyard-house.arch",
    // RM9.299: fridge redrawn (was 7b3ad1aa) — DXF
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 95762716). RM9.536: no line across a doorway; extents and view (was d2b9ae69) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 59e69dc1) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 78ec34d2) — DXF
    "2dcea583c4124f63e98986dad6b4ff73eb930ed8ea10c207075d3932c5b848bd",
    // RM9.299: fridge redrawn (was ca7a1f2e) — PDF
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was fd0bb52d). RM9.535: no box round a doorway, page at most 14,400 pt (was 5a476288) — PDF
    "d7a89827e8c0f923b92bf26f634628494e1992962b6b2e886d8e62a9361a4b3b",
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was acff856f)
  [
    "examples/furnished-flat.arch", // RM9.299: the bidet redrawn (was 9fcf88d7, 8eaec7df)
    // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 96af6ee5) — DXF
    // RM9.299: vanity redrawn (was 6fb73aab) — DXF
    // RM9.536: no line across a doorway; extents and view (was ccdebc3e) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was cc7391e7) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 858905bb) — DXF
    "1da278bb762336eef9645cde14819052b2c2fcd13ed5390aff04fcb79ad67a04",
    // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 46e94ca2) — PDF
    // RM9.299: vanity redrawn (was 87317e81) — PDF
    // RM9.535: no box round a doorway, page at most 14,400 pt (was 65068111) — PDF
    "0a58c1ef3f1d4599b9a767f36054fba8662f2ee6322126e2584e04b6a6ddcb14",
  ],
  [
    "examples/gallery-l.arch",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 5e0e27da). RM9.536: no line across a doorway; extents and view (was 26e63719) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was e9d69105) — DXF
    // RM9.667: round deducted stamps once (was ae3864ff).
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was b8e15435) — DXF
    "6029b69b67a31808f494cd1afff3ffab89de7eb1acf0f783016c8c23cab2023d",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 685f64dc). RM9.535: no box round a doorway, page at most 14,400 pt (was c4e0ffab) — PDF
    // RM9.667: round deducted stamps once (was 051167d1).
    "4edea43fc5a997cf204a5aa2bc8c7dfd99c0047061747b465788718bf5193417",
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was 2e40bb92)
  [
    "examples/garden-house.arch", // RM9.299: the bicycle redrawn (was 24632571, 3351890f)
    // RM9.299: dryer, fridge redrawn (was 1e41e8e2) — DXF
    // RM9.536: no line across a doorway; extents and view (was ad9ad0a7) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was dfbe0fb0) — DXF
    // RM9.667: round deducted stamps once (was 1c5afe29).
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 2f455186) — DXF
    "37ea293a06f7bb41aaadc49225c59c672ae8298679feb33cb17ec2bce70f3f37", // RM1.5b: a printed negative half rounds away from zero (was 2baf785d)
    // RM9.299: dryer, fridge redrawn (was 47aeea63) — PDF
    // RM9.535: no box round a doorway, page at most 14,400 pt (was 21a17057) — PDF
    // RM9.667: round deducted stamps once (was a15d0d37).
    "3955ef5e6c9e6fd0c735aaac0ec558e37683f8c0a606f4f59508cf0ccd864b1d",
  ],
  [
    "examples/garden-loft.arch",
    // RM9.299: fridge redrawn (was 7a20fc59) — DXF
    // RM9.536: no line across a doorway; extents and view (was 3741f49d) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 78152d21) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was cbf0a257) — DXF
    "5c08f709766d23b5ce3fe52f30132ce0781f6c531869091d96b6e680df9b8348", // RM9.621: the wall-thickness figures leave the floor for one line of words (was 191f627b). RM9.438: example source edited (was 59f7f50c)
    // RM9.299: fridge redrawn (was db621a31) — PDF
    // RM9.535: no box round a doorway (was 9cc264ef) — PDF
    "53bd43ceb57ba22b1505f78b388a36c106bd87e94fbac0fc2f7b737a21d70aab", // RM9.621: the wall-thickness figures leave the floor for one line of words (was 300d7cdf). RM9.438: example source edited (was b5455276)
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was 8cb4971d)
  [
    "examples/hexagon-pavilion.arch",
    // RM9.536: no line across a doorway; extents and view (was 62e33d1d) — DXF
    // RM9.520 moves the block of a cased opening on an arc 1.7 mm onto it (was 2c06b5cf) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 88355c4f) — DXF
    // RM9.630: parallel jambs on curved doorways (was 88355c4f).
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was a146d463) — DXF
    "dcb1da29521eb0bb453d4d2a685efbd3b52a4af2b1bb4a68b9048b2d7ffe5d18", // RM9.609: hexagon-pavilion's east and west partitions run into the drum (was 5329f641). RM9.510: a free wall end stops on its last point (was 9f4aa5a8). RM9.367: remove duplicate φ6000 (was 114a888c)
    // RM9.535: no box round a doorway, page at most 14,400 pt (was eb81ceac) — PDF
    // RM9.630: parallel jambs on curved doorways (was 957db9f1).
    "b43ef80e3429520785b59851626105d5fb910abc5628482a4b794a655e1487fa", // RM9.609: hexagon-pavilion's east and west partitions run into the drum (was e2b80d27). RM9.510: a free wall end stops on its last point (was c93804d6) — PDF. RM9.367: remove duplicate φ6000 (was f04f6e01)
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was d46dd867)
  [
    "examples/hillside-villa.arch",
    // RM9.299: dishwasher, dryer, fridge redrawn (was 1e309ce0) — DXF
    // RM9.520: window_10 moves 28.3 mm onto its arc (was e738f4c9) — DXF
    // RM9.536: no line across a doorway; extents and view (was e738f4c9) — DXF
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 10a40329). RM4.2 (J18): a cased opening is a block, at the point RM9.520 moves onto the wall's line; with its blocks taken off it is the previous digest (was 3388ee7a) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 34947a39) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was cfbaf2e6) — DXF
    "2af5fdb2be6af7e9510f7730239eaa0e7a7b8f1d4f776e474cc44d06fea2be3b",
    // RM9.299: dishwasher, dryer, fridge redrawn (was 78b27ced) — PDF
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was db05432c). RM9.535: no box round a doorway, dashed line types, page at most 14,400 pt (was de2f9466) — PDF
    "f99436e79b1dc4e2f9990ebe0863269453adf28c11b2da2b53959752a54fe304",
  ],
  [
    "examples/imports.arch",
    // RM9.536: no line across a doorway; extents and view (was e37d05c4) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 185b3c42) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was e41a61f4) — DXF
    "7cceacbb614b3e97bab710e5f1ec50e5b7ec2599e733b3613e29d89ab4fe5919",
    // RM9.535: no box round a doorway (was 429f10b7) — PDF
    "15372cf4b530b15369ad191797559963b49ef1c4c787de4286804ff680f187c8",
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was 130c8716)
  [
    "examples/knob-flat.arch",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 3bc5c9cd). RM9.536: no line across a doorway; extents and view (was 6e320719) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 4ce3a95d) — DXF
    // RM9.347: knob-flat bedroom window moved to the right wall (was 4ce3a95d).
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 4dc37675) — DXF
    "217725dfdf1fafacd5f4e318d2ef9933d276cd4218ac2ecc9078b7b012350931",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 5fdee424). RM9.535: no box round a doorway (was f2e23293) — PDF
    // RM9.347: knob-flat bedroom window moved to the right wall (was 41f1b45f).
    "5c943bdb2cd70f859700cfd5bf68a66261999a940aa073c358767cc2e424c080",
  ],
  [
    "examples/laneway-house.arch",
    // RM9.299: fridge redrawn (was 4f1ee650) — DXF
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was e54d9b53). RM9.536: no line across a doorway; extents and view (was 2b51d133) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 4afb26d3) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was d9d3d56e) — DXF
    "8c4b3b9bec619658df8e7c6803673ced9cc4005c6ac221f4a0221bcf10274714",
    // RM9.299: fridge redrawn (was d0b1de8f) — PDF
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was af9b42e6). RM9.535: no box round a doorway (was 283753f6) — PDF
    "f7be4c8b2b8ce4f027ccacd03b193145ddeb82e59a0541b59f4250257f0d903a",
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was 1b97494c)
  [
    "examples/library.arch",
    // RM9.299: fridge redrawn (was e80db5cf) — DXF
    // RM9.536: no line across a doorway; extents and view (was 85ab7bee) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 7cea85d4) — DXF
    // RM9.641: live automatic wall thickness (was d4825ab0) — DXF
    // RM9.630: parallel jambs on curved doorways (was 7cea85d4).
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was c11961e3) — DXF
    "c4cea29f141d5eb5a7f8a89c44556c4c73f93c11dd8c8c2a9abdd171751163a2", // RM9.621: the wall-thickness figures leave the floor for one line of words (was 87ef0458). RM9.367: remove duplicate R8000 and φ16000 (was 90a868c8)
    // RM9.299: fridge redrawn (was 3e3cf9ab) — PDF
    // RM9.535: no box round a doorway, dashed line types, page at most 14,400 pt (was b420e738) — PDF
    // RM9.630: parallel jambs on curved doorways (was 17e9b954).
    "ca8f38d79b83413a1579c4d1a10e264885c9a05bf44c52192e1ee3d5a354b60e", // RM9.621: the wall-thickness figures leave the floor for one line of words (was d9b01361). RM9.367: remove duplicate R8000 and φ16000 (was 3448b3c5)
  ],
  [
    "examples/materials.arch",
    // RM9.536: no line across a doorway; extents and view (was dc163494) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 23b36765) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 8dbfc2c4) — DXF
    "2304afaaaeb81559d6098b7e34db6380849a50b2e818ff1504cf14c2ac3bc9ff", // RM9.621: the wall-thickness figures leave the floor for one line of words (was f5b1092e). RM9.424: the corner of two walls is mitred (was bbe38da7)
    // RM9.535: no box round a doorway, page at most 14,400 pt (was 86d35b75) — PDF
    "21f49422ac0d83903b793f9cc0ae37efb0ab4d033aa9b20a99a27d8312559a20", // RM9.621: the wall-thickness figures leave the floor for one line of words (was 84f8f9e3). RM9.424: the corner of two walls is mitred (was 52b38313)
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was 25c88a53)
  [
    "examples/museum-wing.arch",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was ee6babc7). RM9.536: no line across a doorway; extents and view (was dc855079) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 301184bc) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was ce301b53) — DXF
    "a099971e88f7eb362f48504aabf2249ee496e0ce524994cd05ba35621ec5218c",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was eee55566). RM9.535: no box round a doorway, page at most 14,400 pt (was c6f479fe) — PDF
    "ed19303d07a600c7a97251b537ab0d32ae8c29a9cd7ca0790312fe2c84b6cb5a",
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was 1d60cb2c)
  [
    "examples/museum-wings.arch",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was a319a0cc). RM9.536: no line across a doorway; extents and view (was 1d234ef9) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 01e0d34d) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was ce0225ed) — DXF
    "cb408b4222599121136d1fd0214af6d56a0f4f21e7d44e8655d3173b71726df9",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 5c193b79). RM9.535: no box round a doorway, dashed line types, page at most 14,400 pt (was 1fabfde5) — PDF
    "19bd5a14f2caec1d5b15037b0dbab4eacd756e32d62ab25e21fd76b0d0a0680e",
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was 0406c541)
  [
    "examples/museum.arch",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 5360b7f0). RM9.536: no line across a doorway; extents and view (was cd1321f0) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was af7a8a15) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 728163e7) — DXF
    "729eac12f6f58faa5d1b211e2b375327460fb5dbbcbb7db7a4c0c2b01c718073",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was d3a71c64). RM9.535: no box round a doorway, page at most 14,400 pt (was 81bbf59d) — PDF
    "95a7db6bacb163a7e04f8d84d7e777b22b9b8d28823d1dcdd04cec0a059c897b",
  ],
  [
    "examples/one-room.arch",
    // RM9.536: no line across a doorway; extents and view (was a266f59d) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 37f02ae8) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 4e083ca7) — DXF
    "17f5c4768e83efec88ba64f2f95983afff2b114b24576b995fbf0e967826eced",
    // RM9.535: no box round a doorway (was 457ef21b) — PDF
    "6a2197744e30bf09f810a45c910c2e6591a7ffeac70e6bb36cc1e441d2d2e917",
  ],
  [
    "examples/parametric.arch",
    // RM9.536: no line across a doorway; extents and view (was b85b0384) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was a34efd49) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 31148033) — DXF
    "a238a4b92db112d9d8d63489d664a0c88f0e2791b80988e68cc404e48d98d553",
    // RM9.535: no box round a doorway, page at most 14,400 pt (was f4b17844) — PDF
    "049e1f7b8185fe056804512c2747d1a0b8c1502a6879cda9f467b7d7e6ad793a",
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was e7585a42)
  [
    "examples/practice-office.arch",
    // RM9.299: fridge redrawn (was 8ebd88a1) — DXF
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 2ce07ace). RM9.536: no line across a doorway; extents and view (was d3314251) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 45a349e8) — DXF
    // RM9.667: round deducted stamps once (was ce4d8d4f).
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was d071b481) — DXF
    "b7d6ba7248cf9c31e8d7ba8d373d4a52eb8e3d743254dc43cd7aa1bc81c14825",
    // RM9.299: fridge redrawn (was 5ef5c481) — PDF
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 600d939d). RM9.535: no box round a doorway, page at most 14,400 pt (was 32de14c9) — PDF
    // RM9.667: round deducted stamps once (was 89e3442b).
    "1ea4b4c7935cf39cb4aef7e5dbb98251181bd2d4cdba0be9ee814751b0389758",
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was 96c5fe07)
  [
    "examples/relational.arch",
    // RM9.299: fridge redrawn (was 913b5883) — DXF
    // RM9.536: no line across a doorway; extents and view (was bd380d0b) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 78167349) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was af4aa4fb) — DXF
    "0020eb838a5fdb121c72cff91a8e0f77bd9d8d58a5144ac14cab3be18af8dbdd",
    // RM9.299: fridge redrawn (was 88b62702) — PDF
    // RM9.535: no box round a doorway (was 9644b507) — PDF
    "8bc91ea8ba2ad8a9220ac9f7c8eb9551badbbaa233f602440c7f47b770589140",
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was 744f06ea)
  [
    "examples/remodel.arch",
    // RM9.299: fridge redrawn (was cf7d1b1c) — DXF
    // RM9.536: no line across a doorway; extents and view (was 9bc9c03d) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was a3043957) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was ef382dc7) — DXF
    "5531fc154ae153768e929f7b0e2c24bb03561a78a4098ca97c8133c690ec2d6d",
    // RM9.299: fridge redrawn (was aedd1418) — PDF
    // RM9.535: no box round a doorway, dashed line types, page at most 14,400 pt (was e8cf7d1f) — PDF
    "3e0798cca5758b657a753f6e1de0d22a40551b754ca9d02846d24a4bea522ba4",
  ],
  [
    "examples/sheet-notes.arch",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 0170e0ba). RM9.536: no line across a doorway; extents and view (was 4369e301) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 5dcc0d0c) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was e345d09a) — DXF
    "cff02637981c2b85586b6959c526051a4b6efcc04d2702ea33cac95468e55046",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 024cc64a). RM9.535: no box round a doorway, page at most 14,400 pt (was b783c5ae) — PDF
    "e8e6b236631b1e41be478caf044926a9667cad4aa581fe7d11037e918a65d391",
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was 7286de06)
  [
    "examples/studio.arch",
    // RM9.299: fridge redrawn (was f86d0c3f) — DXF
    // RM9.536: no line across a doorway; extents and view (was d65e6bc4) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 310d5ad9) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 85e82b45) — DXF
    "1a9afa7ce95197ec6f9497fb1be3a311dd816d36021b908c851078acb80a5ef9",
    // RM9.299: fridge redrawn (was 6e0b05ab) — PDF
    // RM9.535: no box round a doorway (was 3e022c8f) — PDF
    "3f26df456c148f07eb5ba1727e258c4e738b8e00c27a5b239f729799cb7f9c19",
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was ab129f58)
  [
    "examples/terrace-row.arch",
    // RM9.299: fridge redrawn (was ae74fd13) — DXF
    // RM9.536: no line across a doorway; extents and view (was 1beaa037) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was e8e14a38) — DXF
    // RM9.667: round deducted stamps once (was 3d5a25b1).
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 5af73b28) — DXF
    "ee78cf4c9726b24aee270c4802e2497b6f2394e468713122ccbcb4b6084d519d",
    // RM9.299: fridge redrawn (was 379e78b4) — PDF
    // RM9.535: no box round a doorway, page at most 14,400 pt (was 6f830389) — PDF
    // RM9.667: round deducted stamps once (was 298889d8).
    "f3db511d79726b033d4cf14279ef014e44b59db4d030d45a2594a062b88ed222",
  ],
  [
    "examples/themed.arch",
    // RM9.536: no line across a doorway; extents and view (was 9e4d8403) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was cdb97cdd) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 5cb692f2) — DXF
    "fea59867f4f3cb69bad0312901c2e271bf55f22b633c55bfbb097ea633422bf4",
    // RM9.535: no box round a doorway (was a6e100d8) — PDF
    "f4a5d85a5cbc518bae5220b09ae7c8163c537f5e9ff8b2081ec7b42e830f90c8",
  ],
  [
    "examples/tiny-house.arch",
    // RM9.299: fridge redrawn (was b525afbb) — DXF
    // RM9.536: no line across a doorway; extents and view (was 5bcc0055) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 1d050fb8) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was c38b30d4) — DXF
    "6c7950a9c49779e0a1d054c01c9a0b4a3b0d93f26dd14bd9cacc5dd31b743b71", // RM9.438: example source edited (was b64afb0e)
    // RM9.299: fridge redrawn (was ed34b5cf) — PDF
    // RM9.535: no box round a doorway (was 2283bfb1) — PDF
    "d864f1a8c1a00ca2609bce6161adae05e2da390828352209c1aba8d468689e1c", // RM9.438: example source edited (was b963ba23)
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was b4a13fa5)
  [
    "examples/townhouse.arch",
    // RM9.299: fridge redrawn (was 7461e840) — DXF
    // RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was 8775f6cd). RM9.536: no line across a doorway; extents and view (was d4179a71) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was b1e5e7db) — DXF
    // RM9.641: live automatic wall thickness (was 0dd6de57) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 790e0853) — DXF
    "262b5446502d2fc7d4113ae892b654ebbb0778af9abdb93a4b57dcfb315e6f33",
    // RM9.299: fridge redrawn (was 2c7d98cb) — PDF
    // RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was fb67d696). RM9.535: no box round a doorway, page at most 14,400 pt (was 71383548) — PDF
    "424b49b5e52710251175352be25ec524e05a35abb128eda3026ba267ab751256",
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was 0d50b0b1)
  [
    "examples/transit-hall.arch",
    // RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was 609c78c1). RM9.536: no line across a doorway; extents and view (was f9348ac0) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 80b62e64) — DXF
    // RM9.651: DXF schedule, 65.475 m² prints as 65.48 and adds 0.01 to both sums (was be0fcfca).
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 4a76abff) — DXF
    "f045dd3b687e496569ebbccd14bc5b4dedf0b45bf449c7250f7c72e805aa0cb9",
    // RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was 8dc72a9a). RM9.535: no box round a doorway, dashed line types, page at most 14,400 pt (was 772616a7) — PDF
    // RM9.651: PDF schedule, 65.475 m² prints as 65.48 and adds 0.01 to both sums (was 4dc4a45d).
    "c60c3be3a0f9ccd73f55210ed8d73c33b566ac054d865330cda4d0951bc86736",
  ],
  [
    "examples/turning-stair.arch",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 63546cc2). RM9.536: no line across a doorway; extents and view (was 680f5ac4) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 0d8f4139) — DXF
    // RM9.641: live automatic wall thickness (was 1d2e83b6) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was d6afe65a) — DXF
    "a4fcb362e994645e066801c89fb7d0473867a992de4e4a9d81b916977ffcec92",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was d72f4e7e). RM9.535: no box round a doorway, page at most 14,400 pt (was 80ce9315) — PDF
    "84cc0e25423c9fee415ce6399217cd885f865f7b5fe09e0d38c6f79899661bf2",
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was 8f59ae9a)
  [
    "examples/two-bed.arch",
    // RM9.299: fridge redrawn (was e5aa6504) — DXF
    // RM9.536: no line across a doorway; extents and view (was 22963798) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 497112cb) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was c37a10c0) — DXF
    "3f2ec6dd081430f3707829a83d290318795b2e45b74e193b0c0fbdac8d67e16f",
    // RM9.299: fridge redrawn (was 4f98c16b) — PDF
    // RM9.535: no box round a doorway, page at most 14,400 pt (was ac48f795) — PDF
    "d7dbe460b4f2c7ef360f61c774adedb36f2c19ad42e1de31d3b9edb971281a72",
  ],
  [
    "examples/two-storey.arch",
    // RM9.299: fridge redrawn (was f63da5fe) — DXF
    // RM9.536: no line across a doorway; extents and view (was fddd7b21) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 9dd2f8af) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 6d7f63a5) — DXF
    "21378294d50ef9acb69da76bab96bee741f82774cde0c35e6269ac5f4dc0071f", // RM9.621: the wall-thickness figures leave the floor for one line of words (was 44071e0b). RM9.438: example source edited (was 5eb468fd)
    // RM9.299: fridge redrawn (was b3ec0d78) — PDF
    // RM9.535: no box round a doorway, page at most 14,400 pt (was 54e86b1f) — PDF
    "f512f14dd8e705b5538c3c457ecfcf299b9be01eb009790be6a35031a72e1b92", // RM9.621: the wall-thickness figures leave the floor for one line of words (was fecf0692). RM9.438: example source edited (was 0eec74a0)
  ],
  [
    "test/fixtures/roof-planes/entry-canopy.arch",
    // RM9.536: no line across a doorway; extents and view (was eaf6a490) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 8ac2d1e7) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 4a65b9dd) — DXF
    "36ed60550dab1022308e566b99a2fa1be6f174a08442d0c7bae95adf3e80d018",
    // RM9.535: no box round a doorway (was 9d1431fb) — PDF
    "f76b8930a3b15fb19e9c753955fb1f15e4f773b8b61d3f61a47dae190fb2e6c9",
  ],
  [
    "test/fixtures/roof-planes/gable-room.arch",
    // RM9.536: no line across a doorway; extents and view (was b8acfde6) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was d2fff950) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 84cd29ea) — DXF
    "5e52e6d9743f68bb59b4a69af6234cf267a2a4382d3c6aa0e174d9874cd6d600",
    // RM9.535: no box round a doorway (was 3688902c) — PDF
    "4a64364bea67050ad364dacf6b13b4688b3a537a17fc724ce593a1f103faf7c6",
  ],
  [
    "test/fixtures/roof-planes/measured-living-room.arch", // RM9.210
    // RM9.536: no line across a doorway; extents and view (was dad4a40b) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 297f6b98) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 7232ae36) — DXF
    "47ec09e6f9cfd466d2aa8a54772f893bba38a94883a44719896f072e74e2af03",
    // RM9.535: no box round a doorway (was 37aa7f22) — PDF
    "8f34563da07809dbc7c7599f8db6c4eaff0bc06e094cc49dc2569509b0646601",
  ],
  [
    "inline:gable-ceiling",
    // RM9.536: no line across a doorway; extents and view (was 1b6f4727) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 05cb3ddb) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was a2c610f2) — DXF
    "05811955c37a9a2e0a014534417c2d0805c5ef10ab061062043d8b48d7ccbaf8",
    // RM9.535: no box round a doorway (was 6b538665) — PDF
    "b0fe51993f505998e1b619ca73babefcb9cf22dc5f0986620968be38c2ad3a61",
  ],
  [
    "inline:gable-ceiling-flat",
    // RM9.536: no line across a doorway; extents and view (was 1b6f4727) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 05cb3ddb) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was a2c610f2) — DXF
    "05811955c37a9a2e0a014534417c2d0805c5ef10ab061062043d8b48d7ccbaf8",
    // RM9.535: no box round a doorway (was 6b538665) — PDF
    "b0fe51993f505998e1b619ca73babefcb9cf22dc5f0986620968be38c2ad3a61",
  ],
  [
    "inline:mono-ceiling-flat",
    // RM9.536: no line across a doorway; extents and view (was 5b59f182) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 94f9eda3) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 9bf733d2) — DXF
    "e8820a05adb3cd6f801c41e9dd5fea840e57ecdd92725563f5fe21624b1b583d",
    // RM9.535: no box round a doorway (was f0beabe7) — PDF
    "fd94f142b36f5004d541f47d484e631e21bd9a6d01a046b960f4c3cc2525055d",
  ],
  [
    "inline:constructed-section-degrees",
    // RM9.536: extents and view (was 193af530) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 51985d16) — DXF
    "afac1623c55655636e8af8791c7a592caf5e7a6bf56eee7cd52a07fcc09f2db1",
    "81b66262737b939ecb113d0a22403270a6c60be43faeb486dd8ef8b3be093941",
  ],
  [
    "inline:polygon-rise",
    // RM9.536: no line across a doorway; extents and view (was 2d2b98dd) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was ad85767a) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was dee512be) — DXF
    "eb3838036cf0693bf167f01a89aa41510de4451488d1b84c5739fa64c52c6cdf",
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
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 165fe98b) — DXF
    "ab507769068ba0e6ed603dca15d56cd54a2af9fc35563cf54f5dc00af197ad14",
    "00144f72a8b6623f076a62d05183676975e1bf19afb550c86cb33457aa3f041c",
  ],
  [
    "inline:slope-reassigned-after-roof",
    // RM9.536: no line across a doorway; extents and view (was 61247eab) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 018c1c56) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was c97c761c) — DXF
    "57b03341c365548f1e73714ff3b9272f917050871ba11992df38431b753a295e",
    // RM9.535: no box round a doorway (was bec2003b) — PDF
    "ce26eb0ca3ed823e8bd8e5519eeba89eaf34bdc7bed615cd200f7f379597593e",
  ],
  [
    "inline:slope-called-after-roof",
    // RM9.536: no line across a doorway; extents and view (was abc4a0ba) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 861c2bbd) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was e7989d1b) — DXF
    "6f4aaa6df208a2ffe9a60cb8a74b782f31f24d0eb03d16c99f75efaeae48c3f8",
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
    // RM9.641: remove window masks and preserve ARC angles (was 02c9fde4) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 87c19b78) — DXF
    "faea10bd72f91780ca05a4db96b256bda0a3e4331c244eba117e3f996ef80762",
    // RM9.535: no box round a doorway (was 32dfa0c1) — PDF
    "3bd554fcf96ad2d736e9456da55a0d6988e838bf9beeafd61197cfe38ea35c46",
  ],
  [
    "inline:collar-edge-snap",
    // RM9.536: extents and view (was 0d749388) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was fce0e2da) — DXF
    "6fbb13753f5ee446d6619e2c14cc266cf50d6160ac366c562b488be2658883a4",
    "c106d0ca44b95fd600c0d5393222e9bab2d7ab7d6c821964631ebb81d4ea4efe",
  ],
  [
    "inline:attic-before",
    // RM9.536: extents and view (was 193af530) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 51985d16) — DXF
    "afac1623c55655636e8af8791c7a592caf5e7a6bf56eee7cd52a07fcc09f2db1",
    "81b66262737b939ecb113d0a22403270a6c60be43faeb486dd8ef8b3be093941",
  ],
  [
    "inline:attic-flat-2000",
    // RM9.536: extents and view (was 193af530) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 51985d16) — DXF
    "afac1623c55655636e8af8791c7a592caf5e7a6bf56eee7cd52a07fcc09f2db1",
    "81b66262737b939ecb113d0a22403270a6c60be43faeb486dd8ef8b3be093941",
  ],
  [
    "inline:attic-partition-void",
    // RM9.536: extents and view (was 99393791) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 96ecbf60) — DXF
    "af72b36de53eabaa472b139d8972b86baf23b4145ad260f63e3f926ec9769143", // RM9.510: a free wall end stops on its last point (was b6b4b62e).
    "7dec04d89373ff8fb16bfd4c723181fda98c8d560d6e9d692205e9a47f04bc95", // RM9.510: a free wall end stops on its last point (was be0d8beb) — PDF
  ],
  [
    "inline:attic-partly-covered",
    // RM9.536: extents and view (was 2cb9b7c5) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 86549bf6) — DXF
    "29662e7fa106bc5a42d935a9f5d66533750f958a2e9f52e2622a1023f33b4602",
    "518eea28dcba3592b4a99799afb0e6b84eb4ffaf05b67d9f9323bc9fbe464bfe",
  ],
  [
    "inline:woflv-no-use",
    // RM9.536: no line across a doorway; extents and view (was a1aae370) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 4e05997a) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 2f23351d) — DXF
    "2e55d9f3a4c7e71e1e76fff3c9a4e07afe593e7d7e685d6b431a9f11005adfe0",
    // RM9.535: no box round a doorway (was e13c6be0) — PDF
    "2c82cd625b6e1552618d2ba8dda5999c09088d0486dec845e28a316cae560c3e",
  ],
  [
    "inline:woflv-storage",
    // RM9.536: no line across a doorway; extents and view (was b8acfde6) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was d2fff950) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 84cd29ea) — DXF
    "5e52e6d9743f68bb59b4a69af6234cf267a2a4382d3c6aa0e174d9874cd6d600",
    // RM9.535: no box round a doorway (was 3688902c) — PDF
    "4a64364bea67050ad364dacf6b13b4688b3a537a17fc724ce593a1f103faf7c6",
  ],
  [
    "inline:woflv-terrace",
    // RM9.536: no line across a doorway; extents and view (was edf20163) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 4a08c1fc) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was f2525154) — DXF
    "4150d52a7fd4e05ecb6897dfaa9ab13ed572a9e4340d73edc5578137e482c240",
    // RM9.535: no box round a doorway (was 44163b82) — PDF
    "bb5f945d8a61541a056e0d7b8ac915d673c2d8bfb95bff5b996a4b63d2dbc884",
  ],
  [
    "inline:woflv-stair",
    // RM9.536: no line across a doorway; extents and view (was af67df8b) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was fa2b3bcf) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 68c24397) — DXF
    "377c13bdb4cef2f49a8765e69a78e1b2a81bfe419903274dd8f7adc28b7f9429",
    // RM9.535: no box round a doorway (was 4260b041) — PDF
    "ca18df384ebe3d6c7304e2fc79749066eeaa98e51c9ad15961252e18a0fff9be",
  ],
  [
    "inline:woflv-column",
    // RM9.536: no line across a doorway; extents and view (was 73c8af95) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was a2b490c5) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was a1f1248e) — DXF
    "e31722f569ca6574420eb57e13c6468976b4cf302157a9e4b591f1ac0e0220fe",
    // RM9.535: no box round a doorway (was 5b5fec4e) — PDF
    "7c8f358145b0519f243cf7eea40aa10702160ca246516a13e2bc3cb57b59596f",
  ],
  [
    "inline:woflv-fireplace",
    // RM9.536: no line across a doorway; extents and view (was 075467e8) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 0133dd7f) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 8b1c635a) — DXF
    "615956098abbdb351f4c2073d4df256ba31eaa2c9ff4608be04c048b1ff0cf98",
    // RM9.535: no box round a doorway (was c398a38b) — PDF
    "493a68095e80b2b05022b1f35ef01fa65320b099dec82feb5d91a1baccdca96a",
  ],
  [
    "inline:woflv-raised",
    // RM9.536: no line across a doorway; extents and view (was b8acfde6) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was d2fff950) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 84cd29ea) — DXF
    "5e52e6d9743f68bb59b4a69af6234cf267a2a4382d3c6aa0e174d9874cd6d600",
    // RM9.535: no box round a doorway (was 3688902c) — PDF
    "4a64364bea67050ad364dacf6b13b4688b3a537a17fc724ce593a1f103faf7c6",
  ],
  [
    "inline:woflv-attic-before",
    // RM9.536: extents and view (was 563998d9) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 191cb9a8) — DXF
    "f5636d607011a19f511567c3c26c42f17604b135cc435c33da7eb402e607f663",
    "3ee4a6eb27fb221691400f0454b26254aec25baea08d401e487e5927806d3210",
  ],
  [
    "inline:woflv-attic-after",
    // RM9.536: extents and view (was 563998d9) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 191cb9a8) — DXF
    "f5636d607011a19f511567c3c26c42f17604b135cc435c33da7eb402e607f663",
    "3ee4a6eb27fb221691400f0454b26254aec25baea08d401e487e5927806d3210",
  ],
  [
    "inline:woflv-partition",
    // RM9.536: extents and view (was ee251def) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was e2f05a36) — DXF
    "f4ff412de12a9629a53f42d8fa1a18ee16baab76e3b341c6abaf946f678ee605",
    "a518f03b76c8fe09a8d0e5bdb9932523421a612dfc6003d8265f064371f88b6d",
  ],
  [
    "inline:woflv-partly-covered",
    // RM9.536: extents and view (was e753dc6b) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was edfb3743) — DXF
    "ab7c2164852904241174a03030fe4f3acb205e4068251fc54f39a64c39ad0584",
    "09eb2100b9d051a74d05f5ccb0d3ca65ed47b47fbed619317f27e5f6fd08a85c",
  ],
  [
    "inline:woflv-round-room",
    // RM9.536: extents and view (was be5b59d9) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 7d04d759) — DXF
    "a631db4747aa4b1d85f63f07d2f12b039f3806610cab7ed119ed458149d5f4e0",
    "ac5627b0b93e9312d967c1a9e8ec72b046d850732b1880fea68b47b870e4d44d",
  ],
  [
    "inline:woflv-overlap",
    // RM9.536: no line across a doorway; extents and view (was 6e771169) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 95514bfe) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was da5a2345) — DXF
    "3c53b6e7741d58185d66dc2647acf7bad1f56f0bbeab2636290391d1740c5ffd",
    // RM9.535: no box round a doorway (was 75a1b108) — PDF
    "2a22ea3208fe9c90053d438cc802d4220a0e577363e394110c1a4e4d808e69e6",
  ],
  [
    "inline:woflv-lift",
    // RM9.536: no line across a doorway; extents and view (was 2dfbcaa1) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was be0082bc) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was a551e659) — DXF
    "0a4644cf7be8fb012bc5974c257de4b1c1ce80182cda1ad9a9bf695574bd7b20",
    // RM9.535: no box round a doorway (was 4a73cfdf) — PDF
    "64473395bc556e81bc26c1e894b557ad14403341e1364a7a6d0038df790ce1ec",
  ],
  [
    "inline:woflv-escalator",
    // RM9.536: no line across a doorway; extents and view (was 9f70f19c) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 6c103313) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 20346c84) — DXF
    "72aad1a8987a5473ddad7bef8c670864c7baf33c74de465ba972115dd06d8a9f",
    // RM9.535: no box round a doorway (was 7a4503d6) — PDF
    "501305ec1535af9d535c16b8f0aa98cd4f0649c62b39dcf422c1870027cbbcb7",
  ],
  [
    "inline:woflv-sliver",
    // RM9.536: no line across a doorway; extents and view (was 06772c60) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 7772c30d) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was c0470416) — DXF
    "1302346a85b8c1288207fa2c75e8db60834ef9d87242257727f7b8711796213d",
    // RM9.535: no box round a doorway (was cca731ea) — PDF
    "64779c88d2a0f8783f4d44d8fa48be09cb987ec8cf46cfc63ead6ef0f66d63c5",
  ],
  [
    "inline:woflv-l-stair",
    // RM9.536: extents and view (was 1af62f10) — DXF
    // RM9.667: round deducted stamps once (was 960e4a49).
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 79a526d7) — DXF
    "00577a978bcf8dec8c0fa9602837d62403005b62340e8481a4f2efb298e8f910",
    // RM9.667: round deducted stamps once (was 4e448a20).
    "35bf7acad4d09921fdd3df4fe5600edbf759f30ca0ce2f7795cd7a4021fcb1a4",
  ],
  [
    "inline:woflv-column-in-wall",
    // RM9.536: extents and view (was 3a58978f) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was c2af4e96) — DXF
    "e6c6548c68933b8f42653f1b8770b2b5bdbf089810c10ee5583b9df841ec0564",
    "789139ddb9b0e5c5b736a910b04f9401f539079169c168a6fe3e28cf533ed348",
  ],
  [
    "inline:woflv-column-in-partition",
    // RM9.536: extents and view (was 032eca92) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was f253612e) — DXF
    "6b388f1cf2c96f0c367932b882f34ebf19d29809ddb7b021e13754d568ec66b5",
    "0e817a520a740a26805b4fabf50bc2237169aeba6b9e9159c12e537333d1c7ca",
  ],
  [
    "inline:woflv-stair-in-partition",
    // RM9.536: extents and view (was 40805017) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 1b56ca0b) — DXF
    "b3151643a54e8f818364337cf9fafac2f3774ef38ee4c1fb1145e8e7ebc4e99a",
    "774ed4643f076c6e6454d7767719f3b3f7fd8f0d24329e05db709c0bc6bd97cd",
  ],
  [
    "inline:woflv-column-on-floor",
    // RM9.536: extents and view (was 06cb9c66) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 5d83d693) — DXF
    "681564a07370c7d3a0b02483a83b9f910b79740a24f7ea5e5c3c167be5957d63",
    "5c65d5b212cc6d4ff4e82665005ea8181cd15c64306981ec590b612f1a4952e4",
  ],
  [
    "inline:woflv-pile-400",
    // RM9.536: extents and view (was 306de29a) — DXF
    // RM9.651: DXF stamps at 9.15 and 9.45 m² (was ffcdcdcc).
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 2623bc99) — DXF
    "9a6fab442af7bcee4939c1a355defe56c09d2c3516c8f75d7e007560b8e5defb",
    // RM9.651: PDF stamps at 9.15 and 9.45 m² (was 3684fef3).
    "4a8c06168513c3864d2820a0407d281fdc398ef59818da368eab025042add18a",
  ],
  [
    "inline:woflv-pile-720",
    // RM9.536: extents and view (was 090c967d) — DXF
    // RM9.651: DXF stamps at 9.15 and 9.45 m², plus 10.65 and 10.95 m² (was a3db29b5).
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 806457c7) — DXF
    "2059894d9fda9c51c09283418a57e35cf8f9f1534e5ed5362bcf99cde258913a",
    // RM9.651: PDF stamps at 9.15 and 9.45 m², plus 10.65 and 10.95 m² (was aaf096d4).
    "4984fada1b9520ccf144cfd0e1951b0e467135184b13663a7e32c17a6fbc4c02",
  ],
  [
    "inline:woflv-turning-stair-roof",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 63546cc2). RM9.536: no line across a doorway; extents and view (was 680f5ac4) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 0d8f4139) — DXF
    // RM9.641: live automatic wall thickness (was 1d2e83b6) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was d6afe65a) — DXF
    "a4fcb362e994645e066801c89fb7d0473867a992de4e4a9d81b916977ffcec92",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was d72f4e7e). RM9.535: no box round a doorway, page at most 14,400 pt (was 80ce9315) — PDF
    "84cc0e25423c9fee415ce6399217cd885f865f7b5fe09e0d38c6f79899661bf2",
  ],
];

const ROWS = new Map(woflvLawRows(ROOT).map((r) => [r.name, r]));
const worldOf = (name: string) => {
  const dir = ROWS.get(name)!.dir;
  return dir ? makeNodeWorld(dir) : undefined;
};

/**
 * Every row's PDF pages without their compression (`pdfContent`), in table order: one digest for all, so a row
 * above that moves for its content moves this one too. Measured on the tree whose rows are above (RM9.384).
 */
// RM9.630: parallel jambs on curved doorways (was 5c9d0348).
// RM9.347: both bedroom windows moved (was 5c9d0348).
// RM9.651: PDF content for the transit-hall totals and both piles' stamps (was ea42023a).
// RM9.667: round deducted stamps once (was b1128a1c).
const PDF_CONTENT = "1a0de90eb505ed161d9feafddfb073fcd0143a4599adc23abc6ac3b8b5df33f8"; // RM9.621: the wall-thickness figures leave the floor for one line of words (was 380817ef). RM9.609: hexagon-pavilion's east and west partitions run into the drum (was e0b5cc80). RM9.510: a free wall end stops on its last point (was 5be12b85). RM9.542: classroom-block alone (was c09a6b3c)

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
      const rows: ByteRow[] = [];
      const content: string[] = [];
      const read = async (scene: Scene) => {
        const pdf = await toPdf(scene);
        content.push(sha256(pdfContent(pdf)));
        return pdf;
      };
      for (const [name, , digest] of BASELINE) {
        const measured = await pdfDigest({ compile, toDxf, toPdf: read }, ROWS.get(name)!.src, worldOf(name));
        rows.push([name, digest, measured]);
      }
      // The row digests cover compressed bytes, so they hold where Node's zlib is the one they were taken with
      // (always in CI). The content under the compression is held on every Node.
      if (PINNED_ZLIB) expectByteRows(rows);
      expect(sha256(content.join("\n")), "a PDF's content moved: CI's run of this test names the row").toBe(
        PDF_CONTENT,
      );
    },
    120_000,
  );
});
