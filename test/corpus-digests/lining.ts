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
  // RM-D488: `detourRatio` counts from the door's inner wall face (was b8a82cbd).
  ["b3e50525661c5d57c35ba42b17dcbf269cd182e115bcbcf0fa212d1cb456a639", "examples/accessible.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 254623ea)
  // RM9.630: parallel jambs on curved doorways (was 3efc2062).
  ["ed8e667e2f4d2cab01c560c1699d19917ba0b4cc059a254401f16b93b3eb62fd", "examples/aquarium.arch"],

  ["c693164adf32ccbf35c4b674c58d7d1d162f7eef6a5538c9ab52780aee053e1d", "examples/attached.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 0556782d). RM9.299: fridge redrawn (was c326ab08)
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was fa7f89f1).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was fa7f89f1).
  ["c7e71de965eb8d899fa4d33d76b56aadfc724f8cc052920da6b6ecdf5a24bc4d", "examples/bungalow.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was d6fe58ce). RM9.510: a free wall end stops on its last point (was 7904b7f2); RM9.542: classroom-block's first pupil pan stands 25 mm along its wall (was 1711960d)
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was e653ac59).
  ["7b08aa9972f6b976b6767fcae034227e518a3331db5b2e48b63a6f3824b03713", "examples/classroom-block.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 22b3cccc)
  // RM9.667: round deducted stamps once (was a515bca8).
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 3d4e205a).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 3d4e205a).
  ["35b014e0b21ab1d7a9ff3bc88b893d76eb9ba3aff2c97eec656d28bbaeeaa166", "examples/clinic.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 7d1937ad). RM9.299: fridge redrawn (was dd8e14eb)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 02d86881).
  ["0109c2c518d4248d2264364e087f65ac2991bf3522fc6867f8d725e1b17b3410", "examples/corner-cafe.arch"],

  // RM9.299: fridge redrawn (was 80a67b37); RM9.299: bunk_bed and crib redrawn (was 366eb181); RM9.613: a door onto a walled-in court is no entrance (was 63cd654c)
  // RM9.347: courtyard-family bedroom window moved along the wall (was 7df21a04).
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was cc80c3c8).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was cc80c3c8).
  ["de4141584753cb1a16c03bf04e782f2004ef0ebe2125a48510a668d27f81eb47", "examples/courtyard-family.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 63781f77). RM9.299: fridge redrawn (was 158c2c9e)
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 616a2b84).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 616a2b84).
  ["8cc3c2096ab39136a5d60d84cf9af5a34f07ac75728f0ac61158bb7dac36fe19", "examples/courtyard-house.arch"],

  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 2102abf1); RM9.299: the bidet redrawn (was 5156cf3a); RM9.299: vanity redrawn (was 51043567)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 906c22fc).
  ["034c4a282e6970c83cd8ef3af5823bccad14c6d09689d3cf305717837fa5b327", "examples/furnished-flat.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 0fbfb78a)
  // RM9.667: round deducted stamps once (was 027e0217).
  // RM9.820: overall size rounded to 0.01 mm (was 53bfd057).
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 53bfd057).
  ["30e6dbc8e432d89b95a3d6799f8b0dbc02e24331288ca8fd953c90f360e748d5", "examples/gallery-l.arch"],

  // RM9.299: dryer, fridge redrawn (was 99b22d07); RM9.299: the bicycle redrawn (was a8fffe66)
  // RM9.667: round deducted stamps once (was f3b6080d).
  // RM9.735: pool fence over lawn (was 0c5e5c66).
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 72007860).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 72007860).
  ["548f6c65a8f9d788b51bb8808a9bc52855ef0e0e663bbc20948d2c52c69d03d3", "examples/garden-house.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 8952df03). RM9.438: example source edited (was bbb8682a); RM9.299: fridge redrawn (was a9d0f332)
  ["39f7f3563a8651f51044f3379d8bd2e362b77e139f39c8c0481048124eef11e8", "examples/garden-loft.arch"],

  // RM9.609: hexagon-pavilion's east and west partitions run into the drum (was 9f8a9c4e). RM9.510: a free wall end stops on its last point (was b8537075); RM9.367: remove duplicate φ6000 (was 5ae99dd9)
  // RM9.630: parallel jambs on curved doorways (was f9914556).
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was fcdc103e).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was fcdc103e).
  // RM9.1103: this example's sliding door writes `slide right` (was 9226e68d).
  ["6d7953330775d19f208b956549134de210e9b50b038a505336f28e084ffcc06f", "examples/hexagon-pavilion.arch"],

  // RM9.1013: a `sofa_l` is checked by the L it draws (was cff371e0). RM9.621: the wall-thickness figures leave the floor for one line of words (was 6a32c0df). RM9.299: dishwasher, dryer, fridge redrawn (was 7852702a)
  // RM9.936 (RM-D487, was be43ad72): hillside-villa's garage is 200 mm short of two bays and says `expect`.
  // RM9.949 (was 0a661fe0): a sliding door is read by its one moving panel, or the example door changed.
  // RM9.820 (was 0a661fe0): overall size rounded to 0.01 mm.
  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was 7902b083).
  // RM9.1069: the opening over a stair is drawn over it (was a07a235a).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was be43ad72).
  // RM-D488: `detourRatio` counts from the door's inner wall face, on the tree joined with the third batch's paint order (RM9.1069) (was 6be91de8).
  ["02170732c6a6f17c61ad28f8c3489fad5ebe4899e79a6fafb58026ba09a0cae0", "examples/hillside-villa.arch"],

  ["482f8a845cc6d397ae64ea2dab999e03d0e9719eccfe4146bac65f71fc1524ce", "examples/imports.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 971f1173)
  // RM9.347: knob-flat bedroom window moved to the right wall (was 94e5a639).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was a60f2c57).
  ["a55750f70756fffbe82b10148fdc41e976724477445d9ecbf39ba5c18c8a6a1e", "examples/knob-flat.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was b41de9ad). RM1.5b: the north arrow's last decimal rounds a half away from zero (was 69c717a3); RM9.299: fridge redrawn (was 0b88dc17)
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was f94c3d08).
  ["f9ace876c44e7d05403a2f77b9b8c1f8719c0eda375c79e7566c3d6eea8b345d", "examples/laneway-house.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 9dbead91). RM9.367: remove duplicate R8000 and φ16000 (was dcc2cbe0); RM9.299: fridge redrawn (was 0dd9f903)
  // RM9.630: parallel jambs on curved doorways (was d84e5d56).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was c62129fd).
  ["ee5a6408f074f582e3a942b00da029af20902af077a966c29ba02b4ebd3c4085", "examples/library.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was cd0820f0). RM9.424: the corner of two walls is mitred (was 346d7bc0); RM9.460: bbox_outer follows the drawn corner; owner agreed 2026-12-25 (was f767bb99)
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was c259ff46).
  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was 496b0d47).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was c259ff46).
  ["e83ba5e9007a1bd4e76d2a0fff834a2f6089d763213ef1eedc5aa8d4c41640fd", "examples/materials.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 65d55eba)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 60249789).
  ["bca0a779ac78bfadd2e6558211fb6a983487c3d5fc51c251ccf8a0309a70cd5c", "examples/museum-wing.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 13bb7efc). RM1.3c: museum-wings' two main leaves are one doorway (was 1b2c2360)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 09bcad90).
  ["b4e106efafc2a76d04ce606c5508891aa32e1284199b736468af0bfdebc51484", "examples/museum-wings.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 2e078836)
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 6aac2425).
  ["f6f19b781663cdfb3e7b3357680564496ed617e396a7278d32dad4ce3a28f227", "examples/museum.arch"],

  ["acea3068233d3e12346d31d042ca44773ed9b42247eed137e2249a66dc6ddf74", "examples/one-room.arch"],

  ["fea07eb342057fe7f6bcd3cafe956617acf9881c69e2bb9847741614228ae9f1", "examples/parametric.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was eeee7d85). RM9.299: fridge redrawn (was 31b80a3b)
  // RM9.667: round deducted stamps once (was 0acf7bf7).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 8575d036).
  ["366b59882227558d37a3ef72b76947b86a620c43fdb931fcd465f1513a7721e3", "examples/practice-office.arch"],

  // RM9.299: fridge redrawn (was a238cea9)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was a38cea50).
  ["2c1bea4dfa2fdc626bf1b619c4956068004dcd62a18f489307a4b9973471eecf", "examples/relational.arch"],

  // RM9.299: fridge redrawn (was 6e7210d0)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was b4ace808).
  ["f797785585e1230b3a06ffafae96a78513b8c5ebeb8cf5e8ab5c7385fee90aa9", "examples/remodel.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was fdcaf7c6)
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 6a349717).
  ["49dca3610ed2127457588d176f1f58e133889e2af6c4746ab69309a3ddf365df", "examples/sheet-notes.arch"],

  // RM9.299: fridge redrawn (was 9db92264)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 801ad2e1).
  ["28241bcf44ecdd0bdb2a08c5f3cf241b9ad285a025fb65b945b0cf14eb0c648f", "examples/studio.arch"],

  // RM1.5b: the north arrow's last decimal rounds a half away from zero (was c3ce52b7); RM9.299: fridge redrawn (was 40188b78)
  // RM9.667: round deducted stamps once (was d71f0b08).
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 67c0c67f).
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 67c0c67f).
  ["e25f92dd204cc5962e3845fc54961101b832240528ac03b102e5a5613a903fa1", "examples/terrace-row.arch"],

  // RM1.5b: a printed negative half rounds away from zero (was 08dad9b0)
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was db40e288).
  ["5ed5b859882fa8ba33d55376ffd091742dc2e90543abd424b099d8695f3ac7ba", "examples/themed.arch"],

  // RM9.438: example source edited (was 4de50ecb); RM9.299: fridge redrawn (was d73c648e)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 734bc34c).
  ["c62c0b596e5d17b7f5b1f6b93f35df158d42df01a1cde45295bec6b2c78908ca", "examples/tiny-house.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was 7ee57d72). RM9.299: fridge redrawn (was 77db1a84)
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 76585709).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 76585709).
  ["3d8cac64ec9b443de1021ad18665cb7cfaf54ffbb35710fdbbbfae2df3d3cbe8", "examples/townhouse.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was e18a890b)
  // RM9.651: 65.475 m² rounds to 65.48 in the unpaid zone and adds 0.01 to both totals (was b3472250).
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 867a4fdf).
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 867a4fdf).
  ["c5ede48e3d57d0ef91c923fba5f680af774f7c95134e00f49b2daf02c2d1816c", "examples/transit-hall.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 82a8d684). RM9.516: a default sill is marked `sill_default` (was 492ef9ef)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was c27b91f4).
  ["b0288d6c8814579853a1f1c41fd95c12dc9e110248e3e479c5366361edf56612", "examples/turning-stair.arch"],

  // RM9.299: fridge redrawn (was 343ea614)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 3a50d7b8).
  ["debbf0274e9f856bb39b48d2db95f5a69804086d00285621a23d11a5d2731462", "examples/two-bed.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 3e83af1d). RM9.516: a default sill is marked `sill_default` (was c1d1f3f0); RM9.438: example source edited (was e97dc128); RM9.299: fridge redrawn (was 0f949708)
  ["09699ca0adb0a9200282b16effebac8100900c64c31577d0166fdcd273de8ed4", "examples/two-storey.arch"],
]);
