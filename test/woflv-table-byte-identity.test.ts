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
    "4fdbd15807d43d189820a8f82825c119bd2bc890c4e8bdf09ac8aad84aa9107e",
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
    "fb1d2c577058f664335040806a2325c6ee7c4f06c3a205915d7dd22a6465040e",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 8de962ad). RM9.535: no box round a doorway, dashed line types, page at most 14,400 pt (was 407c70af) — PDF
    // RM9.630: parallel jambs on curved doorways (was 50374c89).
    "794921fb00da67bedf7986d2c54d556d1f9b897633a695d08b02cf3e39d0e3aa",
  ],
  [
    "examples/attached.arch",
    // RM9.536: no line across a doorway; extents and view (was 856a7a69) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 70514fb7) — DXF
    "a90cbf6fae0eec9f5fd3ee12786db56b37b4c6e75ed5f78d84875529fffe4dfb",
    // RM9.535: no box round a doorway (was 6c55b829) — PDF
    "67dc5a021135bca90aa0b0068867c2285c9747256d3c5aeca8667150f0e2da0d",
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was 42cc0795)
  [
    "examples/bungalow.arch",
    // RM9.299: fridge redrawn (was 0bb34a44) — DXF
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was a4258db3). RM9.536: no line across a doorway; extents and view (was f79a98bc) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 34b2eb12) — DXF
    "1f8dec7513c8a167ccb4d321e2ed770340e7c17b67aa0838faa778ff9953dbd3",
    // RM9.299: fridge redrawn (was 3ace0f04) — PDF
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 82e34066). RM9.535: no box round a doorway, page at most 14,400 pt (was 4c668b99) — PDF
    "570674ec585969bd0ffae6b6bc68eedaf7a8ed477f42dcca3f7eab635397f163",
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was 6db17038)
  [
    "examples/classroom-block.arch",
    // RM9.536: no line across a doorway; extents and view (was 3f4240d6) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 1072b310) — DXF
    "a1eca81827a6e906093d8f616f65e67251e566c44b2e189fe8854e98ef05496d", // RM9.621: the wall-thickness figures leave the floor for one line of words (was 677bee6f). RM9.510: a free wall end stops on its last point (was 68631ad3). RM9.542: classroom-block's first pupil pan stands 25 mm along its wall (was 711a467c)
    // RM9.535: no box round a doorway, page at most 14,400 pt (was d14627e5) — PDF
    "74de1752e50b67b44c84f487117a4fcc8e4e8c8cf80211444463e22656ae0941", // RM9.621: the wall-thickness figures leave the floor for one line of words (was bde7296a). RM9.510: a free wall end stops on its last point (was 41d644f0) — PDF. RM9.542: its first pupil pan stands 25 mm along its wall (was d0171c4a) — PDF
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was de258ee2)
  [
    "examples/clinic.arch",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 59d01525). RM9.536: no line across a doorway; extents and view (was bb0307e8) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was b7387811) — DXF
    // RM9.667: round deducted stamps once (was bc9842c9).
    "b045b34e9a424091a551ac06d3935f68691f558a0f44b43e0b5555a69a8e7dec",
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
    "8d98b16d879358055038bf79fe6749b452f945a93df9a4dc09559add7f7aaf17",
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
    "726282be99019e10850e92754ff8551e57ca09d7445b4f7843bae3425d4d8858",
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
    "78ec34d212bbb791e8360efb7245ae1fddf22f43a2ecf83576c79e35974bf22b",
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
    "858905bb8c9c509357b361eaeaaf5564d39601bec986e792363202727ad54bc9",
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
    "b8e15435fdf2c6b56178378ade6b263aee302d0b28eb8d215358b279a3cad51b",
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
    "2f455186c4c4cb7ade760740e4ea4252f653ba12d28425fa902847c137383655", // RM1.5b: a printed negative half rounds away from zero (was 2baf785d)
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
    "cbf0a257c20403ad1822fdab1b0ccbb4fff065f78e40f7fa389c380f0d57f9f5", // RM9.621: the wall-thickness figures leave the floor for one line of words (was 191f627b). RM9.438: example source edited (was 59f7f50c)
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
    "a146d4631778a2f6f056491b75161ea030ab8c99c38ee0780c3bcf74f08a16d7", // RM9.609: hexagon-pavilion's east and west partitions run into the drum (was 5329f641). RM9.510: a free wall end stops on its last point (was 9f4aa5a8). RM9.367: remove duplicate φ6000 (was 114a888c)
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
    "cfbaf2e6cc64a9fd76aa70dc03deb911e08e30a7001552059ec8b2f0637700d9",
    // RM9.299: dishwasher, dryer, fridge redrawn (was 78b27ced) — PDF
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was db05432c). RM9.535: no box round a doorway, dashed line types, page at most 14,400 pt (was de2f9466) — PDF
    "f99436e79b1dc4e2f9990ebe0863269453adf28c11b2da2b53959752a54fe304",
  ],
  [
    "examples/imports.arch",
    // RM9.536: no line across a doorway; extents and view (was e37d05c4) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 185b3c42) — DXF
    "e41a61f41b95397125a801f73ae8a127ab301c568f13b0e80f4f99fa62e952db",
    // RM9.535: no box round a doorway (was 429f10b7) — PDF
    "15372cf4b530b15369ad191797559963b49ef1c4c787de4286804ff680f187c8",
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was 130c8716)
  [
    "examples/knob-flat.arch",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 3bc5c9cd). RM9.536: no line across a doorway; extents and view (was 6e320719) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 4ce3a95d) — DXF
    // RM9.347: knob-flat bedroom window moved to the right wall (was 4ce3a95d).
    "4dc376755ecb53d6f88fdf3a95bf6696c9daab5f0e7c6fd4cd7a7fbaf551aa09",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 5fdee424). RM9.535: no box round a doorway (was f2e23293) — PDF
    // RM9.347: knob-flat bedroom window moved to the right wall (was 41f1b45f).
    "5c943bdb2cd70f859700cfd5bf68a66261999a940aa073c358767cc2e424c080",
  ],
  [
    "examples/laneway-house.arch",
    // RM9.299: fridge redrawn (was 4f1ee650) — DXF
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was e54d9b53). RM9.536: no line across a doorway; extents and view (was 2b51d133) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 4afb26d3) — DXF
    "d9d3d56e4455e7a70414d776254b1614340a3b640465589f957dc22e989337c4",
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
    "c11961e31529c68f459d18a117dfaffaaffea3076de7d1876582e5cf18dd5728", // RM9.621: the wall-thickness figures leave the floor for one line of words (was 87ef0458). RM9.367: remove duplicate R8000 and φ16000 (was 90a868c8)
    // RM9.299: fridge redrawn (was 3e3cf9ab) — PDF
    // RM9.535: no box round a doorway, dashed line types, page at most 14,400 pt (was b420e738) — PDF
    // RM9.630: parallel jambs on curved doorways (was 17e9b954).
    "ca8f38d79b83413a1579c4d1a10e264885c9a05bf44c52192e1ee3d5a354b60e", // RM9.621: the wall-thickness figures leave the floor for one line of words (was d9b01361). RM9.367: remove duplicate R8000 and φ16000 (was 3448b3c5)
  ],
  [
    "examples/materials.arch",
    // RM9.536: no line across a doorway; extents and view (was dc163494) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 23b36765) — DXF
    "8dbfc2c4af3dee5e581cdb3ed61f3099ec089c6482cd6e9e83e3a00729b680e7", // RM9.621: the wall-thickness figures leave the floor for one line of words (was f5b1092e). RM9.424: the corner of two walls is mitred (was bbe38da7)
    // RM9.535: no box round a doorway, page at most 14,400 pt (was 86d35b75) — PDF
    "21f49422ac0d83903b793f9cc0ae37efb0ab4d033aa9b20a99a27d8312559a20", // RM9.621: the wall-thickness figures leave the floor for one line of words (was 84f8f9e3). RM9.424: the corner of two walls is mitred (was 52b38313)
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was 25c88a53)
  [
    "examples/museum-wing.arch",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was ee6babc7). RM9.536: no line across a doorway; extents and view (was dc855079) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 301184bc) — DXF
    "ce301b5358b2d3935fc62f4298f7b2eef73d9f5a372b0de839df280e261b8c19",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was eee55566). RM9.535: no box round a doorway, page at most 14,400 pt (was c6f479fe) — PDF
    "ed19303d07a600c7a97251b537ab0d32ae8c29a9cd7ca0790312fe2c84b6cb5a",
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was 1d60cb2c)
  [
    "examples/museum-wings.arch",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was a319a0cc). RM9.536: no line across a doorway; extents and view (was 1d234ef9) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 01e0d34d) — DXF
    "ce0225ed7ee313200990c034d3dfb79ccd465d6b4af70cbed9526ced2d281950",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 5c193b79). RM9.535: no box round a doorway, dashed line types, page at most 14,400 pt (was 1fabfde5) — PDF
    "19bd5a14f2caec1d5b15037b0dbab4eacd756e32d62ab25e21fd76b0d0a0680e",
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was 0406c541)
  [
    "examples/museum.arch",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 5360b7f0). RM9.536: no line across a doorway; extents and view (was cd1321f0) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was af7a8a15) — DXF
    "728163e7cb6f588ce3ab965a9f934698f21730ee4afc05909667d3faf0690e86",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was d3a71c64). RM9.535: no box round a doorway, page at most 14,400 pt (was 81bbf59d) — PDF
    "95a7db6bacb163a7e04f8d84d7e777b22b9b8d28823d1dcdd04cec0a059c897b",
  ],
  [
    "examples/one-room.arch",
    // RM9.536: no line across a doorway; extents and view (was a266f59d) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 37f02ae8) — DXF
    "4e083ca7c55d03f722b47fc8ccfd8942406fd3836038fade5968d4dc6c609a45",
    // RM9.535: no box round a doorway (was 457ef21b) — PDF
    "6a2197744e30bf09f810a45c910c2e6591a7ffeac70e6bb36cc1e441d2d2e917",
  ],
  [
    "examples/parametric.arch",
    // RM9.536: no line across a doorway; extents and view (was b85b0384) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was a34efd49) — DXF
    "31148033fc0e707a7c0945e983c818a2b32a6338ab392b58c3cc1cba878a3bc3",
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
    "d071b48143c4eeb3093b69d633325e0bd26b1e362d2961cc25fa3bf704ad4ec0",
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
    "af4aa4fbfc4babb51238e77d58ff8310b6996e620ff48e984b257bf9c5e0986c",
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
    "ef382dc7f84bc1577c4f4dad5493e9bb75ec87a0977b5458c0dd799383f34291",
    // RM9.299: fridge redrawn (was aedd1418) — PDF
    // RM9.535: no box round a doorway, dashed line types, page at most 14,400 pt (was e8cf7d1f) — PDF
    "3e0798cca5758b657a753f6e1de0d22a40551b754ca9d02846d24a4bea522ba4",
  ],
  [
    "examples/sheet-notes.arch",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 0170e0ba). RM9.536: no line across a doorway; extents and view (was 4369e301) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 5dcc0d0c) — DXF
    "e345d09a14b6a68f4bcffb4a0c75c91814db6c5a2e9aa5e4d36f6524e3156bf4",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 024cc64a). RM9.535: no box round a doorway, page at most 14,400 pt (was b783c5ae) — PDF
    "e8e6b236631b1e41be478caf044926a9667cad4aa581fe7d11037e918a65d391",
  ],
  [
    "examples/split-level-house.arch",
    // added with the example (#2693) — DXF
    "2ff362183b01e18e0077d56ee7f7441f34947d6e6cfa93b5d9aef2a91c838b39",
    // change-of-level line left the plan (#2693; was 847b66b0) — PDF
    "30bb486bf4349129f7ad80efb19d6b32aa5683328d278bdb1eeb7ef23cb019cb",
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was 7286de06)
  [
    "examples/studio.arch",
    // RM9.299: fridge redrawn (was f86d0c3f) — DXF
    // RM9.536: no line across a doorway; extents and view (was d65e6bc4) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 310d5ad9) — DXF
    "85e82b45ede0f7a9e5db0121e35d4e778e33f57ceec2eec92be3586d23f0d175",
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
    "5af73b28406691d5d5f181e16987f0cd5f3b93b219f00ee5d354780fee0dda69",
    // RM9.299: fridge redrawn (was 379e78b4) — PDF
    // RM9.535: no box round a doorway, page at most 14,400 pt (was 6f830389) — PDF
    // RM9.667: round deducted stamps once (was 298889d8).
    "f3db511d79726b033d4cf14279ef014e44b59db4d030d45a2594a062b88ed222",
  ],
  [
    "examples/themed.arch",
    // RM9.536: no line across a doorway; extents and view (was 9e4d8403) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was cdb97cdd) — DXF
    "5cb692f208be224f4abad9f1dd6bae549d71c15ee37a0db0765745099178d509",
    // RM9.535: no box round a doorway (was a6e100d8) — PDF
    "f4a5d85a5cbc518bae5220b09ae7c8163c537f5e9ff8b2081ec7b42e830f90c8",
  ],
  [
    "examples/tiny-house.arch",
    // RM9.299: fridge redrawn (was b525afbb) — DXF
    // RM9.536: no line across a doorway; extents and view (was 5bcc0055) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 1d050fb8) — DXF
    "c38b30d44bf62283a54e44ab6469872c4dd9467827e6856bd2e97af4d176110b", // RM9.438: example source edited (was b64afb0e)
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
    "790e0853b5801899c711b358c27121193b93529783fe960774cd61fe4aaba6b0",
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
    "4a76abff6510bd8ff30d45da80447e7719cdaac55003bf1a7ddf8bd18da52a32",
    // RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was 8dc72a9a). RM9.535: no box round a doorway, dashed line types, page at most 14,400 pt (was 772616a7) — PDF
    // RM9.651: PDF schedule, 65.475 m² prints as 65.48 and adds 0.01 to both sums (was 4dc4a45d).
    "c60c3be3a0f9ccd73f55210ed8d73c33b566ac054d865330cda4d0951bc86736",
  ],
  [
    "examples/turning-stair.arch",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 63546cc2). RM9.536: no line across a doorway; extents and view (was 680f5ac4) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 0d8f4139) — DXF
    // RM9.641: live automatic wall thickness (was 1d2e83b6) — DXF
    "d6afe65aa7439f7ec5c7b4ff2ded6f25cdab74afdf908f540a6f830b4d253705",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was d72f4e7e). RM9.535: no box round a doorway, page at most 14,400 pt (was 80ce9315) — PDF
    "84cc0e25423c9fee415ce6399217cd885f865f7b5fe09e0d38c6f79899661bf2",
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was 8f59ae9a)
  [
    "examples/two-bed.arch",
    // RM9.299: fridge redrawn (was e5aa6504) — DXF
    // RM9.536: no line across a doorway; extents and view (was 22963798) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 497112cb) — DXF
    "c37a10c0a04be21a7223fb4e633102ff4e30d0f4de5fa8333eac07b0c0475f01",
    // RM9.299: fridge redrawn (was 4f98c16b) — PDF
    // RM9.535: no box round a doorway, page at most 14,400 pt (was ac48f795) — PDF
    "d7dbe460b4f2c7ef360f61c774adedb36f2c19ad42e1de31d3b9edb971281a72",
  ],
  [
    "examples/two-storey.arch",
    // RM9.299: fridge redrawn (was f63da5fe) — DXF
    // RM9.536: no line across a doorway; extents and view (was fddd7b21) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 9dd2f8af) — DXF
    "6d7f63a5d58040fd8e50e813eac8d52faf1d7393f849252fcace3ecc18e829d8", // RM9.621: the wall-thickness figures leave the floor for one line of words (was 44071e0b). RM9.438: example source edited (was 5eb468fd)
    // RM9.299: fridge redrawn (was b3ec0d78) — PDF
    // RM9.535: no box round a doorway, page at most 14,400 pt (was 54e86b1f) — PDF
    "f512f14dd8e705b5538c3c457ecfcf299b9be01eb009790be6a35031a72e1b92", // RM9.621: the wall-thickness figures leave the floor for one line of words (was fecf0692). RM9.438: example source edited (was 0eec74a0)
  ],
  [
    "test/fixtures/roof-planes/entry-canopy.arch",
    // RM9.536: no line across a doorway; extents and view (was eaf6a490) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 8ac2d1e7) — DXF
    "4a65b9ddf70db8edb3d7e20e275b8b3fa8d35d1d4a13167ecde63928b7213e3e",
    // RM9.535: no box round a doorway (was 9d1431fb) — PDF
    "f76b8930a3b15fb19e9c753955fb1f15e4f773b8b61d3f61a47dae190fb2e6c9",
  ],
  [
    "test/fixtures/roof-planes/gable-room.arch",
    // RM9.536: no line across a doorway; extents and view (was b8acfde6) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was d2fff950) — DXF
    "84cd29ea0da23fdc73e8b2a458e5b5488ade48c1bd2d432f0c0d9c0886125a47",
    // RM9.535: no box round a doorway (was 3688902c) — PDF
    "4a64364bea67050ad364dacf6b13b4688b3a537a17fc724ce593a1f103faf7c6",
  ],
  [
    "test/fixtures/roof-planes/measured-living-room.arch", // RM9.210
    // RM9.536: no line across a doorway; extents and view (was dad4a40b) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 297f6b98) — DXF
    "7232ae3627097f2339492ee2e5a135c267071d38c587950a8e44d3f73018ac7b",
    // RM9.535: no box round a doorway (was 37aa7f22) — PDF
    "8f34563da07809dbc7c7599f8db6c4eaff0bc06e094cc49dc2569509b0646601",
  ],
  [
    "inline:gable-ceiling",
    // RM9.536: no line across a doorway; extents and view (was 1b6f4727) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 05cb3ddb) — DXF
    "a2c610f2736d19be706f998ae0f1dbd9a0138b6f0a05ec3d344aa9cc6c57c1ae",
    // RM9.535: no box round a doorway (was 6b538665) — PDF
    "b0fe51993f505998e1b619ca73babefcb9cf22dc5f0986620968be38c2ad3a61",
  ],
  [
    "inline:gable-ceiling-flat",
    // RM9.536: no line across a doorway; extents and view (was 1b6f4727) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 05cb3ddb) — DXF
    "a2c610f2736d19be706f998ae0f1dbd9a0138b6f0a05ec3d344aa9cc6c57c1ae",
    // RM9.535: no box round a doorway (was 6b538665) — PDF
    "b0fe51993f505998e1b619ca73babefcb9cf22dc5f0986620968be38c2ad3a61",
  ],
  [
    "inline:mono-ceiling-flat",
    // RM9.536: no line across a doorway; extents and view (was 5b59f182) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 94f9eda3) — DXF
    "9bf733d2c4e9fa79c136a2f49bcd53ee0d9177fea22142256d1f2b098a1e7a7d",
    // RM9.535: no box round a doorway (was f0beabe7) — PDF
    "fd94f142b36f5004d541f47d484e631e21bd9a6d01a046b960f4c3cc2525055d",
  ],
  [
    "inline:constructed-section-degrees",
    // RM9.536: extents and view (was 193af530) — DXF
    "51985d16f671a6e00ae5ba482a371b512f8cd22e5f19881f8cdfb1d1753747b9",
    "81b66262737b939ecb113d0a22403270a6c60be43faeb486dd8ef8b3be093941",
  ],
  [
    "inline:polygon-rise",
    // RM9.536: no line across a doorway; extents and view (was 2d2b98dd) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was ad85767a) — DXF
    "dee512bea7647b26a207ae49e86ff4533c0968a7534df125c523150d08836dd0",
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
    "165fe98bb6988ceb93313dd3e3dfa952665e5eed5d4e64cbf5daaece3fff3aef",
    "00144f72a8b6623f076a62d05183676975e1bf19afb550c86cb33457aa3f041c",
  ],
  [
    "inline:slope-reassigned-after-roof",
    // RM9.536: no line across a doorway; extents and view (was 61247eab) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 018c1c56) — DXF
    "c97c761cee3668914da473718a452f307cc325de532a40526aa4d2d619d3beda",
    // RM9.535: no box round a doorway (was bec2003b) — PDF
    "ce26eb0ca3ed823e8bd8e5519eeba89eaf34bdc7bed615cd200f7f379597593e",
  ],
  [
    "inline:slope-called-after-roof",
    // RM9.536: no line across a doorway; extents and view (was abc4a0ba) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 861c2bbd) — DXF
    "e7989d1b041219aad451d9dd689954b249a7ded2645ca97c04595e2dd6cda429",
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
    "87c19b78af58a93c066aff24d1522aba0f54bfc63cbb0579023a25c558565e5a",
    // RM9.535: no box round a doorway (was 32dfa0c1) — PDF
    "3bd554fcf96ad2d736e9456da55a0d6988e838bf9beeafd61197cfe38ea35c46",
  ],
  [
    "inline:collar-edge-snap",
    // RM9.536: extents and view (was 0d749388) — DXF
    "fce0e2da07170cda97be48efe88e841d115c25e2611be943fa86de65573e28c5",
    "c106d0ca44b95fd600c0d5393222e9bab2d7ab7d6c821964631ebb81d4ea4efe",
  ],
  [
    "inline:attic-before",
    // RM9.536: extents and view (was 193af530) — DXF
    "51985d16f671a6e00ae5ba482a371b512f8cd22e5f19881f8cdfb1d1753747b9",
    "81b66262737b939ecb113d0a22403270a6c60be43faeb486dd8ef8b3be093941",
  ],
  [
    "inline:attic-flat-2000",
    // RM9.536: extents and view (was 193af530) — DXF
    "51985d16f671a6e00ae5ba482a371b512f8cd22e5f19881f8cdfb1d1753747b9",
    "81b66262737b939ecb113d0a22403270a6c60be43faeb486dd8ef8b3be093941",
  ],
  [
    "inline:attic-partition-void",
    // RM9.536: extents and view (was 99393791) — DXF
    "96ecbf60298b45b8bfb0ffcb40598ec043cffc793c918a309a1326d768978bb0", // RM9.510: a free wall end stops on its last point (was b6b4b62e).
    "7dec04d89373ff8fb16bfd4c723181fda98c8d560d6e9d692205e9a47f04bc95", // RM9.510: a free wall end stops on its last point (was be0d8beb) — PDF
  ],
  [
    "inline:attic-partly-covered",
    // RM9.536: extents and view (was 2cb9b7c5) — DXF
    "86549bf673d52f429bc3b0b4078e6770e800233292af77b1c47dbc765dacc584",
    "518eea28dcba3592b4a99799afb0e6b84eb4ffaf05b67d9f9323bc9fbe464bfe",
  ],
  [
    "inline:woflv-no-use",
    // RM9.536: no line across a doorway; extents and view (was a1aae370) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 4e05997a) — DXF
    "2f23351d7ec931ecd63f2657f887cb1f8a070a9ff8c70afada89b7dd0d756076",
    // RM9.535: no box round a doorway (was e13c6be0) — PDF
    "2c82cd625b6e1552618d2ba8dda5999c09088d0486dec845e28a316cae560c3e",
  ],
  [
    "inline:woflv-storage",
    // RM9.536: no line across a doorway; extents and view (was b8acfde6) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was d2fff950) — DXF
    "84cd29ea0da23fdc73e8b2a458e5b5488ade48c1bd2d432f0c0d9c0886125a47",
    // RM9.535: no box round a doorway (was 3688902c) — PDF
    "4a64364bea67050ad364dacf6b13b4688b3a537a17fc724ce593a1f103faf7c6",
  ],
  [
    "inline:woflv-terrace",
    // RM9.536: no line across a doorway; extents and view (was edf20163) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 4a08c1fc) — DXF
    "f25251542cb70ee338e34330790eb7d334483d792f7ca2dded9a7e897e2231e1",
    // RM9.535: no box round a doorway (was 44163b82) — PDF
    "bb5f945d8a61541a056e0d7b8ac915d673c2d8bfb95bff5b996a4b63d2dbc884",
  ],
  [
    "inline:woflv-stair",
    // RM9.536: no line across a doorway; extents and view (was af67df8b) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was fa2b3bcf) — DXF
    "68c24397c9201e1f421e8cde427e50d11a44727ea5bc153727c03d73c5808658",
    // RM9.535: no box round a doorway (was 4260b041) — PDF
    "ca18df384ebe3d6c7304e2fc79749066eeaa98e51c9ad15961252e18a0fff9be",
  ],
  [
    "inline:woflv-column",
    // RM9.536: no line across a doorway; extents and view (was 73c8af95) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was a2b490c5) — DXF
    "a1f1248ead52744e0258baf3226487c9beac03f59846baa165ce1ae19d5b58b3",
    // RM9.535: no box round a doorway (was 5b5fec4e) — PDF
    "7c8f358145b0519f243cf7eea40aa10702160ca246516a13e2bc3cb57b59596f",
  ],
  [
    "inline:woflv-fireplace",
    // RM9.536: no line across a doorway; extents and view (was 075467e8) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 0133dd7f) — DXF
    "8b1c635a5d474fbcb1a450e2f04f4554fa553e0bf8bc6f4f27ca4f1942515ef7",
    // RM9.535: no box round a doorway (was c398a38b) — PDF
    "493a68095e80b2b05022b1f35ef01fa65320b099dec82feb5d91a1baccdca96a",
  ],
  [
    "inline:woflv-raised",
    // RM9.536: no line across a doorway; extents and view (was b8acfde6) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was d2fff950) — DXF
    "84cd29ea0da23fdc73e8b2a458e5b5488ade48c1bd2d432f0c0d9c0886125a47",
    // RM9.535: no box round a doorway (was 3688902c) — PDF
    "4a64364bea67050ad364dacf6b13b4688b3a537a17fc724ce593a1f103faf7c6",
  ],
  [
    "inline:woflv-attic-before",
    // RM9.536: extents and view (was 563998d9) — DXF
    "191cb9a836a78fced79c628cef530fa7a9fc00f20bffcd851a969c052c6a8e65",
    "3ee4a6eb27fb221691400f0454b26254aec25baea08d401e487e5927806d3210",
  ],
  [
    "inline:woflv-attic-after",
    // RM9.536: extents and view (was 563998d9) — DXF
    "191cb9a836a78fced79c628cef530fa7a9fc00f20bffcd851a969c052c6a8e65",
    "3ee4a6eb27fb221691400f0454b26254aec25baea08d401e487e5927806d3210",
  ],
  [
    "inline:woflv-partition",
    // RM9.536: extents and view (was ee251def) — DXF
    "e2f05a3606c233a8247c3a1417280e7081c4c63fa50c0193bdee08ffc85ecd30",
    "a518f03b76c8fe09a8d0e5bdb9932523421a612dfc6003d8265f064371f88b6d",
  ],
  [
    "inline:woflv-partly-covered",
    // RM9.536: extents and view (was e753dc6b) — DXF
    "edfb374366a6d54abf2d27e871153f3cd8108958b97034fa623267301f98cfea",
    "09eb2100b9d051a74d05f5ccb0d3ca65ed47b47fbed619317f27e5f6fd08a85c",
  ],
  [
    "inline:woflv-round-room",
    // RM9.536: extents and view (was be5b59d9) — DXF
    "7d04d7597456882123f0f2ce4437ef85052e336b339092c77a8f5d6aab655565",
    "ac5627b0b93e9312d967c1a9e8ec72b046d850732b1880fea68b47b870e4d44d",
  ],
  [
    "inline:woflv-overlap",
    // RM9.536: no line across a doorway; extents and view (was 6e771169) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 95514bfe) — DXF
    "da5a23453183755227cee36c16875a3529767cd38016539e39bacb7e56d82f05",
    // RM9.535: no box round a doorway (was 75a1b108) — PDF
    "2a22ea3208fe9c90053d438cc802d4220a0e577363e394110c1a4e4d808e69e6",
  ],
  [
    "inline:woflv-lift",
    // RM9.536: no line across a doorway; extents and view (was 2dfbcaa1) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was be0082bc) — DXF
    "a551e6597b1f570ce2a212d7f76b3d099a24fb7b98cfbbdfc1400994c1a93a4f",
    // RM9.535: no box round a doorway (was 4a73cfdf) — PDF
    "64473395bc556e81bc26c1e894b557ad14403341e1364a7a6d0038df790ce1ec",
  ],
  [
    "inline:woflv-escalator",
    // RM9.536: no line across a doorway; extents and view (was 9f70f19c) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 6c103313) — DXF
    "20346c84d88d9bded8caec1e51db937ec2d6c1f529f828aaf2792a0ac5fbe6d6",
    // RM9.535: no box round a doorway (was 7a4503d6) — PDF
    "501305ec1535af9d535c16b8f0aa98cd4f0649c62b39dcf422c1870027cbbcb7",
  ],
  [
    "inline:woflv-sliver",
    // RM9.536: no line across a doorway; extents and view (was 06772c60) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 7772c30d) — DXF
    "c04704163166b30a7e46f1b0776576e1045305c86c4155b66bfefc85f1d50f11",
    // RM9.535: no box round a doorway (was cca731ea) — PDF
    "64779c88d2a0f8783f4d44d8fa48be09cb987ec8cf46cfc63ead6ef0f66d63c5",
  ],
  [
    "inline:woflv-l-stair",
    // RM9.536: extents and view (was 1af62f10) — DXF
    // RM9.667: round deducted stamps once (was 960e4a49).
    "79a526d78862b008cd42fcd1f5f6a7502a1531789d7c66e8014a2264e738a887",
    // RM9.667: round deducted stamps once (was 4e448a20).
    "35bf7acad4d09921fdd3df4fe5600edbf759f30ca0ce2f7795cd7a4021fcb1a4",
  ],
  [
    "inline:woflv-column-in-wall",
    // RM9.536: extents and view (was 3a58978f) — DXF
    "c2af4e9620ec9303a34239ca56ae0991aed8f873ac61ed4f8455ce18f1dffeb3",
    "789139ddb9b0e5c5b736a910b04f9401f539079169c168a6fe3e28cf533ed348",
  ],
  [
    "inline:woflv-column-in-partition",
    // RM9.536: extents and view (was 032eca92) — DXF
    "f253612ed2771228a909f04cf1a2202cd076fd3338a86c2b69c932349f5a8fd8",
    "0e817a520a740a26805b4fabf50bc2237169aeba6b9e9159c12e537333d1c7ca",
  ],
  [
    "inline:woflv-stair-in-partition",
    // RM9.536: extents and view (was 40805017) — DXF
    "1b56ca0bd1c65e1a35ffc1164ef9c383006f1494a0544c256db00e575c508519",
    "774ed4643f076c6e6454d7767719f3b3f7fd8f0d24329e05db709c0bc6bd97cd",
  ],
  [
    "inline:woflv-column-on-floor",
    // RM9.536: extents and view (was 06cb9c66) — DXF
    "5d83d693731343051174f895930f4880417ba4cf7d6adf9455b56e89a603bdde",
    "5c65d5b212cc6d4ff4e82665005ea8181cd15c64306981ec590b612f1a4952e4",
  ],
  [
    "inline:woflv-pile-400",
    // RM9.536: extents and view (was 306de29a) — DXF
    // RM9.651: DXF stamps at 9.15 and 9.45 m² (was ffcdcdcc).
    "2623bc9978c39d1adbefc3facd8f8c1902d9114203261e35b3e1bedf914ec830",
    // RM9.651: PDF stamps at 9.15 and 9.45 m² (was 3684fef3).
    "4a8c06168513c3864d2820a0407d281fdc398ef59818da368eab025042add18a",
  ],
  [
    "inline:woflv-pile-720",
    // RM9.536: extents and view (was 090c967d) — DXF
    // RM9.651: DXF stamps at 9.15 and 9.45 m², plus 10.65 and 10.95 m² (was a3db29b5).
    "806457c7d63cbd69526d93ff0e1a393d4cae15679af620e3270cdfe019d63d12",
    // RM9.651: PDF stamps at 9.15 and 9.45 m², plus 10.65 and 10.95 m² (was aaf096d4).
    "4984fada1b9520ccf144cfd0e1951b0e467135184b13663a7e32c17a6fbc4c02",
  ],
  [
    "inline:woflv-turning-stair-roof",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 63546cc2). RM9.536: no line across a doorway; extents and view (was 680f5ac4) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 0d8f4139) — DXF
    // RM9.641: live automatic wall thickness (was 1d2e83b6) — DXF
    "d6afe65aa7439f7ec5c7b4ff2ded6f25cdab74afdf908f540a6f830b4d253705",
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
const PDF_CONTENT = "9fb03d0c5af65b3f0362ba69a1cceae449e7b9fb0a8d65c7730ab7889b4b5417"; // change-of-level line left the split-level plan (#2693; was 1e34d41d) // RM9.621: the wall-thickness figures leave the floor for one line of words (was 380817ef). RM9.609: hexagon-pavilion's east and west partitions run into the drum (was e0b5cc80). RM9.510: a free wall end stops on its last point (was 5be12b85). RM9.542: classroom-block alone (was c09a6b3c)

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
      const content: string[] = [];
      const read = async (scene: Scene) => {
        const pdf = await toPdf(scene);
        content.push(sha256(pdfContent(pdf)));
        return pdf;
      };
      for (const [name, , digest] of BASELINE) {
        if ((await pdfDigest({ compile, toDxf, toPdf: read }, ROWS.get(name)!.src, worldOf(name))) !== digest)
          moved.push(name);
      }
      // The row digests cover compressed bytes, so they hold where Node's zlib is the one they were taken with
      // (always in CI). The content under the compression is held on every Node.
      if (PINNED_ZLIB) expect(moved).toEqual([]);
      expect(sha256(content.join("\n")), "a PDF's content moved: CI's run of this test names the row").toBe(
        PDF_CONTENT,
      );
    },
    120_000,
  );
});
