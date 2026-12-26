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

  ["254623ea349f5bf9524a9a0344cacdd93eae136851823a21e7a35237039c53e6", "examples/aquarium.arch"],

  ["c693164adf32ccbf35c4b674c58d7d1d162f7eef6a5538c9ab52780aee053e1d", "examples/attached.arch"],

  // RM9.299: fridge redrawn (was c326ab08)
  ["0556782d4430247495fa9a526aac076b324a8b03cb16b354cbdc584844145cd5", "examples/bungalow.arch"],

  // RM9.510: a free wall end stops on its last point (was 7904b7f2); RM9.542: classroom-block's first pupil pan stands 25 mm along its wall (was 1711960d)
  ["d6fe58ce4fb44976a36d9792213d3ee81d57e6130eb3c9a421fe7e92e7a45c2b", "examples/classroom-block.arch"],

  ["22b3ccccac4f6774ffbd6a28034bd04a298bc7e5930363213c0632bf53bd8425", "examples/clinic.arch"],

  // RM9.299: fridge redrawn (was dd8e14eb)
  ["7d1937ad56610b42e3b794ee1c494afb2075e42b8f4aee3c6595f82d81572402", "examples/corner-cafe.arch"],

  // RM9.299: fridge redrawn (was 80a67b37); RM9.299: bunk_bed and crib redrawn (was 366eb181); RM9.613: a door onto a walled-in court is no entrance (was 63cd654c)
  ["7df21a04886498d572e050d912f35bf94309fff51e00e5e1ce75ee49bde3a4ce", "examples/courtyard-family.arch"],

  // RM9.299: fridge redrawn (was 158c2c9e)
  ["63781f772b2d9ffcb0ed654bc499ce5a90f5e165c3581fea734bb9b8f5df5505", "examples/courtyard-house.arch"],

  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 2102abf1); RM9.299: the bidet redrawn (was 5156cf3a); RM9.299: vanity redrawn (was 51043567)
  ["906c22fc8a5d389a3f21860c4526c98af7f5de75eb1cf672cab2438fc59dfd6d", "examples/furnished-flat.arch"],

  ["0fbfb78a68df4a10427fab80739a8088fb0b2a601a3460912db79d599c9ec400", "examples/gallery-l.arch"],

  // RM9.299: dryer, fridge redrawn (was 99b22d07); RM9.299: the bicycle redrawn (was a8fffe66)
  ["f3b6080d66c225aa5f1b51f5646ed717d467966d2d402b1854c3a22b64a363c6", "examples/garden-house.arch"],

  // RM9.438: example source edited (was bbb8682a); RM9.299: fridge redrawn (was a9d0f332)
  ["8952df035fd8928f5d9d0899c97190ad89f0b898c4206a1e5550eeacbd5cf62a", "examples/garden-loft.arch"],

  // RM9.609: hexagon-pavilion's east and west partitions run into the drum (was 9f8a9c4e). RM9.510: a free wall end stops on its last point (was b8537075); RM9.367: remove duplicate φ6000 (was 5ae99dd9)
  ["f9914556b016d4a1b39efdddbc2bb11bd861e4fc8aef07ad79119cd31dd90409", "examples/hexagon-pavilion.arch"],

  // RM9.299: dishwasher, dryer, fridge redrawn (was 7852702a)
  ["6a32c0df14b573d53969faf6b260c627a911a5023f0344dcb5b1803dcbf89bb8", "examples/hillside-villa.arch"],

  ["482f8a845cc6d397ae64ea2dab999e03d0e9719eccfe4146bac65f71fc1524ce", "examples/imports.arch"],

  ["971f1173f28b12efdb16c7c05564f35f7c50e6a6d26c6f08f9680781e2f596e0", "examples/knob-flat.arch"],

  // RM1.5b: the north arrow's last decimal rounds a half away from zero (was 69c717a3); RM9.299: fridge redrawn (was 0b88dc17)
  ["b41de9adbab7cefeb1ac12d2a9eb00f068d9b4eae5dca91ce2acaeb92dd36c5f", "examples/laneway-house.arch"],

  // RM9.367: remove duplicate R8000 and φ16000 (was dcc2cbe0); RM9.299: fridge redrawn (was 0dd9f903)
  ["9dbead9196e9411d2b2bd9680d7ceb76649502008ddce339d0c12729728fe3a4", "examples/library.arch"],

  // RM9.424: the corner of two walls is mitred (was 346d7bc0); RM9.460: bbox_outer follows the drawn corner; owner agreed 2026-12-25 (was f767bb99)
  ["cd0820f0b96224207dfbf871faaf475b5cc422ba8ebc524b2aa21f36eabb54dc", "examples/materials.arch"],

  ["65d55eba364491af7f25d6e2b1d5ec04b9ca698168566b3784ec2c1a238a7a4a", "examples/museum-wing.arch"],

  // RM1.3c: museum-wings' two main leaves are one doorway (was 1b2c2360)
  ["13bb7efc134ad3ddb39b1b7fcf2e2887bd45d97834a0489eff22ccd91555e319", "examples/museum-wings.arch"],

  ["2e07883602444af7574435591d14585498fceb03896c37f8e052ceb86859ff03", "examples/museum.arch"],

  ["acea3068233d3e12346d31d042ca44773ed9b42247eed137e2249a66dc6ddf74", "examples/one-room.arch"],

  ["fea07eb342057fe7f6bcd3cafe956617acf9881c69e2bb9847741614228ae9f1", "examples/parametric.arch"],

  // RM9.299: fridge redrawn (was 31b80a3b)
  ["eeee7d85b9698b95c2a95310bcae005c11867390818a531de4db72a4cd0eee2a", "examples/practice-office.arch"],

  // RM9.299: fridge redrawn (was a238cea9)
  ["a38cea5066ab7f5f94a558b29c824014a1733c79d703fbac8776b0fba8cd7f7c", "examples/relational.arch"],

  // RM9.299: fridge redrawn (was 6e7210d0)
  ["b4ace808ae1e6111abb58479acb03aa37244b90862e6abe3f49c72d343f9e8ef", "examples/remodel.arch"],

  ["fdcaf7c6732040a44ffb32ef591e4fe5404af82a4fda41f8263ca66ac54f3e30", "examples/sheet-notes.arch"],

  // RM9.299: fridge redrawn (was 9db92264)
  ["801ad2e1649925be60fa04c8a80d3c028c4eaaa7d06cd2551726c9916d86d03f", "examples/studio.arch"],

  // RM1.5b: the north arrow's last decimal rounds a half away from zero (was c3ce52b7); RM9.299: fridge redrawn (was 40188b78)
  ["d71f0b08a0d0756d089dcda5d26ab11511f2b8ac167907615a0de77217344839", "examples/terrace-row.arch"],

  // RM1.5b: a printed negative half rounds away from zero (was 08dad9b0)
  ["db40e2889ad760277e0cd5af7446f1c66bb5a1ceb8c81b99e0cc9273c3ff359b", "examples/themed.arch"],

  // RM9.438: example source edited (was 4de50ecb); RM9.299: fridge redrawn (was d73c648e)
  ["734bc34c4508bf0a31866bfcee55e16079bdd4ecbc30d291ff9f81a7cdc2a3a8", "examples/tiny-house.arch"],

  // RM9.299: fridge redrawn (was 77db1a84)
  ["7ee57d72949aa420b79e966f7198dbdada7a6a8aa432ba2ff1668e534ea4929c", "examples/townhouse.arch"],

  ["e18a890bfc13c69f158f962c443a28ed9be57230f6bee6e6e9fa8fd38404a73d", "examples/transit-hall.arch"],

  // RM9.516: a default sill is marked `sill_default` (was 492ef9ef)
  ["82a8d684a918bb25ebf829968761be9403906fdc1980e36a8f366e34a3de8916", "examples/turning-stair.arch"],

  // RM9.299: fridge redrawn (was 343ea614)
  ["3a50d7b870612531d55fd208c7311581ec55c8a8e45e2071d6e49deddb85afda", "examples/two-bed.arch"],

  // RM9.516: a default sill is marked `sill_default` (was c1d1f3f0); RM9.438: example source edited (was e97dc128); RM9.299: fridge redrawn (was 0f949708)
  ["3e83af1db5c058f023809a6c42a992b1f27a9a93a114611c6b9801f34335dc88", "examples/two-storey.arch"],
]);
