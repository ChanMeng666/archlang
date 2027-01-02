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
  // RM-D488: `detourRatio` counts from the door's inner wall face (was c24b576b).
  ["8da8df665e6daaaf6410099b2101839947936fe27e4692618ff4fb15f9f1df98", "examples/accessible.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was c0bdfd44). RM9.520: two openings on arcs move 21 mm onto them (was be609874); Net stamp precision (was be609874). net room stamps and basis note (was a914093c); H10: +1469 ring scan, +939 overlap. RM9.45 round 4: half-up net rounding (was fbb15ba1)
  // RM9.630: parallel jambs on curved doorways (was 5b22abd7).
  ["66b49d66b8cd74a9740992e68e4030542ea088501149baa4db5dae0993cda24c", "examples/aquarium.arch"],

  // net room stamps and basis note (was 44575ad4)
  ["61453cfb22c926e96be4b7810757fc84c87906c5e27f31d3384bfac9d065d738", "examples/attached.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was a48ad8ec). RM9.299: fridge redrawn (was f2d243d3). net room stamps and basis note (was 9271623f); H10: +6 ring scan, +0 overlap; CV13 (was 25a7e576): example source edited (chairs added); CV11-examples (was 3edc3813): example source edited (hob landings added)
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 29c889c7).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 29c889c7).
  ["3bcd30ac86192cec4348c3118a7ec4461c8baf16c6a7310dc4102fc1983dc2e3", "examples/bungalow.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 3eaeddd9). RM9.510: a free wall end stops on its last point (was 252cea3c); RM9.542: classroom-block's first pupil pan stands 25 mm along its wall (was 54be1951). net room stamps and basis note (was 987a3e54); SR7.37 (was df2be918; tag fill)
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was ab168b90).
  ["f885696330394aa99c7c90a7450d27ab05280c8ff4ceb099680d231fc03dcb71", "examples/classroom-block.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 3db2dea6). single rounding of room stamps (was 3db2dea6); net room stamps and basis note (was 04d0d80e); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 3db6eb8d); RM9.45 round 4: half-up net rounding (was e7749557)
  // RM9.667: round deducted stamps once (was 354c3657).
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 9dbde236).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 9dbde236).
  ["09457fab4982a6dcab61cc49e9066e90353370c5e0918900ee6cd97d1246b5e0", "examples/clinic.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 69a30ac4). RM9.299: fridge redrawn (was 44170cbe). net room stamps and basis note (was 7ad12c44); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 3bba7cb3); #367, see test/byte-identity-baseline.ts; CV11-examples (was 5bfc83bb): example source edited (hob landings added)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was c9728b5e).
  ["8fb66fe94ba0ecdf1f81dfa2477724ebbc17ae5eea85cc41c4fc242b832443ab", "examples/corner-cafe.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 85c58557). RM9.299: fridge redrawn (was a4f94124); Net stamp precision (was a4f94124). net room stamps and basis note (was e018ff22); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 7b795a3f); H10: +34 ring scan, +0 overlap; CV13 (was 831f2361): example source edited (chairs added); CV11-examples (was 9c86f4d1): example source edited (hob landings added); RM9.45 round 4: half-up net rounding (was 7eb2b70f)
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 2a52ce41).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 2a52ce41).
  ["900fcfabf8b38c916efe0e3d483a3dee869002f9bbb34d4b94e222cb9f595e47", "examples/courtyard-house.arch"],

  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 3039ca18); RM9.299: vanity redrawn (was ccd06d7e); RM9.299: the bidet redrawn (was bb73c682); net room stamps and basis note (was a4329570); CV11-examples (was d4c16e52): example source edited (hob landings added)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 0d05e6c2).
  ["5f54d1fef29e2bc345e2b31cf9f9d5b5db5b3986aa477f314d0d0e2a0362b771", "examples/furnished-flat.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 8007135c). Net stamp precision (was e9efce3b). single rounding of room stamps (was 8007135c); net room stamps and basis note (was 20483588); H10: +21 ring scan, +8 overlap
  // RM9.667: round deducted stamps once (was b3a9ce9f).
  // RM9.820: overall size rounded to 0.01 mm (was 0602ca37).
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 0602ca37).
  ["f5e6152ef8b28ad3af6b538f05a1f2cd6031b5d44775a682a962ec5056c560f5", "examples/gallery-l.arch"],

  // RM9.299: dryer, fridge redrawn (was 873278c4); RM9.299: the bicycle redrawn (was d286a5a8); RM9.133: balcony rail written out on its three free sides, none along the door (was f04798c2); single rounding of room stamps (was f04798c2); net room stamps and basis note (was 93804da8); SR7.74h: garden-house's patio table and umbrella moved 500 mm east and 400 mm north (was 62a3fc1d); SR7.74a: garden-house's patio table and umbrella moved off the overall chain (was e5b6d7f0); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was 0b987774); SR7.73: lounger drawn along its length (was 4d8bc8ad); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was e0a0a49d); SR7.2: level 2 draws only a balcony, no ground, so it drops the lot line and its frame (was 872c88ae); plan fix: lounger moved out of the dims band (SR7.1 review M2) (was 77e6d989); SR7.1 (was 86ea9264; chains stand off the building, not the ground); SR7.37 (was deec3733; label mask); H10: +36 ring scan, +0 overlap; RM1.3a, see test/byte-identity-baseline.ts; CO.1: the example writes its 2 snapped `against` sizes out (+26 bytes), so only spans and the steps of the written clauses (+8) moved; see the header of test/rectilinear-rooms-byte-identity.test.ts (was 89ea3236); RM9.2, see test/byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 681b232e); CV11-examples (was e212099a): example source edited (hob landings added); RM9.45 round 4: half-up net rounding (was 87595f8a)
  // RM9.667: round deducted stamps once (was 46784456).
  // RM9.735: pool fence over lawn (was 8f0d6707).
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 75358595).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 75358595).
  ["54110a8bb82defa3635101f7a3bae96e073b6592fb8587eed93b33635162326b", "examples/garden-house.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 3357d910). RM9.438: example source edited (was b1d1a2ee); RM9.299: fridge redrawn (was f8342fbf). net room stamps and basis note (was dd719e08); CV13 (was 401f1c0c): example source edited (chairs added); CV11-examples (was 08e9c543): example source edited (hob landings added)
  ["6d3460e5e8bea43ff9e33135fd11936f28198435b34427d82f00a5de942c81ce", "examples/garden-loft.arch"],

  // RM9.609: hexagon-pavilion's east and west partitions run into the drum (was 47bb9293). RM9.510: a free wall end stops on its last point (was c2b47af3); RM9.520: four windows on arcs move 1.7 mm onto them (was f792d9c4); RM9.367: remove duplicate φ6000 (was 1316a304). net room stamps and basis note (was 6c5edff7); H10: +36 ring scan, +92 overlap; CV13 (was d9a3b8c6): example source edited (chairs added)
  // RM9.630: parallel jambs on curved doorways (was f6b2d69c).
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was bfae11de).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was bfae11de).
  ["14a97829e42c5e4fb676f6b2b58fcda82c112be4bd24b8accdb28c63e8171c58", "examples/hexagon-pavilion.arch"],

  // RM9.1013: a `sofa_l` is checked by the L it draws (was 45a1afa0). RM9.621: the wall-thickness figures leave the floor for one line of words (was 76523b52). RM9.520: window_10 moves 28.3 mm onto its arc (was 62c24c44); RM9.299: dishwasher, dryer, fridge redrawn (was 976c30d8). net room stamps and basis note (was 806c5aa4); SR7.76: the island's hob plate stands a pan landing (HOB_LANDING_MM) from its end (was d6162020); SR7.73: lounger drawn along its length (was 1970f822); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 03c7cfac); SR7.1 (was a15ad11d; chains stand off the building, not the ground); SR7.37 (was e9cdb539; label mask); H10: +32 ring scan, +0 overlap; RM1.3a, see test/byte-identity-baseline.ts; CO.1: the example writes its 3 snapped `against` sizes out (+40 bytes), so only spans and the steps of the written clauses (+12) moved; see the header of test/rectilinear-rooms-byte-identity.test.ts (was c0385530); RM9.2, see test/byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 5522225a); CV11-examples (was 7dce772e): example source edited (hob landings added)
  // RM9.936 (RM-D487, was a7b354a2): hillside-villa's garage is 200 mm short of two bays and says `expect`.
  // RM9.949 (was cb21811c): a sliding door is read by its one moving panel, or the example door changed.
  // RM9.820 (was cb21811c): overall size rounded to 0.01 mm.
  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was 32eddc19).
  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 76523b52). RM9.520: window_10 moves 28.3 mm onto its arc (was 62c24c44); RM9.299: dishwasher, dryer, fridge redrawn (was 976c30d8). net room stamps and basis note (was 806c5aa4); SR7.76: the island's hob plate stands a pan landing (HOB_LANDING_MM) from its end (was d6162020); SR7.73: lounger drawn along its length (was 1970f822); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 03c7cfac); SR7.1 (was a15ad11d; chains stand off the building, not the ground); SR7.37 (was e9cdb539; label mask); H10: +32 ring scan, +0 overlap; RM1.3a, see test/byte-identity-baseline.ts; CO.1: the example writes its 3 snapped `against` sizes out (+40 bytes), so only spans and the steps of the written clauses (+12) moved; see the header of test/rectilinear-rooms-byte-identity.test.ts (was c0385530); RM9.2, see test/byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 5522225a); CV11-examples (was 7dce772e): example source edited (hob landings added)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was a7b354a2).
  ["3c80bc87d6cdf716e7e66cae131ac883a5c0a3ed1e8f382f8e1a85c04377f0b2", "examples/hillside-villa.arch"],

  // net room stamps and basis note (was 761a8a8a); CV11-examples (was 7d331b65): example source edited (hob landings added)
  ["ed45afe8bd1db7f96b216b3cb7fd17808b5b8b6b9d8b10ba4f09c7a813a67eb0", "examples/imports.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 798087cc). net room stamps and basis note (was bb1689bc); new example (P4, the knobs example); CV11-examples (was 26816d79): example source edited (hob landings added)
  // RM9.347: knob-flat bedroom window moved to the right wall (was 521a0f33).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 25e15abd).
  ["f7b4851335229ea00e30de02097c5c879f3d8c9e161e46d136bc5e15cc34a45b", "examples/knob-flat.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was d9082ced). RM1.5b: the north arrow's last decimal rounds a half away from zero (was b42af5ea); RM9.299: fridge redrawn (was 8c033f0a). net room stamps and basis note (was 3b69bd99); CV13 (was fee16d24): example source edited (chairs added); CV11-examples (was 238a72ee): example source edited (hob landings added); RM1.5b: a printed negative half rounds away from zero (was b42af5ea)
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 7384ab03).
  ["095cf1d6aca1f24131d75bfce1e116241cff94a12eecff72d26152dc43238b79", "examples/laneway-house.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 0dbd5612). RM9.367: remove duplicate R8000 and φ16000 (was ba10728c); RM9.299: fridge redrawn (was 0241c643). net room stamps and basis note (was 3e491e8b); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 28e95e34); CV11-examples (was 23ba3a27): example source edited (hob landings added)
  // RM9.630: parallel jambs on curved doorways (was fda10428).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 70de1eb5).
  ["9b6736168b7fdc69fe36786804398980a3722763da144ae71c535be128991ba7", "examples/library.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 4df31cf2). net room stamps and basis note (was a23d06b2); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was f44cf859); RM9.424: the corner of two walls is mitred (was 3855f00c); RM9.460: bbox_outer follows the drawn corner; owner agreed 2026-12-25 (was 9182e7b4)
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 6ed454ed).
  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was 371489cb).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 6ed454ed).
  ["d4d4ee6bd87480fb0819db178188240d47e46ece4cd1466434da0aa55f6b6c5b", "examples/materials.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 7566d97e). net room stamps and basis note (was e949de01)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was ef04dde0).
  ["aed3a2a72b8faff6f48aa245c690fd31d827eacbdfa8e8d4f092f736303a4f63", "examples/museum-wing.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 0e4549d1). RM1.3c: museum-wings' two main leaves are one doorway (was 1614aa33). net room stamps and basis note (was a4976a49)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 43ffefca).
  ["444f6138f2bdead4f7b5fae44fb43ed8cf2fd15d3b5edf27ecbbc9c37096c2bf", "examples/museum-wings.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 65bb8baa). Net stamp precision (was 65bb8baa). net room stamps and basis note (was e6bbbec9); CO.1: the example writes its 5 snapped `against` sizes out (+65 bytes), so only spans and the steps of the written clauses (+10) moved; see the header of test/rectilinear-rooms-byte-identity.test.ts (was 6e9a779e); RM9.45 round 4: half-up net rounding (was f2a44c8a)
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 31db3eae).
  ["fcde2865839cc3ed84eb6ba463104abb4d9fac565aa39bbb7b7d1539609411a9", "examples/museum.arch"],

  // net room stamps and basis note (was e5c34d69)
  ["a9f11702da5dfc12838a7028f21c9913eb691915cc7e12e4a93155f68fc43246", "examples/one-room.arch"],

  // net room stamps and basis note (was 552cb26c); RM-D228, RM9.124 (4) B (was 34550b21): the example declares `paper A4 landscape`
  ["3d44b91a1566f29b54a76cea3e2661add995236ca1f9258b46ee641e2de5ef4a", "examples/parametric.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 1da934fb). RM9.299: fridge redrawn (was 3da3de8b). single rounding of room stamps (was 3da3de8b); net room stamps and basis note (was 0059d1bc); SR7.37 (was 8146a956; tag fill); CV11-examples (was da383ecb): example source edited (hob landings added); RM9.45 round 4: half-up net rounding (was a3c74665)
  // RM9.667: round deducted stamps once (was 06b7448c).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was ed278d61).
  ["45a5f2edbf7246de9dff3a63c48474237ecb6add66236cd29680af5ab777276b", "examples/practice-office.arch"],

  // RM9.299: fridge redrawn (was 63359362). net room stamps and basis note (was 3a427d10); `centreline_at`, see test/byte-identity-baseline.ts; CV11-examples (was 678707d4): example source edited (hob landings added)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 396ec7f7).
  ["cab42eb3951d64d6ebf7bc942df8be702ed1914f2b112621a692d515010ea33f", "examples/relational.arch"],

  // RM9.510: no wall moves; the Scene marks an end that keeps its cap (was 1fc2287e); RM9.299: fridge redrawn (was dda93710). net room stamps and basis note (was 4f6001d0); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was b8e85371); SR7.32 (was 566a19e7); SR.15 (was a00d49a4); `centreline_at`, see test/byte-identity-baseline.ts; CO.1: the example writes its snapped `against` size out (+13 bytes), so only spans and the steps of the written clauses (+2) moved; see the header of test/rectilinear-rooms-byte-identity.test.ts (was facbd0d5); CV13 (was 5cbb6abf): example source edited (chairs added); CV11-examples (was 7812c747): example source edited (hob landings added)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 3c68ab51).
  ["61a856b3fe47a8b580429f6c7a6c416de67f0ca622500c2a5aad5ee96ad7b9ba", "examples/remodel.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 8af64c44). issued sheet note (was 1b86a233); net room stamps and basis note (was c7943850); SR7.37 (was 8e4e97e3; tag fill)
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 922c836d).
  ["d2d9c5dbdaf7b131ea4de0bf4ca0dc098acb4c782ffe3771c4dab76c64301463", "examples/sheet-notes.arch"],

  // RM9.299: fridge redrawn (was 3a8d08fd). net room stamps and basis note (was 1178add4); CV11-examples (was aadd36ce): example source edited (hob landings added)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 75fcfa2d).
  ["e05ea8eaed2d18dfc289fc9c82b7a3f56d1229cdc96ca7d8e2848a06cd410595", "examples/studio.arch"],

  // RM1.5b: the north arrow's last decimal rounds a half away from zero (was d884d4d1); RM9.299: fridge redrawn (was 6da0368d); Net stamp precision (was a946a02d). single rounding of room stamps (was 6da0368d); net room stamps and basis note (was 1b8ee424); CV08 (was 2177671f): example source edited (sofa turned to face the room); CV11-examples (was 0b3070e3): example source edited (hob landings added); RM1.5b: a printed negative half rounds away from zero (was d884d4d1)
  // RM9.667: round deducted stamps once (was 2106ca32).
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 414f49e2).
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 414f49e2).
  ["1e12f35ac19900a413d70b2726f22e9cc1caf257a86c80df9cb430948d19eebb", "examples/terrace-row.arch"],

  // RM1.5b: a printed negative half rounds away from zero (was f0d7fef0). net room stamps and basis note (was 83cda948)
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 5651f2b2).
  ["5a2cfc1f6ac4681d87731421e29b4ec5b92cb6320ecec820ef56a9e2e8168983", "examples/themed.arch"],

  // RM9.438: example source edited (was c08ca2e8); RM9.299: fridge redrawn (was 65ed1348). net room stamps and basis note (was efffc9a1); H10: +6 ring scan, +0 overlap; CV11-examples (was d3dbf4f8): example source edited (hob landings added)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was c6e1f411).
  ["75e718838917b158e948bd03cce89486c812a94827693cec0d7bf0877c530f55", "examples/tiny-house.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was 2716331f). RM9.299: fridge redrawn (was 92df1215). net room stamps and basis note (was 31f2be6d); SR7.38 (was 391394cb; thickness figure outside its unchained wall); H10: +12 ring scan, +0 overlap; RM1.3a, see test/byte-identity-baseline.ts; RM9.2, see test/byte-identity-baseline.ts; CV13 (was bffa8d8c): example source edited (chairs added); CV08 (was c13d8f51): example source edited (sofa turned to face the room); CV14: example source edited (stairwell void added) (was 318761bc); CV11-examples (was 5d131696): example source edited (hob landings added)
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 98976085).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 98976085).
  ["4da0fe62aa9354a8b79a91303b3dace3d3446b0bd200bdd32cb4fdb9d6ce6cf9", "examples/townhouse.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was 0a527272). net room stamps and basis note (was 1582b227)
  // RM9.651: 65.475 m² rounds to 65.48 in the unpaid zone and adds 0.01 to both totals (was 1897d72e).
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 75872528).
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 75872528).
  ["0d365d64e728b7a6c1b4ef817a235ad696a5b3dc56efa4bef83cc5a76ec59ffe", "examples/transit-hall.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was fde437a0). RM9.516: a default sill is marked `sill_default` (was 19abef79). net room stamps and basis note (was 3fe759c1); SR7.38 (was 6b783a64; thickness figure outside its unchained wall); new example (S2): no rectilinear room; `centreline_at`, see test/byte-identity-baseline.ts; RM1.3a, see test/byte-identity-baseline.ts; RM1.2a, see test/byte-identity-baseline.ts; RM9.2, see test/byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 9be220d7)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 50eab83e).
  ["4a38f0723476229b718b3774c6556c9dad9026d95ca61c33b1cef8bb73c514c5", "examples/turning-stair.arch"],

  // RM9.299: fridge redrawn (was 33088a5f). net room stamps and basis note (was fcaef524); H10: +6 ring scan, +0 overlap; `centreline_at`, see test/byte-identity-baseline.ts; CO.1: the example writes its snapped `against` size out (+13 bytes), so only spans and the steps of the written clauses (+2) moved; see the header of test/rectilinear-rooms-byte-identity.test.ts (was 8f5ccdac); CV13 (was 8b28b25e): example source edited (chairs added); CV11-examples (was 42c35604): example source edited (hob landings added)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was d93d1f61).
  ["7964c025407afea09c9142e16c75d51f19a4afc0bb27095efe2e2a9607079366", "examples/two-bed.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 677320a5). RM9.516: a default sill is marked `sill_default` (was 12ac29ad); RM9.438: example source edited (was 22802132); RM9.299: fridge redrawn (was 10ccdae3). net room stamps and basis note (was 9a1b1c43); H10: +12 ring scan, +0 overlap; RM1.3a, see test/byte-identity-baseline.ts; RM1.2a, see test/byte-identity-baseline.ts; RM9.2, see test/byte-identity-baseline.ts; CV11-examples (was cd9e3706): example source edited (hob landings added)
  ["6821f352e70d1ca95c2efc44eab4ccddb65adc18eaa8103be02b8b87bf2caa19", "examples/two-storey.arch"],
]);
