/**
 * Measured digests several byte-identity laws read (card RM9.579), one row to a plan: change a row here and every law
 * that names it follows. A row moves only as `docs/testing.md` § 3 says, its reason in the comment above it
 * ("was" is the digest before). Keep the blank line between two rows: with it, branches that move different
 * plans merge without a conflict.
 */

import { digestTable } from "../helpers/digest-table.js";

/**
 * `stairLawDigest` (`test/helpers/block-stair-law.ts`).
 */
export const STAIR = digestTable("STAIR", [
  // net room stamps and basis note (was e33e9923)
  ["c5fcd91119181ed55f7bde038430193ebb05b4d3d43e6d487c0c935ffb5f2549", "examples/accessible.arch"],

  // Net stamp precision (was 2cbb7a53). net room stamps and basis note (was bd2c1700); H10: +1469 ring scan, +939 overlap. RM9.45 round 4: half-up net rounding (was 8f2c02fb)
  ["2cbb7a53fb99b918911b858e33c8b6c24ac86771cb3c95f11bb8d0507eb88d37", "examples/aquarium.arch"],

  // net room stamps and basis note (was 90680592)
  ["d04f08347a425787c36d2927c09f0bb6b3f734f3ce7297c972873615f4490ccc", "examples/attached.arch"],

  // RM9.299: fridge redrawn (was 8ad33840). net room stamps and basis note (was 2fd62cb9); H10: +6 ring scan, +0 overlap; CV13 (was 6f42bf9e): example source edited (chairs added); CV11-examples (was 199a5fd1): example source edited (hob landings added)
  ["1539cffad1950a1230b3652705b263d4f4866256319e35cb7fb0331ae807f8f0", "examples/bungalow.arch"],

  // net room stamps and basis note (was 6cfa5af4); SR7.37 (was d49a6cfc; tag fill)
  ["6ad5390e9eed0db91347ded0a4ee7619feef783082860b6123fe071343e2db31", "examples/classroom-block.arch"],

  // single rounding of room stamps (was d2f6a630); net room stamps and basis note (was cd9455d9); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was c442a6f4); RM9.45 round 4: half-up net rounding (was 9529f166)
  ["d2f6a63012bdfb00b5c0a3ce5a13d1306c5453099b4da0e8d8cf23e66dd53bed", "examples/clinic.arch"],

  // RM9.299: fridge redrawn (was ed1a091a). net room stamps and basis note (was 87674542); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 5b236fa2); #367, see test/byte-identity-baseline.ts; CV11-examples (was eaa167d4): example source edited (hob landings added)
  ["756cdbb72dadb7a2a74fd2f4d260f7fdafd7b52108c83bbe529ba79112ea2ac6", "examples/corner-cafe.arch"],

  // RM9.299: fridge redrawn (was c846fbfb); RM9.299: bunk_bed and crib redrawn (was 6d1574ec); net room stamps and basis note (was 92bc9535); SR7.74h: courtyard-family's patio 500 mm deeper, pergola 2800x2000, fire pit and chairs moved west (was f7ee8f5b); SR7.74a: courtyard-family's garden pieces moved off the overall chain (pergola 3000x2000) (was 50face33); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was 87c48c37); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was ef2bc67a); SR7.1 (was a6525197; chains stand off the building, not the ground); SR7.37 (was aed4e016; label mask); new example (RM8.5, the courtyard-family showcase); CO.1: the example writes its snapped `against` size out (+14 bytes), so only spans and the steps of the written clauses (+2) moved; see the header of test/block-stair-byte-identity.test.ts (was 64e5593c); CV11-examples (was c6b64e3f): example source edited (hob landings added); see the header of test/corner-window-byte-identity.test.ts (was 64e5593c); see the header of test/gaps-byte-identity.test.ts (was 64e5593c); see the header of test/shared-grid-byte-identity.test.ts (was 64e5593c); see the header of test/sheet-text-byte-identity.test.ts (was 64e5593c); see the header of test/void-rail-byte-identity.test.ts (was 64e5593c); see the header of test/window-kinds-byte-identity.test.ts (was 64e5593c); see the header of test/floor-materials-byte-identity.test.ts (was 64e5593c); see the header of test/slab-clear-byte-identity.test.ts (was 64e5593c)
  ["ca5823b6f4570a6c0e84a6c147cc37d9f5c63c0ca78714c217c498d44511b422", "examples/courtyard-family.arch"],

  // RM9.299: fridge redrawn (was 209c04d9); Net stamp precision (was 209c04d9). net room stamps and basis note (was f68c4e2b); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 75edf172); H10: +34 ring scan, +0 overlap; CV13 (was e9866c6c): example source edited (chairs added); CV11-examples (was 5f557f7a): example source edited (hob landings added); RM9.45 round 4: half-up net rounding (was 6933e576)
  ["ba7d69c16f53fb25fe6d72a52fd37308e99ce3e2efb5087c4913452d876e6c39", "examples/courtyard-house.arch"],

  // RM9.496: swing gap wording and width at equality (was 63f994eb); RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 2c968c1a); RM9.299: vanity redrawn (was 6c36e86a); RM9.299: the bidet redrawn (was cd85abea); net room stamps and basis note (was 2a18fd8f); CV11-examples (was fcb5a98c): example source edited (hob landings added)
  ["654ffc6e28e7ee8151eb89f4ec0b411e4c53888703b63b44085cc4e361544d89", "examples/furnished-flat.arch"],

  // Net stamp precision (was a1fac46e). single rounding of room stamps (was 02b150b7); net room stamps and basis note (was 5ebdd5ec); H10: +21 ring scan, +8 overlap
  ["02b150b79d23e2032da397f4183aa52f5758555c3000f0ec59af311fcf87eb35", "examples/gallery-l.arch"],

  // RM9.299: dryer, fridge redrawn (was 7cabd24c); RM9.299: the bicycle redrawn (was cb7a99cc); RM9.133: balcony rail written out on its three free sides, none along the door (was 737576c1); single rounding of room stamps (was 737576c1); net room stamps and basis note (was 6c1dd2dd); SR7.74h: garden-house's patio table and umbrella moved 500 mm east and 400 mm north (was bb2174f0); SR7.74a: garden-house's patio table and umbrella moved off the overall chain (was 79005c03); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was a8957711); SR7.73: lounger drawn along its length (was 045e5c19); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was da281983); SR7.2: level 2 draws only a balcony, no ground, so it drops the lot line and its frame (was 6478076c); plan fix: lounger moved out of the dims band (SR7.1 review M2) (was 8150c03a); SR7.1 (was 821d7a84; chains stand off the building, not the ground); SR7.37 (was 8ac4c45a; label mask); H10: +36 ring scan, +0 overlap; RM1.3a, see test/byte-identity-baseline.ts; RM1.3b, see test/byte-identity-baseline.ts; RM1.3b overlay, see test/byte-identity-baseline.ts; CO.1: the example writes its 2 snapped `against` sizes out (+26 bytes), so only spans and the steps of the written clauses (+8) moved; see the header of test/block-stair-byte-identity.test.ts (was dd673d71); RM9.2, see test/byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 6d595522); CV11-examples (was 6b0d83c3): example source edited (hob landings added); RM9.45 round 4: half-up net rounding (was db9b12fd); see the header of test/corner-window-byte-identity.test.ts (was dd673d71); see the header of test/gaps-byte-identity.test.ts (was dd673d71); see the header of test/shared-grid-byte-identity.test.ts (was dd673d71); see the header of test/sheet-text-byte-identity.test.ts (was dd673d71); see the header of test/void-rail-byte-identity.test.ts (was dd673d71); see the header of test/window-kinds-byte-identity.test.ts (was dd673d71); see the header of test/floor-materials-byte-identity.test.ts (was dd673d71); see the header of test/slab-clear-byte-identity.test.ts (was dd673d71)
  ["bb9354a0f0c2f442e1c33f1aff0d3342808eca7721c933c8280f1fa1ca9feef9", "examples/garden-house.arch"],

  // RM9.438: example source edited (was 59acc442); RM9.299: fridge redrawn (was 91c7668a). net room stamps and basis note (was d6729d14); CV13 (was e9080ba7): example source edited (chairs added); CV11-examples (was 8be510d3): example source edited (hob landings added)
  ["ca2b57f88c263bbee79649d328d1f623f39a51a28d7ff059482e03b9edef3b24", "examples/garden-loft.arch"],

  // RM9.367: remove duplicate φ6000 (was caabe59c). net room stamps and basis note (was bf0f2343); H10: +36 ring scan, +92 overlap; CV13 (was 6544b4c8): example source edited (chairs added)
  ["840523261cb2ff40d4aed7d8dbe8a62b50d4b58b26bbca076fa6b5e20b8f59f2", "examples/hexagon-pavilion.arch"],

  // RM9.496: swing gap wording (was 282174c2); RM9.299: dishwasher, dryer, fridge redrawn (was d9ba5869). net room stamps and basis note (was 9a79dc59); SR7.76: the island's hob plate stands a pan landing (HOB_LANDING_MM) from its end (was 0bade3f4); SR7.73: lounger drawn along its length (was 02886ed9); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 6f7b5023); SR7.1 (was 17c592eb; chains stand off the building, not the ground); SR7.37 (was b82eb6d4; label mask); H10: +32 ring scan, +0 overlap; RM1.3a, see test/byte-identity-baseline.ts; RM1.3b, see test/byte-identity-baseline.ts; RM1.3b overlay, see test/byte-identity-baseline.ts; CO.1: the example writes its 3 snapped `against` sizes out (+40 bytes), so only spans and the steps of the written clauses (+12) moved; see the header of test/block-stair-byte-identity.test.ts (was 6a0a3529); RM9.2, see test/byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was c9f89e9a); CV11-examples (was 2ddd96e7): example source edited (hob landings added); see the header of test/corner-window-byte-identity.test.ts (was 6a0a3529); see the header of test/gaps-byte-identity.test.ts (was 6a0a3529); see the header of test/shared-grid-byte-identity.test.ts (was 6a0a3529); see the header of test/sheet-text-byte-identity.test.ts (was 6a0a3529); see the header of test/void-rail-byte-identity.test.ts (was 6a0a3529); see the header of test/window-kinds-byte-identity.test.ts (was 6a0a3529); see the header of test/floor-materials-byte-identity.test.ts (was 6a0a3529); see the header of test/slab-clear-byte-identity.test.ts (was 6a0a3529)
  ["7b093921ee56182992ae377db909fe5ba418d1471a17ab1c8164321310cb84f5", "examples/hillside-villa.arch"],

  // RM9.496: swing gap wording (was 1b98f00a). net room stamps and basis note (was 8fa9d598); CV11-examples (was 943cb8db): example source edited (hob landings added)
  ["d6ba2984aa2be394b7a5a721586ed587593c4448ce7ee584f45adbea1975f98a", "examples/imports.arch"],

  // net room stamps and basis note (was ba3a52a9); new example (P4, the knobs example), as in ./block-stair-byte-identity.test.ts; CV11-examples (was 5ab98e5e): example source edited (hob landings added)
  ["a468a4e15f0b153628e13a01b9d6b20c35d9baf776a664b5c58ebb298e7c7a4c", "examples/knob-flat.arch"],

  // RM9.299: fridge redrawn (was 3a5e3427). net room stamps and basis note (was 7bcd17e5); CV13 (was 9613d624): example source edited (chairs added); CV11-examples (was d454b143): example source edited (hob landings added)
  ["8bceaafb9804d6e36bbe613649cae97e156c30fc4d93c2f6f14d84f49afeff83", "examples/laneway-house.arch"],

  // RM9.367: remove duplicate R8000 and φ16000 (was 8c3d10d1); RM9.299: fridge redrawn (was 88428b3f). net room stamps and basis note (was 337ecd1a); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was afb8fe77); CV11-examples (was 9cb4907a): example source edited (hob landings added)
  ["f35981e8105537909b2fb1ad557d4ca533c67acb6fa908ce8f56be5140324c35", "examples/library.arch"],

  // RM9.496: swing gap wording and width at equality (was 09f3a9c4). net room stamps and basis note (was d3c100ef); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was cff60bd4); RM9.424: the corner of two walls is mitred (was 6c7b24d4); RM9.460: bbox_outer follows the drawn corner; owner agreed 2026-12-25 (was 4a2ec202)
  ["78d643b1ffad34236b034de92cb35b564c7bbb4f73fbb035ddcd318fb4350823", "examples/materials.arch"],

  // net room stamps and basis note (was 289fb16b)
  ["9d2bb4b6a359bce7ef6ffbd3930182d72deddd5d5b534017f461f734f2e22002", "examples/museum-wing.arch"],

  // RM1.3c: museum-wings' two main leaves are one doorway (was 7166f761). net room stamps and basis note (was e19d0a54)
  ["f85ce352adf2d084283a1142e8813d4d6c8bbf316354a2ebe92f534d4e2281ff", "examples/museum-wings.arch"],

  // RM9.469: overlay walk goes round columns (was e6d0fbe1); Net stamp precision (was e6d0fbe1). net room stamps and basis note (was 0f549bd3); CO.1: the example writes its 5 snapped `against` sizes out (+65 bytes), so only spans and the steps of the written clauses (+10) moved; see the header of test/block-stair-byte-identity.test.ts (was 8acbd708); RM9.45 round 4: half-up net rounding (was 7ac27bb8); see the header of test/corner-window-byte-identity.test.ts (was 8acbd708); see the header of test/floor-materials-byte-identity.test.ts (was 8acbd708); see the header of test/gaps-byte-identity.test.ts (was 8acbd708); see the header of test/shared-grid-byte-identity.test.ts (was 8acbd708); see the header of test/sheet-text-byte-identity.test.ts (was 8acbd708); see the header of test/slab-clear-byte-identity.test.ts (was 8acbd708); see the header of test/void-rail-byte-identity.test.ts (was 8acbd708); see the header of test/window-kinds-byte-identity.test.ts (was 8acbd708)
  ["febb18fe204f3f19bc5a7e71086aff64ef32dbcddedf951020b5771489eea9cc", "examples/museum.arch"],

  // net room stamps and basis note (was 232be7cd)
  ["95c1f6c016813355870be88093805fdfa87b491205a6d98ce71db27d89241d2f", "examples/one-room.arch"],

  // net room stamps and basis note (was a1ced0fb); RM-D228, RM9.124 (4) B (was 5b51d5a3): the example declares `paper A4 landscape` (was b492cdf4): the example's comment lines cut
  ["4a28993113570ceaa5e58ff9f684d57bc3d423d83d2a3b4ef137d522870e608c", "examples/parametric.arch"],

  // RM9.299: fridge redrawn (was f5e68e79). single rounding of room stamps (was f5e68e79); net room stamps and basis note (was b106a039); SR7.37 (was 904fb51c; tag fill); CV11-examples (was a599080f): example source edited (hob landings added); RM9.45 round 4: half-up net rounding (was e56a5b1b)
  ["8cdc953e194ef451ac571b882e06f550adfe164e598dc2c7c858c543762f9b7b", "examples/practice-office.arch"],

  // RM9.299: fridge redrawn (was d2b4275a). net room stamps and basis note (was 43ac28b2); `centreline_at`, see test/byte-identity-baseline.ts; CV11-examples (was 02918cde): example source edited (hob landings added)
  ["708d0356d1fbffad1bad8d1b074749f9efaab0ed3dccd3f8662a461d7ac764d5", "examples/relational.arch"],

  // RM9.299: fridge redrawn (was 50c9ad39). net room stamps and basis note (was 3f0e4c35); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 5602f0aa); SR7.32 (was 603bf89e); SR.15 (was 478656af); `centreline_at`, see test/byte-identity-baseline.ts; CO.1: the example writes its snapped `against` size out (+13 bytes), so only spans and the steps of the written clauses (+2) moved; see the header of test/block-stair-byte-identity.test.ts (was a4a2014e); CV13 (was 0e04f3b7): example source edited (chairs added); CV11-examples (was b21d357f): example source edited (hob landings added); see the header of test/corner-window-byte-identity.test.ts (was a4a2014e); see the header of test/floor-materials-byte-identity.test.ts (was a4a2014e); see the header of test/gaps-byte-identity.test.ts (was a4a2014e); see the header of test/shared-grid-byte-identity.test.ts (was a4a2014e); see the header of test/sheet-text-byte-identity.test.ts (was a4a2014e); see the header of test/slab-clear-byte-identity.test.ts (was a4a2014e); see the header of test/void-rail-byte-identity.test.ts (was a4a2014e); see the header of test/window-kinds-byte-identity.test.ts (was a4a2014e)
  ["9f798ecb55e43cefbf456d63865f54ce2f6d69b0e8b0db2ef07a50bf5c697367", "examples/remodel.arch"],

  // issued sheet note (was c7627dfe); net room stamps and basis note (was 43c61dc1); SR7.37 (was 76ddb8d1; tag fill)
  ["a93e91bcd9d1e038e2b8bc80c122e1614cdb374d18a2dc1dc93a69f523769933", "examples/sheet-notes.arch"],

  // RM9.299: fridge redrawn (was 7359251f). net room stamps and basis note (was c17a9171); CV11-examples (was f6a6a81f): example source edited (hob landings added)
  ["b9f84bf01d0d64f85138becaf24b7835fdb50f24c5612d535edf0652d17e82ab", "examples/studio.arch"],

  // RM9.299: fridge redrawn (was 20556d68); Net stamp precision (was 9b357ee5). single rounding of room stamps (was 20556d68); net room stamps and basis note (was 5a6702b7); CV08 (was bd6056a8): example source edited (sofa turned to face the room); CV11-examples (was 4cf26b4a): example source edited (hob landings added)
  ["053446cfc4d0ca6c3a610213bf21669936aa1d41d288bbb5d34a37171923a4f8", "examples/terrace-row.arch"],

  // net room stamps and basis note (was 267462f9)
  ["52ec13a331464dc6998f68d97bec08734472fcd1fa683eb2cd348133eebee685", "examples/themed.arch"],

  // RM9.438: example source edited (was d77d9be9); RM9.299: fridge redrawn (was 2a4d4076). net room stamps and basis note (was d0ad42cc); H10: +6 ring scan, +0 overlap; CV11-examples (was 1a78c553): example source edited (hob landings added)
  ["049e3181e8eb41b05f55a1cc682ab75866557fd355caa6a24204e288e41fdb66", "examples/tiny-house.arch"],

  // RM9.299: fridge redrawn (was ecbc5cdc). net room stamps and basis note (was 1d5f94ff); SR7.38 (was f9e48eb8; thickness figure outside its unchained wall); H10: +12 ring scan, +0 overlap; RM1.3a, see test/byte-identity-baseline.ts; RM1.3b overlay, see test/byte-identity-baseline.ts; RM9.2, see test/byte-identity-baseline.ts; CV13 (was efcb311a): example source edited (chairs added); CV08 (was 8643a4e3): example source edited (sofa turned to face the room); CV14: example source edited (stairwell void added) (was b217f543); CV11-examples (was a45a94df): example source edited (hob landings added)
  ["0026d612b1b0822cb2a0643a5e9f0745983968e28083f4b8637362e786476adf", "examples/townhouse.arch"],

  // RM9.469: overlay walk goes round columns (was b7518959). net room stamps and basis note (was 0fd9ba46)
  ["df0b3f7eb8cccfb8040446ee66b4c6c3f3ff7c8f468a9443f736bd8626b42cbd", "examples/transit-hall.arch"],

  // RM9.496: 150 mm gap clears the bed (was cf191ccd); RM9.299: fridge redrawn (was d8d59647). net room stamps and basis note (was 47b3d123); H10: +6 ring scan, +0 overlap; `centreline_at`, see test/byte-identity-baseline.ts; `W_SWING_OBSTRUCTED`'s hints name no `<wall>` on a derived wall (#401 residue): the accessibility lint's text alone, same steps; CO.1: the example writes its snapped `against` size out (+13 bytes), so only spans and the steps of the written clauses (+2) moved; see the header of test/block-stair-byte-identity.test.ts (was f220acec); CV13 (was ea10c4f2): example source edited (chairs added); CV11-examples (was 6fa4bd1d): example source edited (hob landings added); see the header of test/corner-window-byte-identity.test.ts (was f220acec); see the header of test/floor-materials-byte-identity.test.ts (was f220acec); see the header of test/gaps-byte-identity.test.ts (was f220acec); see the header of test/shared-grid-byte-identity.test.ts (was f220acec); see the header of test/sheet-text-byte-identity.test.ts (was f220acec); see the header of test/slab-clear-byte-identity.test.ts (was f220acec); see the header of test/void-rail-byte-identity.test.ts (was f220acec); see the header of test/window-kinds-byte-identity.test.ts (was f220acec)
  ["394e774c7c077e932364eca282918052375c459277af9aac4ce46248e63947b7", "examples/two-bed.arch"],

  // RM9.438: example source edited (was 7d755c1b); RM9.299: fridge redrawn (was a54c3c03). net room stamps and basis note (was 3360d2ba); H10: +12 ring scan, +0 overlap; RM1.3a, see test/byte-identity-baseline.ts; RM1.2a, see test/byte-identity-baseline.ts; RM1.3b overlay, see test/byte-identity-baseline.ts; RM9.2, see test/byte-identity-baseline.ts; CV11-examples (was 9c3489d3): example source edited (hob landings added)
  ["bd07f61587c0732b6f17146fde657295d42874981efb5a2f35ed185c0f682aeb", "examples/two-storey.arch"],

  // net room stamps and basis note (was c393511a)
  [
    "3b6e06286e41408591e89a03c10473862aa06476cb343bec7863c0fa496c5b4a",
    "test/defect-corpus/stair-safety/door-onto-flank.arch",
  ],

  // net room stamps and basis note (was d64569da)
  [
    "d6a66586ebc7fdb4a2b9dc9b070f48e64a190e05c37a4b6945131c97bc07641d",
    "test/defect-corpus/stair-safety/door-onto-flank.clean.arch",
  ],

  // net room stamps and basis note (was b49e58a3)
  [
    "a9ec90e8c1feb65151e2ca5af715441254d9d914a15eace5a02124999fd0f289",
    "test/defect-corpus/stair-safety/foot-against-partition.arch",
  ],

  // net room stamps and basis note (was 8c03e892)
  [
    "b85f26830adc37b40fc92b489b9aa1eb7c9de3f57e177b6b02deca2eaa460e99",
    "test/defect-corpus/stair-safety/foot-against-partition.clean.arch",
  ],

  // net room stamps and basis note (was eb907cc8); `centreline_at`, see test/byte-identity-baseline.ts
  [
    "d52316ba33bf1ef0c0c31aaefc9dd5d5fac2c04cdcfe965a0932bb12c32767b8",
    "test/defect-corpus/stair-safety/furniture-on-flight.arch",
  ],

  // net room stamps and basis note (was 3da79477); `centreline_at`, see test/byte-identity-baseline.ts
  [
    "ab07102216010136ffa3d0a92cd8419fc6b5c2e617d6cdda855a26963acea0d2",
    "test/defect-corpus/stair-safety/furniture-on-flight.clean.arch",
  ],

  // net room stamps and basis note (was 4984bbc6)
  [
    "bd9542a3e9f14a0b166dca369e6b75a14220798e182270b6e9d7e0e6bf71a4d0",
    "test/defect-corpus/stair-safety/furniture-on-landing.arch",
  ],

  // net room stamps and basis note (was 892e49d3)
  [
    "c9ec6c6af8b905a549f39f83ff433c2630c35aea71cd16def4954c12a5710f99",
    "test/defect-corpus/stair-safety/furniture-on-landing.clean.arch",
  ],

  // net room stamps and basis note (was 684112f5); RM1.3a, see test/byte-identity-baseline.ts; RM1.3b overlay, see test/byte-identity-baseline.ts; RM9.2, see test/byte-identity-baseline.ts; RM9.6 CV14: W_STAIR_NO_VOID reports this plan (was a823dc72)
  [
    "7f1a3224a269dd2e77be8e2209024cf94037eb97dd29c956dec5d9c4a846ee0c",
    "test/defect-corpus/stair-safety/head-against-wall.arch",
  ],

  // net room stamps and basis note (was cdb61413); RM1.3a, see test/byte-identity-baseline.ts; RM1.3b overlay, see test/byte-identity-baseline.ts; RM9.2, see test/byte-identity-baseline.ts; RM9.6 CV14: W_STAIR_NO_VOID reports this plan (was 7f034ceb)
  [
    "ddc14db77ae347ea4efa41bd39fb9b1a5739b2b67c805826c326fa2a70ef1826",
    "test/defect-corpus/stair-safety/head-against-wall.clean.arch",
  ],

  // A file new with the stair-transfer rule, so no earlier row is replaced
  [
    "21d1a7d918e69aa8270348fa9b96feebdf83fb7cce8bafe4a105b22fa37b9442",
    "test/defect-corpus/stair-safety/next-flight.arch",
  ],

  // A file new with the stair-transfer rule, so no earlier row is replaced
  [
    "0d4b965199b8d5104d7087d7e4c751ddab39c473dfadbe2daefd6f1539bc4a9b",
    "test/defect-corpus/stair-safety/next-flight.clean.arch",
  ],

  // net room stamps and basis note (was 62fd398e); RM1.2a, see test/byte-identity-baseline.ts; RM1.2a review, see test/byte-identity-baseline.ts; RM1.3b overlay, see test/byte-identity-baseline.ts; RM9.2, see test/byte-identity-baseline.ts; RM9.6 CV14: W_STAIR_NO_VOID reports this plan (was 353f6241)
  [
    "c0047dddd7923f1d870f659c222753e8a45ec562efdbafa3ac247b9a432aa27e",
    "test/defect-corpus/stair-safety/riser-too-high.arch",
  ],

  // net room stamps and basis note (was 7ed8985e); RM1.2a, see test/byte-identity-baseline.ts; RM1.3b overlay, see test/byte-identity-baseline.ts; RM9.2, see test/byte-identity-baseline.ts; RM9.6 CV14: W_STAIR_NO_VOID reports this plan (was 1fe18c7d)
  [
    "124139a013288b8d4c769bf49625cc0887a0f25c28d2c958178d5792dec0a93d",
    "test/defect-corpus/stair-safety/riser-too-high.clean.arch",
  ],

  // net room stamps and basis note (was 93b8b328); RM1.3a, see test/byte-identity-baseline.ts; RM1.3b overlay, see test/byte-identity-baseline.ts; RM9.2, see test/byte-identity-baseline.ts; RM9.6 CV14: W_STAIR_NO_VOID reports this plan (was 4c04ddec)
  [
    "f73ae7077d75d21a40146270e703cb6e3e2b02b9d91394e1ff98bf08497dfe8f",
    "test/defect-corpus/stair-safety/shaft-footprint-mismatch.arch",
  ],

  // net room stamps and basis note (was 8169fd8d); RM1.3a, see test/byte-identity-baseline.ts; RM1.3b overlay, see test/byte-identity-baseline.ts; RM9.2, see test/byte-identity-baseline.ts; RM9.6 CV14: W_STAIR_NO_VOID reports this plan (was ef8de37a)
  [
    "0c7ee1b246c086d32c6b535d8368a3f9d185fd27e1fc22066f25afbb512075ef",
    "test/defect-corpus/stair-safety/shaft-footprint-mismatch.clean.arch",
  ],

  // Re-measured for S2, the hint alone, see the header of test/block-stair-byte-identity.test.ts; was 31404bb260b8634646f8f7ac84270be21fa629089ebd6b67319641c15e4a409e; net room stamps and basis note (was 548d00e0); RM1.3a, see test/byte-identity-baseline.ts; RM1.2a review, see test/byte-identity-baseline.ts; RM1.3b overlay, see test/byte-identity-baseline.ts; RM9.2, see test/byte-identity-baseline.ts; RM9.6 CV14: W_STAIR_NO_VOID reports this plan (was 0f46a66f)
  [
    "57574818acee92d6b6abba06f722074cddba4b1a8b26f96a3c39492cfb49d175",
    "test/defect-corpus/stair-safety/stair-too-steep.arch",
  ],

  // net room stamps and basis note (was 5d44365d); RM1.3a, see test/byte-identity-baseline.ts; RM1.3b overlay, see test/byte-identity-baseline.ts; RM9.2, see test/byte-identity-baseline.ts; RM9.6 CV14: W_STAIR_NO_VOID reports this plan (was 7c6caa77)
  [
    "c7b0953b5859c893a2bef7f77238dc76eb47d8d7560f10dfa093af4b134e1360",
    "test/defect-corpus/stair-safety/stair-too-steep.clean.arch",
  ],

  // net room stamps and basis note (was 8f2476a7)
  [
    "8e570be00c4e646bfca76dc464a9fdf2a2b021e946b3f71e6960b1ee63d8c934",
    "test/defect-corpus/stair-safety/swing-at-stair-foot.arch",
  ],

  // net room stamps and basis note (was 735dbe24)
  [
    "55eaab5ed5dc7be3515cd7c22f648bddbc03f1daa9d3635e0963e757091a11bd",
    "test/defect-corpus/stair-safety/swing-at-stair-foot.clean.arch",
  ],

  // net room stamps and basis note (was c3caa0da)
  [
    "98aa570b74b84039d399117f9f03602936b0700bec7f2c48818701ab09341d83",
    "test/defect-corpus/stair-safety/swing-over-stair.arch",
  ],

  // net room stamps and basis note (was c287517c)
  [
    "9b900c5d02b50d5fe1db976f3e6590698ab9cc3cda7a3ff326297f2b3c89441d",
    "test/defect-corpus/stair-safety/swing-over-stair.clean.arch",
  ],

  // net room stamps and basis note (was d290dcee); RM1.3a, see test/byte-identity-baseline.ts; RM1.3b overlay, see test/byte-identity-baseline.ts; RM9.2, see test/byte-identity-baseline.ts; RM9.6 CV14: W_STAIR_NO_VOID reports this plan (was 444444d9)
  [
    "a6fb64c2c62b93ed13f5b15671d0d35dc89c98a4b5ac32889bc0ccea1368ba17",
    "test/defect-corpus/stair-safety/void-at-stair-head.arch",
  ],

  // net room stamps and basis note (was ef258a64); RM1.3a, see test/byte-identity-baseline.ts; RM1.3b overlay, see test/byte-identity-baseline.ts; RM9.2, see test/byte-identity-baseline.ts; RM9.6 CV14: the twin draws its void as the stairwell (was 4d4bfb32)
  [
    "42cc422613651bb2b1f2259290c5cdccb0a75c41aed54eafd2fed8ccb04cbbe3",
    "test/defect-corpus/stair-safety/void-at-stair-head.clean.arch",
  ],

  // net room stamps and basis note (was 429d048d)
  ["ad992d7eb3dfdc3c744a86bf1ffa0cb6002f769b4aded17b30a3fd381d0c431c", "test/fixtures/axes-grid.arch"],

  // net room stamps and basis note (was 8b201a10); #367, see test/byte-identity-baseline.ts
  ["484f29490a0578de66b58f15917dc04db0c1b0cf3658f5b9af628536278238dc", "test/fixtures/chain30.arch"],

  // net room stamps and basis note (was c08051d0)
  ["2e5eee6bab23f2d6e4d9719af5516e7cbf29359e7477b9c7d019052d5a8b5711", "test/fixtures/dense-bays.arch"],

  // RM9.496: swing gap wording and width at equality (was fa08b517); RM9.299: fridge redrawn (was ad03c1bd); Net stamp precision (was 0f23e119). single rounding of room stamps (was ad03c1bd); net room stamps and basis note (was f7474de3); SR.15 (was de027848); AL6: a new row; E.18 (was d3a5dfbb), see test/byte-identity-baseline.ts
  ["d418481d5409cb5bea36878378cb18ae1ceaf13efa0c909a15344fda6c475c7b", "test/fixtures/dense-office.arch"],

  // net room stamps and basis note (was b9215930)
  ["972d331e72d6c2d860db4a519d653396f11f52bd134ce013674a36999efed0c2", "test/fixtures/diff-a.arch"],

  // net room stamps and basis note (was cc20d682)
  ["60edbae2901950bc3787c30e1340fe1d74a1371e8fa8c36ca86245feb897a29a", "test/fixtures/diff-b.arch"],

  // net room stamps and basis note (was 03541434)
  ["2b8add2eddfe5f2af9882d6f1d819aa1fdce9319d7296c92c2f4688372fa2041", "test/fixtures/diff-circ-a.arch"],

  // net room stamps and basis note (was f10e7174)
  ["f4e29623718178c37201e966745cb260a8737de83cbf9df53b0c1c182a2fb8b4", "test/fixtures/diff-circ-b.arch"],

  // net room stamps and basis note (was d2e33f0f)
  ["1ccb861b0aa677ae1b2e0bd3a31f6d538eceb30516ee3497dc008ebd1751bbb1", "test/fixtures/lock-before.arch"],

  // net room stamps and basis note (was a5b01059)
  ["82b97e4b7279f36a99fdce7d0452b20d55acae32ce1a5334ec2aa4b9d00ac6aa", "test/fixtures/lock-partition-moved.arch"],

  // net room stamps and basis note (was bfe79454)
  ["1b81feb25e81f16636739b79f02e61aa619c050f2f6fea74e59d94d6f899b33b", "test/fixtures/lock-window-moved.arch"],

  // net room stamps and basis note (was c80e318b); RM1.4: the unknown-furniture search is charged to the step meter (+29 steps: `cabinet`, 234 -> 263) (was ff686ab3); AF9 (was d340196f): `W_DOORWAY_BLOCKED` on d_d gains a maybe-incorrect move to `at 1570` (its position alone) in lint() (both profiles); SVG, describe(), the diagnostics and the steps are unchanged, and with that fix taken out the old digest returns
  ["6bd1d2e3ca8b43d7348ff16dc38775da7b01fe7dbbb0ed4724ba67b30c369f8c", "test/fixtures/off-path-bypass.arch"],

  // net room stamps and basis note (was a79a5b2d); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 2a9bdda5)
  ["fb956bae4327a4700c90365a4a3d0a157521e018be0f841c4c488d85d54e2b3f", "test/fixtures/schedule-sheet.arch"],

  // net room stamps and basis note (was 6ceeddc6); SR.15 (was ac6b7954); #367, see test/byte-identity-baseline.ts
  ["4d7cb4fcc705ddc25cb7eab122e88b9b37c5c0cf4e22e63444fe3a2d9d3ebc49", "test/fixtures/star30.arch"],

  // RM9.438: lint gains W_FURN_CLEARANCE (was b1b2874e); RM9.299: fridge redrawn (was 1084132b). net room stamps and basis note (was a6aa1d11); H10: +12 ring scan, +0 overlap; RM1.3a, see test/byte-identity-baseline.ts; RM1.2a, see test/byte-identity-baseline.ts; RM1.2a review, see test/byte-identity-baseline.ts; RM1.3b overlay, see test/byte-identity-baseline.ts; RM9.2, see test/byte-identity-baseline.ts; SR7.1b/SR7.1e (was 143ddd7b): the fixture now carries 3000 mm eaves, since eaves out to 2000 mm fit once the sheet fit reserves only what the layout places around the drawing; its source and upper storey moved with them, and its `W_DRAWING_OVERFLOW` now quotes 14200×13200 mm against 20025×12150 mm, 1050 mm down, as much as its upper page grows; with main's fixture (1000 mm eaves) put back, this branch gives ce1a0f0c, in which neither storey warns; SR7.1h (was 85737b29): the `W_DRAWING_OVERFLOW` message text reworded (the overrun is what is drawn beyond the building's outer faces; no margin gives way first); its numbers, SVG and lint() unchanged; CV11 (was 028d99d6): W_HOB_NO_LANDING registered
  ["c3bd4edaa4cb1a765a8020a517fbcaa2ad97420f3d3224100c01af736a6c4202", "test/fixtures/storeys-eaves-overflow.arch"],

  // RM9.2, see test/byte-identity-baseline.ts; was 3d10dfea. D27: this plan's stair stands in no wall, so `bounds()` reaching its break line widens the drawing 156 mm. Only the SVG, the Scene and the overlay moved: with the old ones put back the old digest returns.; was 3d10dfea. D27, the digest every law on `main` pins: this plan's stair stands in no wall, so `bounds()` reaching its break line widens the drawing 156 mm. No `sheet text` moved it: the form's rows stay as measured.
  ["5febcfb91b9a3e7bc23705df313a0ac218fb64f35aae5a19b607b313ddca79fb", "test/fixtures/zones-levels.arch"],

  // net room stamps and basis note (was ee9f057b)
  ["4592bd8d670003f53185fda5fd9c5eeaf4cf707b5487684a38ad1998f2e08a52", "test/fixtures/zones-wings.arch"],

  // RM9.299: fridge redrawn (was 21acf53f). net room stamps and basis note (was f4434d35); AF9 (was edc62a57): under `accessibility-advisory` (a 450 mm landing) `W_DOORWAY_BLOCKED` gains a maybe-incorrect move of the door; SVG, describe(), the diagnostics, the default lint() and the steps are unchanged, and with that fix taken out the old digest returns; CV11-examples (was 61565f38): example source edited (hob landings added)
  ["a2f304e232f81042ececc85b94f8fd9d3b1860150cdeda2c925cbcd12731be4b", "test/walls-from-rooms/relational.arch"],

  // RM9.299: fridge redrawn (was 63266c3e). net room stamps and basis note (was dcd7f821); CV11-examples (was beff13e3): example source edited (hob landings added)
  ["fbe184d85f54977318950be02730b8885bfa372573db9943da68026051bf6eef", "test/walls-from-rooms/studio.arch"],

  // RM9.496: 150 mm gap clears the bed (was 424367cd); RM9.299: fridge redrawn (was fbd89ca4). net room stamps and basis note (was f904d9fa); H10: +6 ring scan, +0 overlap; RM1.4: snapping is now reported (this test plan's 850x2000 sofa and 450x600 basin under grid 100 raise W_GRID_SNAPPED; steps 629 -> 757, +128 = two DIAGNOSTIC_STEPS) (was 73d42f0e); CO.1: +1 W_GRID_SNAPPED (a sizeless `against` piece on a grid), steps +64 = 1 x 64; see the header of test/block-stair-byte-identity.test.ts (was cd33c0b4); CV13 (was 4a1ab38e): twin source edited (the two chairs examples/two-bed gained); CV11-examples (was ede95165): example source edited (hob landings added); see the header of test/corner-window-byte-identity.test.ts (was cd33c0b4); see the header of test/gaps-byte-identity.test.ts (was cd33c0b4); see the header of test/shared-grid-byte-identity.test.ts (was cd33c0b4); see the header of test/sheet-text-byte-identity.test.ts (was cd33c0b4); see the header of test/void-rail-byte-identity.test.ts (was cd33c0b4); see the header of test/window-kinds-byte-identity.test.ts (was cd33c0b4); see the header of test/floor-materials-byte-identity.test.ts (was cd33c0b4); see the header of test/slab-clear-byte-identity.test.ts (was cd33c0b4)
  ["39d6ab77c32a6bd3fe43e66442ed269cefa42d141d424d7c6b2b802047efdd62", "test/walls-from-rooms/two-bed.arch"],

  // net room stamps and basis note (was ef6b4cf5)
  [
    "87cfb281d3239b9bf6497bc56157a193a5d257f8c196a25628cb21102b39f8b2",
    "test/walls-from-rooms/widen-after-authored.arch",
  ],

  // net room stamps and basis note (was 218c72e6)
  ["45bd75bcbe01752b8700914848d864571485c6441b8762e50790b5ee33e5e234", "test/walls-from-rooms/widen.arch"],

  // net room stamps and basis note (was 726bee42); CV-F1 (was 6e436733): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["0fb6ebc0cd8acfe4815c6b70aee278affd92acc8e7712d0bbba7eb17e5208bf6", "inline:clauses"],

  ["4df881b97667921f10ebabdc0ef5a593c8f5fbc8724a8fba1bd396d9554b8d05", "inline:curve-call-outs"],

  // net room stamps and basis note (was ffcbcbe4); H10: +15 ring scan, +8 overlap; `centreline_at`, see test/byte-identity-baseline.ts
  ["33a2c2190e8e6afdb639030c393a393338283a8496d33654a7fdc42af4ade06c", "inline:door-beside-excepted-L"],

  // net room stamps and basis note (was 9a461091); `centreline_at`, see test/byte-identity-baseline.ts; `W_SWING_OBSTRUCTED`'s hints name no `<wall>` on a derived wall (#401 residue): both lints' text alone, same steps
  ["661c63e76f6704a949e4a7d78bda2be2cb7b7b2a39b5d6f818c4b8bfbabdf113", "inline:door-positions"],

  // refused as it was, in the same steps: `E_UNKNOWN_REF` and `E_DATUM_UNPLACED` now name the room the line wrote, not `.top` (#401 residue); AF2 (was b699986d): `E_LAYOUT_REF` on room e is spanned on its unknown id `nowhere`, not the statement, and the search for a near room id charges 8 steps (1027 -> 1035); SVG, lint() and every other diagnostic are unchanged, and main's span and steps put back give b699986d; AF9 (was 49ed81b6): `E_OPENING_DATUM` on d4 (no position) and d5 (`at 800`, no datum) gains a has-placeholders fix and `E_OPENING_NIB` on d7 a maybe-incorrect move to `at 600 from start`, in `compile().diagnostics` and `describe().diagnostics`, and the refusal paths' search charges 49 steps (1035 -> 1084); SVG, lint(), every message and hint are unchanged, and with those fixes taken out and main's steps put back the old digest returns
  ["b5fc44cd1e1965550c229a17a86e73cbd08d8e1fabf53659616c7a5b1ef7eacd", "inline:door-refusals"],

  // net room stamps and basis note (was e6def61a); SR7.74b (was 082c0a3b): the label placer moves the lawn's label off the 9301 chain's line, so the drawing (SVG, Scene, overlay) and lint() (one W_ANNOTATION_OVERLAP report fewer) move; describe(), the diagnostics and the steps are unchanged, and with the base build's drawing and lint() put back the old digest returns; SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was 09bc7adf); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 6a28a319); SR7.1+SR7.38 (was b07b9ac3; chains off the ground; thickness figure outside); SR7.37 (was 3a10016b; tag fill and label mask); RM1.3a, see test/byte-identity-baseline.ts; RM1.3b overlay, see test/byte-identity-baseline.ts; RM9.2, see test/byte-identity-baseline.ts; RM9.6 CV14: W_STAIR_NO_VOID reports this plan (was 9d996ce4)
  ["4b59a1cfbdd2c3537e7fa3bde32ef4cb77dcdb2ec3440e6cfb84ccabb8129b5f", "inline:every-table"],

  // net room stamps and basis note (was e140a63b)
  ["d4e08e4273934c2d1300162ec2d45ddb7446a6e6bef0b0b7c435aca39c3dfe61", "inline:except-slanted"],

  // net room stamps and basis note (was 5e9ce6ca)
  ["a1df939c074966d4d7bb734a7176382bc473d23261862f2a0ab16547853686b2", "inline:floor-builtin"],

  ["ca2f11f54cbe3911ae422771a72a7267daf4824a02af4f35f41547a04a951915", "inline:floor-macro"],

  // net room stamps and basis note (was 3b98a4cd)
  ["8301043495aca97ea5fcc9e23acb2a2f875b79cf8913c6fc1412692bcc83f721", "inline:floor-on-the-next-line"],

  // net room stamps and basis note (was b635ccc8)
  ["e39d2a28cc5f18abdc6afa29190627dd28c700c704c3fb6d50c2a10bf30bc03d", "inline:floor-word-as-names"],

  // net room stamps and basis note (was bde3783a); SR7.38 (was c3bd0b21; thickness figure outside its unchained wall)
  ["1dc65d9c4397f6c658a4077d93579ee9acf7f7bc42b03ab2d948ffb27949d22c", "inline:fractional-sites"],

  // net room stamps and basis note (was 7de9d7af)
  ["e12aa02730aa0001ac2b5123c20e964043a10718451ac390ddd5a9ba6819b05a", "inline:hatch-list"],

  // AF4 (was d597000a): its `E_PARSE` now says what the parser expected at the token it stopped at (`expected`); SVG, lint() and every other key are unchanged, and deleting that key gives d597000a
  ["dcd7eac05152be82421449546682c87d67ae38414084f42e7f484e3a6cc77aaa", "inline:hidden-near-miss-0"],

  // AF4 (was 2df6f722): its `E_PARSE` now says what the parser expected at the token it stopped at (`expected`); SVG, lint() and every other key are unchanged, and deleting that key gives 2df6f722
  ["331dfaa171e1d333393f6be74240dbe9b9423a14d0ed04f317ceb6cc385ccc88", "inline:hidden-near-miss-1"],

  // AF4 (was 6bbdf23e): its `E_PARSE` now says what the parser expected at the token it stopped at (`expected`); SVG, lint() and every other key are unchanged, and deleting that key gives 6bbdf23e; RM9.79 (was 1f44eaef): its `E_PARSE.expected` gains `route`, a new statement keyword; SVG, describe(), lint() and every other key are unchanged, and taking `route` back out of `expected` gives 1f44eaef; RM9.146 (was f9b1b03f): its `E_PARSE.expected` gains `roof_window`, a new statement keyword; taking it back out of every `expected` gives f9b1b03f
  ["fde0df6d089aec339b4608049b620956138c1e5047c1a21c7bfa16b6d85431e9", "inline:hidden-near-miss-2"],

  // AF4 (was 1f8afe52): its `E_PARSE` now says what the parser expected at the token it stopped at (`expected`); SVG, lint() and every other key are unchanged, and deleting that key gives 1f8afe52
  ["1ff1bb21132c148762f588969326814d2b10940d19a723c19b210b450f09e3b2", "inline:hidden-near-miss-3"],

  // AF4 (was b805fc52): its `E_PARSE` now says what the parser expected at the token it stopped at (`expected`); SVG, lint() and every other key are unchanged, and deleting that key gives b805fc52
  ["4bbd7521d93aab6c0b978c241e782a30246eafeabbce37ceda3657d6703305bb", "inline:hidden-near-miss-4"],

  // AF4 (was ee1c8d22): its `E_PARSE` now says what the parser expected at the token it stopped at (`expected`); SVG, lint() and every other key are unchanged, and deleting that key gives ee1c8d22
  ["c514ea4ce439a51f44ba78a3841020339805aa8cd29bbc172229c98d393866f1", "inline:hidden-near-miss-5"],

  ["fda12b19ce45f94a463846f4eb5c48e14ce8f4c0d8f8f56964232ac5a7d5dd63", "inline:hidden-on-the-next-line"],

  // net room stamps and basis note (was 5c3bacfa)
  ["de34a387074b7ff67313167dd56887e5d9832645f4ddfd6d4f1667d80d4fe824", "inline:hidden-reassigned"],

  // net room stamps and basis note (was d4b70387)
  ["0da860ab303ffdf4b443107226c5627757755ef6a3cbe3200de7033b6ec5b16e", "inline:hidden-word-as-names"],

  // net room stamps and basis note (was f3b8b757); H10: +15 ring scan, +8 overlap
  ["a38511f03dea537d4677dab15c1a9a0efcfca2de1844710651838778e8c3e1ee", "inline:issue-hybrid"],

  // net room stamps and basis note (was 82835f28)
  ["6d0478aa5655f11239605c6ec45ff4fdcc690ef6a51e0d11e58096bf829876e0", "inline:mirror-macro"],

  // net room stamps and basis note (was 83bcd0e4)
  ["a4bcb61c3a8084a724b47a6221bc1aed69cb2960fd5702247b1c3c52f8f11e24", "inline:mirror-on-the-next-line"],

  // net room stamps and basis note (was da06189e)
  ["f8c17e176d9ca0a18d73f2f871939103bd3c5873d010c52819ee8cee0ab09dce", "inline:mirror-place"],

  // net room stamps and basis note (was c8abca67)
  ["44e99951a0701914b9d4be493e2cff20b9d687fdc3f8bf19c1de67be6e230c46", "inline:mirror-word-as-names"],

  // AF7 (RM-D69): only added related notes (was 5c4c306e, AF7_MAIN); RM9.67: overlapping rooms counted once in totals (was 6dce1e46)
  ["4a1fb16cb621e881c39876ba9d7b0fdb5143ab9a8c6c86f7ee126d86c49f7f6c", "inline:overlap-no-grid"],

  // AF7 (RM-D69): only added related notes (was d351b7c1, AF7_MAIN); RM9.67: overlapping rooms counted once in totals (was 76d15f0a)
  ["62c512a9c98b122baea072483886d154a5a2c76e0c5fd627c650c02aef8cf344", "inline:overlap-past-the-grid"],

  // net room stamps and basis note (was 6b7f2d2d); AF7 (RM-D69): only added related notes (was 77ecc92e, AF7_MAIN); RM9.67: overlapping rooms counted once in totals (was 8f36ee9b)
  ["761b33233d4e50ffa85e65f8626a87b9dfa4b540a7517ab2b53c8bb505a25d42", "inline:sheet-macro"],

  // AF4 (was 1f92cd16): its `E_PARSE` now says what the parser expected at the token it stopped at (`expected`); SVG, lint() and every other key are unchanged, and deleting that key gives 1f92cd16; RM9.79 (was 0b8eca73): its `E_PARSE.expected` gains `route`, a new statement keyword; SVG, describe(), lint() and every other key are unchanged, and taking `route` back out of `expected` gives 0b8eca73; RM9.146 (was 420e714e): its `E_PARSE.expected` gains `roof_window`, a new statement keyword; taking it back out of every `expected` gives 420e714e
  ["b9337519648798bb2ea3538af82fb8769be60c3460b0191850f08a60856e3573", "inline:sheet-near-miss-0"],

  // AF4 (was 1f92cd16): its `E_PARSE` now says what the parser expected at the token it stopped at (`expected`); SVG, lint() and every other key are unchanged, and deleting that key gives 1f92cd16; RM9.79 (was 0b8eca73): its `E_PARSE.expected` gains `route`, a new statement keyword; SVG, describe(), lint() and every other key are unchanged, and taking `route` back out of `expected` gives 0b8eca73; RM9.146 (was 420e714e): its `E_PARSE.expected` gains `roof_window`, a new statement keyword; taking it back out of every `expected` gives 420e714e
  ["b9337519648798bb2ea3538af82fb8769be60c3460b0191850f08a60856e3573", "inline:sheet-near-miss-1"],

  // AF4 (was 1f92cd16): its `E_PARSE` now says what the parser expected at the token it stopped at (`expected`); SVG, lint() and every other key are unchanged, and deleting that key gives 1f92cd16; RM9.79 (was 0b8eca73): its `E_PARSE.expected` gains `route`, a new statement keyword; SVG, describe(), lint() and every other key are unchanged, and taking `route` back out of `expected` gives 0b8eca73; RM9.146 (was 420e714e): its `E_PARSE.expected` gains `roof_window`, a new statement keyword; taking it back out of every `expected` gives 420e714e
  ["b9337519648798bb2ea3538af82fb8769be60c3460b0191850f08a60856e3573", "inline:sheet-near-miss-2"],

  // AF4 (was 1f92cd16): its `E_PARSE` now says what the parser expected at the token it stopped at (`expected`); SVG, lint() and every other key are unchanged, and deleting that key gives 1f92cd16; RM9.79 (was 0b8eca73): its `E_PARSE.expected` gains `route`, a new statement keyword; SVG, describe(), lint() and every other key are unchanged, and taking `route` back out of `expected` gives 0b8eca73; RM9.146 (was 420e714e): its `E_PARSE.expected` gains `roof_window`, a new statement keyword; taking it back out of every `expected` gives 420e714e
  ["b9337519648798bb2ea3538af82fb8769be60c3460b0191850f08a60856e3573", "inline:sheet-near-miss-3"],

  // AF4 (was 1f92cd16): its `E_PARSE` now says what the parser expected at the token it stopped at (`expected`); SVG, lint() and every other key are unchanged, and deleting that key gives 1f92cd16; RM9.79 (was 0b8eca73): its `E_PARSE.expected` gains `route`, a new statement keyword; SVG, describe(), lint() and every other key are unchanged, and taking `route` back out of `expected` gives 0b8eca73; RM9.146 (was 420e714e): its `E_PARSE.expected` gains `roof_window`, a new statement keyword; taking it back out of every `expected` gives 420e714e
  ["b9337519648798bb2ea3538af82fb8769be60c3460b0191850f08a60856e3573", "inline:sheet-near-miss-4"],

  // AF4 (was 03f61da7): its `E_PARSE` now says what the parser expected at the token it stopped at (`expected`); SVG, lint() and every other key are unchanged, and deleting that key gives 03f61da7
  ["93c71098bef6e6816ebe9bbc8d464f1ff60b3e7af7c58e675feb08935babc6db", "inline:sheet-near-miss-in-a-level-0"],

  // AF4 (was 03f61da7): its `E_PARSE` now says what the parser expected at the token it stopped at (`expected`); SVG, lint() and every other key are unchanged, and deleting that key gives 03f61da7
  ["93c71098bef6e6816ebe9bbc8d464f1ff60b3e7af7c58e675feb08935babc6db", "inline:sheet-near-miss-in-a-level-1"],

  // AF4 (was 03f61da7): its `E_PARSE` now says what the parser expected at the token it stopped at (`expected`); SVG, lint() and every other key are unchanged, and deleting that key gives 03f61da7
  ["93c71098bef6e6816ebe9bbc8d464f1ff60b3e7af7c58e675feb08935babc6db", "inline:sheet-near-miss-in-a-level-2"],

  // net room stamps and basis note (was b26bc512); AF7 (RM-D69): only added related notes (was 4ee5b0cc, AF7_MAIN); RM9.67: overlapping rooms counted once in totals (was 28c7d3bc)
  ["c7c00c1ce471bdf37cb4b080392d0536b616dc1436a107bbdd4abfeb8a0ffc55", "inline:sheet-word-as-names"],

  // net room stamps and basis note (was 0bb5e184); RM1.3a, see test/byte-identity-baseline.ts; RM1.2a, see test/byte-identity-baseline.ts; RM1.2a review, see test/byte-identity-baseline.ts; RM1.3b overlay, see test/byte-identity-baseline.ts; RM9.2, see test/byte-identity-baseline.ts; RM9.6 CV14: W_STAIR_NO_VOID reports this plan (was 802586e9); ARC2c: its stair messages name the storey once (was 68d65af3)
  ["baa2327fe827270304683340318ad820386a06329a0cfe75378806d65a5bb3ba", "inline:stair-arrival"],

  // AF4 (was 57879436): its `E_PARSE` now says what the parser expected at the token it stopped at (`expected`); SVG, lint() and every other key are unchanged, and deleting that key gives 57879436
  ["1e9d114fa6522be3335f490693d677a052fc7363fd0bbc2b07b2f0849fe16494", "inline:stair-parse-refusals"],

  // net room stamps and basis note (was 0ba94606)
  ["d6da2b3d7ce87c801644b003642e0f631c490637ce9ed6199454a84362e7ed7d", "inline:stair-placed"],

  ["e6eed958e1d4cea68f7981fce9964af4b5a26fa3d09ad3eafebb0992ce5cb727", "inline:stair-refusals"],

  // net room stamps and basis note (was f1497554)
  ["59b967d7a5281e4e5faaf9e88c5bb2360aa843a6028c783683350db33970d2a7", "inline:stair-square-and-narrow"],

  // net room stamps and basis note (was 80338256)
  ["138b1424dd114d97559f8e5411116135b36771e1cb69d9ff851ffb6fed548379", "inline:stair-words-as-names"],

  // net room stamps and basis note (was fe5d6778); H10: +15 ring scan, +8 overlap
  ["d9f67885df96b5fd60695e68fb53bd9ecefd88b67c6f5f43bb176d0df310c6ca", "inline:typed-walls"],

  ["5c13261d26b3e823caca5be0039c06c3b20432086d11afc430f89fc1e2cd2fc4", "plans:clauses-refused"],

  // net room stamps and basis note (was 27fd4888)
  ["26f560b6dbd1ba222126af864802f2c45a0f36c6a6f55223a131a076579613ac", "plans:coexist"],

  // net room stamps and basis note (was 0270eae7); H10: +6 ring scan, +0 overlap; CV-F1 (was ebc0bb54): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["117d128afd99bd70a3db686d3e71e0f63a6af1c2cf187316a54fc914c8a76554", "plans:courtyard"],

  // net room stamps and basis note (was 01402210)
  ["d9207297063971502576c2960bfe1bd67c2498e53f140fb46c2633fb75118ce4", "plans:instances"],

  // net room stamps and basis note (was 04225c59); CV-F1 (was fc878a60): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["adfe00b84d2356bc52d9f682fb768df6c4fc43e1471fd3466478401eb15a6a8b", "plans:open-instances"],

  // net room stamps and basis note (was 51afd9a7); SR7.1c (was 3aaa811b; SVG only: the 100 thickness figure leaves the boundary `open between a and b` voids whole, which the drawing does not show, for the drawn b|c wall; with that fix off the old digest returns); SR7.38 (was af558fd3; thickness figure outside its unchained wall); SR7.37 (was 3eb57e6f; tag fill); CV-F1 (was 3242407c): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["50da7255f2ee1077e761237daf0fe2db0b5895f06c9e4cdc1eb5f16e9b3c9094", "plans:open-plan"],

  // net room stamps and basis note (was fa33d4d5); CV-F1 (was 51d28947): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["e68e9eb5d2ac77b637ce4fde5701a5b8f9f2d105bacbf5f7b1e14dc6b2f4486b", "plans:open-width"],

  // AF7 (RM-D69): only added related notes (was f48b445c, AF7_MAIN)
  ["7be9dcaea4b587b54406854ef539cadc05716ccb4433818abac8a9b4ba18815d", "plans:refused"],

  // RM9.299: fridge redrawn (was 63266c3e). net room stamps and basis note (was dcd7f821); CV11-examples (was beff13e3): example source edited (hob landings added)
  ["fbe184d85f54977318950be02730b8885bfa372573db9943da68026051bf6eef", "plans:studio-twin"],

  // RM9.496: 150 mm gap clears the bed (was 424367cd); RM9.299: fridge redrawn (was fbd89ca4). net room stamps and basis note (was f904d9fa); H10: +6 ring scan, +0 overlap; RM1.4: snapping is now reported (this test plan's 850x2000 sofa and 450x600 basin under grid 100 raise W_GRID_SNAPPED; steps 629 -> 757, +128 = two DIAGNOSTIC_STEPS) (was 73d42f0e); CO.1: +1 W_GRID_SNAPPED (a sizeless `against` piece on a grid), steps +64 = 1 x 64; see the header of test/block-stair-byte-identity.test.ts (was cd33c0b4); CV13 (was 4a1ab38e): twin source edited (the two chairs examples/two-bed gained); CV11-examples (was ede95165): example source edited (hob landings added); see the header of test/corner-window-byte-identity.test.ts (was cd33c0b4); see the header of test/gaps-byte-identity.test.ts (was cd33c0b4); see the header of test/shared-grid-byte-identity.test.ts (was cd33c0b4); see the header of test/sheet-text-byte-identity.test.ts (was cd33c0b4); see the header of test/void-rail-byte-identity.test.ts (was cd33c0b4); see the header of test/window-kinds-byte-identity.test.ts (was cd33c0b4); see the header of test/floor-materials-byte-identity.test.ts (was cd33c0b4); see the header of test/slab-clear-byte-identity.test.ts (was cd33c0b4)
  ["39d6ab77c32a6bd3fe43e66442ed269cefa42d141d424d7c6b2b802047efdd62", "plans:two-bed-twin"],

  // net room stamps and basis note (was cfff7f7e); CV-F1 (was bc452991): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["b0ac65fd7b38431d787c0898fa41867691c8c277e2760f4601861c1a292f910c", "plans:void-hole"],

  // net room stamps and basis note (was 218c72e6)
  ["45bd75bcbe01752b8700914848d864571485c6441b8762e50790b5ee33e5e234", "plans:widen-4000"],

  // net room stamps and basis note (was f472897e)
  ["0d58002348205dd1eb46b080d7d7ebc52ee898faaf1722a09b3c836c3abcadbf", "plans:widen-4500"],
]);

/**
 * `stairLawDigest` over `af7StrippedApi` (`test/helpers/af7-notes.ts`): the rows with the related notes AF7 added taken out.
 */
export const STAIR_WITHOUT_NOTES = digestTable("STAIR_WITHOUT_NOTES", [
  // RM9.67: overlapping rooms counted once in totals (was 5c4c306e)
  ["b5741fd589efe64c7d232be120b9bac0341c27eed6668a7859a3c727d8f7878b", "inline:overlap-no-grid"],

  // RM9.67: overlapping rooms counted once in totals (was d351b7c1)
  ["0749f575513ba90eedcd2bc2b0bb82e63f2b87a34053e86252ce9ddd240305e1", "inline:overlap-past-the-grid"],

  // net room stamps and basis note (was 77ecc92e); RM9.67: overlapping rooms counted once in totals (was b4b8e8e2)
  ["1a15942f3614ff82df0e278c817596e088733925e4c31104a8301f049ce1bb6e", "inline:sheet-macro"],

  // net room stamps and basis note (was 4ee5b0cc); RM9.67: overlapping rooms counted once in totals (was a4746332)
  ["bc4535021f89268c7ce96eb9eb2f5a867629f5d79285ed7fbc2570e794497e6e", "inline:sheet-word-as-names"],

  ["f48b445c3d8f3499ece29b70d20c50207c34adc80e430edccc3d9f6cd36eb114", "plans:refused"],
]);

/**
 * The same, with `describe()` adding room areas row by row (`describeWithRowSums`), as before RM9.67.
 */
export const STAIR_WITH_ROW_SUMS = digestTable("STAIR_WITH_ROW_SUMS", [
  // the value before RM9.67 (overlapping rooms counted once in totals): putting the row-by-row sums back must give it
  ["5c4c306eedf487223c5312a498a898c752023c994920234b90c60c9e7705fc22", "inline:overlap-no-grid"],

  // the value before RM9.67 (overlapping rooms counted once in totals): putting the row-by-row sums back must give it
  ["d351b7c1dfda4e1507d1a093def7de5609c3ee1793b457d8b72d702ede7f1415", "inline:overlap-past-the-grid"],

  // the value before RM9.67 (overlapping rooms counted once in totals): putting the row-by-row sums back must give it; net room stamps and basis note (was 77ecc92e)
  ["b4b8e8e2644d9288d07f2803f5e3a000b4cd8fbf4d982adfe272ff062aba624a", "inline:sheet-macro"],

  // the value before RM9.67 (overlapping rooms counted once in totals): putting the row-by-row sums back must give it; net room stamps and basis note (was 4ee5b0cc)
  ["a4746332df60fddf09dd89445585407020c33cb484ff0e2398c6ee40c7c6f275", "inline:sheet-word-as-names"],
]);
