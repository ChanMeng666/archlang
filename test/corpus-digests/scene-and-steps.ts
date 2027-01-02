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

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was c0bdfd44). RM9.520: two openings on arcs move 21 mm onto them (was be609874); Net stamp precision (was be609874). net room stamps and basis note (was a914093c); H10: +1469 ring scan, +939 overlap. RM9.45 round 4: half-up net rounding (was fbb15ba1)
  // RM9.630: parallel jambs on curved doorways (was 5b22abd7).
  ["66b49d66b8cd74a9740992e68e4030542ea088501149baa4db5dae0993cda24c", "examples/aquarium.arch"],

  // net room stamps and basis note (was 44575ad4)
  ["61453cfb22c926e96be4b7810757fc84c87906c5e27f31d3384bfac9d065d738", "examples/attached.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was a48ad8ec). RM9.299: fridge redrawn (was f2d243d3). net room stamps and basis note (was 9271623f); H10: +6 ring scan, +0 overlap; CV13 (was 25a7e576): example source edited (chairs added); CV11-examples (was 3edc3813): example source edited (hob landings added)
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 29c889c7).
  ["fd0a7d460371ce7841392493187ca81a339e49b36078e0001bd1de34320e6005", "examples/bungalow.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 3eaeddd9). RM9.510: a free wall end stops on its last point (was 252cea3c); RM9.542: classroom-block's first pupil pan stands 25 mm along its wall (was 54be1951). net room stamps and basis note (was 987a3e54); SR7.37 (was df2be918; tag fill)
  ["ab168b90207deaa825fce6711abe85d871a599d5273abf5d9d5fe36eb69fbe44", "examples/classroom-block.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 3db2dea6). single rounding of room stamps (was 3db2dea6); net room stamps and basis note (was 04d0d80e); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 3db6eb8d); RM9.45 round 4: half-up net rounding (was e7749557)
  // RM9.667: round deducted stamps once (was 354c3657).
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 9dbde236).
  ["0cfd12331887b215c82893d5b6de705bd6b9d0c351c0b04c37d377a4b4219312", "examples/clinic.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 69a30ac4). RM9.299: fridge redrawn (was 44170cbe). net room stamps and basis note (was 7ad12c44); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 3bba7cb3); #367, see test/byte-identity-baseline.ts; CV11-examples (was 5bfc83bb): example source edited (hob landings added)
  ["c9728b5e9fd39965221d604e4fda2c4a9776bf48ad245dd1f08753df3870f547", "examples/corner-cafe.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 85c58557). RM9.299: fridge redrawn (was a4f94124); Net stamp precision (was a4f94124). net room stamps and basis note (was e018ff22); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 7b795a3f); H10: +34 ring scan, +0 overlap; CV13 (was 831f2361): example source edited (chairs added); CV11-examples (was 9c86f4d1): example source edited (hob landings added); RM9.45 round 4: half-up net rounding (was 7eb2b70f)
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 2a52ce41).
  ["dbf677475c345cf540ee817fc27e9dab9413d3cac630ee1b6df4167784a5231d", "examples/courtyard-house.arch"],

  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 3039ca18); RM9.299: vanity redrawn (was ccd06d7e); RM9.299: the bidet redrawn (was bb73c682); net room stamps and basis note (was a4329570); CV11-examples (was d4c16e52): example source edited (hob landings added)
  ["0d05e6c26d6db767ee13644b6ba405f248534efef4d949c340b4ba042a1b2061", "examples/furnished-flat.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 8007135c). Net stamp precision (was e9efce3b). single rounding of room stamps (was 8007135c); net room stamps and basis note (was 20483588); H10: +21 ring scan, +8 overlap
  // RM9.667: round deducted stamps once (was b3a9ce9f).
  // RM9.820: overall size rounded to 0.01 mm (was 0602ca37).
  ["b36f5fcaadbd9c1739488df863ed22b01794b45498a96c286646466a11bccfc7", "examples/gallery-l.arch"],

  // RM9.299: dryer, fridge redrawn (was 873278c4); RM9.299: the bicycle redrawn (was d286a5a8); RM9.133: balcony rail written out on its three free sides, none along the door (was f04798c2); single rounding of room stamps (was f04798c2); net room stamps and basis note (was 93804da8); SR7.74h: garden-house's patio table and umbrella moved 500 mm east and 400 mm north (was 62a3fc1d); SR7.74a: garden-house's patio table and umbrella moved off the overall chain (was e5b6d7f0); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was 0b987774); SR7.73: lounger drawn along its length (was 4d8bc8ad); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was e0a0a49d); SR7.2: level 2 draws only a balcony, no ground, so it drops the lot line and its frame (was 872c88ae); plan fix: lounger moved out of the dims band (SR7.1 review M2) (was 77e6d989); SR7.1 (was 86ea9264; chains stand off the building, not the ground); SR7.37 (was deec3733; label mask); H10: +36 ring scan, +0 overlap; RM1.3a, see test/byte-identity-baseline.ts; CO.1: the example writes its 2 snapped `against` sizes out (+26 bytes), so only spans and the steps of the written clauses (+8) moved; see the header of test/rectilinear-rooms-byte-identity.test.ts (was 89ea3236); RM9.2, see test/byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 681b232e); CV11-examples (was e212099a): example source edited (hob landings added); RM9.45 round 4: half-up net rounding (was 87595f8a)
  // RM9.667: round deducted stamps once (was 46784456).
  // RM9.735: pool fence over lawn (was 8f0d6707).
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 75358595).
  ["85f3131ff435cf25c088ded53029bee10c03f9384582bb9a7a2d0eff7a8cb765", "examples/garden-house.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 3357d910). RM9.438: example source edited (was b1d1a2ee); RM9.299: fridge redrawn (was f8342fbf). net room stamps and basis note (was dd719e08); CV13 (was 401f1c0c): example source edited (chairs added); CV11-examples (was 08e9c543): example source edited (hob landings added)
  ["6d3460e5e8bea43ff9e33135fd11936f28198435b34427d82f00a5de942c81ce", "examples/garden-loft.arch"],

  // RM9.609: hexagon-pavilion's east and west partitions run into the drum (was 47bb9293). RM9.510: a free wall end stops on its last point (was c2b47af3); RM9.520: four windows on arcs move 1.7 mm onto them (was f792d9c4); RM9.367: remove duplicate φ6000 (was 1316a304). net room stamps and basis note (was 6c5edff7); H10: +36 ring scan, +92 overlap; CV13 (was d9a3b8c6): example source edited (chairs added)
  // RM9.630: parallel jambs on curved doorways (was f6b2d69c).
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was bfae11de).
  // RM9.1120: hexagon-pavilion's witness lines start at its corners (was 7d2c13de).
  ["9b6ff0010ce87bad46803964c40dd14ac78fae3c7b4b918a2939a8c6c884efc7", "examples/hexagon-pavilion.arch"],

  // RM9.1013: a `sofa_l` is checked by the L it draws (was 45a1afa0). RM9.621: the wall-thickness figures leave the floor for one line of words (was 76523b52). RM9.520: window_10 moves 28.3 mm onto its arc (was 62c24c44); RM9.299: dishwasher, dryer, fridge redrawn (was 976c30d8). net room stamps and basis note (was 806c5aa4); SR7.76: the island's hob plate stands a pan landing (HOB_LANDING_MM) from its end (was d6162020); SR7.73: lounger drawn along its length (was 1970f822); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 03c7cfac); SR7.1 (was a15ad11d; chains stand off the building, not the ground); SR7.37 (was e9cdb539; label mask); H10: +32 ring scan, +0 overlap; RM1.3a, see test/byte-identity-baseline.ts; CO.1: the example writes its 3 snapped `against` sizes out (+40 bytes), so only spans and the steps of the written clauses (+12) moved; see the header of test/rectilinear-rooms-byte-identity.test.ts (was c0385530); RM9.2, see test/byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 5522225a); CV11-examples (was 7dce772e): example source edited (hob landings added)
  // RM9.936 (RM-D487, was a7b354a2): hillside-villa's garage is 200 mm short of two bays and says `expect`.
  // RM9.949 (was cb21811c): a sliding door is read by its one moving panel, or the example door changed.
  // RM9.820 (was cb21811c): overall size rounded to 0.01 mm.
  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was 32eddc19).
  // RM9.1069: the opening over a stair is drawn over it (was 3c80bc87).
  ["cff78cb955ba7ab8b022db0eed2219a8abb90534a8f24691478d9f753692a3fb", "examples/hillside-villa.arch"],

  // net room stamps and basis note (was 761a8a8a); CV11-examples (was 7d331b65): example source edited (hob landings added)
  ["ed45afe8bd1db7f96b216b3cb7fd17808b5b8b6b9d8b10ba4f09c7a813a67eb0", "examples/imports.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 798087cc). net room stamps and basis note (was bb1689bc); new example (P4, the knobs example); CV11-examples (was 26816d79): example source edited (hob landings added)
  // RM9.347: knob-flat bedroom window moved to the right wall (was 521a0f33).
  ["25e15abdf15ddaec119f794ebf5e6da513cf26e892ca644253d1a6e7b1435fbb", "examples/knob-flat.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was d9082ced). RM1.5b: the north arrow's last decimal rounds a half away from zero (was b42af5ea); RM9.299: fridge redrawn (was 8c033f0a). net room stamps and basis note (was 3b69bd99); CV13 (was fee16d24): example source edited (chairs added); CV11-examples (was 238a72ee): example source edited (hob landings added); RM1.5b: a printed negative half rounds away from zero (was b42af5ea)
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 7384ab03).
  ["095cf1d6aca1f24131d75bfce1e116241cff94a12eecff72d26152dc43238b79", "examples/laneway-house.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 0dbd5612). RM9.367: remove duplicate R8000 and φ16000 (was ba10728c); RM9.299: fridge redrawn (was 0241c643). net room stamps and basis note (was 3e491e8b); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 28e95e34); CV11-examples (was 23ba3a27): example source edited (hob landings added)
  // RM9.630: parallel jambs on curved doorways (was fda10428).
  ["70de1eb57df942950591040cd09e82f0f38125b9886f86692ea5aee6c2b153b8", "examples/library.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 4df31cf2). net room stamps and basis note (was a23d06b2); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was f44cf859); RM9.424: the corner of two walls is mitred (was 3855f00c); RM9.460: bbox_outer follows the drawn corner; owner agreed 2026-12-25 (was 9182e7b4)
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 6ed454ed).
  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was 371489cb).
  ["d4d4ee6bd87480fb0819db178188240d47e46ece4cd1466434da0aa55f6b6c5b", "examples/materials.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 7566d97e). net room stamps and basis note (was e949de01)
  ["ef04dde01c72dca020af3ce15fca9f3e9506571d15da4634d3fc8e179e916fe5", "examples/museum-wing.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 0e4549d1). RM1.3c: museum-wings' two main leaves are one doorway (was 1614aa33). net room stamps and basis note (was a4976a49)
  ["43ffefcaa942ec39d28b979079e54f415ac065ec93b6c06e5a978f407a99e6e1", "examples/museum-wings.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 65bb8baa). Net stamp precision (was 65bb8baa). net room stamps and basis note (was e6bbbec9); CO.1: the example writes its 5 snapped `against` sizes out (+65 bytes), so only spans and the steps of the written clauses (+10) moved; see the header of test/rectilinear-rooms-byte-identity.test.ts (was 6e9a779e); RM9.45 round 4: half-up net rounding (was f2a44c8a)
  ["31db3eae53230493417cba5d14049449177d4e984ff5069e388945cac24ea635", "examples/museum.arch"],

  // net room stamps and basis note (was e5c34d69)
  ["a9f11702da5dfc12838a7028f21c9913eb691915cc7e12e4a93155f68fc43246", "examples/one-room.arch"],

  // net room stamps and basis note (was 552cb26c); RM-D228, RM9.124 (4) B (was 34550b21): the example declares `paper A4 landscape`
  ["3d44b91a1566f29b54a76cea3e2661add995236ca1f9258b46ee641e2de5ef4a", "examples/parametric.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 1da934fb). RM9.299: fridge redrawn (was 3da3de8b). single rounding of room stamps (was 3da3de8b); net room stamps and basis note (was 0059d1bc); SR7.37 (was 8146a956; tag fill); CV11-examples (was da383ecb): example source edited (hob landings added); RM9.45 round 4: half-up net rounding (was a3c74665)
  // RM9.667: round deducted stamps once (was 06b7448c).
  ["ed278d6180c4aee6f7b11719180a8b41976590e0b9e5a4e0310265c723bff55b", "examples/practice-office.arch"],

  // RM9.299: fridge redrawn (was 63359362). net room stamps and basis note (was 3a427d10); `centreline_at`, see test/byte-identity-baseline.ts; CV11-examples (was 678707d4): example source edited (hob landings added)
  ["396ec7f7f10ba901d0067f7f384c4c0fd2bc24d2fdf64a16540efe6f4d3d2a56", "examples/relational.arch"],

  // RM9.510: no wall moves; the Scene marks an end that keeps its cap (was 1fc2287e); RM9.299: fridge redrawn (was dda93710). net room stamps and basis note (was 4f6001d0); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was b8e85371); SR7.32 (was 566a19e7); SR.15 (was a00d49a4); `centreline_at`, see test/byte-identity-baseline.ts; CO.1: the example writes its snapped `against` size out (+13 bytes), so only spans and the steps of the written clauses (+2) moved; see the header of test/rectilinear-rooms-byte-identity.test.ts (was facbd0d5); CV13 (was 5cbb6abf): example source edited (chairs added); CV11-examples (was 7812c747): example source edited (hob landings added)
  ["3c68ab518bfbd495a250d25e23b32adbcffe5b98b6f0a2b826f273eda9e05ff1", "examples/remodel.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 8af64c44). issued sheet note (was 1b86a233); net room stamps and basis note (was c7943850); SR7.37 (was 8e4e97e3; tag fill)
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 922c836d).
  ["d2d9c5dbdaf7b131ea4de0bf4ca0dc098acb4c782ffe3771c4dab76c64301463", "examples/sheet-notes.arch"],

  // RM9.299: fridge redrawn (was 3a8d08fd). net room stamps and basis note (was 1178add4); CV11-examples (was aadd36ce): example source edited (hob landings added)
  ["75fcfa2d40aa4d0bd71cb0f3c26c82dbbae243e00a8b35d406251cddbf45a96d", "examples/studio.arch"],

  // RM1.5b: the north arrow's last decimal rounds a half away from zero (was d884d4d1); RM9.299: fridge redrawn (was 6da0368d); Net stamp precision (was a946a02d). single rounding of room stamps (was 6da0368d); net room stamps and basis note (was 1b8ee424); CV08 (was 2177671f): example source edited (sofa turned to face the room); CV11-examples (was 0b3070e3): example source edited (hob landings added); RM1.5b: a printed negative half rounds away from zero (was d884d4d1)
  // RM9.667: round deducted stamps once (was 2106ca32).
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 414f49e2).
  ["904c159b65de31a8697080c45d8f2eddfd9b51cf1c3ade95f42ba74461fdf71e", "examples/terrace-row.arch"],

  // RM1.5b: a printed negative half rounds away from zero (was f0d7fef0). net room stamps and basis note (was 83cda948)
  ["5651f2b243154dbfba5803e5de7c1f5f43f3dd80dd7c41f792365ac12f69b239", "examples/themed.arch"],

  // RM9.438: example source edited (was c08ca2e8); RM9.299: fridge redrawn (was 65ed1348). net room stamps and basis note (was efffc9a1); H10: +6 ring scan, +0 overlap; CV11-examples (was d3dbf4f8): example source edited (hob landings added)
  ["c6e1f41164eb6e4a90a7acf9da61bd8498ec79ac7cea736e87e6719bc445a992", "examples/tiny-house.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was 2716331f). RM9.299: fridge redrawn (was 92df1215). net room stamps and basis note (was 31f2be6d); SR7.38 (was 391394cb; thickness figure outside its unchained wall); H10: +12 ring scan, +0 overlap; RM1.3a, see test/byte-identity-baseline.ts; RM9.2, see test/byte-identity-baseline.ts; CV13 (was bffa8d8c): example source edited (chairs added); CV08 (was c13d8f51): example source edited (sofa turned to face the room); CV14: example source edited (stairwell void added) (was 318761bc); CV11-examples (was 5d131696): example source edited (hob landings added)
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 98976085).
  ["290fa224362d158ea7c71c7afad2cfb719af2a624c6588e6a95bf73f6dd8a715", "examples/townhouse.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was 0a527272). net room stamps and basis note (was 1582b227)
  // RM9.651: 65.475 m² rounds to 65.48 in the unpaid zone and adds 0.01 to both totals (was 1897d72e).
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 75872528).
  ["1551c2bcbdd828a32cd6bbab2fda409374a0794ddecf09e5dfcd47d2eba3e1e1", "examples/transit-hall.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was fde437a0). RM9.516: a default sill is marked `sill_default` (was 19abef79). net room stamps and basis note (was 3fe759c1); SR7.38 (was 6b783a64; thickness figure outside its unchained wall); new example (S2): no rectilinear room; `centreline_at`, see test/byte-identity-baseline.ts; RM1.3a, see test/byte-identity-baseline.ts; RM1.2a, see test/byte-identity-baseline.ts; RM9.2, see test/byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 9be220d7)
  ["50eab83ee3bbaf1ded43c18c3a55f2e5a6d0746e1e3f93421e98642ca8d14896", "examples/turning-stair.arch"],

  // RM9.299: fridge redrawn (was 33088a5f). net room stamps and basis note (was fcaef524); H10: +6 ring scan, +0 overlap; `centreline_at`, see test/byte-identity-baseline.ts; CO.1: the example writes its snapped `against` size out (+13 bytes), so only spans and the steps of the written clauses (+2) moved; see the header of test/rectilinear-rooms-byte-identity.test.ts (was 8f5ccdac); CV13 (was 8b28b25e): example source edited (chairs added); CV11-examples (was 42c35604): example source edited (hob landings added)
  ["d93d1f616d10bc59c54f1c77f93021f971d43405afb88fd628bf0ef5c0632998", "examples/two-bed.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 677320a5). RM9.516: a default sill is marked `sill_default` (was 12ac29ad); RM9.438: example source edited (was 22802132); RM9.299: fridge redrawn (was 10ccdae3). net room stamps and basis note (was 9a1b1c43); H10: +12 ring scan, +0 overlap; RM1.3a, see test/byte-identity-baseline.ts; RM1.2a, see test/byte-identity-baseline.ts; RM9.2, see test/byte-identity-baseline.ts; CV11-examples (was cd9e3706): example source edited (hob landings added)
  ["6821f352e70d1ca95c2efc44eab4ccddb65adc18eaa8103be02b8b87bf2caa19", "examples/two-storey.arch"],
]);
