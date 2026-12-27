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
    "649cc5e543ec3e298f7093b55d9c6d1dd4f01841b7fc5187e47b3f217945a5e5",
    // RM9.535: no box round a doorway (was cf7fb697) — PDF
    "68c231a1e2e5571fd87e47e0401560456d07c5577368b1e57dffa6c596d33dec",
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was f39d16a7)
  [
    "examples/aquarium.arch",
    // RM9.520: two openings on arcs move 21 mm onto them (was d8653a51) — DXF
    // RM9.536: no line across a doorway; extents and view (was d8653a51) — DXF
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 6a95383d). RM4.2 (J18): a cased opening is a block, at the point RM9.520 moves onto the wall's line; with its blocks taken off it is the previous digest (was 136f783e) — DXF
    // RM9.630: parallel jambs on curved doorways (was 2bfc7452).
    "5ef2434e66827002e1642929c8695aeaf71a9bc86a74aa715a0758f8d254bfb4",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 8de962ad). RM9.535: no box round a doorway, dashed line types, page at most 14,400 pt (was 407c70af) — PDF
    // RM9.630: parallel jambs on curved doorways (was 50374c89).
    "794921fb00da67bedf7986d2c54d556d1f9b897633a695d08b02cf3e39d0e3aa",
  ],
  [
    "examples/attached.arch",
    // RM9.536: no line across a doorway; extents and view (was 856a7a69) — DXF
    "70514fb7724906400287566829ffacaead47a3fcd4bbcb9fddbaea2d2a9422fc",
    // RM9.535: no box round a doorway (was 6c55b829) — PDF
    "67dc5a021135bca90aa0b0068867c2285c9747256d3c5aeca8667150f0e2da0d",
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was 42cc0795)
  [
    "examples/bungalow.arch",
    // RM9.299: fridge redrawn (was 0bb34a44) — DXF
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was a4258db3). RM9.536: no line across a doorway; extents and view (was f79a98bc) — DXF
    "34b2eb1214881bb2e5a4a5a18e6b0482e6470428b451f06b8d0ef8e647d3ab3c",
    // RM9.299: fridge redrawn (was 3ace0f04) — PDF
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 82e34066). RM9.535: no box round a doorway, page at most 14,400 pt (was 4c668b99) — PDF
    "570674ec585969bd0ffae6b6bc68eedaf7a8ed477f42dcca3f7eab635397f163",
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was 6db17038)
  [
    "examples/classroom-block.arch",
    // RM9.536: no line across a doorway; extents and view (was 3f4240d6) — DXF
    "1072b3105690730536374014f0c56ae4b04a0382b82ffb61b6ca127fe8eafaaf", // RM9.621: the wall-thickness figures leave the floor for one line of words (was 677bee6f). RM9.510: a free wall end stops on its last point (was 68631ad3). RM9.542: classroom-block's first pupil pan stands 25 mm along its wall (was 711a467c)
    // RM9.535: no box round a doorway, page at most 14,400 pt (was d14627e5) — PDF
    "74de1752e50b67b44c84f487117a4fcc8e4e8c8cf80211444463e22656ae0941", // RM9.621: the wall-thickness figures leave the floor for one line of words (was bde7296a). RM9.510: a free wall end stops on its last point (was 41d644f0) — PDF. RM9.542: its first pupil pan stands 25 mm along its wall (was d0171c4a) — PDF
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was de258ee2)
  [
    "examples/clinic.arch",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 59d01525). RM9.536: no line across a doorway; extents and view (was bb0307e8) — DXF
    "b738781160ca76c718cdc90879e714c623ca022425e8e2bd935c8d1c324d66ea",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was cfd55eb8). RM9.535: no box round a doorway, page at most 14,400 pt (was 3c5998d1) — PDF
    "183aa11822d46285dd04e11eb26c5bbc11b0274e058407a21b59abd3f92776dd",
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was 391bd7f8)
  [
    "examples/corner-cafe.arch",
    // RM9.299: fridge redrawn (was 27dd0fd3) — DXF
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was d6989ed4). RM9.536: no line across a doorway; extents and view (was 8714677b) — DXF
    "85e40620ab570150e00977f5ea890effc5f088a9bb94cf7d33f905585fa4d0ba",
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
    "1c8b7e1253081148925f93e1af2ca70c038c471a6ad080e49e9a73f0d2c16611",
    // RM9.299: fridge redrawn (was 6686358a) — PDF
    // RM9.299: bunk_bed and crib redrawn (was 1f6235e1) — PDF
    // RM9.535: no box round a doorway, page at most 14,400 pt (was f64d14cc) — PDF
    "fe0ee96d1315df9c0813a0d4a7272c3bb4e4cf47d3e514b06122db387b2bc64d",
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was 0f4e8d4f)
  [
    "examples/courtyard-house.arch",
    // RM9.299: fridge redrawn (was 7b3ad1aa) — DXF
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 95762716). RM9.536: no line across a doorway; extents and view (was d2b9ae69) — DXF
    "59e69dc110e6415f1d425d8adf0db8a0e7618a88071665169e927879a2be0919",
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
    "cc7391e7922e2e24317ffcaa752da64c05e59ccacecb6250ffdf6c1c36fbca5a",
    // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 46e94ca2) — PDF
    // RM9.299: vanity redrawn (was 87317e81) — PDF
    // RM9.535: no box round a doorway, page at most 14,400 pt (was 65068111) — PDF
    "0a58c1ef3f1d4599b9a767f36054fba8662f2ee6322126e2584e04b6a6ddcb14",
  ],
  [
    "examples/gallery-l.arch",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 5e0e27da). RM9.536: no line across a doorway; extents and view (was 26e63719) — DXF
    "e9d69105cd99e0cdfa73ed8e3ff83299c56290f12e0a03b91b028a4234fc1812",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 685f64dc). RM9.535: no box round a doorway, page at most 14,400 pt (was c4e0ffab) — PDF
    "051167d177830ec4b9267072179fb9083d46c72c80efaf9c2fbed492cdb209ac",
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was 2e40bb92)
  [
    "examples/garden-house.arch", // RM9.299: the bicycle redrawn (was 24632571, 3351890f)
    // RM9.299: dryer, fridge redrawn (was 1e41e8e2) — DXF
    // RM9.536: no line across a doorway; extents and view (was ad9ad0a7) — DXF
    "dfbe0fb025e0eb23a97f22bc8a083e9b339257ac0be4c41b12218eebe370038b", // RM1.5b: a printed negative half rounds away from zero (was 2baf785d)
    // RM9.299: dryer, fridge redrawn (was 47aeea63) — PDF
    // RM9.535: no box round a doorway, page at most 14,400 pt (was 21a17057) — PDF
    "a15d0d378e6e59ebd6707da4ba7f4e026169c330646b54e91d0b595a67075f9b",
  ],
  [
    "examples/garden-loft.arch",
    // RM9.299: fridge redrawn (was 7a20fc59) — DXF
    // RM9.536: no line across a doorway; extents and view (was 3741f49d) — DXF
    "78152d211f15a03ac4d7d2470b2df0df59bf5706b5da96de85a118143520bd6a", // RM9.621: the wall-thickness figures leave the floor for one line of words (was 191f627b). RM9.438: example source edited (was 59f7f50c)
    // RM9.299: fridge redrawn (was db621a31) — PDF
    // RM9.535: no box round a doorway (was 9cc264ef) — PDF
    "53bd43ceb57ba22b1505f78b388a36c106bd87e94fbac0fc2f7b737a21d70aab", // RM9.621: the wall-thickness figures leave the floor for one line of words (was 300d7cdf). RM9.438: example source edited (was b5455276)
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was 8cb4971d)
  [
    "examples/hexagon-pavilion.arch",
    // RM9.536: no line across a doorway; extents and view (was 62e33d1d) — DXF
    // RM9.520 moves the block of a cased opening on an arc 1.7 mm onto it (was 2c06b5cf) — DXF
    // RM9.630: parallel jambs on curved doorways (was 88355c4f).
    "63ff407c8e23d7b418e26c14ab9bffc7205365c0eea7f3e28dca551c95b201f0", // RM9.609: hexagon-pavilion's east and west partitions run into the drum (was 5329f641). RM9.510: a free wall end stops on its last point (was 9f4aa5a8). RM9.367: remove duplicate φ6000 (was 114a888c)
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
    "34947a39c16cb9ae4dec54493904def263c17008c7f5b51ced1c2096e9576919",
    // RM9.299: dishwasher, dryer, fridge redrawn (was 78b27ced) — PDF
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was db05432c). RM9.535: no box round a doorway, dashed line types, page at most 14,400 pt (was de2f9466) — PDF
    "f99436e79b1dc4e2f9990ebe0863269453adf28c11b2da2b53959752a54fe304",
  ],
  [
    "examples/imports.arch",
    // RM9.536: no line across a doorway; extents and view (was e37d05c4) — DXF
    "185b3c4235ce40d4eb8812e0fa9702e59383f615f46f72e7f1db413b62c3f9ad",
    // RM9.535: no box round a doorway (was 429f10b7) — PDF
    "15372cf4b530b15369ad191797559963b49ef1c4c787de4286804ff680f187c8",
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was 130c8716)
  [
    "examples/knob-flat.arch",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 3bc5c9cd). RM9.536: no line across a doorway; extents and view (was 6e320719) — DXF
    "4ce3a95da48f03caa13dad0a01d2c599bf59e1cd8d317e106f1be3e17573ae31",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 5fdee424). RM9.535: no box round a doorway (was f2e23293) — PDF
    "41f1b45ff27b2dc54f3663a44c929dc97409eed77b8baa9bd202333cf8f96e77",
  ],
  [
    "examples/laneway-house.arch",
    // RM9.299: fridge redrawn (was 4f1ee650) — DXF
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was e54d9b53). RM9.536: no line across a doorway; extents and view (was 2b51d133) — DXF
    "4afb26d34069f88d812161bc644b06512101668c5a236ed701628de59ce48404",
    // RM9.299: fridge redrawn (was d0b1de8f) — PDF
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was af9b42e6). RM9.535: no box round a doorway (was 283753f6) — PDF
    "f7be4c8b2b8ce4f027ccacd03b193145ddeb82e59a0541b59f4250257f0d903a",
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was 1b97494c)
  [
    "examples/library.arch",
    // RM9.299: fridge redrawn (was e80db5cf) — DXF
    // RM9.536: no line across a doorway; extents and view (was 85ab7bee) — DXF
    // RM9.630: parallel jambs on curved doorways (was 7cea85d4).
    "7c6b345492632909ff0bb33a3e5d8f357cac8ad5d095a88f73db25a3feeac55d", // RM9.621: the wall-thickness figures leave the floor for one line of words (was 87ef0458). RM9.367: remove duplicate R8000 and φ16000 (was 90a868c8)
    // RM9.299: fridge redrawn (was 3e3cf9ab) — PDF
    // RM9.535: no box round a doorway, dashed line types, page at most 14,400 pt (was b420e738) — PDF
    // RM9.630: parallel jambs on curved doorways (was 17e9b954).
    "ca8f38d79b83413a1579c4d1a10e264885c9a05bf44c52192e1ee3d5a354b60e", // RM9.621: the wall-thickness figures leave the floor for one line of words (was d9b01361). RM9.367: remove duplicate R8000 and φ16000 (was 3448b3c5)
  ],
  [
    "examples/materials.arch",
    // RM9.536: no line across a doorway; extents and view (was dc163494) — DXF
    "23b36765e34e195b05b44cab7234995296ea631d56d1bf4c5e9968ad3bddc065", // RM9.621: the wall-thickness figures leave the floor for one line of words (was f5b1092e). RM9.424: the corner of two walls is mitred (was bbe38da7)
    // RM9.535: no box round a doorway, page at most 14,400 pt (was 86d35b75) — PDF
    "21f49422ac0d83903b793f9cc0ae37efb0ab4d033aa9b20a99a27d8312559a20", // RM9.621: the wall-thickness figures leave the floor for one line of words (was 84f8f9e3). RM9.424: the corner of two walls is mitred (was 52b38313)
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was 25c88a53)
  [
    "examples/museum-wing.arch",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was ee6babc7). RM9.536: no line across a doorway; extents and view (was dc855079) — DXF
    "301184bc1022ac6f3f625d7eef1259ad5ed10ae6077a2beb3f71df99321500ec",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was eee55566). RM9.535: no box round a doorway, page at most 14,400 pt (was c6f479fe) — PDF
    "ed19303d07a600c7a97251b537ab0d32ae8c29a9cd7ca0790312fe2c84b6cb5a",
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was 1d60cb2c)
  [
    "examples/museum-wings.arch",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was a319a0cc). RM9.536: no line across a doorway; extents and view (was 1d234ef9) — DXF
    "01e0d34d7b87ce8c7ee7fd3e91ecbf99d90bbf0491526ce9d630cd6d5c884ce2",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 5c193b79). RM9.535: no box round a doorway, dashed line types, page at most 14,400 pt (was 1fabfde5) — PDF
    "19bd5a14f2caec1d5b15037b0dbab4eacd756e32d62ab25e21fd76b0d0a0680e",
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was 0406c541)
  [
    "examples/museum.arch",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 5360b7f0). RM9.536: no line across a doorway; extents and view (was cd1321f0) — DXF
    "af7a8a15175bca126207d85e521f448e750dfae1c9bc4729c65fdeab2ce2d567",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was d3a71c64). RM9.535: no box round a doorway, page at most 14,400 pt (was 81bbf59d) — PDF
    "95a7db6bacb163a7e04f8d84d7e777b22b9b8d28823d1dcdd04cec0a059c897b",
  ],
  [
    "examples/one-room.arch",
    // RM9.536: no line across a doorway; extents and view (was a266f59d) — DXF
    "37f02ae8d7fa10c3f38b21167449b58f75e7bfb7c0b877718c4af335f5d87127",
    // RM9.535: no box round a doorway (was 457ef21b) — PDF
    "6a2197744e30bf09f810a45c910c2e6591a7ffeac70e6bb36cc1e441d2d2e917",
  ],
  [
    "examples/parametric.arch",
    // RM9.536: no line across a doorway; extents and view (was b85b0384) — DXF
    "a34efd49f6b00ace77c91b49fe97cf7c66dcef092325f5bb5e8ff6c919a696ae",
    // RM9.535: no box round a doorway, page at most 14,400 pt (was f4b17844) — PDF
    "049e1f7b8185fe056804512c2747d1a0b8c1502a6879cda9f467b7d7e6ad793a",
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was e7585a42)
  [
    "examples/practice-office.arch",
    // RM9.299: fridge redrawn (was 8ebd88a1) — DXF
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 2ce07ace). RM9.536: no line across a doorway; extents and view (was d3314251) — DXF
    "45a349e8634f4c6b47a36be994fb3f6d453018172a2bef5d2e13e3be4a683119",
    // RM9.299: fridge redrawn (was 5ef5c481) — PDF
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 600d939d). RM9.535: no box round a doorway, page at most 14,400 pt (was 32de14c9) — PDF
    "89e3442bb4b5ec017ae96af432ca58bf7c52e9a1b182808055529b9d181f0417",
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was 96c5fe07)
  [
    "examples/relational.arch",
    // RM9.299: fridge redrawn (was 913b5883) — DXF
    // RM9.536: no line across a doorway; extents and view (was bd380d0b) — DXF
    "78167349106b22d1799901ed3ba966ca506cb3c4b338f9bf3a146e90e3e651a8",
    // RM9.299: fridge redrawn (was 88b62702) — PDF
    // RM9.535: no box round a doorway (was 9644b507) — PDF
    "8bc91ea8ba2ad8a9220ac9f7c8eb9551badbbaa233f602440c7f47b770589140",
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was 744f06ea)
  [
    "examples/remodel.arch",
    // RM9.299: fridge redrawn (was cf7d1b1c) — DXF
    // RM9.536: no line across a doorway; extents and view (was 9bc9c03d) — DXF
    "a30439574bcdf6c4a2b52deef058e921ad5addd5fbc03246fa62fa2aeadaac79",
    // RM9.299: fridge redrawn (was aedd1418) — PDF
    // RM9.535: no box round a doorway, dashed line types, page at most 14,400 pt (was e8cf7d1f) — PDF
    "3e0798cca5758b657a753f6e1de0d22a40551b754ca9d02846d24a4bea522ba4",
  ],
  [
    "examples/sheet-notes.arch",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 0170e0ba). RM9.536: no line across a doorway; extents and view (was 4369e301) — DXF
    "5dcc0d0c3d068e08cf27654c1f55a195094ec89bb0c474fa8378ec01d63d3e30",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 024cc64a). RM9.535: no box round a doorway, page at most 14,400 pt (was b783c5ae) — PDF
    "e8e6b236631b1e41be478caf044926a9667cad4aa581fe7d11037e918a65d391",
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was 7286de06)
  [
    "examples/studio.arch",
    // RM9.299: fridge redrawn (was f86d0c3f) — DXF
    // RM9.536: no line across a doorway; extents and view (was d65e6bc4) — DXF
    "310d5ad9b34df824c87ea0732ccdb1c0c67d3116a7389daa1eed79bf5d97d608",
    // RM9.299: fridge redrawn (was 6e0b05ab) — PDF
    // RM9.535: no box round a doorway (was 3e022c8f) — PDF
    "3f26df456c148f07eb5ba1727e258c4e738b8e00c27a5b239f729799cb7f9c19",
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was ab129f58)
  [
    "examples/terrace-row.arch",
    // RM9.299: fridge redrawn (was ae74fd13) — DXF
    // RM9.536: no line across a doorway; extents and view (was 1beaa037) — DXF
    "e8e14a388f39941db119e6b7e57c3027be32e6a25a0fa6cf256680751a1fa88c",
    // RM9.299: fridge redrawn (was 379e78b4) — PDF
    // RM9.535: no box round a doorway, page at most 14,400 pt (was 6f830389) — PDF
    "298889d8a97606bf289b195d8c22f33a4ee56faae59e684933f73cf05b2b5a77",
  ],
  [
    "examples/themed.arch",
    // RM9.536: no line across a doorway; extents and view (was 9e4d8403) — DXF
    "cdb97cdd6ccff176038d8e6477ec6ba529c0ae1f4168d85d87ffb315fb6880d9",
    // RM9.535: no box round a doorway (was a6e100d8) — PDF
    "f4a5d85a5cbc518bae5220b09ae7c8163c537f5e9ff8b2081ec7b42e830f90c8",
  ],
  [
    "examples/tiny-house.arch",
    // RM9.299: fridge redrawn (was b525afbb) — DXF
    // RM9.536: no line across a doorway; extents and view (was 5bcc0055) — DXF
    "1d050fb8ce1594dde5573e4ba60f432a480e434ff9f5a191d366dc1fbe0d25f2", // RM9.438: example source edited (was b64afb0e)
    // RM9.299: fridge redrawn (was ed34b5cf) — PDF
    // RM9.535: no box round a doorway (was 2283bfb1) — PDF
    "d864f1a8c1a00ca2609bce6161adae05e2da390828352209c1aba8d468689e1c", // RM9.438: example source edited (was b963ba23)
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was b4a13fa5)
  [
    "examples/townhouse.arch",
    // RM9.299: fridge redrawn (was 7461e840) — DXF
    // RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was 8775f6cd). RM9.536: no line across a doorway; extents and view (was d4179a71) — DXF
    "b1e5e7db22300f45624294d1caa2ce2d89dbae63a23cc5a60a3b17c2800b74e2",
    // RM9.299: fridge redrawn (was 2c7d98cb) — PDF
    // RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was fb67d696). RM9.535: no box round a doorway, page at most 14,400 pt (was 71383548) — PDF
    "424b49b5e52710251175352be25ec524e05a35abb128eda3026ba267ab751256",
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was 0d50b0b1)
  [
    "examples/transit-hall.arch",
    // RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was 609c78c1). RM9.536: no line across a doorway; extents and view (was f9348ac0) — DXF
    "80b62e6468684b12b959d9d7401f3f99d0591734ca1c54e01da8c35556108912",
    // RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was 8dc72a9a). RM9.535: no box round a doorway, dashed line types, page at most 14,400 pt (was 772616a7) — PDF
    "4dc4a45d3f392f1c31719fc5ea5b4def831dd6df6f2bdd765242b0689a0e08d6",
  ],
  [
    "examples/turning-stair.arch",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 63546cc2). RM9.536: no line across a doorway; extents and view (was 680f5ac4) — DXF
    "0d8f41391d2bf7da33030aa7ec8cb78e57d837501df11102441dd8e3a58a4711",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was d72f4e7e). RM9.535: no box round a doorway, page at most 14,400 pt (was 80ce9315) — PDF
    "84cc0e25423c9fee415ce6399217cd885f865f7b5fe09e0d38c6f79899661bf2",
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was 8f59ae9a)
  [
    "examples/two-bed.arch",
    // RM9.299: fridge redrawn (was e5aa6504) — DXF
    // RM9.536: no line across a doorway; extents and view (was 22963798) — DXF
    "497112cb3cd469ec2ec9919b8ea813e505cec4c0f945052c715ba66675d90b57",
    // RM9.299: fridge redrawn (was 4f98c16b) — PDF
    // RM9.535: no box round a doorway, page at most 14,400 pt (was ac48f795) — PDF
    "d7dbe460b4f2c7ef360f61c774adedb36f2c19ad42e1de31d3b9edb971281a72",
  ],
  [
    "examples/two-storey.arch",
    // RM9.299: fridge redrawn (was f63da5fe) — DXF
    // RM9.536: no line across a doorway; extents and view (was fddd7b21) — DXF
    "9dd2f8afabe9b24ba450e4488b6e4e7c88b6f38e2f73ad31ca7dbb5f90623125", // RM9.621: the wall-thickness figures leave the floor for one line of words (was 44071e0b). RM9.438: example source edited (was 5eb468fd)
    // RM9.299: fridge redrawn (was b3ec0d78) — PDF
    // RM9.535: no box round a doorway, page at most 14,400 pt (was 54e86b1f) — PDF
    "f512f14dd8e705b5538c3c457ecfcf299b9be01eb009790be6a35031a72e1b92", // RM9.621: the wall-thickness figures leave the floor for one line of words (was fecf0692). RM9.438: example source edited (was 0eec74a0)
  ],
  [
    "test/fixtures/roof-planes/entry-canopy.arch",
    // RM9.536: no line across a doorway; extents and view (was eaf6a490) — DXF
    "8ac2d1e7557c2c358708d0d2fb46111ab96d35585165ab71c90675f5d830d3c9",
    // RM9.535: no box round a doorway (was 9d1431fb) — PDF
    "f76b8930a3b15fb19e9c753955fb1f15e4f773b8b61d3f61a47dae190fb2e6c9",
  ],
  [
    "test/fixtures/roof-planes/gable-room.arch",
    // RM9.536: no line across a doorway; extents and view (was b8acfde6) — DXF
    "d2fff9500b6e68bcb36fe1d0eeab26ad4a96eb9eb0eda80d7bcc1b7b563dcd44",
    // RM9.535: no box round a doorway (was 3688902c) — PDF
    "4a64364bea67050ad364dacf6b13b4688b3a537a17fc724ce593a1f103faf7c6",
  ],
  [
    "test/fixtures/roof-planes/measured-living-room.arch", // RM9.210
    // RM9.536: no line across a doorway; extents and view (was dad4a40b) — DXF
    "297f6b98127fd7d667163fd05e48ab9166c697ef6d2105b3f7fb985ee02f49d6",
    // RM9.535: no box round a doorway (was 37aa7f22) — PDF
    "8f34563da07809dbc7c7599f8db6c4eaff0bc06e094cc49dc2569509b0646601",
  ],
  [
    "inline:gable-ceiling",
    // RM9.536: no line across a doorway; extents and view (was 1b6f4727) — DXF
    "05cb3ddb553e32421688e5de8d1dc0082c04a65cf81aec3ecc8712cc42c96bf3",
    // RM9.535: no box round a doorway (was 6b538665) — PDF
    "b0fe51993f505998e1b619ca73babefcb9cf22dc5f0986620968be38c2ad3a61",
  ],
  [
    "inline:gable-ceiling-flat",
    // RM9.536: no line across a doorway; extents and view (was 1b6f4727) — DXF
    "05cb3ddb553e32421688e5de8d1dc0082c04a65cf81aec3ecc8712cc42c96bf3",
    // RM9.535: no box round a doorway (was 6b538665) — PDF
    "b0fe51993f505998e1b619ca73babefcb9cf22dc5f0986620968be38c2ad3a61",
  ],
  [
    "inline:mono-ceiling-flat",
    // RM9.536: no line across a doorway; extents and view (was 5b59f182) — DXF
    "94f9eda3ec8f6a9285b7edadf594bc3f802a5c3004ccae8a30d9a38d76ea4890",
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
    "ad85767a73b11ce91d5aa3b1af05a70c476c517d7f5b5ee7f3db7e4abef22891",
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
    "018c1c56f2b444872d40a6cb9e5118209c197dbb15b582d9b90f52a1a9b421f6",
    // RM9.535: no box round a doorway (was bec2003b) — PDF
    "ce26eb0ca3ed823e8bd8e5519eeba89eaf34bdc7bed615cd200f7f379597593e",
  ],
  [
    "inline:slope-called-after-roof",
    // RM9.536: no line across a doorway; extents and view (was abc4a0ba) — DXF
    "861c2bbdca02fdd1549fb82136563825597219215c1cfec236ebf625928bd11e",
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
    "02c9fde46258768d8509c998cdc981f69d541f8987406354427941edd6cae343",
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
    "4e05997a38b09be60a594cd092670d79fc3e9042acb742b966788c194a48ea46",
    // RM9.535: no box round a doorway (was e13c6be0) — PDF
    "2c82cd625b6e1552618d2ba8dda5999c09088d0486dec845e28a316cae560c3e",
  ],
  [
    "inline:woflv-storage",
    // RM9.536: no line across a doorway; extents and view (was b8acfde6) — DXF
    "d2fff9500b6e68bcb36fe1d0eeab26ad4a96eb9eb0eda80d7bcc1b7b563dcd44",
    // RM9.535: no box round a doorway (was 3688902c) — PDF
    "4a64364bea67050ad364dacf6b13b4688b3a537a17fc724ce593a1f103faf7c6",
  ],
  [
    "inline:woflv-terrace",
    // RM9.536: no line across a doorway; extents and view (was edf20163) — DXF
    "4a08c1fc9f087c5b8ecc8388d42e197cdbc8907bafc9a1cece0b5e6f5a754005",
    // RM9.535: no box round a doorway (was 44163b82) — PDF
    "bb5f945d8a61541a056e0d7b8ac915d673c2d8bfb95bff5b996a4b63d2dbc884",
  ],
  [
    "inline:woflv-stair",
    // RM9.536: no line across a doorway; extents and view (was af67df8b) — DXF
    "fa2b3bcf872db78dfbbda44663ae38ae0709a0ae00c1403d069defafd3b23c0d",
    // RM9.535: no box round a doorway (was 4260b041) — PDF
    "ca18df384ebe3d6c7304e2fc79749066eeaa98e51c9ad15961252e18a0fff9be",
  ],
  [
    "inline:woflv-column",
    // RM9.536: no line across a doorway; extents and view (was 73c8af95) — DXF
    "a2b490c50979d80e581df0ba12d707e3bd90020396f54cb3f77f945c1fdafddd",
    // RM9.535: no box round a doorway (was 5b5fec4e) — PDF
    "7c8f358145b0519f243cf7eea40aa10702160ca246516a13e2bc3cb57b59596f",
  ],
  [
    "inline:woflv-fireplace",
    // RM9.536: no line across a doorway; extents and view (was 075467e8) — DXF
    "0133dd7f011ea9195a0a7cff13fbf36e61ffc9eb4d503b9e568f10e86251c481",
    // RM9.535: no box round a doorway (was c398a38b) — PDF
    "493a68095e80b2b05022b1f35ef01fa65320b099dec82feb5d91a1baccdca96a",
  ],
  [
    "inline:woflv-raised",
    // RM9.536: no line across a doorway; extents and view (was b8acfde6) — DXF
    "d2fff9500b6e68bcb36fe1d0eeab26ad4a96eb9eb0eda80d7bcc1b7b563dcd44",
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
    "95514bfebb07c1d6f5faecac5dfc4b13886c6bdd63595e719b958d1268419527",
    // RM9.535: no box round a doorway (was 75a1b108) — PDF
    "2a22ea3208fe9c90053d438cc802d4220a0e577363e394110c1a4e4d808e69e6",
  ],
  [
    "inline:woflv-lift",
    // RM9.536: no line across a doorway; extents and view (was 2dfbcaa1) — DXF
    "be0082bc6374123e5cf2b42ebdc373d3061b168fe6e56c929f47d9c6fd1e6d47",
    // RM9.535: no box round a doorway (was 4a73cfdf) — PDF
    "64473395bc556e81bc26c1e894b557ad14403341e1364a7a6d0038df790ce1ec",
  ],
  [
    "inline:woflv-escalator",
    // RM9.536: no line across a doorway; extents and view (was 9f70f19c) — DXF
    "6c1033133489b3f08d18de6212d2ccab6cc14a0083139339c4a69ce22a5cc8c1",
    // RM9.535: no box round a doorway (was 7a4503d6) — PDF
    "501305ec1535af9d535c16b8f0aa98cd4f0649c62b39dcf422c1870027cbbcb7",
  ],
  [
    "inline:woflv-sliver",
    // RM9.536: no line across a doorway; extents and view (was 06772c60) — DXF
    "7772c30d766d2c2692bae9a05c974ad8f529b285ddc7bef9b0f3b2df2718ab85",
    // RM9.535: no box round a doorway (was cca731ea) — PDF
    "64779c88d2a0f8783f4d44d8fa48be09cb987ec8cf46cfc63ead6ef0f66d63c5",
  ],
  [
    "inline:woflv-l-stair",
    // RM9.536: extents and view (was 1af62f10) — DXF
    "960e4a49aa6065595b831d49fb1b54687828e2e633ca74901bf9d6089e20edc2",
    "4e448a2066f4783942aa9dd47e5bb56ab80bbdd457e594a315c0804f4dcba65a",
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
    "ffcdcdcc52654474b4b6a7534f5b15c6183efec03dd7b545dfcfba7e913fb8bd",
    "3684fef3558e5750161aa13f77bdd9866950f579783cee96c124fa7190d35993",
  ],
  [
    "inline:woflv-pile-720",
    // RM9.536: extents and view (was 090c967d) — DXF
    "a3db29b5c8badef369f366293064d6858ac452c958283eaacd88cfbad4bb65a3",
    "aaf096d4b404d2c1c994925111ab29c40fbfff0cb2630310ea2035a8cd0b4756",
  ],
  [
    "inline:woflv-turning-stair-roof",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 63546cc2). RM9.536: no line across a doorway; extents and view (was 680f5ac4) — DXF
    "0d8f41391d2bf7da33030aa7ec8cb78e57d837501df11102441dd8e3a58a4711",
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
const PDF_CONTENT = "ce7c8681746f512354b4d66008f211c36f82fbd2351bbd262800e9ff80f7cf0d"; // RM9.621: the wall-thickness figures leave the floor for one line of words (was 380817ef). RM9.609: hexagon-pavilion's east and west partitions run into the drum (was e0b5cc80). RM9.510: a free wall end stops on its last point (was 5be12b85). RM9.542: classroom-block alone (was c09a6b3c)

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
