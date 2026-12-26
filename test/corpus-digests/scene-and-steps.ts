/**
 * Measured digests several byte-identity laws read (card RM9.579), one row to a plan: change a row here and every law
 * that names it follows. A row moves only as `docs/testing.md` § 3 says, its reason in the comment above it
 * ("was" is the digest before). Keep the blank line between two rows: with it, branches that move different
 * plans merge without a conflict.
 */

import { digestTable } from "../helpers/digest-table.js";

/**
 * `lawDigest` (`test/helpers/law-digest.ts`): the `WHOLE` payload, every page's Scene and the evaluation steps.
 */
export const SCENE_AND_STEPS = digestTable("SCENE_AND_STEPS", [
  // net room stamps and basis note (was 262def03)
  ["c24b576ba79121aacd7f701e0e8de0ab6b040de19771f4347a0802ae3d4ad022", "examples/accessible.arch"],

  // RM9.520: two openings on arcs move 21 mm onto them (was be609874); Net stamp precision (was be609874). net room stamps and basis note (was a914093c); H10: +1469 ring scan, +939 overlap. RM9.45 round 4: half-up net rounding (was fbb15ba1)
  ["c0bdfd44f38d7d7f4ddc73217c274baf9add50d709163d007293a0c8d1c450ef", "examples/aquarium.arch"],

  // net room stamps and basis note (was 44575ad4)
  ["61453cfb22c926e96be4b7810757fc84c87906c5e27f31d3384bfac9d065d738", "examples/attached.arch"],

  // RM9.299: fridge redrawn (was f2d243d3). net room stamps and basis note (was 9271623f); H10: +6 ring scan, +0 overlap; CV13 (was 25a7e576): example source edited (chairs added); CV11-examples (was 3edc3813): example source edited (hob landings added)
  ["a48ad8ecf5e345a35e613c2d8797be75e41b6394082798971e430c652a340d55", "examples/bungalow.arch"],

  // RM9.510: a free wall end stops on its last point (was 252cea3c); RM9.542: classroom-block's first pupil pan stands 25 mm along its wall (was 54be1951). net room stamps and basis note (was 987a3e54); SR7.37 (was df2be918; tag fill)
  ["3eaeddd9b33e0d834a3a259c30e89eee235917c570b54d98aa2425482324f7a9", "examples/classroom-block.arch"],

  // single rounding of room stamps (was 3db2dea6); net room stamps and basis note (was 04d0d80e); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 3db6eb8d); RM9.45 round 4: half-up net rounding (was e7749557)
  ["3db2dea65bda86bc6ad51751fa9ad1fc5b0f973e9e4dc1587b546521daa12a25", "examples/clinic.arch"],

  // RM9.299: fridge redrawn (was 44170cbe). net room stamps and basis note (was 7ad12c44); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 3bba7cb3); #367, see test/byte-identity-baseline.ts; CV11-examples (was 5bfc83bb): example source edited (hob landings added)
  ["69a30ac40c9fc39216e08dca272ef8cc7397fb23511d42f2ed44608ff929cb29", "examples/corner-cafe.arch"],

  // RM9.299: fridge redrawn (was a4f94124); Net stamp precision (was a4f94124). net room stamps and basis note (was e018ff22); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 7b795a3f); H10: +34 ring scan, +0 overlap; CV13 (was 831f2361): example source edited (chairs added); CV11-examples (was 9c86f4d1): example source edited (hob landings added); RM9.45 round 4: half-up net rounding (was 7eb2b70f)
  ["85c585578a1f755ec82cd1fe72974731db580e649f67bd23ae94c52de855bc3f", "examples/courtyard-house.arch"],

  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 3039ca18); RM9.299: vanity redrawn (was ccd06d7e); RM9.299: the bidet redrawn (was bb73c682); net room stamps and basis note (was a4329570); CV11-examples (was d4c16e52): example source edited (hob landings added)
  ["0d05e6c26d6db767ee13644b6ba405f248534efef4d949c340b4ba042a1b2061", "examples/furnished-flat.arch"],

  // Net stamp precision (was e9efce3b). single rounding of room stamps (was 8007135c); net room stamps and basis note (was 20483588); H10: +21 ring scan, +8 overlap
  ["8007135ce66ef6a74ec34a2481f3c7c36f90a3c9bc4715b2aa468babfd1f990f", "examples/gallery-l.arch"],

  // RM9.299: dryer, fridge redrawn (was 873278c4); RM9.299: the bicycle redrawn (was d286a5a8); RM9.133: balcony rail written out on its three free sides, none along the door (was f04798c2); single rounding of room stamps (was f04798c2); net room stamps and basis note (was 93804da8); SR7.74h: garden-house's patio table and umbrella moved 500 mm east and 400 mm north (was 62a3fc1d); SR7.74a: garden-house's patio table and umbrella moved off the overall chain (was e5b6d7f0); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was 0b987774); SR7.73: lounger drawn along its length (was 4d8bc8ad); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was e0a0a49d); SR7.2: level 2 draws only a balcony, no ground, so it drops the lot line and its frame (was 872c88ae); plan fix: lounger moved out of the dims band (SR7.1 review M2) (was 77e6d989); SR7.1 (was 86ea9264; chains stand off the building, not the ground); SR7.37 (was deec3733; label mask); H10: +36 ring scan, +0 overlap; RM1.3a, see test/byte-identity-baseline.ts; CO.1: the example writes its 2 snapped `against` sizes out (+26 bytes), so only spans and the steps of the written clauses (+8) moved; see the header of test/rectilinear-rooms-byte-identity.test.ts (was 89ea3236); RM9.2, see test/byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 681b232e); CV11-examples (was e212099a): example source edited (hob landings added); RM9.45 round 4: half-up net rounding (was 87595f8a)
  ["46784456d4d4e3a769fbba7c3a4d7376c28fe8ac1676a6d7109301f8380a43ac", "examples/garden-house.arch"],

  // RM9.438: example source edited (was b1d1a2ee); RM9.299: fridge redrawn (was f8342fbf). net room stamps and basis note (was dd719e08); CV13 (was 401f1c0c): example source edited (chairs added); CV11-examples (was 08e9c543): example source edited (hob landings added)
  ["3357d9101f989a1c0b7fb1a4c1cf3662d8ed0fe5fdbfc9942111a59b6f0ec7e4", "examples/garden-loft.arch"],

  // RM9.609: hexagon-pavilion's east and west partitions run into the drum (was 47bb9293). RM9.510: a free wall end stops on its last point (was c2b47af3); RM9.520: four windows on arcs move 1.7 mm onto them (was f792d9c4); RM9.367: remove duplicate φ6000 (was 1316a304). net room stamps and basis note (was 6c5edff7); H10: +36 ring scan, +92 overlap; CV13 (was d9a3b8c6): example source edited (chairs added)
  ["f6b2d69c1ecd90f028b984f60dca7a4f8fd55cfd0d1e464b7713fe1eb63e212c", "examples/hexagon-pavilion.arch"],

  // RM9.520: window_10 moves 28.3 mm onto its arc (was 62c24c44); RM9.299: dishwasher, dryer, fridge redrawn (was 976c30d8). net room stamps and basis note (was 806c5aa4); SR7.76: the island's hob plate stands a pan landing (HOB_LANDING_MM) from its end (was d6162020); SR7.73: lounger drawn along its length (was 1970f822); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 03c7cfac); SR7.1 (was a15ad11d; chains stand off the building, not the ground); SR7.37 (was e9cdb539; label mask); H10: +32 ring scan, +0 overlap; RM1.3a, see test/byte-identity-baseline.ts; CO.1: the example writes its 3 snapped `against` sizes out (+40 bytes), so only spans and the steps of the written clauses (+12) moved; see the header of test/rectilinear-rooms-byte-identity.test.ts (was c0385530); RM9.2, see test/byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 5522225a); CV11-examples (was 7dce772e): example source edited (hob landings added)
  ["76523b52067042da5ac9820781ee2491076a41168333b22e023d24a9a8191d83", "examples/hillside-villa.arch"],

  // net room stamps and basis note (was 761a8a8a); CV11-examples (was 7d331b65): example source edited (hob landings added)
  ["ed45afe8bd1db7f96b216b3cb7fd17808b5b8b6b9d8b10ba4f09c7a813a67eb0", "examples/imports.arch"],

  // net room stamps and basis note (was bb1689bc); new example (P4, the knobs example); CV11-examples (was 26816d79): example source edited (hob landings added)
  ["798087cc23747a969fc35588153ade38256c1ada74559ba7ccc88bc0f35ec4c6", "examples/knob-flat.arch"],

  // RM1.5b: the north arrow's last decimal rounds a half away from zero (was b42af5ea); RM9.299: fridge redrawn (was 8c033f0a). net room stamps and basis note (was 3b69bd99); CV13 (was fee16d24): example source edited (chairs added); CV11-examples (was 238a72ee): example source edited (hob landings added); RM1.5b: a printed negative half rounds away from zero (was b42af5ea)
  ["d9082ced00f23fd2484d245ab1c5b40f147287bc05aee1064f3295e2293b669e", "examples/laneway-house.arch"],

  // RM9.367: remove duplicate R8000 and φ16000 (was ba10728c); RM9.299: fridge redrawn (was 0241c643). net room stamps and basis note (was 3e491e8b); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 28e95e34); CV11-examples (was 23ba3a27): example source edited (hob landings added)
  ["0dbd56121fadc215f59babb8e127b49239872c25a0743dffcc4cd970f81121ad", "examples/library.arch"],

  // net room stamps and basis note (was a23d06b2); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was f44cf859); RM9.424: the corner of two walls is mitred (was 3855f00c); RM9.460: bbox_outer follows the drawn corner; owner agreed 2026-12-25 (was 9182e7b4)
  ["4df31cf2e128795fb51c1450afe0b6dffdc5001a85d633d0923353dc3179a656", "examples/materials.arch"],

  // net room stamps and basis note (was e949de01)
  ["7566d97ebd9e0b39891d88041443c8286b593eeee6ceb53bf678fb26f2a66ea1", "examples/museum-wing.arch"],

  // RM1.3c: museum-wings' two main leaves are one doorway (was 1614aa33). net room stamps and basis note (was a4976a49)
  ["0e4549d16c7b8290fe254ac29fdfe951e2ea8dbbaa1d804e3be1f7a4d7615bcc", "examples/museum-wings.arch"],

  // Net stamp precision (was 65bb8baa). net room stamps and basis note (was e6bbbec9); CO.1: the example writes its 5 snapped `against` sizes out (+65 bytes), so only spans and the steps of the written clauses (+10) moved; see the header of test/rectilinear-rooms-byte-identity.test.ts (was 6e9a779e); RM9.45 round 4: half-up net rounding (was f2a44c8a)
  ["65bb8baafda287e27b84971db308d3c8ebf74522bdc4e3881fc270a05c3bc3ec", "examples/museum.arch"],

  // net room stamps and basis note (was e5c34d69)
  ["a9f11702da5dfc12838a7028f21c9913eb691915cc7e12e4a93155f68fc43246", "examples/one-room.arch"],

  // net room stamps and basis note (was 552cb26c); RM-D228, RM9.124 (4) B (was 34550b21): the example declares `paper A4 landscape`
  ["3d44b91a1566f29b54a76cea3e2661add995236ca1f9258b46ee641e2de5ef4a", "examples/parametric.arch"],

  // RM9.299: fridge redrawn (was 3da3de8b). single rounding of room stamps (was 3da3de8b); net room stamps and basis note (was 0059d1bc); SR7.37 (was 8146a956; tag fill); CV11-examples (was da383ecb): example source edited (hob landings added); RM9.45 round 4: half-up net rounding (was a3c74665)
  ["1da934fb8a7d1ac7a28732ce99131be6344f84f9661822d622320d55d324d538", "examples/practice-office.arch"],

  // RM9.299: fridge redrawn (was 63359362). net room stamps and basis note (was 3a427d10); `centreline_at`, see test/byte-identity-baseline.ts; CV11-examples (was 678707d4): example source edited (hob landings added)
  ["396ec7f7f10ba901d0067f7f384c4c0fd2bc24d2fdf64a16540efe6f4d3d2a56", "examples/relational.arch"],

  // RM9.510: no wall moves; the Scene marks an end that keeps its cap (was 1fc2287e); RM9.299: fridge redrawn (was dda93710). net room stamps and basis note (was 4f6001d0); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was b8e85371); SR7.32 (was 566a19e7); SR.15 (was a00d49a4); `centreline_at`, see test/byte-identity-baseline.ts; CO.1: the example writes its snapped `against` size out (+13 bytes), so only spans and the steps of the written clauses (+2) moved; see the header of test/rectilinear-rooms-byte-identity.test.ts (was facbd0d5); CV13 (was 5cbb6abf): example source edited (chairs added); CV11-examples (was 7812c747): example source edited (hob landings added)
  ["3c68ab518bfbd495a250d25e23b32adbcffe5b98b6f0a2b826f273eda9e05ff1", "examples/remodel.arch"],

  // issued sheet note (was 1b86a233); net room stamps and basis note (was c7943850); SR7.37 (was 8e4e97e3; tag fill)
  ["8af64c4400fc586513cb8babde8b91c16685a86fa770f533c80f35d818427081", "examples/sheet-notes.arch"],

  // RM9.299: fridge redrawn (was 3a8d08fd). net room stamps and basis note (was 1178add4); CV11-examples (was aadd36ce): example source edited (hob landings added)
  ["75fcfa2d40aa4d0bd71cb0f3c26c82dbbae243e00a8b35d406251cddbf45a96d", "examples/studio.arch"],

  // RM1.5b: the north arrow's last decimal rounds a half away from zero (was d884d4d1); RM9.299: fridge redrawn (was 6da0368d); Net stamp precision (was a946a02d). single rounding of room stamps (was 6da0368d); net room stamps and basis note (was 1b8ee424); CV08 (was 2177671f): example source edited (sofa turned to face the room); CV11-examples (was 0b3070e3): example source edited (hob landings added); RM1.5b: a printed negative half rounds away from zero (was d884d4d1)
  ["2106ca3260ee44d9060e32f43aa05d45b48b732c0506183309aa743667008e53", "examples/terrace-row.arch"],

  // RM1.5b: a printed negative half rounds away from zero (was f0d7fef0). net room stamps and basis note (was 83cda948)
  ["5651f2b243154dbfba5803e5de7c1f5f43f3dd80dd7c41f792365ac12f69b239", "examples/themed.arch"],

  // RM9.438: example source edited (was c08ca2e8); RM9.299: fridge redrawn (was 65ed1348). net room stamps and basis note (was efffc9a1); H10: +6 ring scan, +0 overlap; CV11-examples (was d3dbf4f8): example source edited (hob landings added)
  ["c6e1f41164eb6e4a90a7acf9da61bd8498ec79ac7cea736e87e6719bc445a992", "examples/tiny-house.arch"],

  // RM9.299: fridge redrawn (was 92df1215). net room stamps and basis note (was 31f2be6d); SR7.38 (was 391394cb; thickness figure outside its unchained wall); H10: +12 ring scan, +0 overlap; RM1.3a, see test/byte-identity-baseline.ts; RM9.2, see test/byte-identity-baseline.ts; CV13 (was bffa8d8c): example source edited (chairs added); CV08 (was c13d8f51): example source edited (sofa turned to face the room); CV14: example source edited (stairwell void added) (was 318761bc); CV11-examples (was 5d131696): example source edited (hob landings added)
  ["2716331f2294593c2ce846611e7485b92056cc0c8556e2d62af98a01ef393f49", "examples/townhouse.arch"],

  // net room stamps and basis note (was 1582b227)
  ["0a527272b4bd5629e58a0e182189410c696514593b06b2b9bf45da25251b6344", "examples/transit-hall.arch"],

  // RM9.516: a default sill is marked `sill_default` (was 19abef79). net room stamps and basis note (was 3fe759c1); SR7.38 (was 6b783a64; thickness figure outside its unchained wall); new example (S2): no rectilinear room; `centreline_at`, see test/byte-identity-baseline.ts; RM1.3a, see test/byte-identity-baseline.ts; RM1.2a, see test/byte-identity-baseline.ts; RM9.2, see test/byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 9be220d7)
  ["fde437a08f4710fb8e04f3979040aabb2de818923cb79b2bf5b889dfcfe79dbb", "examples/turning-stair.arch"],

  // RM9.299: fridge redrawn (was 33088a5f). net room stamps and basis note (was fcaef524); H10: +6 ring scan, +0 overlap; `centreline_at`, see test/byte-identity-baseline.ts; CO.1: the example writes its snapped `against` size out (+13 bytes), so only spans and the steps of the written clauses (+2) moved; see the header of test/rectilinear-rooms-byte-identity.test.ts (was 8f5ccdac); CV13 (was 8b28b25e): example source edited (chairs added); CV11-examples (was 42c35604): example source edited (hob landings added)
  ["d93d1f616d10bc59c54f1c77f93021f971d43405afb88fd628bf0ef5c0632998", "examples/two-bed.arch"],

  // RM9.516: a default sill is marked `sill_default` (was 12ac29ad); RM9.438: example source edited (was 22802132); RM9.299: fridge redrawn (was 10ccdae3). net room stamps and basis note (was 9a1b1c43); H10: +12 ring scan, +0 overlap; RM1.3a, see test/byte-identity-baseline.ts; RM1.2a, see test/byte-identity-baseline.ts; RM9.2, see test/byte-identity-baseline.ts; CV11-examples (was cd9e3706): example source edited (hob landings added)
  ["677320a59e0b0a37bd865ca7248ab676686cbdebfc421b349333a058dbf33ae4", "examples/two-storey.arch"],
]);
