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
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 68c231a1) — PDF
    "35e3b3b947e455337ccc0c63538ab4b158ed95136eff50d8e17fab24dacca101",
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
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 794921fb) — PDF
    "566ffbaf00c0aa299c1c73e4bf4296c022c8d126c348997fad8900f6bdd0125f",
  ],
  [
    "examples/attached.arch",
    // RM9.536: no line across a doorway; extents and view (was 856a7a69) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 70514fb7) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was a90cbf6f) — DXF
    "c2f16cb3e040c1260ae7d9742ddcea08db5fbf6b8ca07f86b0aef2bc8c416641",
    // RM9.535: no box round a doorway (was 6c55b829) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 67dc5a02) — PDF
    "c2e1d914f0c6ea9faaae8479ce529d1a3fd4716c07ad3e8e59e4756369e693a4",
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
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 570674ec) — PDF
    "b0019d5481f94efcf2ad4dc5fe83a21c0e093a7beeab16cec2123799b2e2d7b7",
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was 6db17038)
  [
    "examples/classroom-block.arch",
    // RM9.536: no line across a doorway; extents and view (was 3f4240d6) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 1072b310) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was a1eca818) — DXF
    "3ba63dde2404a9d7ad632eed49c3ffc7aad03e57c94c8b72d73c43223f1b2774", // RM9.621: the wall-thickness figures leave the floor for one line of words (was 677bee6f). RM9.510: a free wall end stops on its last point (was 68631ad3). RM9.542: classroom-block's first pupil pan stands 25 mm along its wall (was 711a467c)
    // RM9.535: no box round a doorway, page at most 14,400 pt (was d14627e5) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 74de1752) — PDF
    "42ce76ff6f46f905d3fc80f642918b0102ae4f4fad325859d7f45ce6886f9522", // RM9.621: the wall-thickness figures leave the floor for one line of words (was bde7296a). RM9.510: a free wall end stops on its last point (was 41d644f0) — PDF. RM9.542: its first pupil pan stands 25 mm along its wall (was d0171c4a) — PDF
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was de258ee2)
  [
    "examples/clinic.arch",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 59d01525). RM9.536: no line across a doorway; extents and view (was bb0307e8) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was b7387811) — DXF
    // RM9.667: round deducted stamps once (was bc9842c9).
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was b045b34e) — DXF
    "59dd1eade4dbe862d446c338acf8613f3faddf28d011d24ed135c32dbf4c8d73", // RM9.949 (was 547c6255)
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was cfd55eb8). RM9.535: no box round a doorway, page at most 14,400 pt (was 3c5998d1) — PDF
    // RM9.667: round deducted stamps once (was 183aa118).
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 6387f0ce) — PDF
    "e3ffc042daf3e6d65ed460f008eb31b58ae449381d934cf775d6182e54279854", // RM9.949 (was 8edcfba9)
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
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 25abf098) — PDF
    "40811e531594256930fbcfe2da91772f1437980fd022d092d3db654d8113752a",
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
    "e3dd90d91cdcc139e6fba47701ab4e61bf66370e3ef729291014a36320e89fde", // RM9.949 (was 820f0930)
    // RM9.299: fridge redrawn (was 6686358a) — PDF
    // RM9.299: bunk_bed and crib redrawn (was 1f6235e1) — PDF
    // RM9.535: no box round a doorway, page at most 14,400 pt (was f64d14cc) — PDF
    // RM9.347: courtyard-family bedroom window moved along the wall (was fe0ee96d).
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 50df9416) — PDF
    "8393c079390fd353437e133afa14aac1b801cdff5af781663ae61f7070469d7d", // RM9.949 (was 5150ace1)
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
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was d7a89827) — PDF
    "9eb6796783a54c86d4f689ba537aafc09163ed74c24991589731857a3a967fd9",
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
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 0a58c1ef) — PDF
    "91c77ce2218090c4a4f11309e0afb9de7e0414f783ad2bab4577b1495ae2ce5e",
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
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 4edea43f) — PDF
    "405c10d4e7a8ed1c3237dcd268f8821e5a03639aeb2368822fa5654fba491c84",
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
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 3955ef5e) — PDF
    "5715bafd041bf8a4c0ef4af61bdd04b901893eac79d5c737b9664693091ed98b",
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
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 53bd43ce) — PDF
    "5e8f018fa93578786f08d8955656cfb65456cec41a9b220033b834a98f691582", // RM9.621: the wall-thickness figures leave the floor for one line of words (was 300d7cdf). RM9.438: example source edited (was b5455276)
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was 8cb4971d)
  [
    "examples/hexagon-pavilion.arch",
    // RM9.536: no line across a doorway; extents and view (was 62e33d1d) — DXF
    // RM9.520 moves the block of a cased opening on an arc 1.7 mm onto it (was 2c06b5cf) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 88355c4f) — DXF
    // RM9.630: parallel jambs on curved doorways (was 88355c4f).
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was a146d463) — DXF
    "5b8a443dd3eea7c940aef19993093cafc300bdbf52fa0d83daa125e164db09d1", // RM9.949 (was dcb1da29); RM9.609: hexagon-pavilion's east and west partitions run into the drum (was 5329f641). RM9.510: a free wall end stops on its last point (was 9f4aa5a8). RM9.367: remove duplicate φ6000 (was 114a888c)
    // RM9.535: no box round a doorway, page at most 14,400 pt (was eb81ceac) — PDF
    // RM9.630: parallel jambs on curved doorways (was 957db9f1).
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was b43ef80e) — PDF
    "2feee423b0766b732f33377aa3e915f189cc825d617853a1d47cd3fb6c6a3312", // RM9.949 (was c30770a6); RM9.609: hexagon-pavilion's east and west partitions run into the drum (was e2b80d27). RM9.510: a free wall end stops on its last point (was c93804d6) — PDF. RM9.367: remove duplicate φ6000 (was f04f6e01)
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
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was f99436e7) — PDF
    "9a1dbc577ce8f9e9f192257cf3630d4c8d20d1cf6afac408b8aa6f0ce001a097",
  ],
  [
    "examples/imports.arch",
    // RM9.536: no line across a doorway; extents and view (was e37d05c4) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 185b3c42) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was e41a61f4) — DXF
    "7cceacbb614b3e97bab710e5f1ec50e5b7ec2599e733b3613e29d89ab4fe5919",
    // RM9.535: no box round a doorway (was 429f10b7) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 15372cf4) — PDF
    "4c38161b0b526c57c03564cedf3f542c402ce6ed73036d1cf50898c8089a1650",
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
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 5c943bdb) — PDF
    "b668b418b982f10f14f855f8a5da0723a01e0528c871f6a8ff949ed39f8573d6",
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
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was f7be4c8b) — PDF
    "a9b274cc26f6e506c0bafbe1c8dcb3c310a39de2ed116c4e04ac144119e9481e",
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
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was ca8f38d7) — PDF
    "912013f4ffdf3f6e4b54955f40c14e07de169de177307f509b724e1c1b2a7caf", // RM9.621: the wall-thickness figures leave the floor for one line of words (was d9b01361). RM9.367: remove duplicate R8000 and φ16000 (was 3448b3c5)
  ],
  [
    "examples/materials.arch",
    // RM9.536: no line across a doorway; extents and view (was dc163494) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 23b36765) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 8dbfc2c4) — DXF
    "2304afaaaeb81559d6098b7e34db6380849a50b2e818ff1504cf14c2ac3bc9ff", // RM9.621: the wall-thickness figures leave the floor for one line of words (was f5b1092e). RM9.424: the corner of two walls is mitred (was bbe38da7)
    // RM9.535: no box round a doorway, page at most 14,400 pt (was 86d35b75) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 21f49422) — PDF
    "367f059d316fce781c74a76a2da99a838de8d683eb6e65f316b5c4aec555f363", // RM9.621: the wall-thickness figures leave the floor for one line of words (was 84f8f9e3). RM9.424: the corner of two walls is mitred (was 52b38313)
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was 25c88a53)
  [
    "examples/museum-wing.arch",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was ee6babc7). RM9.536: no line across a doorway; extents and view (was dc855079) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 301184bc) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was ce301b53) — DXF
    "a099971e88f7eb362f48504aabf2249ee496e0ce524994cd05ba35621ec5218c",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was eee55566). RM9.535: no box round a doorway, page at most 14,400 pt (was c6f479fe) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was ed19303d) — PDF
    "da98cba87951eb4cd06c9bcd61be1ea4d415c2c56db85a06d97f0f7b6424c86a",
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was 1d60cb2c)
  [
    "examples/museum-wings.arch",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was a319a0cc). RM9.536: no line across a doorway; extents and view (was 1d234ef9) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 01e0d34d) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was ce0225ed) — DXF
    "cb408b4222599121136d1fd0214af6d56a0f4f21e7d44e8655d3173b71726df9",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 5c193b79). RM9.535: no box round a doorway, dashed line types, page at most 14,400 pt (was 1fabfde5) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 19bd5a14) — PDF
    "92aaf6c55b92e63a595bc14633209197da2b578c80ffcf535e007bafd5802315",
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was 0406c541)
  [
    "examples/museum.arch",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 5360b7f0). RM9.536: no line across a doorway; extents and view (was cd1321f0) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was af7a8a15) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 728163e7) — DXF
    "729eac12f6f58faa5d1b211e2b375327460fb5dbbcbb7db7a4c0c2b01c718073",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was d3a71c64). RM9.535: no box round a doorway, page at most 14,400 pt (was 81bbf59d) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 95a7db6b) — PDF
    "caee013cdfea1b5c4c02866b826eeaa5d1a8fe147c1471da1ce05ebda5c6ac33",
  ],
  [
    "examples/one-room.arch",
    // RM9.536: no line across a doorway; extents and view (was a266f59d) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 37f02ae8) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 4e083ca7) — DXF
    "17f5c4768e83efec88ba64f2f95983afff2b114b24576b995fbf0e967826eced",
    // RM9.535: no box round a doorway (was 457ef21b) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 6a219774) — PDF
    "9011ad3092c9a160be56c34f31f4c13e6bccfa8f5b2d2a9086bf2098268882f7",
  ],
  [
    "examples/parametric.arch",
    // RM9.536: no line across a doorway; extents and view (was b85b0384) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was a34efd49) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 31148033) — DXF
    "a238a4b92db112d9d8d63489d664a0c88f0e2791b80988e68cc404e48d98d553",
    // RM9.535: no box round a doorway, page at most 14,400 pt (was f4b17844) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 049e1f7b) — PDF
    "b624023a100f1cbc2e16165a1c75c71476d4757a316706acc24a38bb0743b1e7",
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
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 1ea4b4c7) — PDF
    "7b3d585fad5843714eeeffe0cfef6b8fb3fecc435490331d0a945ce286ee8f97",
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
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 8bc91ea8) — PDF
    "d748ef4a33afa035c422feddf066f868837e63bf47f30fb3a8c39ba123116ab9",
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
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 3e0798cc) — PDF
    "6d69233b3593ecd9bb7bfb76196fd33ad0d53586f8844ec0569f526306ce722c",
  ],
  [
    "examples/sheet-notes.arch",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 0170e0ba). RM9.536: no line across a doorway; extents and view (was 4369e301) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 5dcc0d0c) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was e345d09a) — DXF
    "cd479922383a765c658099337b7e756497bf8495e821066f40960b76ad01232f", // RM9.949 (was cff02637)
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 024cc64a). RM9.535: no box round a doorway, page at most 14,400 pt (was b783c5ae) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was e8e6b236) — PDF
    "12c84225f3c4196aef4c369bd7fdcc49273fae8a677af7c0668a495ae26194a2", // RM9.949 (was 1e6bf924)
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
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 3f26df45) — PDF
    "a6a842a3174bdd9038797ff99738182971e9fc18dc9fc8a76ab3518f5d37ccf3",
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
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was f3db511d) — PDF
    "ff037cd92eeb6b0889704ccdf139bbc351163cb345c95d1577c5ba114a72002d",
  ],
  [
    "examples/themed.arch",
    // RM9.536: no line across a doorway; extents and view (was 9e4d8403) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was cdb97cdd) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 5cb692f2) — DXF
    "fea59867f4f3cb69bad0312901c2e271bf55f22b633c55bfbb097ea633422bf4",
    // RM9.535: no box round a doorway (was a6e100d8) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was f4a5d85a) — PDF
    "b4683407cd053d20f60a36d444bdc91ca8805f92d629488182c09c2e59ec9f20",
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
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was d864f1a8) — PDF
    "3b90cea509011c1622f7834ca15bf462b28901810699d9adb302107f9c435588", // RM9.438: example source edited (was b963ba23)
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was b4a13fa5)
  [
    "examples/townhouse.arch",
    // RM9.299: fridge redrawn (was 7461e840) — DXF
    // RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was 8775f6cd). RM9.536: no line across a doorway; extents and view (was d4179a71) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was b1e5e7db) — DXF
    // RM9.641: live automatic wall thickness (was 0dd6de57) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 790e0853) — DXF
    "66966a287b45bfb47d51b0a9b5b134e22f2a1140b09e299defe79db240db4038", // RM9.949 (was 262b5446)
    // RM9.299: fridge redrawn (was 2c7d98cb) — PDF
    // RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was fb67d696). RM9.535: no box round a doorway, page at most 14,400 pt (was 71383548) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 424b49b5) — PDF
    "abda9b2d59fa68bcecb1179a61c429f8ac77820b0596462a4dd85f835910bd91", // RM9.949 (was 2a2bc84b)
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
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was c60c3be3) — PDF
    "874f7cd0bfb46c59700cfdc8842563faa1e1229720b2acf1b7743d235424fe3d",
  ],
  [
    "examples/turning-stair.arch",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 63546cc2). RM9.536: no line across a doorway; extents and view (was 680f5ac4) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 0d8f4139) — DXF
    // RM9.641: live automatic wall thickness (was 1d2e83b6) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was d6afe65a) — DXF
    "a4fcb362e994645e066801c89fb7d0473867a992de4e4a9d81b916977ffcec92",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was d72f4e7e). RM9.535: no box round a doorway, page at most 14,400 pt (was 80ce9315) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 84cc0e25) — PDF
    "e43182a79420e0d42032e8c4d6fb18f61fb0aa80e93dd9ed6ceeb21a6495d2ec",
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
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was d7dbe460) — PDF
    "ed781e3b497cf12cce42102ac2365a8f8ce4c58a95f9d736b8900fde862323fa",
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
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was f512f14d) — PDF
    "76e9d0f55bfbc21c5a39f0291eb3140297942bf7af8751818318623f0dedc0b5", // RM9.621: the wall-thickness figures leave the floor for one line of words (was fecf0692). RM9.438: example source edited (was 0eec74a0)
  ],
  [
    "test/fixtures/roof-planes/entry-canopy.arch",
    // RM9.536: no line across a doorway; extents and view (was eaf6a490) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 8ac2d1e7) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 4a65b9dd) — DXF
    "36ed60550dab1022308e566b99a2fa1be6f174a08442d0c7bae95adf3e80d018",
    // RM9.535: no box round a doorway (was 9d1431fb) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was f76b8930) — PDF
    "a0e4fef9676da1d51d8114c154fb1da4921e49f128d5bd1aa385be48cf932c3d",
  ],
  [
    "test/fixtures/roof-planes/gable-room.arch",
    // RM9.536: no line across a doorway; extents and view (was b8acfde6) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was d2fff950) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 84cd29ea) — DXF
    "5e52e6d9743f68bb59b4a69af6234cf267a2a4382d3c6aa0e174d9874cd6d600",
    // RM9.535: no box round a doorway (was 3688902c) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 4a64364b) — PDF
    "39b2b031d9b66edf4ae8411c9ace1634112d50a17ebc65bca3b9745bd964b466",
  ],
  [
    "test/fixtures/roof-planes/measured-living-room.arch", // RM9.210
    // RM9.536: no line across a doorway; extents and view (was dad4a40b) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 297f6b98) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 7232ae36) — DXF
    "47ec09e6f9cfd466d2aa8a54772f893bba38a94883a44719896f072e74e2af03",
    // RM9.535: no box round a doorway (was 37aa7f22) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 8f34563d) — PDF
    "37f9c5d625e77f7cacd6dab92fa00718c4093ee419cfadbf8d296b0fc0b58545",
  ],
  [
    "inline:gable-ceiling",
    // RM9.536: no line across a doorway; extents and view (was 1b6f4727) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 05cb3ddb) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was a2c610f2) — DXF
    "05811955c37a9a2e0a014534417c2d0805c5ef10ab061062043d8b48d7ccbaf8",
    // RM9.535: no box round a doorway (was 6b538665) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was b0fe5199) — PDF
    "2c3e6689c9749cce593c9c582e00a9a00b543809e47edb546eb3d2a89b38f9e4",
  ],
  [
    "inline:gable-ceiling-flat",
    // RM9.536: no line across a doorway; extents and view (was 1b6f4727) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 05cb3ddb) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was a2c610f2) — DXF
    "05811955c37a9a2e0a014534417c2d0805c5ef10ab061062043d8b48d7ccbaf8",
    // RM9.535: no box round a doorway (was 6b538665) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was b0fe5199) — PDF
    "2c3e6689c9749cce593c9c582e00a9a00b543809e47edb546eb3d2a89b38f9e4",
  ],
  [
    "inline:mono-ceiling-flat",
    // RM9.536: no line across a doorway; extents and view (was 5b59f182) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 94f9eda3) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 9bf733d2) — DXF
    "e8820a05adb3cd6f801c41e9dd5fea840e57ecdd92725563f5fe21624b1b583d",
    // RM9.535: no box round a doorway (was f0beabe7) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was fd94f142) — PDF
    "6b4c3202352e2727288898b3529fe2708e92a3bab57e6ad19af1ab23e6e37771",
  ],
  [
    "inline:constructed-section-degrees",
    // RM9.536: extents and view (was 193af530) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 51985d16) — DXF
    "afac1623c55655636e8af8791c7a592caf5e7a6bf56eee7cd52a07fcc09f2db1",
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 81b66262) — PDF
    "8bdfa4a74f0b6621f374443150bf6a8f7daf6dad2fd497c6896b21c156bc99d7",
  ],
  [
    "inline:polygon-rise",
    // RM9.536: no line across a doorway; extents and view (was 2d2b98dd) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was ad85767a) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was dee512be) — DXF
    "eb3838036cf0693bf167f01a89aa41510de4451488d1b84c5739fa64c52c6cdf",
    // RM9.535: no box round a doorway (was 40d2f71e) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 241c92f9) — PDF
    "909dc15e3273fbeeb1c3cde88ee98de29ca1de604ea06c973d750416265b015e",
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
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 00144f72) — PDF
    "f5f1fbd2ab73c48ef1856854436d51ae31d23fb795e1ba47924da3c8ccce9da5",
  ],
  [
    "inline:slope-reassigned-after-roof",
    // RM9.536: no line across a doorway; extents and view (was 61247eab) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 018c1c56) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was c97c761c) — DXF
    "57b03341c365548f1e73714ff3b9272f917050871ba11992df38431b753a295e",
    // RM9.535: no box round a doorway (was bec2003b) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was ce26eb0c) — PDF
    "0c7dfb1884f4846f9a039b6bad562bd8fe06363f26edcaa494c4d28cb9e9e7fa",
  ],
  [
    "inline:slope-called-after-roof",
    // RM9.536: no line across a doorway; extents and view (was abc4a0ba) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 861c2bbd) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was e7989d1b) — DXF
    "6f4aaa6df208a2ffe9a60cb8a74b782f31f24d0eb03d16c99f75efaeae48c3f8",
    // RM9.535: no box round a doorway (was 39ef726a) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 4128cbdd) — PDF
    "5f541f46d44c062a2b64d6e58c4e5612db2212f129be0d505154c2d9d197f866",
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
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 3bd554fc) — PDF
    "29af01c019bb3484c87fa38d0ce761d4ee36c5d663d4d1c3c90e04dc60979104",
  ],
  [
    "inline:collar-edge-snap",
    // RM9.536: extents and view (was 0d749388) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was fce0e2da) — DXF
    "6fbb13753f5ee446d6619e2c14cc266cf50d6160ac366c562b488be2658883a4",
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was c106d0ca) — PDF
    "65e4b5342624796c490d9287d98be258f0917cf49efe7a9444a14c86a3d91327",
  ],
  [
    "inline:attic-before",
    // RM9.536: extents and view (was 193af530) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 51985d16) — DXF
    "afac1623c55655636e8af8791c7a592caf5e7a6bf56eee7cd52a07fcc09f2db1",
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 81b66262) — PDF
    "8bdfa4a74f0b6621f374443150bf6a8f7daf6dad2fd497c6896b21c156bc99d7",
  ],
  [
    "inline:attic-flat-2000",
    // RM9.536: extents and view (was 193af530) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 51985d16) — DXF
    "afac1623c55655636e8af8791c7a592caf5e7a6bf56eee7cd52a07fcc09f2db1",
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 81b66262) — PDF
    "8bdfa4a74f0b6621f374443150bf6a8f7daf6dad2fd497c6896b21c156bc99d7",
  ],
  [
    "inline:attic-partition-void",
    // RM9.536: extents and view (was 99393791) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 96ecbf60) — DXF
    "af72b36de53eabaa472b139d8972b86baf23b4145ad260f63e3f926ec9769143", // RM9.510: a free wall end stops on its last point (was b6b4b62e).
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 7dec04d8) — PDF
    "153168c562ceb6b33ff4023f7004e7ced72982aac3b105b645969ca2311f8025", // RM9.510: a free wall end stops on its last point (was be0d8beb) — PDF
  ],
  [
    "inline:attic-partly-covered",
    // RM9.536: extents and view (was 2cb9b7c5) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 86549bf6) — DXF
    "29662e7fa106bc5a42d935a9f5d66533750f958a2e9f52e2622a1023f33b4602",
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 518eea28) — PDF
    "3cff6af46094c070b81d67dd18e43d0c8bdbfd2dd92c53d6c8a01dd13191027a",
  ],
  [
    "inline:woflv-no-use",
    // RM9.536: no line across a doorway; extents and view (was a1aae370) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 4e05997a) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 2f23351d) — DXF
    "2e55d9f3a4c7e71e1e76fff3c9a4e07afe593e7d7e685d6b431a9f11005adfe0",
    // RM9.535: no box round a doorway (was e13c6be0) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 2c82cd62) — PDF
    "dd15dbae9085d5d20264de6e39b32c15c5505d062fc85f93133906c69d9f553d",
  ],
  [
    "inline:woflv-storage",
    // RM9.536: no line across a doorway; extents and view (was b8acfde6) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was d2fff950) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 84cd29ea) — DXF
    "5e52e6d9743f68bb59b4a69af6234cf267a2a4382d3c6aa0e174d9874cd6d600",
    // RM9.535: no box round a doorway (was 3688902c) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 4a64364b) — PDF
    "39b2b031d9b66edf4ae8411c9ace1634112d50a17ebc65bca3b9745bd964b466",
  ],
  [
    "inline:woflv-terrace",
    // RM9.536: no line across a doorway; extents and view (was edf20163) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 4a08c1fc) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was f2525154) — DXF
    "4150d52a7fd4e05ecb6897dfaa9ab13ed572a9e4340d73edc5578137e482c240",
    // RM9.535: no box round a doorway (was 44163b82) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was bb5f945d) — PDF
    "0bac4defcc05d018a86e1bfcf7abd9305c10cd58664588cf826d8bd848cddc25",
  ],
  [
    "inline:woflv-stair",
    // RM9.536: no line across a doorway; extents and view (was af67df8b) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was fa2b3bcf) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 68c24397) — DXF
    "377c13bdb4cef2f49a8765e69a78e1b2a81bfe419903274dd8f7adc28b7f9429",
    // RM9.535: no box round a doorway (was 4260b041) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was ca18df38) — PDF
    "153aca6f5250ec136fa055fdbf40bf947086f3c8add260c5143b8139ef855117",
  ],
  [
    "inline:woflv-column",
    // RM9.536: no line across a doorway; extents and view (was 73c8af95) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was a2b490c5) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was a1f1248e) — DXF
    "e31722f569ca6574420eb57e13c6468976b4cf302157a9e4b591f1ac0e0220fe",
    // RM9.535: no box round a doorway (was 5b5fec4e) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 7c8f3581) — PDF
    "898fac7f1c5752d1adace73ad8104b0cd93efbcdb9747fcc225b44d6bb3c7e8c",
  ],
  [
    "inline:woflv-fireplace",
    // RM9.536: no line across a doorway; extents and view (was 075467e8) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 0133dd7f) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 8b1c635a) — DXF
    "615956098abbdb351f4c2073d4df256ba31eaa2c9ff4608be04c048b1ff0cf98",
    // RM9.535: no box round a doorway (was c398a38b) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 493a6809) — PDF
    "dc351997e1b9201a8c951d3107889fec3e5caaca098df3318191d99f824a994b",
  ],
  [
    "inline:woflv-raised",
    // RM9.536: no line across a doorway; extents and view (was b8acfde6) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was d2fff950) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 84cd29ea) — DXF
    "5e52e6d9743f68bb59b4a69af6234cf267a2a4382d3c6aa0e174d9874cd6d600",
    // RM9.535: no box round a doorway (was 3688902c) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 4a64364b) — PDF
    "39b2b031d9b66edf4ae8411c9ace1634112d50a17ebc65bca3b9745bd964b466",
  ],
  [
    "inline:woflv-attic-before",
    // RM9.536: extents and view (was 563998d9) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 191cb9a8) — DXF
    "f5636d607011a19f511567c3c26c42f17604b135cc435c33da7eb402e607f663",
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 3ee4a6eb) — PDF
    "bf2d93fe222e27b59ecd44366c95737839cdfaf33b35b878ff9d4700d0341a96",
  ],
  [
    "inline:woflv-attic-after",
    // RM9.536: extents and view (was 563998d9) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 191cb9a8) — DXF
    "f5636d607011a19f511567c3c26c42f17604b135cc435c33da7eb402e607f663",
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 3ee4a6eb) — PDF
    "bf2d93fe222e27b59ecd44366c95737839cdfaf33b35b878ff9d4700d0341a96",
  ],
  [
    "inline:woflv-partition",
    // RM9.536: extents and view (was ee251def) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was e2f05a36) — DXF
    "f4ff412de12a9629a53f42d8fa1a18ee16baab76e3b341c6abaf946f678ee605",
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was a518f03b) — PDF
    "16a4642d03a93acee107562f4c72b471fb15487b036519719c3321b89670b95f",
  ],
  [
    "inline:woflv-partly-covered",
    // RM9.536: extents and view (was e753dc6b) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was edfb3743) — DXF
    "ab7c2164852904241174a03030fe4f3acb205e4068251fc54f39a64c39ad0584",
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 09eb2100) — PDF
    "946bf599def2756b67c344a7cee78fc1695168adf6a0945a73565b6e87aa328f",
  ],
  [
    "inline:woflv-round-room",
    // RM9.536: extents and view (was be5b59d9) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 7d04d759) — DXF
    "a631db4747aa4b1d85f63f07d2f12b039f3806610cab7ed119ed458149d5f4e0",
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was ac5627b0) — PDF
    "a4cf448a189e2bbb722bd3b7b2600b38cebc906445e36f9bf1d3a8de9d2ba60c",
  ],
  [
    "inline:woflv-overlap",
    // RM9.536: no line across a doorway; extents and view (was 6e771169) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 95514bfe) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was da5a2345) — DXF
    "3c53b6e7741d58185d66dc2647acf7bad1f56f0bbeab2636290391d1740c5ffd",
    // RM9.535: no box round a doorway (was 75a1b108) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 2a22ea32) — PDF
    "df7084728dd729bf46e12c3703b55f34b63fe865f8812874d7b054fa2c179caa",
  ],
  [
    "inline:woflv-lift",
    // RM9.536: no line across a doorway; extents and view (was 2dfbcaa1) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was be0082bc) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was a551e659) — DXF
    "0a4644cf7be8fb012bc5974c257de4b1c1ce80182cda1ad9a9bf695574bd7b20",
    // RM9.535: no box round a doorway (was 4a73cfdf) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 64473395) — PDF
    "251cdc4929bbd8d52717ded1a4f318bbaec8c93a14e9efb174086f32c194040c",
  ],
  [
    "inline:woflv-escalator",
    // RM9.536: no line across a doorway; extents and view (was 9f70f19c) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 6c103313) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 20346c84) — DXF
    "72aad1a8987a5473ddad7bef8c670864c7baf33c74de465ba972115dd06d8a9f",
    // RM9.535: no box round a doorway (was 7a4503d6) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 501305ec) — PDF
    "6e4644b1b3cb410b614535aeb73aeadf64b9b4c9cd7d5dafc636daf6f9aeb054",
  ],
  [
    "inline:woflv-sliver",
    // RM9.536: no line across a doorway; extents and view (was 06772c60) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 7772c30d) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was c0470416) — DXF
    "1302346a85b8c1288207fa2c75e8db60834ef9d87242257727f7b8711796213d",
    // RM9.535: no box round a doorway (was cca731ea) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 64779c88) — PDF
    "0232e5d61ea378ae13f41258683b1897bc8d02671ce344c914cad97705f1f058",
  ],
  [
    "inline:woflv-l-stair",
    // RM9.536: extents and view (was 1af62f10) — DXF
    // RM9.667: round deducted stamps once (was 960e4a49).
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 79a526d7) — DXF
    "00577a978bcf8dec8c0fa9602837d62403005b62340e8481a4f2efb298e8f910",
    // RM9.667: round deducted stamps once (was 4e448a20).
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 35bf7aca) — PDF
    "3858e94da43c1c06b2ab4486143aafe2b633e0ef804be0d013586a900adbdf46",
  ],
  [
    "inline:woflv-column-in-wall",
    // RM9.536: extents and view (was 3a58978f) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was c2af4e96) — DXF
    "e6c6548c68933b8f42653f1b8770b2b5bdbf089810c10ee5583b9df841ec0564",
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 789139dd) — PDF
    "9071cfc0618506d8a6f5ea8d2a00e4826d41afef09a4a9d1748ca167620dc69f",
  ],
  [
    "inline:woflv-column-in-partition",
    // RM9.536: extents and view (was 032eca92) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was f253612e) — DXF
    "6b388f1cf2c96f0c367932b882f34ebf19d29809ddb7b021e13754d568ec66b5",
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 0e817a52) — PDF
    "a1dacd5afffcf84a1832e7eb4a698162d2a1f00dcebd977a5fbcd60123014c2e",
  ],
  [
    "inline:woflv-stair-in-partition",
    // RM9.536: extents and view (was 40805017) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 1b56ca0b) — DXF
    "b3151643a54e8f818364337cf9fafac2f3774ef38ee4c1fb1145e8e7ebc4e99a",
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 774ed464) — PDF
    "63979d1d1a648554cc153991a8fb5b8cafd26042484cfee5062b9a3c6551a74c",
  ],
  [
    "inline:woflv-column-on-floor",
    // RM9.536: extents and view (was 06cb9c66) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 5d83d693) — DXF
    "681564a07370c7d3a0b02483a83b9f910b79740a24f7ea5e5c3c167be5957d63",
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 5c65d5b2) — PDF
    "d840844ab0f4e173d38d4a0aa88190919eb4d3f0157e55b81e5f12d8fa833527",
  ],
  [
    "inline:woflv-pile-400",
    // RM9.536: extents and view (was 306de29a) — DXF
    // RM9.651: DXF stamps at 9.15 and 9.45 m² (was ffcdcdcc).
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 2623bc99) — DXF
    "9a6fab442af7bcee4939c1a355defe56c09d2c3516c8f75d7e007560b8e5defb",
    // RM9.651: PDF stamps at 9.15 and 9.45 m² (was 3684fef3).
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 4a8c0616) — PDF
    "e45f042ec1623bcc5ac9304873dd997bc64cc39c856359a7bf0e301137613720",
  ],
  [
    "inline:woflv-pile-720",
    // RM9.536: extents and view (was 090c967d) — DXF
    // RM9.651: DXF stamps at 9.15 and 9.45 m², plus 10.65 and 10.95 m² (was a3db29b5).
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 806457c7) — DXF
    "2059894d9fda9c51c09283418a57e35cf8f9f1534e5ed5362bcf99cde258913a",
    // RM9.651: PDF stamps at 9.15 and 9.45 m², plus 10.65 and 10.95 m² (was aaf096d4).
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 4984fada) — PDF
    "d4aac07e9e99fe26cccc3c0c7233f73627408f7aeb991e0d24571fac0061cebc",
  ],
  [
    "inline:woflv-turning-stair-roof",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 63546cc2). RM9.536: no line across a doorway; extents and view (was 680f5ac4) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 0d8f4139) — DXF
    // RM9.641: live automatic wall thickness (was 1d2e83b6) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was d6afe65a) — DXF
    "a4fcb362e994645e066801c89fb7d0473867a992de4e4a9d81b916977ffcec92",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was d72f4e7e). RM9.535: no box round a doorway, page at most 14,400 pt (was 80ce9315) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 84cc0e25) — PDF
    "e43182a79420e0d42032e8c4d6fb18f61fb0aa80e93dd9ed6ceeb21a6495d2ec",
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
// RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 1a0de90e).
const PDF_CONTENT = "db1f9d6daf28dd56e689928182a702be4921910d6bbef4f5a1f63a78b629735c"; // RM9.949 (was 37dd48b9); RM9.621: the wall-thickness figures leave the floor for one line of words (was 380817ef). RM9.609: hexagon-pavilion's east and west partitions run into the drum (was e0b5cc80). RM9.510: a free wall end stops on its last point (was 5be12b85). RM9.542: classroom-block alone (was c09a6b3c)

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
