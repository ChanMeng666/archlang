/**
 * Measured digests several byte-identity laws read (card RM9.579), one row to a plan: change a row here and every law
 * that names it follows. A row moves only as `docs/testing.md` § 3 says, its reason in the comment above it
 * ("was" is the digest before). Keep the blank line between two rows: with it, branches that move different
 * plans merge without a conflict.
 */

import { digestTable } from "../helpers/digest-table.js";
import { WALLS_FROM_ROOMS_ALIASES } from "../tables/walls-from-rooms-plans.js";

/**
 * `stairLawDigest` (`test/helpers/block-stair-law.ts`).
 */
export const STAIR = digestTable("STAIR", [
  // net room stamps and basis note (was e33e9923)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was c5fcd911).
  ["f3a1b4f39d7fac71522e0a1b255d9977601c2186abc069bab1a3e110f303dd4f", "examples/accessible.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 30128834). RM9.520: two openings on arcs move 21 mm onto them (was 2cbb7a53); Net stamp precision (was 2cbb7a53). net room stamps and basis note (was bd2c1700); H10: +1469 ring scan, +939 overlap. RM9.45 round 4: half-up net rounding (was 8f2c02fb)
  // RM9.630: parallel jambs on curved doorways (was a59980a1).
  ["1992ed835f32043bec1323f4bd3ab68961a8809ef3fb06cdc774f13eb69a9a6c", "examples/aquarium.arch"],

  // net room stamps and basis note (was 90680592)
  ["d04f08347a425787c36d2927c09f0bb6b3f734f3ce7297c972873615f4490ccc", "examples/attached.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 1539cffa). RM9.299: fridge redrawn (was 8ad33840). net room stamps and basis note (was 2fd62cb9); H10: +6 ring scan, +0 overlap; CV13 (was 6f42bf9e): example source edited (chairs added); CV11-examples (was 199a5fd1): example source edited (hob landings added)
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was c406b929).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was c406b929).
  ["d1a1c96546cac2791574986a756ad543b5bf961ecba46794f1f69acca0ae6bba", "examples/bungalow.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 93ffe20e). RM9.510: a free wall end stops on its last point (was 18292144); RM9.542: classroom-block's first pupil pan stands 25 mm along its wall (was 6ad5390e). net room stamps and basis note (was 6cfa5af4); SR7.37 (was d49a6cfc; tag fill)
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 00e467d6).
  ["5f61607117b5eefb8745ba6a2a90696bab1663f3e2dfbdd8daee9f7b70b988ad", "examples/classroom-block.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was d2f6a630). single rounding of room stamps (was d2f6a630); net room stamps and basis note (was cd9455d9); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was c442a6f4); RM9.45 round 4: half-up net rounding (was 9529f166)
  // RM9.667: round deducted stamps once (was ba83141a).
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 3311b408).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 3311b408).
  ["056ea90c92109e4c66952e49f35fa8488e6890d2886abe92d0261e6160a1fb15", "examples/clinic.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 756cdbb7). RM9.299: fridge redrawn (was ed1a091a). net room stamps and basis note (was 87674542); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 5b236fa2); #367, see test/byte-identity-baseline.ts; CV11-examples (was eaa167d4): example source edited (hob landings added)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 74361f05).
  ["c9f1fda9ddf30f82001ece83edf64b7642fd87290e4abedcbd750b42ef8ba0a2", "examples/corner-cafe.arch"],

  // RM9.299: fridge redrawn (was c846fbfb); RM9.299: bunk_bed and crib redrawn (was 6d1574ec); net room stamps and basis note (was 92bc9535); SR7.74h: courtyard-family's patio 500 mm deeper, pergola 2800x2000, fire pit and chairs moved west (was f7ee8f5b); SR7.74a: courtyard-family's garden pieces moved off the overall chain (pergola 3000x2000) (was 50face33); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was 87c48c37); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was ef2bc67a); SR7.1 (was a6525197; chains stand off the building, not the ground); SR7.37 (was aed4e016; label mask); new example (RM8.5, the courtyard-family showcase); CO.1: the example writes its snapped `against` size out (+14 bytes), so only spans and the steps of the written clauses (+2) moved; see the header of test/block-stair-byte-identity.test.ts (was 64e5593c); CV11-examples (was c6b64e3f): example source edited (hob landings added); see the header of test/corner-window-byte-identity.test.ts (was 64e5593c); see the header of test/gaps-byte-identity.test.ts (was 64e5593c); see the header of test/shared-grid-byte-identity.test.ts (was 64e5593c); see the header of test/sheet-text-byte-identity.test.ts (was 64e5593c); see the header of test/void-rail-byte-identity.test.ts (was 64e5593c); see the header of test/window-kinds-byte-identity.test.ts (was 64e5593c); see the header of test/floor-materials-byte-identity.test.ts (was 64e5593c); see the header of test/slab-clear-byte-identity.test.ts (was 64e5593c); RM9.613: a door onto a walled-in court is no entrance (was ca5823b6)
  // RM9.347: courtyard-family bedroom window moved along the wall (was 45da60f1).
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 513dcfc5).
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 513dcfc5).
  ["fb79323f991d1edc888697725ade1f4161cf5267ab1d436e7e735d992c1bd585", "examples/courtyard-family.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was ba7d69c1). RM9.299: fridge redrawn (was 209c04d9); Net stamp precision (was 209c04d9). net room stamps and basis note (was f68c4e2b); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 75edf172); H10: +34 ring scan, +0 overlap; CV13 (was e9866c6c): example source edited (chairs added); CV11-examples (was 5f557f7a): example source edited (hob landings added); RM9.45 round 4: half-up net rounding (was 6933e576)
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was e586bb2d).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was e586bb2d).
  ["b0fb44dfdde1961c1861fcf00f1e46ec306e0bcfe26ce0e61adff0bf7731330f", "examples/courtyard-house.arch"],

  // RM9.552: door hints offer only what fits (was 654ffc6e); RM9.496: swing gap wording and width at equality (was 63f994eb); RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 2c968c1a); RM9.299: vanity redrawn (was 6c36e86a); RM9.299: the bidet redrawn (was cd85abea); net room stamps and basis note (was 2a18fd8f); CV11-examples (was fcb5a98c): example source edited (hob landings added)
  // RM9.1003 (was 77edd617): only W_PATH_TOO_NARROW under accessibility-advisory; the nearer room, written later, has its own.
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 77edd617).
  ["743ec15eeacda2df69e93a4067e9d8917373f990c08192cc370eed5d8109178a", "examples/furnished-flat.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 02b150b7). Net stamp precision (was a1fac46e). single rounding of room stamps (was 02b150b7); net room stamps and basis note (was 5ebdd5ec); H10: +21 ring scan, +8 overlap
  // RM9.667: round deducted stamps once (was d23418fc).
  // RM9.820: overall size rounded to 0.01 mm (was 84465b4f).
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 84465b4f).
  ["9ca2019026e762e54af828c6e72de06915981ca5038cd8ddf3f7fed669d8bcb7", "examples/gallery-l.arch"],

  // RM9.299: dryer, fridge redrawn (was 7cabd24c); RM9.299: the bicycle redrawn (was cb7a99cc); RM9.133: balcony rail written out on its three free sides, none along the door (was 737576c1); single rounding of room stamps (was 737576c1); net room stamps and basis note (was 6c1dd2dd); SR7.74h: garden-house's patio table and umbrella moved 500 mm east and 400 mm north (was bb2174f0); SR7.74a: garden-house's patio table and umbrella moved off the overall chain (was 79005c03); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was a8957711); SR7.73: lounger drawn along its length (was 045e5c19); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was da281983); SR7.2: level 2 draws only a balcony, no ground, so it drops the lot line and its frame (was 6478076c); plan fix: lounger moved out of the dims band (SR7.1 review M2) (was 8150c03a); SR7.1 (was 821d7a84; chains stand off the building, not the ground); SR7.37 (was 8ac4c45a; label mask); H10: +36 ring scan, +0 overlap; RM1.3a, see test/byte-identity-baseline.ts; RM1.3b, see test/byte-identity-baseline.ts; RM1.3b overlay, see test/byte-identity-baseline.ts; CO.1: the example writes its 2 snapped `against` sizes out (+26 bytes), so only spans and the steps of the written clauses (+8) moved; see the header of test/block-stair-byte-identity.test.ts (was dd673d71); RM9.2, see test/byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 6d595522); CV11-examples (was 6b0d83c3): example source edited (hob landings added); RM9.45 round 4: half-up net rounding (was db9b12fd); see the header of test/corner-window-byte-identity.test.ts (was dd673d71); see the header of test/gaps-byte-identity.test.ts (was dd673d71); see the header of test/shared-grid-byte-identity.test.ts (was dd673d71); see the header of test/sheet-text-byte-identity.test.ts (was dd673d71); see the header of test/void-rail-byte-identity.test.ts (was dd673d71); see the header of test/window-kinds-byte-identity.test.ts (was dd673d71); see the header of test/floor-materials-byte-identity.test.ts (was dd673d71); see the header of test/slab-clear-byte-identity.test.ts (was dd673d71)
  // RM9.667: round deducted stamps once (was bb9354a0).
  // RM9.735: pool fence over lawn (was a7a1e473).
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 8f9b9e4a).
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 8f9b9e4a).
  ["5ce5f5ac102397cf9c34a78095e0559a576d2ca828eaf6b5f42e4b26df8f032f", "examples/garden-house.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was ca2b57f8). RM9.438: example source edited (was 59acc442); RM9.299: fridge redrawn (was 91c7668a). net room stamps and basis note (was d6729d14); CV13 (was e9080ba7): example source edited (chairs added); CV11-examples (was 8be510d3): example source edited (hob landings added)
  // RM9.923 F6, a narrow door is named once (was 0895b23a).
  ["a8add66e100c58ae99c2f20f3d598b9a68a4bacdfd2b2b8d3b8f2fde9f724f90", "examples/garden-loft.arch"],

  // RM9.609: hexagon-pavilion's east and west partitions run into the drum (was 00463883). RM9.510: a free wall end stops on its last point (was 29da3b6c); RM9.520: four windows on arcs move 1.7 mm onto them (was 84052326); RM9.367: remove duplicate φ6000 (was caabe59c). net room stamps and basis note (was bf0f2343); H10: +36 ring scan, +92 overlap; CV13 (was 6544b4c8): example source edited (chairs added)
  // RM9.630: parallel jambs on curved doorways (was 642a0eee).
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 320ca14f).
  // RM9.923 F1: the circulation overlay only; RM-D488: `detourRatio` counts from the door's inner wall face (was 320ca14f).
  ["02193480650e6f5be8dd6e7d2627171795f5028cc221f3d80d5e4562ee8b72b3", "examples/hexagon-pavilion.arch"],

  // RM9.1013: a `sofa_l` is checked by the L it draws (was 027ff802). RM9.621: the wall-thickness figures leave the floor for one line of words (was 85976218). RM9.594: `W_DOORWAY_BLOCKED` names the second piece in the approach, `sun_lounger`, under the accessibility profile (was 025065cf); RM9.551: lint hints name a change that was tried (was 1df930f9); RM9.552: door hints offer only what fits (was 2237773d); RM9.520: window_10 moves 28.3 mm onto its arc (was 7b093921); RM9.496: swing gap wording (was 282174c2); RM9.299: dishwasher, dryer, fridge redrawn (was d9ba5869). net room stamps and basis note (was 9a79dc59); SR7.76: the island's hob plate stands a pan landing (HOB_LANDING_MM) from its end (was 0bade3f4); SR7.73: lounger drawn along its length (was 02886ed9); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 6f7b5023); SR7.1 (was 17c592eb; chains stand off the building, not the ground); SR7.37 (was b82eb6d4; label mask); H10: +32 ring scan, +0 overlap; RM1.3a, see test/byte-identity-baseline.ts; RM1.3b, see test/byte-identity-baseline.ts; RM1.3b overlay, see test/byte-identity-baseline.ts; CO.1: the example writes its 3 snapped `against` sizes out (+40 bytes), so only spans and the steps of the written clauses (+12) moved; see the header of test/block-stair-byte-identity.test.ts (was 6a0a3529); RM9.2, see test/byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was c9f89e9a); CV11-examples (was 2ddd96e7): example source edited (hob landings added); see the header of test/corner-window-byte-identity.test.ts (was 6a0a3529); see the header of test/gaps-byte-identity.test.ts (was 6a0a3529); see the header of test/shared-grid-byte-identity.test.ts (was 6a0a3529); see the header of test/sheet-text-byte-identity.test.ts (was 6a0a3529); see the header of test/void-rail-byte-identity.test.ts (was 6a0a3529); see the header of test/window-kinds-byte-identity.test.ts (was 6a0a3529); see the header of test/floor-materials-byte-identity.test.ts (was 6a0a3529); see the header of test/slab-clear-byte-identity.test.ts (was 6a0a3529)
  // RM9.936 (RM-D487, was 8fa6dc6e): hillside-villa's garage is 200 mm short of two bays and says `expect`.
  // RM9.949 (was f99799a3): a sliding door is read by its one moving panel, or the example door changed.
  // RM9.820 (was f99799a3): overall size rounded to 0.01 mm.
  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 85976218). RM9.594: `W_DOORWAY_BLOCKED` names the second piece in the approach, `sun_lounger`, under the accessibility profile (was 025065cf); RM9.551: lint hints name a change that was tried (was 1df930f9); RM9.552: door hints offer only what fits (was 2237773d); RM9.520: window_10 moves 28.3 mm onto its arc (was 7b093921); RM9.496: swing gap wording (was 282174c2); RM9.299: dishwasher, dryer, fridge redrawn (was d9ba5869). net room stamps and basis note (was 9a79dc59); SR7.76: the island's hob plate stands a pan landing (HOB_LANDING_MM) from its end (was 0bade3f4); SR7.73: lounger drawn along its length (was 02886ed9); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 6f7b5023); SR7.1 (was 17c592eb; chains stand off the building, not the ground); SR7.37 (was b82eb6d4; label mask); H10: +32 ring scan, +0 overlap; RM1.3a, see test/byte-identity-baseline.ts; RM1.3b, see test/byte-identity-baseline.ts; RM1.3b overlay, see test/byte-identity-baseline.ts; CO.1: the example writes its 3 snapped `against` sizes out (+40 bytes), so only spans and the steps of the written clauses (+12) moved; see the header of test/block-stair-byte-identity.test.ts (was 6a0a3529); RM9.2, see test/byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was c9f89e9a); CV11-examples (was 2ddd96e7): example source edited (hob landings added); see the header of test/corner-window-byte-identity.test.ts (was 6a0a3529); see the header of test/gaps-byte-identity.test.ts (was 6a0a3529); see the header of test/shared-grid-byte-identity.test.ts (was 6a0a3529); see the header of test/sheet-text-byte-identity.test.ts (was 6a0a3529); see the header of test/void-rail-byte-identity.test.ts (was 6a0a3529); see the header of test/window-kinds-byte-identity.test.ts (was 6a0a3529); see the header of test/floor-materials-byte-identity.test.ts (was 6a0a3529); see the header of test/slab-clear-byte-identity.test.ts (was 6a0a3529)
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 8fa6dc6e).
  ["ef320bbcae1dfa006d946931f77b76073209c95aadb7a58f1f1fe864ac418ab0", "examples/hillside-villa.arch"],

  // RM9.552: door hints offer only what fits (was d6ba2984); RM9.496: swing gap wording (was 1b98f00a). net room stamps and basis note (was 8fa9d598); CV11-examples (was 943cb8db): example source edited (hob landings added)
  ["05aa1792db585e01cbde151ead44eb38cf055893c8d15a4dbdf0bf64f0a5e524", "examples/imports.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was a468a4e1). net room stamps and basis note (was ba3a52a9); new example (P4, the knobs example), as in ./block-stair-byte-identity.test.ts; CV11-examples (was 5ab98e5e): example source edited (hob landings added)
  // RM9.347: knob-flat bedroom window moved to the right wall (was 81e1b4db).
  // RM9.1003 (was 31470992): only W_PATH_TOO_NARROW under accessibility-advisory; it is on the room nearest the entrance, not the first written.
  // RM9.923 F6, a narrow door is named once; RM-D488: `detourRatio` counts from the door's inner wall face (was 31470992).
  ["a80a7b31b4037e772d76e3dddff37ada841f678c5c4291985d0a786a4e12eb09", "examples/knob-flat.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 02a9d1c7). RM9.551: lint hints name a change that was tried (was b04f260d); RM1.5b: the north arrow's last decimal rounds a half away from zero (was 8bceaafb); RM9.299: fridge redrawn (was 3a5e3427). net room stamps and basis note (was 7bcd17e5); CV13 (was 9613d624): example source edited (chairs added); CV11-examples (was d454b143): example source edited (hob landings added)
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was cf1f030f).
  ["4bbee009cc97a5a5668930f5a980b9f4ed45f859119abe1c204f93559c02dae4", "examples/laneway-house.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was f35981e8). RM9.367: remove duplicate R8000 and φ16000 (was 8c3d10d1); RM9.299: fridge redrawn (was 88428b3f). net room stamps and basis note (was 337ecd1a); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was afb8fe77); CV11-examples (was 9cb4907a): example source edited (hob landings added)
  // RM9.630: parallel jambs on curved doorways (was be3a04a6).
  // RM9.923 F1: the circulation overlay only; RM-D488: `detourRatio` counts from the door's inner wall face (was 15e91986).
  ["03fde8cff526ac102e04b981bd1aac7475cfc4478703174e82aca574a070247e", "examples/library.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 8d09050e). RM9.552: door hints offer only what fits (was 78d643b1); RM9.496: swing gap wording and width at equality (was 09f3a9c4). net room stamps and basis note (was d3c100ef); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was cff60bd4); RM9.424: the corner of two walls is mitred (was 6c7b24d4); RM9.460: bbox_outer follows the drawn corner; owner agreed 2026-12-25 (was 4a2ec202)
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was e31059b9).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was e31059b9).
  ["43100716c220241474756d6cd2a1f449f78fa9c8317169415ae416a49c09f55f", "examples/materials.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 9d2bb4b6). net room stamps and basis note (was 289fb16b)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was b2dfa7bf).
  ["7cb3ff96762e41b4e8b7bdc9e76f16f4bed830d13697fcb9a90f2eddec1d8bb9", "examples/museum-wing.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was f85ce352). RM1.3c: museum-wings' two main leaves are one doorway (was 7166f761). net room stamps and basis note (was e19d0a54)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 00bc52ac).
  ["37ba893d7213a67a8ffb76fff2308e9b7d3b6362fe8e139425dd42a4d8aa12a5", "examples/museum-wings.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was febb18fe). RM9.469: overlay walk goes round columns (was e6d0fbe1); Net stamp precision (was e6d0fbe1). net room stamps and basis note (was 0f549bd3); CO.1: the example writes its 5 snapped `against` sizes out (+65 bytes), so only spans and the steps of the written clauses (+10) moved; see the header of test/block-stair-byte-identity.test.ts (was 8acbd708); RM9.45 round 4: half-up net rounding (was 7ac27bb8); see the header of test/corner-window-byte-identity.test.ts (was 8acbd708); see the header of test/floor-materials-byte-identity.test.ts (was 8acbd708); see the header of test/gaps-byte-identity.test.ts (was 8acbd708); see the header of test/shared-grid-byte-identity.test.ts (was 8acbd708); see the header of test/sheet-text-byte-identity.test.ts (was 8acbd708); see the header of test/slab-clear-byte-identity.test.ts (was 8acbd708); see the header of test/void-rail-byte-identity.test.ts (was 8acbd708); see the header of test/window-kinds-byte-identity.test.ts (was 8acbd708)
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 0c1b919c).
  ["2a9ba22c32f69365733115b5d2f00953acef0ab6523f1566b697c9c6dafb7d44", "examples/museum.arch"],

  // net room stamps and basis note (was 232be7cd)
  ["95c1f6c016813355870be88093805fdfa87b491205a6d98ce71db27d89241d2f", "examples/one-room.arch"],

  // net room stamps and basis note (was a1ced0fb); RM-D228, RM9.124 (4) B (was 5b51d5a3): the example declares `paper A4 landscape` (was b492cdf4): the example's comment lines cut
  ["4a28993113570ceaa5e58ff9f684d57bc3d423d83d2a3b4ef137d522870e608c", "examples/parametric.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 8cdc953e). RM9.299: fridge redrawn (was f5e68e79). single rounding of room stamps (was f5e68e79); net room stamps and basis note (was b106a039); SR7.37 (was 904fb51c; tag fill); CV11-examples (was a599080f): example source edited (hob landings added); RM9.45 round 4: half-up net rounding (was e56a5b1b)
  // RM9.667: round deducted stamps once (was 7e836f01).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 7a710cfd).
  ["6f1ee1749662850d3511625a4fcc284b6bc7ced198f3a435cf7e61918e9a40f3", "examples/practice-office.arch"],

  // RM9.551: lint hints name a change that was tried (was 708d0356); RM9.299: fridge redrawn (was d2b4275a). net room stamps and basis note (was 43ac28b2); `centreline_at`, see test/byte-identity-baseline.ts; CV11-examples (was 02918cde): example source edited (hob landings added)
  // RM9.1003 (was 73f27a90): only W_PATH_TOO_NARROW under accessibility-advisory; it is on the room nearest the entrance, not the first written.
  // RM9.923 F6, a narrow door is named once; RM-D488: `detourRatio` counts from the door's inner wall face (was 73f27a90).
  ["a0093c60e6af39c0fca56e6b1cd19e7ec126a76c9b7490aa590f85b087720f0e", "examples/relational.arch"],

  // RM9.510: no wall moves; the Scene marks an end that keeps its cap (was 1607a8c8); RM9.552: door hints offer only what fits (was 9f798ecb); RM9.299: fridge redrawn (was 50c9ad39). net room stamps and basis note (was 3f0e4c35); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 5602f0aa); SR7.32 (was 603bf89e); SR.15 (was 478656af); `centreline_at`, see test/byte-identity-baseline.ts; CO.1: the example writes its snapped `against` size out (+13 bytes), so only spans and the steps of the written clauses (+2) moved; see the header of test/block-stair-byte-identity.test.ts (was a4a2014e); CV13 (was 0e04f3b7): example source edited (chairs added); CV11-examples (was b21d357f): example source edited (hob landings added); see the header of test/corner-window-byte-identity.test.ts (was a4a2014e); see the header of test/floor-materials-byte-identity.test.ts (was a4a2014e); see the header of test/gaps-byte-identity.test.ts (was a4a2014e); see the header of test/shared-grid-byte-identity.test.ts (was a4a2014e); see the header of test/sheet-text-byte-identity.test.ts (was a4a2014e); see the header of test/slab-clear-byte-identity.test.ts (was a4a2014e); see the header of test/void-rail-byte-identity.test.ts (was a4a2014e); see the header of test/window-kinds-byte-identity.test.ts (was a4a2014e)
  // RM9.1003 (was 9c894272): only W_PATH_TOO_NARROW under accessibility-advisory; it is on the room nearest the entrance, not the first written.
  // RM9.923 F6, a narrow door is named once; RM-D488: `detourRatio` counts from the door's inner wall face (was 9c894272).
  ["c16fbacf8165d934c8ef3897945453e74d07d0c3af03c874995355baa61e45a1", "examples/remodel.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was a93e91bc). issued sheet note (was c7627dfe); net room stamps and basis note (was 43c61dc1); SR7.37 (was 76ddb8d1; tag fill)
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 9e28318b).
  ["e7b618d4bff9322b5597cc536408dedb409376e786f2553fe8da50d432b0f3c4", "examples/sheet-notes.arch"],

  // RM9.299: fridge redrawn (was 7359251f). net room stamps and basis note (was c17a9171); CV11-examples (was f6a6a81f): example source edited (hob landings added)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was b9f84bf0).
  ["bf08afad3a1669c47a279ba7f8d490e775ee92d489416fe36b1b3577dd7e1535", "examples/studio.arch"],

  // RM1.5b: the north arrow's last decimal rounds a half away from zero (was 053446cf); RM9.299: fridge redrawn (was 20556d68); Net stamp precision (was 9b357ee5). single rounding of room stamps (was 20556d68); net room stamps and basis note (was 5a6702b7); CV08 (was bd6056a8): example source edited (sofa turned to face the room); CV11-examples (was 4cf26b4a): example source edited (hob landings added)
  // RM9.667: round deducted stamps once (was 26580119).
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 5b92c849).
  // RM9.1003 (was 1b67dc6c): only W_PATH_TOO_NARROW under accessibility-advisory; it names the other rooms it holds.
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 5b92c849).
  ["afb7e0a8c648db355ed88f79e6183e0f03d9cd2c32277d967bc54f77d1912287", "examples/terrace-row.arch"],

  // RM1.5b: a printed negative half rounds away from zero (was 52ec13a3). net room stamps and basis note (was 267462f9)
  // RM9.923 F2, the walk's cells stand in the middle of the plan; F6, a narrow door is named once; RM-D488: `detourRatio` counts from the door's inner wall face (was 1b3933fd).
  ["99901eb509bc62b46cfc151ab3079063910596155f94257c74294a0eb0f7d9a9", "examples/themed.arch"],

  // RM9.551: lint hints name a change that was tried (was 049e3181); RM9.438: example source edited (was d77d9be9); RM9.299: fridge redrawn (was 2a4d4076). net room stamps and basis note (was d0ad42cc); H10: +6 ring scan, +0 overlap; CV11-examples (was 1a78c553): example source edited (hob landings added)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 86bcabfc).
  ["6e2bb994222000f9a3c4d1712fc8f40c35962eb4937f34d19809136bca06eae7", "examples/tiny-house.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was 0026d612). RM9.299: fridge redrawn (was ecbc5cdc). net room stamps and basis note (was 1d5f94ff); SR7.38 (was f9e48eb8; thickness figure outside its unchained wall); H10: +12 ring scan, +0 overlap; RM1.3a, see test/byte-identity-baseline.ts; RM1.3b overlay, see test/byte-identity-baseline.ts; RM9.2, see test/byte-identity-baseline.ts; CV13 (was efcb311a): example source edited (chairs added); CV08 (was 8643a4e3): example source edited (sofa turned to face the room); CV14: example source edited (stairwell void added) (was b217f543); CV11-examples (was a45a94df): example source edited (hob landings added)
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was dc1c550b).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was dc1c550b).
  ["2bc243d5aef5e3de5b20fdd98bf55feece64646b68a139d186016810b50ec147", "examples/townhouse.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was df0b3f7e). RM9.469: overlay walk goes round columns (was b7518959). net room stamps and basis note (was 0fd9ba46)
  // RM9.651: 65.475 m² rounds to 65.48 in the unpaid zone and adds 0.01 to both totals (was 547776c2).
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 669a08c4).
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 669a08c4).
  ["ef8cb42a93b158ba17c75e29499fbada6fd444020e50418ce5bcc2d97efa0b65", "examples/transit-hall.arch"],

  // RM9.496: 150 mm gap clears the bed (was cf191ccd); RM9.299: fridge redrawn (was d8d59647). net room stamps and basis note (was 47b3d123); H10: +6 ring scan, +0 overlap; `centreline_at`, see test/byte-identity-baseline.ts; `W_SWING_OBSTRUCTED`'s hints name no `<wall>` on a derived wall (#401 residue): the accessibility lint's text alone, same steps; CO.1: the example writes its snapped `against` size out (+13 bytes), so only spans and the steps of the written clauses (+2) moved; see the header of test/block-stair-byte-identity.test.ts (was f220acec); CV13 (was ea10c4f2): example source edited (chairs added); CV11-examples (was 6fa4bd1d): example source edited (hob landings added); see the header of test/corner-window-byte-identity.test.ts (was f220acec); see the header of test/floor-materials-byte-identity.test.ts (was f220acec); see the header of test/gaps-byte-identity.test.ts (was f220acec); see the header of test/shared-grid-byte-identity.test.ts (was f220acec); see the header of test/sheet-text-byte-identity.test.ts (was f220acec); see the header of test/slab-clear-byte-identity.test.ts (was f220acec); see the header of test/void-rail-byte-identity.test.ts (was f220acec); see the header of test/window-kinds-byte-identity.test.ts (was f220acec)
  // RM9.1003 (was 394e774c): only W_PATH_TOO_NARROW under accessibility-advisory; it is on the room nearest the entrance, not the first written.
  // RM9.923 F6, a narrow door is named once; RM-D488: `detourRatio` counts from the door's inner wall face (was 394e774c).
  ["7f8783816be1738c3e83581571c390e1fbb249c3fc8d251f24c3d98e29e4d73b", "examples/two-bed.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 22c20320). RM9.516: a default sill is marked `sill_default` (was bd07f615); RM9.438: example source edited (was 7d755c1b); RM9.299: fridge redrawn (was a54c3c03). net room stamps and basis note (was 3360d2ba); H10: +12 ring scan, +0 overlap; RM1.3a, see test/byte-identity-baseline.ts; RM1.2a, see test/byte-identity-baseline.ts; RM1.3b overlay, see test/byte-identity-baseline.ts; RM9.2, see test/byte-identity-baseline.ts; CV11-examples (was 9c3489d3): example source edited (hob landings added)
  ["7c8cb78175bcab8922bed58fa227386e51b127fa383c99962d650eae28495e23", "examples/two-storey.arch"],

  // net room stamps and basis note (was c393511a)
  [
    "3b6e06286e41408591e89a03c10473862aa06476cb343bec7863c0fa496c5b4a",
    "test/defect-corpus/stair-safety/door-onto-flank.arch",
  ],

  // net room stamps and basis note (was d64569da)
  // RM9.1003 (was d6a66586): only W_PATH_TOO_NARROW under accessibility-advisory; the nearer room, written later, has its own.
  [
    "0e35ac561c9c1c08e8a22973d2d80d44354349db1a9f9dbe5310de16cfd6dfaf",
    "test/defect-corpus/stair-safety/door-onto-flank.clean.arch",
  ],

  // net room stamps and basis note (was b49e58a3)
  // RM9.923 F6, a narrow door is named once; RM-D488: `detourRatio` counts from the door's inner wall face (was a9ec90e8).
  [
    "a13bd77b56890618b4bec12d8e574a74023b5c7ada69289136ebd9cdedad5194",
    "test/defect-corpus/stair-safety/foot-against-partition.arch",
  ],

  // net room stamps and basis note (was 8c03e892)
  // RM9.923 F6, a narrow door is named once; RM-D488: `detourRatio` counts from the door's inner wall face (was b85f2683).
  [
    "41900f542983271e847951bcfa4b506a515cb9f11271fa3babd3670fca1fc8de",
    "test/defect-corpus/stair-safety/foot-against-partition.clean.arch",
  ],

  // RM1.5b: a printed negative half rounds away from zero (was d52316ba). net room stamps and basis note (was eb907cc8); `centreline_at`, see test/byte-identity-baseline.ts
  [
    "03eff972aef0a7045ee43e49e759c4cd65a981ebce16de9a1f8854c2b8a0db4e",
    "test/defect-corpus/stair-safety/furniture-on-flight.arch",
  ],

  // RM1.5b: a printed negative half rounds away from zero (was ab071022). net room stamps and basis note (was 3da79477); `centreline_at`, see test/byte-identity-baseline.ts
  [
    "0108e7f411e6cabee8656d4625bb1e1449f98d9e7062938d139035f831d450a4",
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
  // RM-D488: `detourRatio` counts from the door's inner wall face (was ddc14db7).
  [
    "548ca2acf6290a644f8297af6cb79ea5ba4b9c99063957d65fb4be8f01956099",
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

  // RM9.516: a default sill is marked `sill_default`; RM9.551: lint hints name a change that was tried (was c0047ddd). net room stamps and basis note (was 62fd398e); RM1.2a, see test/byte-identity-baseline.ts; RM1.2a review, see test/byte-identity-baseline.ts; RM1.3b overlay, see test/byte-identity-baseline.ts; RM9.2, see test/byte-identity-baseline.ts; RM9.6 CV14: W_STAIR_NO_VOID reports this plan (was 353f6241)
  [
    "68515fdb77c8c3d82cb29f8ce7addae9caeee41f0840e94e3538d24bc5f01b80",
    "test/defect-corpus/stair-safety/riser-too-high.arch",
  ],

  // RM9.516: a default sill is marked `sill_default` (was 124139a0). net room stamps and basis note (was 7ed8985e); RM1.2a, see test/byte-identity-baseline.ts; RM1.3b overlay, see test/byte-identity-baseline.ts; RM9.2, see test/byte-identity-baseline.ts; RM9.6 CV14: W_STAIR_NO_VOID reports this plan (was 1fe18c7d)
  [
    "d997ace8a841e28ef9a0f32890967536ecca187ed328fcccf4e09bfd0e0091d6",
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

  // Re-measured for S2, the hint alone, see the header of test/block-stair-byte-identity.test.ts; was 31404bb260b8634646f8f7ac84270be21fa629089ebd6b67319641c15e4a409e; RM9.516: a default sill is marked `sill_default`; RM9.551: lint hints name a change that was tried (was 57574818). net room stamps and basis note (was 548d00e0); RM1.3a, see test/byte-identity-baseline.ts; RM1.2a review, see test/byte-identity-baseline.ts; RM1.3b overlay, see test/byte-identity-baseline.ts; RM9.2, see test/byte-identity-baseline.ts; RM9.6 CV14: W_STAIR_NO_VOID reports this plan (was 0f46a66f)
  [
    "3c1b14a2d8e8006ac17b28ab7018f14458eab15ef58c5d1bb099f514db0964df",
    "test/defect-corpus/stair-safety/stair-too-steep.arch",
  ],

  // RM9.516: a default sill is marked `sill_default` (was c7b0953b). net room stamps and basis note (was 5d44365d); RM1.3a, see test/byte-identity-baseline.ts; RM1.3b overlay, see test/byte-identity-baseline.ts; RM9.2, see test/byte-identity-baseline.ts; RM9.6 CV14: W_STAIR_NO_VOID reports this plan (was 7c6caa77)
  [
    "8a43f642cdb34039928210a06576abbfd9bd5170f30c24d16afe822639bdbacc",
    "test/defect-corpus/stair-safety/stair-too-steep.clean.arch",
  ],

  // net room stamps and basis note (was 8f2476a7)
  // RM9.949 (was 8e570be0): a sliding door is read by its one moving panel, or the example door changed.
  // RM9.923 F2, the walk's cells stand in the middle of the plan; F6, a narrow door is named once; RM-D488: `detourRatio` counts from the door's inner wall face (was 8e570be0).
  [
    "6ede5fa186747cba3f4ee9eb2e74d26de14696f5199be936e5d285ba3879905c",
    "test/defect-corpus/stair-safety/swing-at-stair-foot.arch",
  ],

  // net room stamps and basis note (was 735dbe24)
  // RM9.923 F2, the walk's cells stand in the middle of the plan; F6, a narrow door is named once; RM-D488: `detourRatio` counts from the door's inner wall face (was 55eaab5e).
  [
    "dd05f3539cc956ea4b3b47391ad461814196dffff29f8dd962045779c3a3b9e7",
    "test/defect-corpus/stair-safety/swing-at-stair-foot.clean.arch",
  ],

  // net room stamps and basis note (was c3caa0da)
  // RM9.949 (was 98aa570b): a sliding door is read by its one moving panel, or the example door changed.
  // RM9.1003 (was c5d2fefb): only W_PATH_TOO_NARROW under accessibility-advisory; the nearer room, written later, has its own.
  [
    "5dbc479da7924e757bbed94901d3eb6ea7ab2205092b65ad9e9ac4228c3a7071",
    "test/defect-corpus/stair-safety/swing-over-stair.arch",
  ],

  // net room stamps and basis note (was c287517c)
  // RM9.1003 (was 9b900c5d): only W_PATH_TOO_NARROW under accessibility-advisory; the nearer room, written later, has its own.
  [
    "db3ea808b5f9da80db19e25147ee28e5af1f2903c023dcbffa3c58dfb7041f4a",
    "test/defect-corpus/stair-safety/swing-over-stair.clean.arch",
  ],

  // net room stamps and basis note (was d290dcee); RM1.3a, see test/byte-identity-baseline.ts; RM1.3b overlay, see test/byte-identity-baseline.ts; RM9.2, see test/byte-identity-baseline.ts; RM9.6 CV14: W_STAIR_NO_VOID reports this plan (was 444444d9)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was a6fb64c2).
  [
    "16dd76902306fbd3e1eb264114b6355c1ef95e70f7d2224a07f975cdeb5a5aa7",
    "test/defect-corpus/stair-safety/void-at-stair-head.arch",
  ],

  // net room stamps and basis note (was ef258a64); RM1.3a, see test/byte-identity-baseline.ts; RM1.3b overlay, see test/byte-identity-baseline.ts; RM9.2, see test/byte-identity-baseline.ts; RM9.6 CV14: the twin draws its void as the stairwell (was 4d4bfb32)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 42cc4226).
  [
    "9df1c33e321a47121e4baa48369c7f608350b98cd031010b657679346413168b",
    "test/defect-corpus/stair-safety/void-at-stair-head.clean.arch",
  ],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was ad992d7e). net room stamps and basis note (was 429d048d)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was bcccf9d6).
  ["eb270caefb024b6d65e9eb2e5a8f9c8c8f003b24501d2fa97d51d04387ee8f8e", "test/fixtures/axes-grid.arch"],

  // net room stamps and basis note (was 8b201a10); #367, see test/byte-identity-baseline.ts
  // RM9.923 F6, a narrow door is named once (was 484f2949).
  ["022e3418978aeafacd83b55c98e39728273350d7f42a5aa7f8df1fb71379225f", "test/fixtures/chain30.arch"],

  // RM1.5b: a printed negative half rounds away from zero (was 2e5eee6b). net room stamps and basis note (was c08051d0)
  // RM9.718 (was 4581f4ed). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was ed71c618). W_HABITABLE_NO_WINDOW hint only.
  ["24abccc32edff30b99830226f001250b5e5e3786c0dc1808782889346d18fd74", "test/fixtures/dense-bays.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 840499cc). RM9.552: door hints offer only what fits (was d418481d); RM9.496: swing gap wording and width at equality (was fa08b517); RM9.299: fridge redrawn (was ad03c1bd); Net stamp precision (was 0f23e119). single rounding of room stamps (was ad03c1bd); net room stamps and basis note (was f7474de3); SR.15 (was de027848); AL6: a new row; E.18 (was d3a5dfbb), see test/byte-identity-baseline.ts
  // RM9.667: round deducted stamps once (was 0972f653).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 2ec45949).
  ["0cfafcf6aee5ccc88af14df797689e46390e58cb1d9c3c081f7b32a719b293a0", "test/fixtures/dense-office.arch"],

  // net room stamps and basis note (was b9215930)
  ["972d331e72d6c2d860db4a519d653396f11f52bd134ce013674a36999efed0c2", "test/fixtures/diff-a.arch"],

  // net room stamps and basis note (was cc20d682)
  ["60edbae2901950bc3787c30e1340fe1d74a1371e8fa8c36ca86245feb897a29a", "test/fixtures/diff-b.arch"],

  // net room stamps and basis note (was 03541434)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 2b8add2e).
  ["689f6b66f96dbf6501274e2b050b853c39d984f4d97afea739bd5440b2ca7f37", "test/fixtures/diff-circ-a.arch"],

  // net room stamps and basis note (was f10e7174)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was f4e29623).
  ["445daa3211736938dcb4f0ce679da5f6e0ab698af34c41575e3b9a9c44f20de5", "test/fixtures/diff-circ-b.arch"],

  // net room stamps and basis note (was d2e33f0f)
  // RM9.923 F6, a narrow door is named once; RM-D488: `detourRatio` counts from the door's inner wall face (was 1ccb861b).
  ["7c3f95e26c698cb661ba9af2071ddbcc573c23aff883165529fe9a723a38ecde", "test/fixtures/lock-before.arch"],

  // net room stamps and basis note (was a5b01059)
  // RM9.923 F6, a narrow door is named once; RM-D488: `detourRatio` counts from the door's inner wall face (was 82b97e4b).
  ["8a5075064319b583ee64bc024f65f1746d79d1dfcc827de69ee984c1e9007886", "test/fixtures/lock-partition-moved.arch"],

  // net room stamps and basis note (was bfe79454)
  // RM9.923 F6, a narrow door is named once; RM-D488: `detourRatio` counts from the door's inner wall face (was 1b81feb2).
  ["5bf978dd1390ef8bdd0d94a9de2014aeaa919b198f2341cbe79b6dd13d211408", "test/fixtures/lock-window-moved.arch"],

  // RM9.551: lint hints name a change that was tried (was aecb792f); RM9.552: door hints offer only what fits (was 6bd1d2e3). net room stamps and basis note (was c80e318b); RM1.4: the unknown-furniture search is charged to the step meter (+29 steps: `cabinet`, 234 -> 263) (was ff686ab3); AF9 (was d340196f): `W_DOORWAY_BLOCKED` on d_d gains a maybe-incorrect move to `at 1570` (its position alone) in lint() (both profiles); SVG, describe(), the diagnostics and the steps are unchanged, and with that fix taken out the old digest returns
  // RM-D488: `detourRatio` counts from the door's inner wall face (was f992df2f).
  ["fa2acd1babc4ad7006b0b52be4f8786f8755bb79a0e35e2989956383b0b05743", "test/fixtures/off-path-bypass.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was fb956bae). net room stamps and basis note (was a79a5b2d); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 2a9bdda5)
  // RM9.923 F6, a narrow door is named once; RM-D488: `detourRatio` counts from the door's inner wall face (was ac11f304).
  ["08bc291d967085b8af301f918590fa9270dc400f886d488dfb9ad2f881029179", "test/fixtures/schedule-sheet.arch"],

  // net room stamps and basis note (was 6ceeddc6); SR.15 (was ac6b7954); #367, see test/byte-identity-baseline.ts
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 4d7cb4fc).
  ["32cfecd99930cd519f4b5541af3e5f86d709a87e7b4e9d8566eaf9a3fa201755", "test/fixtures/star30.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was ab1cb13f). RM1.5b: a printed negative half rounds away from zero; RM9.516: a default sill is marked `sill_default`; RM9.551: lint hints name a change that was tried (was c3bd4eda); RM9.438: lint gains W_FURN_CLEARANCE (was b1b2874e); RM9.299: fridge redrawn (was 1084132b). net room stamps and basis note (was a6aa1d11); H10: +12 ring scan, +0 overlap; RM1.3a, see test/byte-identity-baseline.ts; RM1.2a, see test/byte-identity-baseline.ts; RM1.2a review, see test/byte-identity-baseline.ts; RM1.3b overlay, see test/byte-identity-baseline.ts; RM9.2, see test/byte-identity-baseline.ts; SR7.1b/SR7.1e (was 143ddd7b): the fixture now carries 3000 mm eaves, since eaves out to 2000 mm fit once the sheet fit reserves only what the layout places around the drawing; its source and upper storey moved with them, and its `W_DRAWING_OVERFLOW` now quotes 14200×13200 mm against 20025×12150 mm, 1050 mm down, as much as its upper page grows; with main's fixture (1000 mm eaves) put back, this branch gives ce1a0f0c, in which neither storey warns; SR7.1h (was 85737b29): the `W_DRAWING_OVERFLOW` message text reworded (the overrun is what is drawn beyond the building's outer faces; no margin gives way first); its numbers, SVG and lint() unchanged; CV11 (was 028d99d6): W_HOB_NO_LANDING registered
  ["a6025aba6b8cf060f7c158ce15369c3a46f112cf5ff1ff70ab3b12aa812a64a2", "test/fixtures/storeys-eaves-overflow.arch"],

  // RM9.2, see test/byte-identity-baseline.ts; was 3d10dfea. D27: this plan's stair stands in no wall, so `bounds()` reaching its break line widens the drawing 156 mm. Only the SVG, the Scene and the overlay moved: with the old ones put back the old digest returns.; was 3d10dfea. D27, the digest every law on `main` pins: this plan's stair stands in no wall, so `bounds()` reaching its break line widens the drawing 156 mm. No `sheet text` moved it: the form's rows stay as measured.
  // RM9.952 (was 5febcfb9): `W_BOUNDARY_NO_WALL` first hint only.
  ["a0d8c15d654f2475bb85fd0cf89f416c25123eb094033c53877cf8b537b630ce", "test/fixtures/zones-levels.arch"],

  // net room stamps and basis note (was ee9f057b)
  // RM9.952 (was 644b6767): `W_BOUNDARY_NO_WALL` first hint only.
  // RM9.909 (was 451137c5). W_BOUNDARY_NO_WALL measures to the wall faces.
  ["f5e15258fc1374b7a74da0a36fbc68aa25a43f928a97474ad8e7cdb22de5b58e", "test/fixtures/zones-wings.arch"],

  // RM9.551: lint hints name a change that was tried (was a2f304e2); RM9.299: fridge redrawn (was 21acf53f). net room stamps and basis note (was f4434d35); AF9 (was edc62a57): under `accessibility-advisory` (a 450 mm landing) `W_DOORWAY_BLOCKED` gains a maybe-incorrect move of the door; SVG, describe(), the diagnostics, the default lint() and the steps are unchanged, and with that fix taken out the old digest returns; CV11-examples (was 61565f38): example source edited (hob landings added)
  // RM9.1003 (was 1ca9cf04): only W_PATH_TOO_NARROW under accessibility-advisory; it is on the room nearest the entrance, not the first written.
  // RM9.923 F6, a narrow door is named once; RM-D488: `detourRatio` counts from the door's inner wall face (was 1ca9cf04).
  ["792e191e0047918ee7f227be24970269dedcd87d145b2633ab0bb17f4235b75c", "test/walls-from-rooms/relational.arch"],

  // RM9.299: fridge redrawn (was 63266c3e). net room stamps and basis note (was dcd7f821); CV11-examples (was beff13e3): example source edited (hob landings added)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was fbe184d8).
  ["63612bd6d6008c796f4288ac19d2bd469e6af72612b832c57e1f5db4940293ab", "test/walls-from-rooms/studio.arch"],

  // RM9.496: 150 mm gap clears the bed (was 424367cd); RM9.299: fridge redrawn (was fbd89ca4). net room stamps and basis note (was f904d9fa); H10: +6 ring scan, +0 overlap; RM1.4: snapping is now reported (this test plan's 850x2000 sofa and 450x600 basin under grid 100 raise W_GRID_SNAPPED; steps 629 -> 757, +128 = two DIAGNOSTIC_STEPS) (was 73d42f0e); CO.1: +1 W_GRID_SNAPPED (a sizeless `against` piece on a grid), steps +64 = 1 x 64; see the header of test/block-stair-byte-identity.test.ts (was cd33c0b4); CV13 (was 4a1ab38e): twin source edited (the two chairs examples/two-bed gained); CV11-examples (was ede95165): example source edited (hob landings added); see the header of test/corner-window-byte-identity.test.ts (was cd33c0b4); see the header of test/gaps-byte-identity.test.ts (was cd33c0b4); see the header of test/shared-grid-byte-identity.test.ts (was cd33c0b4); see the header of test/sheet-text-byte-identity.test.ts (was cd33c0b4); see the header of test/void-rail-byte-identity.test.ts (was cd33c0b4); see the header of test/window-kinds-byte-identity.test.ts (was cd33c0b4); see the header of test/floor-materials-byte-identity.test.ts (was cd33c0b4); see the header of test/slab-clear-byte-identity.test.ts (was cd33c0b4)
  // RM9.1003 (was 39d6ab77): only W_PATH_TOO_NARROW under accessibility-advisory; it is on the room nearest the entrance, not the first written.
  // RM9.923 F6, a narrow door is named once; RM-D488: `detourRatio` counts from the door's inner wall face (was 39d6ab77).
  ["8c57b57b57c2126592371d598d8a25c9c36bdbe986a7f95320a7354b4e97ac95", "test/walls-from-rooms/two-bed.arch"],

  // RM1.5b: a printed negative half rounds away from zero (was 87cfb281). net room stamps and basis note (was ef6b4cf5)
  // RM9.718 (was 6a6e6501). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 5fe4c73c). W_HABITABLE_NO_WINDOW hint only.
  // RM9.923 F6, a narrow door is named once; RM-D488: `detourRatio` counts from the door's inner wall face (was 5fe4c73c).
  [
    "4d31c93f911d47b410734d36014fe3a6dc927eccd376925df4bc1045c464674c",
    "test/walls-from-rooms/widen-after-authored.arch",
  ],

  // net room stamps and basis note (was 218c72e6)
  // RM9.718 (was 45bd75bc). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 5d2e690c). W_HABITABLE_NO_WINDOW hint only.
  // RM9.923 F6, a narrow door is named once; RM-D488: `detourRatio` counts from the door's inner wall face (was 5d2e690c).
  ["4623c6a0b143ab242afeb7a773997e9f9d62552a3b30cdb903b8c0c1fb0d9e3a", "test/walls-from-rooms/widen.arch"],

  // net room stamps and basis note (was 726bee42); CV-F1 (was 6e436733): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  // RM9.718 (was 0fb6ebc0). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was d9ab6b2a). W_HABITABLE_NO_WINDOW hint only.
  ["19083b82da728fe7fa9453ec22533bd7360f4befdaf2ff6bb73845232ec58b74", "inline:clauses"],

  // RM9.737 C1 removes 48 partition spans sampled from a circular room with no written corners.
  // Previous digest 4df881b97667921f10ebabdc0ef5a593c8f5fbc8724a8fba1bd396d9554b8d05
  // RM9.776: the overall span now reaches the outer arc face, 7661.77 mm (was ba4056a1).
  // RM9.820: overall size rounded to 0.01 mm (was ecacae31).
  ["be38addc36ceedf22ea3227423f68585bcb4ecf47883974a098f2561f315d320", "inline:curve-call-outs"],

  // net room stamps and basis note (was ffcbcbe4); H10: +15 ring scan, +8 overlap; `centreline_at`, see test/byte-identity-baseline.ts
  // RM9.718 (was 33a2c219). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was c1bd0073). W_HABITABLE_NO_WINDOW hint only.
  ["65d1b3cde80f04286b9d1337cb696c60ad910db5e893587db029857f75ff58c6", "inline:door-beside-excepted-L"],

  // RM9.552: door hints offer only what fits (was 661c63e7). net room stamps and basis note (was 9a461091); `centreline_at`, see test/byte-identity-baseline.ts; `W_SWING_OBSTRUCTED`'s hints name no `<wall>` on a derived wall (#401 residue): both lints' text alone, same steps
  // RM9.718 (was adc92e08). W_HABITABLE_NO_WINDOW hint only.
  // RM9.952 (was 1ee601aa): `W_OPENING_OVERLAP` also points at the other opening.
  // RM9.905 (was 85d0926d). W_HABITABLE_NO_WINDOW hint only.
  // RM9.949 (was 85d0926d): a sliding door is read by its one moving panel, or the example door changed.
  // RM9.923 F6, a narrow door is named once; RM-D488: `detourRatio` counts from the door's inner wall face (was 85d0926d).
  ["b1cbfb2148c9a3c99de9e82caec3166b830361ccc523521d6e50a982a54aa2a4", "inline:door-positions"],

  // refused as it was, in the same steps: `E_UNKNOWN_REF` and `E_DATUM_UNPLACED` now name the room the line wrote, not `.top` (#401 residue); AF2 (was b699986d): `E_LAYOUT_REF` on room e is spanned on its unknown id `nowhere`, not the statement, and the search for a near room id charges 8 steps (1027 -> 1035); SVG, lint() and every other diagnostic are unchanged, and main's span and steps put back give b699986d; AF9 (was 49ed81b6): `E_OPENING_DATUM` on d4 (no position) and d5 (`at 800`, no datum) gains a has-placeholders fix and `E_OPENING_NIB` on d7 a maybe-incorrect move to `at 600 from start`, in `compile().diagnostics` and `describe().diagnostics`, and the refusal paths' search charges 49 steps (1035 -> 1084); SVG, lint(), every message and hint are unchanged, and with those fixes taken out and main's steps put back the old digest returns
  // RM9.657 (was b5fc44cd): d5's bare offset gets two checked ends in compile and describe.
  // 1084 -> 1114 steps (+30): 8 for advice, 1 to evaluate 800, 9 to find the host
  // (2 walls + 6 points + 1), then 6 per end to check its junctions (5 segments + 1).
  // Restoring only d5's diagnostic and the step count restores the previous digest.
  // RM9.952 (was fbf8f5d2): evaluation steps only, 1114 -> 1170 (the search for a near name).
  ["22b9701a1d2c4370ea0fa678f343ab56eec2ac5e0a04b11e5098c2c454079e77", "inline:door-refusals"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 8c1b7324). RM9.510: no wall moves; the Scene marks an end that keeps its cap (was 3e3d6741); RM1.5b: a printed negative half rounds away from zero (was d1d2a4a8); RM9.528: what lights a room, stair arrivals and slides that fit (was 4b59a1cf). net room stamps and basis note (was e6def61a); SR7.74b (was 082c0a3b): the label placer moves the lawn's label off the 9301 chain's line, so the drawing (SVG, Scene, overlay) and lint() (one W_ANNOTATION_OVERLAP report fewer) move; describe(), the diagnostics and the steps are unchanged, and with the base build's drawing and lint() put back the old digest returns; SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was 09bc7adf); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 6a28a319); SR7.1+SR7.38 (was b07b9ac3; chains off the ground; thickness figure outside); SR7.37 (was 3a10016b; tag fill and label mask); RM1.3a, see test/byte-identity-baseline.ts; RM1.3b overlay, see test/byte-identity-baseline.ts; RM9.2, see test/byte-identity-baseline.ts; RM9.6 CV14: W_STAIR_NO_VOID reports this plan (was 9d996ce4)
  // RM9.923 F2, the walk's cells stand in the middle of the plan (was 5745cb65).
  ["4bae6df413a7330c613359f83052afe30077de8a57c870b9adeb554cff36fef2", "inline:every-table"],

  // net room stamps and basis note (was e140a63b)
  // RM9.718 (was d4e08e42). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 445a002a). W_HABITABLE_NO_WINDOW hint only.
  ["1aeb56ee3d9ccf0abd0d39ad64c00482c09b6f6a4f7f94b1f304244647b5957c", "inline:except-slanted"],

  // net room stamps and basis note (was 5e9ce6ca)
  // RM9.829, RM9.860 (was a1df939c). Accessibility lint now reports 4.9975 m² below the 5 m² minimum.
  ["d5704363ceb6c33bb8a5162b807bc5b66d6754f5f636f9d0c8addf36a73e6574", "inline:floor-builtin"],

  ["ca2f11f54cbe3911ae422771a72a7267daf4824a02af4f35f41547a04a951915", "inline:floor-macro"],

  // RM1.5b: a printed negative half rounds away from zero (was 83010434). net room stamps and basis note (was 3b98a4cd)
  // RM9.909 (was 73224087). The 900 mm clear opening no longer raises W_BOUNDARY_NO_WALL.
  ["098a68cb61d7fd60e10a9a06b9970c94f7c362c22ce0d78c37f8ee147a5f5daf", "inline:floor-on-the-next-line"],

  // RM1.5b: a printed negative half rounds away from zero (was e39d2a28). net room stamps and basis note (was b635ccc8)
  ["24b0e503f9ab2bf6987a00bd07f6f640aee8cb49900f2dc497095f602059a4a2", "inline:floor-word-as-names"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was eb6327f9). RM1.5b: a printed negative half rounds away from zero (was 1dc65d9c). net room stamps and basis note (was bde3783a); SR7.38 (was c3bd0b21; thickness figure outside its unchained wall)
  ["48914c28ce05666b54e3702796934a70b400049cdd710e59ca92d3ee37055b97", "inline:fractional-sites"],

  // net room stamps and basis note (was 7de9d7af)
  ["e12aa02730aa0001ac2b5123c20e964043a10718451ac390ddd5a9ba6819b05a", "inline:hatch-list"],

  // AF4 (was d597000a): its `E_PARSE` now says what the parser expected at the token it stopped at (`expected`); SVG, lint() and every other key are unchanged, and deleting that key gives d597000a
  ["dcd7eac05152be82421449546682c87d67ae38414084f42e7f484e3a6cc77aaa", "inline:hidden-near-miss-0"],

  // AF4 (was 2df6f722): its `E_PARSE` now says what the parser expected at the token it stopped at (`expected`); SVG, lint() and every other key are unchanged, and deleting that key gives 2df6f722
  ["331dfaa171e1d333393f6be74240dbe9b9423a14d0ed04f317ceb6cc385ccc88", "inline:hidden-near-miss-1"],

  // AF4 (was 6bbdf23e): its `E_PARSE` now says what the parser expected at the token it stopped at (`expected`); SVG, lint() and every other key are unchanged, and deleting that key gives 6bbdf23e; RM9.79 (was 1f44eaef): its `E_PARSE.expected` gains `route`, a new statement keyword; SVG, describe(), lint() and every other key are unchanged, and taking `route` back out of `expected` gives 1f44eaef; RM9.146 (was f9b1b03f): its `E_PARSE.expected` gains `roof_window`, a new statement keyword; taking it back out of every `expected` gives f9b1b03f
  // AF12b (was fde0df6d, now fe3e6335): `expect` can start a plan statement here. Removing it from `E_PARSE.expected` restores the old digest.
  ["fe3e6335827157427ca8b8e10727ae0a0a4f5f74840d37270d023fb84aa5bcc1", "inline:hidden-near-miss-2"],

  // AF4 (was 1f8afe52): its `E_PARSE` now says what the parser expected at the token it stopped at (`expected`); SVG, lint() and every other key are unchanged, and deleting that key gives 1f8afe52
  ["1ff1bb21132c148762f588969326814d2b10940d19a723c19b210b450f09e3b2", "inline:hidden-near-miss-3"],

  // AF4 (was b805fc52): its `E_PARSE` now says what the parser expected at the token it stopped at (`expected`); SVG, lint() and every other key are unchanged, and deleting that key gives b805fc52
  ["4bbd7521d93aab6c0b978c241e782a30246eafeabbce37ceda3657d6703305bb", "inline:hidden-near-miss-4"],

  // AF4 (was ee1c8d22): its `E_PARSE` now says what the parser expected at the token it stopped at (`expected`); SVG, lint() and every other key are unchanged, and deleting that key gives ee1c8d22
  ["c514ea4ce439a51f44ba78a3841020339805aa8cd29bbc172229c98d393866f1", "inline:hidden-near-miss-5"],

  ["fda12b19ce45f94a463846f4eb5c48e14ce8f4c0d8f8f56964232ac5a7d5dd63", "inline:hidden-on-the-next-line"],

  // net room stamps and basis note (was 5c3bacfa)
  ["de34a387074b7ff67313167dd56887e5d9832645f4ddfd6d4f1667d80d4fe824", "inline:hidden-reassigned"],

  // RM1.5b: a printed negative half rounds away from zero (was 0da860ab). net room stamps and basis note (was d4b70387)
  ["05a2fb31dcb60bcc856585667e53bed2fbaeaed8fe0329d65bdcec00c2c3307d", "inline:hidden-word-as-names"],

  // net room stamps and basis note (was f3b8b757); H10: +15 ring scan, +8 overlap
  // RM-D488: `detourRatio` counts from the door's inner wall face (was a38511f0).
  ["99d567e6b622197e81a49b39be8df79b0ef479716d8cedc47370b2aac3ea06d9", "inline:issue-hybrid"],

  // RM9.1013: a `sofa_l` is checked by the L it draws (was feeac3cd). RM1.5b: a printed negative half rounds away from zero (was 6d0478aa). net room stamps and basis note (was 82835f28)
  ["8e52370396a89a42ad8cc08713bf6aad679b673394916bbc3e994fd7ac21a9d4", "inline:mirror-macro"],

  // RM9.1013: a `sofa_l` is checked by the L it draws (was a4bcb61c). net room stamps and basis note (was 83bcd0e4)
  ["3cde50e4a5226341688cba83ba1307fb17fa3337c9a7f1cbb3e3d101c17d3e55", "inline:mirror-on-the-next-line"],

  // RM9.1013: a `sofa_l` is checked by the L it draws (was f8c17e17). net room stamps and basis note (was da06189e)
  ["984a8759b51db8ff3c8641814f58759c4b399eba7ea1317a37c561635110f1bf", "inline:mirror-place"],

  // RM1.5b: a printed negative half rounds away from zero (was 44e99951). net room stamps and basis note (was c8abca67)
  ["9dfb071e68bac5aadab8de37745df9ba22a20d5cc623187d0da266c7fbcbaf62", "inline:mirror-word-as-names"],

  // AF7 (RM-D69): only added related notes (was 5c4c306e, AF7_MAIN); RM9.67: overlapping rooms counted once in totals (was 6dce1e46)
  // RM9.718 (was 4a1fb16c). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was f153e7ce). W_HABITABLE_NO_WINDOW hint only.
  ["20ea0285b0613c09d645429b81399661fc16c7db7e03d4d99a8a5c67251bbb46", "inline:overlap-no-grid"],

  // AF7 (RM-D69): only added related notes (was d351b7c1, AF7_MAIN); RM9.67: overlapping rooms counted once in totals (was 76d15f0a)
  // RM9.718 (was 62c512a9). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was e7bfad4f). W_HABITABLE_NO_WINDOW hint only.
  ["487b3cfd6d05000e303b60b8ffd8025eb07ffb14f0646de9aa63915934777fd2", "inline:overlap-past-the-grid"],

  // net room stamps and basis note (was 6b7f2d2d); AF7 (RM-D69): only added related notes (was 77ecc92e, AF7_MAIN); RM9.67: overlapping rooms counted once in totals (was 8f36ee9b)
  ["761b33233d4e50ffa85e65f8626a87b9dfa4b540a7517ab2b53c8bb505a25d42", "inline:sheet-macro"],

  // AF4 (was 1f92cd16): its `E_PARSE` now says what the parser expected at the token it stopped at (`expected`); SVG, lint() and every other key are unchanged, and deleting that key gives 1f92cd16; RM9.79 (was 0b8eca73): its `E_PARSE.expected` gains `route`, a new statement keyword; SVG, describe(), lint() and every other key are unchanged, and taking `route` back out of `expected` gives 0b8eca73; RM9.146 (was 420e714e): its `E_PARSE.expected` gains `roof_window`, a new statement keyword; taking it back out of every `expected` gives 420e714e
  // AF12b (was b9337519, now 4b3b17e1): `expect` can start a plan statement here. Removing it from `E_PARSE.expected` restores the old digest.
  ["4b3b17e1cdf0bce494bb463f19f27a6ca55eeb340e666a736fa3dfac11092ea7", "inline:sheet-near-miss-0"],

  // AF4 (was 1f92cd16): its `E_PARSE` now says what the parser expected at the token it stopped at (`expected`); SVG, lint() and every other key are unchanged, and deleting that key gives 1f92cd16; RM9.79 (was 0b8eca73): its `E_PARSE.expected` gains `route`, a new statement keyword; SVG, describe(), lint() and every other key are unchanged, and taking `route` back out of `expected` gives 0b8eca73; RM9.146 (was 420e714e): its `E_PARSE.expected` gains `roof_window`, a new statement keyword; taking it back out of every `expected` gives 420e714e
  // AF12b (was b9337519, now 4b3b17e1): `expect` can start a plan statement here. Removing it from `E_PARSE.expected` restores the old digest.
  ["4b3b17e1cdf0bce494bb463f19f27a6ca55eeb340e666a736fa3dfac11092ea7", "inline:sheet-near-miss-1"],

  // AF4 (was 1f92cd16): its `E_PARSE` now says what the parser expected at the token it stopped at (`expected`); SVG, lint() and every other key are unchanged, and deleting that key gives 1f92cd16; RM9.79 (was 0b8eca73): its `E_PARSE.expected` gains `route`, a new statement keyword; SVG, describe(), lint() and every other key are unchanged, and taking `route` back out of `expected` gives 0b8eca73; RM9.146 (was 420e714e): its `E_PARSE.expected` gains `roof_window`, a new statement keyword; taking it back out of every `expected` gives 420e714e
  // AF12b (was b9337519, now 4b3b17e1): `expect` can start a plan statement here. Removing it from `E_PARSE.expected` restores the old digest.
  ["4b3b17e1cdf0bce494bb463f19f27a6ca55eeb340e666a736fa3dfac11092ea7", "inline:sheet-near-miss-2"],

  // AF4 (was 1f92cd16): its `E_PARSE` now says what the parser expected at the token it stopped at (`expected`); SVG, lint() and every other key are unchanged, and deleting that key gives 1f92cd16; RM9.79 (was 0b8eca73): its `E_PARSE.expected` gains `route`, a new statement keyword; SVG, describe(), lint() and every other key are unchanged, and taking `route` back out of `expected` gives 0b8eca73; RM9.146 (was 420e714e): its `E_PARSE.expected` gains `roof_window`, a new statement keyword; taking it back out of every `expected` gives 420e714e
  // AF12b (was b9337519, now 4b3b17e1): `expect` can start a plan statement here. Removing it from `E_PARSE.expected` restores the old digest.
  ["4b3b17e1cdf0bce494bb463f19f27a6ca55eeb340e666a736fa3dfac11092ea7", "inline:sheet-near-miss-3"],

  // AF4 (was 1f92cd16): its `E_PARSE` now says what the parser expected at the token it stopped at (`expected`); SVG, lint() and every other key are unchanged, and deleting that key gives 1f92cd16; RM9.79 (was 0b8eca73): its `E_PARSE.expected` gains `route`, a new statement keyword; SVG, describe(), lint() and every other key are unchanged, and taking `route` back out of `expected` gives 0b8eca73; RM9.146 (was 420e714e): its `E_PARSE.expected` gains `roof_window`, a new statement keyword; taking it back out of every `expected` gives 420e714e
  // AF12b (was b9337519, now 4b3b17e1): `expect` can start a plan statement here. Removing it from `E_PARSE.expected` restores the old digest.
  ["4b3b17e1cdf0bce494bb463f19f27a6ca55eeb340e666a736fa3dfac11092ea7", "inline:sheet-near-miss-4"],

  // AF4 (was 03f61da7): its `E_PARSE` now says what the parser expected at the token it stopped at (`expected`); SVG, lint() and every other key are unchanged, and deleting that key gives 03f61da7
  // AF12b (was 93c71098, now 9f07eb7a): `expect` can start a level statement here. Removing it from `E_PARSE.expected` restores the old digest.
  ["9f07eb7a427c5317d4ff3ff87632b831b28324bfca9f095626dc5e6a3620c987", "inline:sheet-near-miss-in-a-level-0"],

  // AF4 (was 03f61da7): its `E_PARSE` now says what the parser expected at the token it stopped at (`expected`); SVG, lint() and every other key are unchanged, and deleting that key gives 03f61da7
  // AF12b (was 93c71098, now 9f07eb7a): `expect` can start a level statement here. Removing it from `E_PARSE.expected` restores the old digest.
  ["9f07eb7a427c5317d4ff3ff87632b831b28324bfca9f095626dc5e6a3620c987", "inline:sheet-near-miss-in-a-level-1"],

  // AF4 (was 03f61da7): its `E_PARSE` now says what the parser expected at the token it stopped at (`expected`); SVG, lint() and every other key are unchanged, and deleting that key gives 03f61da7
  // AF12b (was 93c71098, now 9f07eb7a): `expect` can start a level statement here. Removing it from `E_PARSE.expected` restores the old digest.
  ["9f07eb7a427c5317d4ff3ff87632b831b28324bfca9f095626dc5e6a3620c987", "inline:sheet-near-miss-in-a-level-2"],

  // RM1.5b: a printed negative half rounds away from zero (was c7c00c1c). net room stamps and basis note (was b26bc512); AF7 (RM-D69): only added related notes (was 4ee5b0cc, AF7_MAIN); RM9.67: overlapping rooms counted once in totals (was 28c7d3bc)
  ["c0be632f320b381b620e4455947aa6a5b99f8897413ba8da250ebeae9fb58a4f", "inline:sheet-word-as-names"],

  // RM9.528: what lights a room, stair arrivals and slides that fit (was 7fd37f87). net room stamps and basis note (was 0bb5e184); RM1.3a, see test/byte-identity-baseline.ts; RM1.2a, see test/byte-identity-baseline.ts; RM1.2a review, see test/byte-identity-baseline.ts; RM1.3b overlay, see test/byte-identity-baseline.ts; RM9.2, see test/byte-identity-baseline.ts; RM9.6 CV14: W_STAIR_NO_VOID reports this plan (was 802586e9); ARC2c: its stair messages name the storey once (was 68d65af3); RM9.532: the lift, 400 mm off the wall below it, is stepped out of upwards, so on levels 2 and 3 it is the nearest shaft and the walk is 1900 mm, not 3500 (was baa2327f)
  ["298ac64d73eb203b13043aec78d1a876a9805608288a0567d6f995d4c2ab85dc", "inline:stair-arrival"],

  // AF4 (was 57879436): its `E_PARSE` now says what the parser expected at the token it stopped at (`expected`); SVG, lint() and every other key are unchanged, and deleting that key gives 57879436
  ["1e9d114fa6522be3335f490693d677a052fc7363fd0bbc2b07b2f0849fe16494", "inline:stair-parse-refusals"],

  // RM1.5b: a printed negative half rounds away from zero (was d6da2b3d). net room stamps and basis note (was 0ba94606)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 374d8f6f).
  ["cb212556dab640aaf3879daa5af686bd25c6bee57ab6d7614003c8b9a0825d9b", "inline:stair-placed"],

  ["e6eed958e1d4cea68f7981fce9964af4b5a26fa3d09ad3eafebb0992ce5cb727", "inline:stair-refusals"],

  // net room stamps and basis note (was f1497554)
  ["59b967d7a5281e4e5faaf9e88c5bb2360aa843a6028c783683350db33970d2a7", "inline:stair-square-and-narrow"],

  // RM1.5b: a printed negative half rounds away from zero (was 138b1424). net room stamps and basis note (was 80338256)
  ["1caace9032859e51ae98a6b7d186172286c83bf7cd93cc08a47c6e0e294196df", "inline:stair-words-as-names"],

  // net room stamps and basis note (was fe5d6778); H10: +15 ring scan, +8 overlap
  // RM9.718 (was d9f67885). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 6a0ced62). W_HABITABLE_NO_WINDOW hint only.
  ["203b2b25954152890eded9d7a5b563570490414a579ce31079048f711d010fee", "inline:typed-walls"],

  ["5c13261d26b3e823caca5be0039c06c3b20432086d11afc430f89fc1e2cd2fc4", "plans:clauses-refused"],

  // net room stamps and basis note (was 27fd4888)
  // RM9.718 (was 26f560b6). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was a55a6ec3). W_HABITABLE_NO_WINDOW hint only.
  ["60a05041bbae69156323e90ba5d6beceeef338f809c62a069b10a34385834898", "plans:coexist"],

  // net room stamps and basis note (was 0270eae7); H10: +6 ring scan, +0 overlap; CV-F1 (was ebc0bb54): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns; RM9.613: a door onto a walled-in court is no entrance (was 117d128a)
  // RM9.718 (was 2f996bc3). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 18a2d482). W_HABITABLE_NO_WINDOW hint only.
  ["9b83b2cee95f2d6b422cb55bad39054a3b764b3a1a2c67b27eb51d39d8f2a109", "plans:courtyard"],

  // net room stamps and basis note (was 01402210)
  // RM9.718 (was d9207297). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was c7b1e4b3). W_HABITABLE_NO_WINDOW hint only.
  ["6359dcfa441af3ec93bf538883e887ea50535d40d5809768e1b362f9fefe5b14", "plans:instances"],

  // net room stamps and basis note (was 04225c59); CV-F1 (was fc878a60): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  // RM9.718 (was 3b2bcbad). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 160f1b49). W_HABITABLE_NO_WINDOW hint only.
  ["f0a3db28e4ec76f61f0a2080596e4fb3d56a8a2246691128c6d83ffb0e112a49", "plans:open-instances"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 50da7255). net room stamps and basis note (was 51afd9a7); SR7.1c (was 3aaa811b; SVG only: the 100 thickness figure leaves the boundary `open between a and b` voids whole, which the drawing does not show, for the drawn b|c wall; with that fix off the old digest returns); SR7.38 (was af558fd3; thickness figure outside its unchained wall); SR7.37 (was 3eb57e6f; tag fill); CV-F1 (was 3242407c): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  // RM9.718 (was f18152fb). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 5b0b078d). W_HABITABLE_NO_WINDOW hint only.
  // RM9.1003 (was 60621800): only W_PATH_TOO_NARROW under accessibility-advisory; it names the other rooms it holds, and the nearer room, written later, has its own.
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 5b0b078d).
  ["e6f3116f909fdfa02ccf8224353b76aee1aaf2c1c511b25394a59edb5486d96a", "plans:open-plan"],

  // net room stamps and basis note (was fa33d4d5); CV-F1 (was 51d28947): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  // RM9.718 (was e68e9eb5). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was fb2ad2fb). W_HABITABLE_NO_WINDOW hint only.
  ["cfa769129eb522adc61339bc83ebb59323f73d9ee36174ae6dba3ade22a53815", "plans:open-width"],

  // AF7 (RM-D69): only added related notes (was f48b445c, AF7_MAIN)
  ["7be9dcaea4b587b54406854ef539cadc05716ccb4433818abac8a9b4ba18815d", "plans:refused"],

  ...WALLS_FROM_ROOMS_ALIASES,

  // RM9.510: a free wall end stops on its last point (was b3bc0290); RM1.5b: a printed negative half rounds away from zero (was b0ac65fd). net room stamps and basis note (was cfff7f7e); CV-F1 (was bc452991): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  // RM9.718 (was b0cf798e). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 8010c858). W_HABITABLE_NO_WINDOW hint only.
  ["a5bb23d86e4e12c792e0a1bf710f42f32581d6d3cf8e1c52d3b01fb17dff0a45", "plans:void-hole"],

  // RM1.5b: a printed negative half rounds away from zero (was 0d580023). net room stamps and basis note (was f472897e)
  // RM9.718 (was b4c7ce43). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 2ff87854). W_HABITABLE_NO_WINDOW hint only.
  // RM9.923 F6, a narrow door is named once; RM-D488: `detourRatio` counts from the door's inner wall face (was 2ff87854).
  ["dcfa9d343a39e0af4d3ccb6f215454576e2c6840ef1af85e2cd3c6ef27707ec8", "plans:widen-4500"],
]);

/**
 * `stairLawDigest` over `af7StrippedApi` (`test/helpers/af7-notes.ts`): the rows with the related notes AF7 added taken out.
 */
export const STAIR_WITHOUT_NOTES = digestTable("STAIR_WITHOUT_NOTES", [
  // RM9.67: overlapping rooms counted once in totals (was 5c4c306e)
  // RM9.718 (was b5741fd5). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 6b273965). W_HABITABLE_NO_WINDOW hint only.
  ["053f1f7671cdd0b733c458daba2952df0b33fd4d9986d6d2ab0e5146f6525744", "inline:overlap-no-grid"],

  // RM9.67: overlapping rooms counted once in totals (was d351b7c1)
  // RM9.718 (was 0749f575). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 3b39481e). W_HABITABLE_NO_WINDOW hint only.
  ["6e8627f512ea9a16418d49fb562fcb3b49280b464dad0532993b055de036df76", "inline:overlap-past-the-grid"],

  // net room stamps and basis note (was 77ecc92e); RM9.67: overlapping rooms counted once in totals (was b4b8e8e2)
  ["1a15942f3614ff82df0e278c817596e088733925e4c31104a8301f049ce1bb6e", "inline:sheet-macro"],

  // net room stamps and basis note (was 4ee5b0cc); RM9.67: overlapping rooms counted once in totals (was a4746332); RM1.5b: a printed negative half rounds away from zero (was bc453502)
  ["27964bc396a63143bdc403347cca2106cab1f00a744f6db1aef9af3802b6c1ab", "inline:sheet-word-as-names"],

  ["f48b445c3d8f3499ece29b70d20c50207c34adc80e430edccc3d9f6cd36eb114", "plans:refused"],
]);

/**
 * The same, with `describe()` adding room areas row by row (`describeWithRowSums`), as before RM9.67.
 */
export const STAIR_WITH_ROW_SUMS = digestTable("STAIR_WITH_ROW_SUMS", [
  // the value before RM9.67 (overlapping rooms counted once in totals): putting the row-by-row sums back must give it
  // RM9.718 (was 5c4c306e). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was c26674b4). W_HABITABLE_NO_WINDOW hint only.
  ["586ca731775970d632f3cd2cac8f4a79d7cf3bdb9310852b4eddbdddabf1d311", "inline:overlap-no-grid"],

  // the value before RM9.67 (overlapping rooms counted once in totals): putting the row-by-row sums back must give it
  // RM9.718 (was d351b7c1). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 3acec653). W_HABITABLE_NO_WINDOW hint only.
  ["1ecb11c5541e8f615c7ed01fdf6fdce705f4750c9d4c1acd5a3545fce7c938ea", "inline:overlap-past-the-grid"],

  // the value before RM9.67 (overlapping rooms counted once in totals): putting the row-by-row sums back must give it; net room stamps and basis note (was 77ecc92e)
  ["b4b8e8e2644d9288d07f2803f5e3a000b4cd8fbf4d982adfe272ff062aba624a", "inline:sheet-macro"],

  // the value before RM9.67 (overlapping rooms counted once in totals): putting the row-by-row sums back must give it; net room stamps and basis note (was 4ee5b0cc)
  ["f32f6062a3ddec91a34337b6b0cf66bea75e7ed73caec38fa1889dfff498fdf5", "inline:sheet-word-as-names"],
]);
