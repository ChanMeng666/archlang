/**
 * Measured digests several byte-identity laws read (card RM9.579), one row to a plan: change a row here and every law
 * that names it follows. A row moves only as `docs/testing.md` § 3 says, its reason in the comment above it
 * ("was" is the digest before). Keep the blank line between two rows: with it, branches that move different
 * plans merge without a conflict.
 */

import { digestTable } from "../helpers/digest-table.js";

/**
 * `liningDigest` (`test/helpers/roof-lining-law.ts`).
 */
export const LINING = digestTable("LINING", [
  ["b8a82cbd0301b1ca519eb0dd79dd587c1bc180e44ae7d75e88f3542568ff620b", "examples/accessible.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 254623ea)
  // RM9.630: parallel jambs on curved doorways (was 3efc2062).
  ["ed8e667e2f4d2cab01c560c1699d19917ba0b4cc059a254401f16b93b3eb62fd", "examples/aquarium.arch"],

  ["c693164adf32ccbf35c4b674c58d7d1d162f7eef6a5538c9ab52780aee053e1d", "examples/attached.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 0556782d). RM9.299: fridge redrawn (was c326ab08)
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was fa7f89f1).
  ["fe9d2255d37a8a8f05f42f85b72d12cdc386376fe85f0dc7826fc3e9658d1b4c", "examples/bungalow.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was d6fe58ce). RM9.510: a free wall end stops on its last point (was 7904b7f2); RM9.542: classroom-block's first pupil pan stands 25 mm along its wall (was 1711960d)
  ["e653ac593895454b1ca74f6f092c0c42bb03246c93cdbcc78c3c8cb2cfa8787b", "examples/classroom-block.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 22b3cccc)
  // RM9.667: round deducted stamps once (was a515bca8).
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 3d4e205a).
  ["356317c371be082c8249c55b4a45b9e5034b3eccb6c30ca143c6e0399b6d876b", "examples/clinic.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 7d1937ad). RM9.299: fridge redrawn (was dd8e14eb)
  ["02d868813aab589969ca5dc8e9bc33c33ef029a6f6ea0b0dc22c5611d86ed566", "examples/corner-cafe.arch"],

  // RM9.299: fridge redrawn (was 80a67b37); RM9.299: bunk_bed and crib redrawn (was 366eb181); RM9.613: a door onto a walled-in court is no entrance (was 63cd654c)
  // RM9.347: courtyard-family bedroom window moved along the wall (was 7df21a04).
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was cc80c3c8).
  ["f57efde03d09fc9d84aad2bfb2663b1bcf6eb887abce01295a989ceba35955a3", "examples/courtyard-family.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 63781f77). RM9.299: fridge redrawn (was 158c2c9e)
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 616a2b84).
  ["2cb07f8359ed6f1aae3a21c18ef0bb7658e2f6ace7c5e55de6ff94febdf3389e", "examples/courtyard-house.arch"],

  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 2102abf1); RM9.299: the bidet redrawn (was 5156cf3a); RM9.299: vanity redrawn (was 51043567)
  ["906c22fc8a5d389a3f21860c4526c98af7f5de75eb1cf672cab2438fc59dfd6d", "examples/furnished-flat.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 0fbfb78a)
  // RM9.667: round deducted stamps once (was 027e0217).
  // RM9.820: overall size rounded to 0.01 mm (was 53bfd057).
  ["ede58c8c66eb70debfe886a40c54ef4ae93d93ea4f74c0dacf056cd35d256819", "examples/gallery-l.arch"],

  // RM9.299: dryer, fridge redrawn (was 99b22d07); RM9.299: the bicycle redrawn (was a8fffe66)
  // RM9.667: round deducted stamps once (was f3b6080d).
  // RM9.735: pool fence over lawn (was 0c5e5c66).
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 72007860).
  ["d9d762acfc2965790af5212e7340339d8ea7bffc7a3ca8d5f4e93f84bb71a74d", "examples/garden-house.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 8952df03). RM9.438: example source edited (was bbb8682a); RM9.299: fridge redrawn (was a9d0f332)
  ["39f7f3563a8651f51044f3379d8bd2e362b77e139f39c8c0481048124eef11e8", "examples/garden-loft.arch"],

  // RM9.609: hexagon-pavilion's east and west partitions run into the drum (was 9f8a9c4e). RM9.510: a free wall end stops on its last point (was b8537075); RM9.367: remove duplicate φ6000 (was 5ae99dd9)
  // RM9.630: parallel jambs on curved doorways (was f9914556).
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was fcdc103e).
  // RM9.1120: hexagon-pavilion's witness lines start at its corners (was 7937c961).
  ["fe4b8585be178296cad59dfbd3c4e6fb29a87c68e3eff789dd1fb3e1b91221ee", "examples/hexagon-pavilion.arch"],

  // RM9.1013: a `sofa_l` is checked by the L it draws (was cff371e0). RM9.621: the wall-thickness figures leave the floor for one line of words (was 6a32c0df). RM9.299: dishwasher, dryer, fridge redrawn (was 7852702a)
  // RM9.936 (RM-D487, was be43ad72): hillside-villa's garage is 200 mm short of two bays and says `expect`.
  // RM9.949 (was 0a661fe0): a sliding door is read by its one moving panel, or the example door changed.
  // RM9.820 (was 0a661fe0): overall size rounded to 0.01 mm.
  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was 7902b083).
  // RM9.1069: the opening over a stair is drawn over it (was a07a235a).
  ["6be91de867606a54f9b9e441104b48537d98f34eaf0a1e701bdd90b0f7f00c2b", "examples/hillside-villa.arch"],

  ["482f8a845cc6d397ae64ea2dab999e03d0e9719eccfe4146bac65f71fc1524ce", "examples/imports.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 971f1173)
  // RM9.347: knob-flat bedroom window moved to the right wall (was 94e5a639).
  ["a60f2c57abde716213312ded97c6d1b7282f6532f621a68073413bb8afa5912d", "examples/knob-flat.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was b41de9ad). RM1.5b: the north arrow's last decimal rounds a half away from zero (was 69c717a3); RM9.299: fridge redrawn (was 0b88dc17)
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was f94c3d08).
  ["f9ace876c44e7d05403a2f77b9b8c1f8719c0eda375c79e7566c3d6eea8b345d", "examples/laneway-house.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 9dbead91). RM9.367: remove duplicate R8000 and φ16000 (was dcc2cbe0); RM9.299: fridge redrawn (was 0dd9f903)
  // RM9.630: parallel jambs on curved doorways (was d84e5d56).
  ["c62129fd50ffb1596293c88674b677081209244aa79c511cc3c9573b1d94cac2", "examples/library.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was cd0820f0). RM9.424: the corner of two walls is mitred (was 346d7bc0); RM9.460: bbox_outer follows the drawn corner; owner agreed 2026-12-25 (was f767bb99)
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was c259ff46).
  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was 496b0d47).
  ["ba4222a076e32e29f194cba1ab6dc8445913affd202abfafab3b5600929758b2", "examples/materials.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 65d55eba)
  ["60249789d0aad38db9667763baa80703e654eaa27ec04cbe7797effdb8edee70", "examples/museum-wing.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 13bb7efc). RM1.3c: museum-wings' two main leaves are one doorway (was 1b2c2360)
  ["09bcad90041227c3b4976b05d612339400d67d5b87b05cff88f7a6f267888aaa", "examples/museum-wings.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 2e078836)
  ["6aac2425b1f06db570d86dba918f6561402c3ada20120e6e384cac475823d1e0", "examples/museum.arch"],

  ["acea3068233d3e12346d31d042ca44773ed9b42247eed137e2249a66dc6ddf74", "examples/one-room.arch"],

  ["fea07eb342057fe7f6bcd3cafe956617acf9881c69e2bb9847741614228ae9f1", "examples/parametric.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was eeee7d85). RM9.299: fridge redrawn (was 31b80a3b)
  // RM9.667: round deducted stamps once (was 0acf7bf7).
  ["8575d036df2d4575602897842e32d2540aedbfe6766bf80d5f2c10cfe008b4d4", "examples/practice-office.arch"],

  // RM9.299: fridge redrawn (was a238cea9)
  ["a38cea5066ab7f5f94a558b29c824014a1733c79d703fbac8776b0fba8cd7f7c", "examples/relational.arch"],

  // RM9.299: fridge redrawn (was 6e7210d0)
  ["b4ace808ae1e6111abb58479acb03aa37244b90862e6abe3f49c72d343f9e8ef", "examples/remodel.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was fdcaf7c6)
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 6a349717).
  ["49dca3610ed2127457588d176f1f58e133889e2af6c4746ab69309a3ddf365df", "examples/sheet-notes.arch"],

  // RM9.299: fridge redrawn (was 9db92264)
  ["801ad2e1649925be60fa04c8a80d3c028c4eaaa7d06cd2551726c9916d86d03f", "examples/studio.arch"],

  // RM1.5b: the north arrow's last decimal rounds a half away from zero (was c3ce52b7); RM9.299: fridge redrawn (was 40188b78)
  // RM9.667: round deducted stamps once (was d71f0b08).
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 67c0c67f).
  ["a38abac175733f8384d06c027bf3658d88cc35282182fe0a41a30b32c4bf42a7", "examples/terrace-row.arch"],

  // RM1.5b: a printed negative half rounds away from zero (was 08dad9b0)
  ["db40e2889ad760277e0cd5af7446f1c66bb5a1ceb8c81b99e0cc9273c3ff359b", "examples/themed.arch"],

  // RM9.438: example source edited (was 4de50ecb); RM9.299: fridge redrawn (was d73c648e)
  ["734bc34c4508bf0a31866bfcee55e16079bdd4ecbc30d291ff9f81a7cdc2a3a8", "examples/tiny-house.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was 7ee57d72). RM9.299: fridge redrawn (was 77db1a84)
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 76585709).
  ["e24f28a528cb646376f6dae428e13c8b22a9e0160583d53f067678f4eab1cf0d", "examples/townhouse.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was e18a890b)
  // RM9.651: 65.475 m² rounds to 65.48 in the unpaid zone and adds 0.01 to both totals (was b3472250).
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 867a4fdf).
  ["a021d6e8bb402e02ee505a7cc2d5487633df6c26fd91eb3f7cdef4eb84702065", "examples/transit-hall.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 82a8d684). RM9.516: a default sill is marked `sill_default` (was 492ef9ef)
  ["c27b91f47124d338b1ca263ad869a15f92a2d82f2ca6f117344264592b8b493d", "examples/turning-stair.arch"],

  // RM9.299: fridge redrawn (was 343ea614)
  ["3a50d7b870612531d55fd208c7311581ec55c8a8e45e2071d6e49deddb85afda", "examples/two-bed.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 3e83af1d). RM9.516: a default sill is marked `sill_default` (was c1d1f3f0); RM9.438: example source edited (was e97dc128); RM9.299: fridge redrawn (was 0f949708)
  ["09699ca0adb0a9200282b16effebac8100900c64c31577d0166fdcd273de8ed4", "examples/two-storey.arch"],
]);
