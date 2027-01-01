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
    "4fdbd15807d43d189820a8f82825c119bd2bc890c4e8bdf09ac8aad84aa9107e",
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
    "fb1d2c577058f664335040806a2325c6ee7c4f06c3a205915d7dd22a6465040e",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 8de962ad). RM9.535: no box round a doorway, dashed line types, page at most 14,400 pt (was 407c70af) — PDF
    // RM9.630: parallel jambs on curved doorways (was 50374c89).
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 794921fb) — PDF
    "566ffbaf00c0aa299c1c73e4bf4296c022c8d126c348997fad8900f6bdd0125f",
  ],
  [
    "examples/attached.arch",
    // RM9.536: no line across a doorway; extents and view (was 856a7a69) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 70514fb7) — DXF
    "a90cbf6fae0eec9f5fd3ee12786db56b37b4c6e75ed5f78d84875529fffe4dfb",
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
    "1f8dec7513c8a167ccb4d321e2ed770340e7c17b67aa0838faa778ff9953dbd3",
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
    "a1eca81827a6e906093d8f616f65e67251e566c44b2e189fe8854e98ef05496d", // RM9.621: the wall-thickness figures leave the floor for one line of words (was 677bee6f). RM9.510: a free wall end stops on its last point (was 68631ad3). RM9.542: classroom-block's first pupil pan stands 25 mm along its wall (was 711a467c)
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
    "b045b34e9a424091a551ac06d3935f68691f558a0f44b43e0b5555a69a8e7dec",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was cfd55eb8). RM9.535: no box round a doorway, page at most 14,400 pt (was 3c5998d1) — PDF
    // RM9.667: round deducted stamps once (was 183aa118).
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 6387f0ce) — PDF
    "8edcfba99669f29b2a142cd7709cb0b95515c45f038741728c6a491a7f5c4113",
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
    "726282be99019e10850e92754ff8551e57ca09d7445b4f7843bae3425d4d8858",
    // RM9.299: fridge redrawn (was 6686358a) — PDF
    // RM9.299: bunk_bed and crib redrawn (was 1f6235e1) — PDF
    // RM9.535: no box round a doorway, page at most 14,400 pt (was f64d14cc) — PDF
    // RM9.347: courtyard-family bedroom window moved along the wall (was fe0ee96d).
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 50df9416) — PDF
    "5150ace185118a50595de52cb76fa10d43c7e4429820b154f14d39283f38586c",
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
    "858905bb8c9c509357b361eaeaaf5564d39601bec986e792363202727ad54bc9",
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
    "b8e15435fdf2c6b56178378ade6b263aee302d0b28eb8d215358b279a3cad51b",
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
    "2f455186c4c4cb7ade760740e4ea4252f653ba12d28425fa902847c137383655", // RM1.5b: a printed negative half rounds away from zero (was 2baf785d)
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
    "cbf0a257c20403ad1822fdab1b0ccbb4fff065f78e40f7fa389c380f0d57f9f5", // RM9.621: the wall-thickness figures leave the floor for one line of words (was 191f627b). RM9.438: example source edited (was 59f7f50c)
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
    "a146d4631778a2f6f056491b75161ea030ab8c99c38ee0780c3bcf74f08a16d7", // RM9.609: hexagon-pavilion's east and west partitions run into the drum (was 5329f641). RM9.510: a free wall end stops on its last point (was 9f4aa5a8). RM9.367: remove duplicate φ6000 (was 114a888c)
    // RM9.535: no box round a doorway, page at most 14,400 pt (was eb81ceac) — PDF
    // RM9.630: parallel jambs on curved doorways (was 957db9f1).
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was b43ef80e) — PDF
    "c30770a6cdd507ec8070dfc6c08069216404b5123d9a3553ae75a573fe6699b9", // RM9.609: hexagon-pavilion's east and west partitions run into the drum (was e2b80d27). RM9.510: a free wall end stops on its last point (was c93804d6) — PDF. RM9.367: remove duplicate φ6000 (was f04f6e01)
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
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was f99436e7) — PDF
    "9a1dbc577ce8f9e9f192257cf3630d4c8d20d1cf6afac408b8aa6f0ce001a097",
  ],
  [
    "examples/imports.arch",
    // RM9.536: no line across a doorway; extents and view (was e37d05c4) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 185b3c42) — DXF
    "e41a61f41b95397125a801f73ae8a127ab301c568f13b0e80f4f99fa62e952db",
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
    "4dc376755ecb53d6f88fdf3a95bf6696c9daab5f0e7c6fd4cd7a7fbaf551aa09",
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
    "d9d3d56e4455e7a70414d776254b1614340a3b640465589f957dc22e989337c4",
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
    "c11961e31529c68f459d18a117dfaffaaffea3076de7d1876582e5cf18dd5728", // RM9.621: the wall-thickness figures leave the floor for one line of words (was 87ef0458). RM9.367: remove duplicate R8000 and φ16000 (was 90a868c8)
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
    "8dbfc2c4af3dee5e581cdb3ed61f3099ec089c6482cd6e9e83e3a00729b680e7", // RM9.621: the wall-thickness figures leave the floor for one line of words (was f5b1092e). RM9.424: the corner of two walls is mitred (was bbe38da7)
    // RM9.535: no box round a doorway, page at most 14,400 pt (was 86d35b75) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 21f49422) — PDF
    "367f059d316fce781c74a76a2da99a838de8d683eb6e65f316b5c4aec555f363", // RM9.621: the wall-thickness figures leave the floor for one line of words (was 84f8f9e3). RM9.424: the corner of two walls is mitred (was 52b38313)
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was 25c88a53)
  [
    "examples/museum-wing.arch",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was ee6babc7). RM9.536: no line across a doorway; extents and view (was dc855079) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 301184bc) — DXF
    "ce301b5358b2d3935fc62f4298f7b2eef73d9f5a372b0de839df280e261b8c19",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was eee55566). RM9.535: no box round a doorway, page at most 14,400 pt (was c6f479fe) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was ed19303d) — PDF
    "da98cba87951eb4cd06c9bcd61be1ea4d415c2c56db85a06d97f0f7b6424c86a",
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was 1d60cb2c)
  [
    "examples/museum-wings.arch",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was a319a0cc). RM9.536: no line across a doorway; extents and view (was 1d234ef9) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 01e0d34d) — DXF
    "ce0225ed7ee313200990c034d3dfb79ccd465d6b4af70cbed9526ced2d281950",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 5c193b79). RM9.535: no box round a doorway, dashed line types, page at most 14,400 pt (was 1fabfde5) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 19bd5a14) — PDF
    "92aaf6c55b92e63a595bc14633209197da2b578c80ffcf535e007bafd5802315",
  ],
  // RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was 0406c541)
  [
    "examples/museum.arch",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 5360b7f0). RM9.536: no line across a doorway; extents and view (was cd1321f0) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was af7a8a15) — DXF
    "728163e7cb6f588ce3ab965a9f934698f21730ee4afc05909667d3faf0690e86",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was d3a71c64). RM9.535: no box round a doorway, page at most 14,400 pt (was 81bbf59d) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 95a7db6b) — PDF
    "caee013cdfea1b5c4c02866b826eeaa5d1a8fe147c1471da1ce05ebda5c6ac33",
  ],
  [
    "examples/one-room.arch",
    // RM9.536: no line across a doorway; extents and view (was a266f59d) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 37f02ae8) — DXF
    "4e083ca7c55d03f722b47fc8ccfd8942406fd3836038fade5968d4dc6c609a45",
    // RM9.535: no box round a doorway (was 457ef21b) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 6a219774) — PDF
    "9011ad3092c9a160be56c34f31f4c13e6bccfa8f5b2d2a9086bf2098268882f7",
  ],
  [
    "examples/parametric.arch",
    // RM9.536: no line across a doorway; extents and view (was b85b0384) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was a34efd49) — DXF
    "31148033fc0e707a7c0945e983c818a2b32a6338ab392b58c3cc1cba878a3bc3",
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
    "d071b48143c4eeb3093b69d633325e0bd26b1e362d2961cc25fa3bf704ad4ec0",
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
    "af4aa4fbfc4babb51238e77d58ff8310b6996e620ff48e984b257bf9c5e0986c",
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
    "ef382dc7f84bc1577c4f4dad5493e9bb75ec87a0977b5458c0dd799383f34291",
    // RM9.299: fridge redrawn (was aedd1418) — PDF
    // RM9.535: no box round a doorway, dashed line types, page at most 14,400 pt (was e8cf7d1f) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 3e0798cc) — PDF
    "6d69233b3593ecd9bb7bfb76196fd33ad0d53586f8844ec0569f526306ce722c",
  ],
  [
    "examples/sheet-notes.arch",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 0170e0ba). RM9.536: no line across a doorway; extents and view (was 4369e301) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 5dcc0d0c) — DXF
    "e345d09a14b6a68f4bcffb4a0c75c91814db6c5a2e9aa5e4d36f6524e3156bf4",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 024cc64a). RM9.535: no box round a doorway, page at most 14,400 pt (was b783c5ae) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was e8e6b236) — PDF
    "1e6bf9247392665192053562ae1eecadc8e809ed24c9c67ffbb92d9a8428a198",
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
    "5af73b28406691d5d5f181e16987f0cd5f3b93b219f00ee5d354780fee0dda69",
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
    "5cb692f208be224f4abad9f1dd6bae549d71c15ee37a0db0765745099178d509",
    // RM9.535: no box round a doorway (was a6e100d8) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was f4a5d85a) — PDF
    "b4683407cd053d20f60a36d444bdc91ca8805f92d629488182c09c2e59ec9f20",
  ],
  [
    "examples/tiny-house.arch",
    // RM9.299: fridge redrawn (was b525afbb) — DXF
    // RM9.536: no line across a doorway; extents and view (was 5bcc0055) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 1d050fb8) — DXF
    "c38b30d44bf62283a54e44ab6469872c4dd9467827e6856bd2e97af4d176110b", // RM9.438: example source edited (was b64afb0e)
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
    "790e0853b5801899c711b358c27121193b93529783fe960774cd61fe4aaba6b0",
    // RM9.299: fridge redrawn (was 2c7d98cb) — PDF
    // RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was fb67d696). RM9.535: no box round a doorway, page at most 14,400 pt (was 71383548) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 424b49b5) — PDF
    "2a2bc84be9d3e7db33f012682ddb8d5080b7ca3655ac34448db90bbb5a831ffb",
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
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was c60c3be3) — PDF
    "874f7cd0bfb46c59700cfdc8842563faa1e1229720b2acf1b7743d235424fe3d",
  ],
  [
    "examples/turning-stair.arch",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 63546cc2). RM9.536: no line across a doorway; extents and view (was 680f5ac4) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 0d8f4139) — DXF
    // RM9.641: live automatic wall thickness (was 1d2e83b6) — DXF
    "d6afe65aa7439f7ec5c7b4ff2ded6f25cdab74afdf908f540a6f830b4d253705",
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
    "c37a10c0a04be21a7223fb4e633102ff4e30d0f4de5fa8333eac07b0c0475f01",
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
    "6d7f63a5d58040fd8e50e813eac8d52faf1d7393f849252fcace3ecc18e829d8", // RM9.621: the wall-thickness figures leave the floor for one line of words (was 44071e0b). RM9.438: example source edited (was 5eb468fd)
    // RM9.299: fridge redrawn (was b3ec0d78) — PDF
    // RM9.535: no box round a doorway, page at most 14,400 pt (was 54e86b1f) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was f512f14d) — PDF
    "76e9d0f55bfbc21c5a39f0291eb3140297942bf7af8751818318623f0dedc0b5", // RM9.621: the wall-thickness figures leave the floor for one line of words (was fecf0692). RM9.438: example source edited (was 0eec74a0)
  ],
  [
    "test/fixtures/roof-planes/entry-canopy.arch",
    // RM9.536: no line across a doorway; extents and view (was eaf6a490) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 8ac2d1e7) — DXF
    "4a65b9ddf70db8edb3d7e20e275b8b3fa8d35d1d4a13167ecde63928b7213e3e",
    // RM9.535: no box round a doorway (was 9d1431fb) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was f76b8930) — PDF
    "a0e4fef9676da1d51d8114c154fb1da4921e49f128d5bd1aa385be48cf932c3d",
  ],
  [
    "test/fixtures/roof-planes/gable-room.arch",
    // RM9.536: no line across a doorway; extents and view (was b8acfde6) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was d2fff950) — DXF
    "84cd29ea0da23fdc73e8b2a458e5b5488ade48c1bd2d432f0c0d9c0886125a47",
    // RM9.535: no box round a doorway (was 3688902c) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 4a64364b) — PDF
    "39b2b031d9b66edf4ae8411c9ace1634112d50a17ebc65bca3b9745bd964b466",
  ],
  [
    "test/fixtures/roof-planes/measured-living-room.arch", // RM9.210
    // RM9.536: no line across a doorway; extents and view (was dad4a40b) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 297f6b98) — DXF
    "7232ae3627097f2339492ee2e5a135c267071d38c587950a8e44d3f73018ac7b",
    // RM9.535: no box round a doorway (was 37aa7f22) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 8f34563d) — PDF
    "37f9c5d625e77f7cacd6dab92fa00718c4093ee419cfadbf8d296b0fc0b58545",
  ],
  [
    "inline:gable-ceiling",
    // RM9.536: no line across a doorway; extents and view (was 1b6f4727) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 05cb3ddb) — DXF
    "a2c610f2736d19be706f998ae0f1dbd9a0138b6f0a05ec3d344aa9cc6c57c1ae",
    // RM9.535: no box round a doorway (was 6b538665) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was b0fe5199) — PDF
    "2c3e6689c9749cce593c9c582e00a9a00b543809e47edb546eb3d2a89b38f9e4",
  ],
  [
    "inline:gable-ceiling-flat",
    // RM9.536: no line across a doorway; extents and view (was 1b6f4727) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 05cb3ddb) — DXF
    "a2c610f2736d19be706f998ae0f1dbd9a0138b6f0a05ec3d344aa9cc6c57c1ae",
    // RM9.535: no box round a doorway (was 6b538665) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was b0fe5199) — PDF
    "2c3e6689c9749cce593c9c582e00a9a00b543809e47edb546eb3d2a89b38f9e4",
  ],
  [
    "inline:mono-ceiling-flat",
    // RM9.536: no line across a doorway; extents and view (was 5b59f182) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 94f9eda3) — DXF
    "9bf733d2c4e9fa79c136a2f49bcd53ee0d9177fea22142256d1f2b098a1e7a7d",
    // RM9.535: no box round a doorway (was f0beabe7) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was fd94f142) — PDF
    "6b4c3202352e2727288898b3529fe2708e92a3bab57e6ad19af1ab23e6e37771",
  ],
  [
    "inline:constructed-section-degrees",
    // RM9.536: extents and view (was 193af530) — DXF
    "51985d16f671a6e00ae5ba482a371b512f8cd22e5f19881f8cdfb1d1753747b9",
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 81b66262) — PDF
    "8bdfa4a74f0b6621f374443150bf6a8f7daf6dad2fd497c6896b21c156bc99d7",
  ],
  [
    "inline:polygon-rise",
    // RM9.536: no line across a doorway; extents and view (was 2d2b98dd) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was ad85767a) — DXF
    "dee512bea7647b26a207ae49e86ff4533c0968a7534df125c523150d08836dd0",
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
    "165fe98bb6988ceb93313dd3e3dfa952665e5eed5d4e64cbf5daaece3fff3aef",
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 00144f72) — PDF
    "f5f1fbd2ab73c48ef1856854436d51ae31d23fb795e1ba47924da3c8ccce9da5",
  ],
  [
    "inline:slope-reassigned-after-roof",
    // RM9.536: no line across a doorway; extents and view (was 61247eab) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 018c1c56) — DXF
    "c97c761cee3668914da473718a452f307cc325de532a40526aa4d2d619d3beda",
    // RM9.535: no box round a doorway (was bec2003b) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was ce26eb0c) — PDF
    "0c7dfb1884f4846f9a039b6bad562bd8fe06363f26edcaa494c4d28cb9e9e7fa",
  ],
  [
    "inline:slope-called-after-roof",
    // RM9.536: no line across a doorway; extents and view (was abc4a0ba) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 861c2bbd) — DXF
    "e7989d1b041219aad451d9dd689954b249a7ded2645ca97c04595e2dd6cda429",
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
    "87c19b78af58a93c066aff24d1522aba0f54bfc63cbb0579023a25c558565e5a",
    // RM9.535: no box round a doorway (was 32dfa0c1) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 3bd554fc) — PDF
    "29af01c019bb3484c87fa38d0ce761d4ee36c5d663d4d1c3c90e04dc60979104",
  ],
  [
    "inline:collar-edge-snap",
    // RM9.536: extents and view (was 0d749388) — DXF
    "fce0e2da07170cda97be48efe88e841d115c25e2611be943fa86de65573e28c5",
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was c106d0ca) — PDF
    "65e4b5342624796c490d9287d98be258f0917cf49efe7a9444a14c86a3d91327",
  ],
  [
    "inline:attic-before",
    // RM9.536: extents and view (was 193af530) — DXF
    "51985d16f671a6e00ae5ba482a371b512f8cd22e5f19881f8cdfb1d1753747b9",
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 81b66262) — PDF
    "8bdfa4a74f0b6621f374443150bf6a8f7daf6dad2fd497c6896b21c156bc99d7",
  ],
  [
    "inline:attic-flat-2000",
    // RM9.536: extents and view (was 193af530) — DXF
    "51985d16f671a6e00ae5ba482a371b512f8cd22e5f19881f8cdfb1d1753747b9",
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 81b66262) — PDF
    "8bdfa4a74f0b6621f374443150bf6a8f7daf6dad2fd497c6896b21c156bc99d7",
  ],
  [
    "inline:attic-partition-void",
    // RM9.536: extents and view (was 99393791) — DXF
    "96ecbf60298b45b8bfb0ffcb40598ec043cffc793c918a309a1326d768978bb0", // RM9.510: a free wall end stops on its last point (was b6b4b62e).
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 7dec04d8) — PDF
    "153168c562ceb6b33ff4023f7004e7ced72982aac3b105b645969ca2311f8025", // RM9.510: a free wall end stops on its last point (was be0d8beb) — PDF
  ],
  [
    "inline:attic-partly-covered",
    // RM9.536: extents and view (was 2cb9b7c5) — DXF
    "86549bf673d52f429bc3b0b4078e6770e800233292af77b1c47dbc765dacc584",
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 518eea28) — PDF
    "3cff6af46094c070b81d67dd18e43d0c8bdbfd2dd92c53d6c8a01dd13191027a",
  ],
  [
    "inline:woflv-no-use",
    // RM9.536: no line across a doorway; extents and view (was a1aae370) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 4e05997a) — DXF
    "2f23351d7ec931ecd63f2657f887cb1f8a070a9ff8c70afada89b7dd0d756076",
    // RM9.535: no box round a doorway (was e13c6be0) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 2c82cd62) — PDF
    "dd15dbae9085d5d20264de6e39b32c15c5505d062fc85f93133906c69d9f553d",
  ],
  [
    "inline:woflv-storage",
    // RM9.536: no line across a doorway; extents and view (was b8acfde6) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was d2fff950) — DXF
    "84cd29ea0da23fdc73e8b2a458e5b5488ade48c1bd2d432f0c0d9c0886125a47",
    // RM9.535: no box round a doorway (was 3688902c) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 4a64364b) — PDF
    "39b2b031d9b66edf4ae8411c9ace1634112d50a17ebc65bca3b9745bd964b466",
  ],
  [
    "inline:woflv-terrace",
    // RM9.536: no line across a doorway; extents and view (was edf20163) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 4a08c1fc) — DXF
    "f25251542cb70ee338e34330790eb7d334483d792f7ca2dded9a7e897e2231e1",
    // RM9.535: no box round a doorway (was 44163b82) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was bb5f945d) — PDF
    "0bac4defcc05d018a86e1bfcf7abd9305c10cd58664588cf826d8bd848cddc25",
  ],
  [
    "inline:woflv-stair",
    // RM9.536: no line across a doorway; extents and view (was af67df8b) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was fa2b3bcf) — DXF
    "68c24397c9201e1f421e8cde427e50d11a44727ea5bc153727c03d73c5808658",
    // RM9.535: no box round a doorway (was 4260b041) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was ca18df38) — PDF
    "153aca6f5250ec136fa055fdbf40bf947086f3c8add260c5143b8139ef855117",
  ],
  [
    "inline:woflv-column",
    // RM9.536: no line across a doorway; extents and view (was 73c8af95) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was a2b490c5) — DXF
    "a1f1248ead52744e0258baf3226487c9beac03f59846baa165ce1ae19d5b58b3",
    // RM9.535: no box round a doorway (was 5b5fec4e) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 7c8f3581) — PDF
    "898fac7f1c5752d1adace73ad8104b0cd93efbcdb9747fcc225b44d6bb3c7e8c",
  ],
  [
    "inline:woflv-fireplace",
    // RM9.536: no line across a doorway; extents and view (was 075467e8) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 0133dd7f) — DXF
    "8b1c635a5d474fbcb1a450e2f04f4554fa553e0bf8bc6f4f27ca4f1942515ef7",
    // RM9.535: no box round a doorway (was c398a38b) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 493a6809) — PDF
    "dc351997e1b9201a8c951d3107889fec3e5caaca098df3318191d99f824a994b",
  ],
  [
    "inline:woflv-raised",
    // RM9.536: no line across a doorway; extents and view (was b8acfde6) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was d2fff950) — DXF
    "84cd29ea0da23fdc73e8b2a458e5b5488ade48c1bd2d432f0c0d9c0886125a47",
    // RM9.535: no box round a doorway (was 3688902c) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 4a64364b) — PDF
    "39b2b031d9b66edf4ae8411c9ace1634112d50a17ebc65bca3b9745bd964b466",
  ],
  [
    "inline:woflv-attic-before",
    // RM9.536: extents and view (was 563998d9) — DXF
    "191cb9a836a78fced79c628cef530fa7a9fc00f20bffcd851a969c052c6a8e65",
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 3ee4a6eb) — PDF
    "bf2d93fe222e27b59ecd44366c95737839cdfaf33b35b878ff9d4700d0341a96",
  ],
  [
    "inline:woflv-attic-after",
    // RM9.536: extents and view (was 563998d9) — DXF
    "191cb9a836a78fced79c628cef530fa7a9fc00f20bffcd851a969c052c6a8e65",
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 3ee4a6eb) — PDF
    "bf2d93fe222e27b59ecd44366c95737839cdfaf33b35b878ff9d4700d0341a96",
  ],
  [
    "inline:woflv-partition",
    // RM9.536: extents and view (was ee251def) — DXF
    "e2f05a3606c233a8247c3a1417280e7081c4c63fa50c0193bdee08ffc85ecd30",
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was a518f03b) — PDF
    "16a4642d03a93acee107562f4c72b471fb15487b036519719c3321b89670b95f",
  ],
  [
    "inline:woflv-partly-covered",
    // RM9.536: extents and view (was e753dc6b) — DXF
    "edfb374366a6d54abf2d27e871153f3cd8108958b97034fa623267301f98cfea",
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 09eb2100) — PDF
    "946bf599def2756b67c344a7cee78fc1695168adf6a0945a73565b6e87aa328f",
  ],
  [
    "inline:woflv-round-room",
    // RM9.536: extents and view (was be5b59d9) — DXF
    "7d04d7597456882123f0f2ce4437ef85052e336b339092c77a8f5d6aab655565",
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was ac5627b0) — PDF
    "a4cf448a189e2bbb722bd3b7b2600b38cebc906445e36f9bf1d3a8de9d2ba60c",
  ],
  [
    "inline:woflv-overlap",
    // RM9.536: no line across a doorway; extents and view (was 6e771169) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 95514bfe) — DXF
    "da5a23453183755227cee36c16875a3529767cd38016539e39bacb7e56d82f05",
    // RM9.535: no box round a doorway (was 75a1b108) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 2a22ea32) — PDF
    "df7084728dd729bf46e12c3703b55f34b63fe865f8812874d7b054fa2c179caa",
  ],
  [
    "inline:woflv-lift",
    // RM9.536: no line across a doorway; extents and view (was 2dfbcaa1) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was be0082bc) — DXF
    "a551e6597b1f570ce2a212d7f76b3d099a24fb7b98cfbbdfc1400994c1a93a4f",
    // RM9.535: no box round a doorway (was 4a73cfdf) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 64473395) — PDF
    "251cdc4929bbd8d52717ded1a4f318bbaec8c93a14e9efb174086f32c194040c",
  ],
  [
    "inline:woflv-escalator",
    // RM9.536: no line across a doorway; extents and view (was 9f70f19c) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 6c103313) — DXF
    "20346c84d88d9bded8caec1e51db937ec2d6c1f529f828aaf2792a0ac5fbe6d6",
    // RM9.535: no box round a doorway (was 7a4503d6) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 501305ec) — PDF
    "6e4644b1b3cb410b614535aeb73aeadf64b9b4c9cd7d5dafc636daf6f9aeb054",
  ],
  [
    "inline:woflv-sliver",
    // RM9.536: no line across a doorway; extents and view (was 06772c60) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 7772c30d) — DXF
    "c04704163166b30a7e46f1b0776576e1045305c86c4155b66bfefc85f1d50f11",
    // RM9.535: no box round a doorway (was cca731ea) — PDF
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 64779c88) — PDF
    "0232e5d61ea378ae13f41258683b1897bc8d02671ce344c914cad97705f1f058",
  ],
  [
    "inline:woflv-l-stair",
    // RM9.536: extents and view (was 1af62f10) — DXF
    // RM9.667: round deducted stamps once (was 960e4a49).
    "79a526d78862b008cd42fcd1f5f6a7502a1531789d7c66e8014a2264e738a887",
    // RM9.667: round deducted stamps once (was 4e448a20).
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 35bf7aca) — PDF
    "3858e94da43c1c06b2ab4486143aafe2b633e0ef804be0d013586a900adbdf46",
  ],
  [
    "inline:woflv-column-in-wall",
    // RM9.536: extents and view (was 3a58978f) — DXF
    "c2af4e9620ec9303a34239ca56ae0991aed8f873ac61ed4f8455ce18f1dffeb3",
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 789139dd) — PDF
    "9071cfc0618506d8a6f5ea8d2a00e4826d41afef09a4a9d1748ca167620dc69f",
  ],
  [
    "inline:woflv-column-in-partition",
    // RM9.536: extents and view (was 032eca92) — DXF
    "f253612ed2771228a909f04cf1a2202cd076fd3338a86c2b69c932349f5a8fd8",
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 0e817a52) — PDF
    "a1dacd5afffcf84a1832e7eb4a698162d2a1f00dcebd977a5fbcd60123014c2e",
  ],
  [
    "inline:woflv-stair-in-partition",
    // RM9.536: extents and view (was 40805017) — DXF
    "1b56ca0bd1c65e1a35ffc1164ef9c383006f1494a0544c256db00e575c508519",
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 774ed464) — PDF
    "63979d1d1a648554cc153991a8fb5b8cafd26042484cfee5062b9a3c6551a74c",
  ],
  [
    "inline:woflv-column-on-floor",
    // RM9.536: extents and view (was 06cb9c66) — DXF
    "5d83d693731343051174f895930f4880417ba4cf7d6adf9455b56e89a603bdde",
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 5c65d5b2) — PDF
    "d840844ab0f4e173d38d4a0aa88190919eb4d3f0157e55b81e5f12d8fa833527",
  ],
  [
    "inline:woflv-pile-400",
    // RM9.536: extents and view (was 306de29a) — DXF
    // RM9.651: DXF stamps at 9.15 and 9.45 m² (was ffcdcdcc).
    "2623bc9978c39d1adbefc3facd8f8c1902d9114203261e35b3e1bedf914ec830",
    // RM9.651: PDF stamps at 9.15 and 9.45 m² (was 3684fef3).
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 4a8c0616) — PDF
    "e45f042ec1623bcc5ac9304873dd997bc64cc39c856359a7bf0e301137613720",
  ],
  [
    "inline:woflv-pile-720",
    // RM9.536: extents and view (was 090c967d) — DXF
    // RM9.651: DXF stamps at 9.15 and 9.45 m², plus 10.65 and 10.95 m² (was a3db29b5).
    "806457c7d63cbd69526d93ff0e1a393d4cae15679af620e3270cdfe019d63d12",
    // RM9.651: PDF stamps at 9.15 and 9.45 m², plus 10.65 and 10.95 m² (was aaf096d4).
    // RM9.940: text sits where the PNG sets it, 0.159 em higher; nothing else moves (was 4984fada) — PDF
    "d4aac07e9e99fe26cccc3c0c7233f73627408f7aeb991e0d24571fac0061cebc",
  ],
  [
    "inline:woflv-turning-stair-roof",
    // RM9.621: the wall-thickness figures leave the floor for one line of words (was 63546cc2). RM9.536: no line across a doorway; extents and view (was 680f5ac4) — DXF
    // RM9.641: remove window masks and preserve ARC angles (was 0d8f4139) — DXF
    // RM9.641: live automatic wall thickness (was 1d2e83b6) — DXF
    "d6afe65aa7439f7ec5c7b4ff2ded6f25cdab74afdf908f540a6f830b4d253705",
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
const PDF_CONTENT = "37dd48b9b62ac175d885bfff766e32aa95d3dd6ec8c13e5f732126f985bd1882"; // RM9.621: the wall-thickness figures leave the floor for one line of words (was 380817ef). RM9.609: hexagon-pavilion's east and west partitions run into the drum (was e0b5cc80). RM9.510: a free wall end stops on its last point (was 5be12b85). RM9.542: classroom-block alone (was c09a6b3c)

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
