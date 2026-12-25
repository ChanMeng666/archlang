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
    "a4129468e4aef62a1a4661fcd6c35e2993a3aa5274ae51542538c2087a3ca10e",
    "cf7fb6972b22487b9701f18d12f2ee48083ba4d1de4dd93e8724f7637e405f0b",
  ],
  [
    "examples/aquarium.arch",
    "13c2b00514d66592e6abbc715d171b51aee4a3e1287105c75e49a68257df767f", // RM9.520: two openings on arcs move 21 mm onto them (was d8653a51)
    "407c70afa15120acc29751a41035945494205309ad41a764481fbcecfd1eb8de",
  ],
  [
    "examples/attached.arch",
    "856a7a69e036bed60e0297f2e48bdb53a8a2bf27a6a790a2fe80d05aafa35324",
    "6c55b829cd7821f3432e5ab57c7f306de32459aab497f3196db34d19320f5781",
  ],
  [
    "examples/bungalow.arch",
    // RM9.299: fridge redrawn (was 0bb34a44) — DXF
    "f79a98bcd55d29c332ec9e1479d5d80f9aa872d8b14d38e3019886d3275bbbee",
    // RM9.299: fridge redrawn (was 3ace0f04) — PDF
    "4c668b99eea23e73094d022c2ce03c96ba92d25146a81daea90fd1b2c617d7cb",
  ],
  [
    "examples/classroom-block.arch",
    "3f4240d6aa027fd72d0f3b90037a0df214f1450d499f77b18cf6fdb7e58703cc",
    "d14627e56554a99601fdc7e602b7fe0e26662f517a698b2aebf409a5a88aafe5",
  ],
  [
    "examples/clinic.arch",
    "bb0307e881c6a16faa2a91394a1ee7cdac093cd9b53a31589c1a2fa52d30dcd0",
    "3c5998d1c1153f3e3db0e249df482dcee9093b6f871c124db2d3b7a2e4c74747",
  ],
  [
    "examples/corner-cafe.arch",
    // RM9.299: fridge redrawn (was 27dd0fd3) — DXF
    "8714677badb662380035d883bff4660c28ba487487065494058e47ad7f862b14",
    // RM9.299: fridge redrawn (was 4d62c3ac) — PDF
    "782d5e5699b16721bfca56b2f3369a792a9676df5588d391a04cad294193f08c",
  ],
  [
    "examples/courtyard-family.arch",
    // RM9.299: fridge redrawn (was fd419127) — DXF
    // RM9.299: bunk_bed and crib redrawn (was e50ba601) — DXF
    "23d176ceb64301d2362f8a0bf20827b1b7ea0aa0fc4f9eaffbf01578ee6721bd",
    // RM9.299: fridge redrawn (was 6686358a) — PDF
    // RM9.299: bunk_bed and crib redrawn (was 1f6235e1) — PDF
    "f64d14cc6ebf3ea88fd68efb2446a8fdc653a57de3af679c13bb6215314c37af",
  ],
  [
    "examples/courtyard-house.arch",
    // RM9.299: fridge redrawn (was 7b3ad1aa) — DXF
    "d2b9ae691a15d65602196a99846a8448fa0ace6cbf55ab67d2958095f1b9967e",
    // RM9.299: fridge redrawn (was ca7a1f2e) — PDF
    "5a476288f13e3441fb55c47c59c6c15c8ddb9615dcc8044dd0155e11f0632c0e",
  ],
  [
    "examples/furnished-flat.arch", // RM9.299: the bidet redrawn (was 9fcf88d7, 8eaec7df)
    // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 96af6ee5) — DXF
    // RM9.299: vanity redrawn (was 6fb73aab) — DXF
    "ccdebc3ed03f83d03b18bedd40cf10de7e2d2d5125d405d5011558eee70a5863",
    // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 46e94ca2) — PDF
    // RM9.299: vanity redrawn (was 87317e81) — PDF
    "65068111a0ac7f1cef62f47acf67b4f92cb5c12014059e2e4673adca911a9066",
  ],
  [
    "examples/gallery-l.arch",
    "26e63719053aff6ba399a5ad88e208cbbf54fafb27ac033e149f001f5a4dbf54",
    "c4e0ffabe68a9266a3a66bb81f3863fc2c8e1cce1d59f19a592df3f88293feef",
  ],
  [
    "examples/garden-house.arch", // RM9.299: the bicycle redrawn (was 24632571, 3351890f)
    // RM9.299: dryer, fridge redrawn (was 1e41e8e2) — DXF
    "ad9ad0a71d36afbb369adaf0cc00faeab484498070614e6badfec3b8c675a183",
    // RM9.299: dryer, fridge redrawn (was 47aeea63) — PDF
    "21a1705776b8007e9bd772968a591f75c09432f8fe2e81a9bb9ba1abb5b2de70",
  ],
  [
    "examples/garden-loft.arch",
    // RM9.299: fridge redrawn (was 7a20fc59) — DXF
    "3741f49d78dc032ec352fce41c717a437285d6810a25eb738361493c207f2b41", // RM9.438: example source edited (was 59f7f50c)
    // RM9.299: fridge redrawn (was db621a31) — PDF
    "9cc264ef79af082ba00baf90484e09a402bb80535b257322d6d84939ff38a1dc", // RM9.438: example source edited (was b5455276)
  ],
  [
    "examples/hexagon-pavilion.arch",
    "62e33d1d10f36f768462d1c9c842170a4453ab8914eb3479850668e68d2f136e", // RM9.367: remove duplicate φ6000 (was 114a888c)
    "eb81ceacf567413e553bde4d13116aff1309a807be6c63120a5e3f275e6cbaad", // RM9.367: remove duplicate φ6000 (was f04f6e01)
  ],
  [
    "examples/hillside-villa.arch",
    // RM9.299: dishwasher, dryer, fridge redrawn (was 1e309ce0) — DXF
    "9e3ee8b301ecb1792f9c45ba29b941bfc81147972f30f8356eeae5737c083cb6", // RM9.520: window_10 moves 28.3 mm onto its arc (was e738f4c9)
    // RM9.299: dishwasher, dryer, fridge redrawn (was 78b27ced) — PDF
    "de2f94661c32f5e39b01aae855defc58c425544f44ab391645ea6d8820edbd3b",
  ],
  [
    "examples/imports.arch",
    "e37d05c493d28710f71d5ceda0f3ff0415555c310f495461398e787eb081de96",
    "429f10b744dbd2dfa37f5d8b7bfb9b984dbe6111a609a5dfbcaf137bbe3da0cd",
  ],
  [
    "examples/knob-flat.arch",
    "6e320719267586822f1f25c414dd4a6bc0a129703c918a688554deba990571f2",
    "f2e2329392aee4fa343d3276f8cc8ce2b136214f6c2a3c3763e178e878cfdfb7",
  ],
  [
    "examples/laneway-house.arch",
    // RM9.299: fridge redrawn (was 4f1ee650) — DXF
    "2b51d13399f270e7ba92c963c907f9fb72c4acb767d16f5e9d894e78bb45a4d6",
    // RM9.299: fridge redrawn (was d0b1de8f) — PDF
    "283753f63f11315ec79d5e6e68d55526d19a491316a6aa62d1cf22632f696dbc",
  ],
  [
    "examples/library.arch",
    // RM9.299: fridge redrawn (was e80db5cf) — DXF
    "85ab7bee2c015bce3ad85fb61cc6740e1a8c386ffbe08dd8ccfd0cdbcabaca08", // RM9.367: remove duplicate R8000 and φ16000 (was 90a868c8)
    // RM9.299: fridge redrawn (was 3e3cf9ab) — PDF
    "b420e738633271f818d0b0c2a9b598cdeff327b3f64212927942c19b492eefd5", // RM9.367: remove duplicate R8000 and φ16000 (was 3448b3c5)
  ],
  [
    "examples/materials.arch",
    "dc16349481e940fe8f5e32b8ebd330fff127b6220c9a889c9d6800b8fe411078", // RM9.424: the corner of two walls is mitred (was bbe38da7)
    "86d35b757c4ce04df0a6739617ddf4bc0fc82e43e676826a5401397b3c1ae980", // RM9.424: the corner of two walls is mitred (was 52b38313)
  ],
  [
    "examples/museum-wing.arch",
    "dc8550796e69dd64a2cd2b5e1e5f55cbeeca435c80d9a507e83b621cc233acde",
    "c6f479fe2f33e3befb00db25069b3214eb17347a8957de02967c8cda0b6e7be6",
  ],
  [
    "examples/museum-wings.arch",
    "1d234ef929a145a4bf2321ccbcc11f26b0ce59c28312184e32e8c910a55077da",
    "1fabfde5d143191abb257bcb9785f9e66a0cfa87197445a3d8732aaa879ea140",
  ],
  [
    "examples/museum.arch",
    "cd1321f04fa57052ab3c505ae53c893b5b2e79d3aac9c36efb10e8eebc6e5f14",
    "81bbf59dc32590872637f6af5727331513a44318b06a9b7bebb07092ed2e10a3",
  ],
  [
    "examples/one-room.arch",
    "a266f59d6733dd89f53beda1304ccf619da0c32db784d9af307d3eb2cc65b9b1",
    "457ef21b3a0174885c87b5667a096c0086493f5095f28e7e445efc6d2f8b2efc",
  ],
  [
    "examples/parametric.arch",
    "b85b038419632e5c9b125542bdda486b1cda0eb18ecb3a146fe044dc788896bc",
    "f4b17844c94d71787a54cb2b73b84d64e217cf8faf902970da7502ca027b0f7c",
  ],
  [
    "examples/practice-office.arch",
    // RM9.299: fridge redrawn (was 8ebd88a1) — DXF
    "d3314251e60198accfec7b6bd446435c0dc197bf73e1cee805eb88ee22838f40",
    // RM9.299: fridge redrawn (was 5ef5c481) — PDF
    "32de14c96f104ec87bf988fae06a7b2b1c682ede9bfcb415d879448d1f8737af",
  ],
  [
    "examples/relational.arch",
    // RM9.299: fridge redrawn (was 913b5883) — DXF
    "bd380d0bfd98f5699861effed7caadd9bbcfb4f28f182af2c10fd9688be0f20b",
    // RM9.299: fridge redrawn (was 88b62702) — PDF
    "9644b507bc8a40d5d9a608bacbd79e203f9455b220ab349d2bc2e28d10796764",
  ],
  [
    "examples/remodel.arch",
    // RM9.299: fridge redrawn (was cf7d1b1c) — DXF
    "9bc9c03d142820cb74d51aab7df91333005facfe3520b3277acc535f8a8704a5",
    // RM9.299: fridge redrawn (was aedd1418) — PDF
    "e8cf7d1f6c105f597347d2522f59d9dabb02636ae6dd10b6fe9ef553de07e8aa",
  ],
  [
    "examples/sheet-notes.arch",
    "4369e301f8a230eb43c86f4580ffee4fe17feb157b85e9f391b829d150ec85bb",
    "b783c5aeaebb107cd43e8190992a5fcfa76fc9b0d1e75e541aeacc0228ae5cea",
  ],
  [
    "examples/studio.arch",
    // RM9.299: fridge redrawn (was f86d0c3f) — DXF
    "d65e6bc45cdef1ce8f6f17407a679bfa57ae1f09db33f934348e61a81c2157e9",
    // RM9.299: fridge redrawn (was 6e0b05ab) — PDF
    "3e022c8ffaf2f5df36094cfd2c25bcb248c51aab2895ec02d08be3df6e1f5f94",
  ],
  [
    "examples/terrace-row.arch",
    // RM9.299: fridge redrawn (was ae74fd13) — DXF
    "1beaa0371ac33df7edd07f40b8e3b739dab7bc8515c768405b5baaacf759930f",
    // RM9.299: fridge redrawn (was 379e78b4) — PDF
    "6f830389007a2f61a2bc21dc805cc6b03743c69f71bc431b6868728e03b88b40",
  ],
  [
    "examples/themed.arch",
    "9e4d8403096d85c2409837c8390efadf5cdd5fffacc7014aba7a588acaba91cd",
    "a6e100d8195a021de01bacffa7047ea3763c46880f9c539256e460594cc0a6ff",
  ],
  [
    "examples/tiny-house.arch",
    // RM9.299: fridge redrawn (was b525afbb) — DXF
    "5bcc005520f83275eab67ecd74cc8507f6fc1a50a1f6f3ec6b855aa77bc8b72e", // RM9.438: example source edited (was b64afb0e)
    // RM9.299: fridge redrawn (was ed34b5cf) — PDF
    "2283bfb13d29e9861ab0762a89983e83efa396a1792fe187bedfe8a88e300b3c", // RM9.438: example source edited (was b963ba23)
  ],
  [
    "examples/townhouse.arch",
    // RM9.299: fridge redrawn (was 7461e840) — DXF
    "d4179a7158339fd62a3725babeb4d644ef13392f3c347b9e5d99aee16ec919f4",
    // RM9.299: fridge redrawn (was 2c7d98cb) — PDF
    "71383548edddc9245f97cb14ede1623482747b3ca54f5257788dd264f8ac4a47",
  ],
  [
    "examples/transit-hall.arch",
    "f9348ac08b7e7c97975ffe804e2ee1bbedda72f8dbf379d362b2c4d61e1d0eb0",
    "772616a7807978f86103ad341897ed52b8cc3e64db530ed2923780c3ac25ed9f",
  ],
  [
    "examples/turning-stair.arch",
    "680f5ac41ef40354276a0a285ce6fa2b42a97e5c2fc8be8043f67d3689ceb4b1",
    "80ce93158fe84ff7f85a18d6da1a81f4903a97ac6c4c39cab694e3c897bdf79a",
  ],
  [
    "examples/two-bed.arch",
    // RM9.299: fridge redrawn (was e5aa6504) — DXF
    "22963798c6c6ac22c27ac563dbfd0c258212687435c7a5115f7b7dff8da15f3c",
    // RM9.299: fridge redrawn (was 4f98c16b) — PDF
    "ac48f795647e6b24d16d2b464045141a1d8229b6cee99bf9a04b2009ddabe3da",
  ],
  [
    "examples/two-storey.arch",
    // RM9.299: fridge redrawn (was f63da5fe) — DXF
    "fddd7b210d0509b0a381560af2dde15d4b801c9bd65a7cc32b9764fb1556d898", // RM9.438: example source edited (was 5eb468fd)
    // RM9.299: fridge redrawn (was b3ec0d78) — PDF
    "54e86b1f6fc6c205151b5376b2b210b7cd20ea1d9f80094d01b2bfc8bec59347", // RM9.438: example source edited (was 0eec74a0)
  ],
  [
    "test/fixtures/roof-planes/entry-canopy.arch",
    "eaf6a4909aa8e586bccec1b00822824caa586f47827388c8f1d73438b8a5409f",
    "9d1431fbb4d8f93a6d03b10afc0d15ddc6df3efaa479a9dfe9d23d679958690d",
  ],
  [
    "test/fixtures/roof-planes/gable-room.arch",
    "b8acfde6ae92e98418b13029501ec095a5266180a1a65144e3f45a6a8e5fa411",
    "3688902cd83a2371349135609c7699395e2538fd9e8220b90373d75a06cf72eb",
  ],
  [
    "test/fixtures/roof-planes/measured-living-room.arch", // RM9.210
    "dad4a40be2e3344f6d6ec3b43d2e5a33a9be9558f849ce49e0c9bb1628aba4d3",
    "37aa7f22d5474a647aa15b04ed039bd4166bc23803cda1ec7a6d75283c642e37",
  ],
  [
    "inline:gable-ceiling",
    "1b6f4727a16bb71dfc19229d6340e98475d698a271ed7d9528caab4929fd7d7c",
    "6b5386657a88c0002d774df4df43218ae374b09b42332baf5a9b9b752af7d10f",
  ],
  [
    "inline:gable-ceiling-flat",
    "1b6f4727a16bb71dfc19229d6340e98475d698a271ed7d9528caab4929fd7d7c",
    "6b5386657a88c0002d774df4df43218ae374b09b42332baf5a9b9b752af7d10f",
  ],
  [
    "inline:mono-ceiling-flat",
    "5b59f182bde7c6118b0bc83b6ff1961fb21209d425b3c23ea059f85c3d52c256",
    "f0beabe7a343541b6d6a67bc36ffbb7ff56157a5527074e42e932065a6d2b8f2",
  ],
  [
    "inline:constructed-section-degrees",
    "193af53032c5f63a97e12689fc8eeadfc0461f240ec899298bc0fb120033455c",
    "81b66262737b939ecb113d0a22403270a6c60be43faeb486dd8ef8b3be093941",
  ],
  [
    "inline:polygon-rise",
    "2d2b98dd692ad7fcb92b21c3e5ed298fdd9b773b7885858c5a965ad10988a868",
    "40d2f71ef4134bfda76e2beb17dd2026704611bb2b6c7b5115af8499401f8b1b",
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
    "9af2a948242e0bd83af747d7653c187d51c26c193603a3f74517ecdac084de77",
    "00144f72a8b6623f076a62d05183676975e1bf19afb550c86cb33457aa3f041c",
  ],
  [
    "inline:slope-reassigned-after-roof",
    "61247eaba5e09ba964be0d866fdbd6cbe24ea563bb85681c2f4e552948c983ec",
    "bec2003b149450f6aef2bb553e0b3bc264059d83762f0effe97c468241b6a2cb",
  ],
  [
    "inline:slope-called-after-roof",
    "abc4a0ba4b329a33024466082e5708bfeee2d63e76292e8ca33b077d5dce803b",
    "39ef726af380cfc8262cac89e1bc7681df5e262ecdfa9eae49947e155fc47de4",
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
    "0db77e98c6f4c0d986dae286476314ab584c880490e0e50393863099f00d611f",
    "32dfa0c1b8246fd886fa870ef9b832211bd6333039900d0e6a0cfaac739a57fa",
  ],
  [
    "inline:collar-edge-snap",
    "0d7493886e6db279ad7196bf890bc121c11d73b6edba9f312a41b6ec7f976430",
    "c106d0ca44b95fd600c0d5393222e9bab2d7ab7d6c821964631ebb81d4ea4efe",
  ],
  [
    "inline:attic-before",
    "193af53032c5f63a97e12689fc8eeadfc0461f240ec899298bc0fb120033455c",
    "81b66262737b939ecb113d0a22403270a6c60be43faeb486dd8ef8b3be093941",
  ],
  [
    "inline:attic-flat-2000",
    "193af53032c5f63a97e12689fc8eeadfc0461f240ec899298bc0fb120033455c",
    "81b66262737b939ecb113d0a22403270a6c60be43faeb486dd8ef8b3be093941",
  ],
  [
    "inline:attic-partition-void",
    "993937916692da958945c5c5e4e8408be17187f599d564d91ba76a89ff4f6ea2",
    "be0d8beb505667811373c23538667e25b07b658a53e405b354badf25838c9c34",
  ],
  [
    "inline:attic-partly-covered",
    "2cb9b7c577b7a60f60532a2430e3a2dbb307b6da33276c50a21b25f5e087c96b",
    "518eea28dcba3592b4a99799afb0e6b84eb4ffaf05b67d9f9323bc9fbe464bfe",
  ],
  [
    "inline:woflv-no-use",
    "a1aae37002393e6c59787599b3b73fb01d5c55d180ae239735488da938c6e530",
    "e13c6be08f57a59f68193d557be465079ca9c406289d7df03fd2c19067ec7264",
  ],
  [
    "inline:woflv-storage",
    "b8acfde6ae92e98418b13029501ec095a5266180a1a65144e3f45a6a8e5fa411",
    "3688902cd83a2371349135609c7699395e2538fd9e8220b90373d75a06cf72eb",
  ],
  [
    "inline:woflv-terrace",
    "edf2016367e3f877f9ab67aefdb010e80b6ed3b3a5588036e8ba4306531d807f",
    "44163b8285228e3d2190a3a1b8d4b592b3195bf51d1860031394234f9f91e508",
  ],
  [
    "inline:woflv-stair",
    "af67df8b1f16fab1f41d922eef50210cda5ebe566a4e64c4d2dc7ececb98e8f4",
    "4260b041d28a9b9df5499bf964dc260eefc2a2f04a2ee9397f5d8f5de99601dd",
  ],
  [
    "inline:woflv-column",
    "73c8af95dc8891d75f67d16090712f9fc43416fa320b1161a8f6b1f0805ada81",
    "5b5fec4e93bca2c735cd7341d3641ab7afcbebaf24f1b8de25fd690e88b02f22",
  ],
  [
    "inline:woflv-fireplace",
    "075467e8a5a3ad08a3e2b8a4e27ea230ff32567289d4353e1804a253da519c77",
    "c398a38bc51db553a1102a299168324aad32aad0f8c4b9bab2fe2b59f257226e",
  ],
  [
    "inline:woflv-raised",
    "b8acfde6ae92e98418b13029501ec095a5266180a1a65144e3f45a6a8e5fa411",
    "3688902cd83a2371349135609c7699395e2538fd9e8220b90373d75a06cf72eb",
  ],
  [
    "inline:woflv-attic-before",
    "563998d948324da789a1058ac12e38c5de6bbbdc6e482ec0821813df9a1e17ca",
    "3ee4a6eb27fb221691400f0454b26254aec25baea08d401e487e5927806d3210",
  ],
  [
    "inline:woflv-attic-after",
    "563998d948324da789a1058ac12e38c5de6bbbdc6e482ec0821813df9a1e17ca",
    "3ee4a6eb27fb221691400f0454b26254aec25baea08d401e487e5927806d3210",
  ],
  [
    "inline:woflv-partition",
    "ee251def41f41a3c6cdd510bd708c997d235605d2abe3886b71020b3d4b311ef",
    "a518f03b76c8fe09a8d0e5bdb9932523421a612dfc6003d8265f064371f88b6d",
  ],
  [
    "inline:woflv-partly-covered",
    "e753dc6bc77c7ae8a50fff76739c161d84b0e1803f289daaa9caf338107e38b0",
    "09eb2100b9d051a74d05f5ccb0d3ca65ed47b47fbed619317f27e5f6fd08a85c",
  ],
  [
    "inline:woflv-round-room",
    "be5b59d99755a5094d1a91b8b7d74c8884aba907b5ba289124ba371364c182ae",
    "ac5627b0b93e9312d967c1a9e8ec72b046d850732b1880fea68b47b870e4d44d",
  ],
  [
    "inline:woflv-overlap",
    "6e77116963385321178f4d5dea96f20d1bf2c36d47a7efc2297784b40ac17694",
    "75a1b10826f11fcf6416c311bc4e88f131df3b0bfba98a8638300cb64cbb7a6d",
  ],
  [
    "inline:woflv-lift",
    "2dfbcaa1c1f42dc582d40261db9551a2b7b7ad1ced6a3fa098d8e4ef3dcf6864",
    "4a73cfdf40a49b7576fb747fb1f6e1b7dba92893f18ac55860cc99f62636f083",
  ],
  [
    "inline:woflv-escalator",
    "9f70f19cf4cd3600b891e988916240449a0fa38ebd0081837820b1c669b1fa0a",
    "7a4503d609d4fb9b5331cb8f8ba8d2d14c9c779cfd47b29134b7a1325cd33697",
  ],
  [
    "inline:woflv-sliver",
    "06772c60208996c53e08fb57d5adce5aba00fcadb93e7707af6b5334f6fc5213",
    "cca731ea1140c0b97ee77dabf2d408535a6ab6f78fb21dd31340321efe9ff19c",
  ],
  [
    "inline:woflv-l-stair",
    "1af62f10d7529199dc3090905943b5b4e6c7a0debd3ead7862c2d622e7c0c4e2",
    "4e448a2066f4783942aa9dd47e5bb56ab80bbdd457e594a315c0804f4dcba65a",
  ],
  [
    "inline:woflv-column-in-wall",
    "3a58978ff1b1e9b6a2f5ebff5ebc2fcce5530c1a26ff8970d963623f25fce6a5",
    "789139ddb9b0e5c5b736a910b04f9401f539079169c168a6fe3e28cf533ed348",
  ],
  [
    "inline:woflv-column-in-partition",
    "032eca920a5db7a746a56e94972a2336e997bc538a6e1f303115e267a934b31b",
    "0e817a520a740a26805b4fabf50bc2237169aeba6b9e9159c12e537333d1c7ca",
  ],
  [
    "inline:woflv-stair-in-partition",
    "408050173a8a9cd4d4e3fe863d5f4afc43477abcdcf3ffe2ffd6f33c207ce552",
    "774ed4643f076c6e6454d7767719f3b3f7fd8f0d24329e05db709c0bc6bd97cd",
  ],
  [
    "inline:woflv-column-on-floor",
    "06cb9c665e5a37d70164695bcf5747ebcca136edee348235d01c014fccd4708f",
    "5c65d5b212cc6d4ff4e82665005ea8181cd15c64306981ec590b612f1a4952e4",
  ],
  [
    "inline:woflv-pile-400",
    "306de29a3df16315aaffd501c6f27e0faa5702c7f9becf851cdd5e69f7a930ef",
    "3684fef3558e5750161aa13f77bdd9866950f579783cee96c124fa7190d35993",
  ],
  [
    "inline:woflv-pile-720",
    "090c967ddbda16b783e5fbac41f95da6eee3cde626a4e55eb30fd5c34ee6b195",
    "aaf096d4b404d2c1c994925111ab29c40fbfff0cb2630310ea2035a8cd0b4756",
  ],
  [
    "inline:woflv-turning-stair-roof",
    "680f5ac41ef40354276a0a285ce6fa2b42a97e5c2fc8be8043f67d3689ceb4b1",
    "80ce93158fe84ff7f85a18d6da1a81f4903a97ac6c4c39cab694e3c897bdf79a",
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
