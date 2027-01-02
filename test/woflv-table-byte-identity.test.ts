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
    // RM9.914: colours and pens come before the path; the same operators and pixels (was 35e3b3b9) — PDF
    "08ce74485e6b98efa47e8ba0142986dadf6944609f91275a9fe2312f19199008",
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
    // RM9.914: colours and pens come before the path; the same operators and pixels (was 566ffbaf) — PDF
    "1c469b40b0e4d6fdd63ed79849b5a29da2f9e5b1757e7cdc3477c8a4b50e9e69",
  ],
  [
    "examples/attached.arch",
    // RM9.536: no line across a doorway; extents and view (was 856a7a69) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 70514fb7) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was a90cbf6f) — DXF
    "c2f16cb3e040c1260ae7d9742ddcea08db5fbf6b8ca07f86b0aef2bc8c416641",
    // RM9.535: no box round a doorway (was 6c55b829) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 67dc5a02) — PDF
    // RM9.914: colours and pens come before the path; the same operators and pixels (was c2e1d914) — PDF
    "9185e6945693c511d42afe8dd6ff7a1377da733222d5dae69ebc03ced4575da0",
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
    // RM9.914: colours and pens come before the path; the same operators and pixels (was b0019d54) — PDF
    "868a826b61b07c4c890d942611b879a7c2e8d1bcbe5198937729f53d3722032f",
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
    // RM9.914: colours and pens come before the path; the same operators and pixels (was 42ce76ff) — PDF
    "3eaf691169f9f3d1f4c35653eb5f9ae8e87aa637aafb992a70809c4020dc5adb", // RM9.621: the wall-thickness figures leave the floor for one line of words (was bde7296a). RM9.510: a free wall end stops on its last point (was 41d644f0) — PDF. RM9.542: its first pupil pan stands 25 mm along its wall (was d0171c4a) — PDF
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
    // RM9.914: colours and pens come before the path; the same operators and pixels (was 8edcfba9) — PDF
    "561f07c62d2fa83093c1e4342f7c0a2fbd73fcf60be04bb6a85c2a43c63a0df4", // RM9.949 (was 71d13786)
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
    // RM9.914: colours and pens come before the path; the same operators and pixels (was 40811e53) — PDF
    "340889dc38fd8af65ea81cb8065fdb9979eb7b6cf07dd36825f34b7207bdabf3",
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
    // RM9.914: colours and pens come before the path; the same operators and pixels (was 5150ace1) — PDF
    "efb5ae6de5bd542180a8c411671956a0a5b559bb64485efaebef4857ad93e034", // RM9.949 (was dcdf542e)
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
    // RM9.914: colours and pens come before the path; the same operators and pixels (was 9eb67967) — PDF
    "b5f72d03a9f2a21140e595a09aeb4d339a3f4fa641d1700a7fee525929f35056",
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
    // RM9.914: colours and pens come before the path; the same operators and pixels (was 91c77ce2) — PDF
    "ce7d60b79c414c3c530d7189a2276b1b81a04e1324a1f7e4bb6130416beb96a9",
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
    // RM9.914: colours and pens come before the path; the same operators and pixels (was 405c10d4) — PDF
    "843ee0aab3dba6f63c6c6028714967e41e615ffed283aaba70c4859e4678fd33",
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
    // RM9.914: colours and pens come before the path; the same operators and pixels (was 5715bafd) — PDF
    "c507bcf05f97b5f2e232f6c29012bca37b40ef758075c166422bf5ee5843d4b6",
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
    // RM9.914: colours and pens come before the path; the same operators and pixels (was 5e8f018f) — PDF
    "9e016ce5e147c5a181b418860a0e8061c7d430e6a56062717870523dd3fbfc0c", // RM9.621: the wall-thickness figures leave the floor for one line of words (was 300d7cdf). RM9.438: example source edited (was b5455276)
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was 8cb4971d)
  [
    "examples/hexagon-pavilion.arch",
    // RM9.536: no line across a doorway; extents and view (was 62e33d1d) — DXF
    // RM9.520 moves the block of a cased opening on an arc 1.7 mm onto it (was 2c06b5cf) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 88355c4f) — DXF
    // RM9.630: parallel jambs on curved doorways (was 88355c4f).
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was a146d463) — DXF
    // RM9.1120: hexagon-pavilion's witness lines start at its corners (was 5b8a443d).
    "89ce49f745df888ef7a45188f3b71a93376b7b719c7266a05d2000df81b33f06", // RM9.949 (was dcb1da29); RM9.609: hexagon-pavilion's east and west partitions run into the drum (was 5329f641). RM9.510: a free wall end stops on its last point (was 9f4aa5a8). RM9.367: remove duplicate φ6000 (was 114a888c)
    // RM9.535: no box round a doorway, page at most 14,400 pt (was eb81ceac) — PDF
    // RM9.630: parallel jambs on curved doorways (was 957db9f1).
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was b43ef80e) — PDF
    // RM9.914: colours and pens come before the path; the same operators and pixels (was c30770a6) — PDF
    // RM9.1120: hexagon-pavilion's witness lines start at its corners (was 6fbd52e7).
    "ad302f574a0bcd1dd20cbcf86ddd921e4cfaec2e150868bb2e4e9c7fd9231da1", // RM9.949 (was c356ea3a); RM9.609: hexagon-pavilion's east and west partitions run into the drum (was e2b80d27). RM9.510: a free wall end stops on its last point (was c93804d6) — PDF. RM9.367: remove duplicate φ6000 (was f04f6e01)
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
    // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was 2af5fdb2).
    "904b5cf6ca53ee8eaf98a15557123e4e3e2ab6543f4f77e537f3d0873ff5e316",
    // RM9.299: dishwasher, dryer, fridge redrawn (was 78b27ced) — PDF
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was db05432c). RM9.535: no box round a doorway, dashed line types, page at most 14,400 pt (was de2f9466) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was f99436e7) — PDF
    // RM9.914: colours and pens come before the path; the same operators and pixels (was 9a1dbc57) — PDF
    // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was fe36c033).
    "bc66228f57fe411110311047bb1013315c587739fa8040e477e7dc2d298ae722",
  ],
  [
    "examples/imports.arch",
    // RM9.536: no line across a doorway; extents and view (was e37d05c4) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 185b3c42) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was e41a61f4) — DXF
    "7cceacbb614b3e97bab710e5f1ec50e5b7ec2599e733b3613e29d89ab4fe5919",
    // RM9.535: no box round a doorway (was 429f10b7) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 15372cf4) — PDF
    // RM9.914: colours and pens come before the path; the same operators and pixels (was 4c38161b) — PDF
    "88f8e78f7375561b893d83c0cc473c074b353062972f9f692628a85041d41c46",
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
    // RM9.914: colours and pens come before the path; the same operators and pixels (was b668b418) — PDF
    "3f0e69277749c2c04343237cc74e3d71ce7d7682f65061dc2c9d23810da940e9",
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
    // RM9.914: colours and pens come before the path; the same operators and pixels (was a9b274cc) — PDF
    "e745cc6c7fc2122390064da2d4e6c719e27ea46bd8e355becbda176af7f42583",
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
    // RM9.914: colours and pens come before the path; the same operators and pixels (was 912013f4) — PDF
    // RM9.1070: the walls have their material, and nothing else moves (was d01e030f) — PDF
    "eae5bbc932d30adbd4aff4e5a294b06e270a9af134e1bfe560a7625b014ac635", // RM9.621: the wall-thickness figures leave the floor for one line of words (was d9b01361). RM9.367: remove duplicate R8000 and φ16000 (was 3448b3c5)
  ],
  [
    "examples/materials.arch",
    // RM9.536: no line across a doorway; extents and view (was dc163494) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 23b36765) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 8dbfc2c4) — DXF
    // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was 2304afaa).
    "57e2fbeefc14091ee5139dbcb20d2f5e1a347866e474ea6ecb8a96e2b4ec93ad", // RM9.621: the wall-thickness figures leave the floor for one line of words (was f5b1092e). RM9.424: the corner of two walls is mitred (was bbe38da7)
    // RM9.535: no box round a doorway, page at most 14,400 pt (was 86d35b75) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 21f49422) — PDF
    // RM9.914: colours and pens come before the path; the same operators and pixels (was 367f059d) — PDF
    // RM9.1070: the walls have their material, and nothing else moves (was dcd36d89) — PDF
    // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was ebe6cc13).
    "a0478d1f0b2651808863a1f2b646687d9c09a51a9be8643fb17ec25932bd0bdb", // RM9.621: the wall-thickness figures leave the floor for one line of words (was 84f8f9e3). RM9.424: the corner of two walls is mitred (was 52b38313)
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
    // RM9.914: colours and pens come before the path; the same operators and pixels (was da98cba8) — PDF
    "2c5916c9c57e8358cbb7725ca155918fc1e4dfc0ebca5cf766a61927f35a1f23",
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
    // RM9.914: colours and pens come before the path; the same operators and pixels (was 92aaf6c5) — PDF
    "11e29fea753323364708559265470c6d8c8bb56ed9d7d7951010a8407dbfdf9c",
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
    // RM9.914: colours and pens come before the path; the same operators and pixels (was caee013c) — PDF
    "b555abd611dcebe3a8d42f06e5d83928f46a2c4b4deeae5da2297c1b3551c4b3",
  ],
  [
    "examples/one-room.arch",
    // RM9.536: no line across a doorway; extents and view (was a266f59d) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 37f02ae8) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 4e083ca7) — DXF
    "17f5c4768e83efec88ba64f2f95983afff2b114b24576b995fbf0e967826eced",
    // RM9.535: no box round a doorway (was 457ef21b) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 6a219774) — PDF
    // RM9.914: colours and pens come before the path; the same operators and pixels (was 9011ad30) — PDF
    "89bd46a2d821493bee6040734a8abbe70fc3b32488d3f4daca77ed0563379408",
  ],
  [
    "examples/parametric.arch",
    // RM9.536: no line across a doorway; extents and view (was b85b0384) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was a34efd49) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 31148033) — DXF
    "a238a4b92db112d9d8d63489d664a0c88f0e2791b80988e68cc404e48d98d553",
    // RM9.535: no box round a doorway, page at most 14,400 pt (was f4b17844) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 049e1f7b) — PDF
    // RM9.914: colours and pens come before the path; the same operators and pixels (was b624023a) — PDF
    "4fc156542270b32a62e0527d4a5e547b4dedbef53cef358568ff888228d1d6f4",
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
    // RM9.914: colours and pens come before the path; the same operators and pixels (was 7b3d585f) — PDF
    "a254ebe4142e4211494488261e17dbef4113e2de9fccd94e001015051549b0af",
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
    // RM9.914: colours and pens come before the path; the same operators and pixels (was d748ef4a) — PDF
    "6342b3d8e597393e9e159e2247072d24059909b5b0d4f231bb231037a9d3a9df",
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
    // RM9.914: colours and pens come before the path; the same operators and pixels (was 6d69233b) — PDF
    "b2042a8a93b8e1527c15e7612f1cb3228b29f42afed1863e87fdb586ae5a22ef",
  ],
  [
    "examples/sheet-notes.arch",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 0170e0ba). RM9.536: no line across a doorway; extents and view (was 4369e301) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 5dcc0d0c) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was e345d09a) — DXF
    "cd479922383a765c658099337b7e756497bf8495e821066f40960b76ad01232f", // RM9.949 (was cff02637)
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 024cc64a). RM9.535: no box round a doorway, page at most 14,400 pt (was b783c5ae) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was e8e6b236) — PDF
    // RM9.914: colours and pens come before the path; the same operators and pixels (was 1e6bf924) — PDF
    "fb279ffe05837e64873ac5c98999e5f9303a510296e6e833371533c82acbd500", // RM9.949 (was c0502940)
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
    // RM9.914: colours and pens come before the path; the same operators and pixels (was a6a842a3) — PDF
    "5c405cd1b5f41b3616a320fcb6d878fd252727cf926ff79b1d391373843e48ea",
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
    // RM9.914: colours and pens come before the path; the same operators and pixels (was ff037cd9) — PDF
    "f153293a61c60ce2086f7109043548c7207e1f00c5849837145fd2993353361d",
  ],
  [
    "examples/themed.arch",
    // RM9.536: no line across a doorway; extents and view (was 9e4d8403) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was cdb97cdd) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 5cb692f2) — DXF
    "fea59867f4f3cb69bad0312901c2e271bf55f22b633c55bfbb097ea633422bf4",
    // RM9.535: no box round a doorway (was a6e100d8) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was f4a5d85a) — PDF
    // RM9.914: colours and pens come before the path; the same operators and pixels (was b4683407) — PDF
    // RM9.1070: the walls have their material, and nothing else moves (was 563c0b07) — PDF
    "9e543856b33b00d1bd46aec484d94c46e8ef0cc7a20ccc02cf36b53511cf6a62",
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
    // RM9.914: colours and pens come before the path; the same operators and pixels (was 3b90cea5) — PDF
    "8af41b6e1fd994d7c45744386bbb1322a3ef5f4042b10809cca34088e3c90377", // RM9.438: example source edited (was b963ba23)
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
    // RM9.914: colours and pens come before the path; the same operators and pixels (was 2a2bc84b) — PDF
    "9321cc2fef0876879a1975e173a10636a450e2efef0c9de0c874feee7089f136", // RM9.949 (was 577e9882)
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
    // RM9.914: colours and pens come before the path; the same operators and pixels (was 874f7cd0) — PDF
    // RM9.1070: the walls have their material, and nothing else moves (was fa16dca9) — PDF
    "0bb5877966e3c6b94f53fa670de4764139562d0a3d545f37340001c72176eddb",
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
    // RM9.914: colours and pens come before the path; the same operators and pixels (was e43182a7) — PDF
    "9f26988c57ca264250f914fdcae4eac7c396ddd1b76dbf2f8b48a1fbcaaf345e",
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
    // RM9.914: colours and pens come before the path; the same operators and pixels (was ed781e3b) — PDF
    "9973e163c050a8459683191515d46ae94ab6383c160b03a8051f446dd325ebe7",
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
    // RM9.914: colours and pens come before the path; the same operators and pixels (was 76e9d0f5) — PDF
    "eb453c55eb7f5e14bcd36204bac7a78d276e2f4716c44322f1a0a77750924e87", // RM9.621: the wall-thickness figures leave the floor for one line of words (was fecf0692). RM9.438: example source edited (was 0eec74a0)
  ],
  [
    "test/fixtures/roof-planes/entry-canopy.arch",
    // RM9.536: no line across a doorway; extents and view (was eaf6a490) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 8ac2d1e7) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 4a65b9dd) — DXF
    "36ed60550dab1022308e566b99a2fa1be6f174a08442d0c7bae95adf3e80d018",
    // RM9.535: no box round a doorway (was 9d1431fb) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was f76b8930) — PDF
    // RM9.914: colours and pens come before the path; the same operators and pixels (was a0e4fef9) — PDF
    "f890aad2fb5fea3c555ba4fd2621c63356979a9953bfe70a57e3ecca89801bc8",
  ],
  [
    "test/fixtures/roof-planes/gable-room.arch",
    // RM9.536: no line across a doorway; extents and view (was b8acfde6) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was d2fff950) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 84cd29ea) — DXF
    "5e52e6d9743f68bb59b4a69af6234cf267a2a4382d3c6aa0e174d9874cd6d600",
    // RM9.535: no box round a doorway (was 3688902c) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 4a64364b) — PDF
    // RM9.914: colours and pens come before the path; the same operators and pixels (was 39b2b031) — PDF
    "fb2491b3da590ff88c8e63aaaf6feb38311ae7b511f073cfc19991ddd907b4e1",
  ],
  [
    "test/fixtures/roof-planes/measured-living-room.arch", // RM9.210
    // RM9.536: no line across a doorway; extents and view (was dad4a40b) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 297f6b98) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 7232ae36) — DXF
    "47ec09e6f9cfd466d2aa8a54772f893bba38a94883a44719896f072e74e2af03",
    // RM9.535: no box round a doorway (was 37aa7f22) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 8f34563d) — PDF
    // RM9.914: colours and pens come before the path; the same operators and pixels (was 37f9c5d6) — PDF
    "22575fde54344ea5c1b73abfef166f296c796a0840487f57c2576c551fd1879e",
  ],
  [
    "inline:gable-ceiling",
    // RM9.536: no line across a doorway; extents and view (was 1b6f4727) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 05cb3ddb) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was a2c610f2) — DXF
    "05811955c37a9a2e0a014534417c2d0805c5ef10ab061062043d8b48d7ccbaf8",
    // RM9.535: no box round a doorway (was 6b538665) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was b0fe5199) — PDF
    // RM9.914: colours and pens come before the path; the same operators and pixels (was 2c3e6689) — PDF
    "f0618e13f7f74694e1d6089056e50bba4af728dbc429b24338ad3c3ee4572f5f",
  ],
  [
    "inline:gable-ceiling-flat",
    // RM9.536: no line across a doorway; extents and view (was 1b6f4727) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 05cb3ddb) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was a2c610f2) — DXF
    "05811955c37a9a2e0a014534417c2d0805c5ef10ab061062043d8b48d7ccbaf8",
    // RM9.535: no box round a doorway (was 6b538665) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was b0fe5199) — PDF
    // RM9.914: colours and pens come before the path; the same operators and pixels (was 2c3e6689) — PDF
    "f0618e13f7f74694e1d6089056e50bba4af728dbc429b24338ad3c3ee4572f5f",
  ],
  [
    "inline:mono-ceiling-flat",
    // RM9.536: no line across a doorway; extents and view (was 5b59f182) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 94f9eda3) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 9bf733d2) — DXF
    "e8820a05adb3cd6f801c41e9dd5fea840e57ecdd92725563f5fe21624b1b583d",
    // RM9.535: no box round a doorway (was f0beabe7) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was fd94f142) — PDF
    // RM9.914: colours and pens come before the path; the same operators and pixels (was 6b4c3202) — PDF
    "3ebbe0520ab5610771b3d1cf4c75899b397cad3619091712b42cfdaf670b4b8a",
  ],
  [
    "inline:constructed-section-degrees",
    // RM9.536: extents and view (was 193af530) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 51985d16) — DXF
    "afac1623c55655636e8af8791c7a592caf5e7a6bf56eee7cd52a07fcc09f2db1",
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 81b66262) — PDF
    // RM9.914: colours and pens come before the path; the same operators and pixels (was 8bdfa4a7) — PDF
    "0531f041556046466d2ca08bbdb273fe888a90c20b54ad2345a48a1bf14b88bc",
  ],
  [
    "inline:polygon-rise",
    // RM9.536: no line across a doorway; extents and view (was 2d2b98dd) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was ad85767a) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was dee512be) — DXF
    "eb3838036cf0693bf167f01a89aa41510de4451488d1b84c5739fa64c52c6cdf",
    // RM9.535: no box round a doorway (was 40d2f71e) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 241c92f9) — PDF
    // RM9.914: colours and pens come before the path; the same operators and pixels (was 909dc15e) — PDF
    "98f30f141c215a47ecbc47aa8d012a8b75c63535ba6d51664fcf7842d02bbbdb",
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
    // RM9.914: colours and pens come before the path; the same operators and pixels (was f5f1fbd2) — PDF
    "8b4c0fe805ce6a1aa117f52acfc0fce7a154493b17266d7531078e214561e638",
  ],
  [
    "inline:slope-reassigned-after-roof",
    // RM9.536: no line across a doorway; extents and view (was 61247eab) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 018c1c56) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was c97c761c) — DXF
    "57b03341c365548f1e73714ff3b9272f917050871ba11992df38431b753a295e",
    // RM9.535: no box round a doorway (was bec2003b) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was ce26eb0c) — PDF
    // RM9.914: colours and pens come before the path; the same operators and pixels (was 0c7dfb18) — PDF
    "0cbcb89c9c1f73c8e0ce54772794d68adf85167f33927604e2510eeff03ecda0",
  ],
  [
    "inline:slope-called-after-roof",
    // RM9.536: no line across a doorway; extents and view (was abc4a0ba) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 861c2bbd) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was e7989d1b) — DXF
    "6f4aaa6df208a2ffe9a60cb8a74b782f31f24d0eb03d16c99f75efaeae48c3f8",
    // RM9.535: no box round a doorway (was 39ef726a) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 4128cbdd) — PDF
    // RM9.914: colours and pens come before the path; the same operators and pixels (was 5f541f46) — PDF
    "007ccf64cff00e7825f0fb17cacaf0630dcb8a395bcbdf99e49a49918eb3160b",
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
    // RM9.914: colours and pens come before the path; the same operators and pixels (was 29af01c0) — PDF
    "4712a99252b0909490cf63d2d14d55d6bc6d4f8d5a0efacb6fc16b96db616057",
  ],
  [
    "inline:collar-edge-snap",
    // RM9.536: extents and view (was 0d749388) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was fce0e2da) — DXF
    "6fbb13753f5ee446d6619e2c14cc266cf50d6160ac366c562b488be2658883a4",
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was c106d0ca) — PDF
    // RM9.914: colours and pens come before the path; the same operators and pixels (was 65e4b534) — PDF
    "f2f76b3f7c59b030ed253a305d494e22c86e882cb07aceec64c8853ea7662d35",
  ],
  [
    "inline:attic-before",
    // RM9.536: extents and view (was 193af530) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 51985d16) — DXF
    "afac1623c55655636e8af8791c7a592caf5e7a6bf56eee7cd52a07fcc09f2db1",
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 81b66262) — PDF
    // RM9.914: colours and pens come before the path; the same operators and pixels (was 8bdfa4a7) — PDF
    "0531f041556046466d2ca08bbdb273fe888a90c20b54ad2345a48a1bf14b88bc",
  ],
  [
    "inline:attic-flat-2000",
    // RM9.536: extents and view (was 193af530) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 51985d16) — DXF
    "afac1623c55655636e8af8791c7a592caf5e7a6bf56eee7cd52a07fcc09f2db1",
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 81b66262) — PDF
    // RM9.914: colours and pens come before the path; the same operators and pixels (was 8bdfa4a7) — PDF
    "0531f041556046466d2ca08bbdb273fe888a90c20b54ad2345a48a1bf14b88bc",
  ],
  [
    "inline:attic-partition-void",
    // RM9.536: extents and view (was 99393791) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 96ecbf60) — DXF
    "af72b36de53eabaa472b139d8972b86baf23b4145ad260f63e3f926ec9769143", // RM9.510: a free wall end stops on its last point (was b6b4b62e).
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 7dec04d8) — PDF
    // RM9.914: colours and pens come before the path; the same operators and pixels (was 153168c5) — PDF
    "cb13245b588766d7c6da61b31de661b518f6f15d1c023ee084c96f242f46b263", // RM9.510: a free wall end stops on its last point (was be0d8beb) — PDF
  ],
  [
    "inline:attic-partly-covered",
    // RM9.536: extents and view (was 2cb9b7c5) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 86549bf6) — DXF
    "29662e7fa106bc5a42d935a9f5d66533750f958a2e9f52e2622a1023f33b4602",
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 518eea28) — PDF
    // RM9.914: colours and pens come before the path; the same operators and pixels (was 3cff6af4) — PDF
    "3732e8a6a61b12de10b5fd1f8a4823b4bfbd2445fd71cb35585fa62f17eb1c7e",
  ],
  [
    "inline:woflv-no-use",
    // RM9.536: no line across a doorway; extents and view (was a1aae370) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 4e05997a) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 2f23351d) — DXF
    "2e55d9f3a4c7e71e1e76fff3c9a4e07afe593e7d7e685d6b431a9f11005adfe0",
    // RM9.535: no box round a doorway (was e13c6be0) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 2c82cd62) — PDF
    // RM9.914: colours and pens come before the path; the same operators and pixels (was dd15dbae) — PDF
    "fff70aefa563feea75b56345ce19dbd6bd92e206b43a9e29202962782bbd491a",
  ],
  [
    "inline:woflv-storage",
    // RM9.536: no line across a doorway; extents and view (was b8acfde6) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was d2fff950) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 84cd29ea) — DXF
    "5e52e6d9743f68bb59b4a69af6234cf267a2a4382d3c6aa0e174d9874cd6d600",
    // RM9.535: no box round a doorway (was 3688902c) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 4a64364b) — PDF
    // RM9.914: colours and pens come before the path; the same operators and pixels (was 39b2b031) — PDF
    "fb2491b3da590ff88c8e63aaaf6feb38311ae7b511f073cfc19991ddd907b4e1",
  ],
  [
    "inline:woflv-terrace",
    // RM9.536: no line across a doorway; extents and view (was edf20163) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 4a08c1fc) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was f2525154) — DXF
    "4150d52a7fd4e05ecb6897dfaa9ab13ed572a9e4340d73edc5578137e482c240",
    // RM9.535: no box round a doorway (was 44163b82) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was bb5f945d) — PDF
    // RM9.914: colours and pens come before the path; the same operators and pixels (was 0bac4def) — PDF
    "81748e994c28add303fb50157ac1bd972e56de5b53bcc282d85ce6565863a346",
  ],
  [
    "inline:woflv-stair",
    // RM9.536: no line across a doorway; extents and view (was af67df8b) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was fa2b3bcf) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 68c24397) — DXF
    "377c13bdb4cef2f49a8765e69a78e1b2a81bfe419903274dd8f7adc28b7f9429",
    // RM9.535: no box round a doorway (was 4260b041) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was ca18df38) — PDF
    // RM9.914: colours and pens come before the path; the same operators and pixels (was 153aca6f) — PDF
    "ce5e98aaa45483ce3014851f6160fa1c091fbb9949954f89219bd1084af7f824",
  ],
  [
    "inline:woflv-column",
    // RM9.536: no line across a doorway; extents and view (was 73c8af95) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was a2b490c5) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was a1f1248e) — DXF
    "e31722f569ca6574420eb57e13c6468976b4cf302157a9e4b591f1ac0e0220fe",
    // RM9.535: no box round a doorway (was 5b5fec4e) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 7c8f3581) — PDF
    // RM9.914: colours and pens come before the path; the same operators and pixels (was 898fac7f) — PDF
    "7e4e4ed5692ea636ef36a573d2594a0d19bdff06ef45cda0953b7387c985bf4d",
  ],
  [
    "inline:woflv-fireplace",
    // RM9.536: no line across a doorway; extents and view (was 075467e8) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 0133dd7f) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 8b1c635a) — DXF
    "615956098abbdb351f4c2073d4df256ba31eaa2c9ff4608be04c048b1ff0cf98",
    // RM9.535: no box round a doorway (was c398a38b) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 493a6809) — PDF
    // RM9.914: colours and pens come before the path; the same operators and pixels (was dc351997) — PDF
    "2cb6a9c894d14312fa69eb0045f5abcf062a4eca5a7d555040244e06f9ac54b1",
  ],
  [
    "inline:woflv-raised",
    // RM9.536: no line across a doorway; extents and view (was b8acfde6) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was d2fff950) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 84cd29ea) — DXF
    "5e52e6d9743f68bb59b4a69af6234cf267a2a4382d3c6aa0e174d9874cd6d600",
    // RM9.535: no box round a doorway (was 3688902c) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 4a64364b) — PDF
    // RM9.914: colours and pens come before the path; the same operators and pixels (was 39b2b031) — PDF
    "fb2491b3da590ff88c8e63aaaf6feb38311ae7b511f073cfc19991ddd907b4e1",
  ],
  [
    "inline:woflv-attic-before",
    // RM9.536: extents and view (was 563998d9) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 191cb9a8) — DXF
    "f5636d607011a19f511567c3c26c42f17604b135cc435c33da7eb402e607f663",
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 3ee4a6eb) — PDF
    // RM9.914: colours and pens come before the path; the same operators and pixels (was bf2d93fe) — PDF
    "5048584348c56abf65c704eb910becb12fbd9d56c0debbb44f3560fa9b981617",
  ],
  [
    "inline:woflv-attic-after",
    // RM9.536: extents and view (was 563998d9) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 191cb9a8) — DXF
    "f5636d607011a19f511567c3c26c42f17604b135cc435c33da7eb402e607f663",
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 3ee4a6eb) — PDF
    // RM9.914: colours and pens come before the path; the same operators and pixels (was bf2d93fe) — PDF
    "5048584348c56abf65c704eb910becb12fbd9d56c0debbb44f3560fa9b981617",
  ],
  [
    "inline:woflv-partition",
    // RM9.536: extents and view (was ee251def) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was e2f05a36) — DXF
    "f4ff412de12a9629a53f42d8fa1a18ee16baab76e3b341c6abaf946f678ee605",
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was a518f03b) — PDF
    // RM9.914: colours and pens come before the path; the same operators and pixels (was 16a4642d) — PDF
    "41f29aaef35206626f552818bf90cb153ad6a6e3d505ad67c405ff17eeb63456",
  ],
  [
    "inline:woflv-partly-covered",
    // RM9.536: extents and view (was e753dc6b) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was edfb3743) — DXF
    "ab7c2164852904241174a03030fe4f3acb205e4068251fc54f39a64c39ad0584",
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 09eb2100) — PDF
    // RM9.914: colours and pens come before the path; the same operators and pixels (was 946bf599) — PDF
    "dd99322d0d992697cf8461f8c2512768600c1c149e705f251398058bf4f69a9a",
  ],
  [
    "inline:woflv-round-room",
    // RM9.536: extents and view (was be5b59d9) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 7d04d759) — DXF
    "a631db4747aa4b1d85f63f07d2f12b039f3806610cab7ed119ed458149d5f4e0",
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was ac5627b0) — PDF
    // RM9.914: colours and pens come before the path; the same operators and pixels (was a4cf448a) — PDF
    "ccb19eb4d363ea1b321acd881f73d9aae16ef6162096e9ef5210380df7fdae3f",
  ],
  [
    "inline:woflv-overlap",
    // RM9.536: no line across a doorway; extents and view (was 6e771169) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 95514bfe) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was da5a2345) — DXF
    "3c53b6e7741d58185d66dc2647acf7bad1f56f0bbeab2636290391d1740c5ffd",
    // RM9.535: no box round a doorway (was 75a1b108) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 2a22ea32) — PDF
    // RM9.914: colours and pens come before the path; the same operators and pixels (was df708472) — PDF
    "bc8c720399f71c388b97e92bea121cd534e44a1ef81c1b5de52b6d27bf3eb951",
  ],
  [
    "inline:woflv-lift",
    // RM9.536: no line across a doorway; extents and view (was 2dfbcaa1) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was be0082bc) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was a551e659) — DXF
    "0a4644cf7be8fb012bc5974c257de4b1c1ce80182cda1ad9a9bf695574bd7b20",
    // RM9.535: no box round a doorway (was 4a73cfdf) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 64473395) — PDF
    // RM9.914: colours and pens come before the path; the same operators and pixels (was 251cdc49) — PDF
    "901ea532d4c7053760011a23c61652776c16817cbf9b92c359ae023ef39606dd",
  ],
  [
    "inline:woflv-escalator",
    // RM9.536: no line across a doorway; extents and view (was 9f70f19c) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 6c103313) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 20346c84) — DXF
    "72aad1a8987a5473ddad7bef8c670864c7baf33c74de465ba972115dd06d8a9f",
    // RM9.535: no box round a doorway (was 7a4503d6) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 501305ec) — PDF
    // RM9.914: colours and pens come before the path; the same operators and pixels (was 6e4644b1) — PDF
    "f1130cb627303f24490463111ba9156f06500062c11d6c6f2779d5227b53b255",
  ],
  [
    "inline:woflv-sliver",
    // RM9.536: no line across a doorway; extents and view (was 06772c60) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 7772c30d) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was c0470416) — DXF
    "1302346a85b8c1288207fa2c75e8db60834ef9d87242257727f7b8711796213d",
    // RM9.535: no box round a doorway (was cca731ea) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 64779c88) — PDF
    // RM9.914: colours and pens come before the path; the same operators and pixels (was 0232e5d6) — PDF
    "a7a194862b67e8f47dcda6cbea3ac68ab18815304e54b3598ae7c3eec67a9473",
  ],
  [
    "inline:woflv-l-stair",
    // RM9.536: extents and view (was 1af62f10) — DXF
    // RM9.667: round deducted stamps once (was 960e4a49).
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 79a526d7) — DXF
    "00577a978bcf8dec8c0fa9602837d62403005b62340e8481a4f2efb298e8f910",
    // RM9.667: round deducted stamps once (was 4e448a20).
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 35bf7aca) — PDF
    // RM9.914: colours and pens come before the path; the same operators and pixels (was 3858e94d) — PDF
    "fa2884982469f8635f3774e10c0a8de017322355bdfe47225135d986951db48d",
  ],
  [
    "inline:woflv-column-in-wall",
    // RM9.536: extents and view (was 3a58978f) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was c2af4e96) — DXF
    "e6c6548c68933b8f42653f1b8770b2b5bdbf089810c10ee5583b9df841ec0564",
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 789139dd) — PDF
    // RM9.914: colours and pens come before the path; the same operators and pixels (was 9071cfc0) — PDF
    "a670eec705611f9a803cdea76087d3917647f62b0b7fd3700797d3e5e970851f",
  ],
  [
    "inline:woflv-column-in-partition",
    // RM9.536: extents and view (was 032eca92) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was f253612e) — DXF
    "6b388f1cf2c96f0c367932b882f34ebf19d29809ddb7b021e13754d568ec66b5",
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 0e817a52) — PDF
    // RM9.914: colours and pens come before the path; the same operators and pixels (was a1dacd5a) — PDF
    "aaada8e394fd5f723f57c942f0645d2500f4b3550cbbda5b3715f320215e86b0",
  ],
  [
    "inline:woflv-stair-in-partition",
    // RM9.536: extents and view (was 40805017) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 1b56ca0b) — DXF
    "b3151643a54e8f818364337cf9fafac2f3774ef38ee4c1fb1145e8e7ebc4e99a",
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 774ed464) — PDF
    // RM9.914: colours and pens come before the path; the same operators and pixels (was 63979d1d) — PDF
    "7b6225d85a2bd9f8d4a44c466d9b814f75b6a6e94035e1de59c8067c608e30ad",
  ],
  [
    "inline:woflv-column-on-floor",
    // RM9.536: extents and view (was 06cb9c66) — DXF
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 5d83d693) — DXF
    "681564a07370c7d3a0b02483a83b9f910b79740a24f7ea5e5c3c167be5957d63",
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 5c65d5b2) — PDF
    // RM9.914: colours and pens come before the path; the same operators and pixels (was d840844a) — PDF
    "6cc156c68e3ef503f36a2a6cc7ae281bdb52fbab8ebd1e13a53734b5e4ca32d9",
  ],
  [
    "inline:woflv-pile-400",
    // RM9.536: extents and view (was 306de29a) — DXF
    // RM9.651: DXF stamps at 9.15 and 9.45 m² (was ffcdcdcc).
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 2623bc99) — DXF
    "9a6fab442af7bcee4939c1a355defe56c09d2c3516c8f75d7e007560b8e5defb",
    // RM9.651: PDF stamps at 9.15 and 9.45 m² (was 3684fef3).
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 4a8c0616) — PDF
    // RM9.914: colours and pens come before the path; the same operators and pixels (was e45f042e) — PDF
    "f28b5b51ea4313b35327f3e250951ce91344e06b0c2469918b0f797d58a4c806",
  ],
  [
    "inline:woflv-pile-720",
    // RM9.536: extents and view (was 090c967d) — DXF
    // RM9.651: DXF stamps at 9.15 and 9.45 m², plus 10.65 and 10.95 m² (was a3db29b5).
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 806457c7) — DXF
    "2059894d9fda9c51c09283418a57e35cf8f9f1534e5ed5362bcf99cde258913a",
    // RM9.651: PDF stamps at 9.15 and 9.45 m², plus 10.65 and 10.95 m² (was aaf096d4).
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 4984fada) — PDF
    // RM9.914: colours and pens come before the path; the same operators and pixels (was d4aac07e) — PDF
    "9e73be8a3ac757ce0b918aa6f376d31fd774b8f43f2804008f14aa017208c686",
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
    // RM9.914: colours and pens come before the path; the same operators and pixels (was e43182a7) — PDF
    "9f26988c57ca264250f914fdcae4eac7c396ddd1b76dbf2f8b48a1fbcaaf345e",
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
// RM9.914: colours and pens come before the path; the same operators and pixels (was 37dd48b9).
// RM9.1070: the walls of four rows have their material, and nothing else moves (was a211e353).
// RM9.994: the thicker of two walls in line stops where a third meets them squarely (was 3cba4319).
// RM9.1120: hexagon-pavilion's witness lines start at its corners (was 36963047).
const PDF_CONTENT = "e45e410745d289d8a71a749172eb34b1eeca79fc27ed6684ae9de822bbd0ca11"; // RM9.949 (was c5514443); RM9.621: the wall-thickness figures leave the floor for one line of words (was 380817ef). RM9.609: hexagon-pavilion's east and west partitions run into the drum (was e0b5cc80). RM9.510: a free wall end stops on its last point (was 5be12b85). RM9.542: classroom-block alone (was c09a6b3c)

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
