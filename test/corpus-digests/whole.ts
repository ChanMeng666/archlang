/**
 * Measured digests several byte-identity laws read (card RM9.579), one row to a plan: change a row here and every law
 * that names it follows. A row moves only as `docs/testing.md` § 3 says, its reason in the comment above it
 * ("was" is the digest before). Keep the blank line between two rows: with it, branches that move different
 * plans merge without a conflict.
 *
 * PS4.4: every row whose plan resolves re-measured once for the new totals key (gross internal area); see test/byte-identity-baseline.ts.
 */

import { digestTable } from "../helpers/digest-table.js";

/**
 * `allStoreysDigestWithDiagnostics` (`test/helpers/byte-identity-digest.ts`): every storey's SVG, `describe()`,
 * `lint()` and `compile().diagnostics`. `defaultDigest`, `surfaceDigest`, `analysisMeterDigest` and
 * `analysisMeterSourceDigest` are calls of it, or of its payload.
 */
export const WHOLE = digestTable("WHOLE", [
  // net room stamps and basis note (was 5f69fe78)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 90db6dad).
  ["141915ef0acd3012369093226a2a4b024f95f225fe595b962ada38161b2b2d3c", "examples/accessible.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 8e8dd808). Net stamp precision (was 8e8dd808). net room stamps and basis note (was 0d4ae229); re-measured for PS2.4, see the header of test/import-module-lets.test.ts; PS2.10 dims fixed (byte-identity-baseline.ts); PS2.11e, see the header of test/import-module-lets.test.ts. RM9.45 round 4: half-up net rounding (was b9a763ab); re-measured for PS2.4, see the header of test/while-byte-identity-baseline.ts; PS2.11e, see the header of test/while-byte-identity-baseline.ts. RM9.45 round 4: half-up net rounding (was b9a763ab); RM1.4: benches written 1200x500. RM9.45 round 4: half-up net rounding (was b9a763ab)
  // RM9.630: parallel jambs on curved doorways (was 1f53f81d).
  ["4a52804fc4f611667c91c485ac87830ef19bdf1d6f02f06345b303bc01e4cab8", "examples/aquarium.arch"],

  // net room stamps and basis note (was 07995653)
  ["d337c30863b6fa49153709bd8040af20ae9c909454d99f27a3466440d57c505d", "examples/attached.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was c83dd3ae). RM9.299: fridge redrawn (was 53c2ffed). net room stamps and basis note (was 852b984b); PS2.11e, see the header of test/import-module-lets.test.ts; CV13 (was 074d5531): example source edited (chairs added); CV11-examples (was 0dd331e2): example source edited (hob landings added); PS2.11e, see the header of test/while-byte-identity-baseline.ts
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was fa29c7c9).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was fa29c7c9).
  ["bc0d0cdadfd89102d58fdebca31d3a82b7b643252a117c7ca4879ed8aa862bb6", "examples/bungalow.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 53334306). RM9.510: a free wall end stops on its last point (was 178dfe46); RM9.542: classroom-block's first pupil pan stands 25 mm along its wall (was 99d88f74). net room stamps and basis note (was aea6fc4e); SR7.37 (was 4d558795; tag fill); SR.15 (was cca7c3df); added with the example, re-measured for net area, see the header of test/import-module-lets.test.ts; PS2.11e, see the header of test/import-module-lets.test.ts; added with the example, re-measured for net area, see the header of test/while-byte-identity-baseline.ts; PS2.11e, see the header of test/while-byte-identity-baseline.ts
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 1bfabba0).
  ["2798b3326c420adf5286cda9c4826051f25ab775d3e44595d2589c539ef4e4c3", "examples/classroom-block.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was f1544fcb). single rounding of room stamps (was f1544fcb); net room stamps and basis note (was 2a9eaea4); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 6a8b78ce); RM9.45 round 4: half-up net rounding (was 6b6fb44e)
  // RM9.667: round deducted stamps once (was 0bc5042a).
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 17611092).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 17611092).
  ["86a2ed04329e1b415dee814ffea3c181cf084c522955c17e9f81ff4663465a9d", "examples/clinic.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was c13be8a5). RM9.299: fridge redrawn (was d740f0f9). net room stamps and basis note (was e9cd9492); added with the example, re-measured for net area, see the header of test/import-module-lets.test.ts; #367, see test/byte-identity-baseline.ts; CV11-examples (was d669e11a): example source edited (hob landings added); added with the example, re-measured for net area, see the header of test/while-byte-identity-baseline.ts; #367, see test/byte-identity-baseline.ts; SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was cc77f230); #367, see test/byte-identity-baseline.ts
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 33d37e97).
  ["ae9aff37e0b6d7a48eaee364b8fce375c60bfcef22b99ef5b9beba91dc7a375f", "examples/corner-cafe.arch"],

  // RM9.299: fridge redrawn (was 651f25bc); RM9.299: bunk_bed and crib redrawn (was 0710ea72); net room stamps and basis note (was 50131370); SR7.74h: courtyard-family's patio 500 mm deeper, pergola 2800x2000, fire pit and chairs moved west (was 1bf49ceb); SR7.74a: courtyard-family's garden pieces moved off the overall chain (pergola 3000x2000) (was 78ab9f5f); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was c109a881); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was a9d47a7c); SR7.1 (was 09f3d352; chains stand off the building, not the ground); SR7.37 (was b55fd23f; label mask); new example (RM8.5, the courtyard-family showcase); CV11-examples (was 50c9cc31): example source edited (hob landings added); RM9.613: a door onto a walled-in court is no entrance (was b296d002)
  // RM9.347: courtyard-family bedroom window moved along the wall (was bbd20810).
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 3e5614db).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 3e5614db).
  ["6b71917216003397902fff411f7e83d8ed8087b85b01aa918d59c2c6b0b02838", "examples/courtyard-family.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was b9ef5206). RM9.299: fridge redrawn (was 889ec701); Net stamp precision (was 889ec701). net room stamps and basis note (was 764dd817); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 127d39a3); re-measured for PS2.4, see the header of test/import-module-lets.test.ts; PS2.11e, see the header of test/import-module-lets.test.ts; CV13 (was 0f6dddac): example source edited (chairs added); CV11-examples (was 3ce3c72f): example source edited (hob landings added); RM9.45 round 4: half-up net rounding (was c4e54189); re-measured for PS2.4, see the header of test/while-byte-identity-baseline.ts; PS2.11e, see the header of test/while-byte-identity-baseline.ts
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 9727ed65).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 9727ed65).
  ["0bfaf12958386aada7e1e86c8820d838369e74fe3627703b1a3d1cefa1469dc6", "examples/courtyard-house.arch"],

  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was a6c9de10); RM9.299: vanity redrawn (was 22ab6bd0); PS2.11e, see the header of test/import-module-lets.test.ts; CV11-examples (was cdb42b5c): example source edited (hob landings added); Re-measured 2026-10-20 (PS2.19), `describe()` only: "Utility" reads `utility` (`byte-identity-baseline.ts`).; RM9.299: the bidet redrawn (was 18632c5a). net room stamps and basis note (was 4a8ce457); PS2.11e, see the header of test/while-byte-identity-baseline.ts
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 35fe5e2d).
  ["f365194c6c72ef577163ec81760fdaf4a7d15ed980948a0b1e3fec00f9f7c1da", "examples/furnished-flat.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 18a96064). Net stamp precision (was cd26884b). single rounding of room stamps (was 18a96064); net room stamps and basis note (was f3d86da1); PS2.10 dims fixed (byte-identity-baseline.ts); PS2.11e, see the header of test/import-module-lets.test.ts; PS2.11e, see the header of test/while-byte-identity-baseline.ts; RM1.4: partitions written 200
  // RM9.667: round deducted stamps once (was 8b9b1ff0).
  // RM9.820: overall size rounded to 0.01 mm (was 3e311ec9).
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 3e311ec9).
  ["7bddd19110ecc767340eb6aefe17658c4985f83e5dfb4f105a60d5ac11dccb2d", "examples/gallery-l.arch"],

  // RM9.299: dryer, fridge redrawn (was 0a246a2e); RM9.299: the bicycle redrawn (was b23e8fb4); RM9.133: balcony rail written out on its three free sides, none along the door (was d8193e1c); single rounding of room stamps (was d8193e1c); net room stamps and basis note (was 1314f10e); SR7.74h: garden-house's patio table and umbrella moved 500 mm east and 400 mm north (was f02c8dfe); SR7.74a: garden-house's patio table and umbrella moved off the overall chain (was fcb90ae3); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was e1465884); SR7.73: lounger drawn along its length (was 562281bd); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 1af2b2ca); SR7.2: level 2 draws only a balcony, no ground, so it drops the lot line and its frame (was 25228625); plan fix: lounger moved out of the dims band (SR7.1 review M2) (was 7681bbd2); SR7.1 (was 938af5fd; chains stand off the building, not the ground); SR7.37 (was 9ce80944; label mask); re-measured, see the header of test/while-byte-identity-baseline.ts; RM1.3a, see test/byte-identity-baseline.ts; RM9.2, see test/byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 72528a5f); CV11-examples (was 5b0ec567): example source edited (hob landings added); RM9.45 round 4: half-up net rounding (was 654b6d96); Re-measured because the EXAMPLE changed (backlog D.1, its doubled chairs removed), and again for the legend's ground swatches (backlog D.3, level 1's SVG only): the same row, with the same digest body, as `test/while-byte-identity-baseline.ts`, whose header has the reasons.; RM1.4: four pieces on the grid
  // RM9.667: round deducted stamps once (was d2e64d73).
  // RM9.735: pool fence over lawn (was 055c1596).
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 5314ed0a).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 5314ed0a).
  ["ab460c70facf3dd0ba2977a38a83f05bf36f809499a7e58a17604a07221a7bc9", "examples/garden-house.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was c3ad3303). RM9.438: example source edited (was 30e7c6fd); RM9.299: fridge redrawn (was 0e156cc7). net room stamps and basis note (was 3e3be924); PS2.11e, see the header of test/import-module-lets.test.ts; CV13 (was e0ce8a5f): example source edited (chairs added); CV11-examples (was 2814a292): example source edited (hob landings added); PS2.11e, see the header of test/while-byte-identity-baseline.ts
  ["97ea7cc6b0b27df1837aba7174c327c5dc2c25c126328cc37bc02656daba3034", "examples/garden-loft.arch"],

  // RM9.609: hexagon-pavilion's east and west partitions run into the drum (was 1fdf74a2). RM9.510: a free wall end stops on its last point (was 4e8e51f9); RM9.367: remove duplicate φ6000 (was 5e14cae9). net room stamps and basis note (was 710beb6b); CV13 (was 3078765c): example source edited (chairs added)
  // RM9.630: parallel jambs on curved doorways (was 9bbaecfa).
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 7d5f2ea3).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 7d5f2ea3).
  ["894d973896693c6ef2f8777b50e27de880aad6675280a84362ab0d6b45c6d1f0", "examples/hexagon-pavilion.arch"],

  // RM9.1013: a `sofa_l` is checked by the L it draws (was 130588f9). RM9.621: the wall-thickness figures leave the floor for one line of words (was 96602d89). RM9.299: dishwasher, dryer, fridge redrawn (was bc081e81). net room stamps and basis note (was 90afea4a); SR7.76: the island's hob plate stands a pan landing (HOB_LANDING_MM) from its end (was 84ce07e0); SR7.73: lounger drawn along its length (was 55ff1b97); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 6f3c8e38); SR7.1 (was afc3780b; chains stand off the building, not the ground); SR7.37 (was 9cc9775a; label mask); re-measured, see the header of test/import-module-lets.test.ts; PS2.11e, see the header of test/import-module-lets.test.ts; RM1.3a, see test/byte-identity-baseline.ts; RM9.2, see test/byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 123f2af2); CV11-examples (was 846971b8): example source edited (hob landings added); Re-measured for the facade-probe fix (level 2's `dims auto` chains only), and again because the EXAMPLE changed (backlog D.2, its piano turned and moved): the same row, with the same digest body, as `test/while-byte-identity-baseline.ts`, whose header has the reasons.; re-measured, see the header of test/while-byte-identity-baseline.ts; PS2.11e, see the header of test/while-byte-identity-baseline.ts; RM1.4: 17 values on the grid
  // RM9.936 (RM-D487, was 3779f8e0): hillside-villa's garage is 200 mm short of two bays and says `expect`.
  // RM9.949 (was 6c495a0c): a sliding door is read by its one moving panel, or the example door changed.
  // RM9.820 (was 6c495a0c): overall size rounded to 0.01 mm.
  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was 59752d6b).
  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 96602d89). RM9.299: dishwasher, dryer, fridge redrawn (was bc081e81). net room stamps and basis note (was 90afea4a); SR7.76: the island's hob plate stands a pan landing (HOB_LANDING_MM) from its end (was 84ce07e0); SR7.73: lounger drawn along its length (was 55ff1b97); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 6f3c8e38); SR7.1 (was afc3780b; chains stand off the building, not the ground); SR7.37 (was 9cc9775a; label mask); re-measured, see the header of test/import-module-lets.test.ts; PS2.11e, see the header of test/import-module-lets.test.ts; RM1.3a, see test/byte-identity-baseline.ts; RM9.2, see test/byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 123f2af2); CV11-examples (was 846971b8): example source edited (hob landings added); Re-measured for the facade-probe fix (level 2's `dims auto` chains only), and again because the EXAMPLE changed (backlog D.2, its piano turned and moved): the same row, with the same digest body, as `test/while-byte-identity-baseline.ts`, whose header has the reasons.; re-measured, see the header of test/while-byte-identity-baseline.ts; PS2.11e, see the header of test/while-byte-identity-baseline.ts; RM1.4: 17 values on the grid
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 3779f8e0).
  ["a2019af4e0ed037d235d11db3a4402fb224cabb357ae262152fdf4440f1f8388", "examples/hillside-villa.arch"],

  // net room stamps and basis note (was 5a91a382); CV11-examples (was 3aa7b2d5): example source edited (hob landings added)
  ["949341c0b02b21c01e40ff3974bc5209daeb71fb31802ffd63dec43f74ed9dfa", "examples/imports.arch"],

  // CV11-examples (was a0341285): example source edited (hob landings added)
  ["bd045b4503d79af0349bec0876a4daba760c16995ae7cb24008f4381079c3fa9", "examples/imports.arch (no world)"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 78121ce7). net room stamps and basis note (was 8d632bdf); new example (P4, the knobs example), see the header of test/double-door-byte-identity.test.ts; CV11-examples (was 578ec755): example source edited (hob landings added); new example (P4, the knobs example), see the header of test/import-module-lets.test.ts; new example (P4, the knobs example), see the header of test/while-byte-identity-baseline.ts; new example (P4, the knobs example), see the header of test/open-crossing.test.ts
  // RM9.347: knob-flat bedroom window moved to the right wall (was f640207b).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 739cb658).
  ["bf0fbebfbdf7217f7dc6c17b47625a46c9575fb8febbf39ba9f3c8eec1132ecb", "examples/knob-flat.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was afbaa2dc). RM1.5b: the north arrow's last decimal rounds a half away from zero (was 280a574d); RM9.299: fridge redrawn (was 559e9ffd). net room stamps and basis note (was 967ae840); PS2.11e, see the header of test/import-module-lets.test.ts; CV13 (was 958934b4): example source edited (chairs added); CV11-examples (was 21f4d5bc): example source edited (hob landings added); PS2.11e, see the header of test/while-byte-identity-baseline.ts; RM1.5b: a printed negative half rounds away from zero (was 280a574d)
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 59b9d765).
  ["fb80389fa3ca0bbe57e8779732299121522ea7b27adf85ae5b61777faa336faa", "examples/laneway-house.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was d14896a6). RM9.367: remove duplicate R8000 and φ16000 (was 505c9984); RM9.299: fridge redrawn (was 9814b7cb). net room stamps and basis note (was 1715ba3d); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 88817f60); SR.15 (was acbc3325); PS2.11e, see the header of test/import-module-lets.test.ts; CV11-examples (was aa107b1b): example source edited (hob landings added); PS2.11e, see the header of test/while-byte-identity-baseline.ts
  // RM9.630: parallel jambs on curved doorways (was 7d163f05).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 1a0a1f19).
  ["2031147c6e23d65061e0db585c647f4d8266f94e12dfdf7c9ccb891cf2cd5299", "examples/library.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was f9fc0baa). net room stamps and basis note (was 1c510145); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was b3d62967); RM9.424: the corner of two walls is mitred (was 576019fb); RM9.460: bbox_outer follows the drawn corner; owner agreed 2026-12-25 (was 84ed2b03)
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 2b21b10c).
  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was e7453bc4).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 2b21b10c).
  ["75d959ff7e30ef38786566060d34ab87437654b66665dab71bcc939196ba5b36", "examples/materials.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 4533ff6c). net room stamps and basis note (was add9b13a)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 6c161da4).
  ["10888560b4c3c0ea7a8b708fe3bddaeb3db966c45fbf4ff30196f38f4afc6a1b", "examples/museum-wing.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was c351a53a). RM1.3c: museum-wings' two main leaves are one doorway (was 6ba8e1e8). net room stamps and basis note (was 4acccb8e); re-measured, see the header of test/while-byte-identity-baseline.ts; PS2.11e, see the header of test/while-byte-identity-baseline.ts; PS2.11e, see the header of test/import-module-lets.test.ts
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 37eb6a36).
  ["6fcf1a28db2931056adee70e513ab44596d15d1b7cf0713068d95dc5522581f2", "examples/museum-wings.arch"],

  // RM9.637b (was c6dbf64c). Without imports the wing walls are missing. Both former hall-end edits lost 900 mm of wall.
  ["e07c965d2b7cfe0fab3ad70cf3924e88768eb41d8fb4e19bd7d63ded2eab872e", "examples/museum-wings.arch (no world)"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 65efe54e). Net stamp precision (was 65efe54e). net room stamps and basis note (was bf1d425c); PS2.11e, see the header of test/import-module-lets.test.ts; PS2.74 source edit, see the header of test/import-module-lets.test.ts. RM9.45 round 4: half-up net rounding (was 04de0961); PS2.11e, see the header of test/while-byte-identity-baseline.ts; PS2.74 source edit, see the header of test/while-byte-identity-baseline.ts. RM9.45 round 4: half-up net rounding (was 04de0961)
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 37136f62).
  ["57a4195853f1fb331df0fc169c48591c9721707c868d5d4c612e21354dcf7541", "examples/museum.arch"],

  // net room stamps and basis note (was 8c47e263)
  ["3cb63c1c69dace44f28f1ebe13d7e334743be2234ef787cf2e831a1469cd67a5", "examples/one-room.arch"],

  // net room stamps and basis note (was 8fe64d76); RM-D228, RM9.124 (4) B (was 9d5cc323): the example declares `paper A4 landscape`
  ["1d1e292f3a2a718c845d8ead56c532293645b6ac5fea15506fba3e5ca8fe1cce", "examples/parametric.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 7af5a920). RM9.299: fridge redrawn (was 1d151495). single rounding of room stamps (was 1d151495); net room stamps and basis note (was c6d08be2); SR7.37 (was effc9993; tag fill); SR.15 (was f655cd0d); added with the example, re-measured for net area, see the header of test/import-module-lets.test.ts; PS2.11e, see the header of test/import-module-lets.test.ts; PS2.74 source edit, see the header of test/import-module-lets.test.ts; CV11-examples (was bf127fd8): example source edited (hob landings added); RM9.45 round 4: half-up net rounding (was 9152d151); added with the example, re-measured for net area, see the header of test/while-byte-identity-baseline.ts; PS2.11e, see the header of test/while-byte-identity-baseline.ts; PS2.74 source edit, see the header of test/while-byte-identity-baseline.ts
  // RM9.667: round deducted stamps once (was f93dbef1).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 3f344158).
  ["cb70f515c3c4549702b704d3ec76894b62106f12d93ac0a5a9d0f12ec75f0f50", "examples/practice-office.arch"],

  // RM9.299: fridge redrawn (was 10e13b28). net room stamps and basis note (was 28d82677); re-measured for PS2.4, see the header of test/import-module-lets.test.ts; PS3.6 source rewrite, see test/byte-identity-baseline.ts; PS2.11e, see the header of test/import-module-lets.test.ts; `centreline_at`, see test/byte-identity-baseline.ts; CV11-examples (was d99a898c): example source edited (hob landings added); Re-measured 2026-10-18 (PS0.7, the label classifier emits living; `describe()` only): the same row, with the same digest body, as `test/while-byte-identity-baseline.ts`, whose header has the reasons.; re-measured for PS2.4, see the header of test/while-byte-identity-baseline.ts; PS2.11e, see the header of test/while-byte-identity-baseline.ts
  // RM-D488: `detourRatio` counts from the door's inner wall face (was f6dc9007).
  ["b8af57be866546af249168ad007abd5cf58c98ac93abed95e676b525d139399d", "examples/relational.arch"],

  // RM9.299: fridge redrawn (was 793b3090). net room stamps and basis note (was 42e944e1); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 1f173b82); SR7.32 (was b73fe28b); SR.15 (was 5fd914bb); new example (B3b), see the header of test/import-module-lets.test.ts; `centreline_at`, see test/byte-identity-baseline.ts; CV13 (was f0f4a5aa): example source edited (chairs added); CV11-examples (was b7fc3b7f): example source edited (hob landings added); ADDED with the new example (the issued-sheet statements), then re-measured once when the thickness call-out change met it (drawing only): the same row, with the same digest body, as `test/while-byte-identity-baseline.ts`, whose header has both.; new example (B3b), see the header of test/while-byte-identity-baseline.ts
  // RM-D488: `detourRatio` counts from the door's inner wall face (was c040566d).
  ["b7912b381fdea6d026a5a7ed4acc2da8b73d768f92ad152be4358597135dd062", "examples/remodel.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 4b57206d). issued sheet note (was 27e4713c); net room stamps and basis note (was a269821b); SR7.37 (was 708332c1; tag fill); re-measured, see the header of test/while-byte-identity-baseline.ts
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was f21978f0).
  ["570e568953355b17fd738105273b2bb9a68bd77bb71bf12f149b94d41270ddb2", "examples/sheet-notes.arch"],

  // RM9.299: fridge redrawn (was 596c87df). net room stamps and basis note (was 92e5f9d0); PS2.11e, see the header of test/import-module-lets.test.ts; CV11-examples (was b64f7234): example source edited (hob landings added); PS2.11e, see the header of test/while-byte-identity-baseline.ts
  // RM-D488: `detourRatio` counts from the door's inner wall face (was a9b58bb6).
  ["20b5623d7b2160441d4e052a0175ae2ce373e4f7111a611e9c946467139a8003", "examples/studio.arch"],

  // RM1.5b: the north arrow's last decimal rounds a half away from zero (was 590c3bbd); RM9.299: fridge redrawn (was 84613296); Net stamp precision (was 5d42ac0c). single rounding of room stamps (was 84613296); net room stamps and basis note (was fa5792f3); CV08 (was 6667da00): example source edited (sofa turned to face the room); CV11-examples (was 3e8d6696): example source edited (hob landings added); RM1.5b: a printed negative half rounds away from zero (was 590c3bbd)
  // RM9.667: round deducted stamps once (was bef0c426).
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 41093adf).
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 41093adf).
  ["59c89ce2e9d9d210453eb137d1d9ef98d11bdd81a2d49b61d1c5ea4252d7a77b", "examples/terrace-row.arch"],

  // RM1.5b: a printed negative half rounds away from zero (was b560bb35). net room stamps and basis note (was cd70df9b); PS2.11e, see the header of test/import-module-lets.test.ts; Re-measured 2026-10-18 (PS0.7, the label classifier emits living; `describe()` only): the same row, with the same digest body, as `test/while-byte-identity-baseline.ts`, whose header has the reasons.; PS2.11e, see the header of test/while-byte-identity-baseline.ts
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 37de6948).
  ["7b6933d80a3fc2b228b708d8ca1be74ba87d88d883edaa2de23b54022b2c6133", "examples/themed.arch"],

  // RM9.438: example source edited (was 2007cec1); RM9.299: fridge redrawn (was e3b75eb1). net room stamps and basis note (was 23afd6e9); PS2.11e, see the header of test/import-module-lets.test.ts; CV11-examples (was 7dec52e5): example source edited (hob landings added); PS2.11e, see the header of test/while-byte-identity-baseline.ts
  // RM-D488: `detourRatio` counts from the door's inner wall face (was cf0acbf8).
  ["e097d7e5bcf78c4b211cb904670d69e24446d8aacb0c445482333b05457144a0", "examples/tiny-house.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was ce645eaa). RM9.299: fridge redrawn (was a8048bf0). net room stamps and basis note (was 1de04443); SR7.38 (was 15b7dca5; thickness figure outside its unchained wall); PS2.11e, see the header of test/import-module-lets.test.ts; RM1.3a, see test/byte-identity-baseline.ts; RM9.2, see test/byte-identity-baseline.ts; CV13 (was 3657648f): example source edited (chairs added); CV08 (was 3395a3eb): example source edited (sofa turned to face the room); CV14: example source edited (stairwell void added) (was e51de067); CV11-examples (was 42be4e4d): example source edited (hob landings added); PS2.11e, see the header of test/while-byte-identity-baseline.ts
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 83fd0ddd).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 83fd0ddd).
  ["11825787eee089fe5054e07bf199aac8503c8b8106a489a1ce99a2100d2e212b", "examples/townhouse.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was c806b489). net room stamps and basis note (was 649e39d3); PS2.11e, see the header of test/import-module-lets.test.ts; PS2.11e, see the header of test/while-byte-identity-baseline.ts
  // RM9.651: 65.475 m² rounds to 65.48 in the unpaid zone and adds 0.01 to both totals (was c5712390).
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 001d598d).
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 001d598d).
  ["9d45004139bf3079dae5bd58457b2eba7f1d405abbcf6577d0a30a1cc212f0df", "examples/transit-hall.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 00bd01ae). RM9.516: a default sill is marked `sill_default` (was 96bc8c1a). net room stamps and basis note (was 547f1250); SR7.38 (was 4278a96b; thickness figure outside its unchained wall); new example (S2), see the header of test/double-door-byte-identity.test.ts; `centreline_at`, see test/byte-identity-baseline.ts; RM1.3a, see test/byte-identity-baseline.ts; RM1.2a, see test/byte-identity-baseline.ts; RM9.2, see test/byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 4d2fb9dc); new example (S2), see the header of test/import-module-lets.test.ts; new example (S2), see the header of test/open-crossing.test.ts; new example (S2), see the header of test/while-byte-identity-baseline.ts; RM1.2a, see the header of test/while-byte-identity-baseline.ts
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 391c9b7d).
  ["6821914132835463e3e6decb150345207daa4210fedb0afe7837c1b71c5332f5", "examples/turning-stair.arch"],

  // RM9.299: fridge redrawn (was faa904f4). net room stamps and basis note (was 9c7b7d3e); PS3.6 source rewrite, see test/byte-identity-baseline.ts; PS2.11e, see the header of test/import-module-lets.test.ts; `centreline_at`, see test/byte-identity-baseline.ts; CV13 (was fe871cbb): example source edited (chairs added); CV11-examples (was 6393e032): example source edited (hob landings added); Re-measured 2026-10-18 (PS0.7, the label classifier emits living; `describe()` only): the same row, with the same digest body, as `test/while-byte-identity-baseline.ts`, whose header has the reasons.; PS2.11e, see the header of test/while-byte-identity-baseline.ts; RM1.4: sofa and basin on the grid
  // RM-D488: `detourRatio` counts from the door's inner wall face (was ba94c209).
  ["03a7a5ffca5f4e33d4b6e3550ed4dcb6623e09a66f646ddfa9cdfce8797d9e26", "examples/two-bed.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 02be4d1f). RM9.516: a default sill is marked `sill_default` (was e40b0696); RM9.438: example source edited (was 626ffd42); RM9.299: fridge redrawn (was b021c696). net room stamps and basis note (was 9eb43412); RM1.3a, see test/byte-identity-baseline.ts; RM1.2a, see test/byte-identity-baseline.ts; RM9.2, see test/byte-identity-baseline.ts; CV11-examples (was 92a71843): example source edited (hob landings added); RM1.2a, see the header of test/while-byte-identity-baseline.ts
  ["0f2e2736b21a12a7e0a5f02f4cafd89876115cfd12beecf28e9bdbed26b009a9", "examples/two-storey.arch"],

  // RM9.1047: the library files without an element report W_EMPTY_PLAN, and its sentence, which the rows hash, changed.
  // With the old sentence put back, compile, describe and lint of all 68 examples are byte-identical. They were:
  //   lib/doors.arch  f57eaea084d2e6e62b85b8450ef96675e9f1466bea9aff24e2869f2d6f0c9804
  //   lib/fixtures.arch  57d6c78e2eea8451a9b32a5828f3babb24b0251cc5c3b72675b431be22b3f310
  //   lib/furniture.arch  adf16d60e17d76d76f092f95fb24dab4b7ba5ebaa977ed32bcc3a8eaddc7e05b
  ["383cfa0d9c604533df972d5e990f57b0f82c72f5d5587b4c4339f8d17dd7a1cc", "examples/lib/doors.arch"],

  ["8be6fb382ec2513fe3988923752722c4708cd5e5bc06367fb6a466b0020cd049", "examples/lib/fixtures.arch"],

  ["a63ffbc0091a90dcc16974f6d9ca30fd90610cdbd32e9cf8daaa54ca774ed78a", "examples/lib/furniture.arch"],

  // RM9.516: a default sill is marked `sill_default` (was 86c46b0f); RM9.438: example source edited (was 15eb6948); RM9.299: dishwasher, fridge redrawn (was fa34161f); Net stamp precision (was fa34161f). net room stamps and basis note (was dae2e3af); SR7.1a: `dims auto rooms` replaces the hand dims but the shopfront's; the west overall dim moved to the outer slot (was 21b0447e); SR7.37 (was 615cc422; tag fill and label mask); SR2: new showcase file, measured on this tree; CV11 examples step 2 (hob landings): the stove to the free west end of the oven bank, between two 400 mm counters (was 6b7465f7); RM9.45 round 4: half-up net rounding (was bc9c9712)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was f3deb398).
  ["f8c35fb01ccac146b0b7edc72581c28e9b639df5cf2ec56f1dd5475927fd4e97", "examples/showcase/cafe-bakery.arch"],

  // RM9.516: a default sill is marked `sill_default` (was cb47d9a5); RM9.438: example source edited (was 34ea0345); RM9.299: condenser, dishwasher, fridge redrawn (was 4eed0e3d); RM9.299: vanity redrawn (was 3cb8c464); RM9.299: the bidet redrawn (was ce3110e0); Net stamp precision (was ce3110e0). net room stamps and basis note (was f71e0122); SR7.1a: `dims auto walls`, with the overall dims and the south jamb chain kept by hand; balcony pieces moved south (was 1c8ee8e3); SR7.37 (was c2d865d0; label mask); SR2: new showcase file, measured on this tree; folding_screen footprint was transposed (SR2b review) (was 6875ae3c); CV11 examples step 2 (hob landings): a 400 mm counter between the stove and the oven; the oven and microwave 400 mm along the run (was 23ac1b97); RM9.45 round 4: half-up net rounding (was 91c69802); folding_screen footprint was transposed (SR2b review): `rotate 90` added (was 6875ae3c)
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was d4033d00).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was d4033d00).
  ["b216416739f3e2255081c36f6060aec8f47818e496c87b91dc925de93d6d6fba", "examples/showcase/city-apartment.arch"],

  // RM9.516: a default sill is marked `sill_default` (was c5ad0b54); RM1.3e: the three doors onto the courtyard the house shuts in are no entrances (was 8c0e12f9); RM9.519: a double door is walked by its free leaf, five `circulation` values; its start door changes, and the kitchen route's extra 100 mm is the room's representative cell moving one along (was 95042c99); RM9.438: example source edited (was 330b8458); RM9.299: dishwasher, fridge redrawn (was 008ddfd0); RM9.299: bunk_bed and crib redrawn (was bb73aa8a); RM9.299: the bicycle redrawn (was 310ea148); net room stamps and basis note (was 3ba4f14f); SR7.1a: `dims auto rooms`, with the street-side dims kept by hand; garden pieces moved clear of the chains (was 2dc4b6ac); SR7.37 (was 62335792; label mask); SR2: new showcase file, measured on this tree
  // RM9.630: parallel jambs on curved doorways (was 7e95cdd5).
  // RM9.820: overall size rounded to 0.01 mm (was 052a957a).
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 052a957a).
  ["df3bab25aaa956b60e99e2696cc75ce7f2ae44bdeb80b0137e566d1a5bf1fac7", "examples/showcase/courtyard-home.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was e219ae57). RM9.516: a default sill is marked `sill_default` (was b30109ef); RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 91c3a002). net room stamps and basis note (was 0a602fe6); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was db65ff0c); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 628a5ef4); SR7.73: lounger drawn along its length (was df64c6e5); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 0912d24a); SR7.37 (was 0dbfd664; tag fill and label mask); SR2: new showcase file, measured on this tree; CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was eeb0c4d8)
  // RM9.651: 17.955 m² of terrace rounds to 17.96 and adds 0.01 to the outdoor total (was 7a7a6dea).
  // RM9.755. Start beside the car at the garage entrance. (was 79bea0c53540202db948b288483a5951c420c44c2de62969528a817a869f4259)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 7a0ce0e6).
  ["cdddaca6005e9493c1587fbc0ff639288bf71b46b695c23e632937307790ed9f", "examples/showcase/drafting-sheets.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was c5c7c2b4). RM9.516: a default sill is marked `sill_default` (was 7f28799e); SR2: new showcase file, measured on this tree; RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was cd4f5362). net room stamps and basis note (was 1f4a71b3); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 7f1a20d5); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was bfc43aff); SR7.73: lounger drawn along its length (was 9b01af9b); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was a8561e09); SR7.37 (was 972da9f1; tag fill and label mask); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 5008a9c6)
  // RM9.651: 17.955 m² of terrace rounds to 17.96 and adds 0.01 to the outdoor total (was 8c4342a4).
  // RM9.755. Start beside the car at the garage entrance. (was aa6a47a77c386ddc7945feb1c8b45c20fcb141caadd9e912a2680b8fb658b213)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was ba4a4299).
  [
    "b5c5a21018594bfa6b058a40e4cd18bfb777e5c5e2d356bb1f062b3cb615bdeb",
    "examples/showcase/drafting-sheets.blueprint.arch",
  ],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 5801545b). RM9.516: a default sill is marked `sill_default` (was a29729b7); RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was fce3b93f). net room stamps and basis note (was d916c49f); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 0e0485e4); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 5489b174); SR7.73: lounger drawn along its length (was 5437aee8); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was a4beca2a); SR7.37 (was 14904264; tag fill and label mask); SR2: new showcase file, measured on this tree; CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 5dc7440e)
  // RM9.651: 17.955 m² of terrace rounds to 17.96 and adds 0.01 to the outdoor total (was a0a67eaf).
  // RM9.755. Start beside the car at the garage entrance. (was 163d3ff54936773659b7327b12ab768b10cf336f91379242a401bcb42aec7906)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was aa04c285).
  ["df822cd9039ffefcfec85519d2233ff5783694b5d2c2bf6e68d7aa5e3944d879", "examples/showcase/drafting-sheets.dark.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words, and door tag D09 stands where it does with no figure (was b421ac93). RM9.516: a default sill is marked `sill_default` (was 54e75c6e); RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 6fa2e562); SR2: new showcase file, measured on this tree; Net stamp precision (was 6fa2e562). net room stamps and basis note (was bcb4553f); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 57b5800e); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 2bb6eb0c); SR7.73: lounger drawn along its length (was a5f4d0e3); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 196e86df); SR7.37 (was a6150940; tag fill and label mask); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was d87474ee); RM9.45 round 4: half-up net rounding (was d0715b5b)
  // RM9.651: 17.955 m² of terrace rounds to 17.96 and adds 0.01 to the outdoor total (was e29b0dff).
  // RM9.755. Start beside the car at the garage entrance. (was c7594c0b503027526a4ae601498e2227523e1631178d3eeea6ac2e37930dcf39)
  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was 1bd59003).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 1bd59003).
  [
    "d07e10e1e14d156dc36e00ed20faec88b346dd8fb0574d985b882b4a54bcabf0",
    "examples/showcase/drafting-sheets.materials.arch",
  ],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 514bb1f4). RM9.516: a default sill is marked `sill_default` (was ca8eedb9); RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 4678d85d). net room stamps and basis note (was 37ad37e0); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 8fec2183); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was a654638e); SR7.73: lounger drawn along its length (was ff15286a); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 35af4f7f); SR7.37 (was 6b5cc3a2; tag fill and label mask); SR2: new showcase file, measured on this tree; CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 40a5bfaf)
  // RM9.651: 17.955 m² of terrace rounds to 17.96 and adds 0.01 to the outdoor total (was 17c6ed20).
  // RM9.755. Start beside the car at the garage entrance. (was 8fe4712ce8ad5438402a26a1f633d545d6abc0de74b2d636c3cf7e27abe5b609)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 6086cc2f).
  ["0cd39cd2a1d5a255710f96026037ee41585e5049ae24ebe7aad5c13760f42825", "examples/showcase/drafting-sheets.mono.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 58c3bc7a). RM9.516: a default sill is marked `sill_default` (was df090789); SR2: new showcase file, measured on this tree; RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 16efdcc4). net room stamps and basis note (was e3190045); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 363e17f0); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 77556c4d); SR7.73: lounger drawn along its length (was 4b7fa2ab); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 9ade50cb); SR7.37 (was 77b7a1fb; tag fill and label mask); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was b8f4856f)
  // RM9.651: 17.955 m² of terrace rounds to 17.96 and adds 0.01 to the outdoor total (was dffc6e14).
  // RM9.755. Start beside the car at the garage entrance. (was 3b27f505e1700b0e53ff56399244aed5b5c64432540ffea3d4b9eb2cbbebfe4e)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 94ee937b).
  [
    "b16be7de0d92466954cc6d17ac94e85e429358a5e24f6a1a49a1d281874f2446",
    "examples/showcase/drafting-sheets.presentation.arch",
  ],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 886a0e63). RM9.516: a default sill is marked `sill_default` (was 6be1348e); SR2: new showcase file, measured on this tree; RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 6aba76a8). net room stamps and basis note (was 07ff37d4); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 46155d99); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 8f6c88e8); SR7.73: lounger drawn along its length (was 54c46efe); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 1f4fbb09); SR7.37 (was 07fde798; tag fill and label mask); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 6f75b7ed)
  // RM9.651: 17.955 m² of terrace rounds to 17.96 and adds 0.01 to the outdoor total (was 68929305).
  // RM9.755. Start beside the car at the garage entrance. (was 851372191cea3de5e68d701674e8cc437cce61030a0daa9983d1d96d8d11d424)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 2129aaae).
  [
    "064638a6ec76819dedc2c28fce554b78bce67d70cfba8461fac2bbec2dffd863",
    "examples/showcase/drafting-sheets.rendered.arch",
  ],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was fab7ce4a). RM9.516: a default sill is marked `sill_default` (was 7c4437e9); SR2: new showcase file, measured on this tree; RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was a749d4c0). net room stamps and basis note (was 2db768ab); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was e343573a); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 0cd344e4); SR7.73: lounger drawn along its length (was ec3a4418); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 72136a1e); SR7.37 (was 59bf4eba; tag fill and label mask); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 6ec7c392)
  // RM9.651: 17.955 m² of terrace rounds to 17.96 and adds 0.01 to the outdoor total (was aedf6608).
  // RM9.755. Start beside the car at the garage entrance. (was 855a80b33718f54c953d70658d5079b3d35beed4f3de06a36443286c76cea16a)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 5f1f8493).
  [
    "abba6ae992584bea260d1a8c0a7b04034630b141025576057f522384a7394e08",
    "examples/showcase/drafting-sheets.theme-from.arch",
  ],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 9de93ceb). RM9.516: a default sill is marked `sill_default` (was b87003b5); SR2: new showcase file, measured on this tree; RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was b24128d3). net room stamps and basis note (was aa1655d8); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was eff91b73); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 93251928); SR7.73: lounger drawn along its length (was 94a608bc); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was dba31cd3); SR7.37 (was 54a22336; tag fill and label mask); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 7928cfa9)
  // RM9.651: 17.955 m² of terrace rounds to 17.96 and adds 0.01 to the outdoor total (was 317dc027).
  // RM9.755. Start beside the car at the garage entrance. (was 643b95b1c426cc5187b8252556873a5517f9cd4816e97c8fe61658eb2b5155a0)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was a9d4cce4).
  [
    "79847c326d50aed3d28ea6466c9792c078cfedb37bf0e2a6ff8e30ca748312d6",
    "examples/showcase/drafting-sheets.theme-override.arch",
  ],

  // RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was f78b325e). RM9.516: a default sill is marked `sill_default` (was 7d660985); RM9.299: fridge redrawn (was ae036a3e). net room stamps and basis note (was 4907f8d6); SR7.1a: `dims auto all` replaces the hand dims; two trees smaller and moved clear of the chains (was 8444f5c7); SR2c: new showcase file, measured on this tree; re-measured after review round 1 (quay stair, core doors, balustrade a partition)
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 0a365b81).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 0a365b81).
  ["84382ee4663f24878a8ddde566cfc99297796dd6279e743df7a72df3c7d32cdb", "examples/showcase/ferry-terminal.arch"],

  // net room stamps and basis note (was 848f4163); SR7.38 (was c73f0e2b; thickness figure outside its unchained wall); SR2: new showcase file, measured on this tree
  // RM-D488: `detourRatio` counts from the door's inner wall face (was bbf1c984).
  ["09876eb5d87ffa79f6f33bf5cbb2ede9decd78f41b4ac4f38d835a8d916c0dd4", "examples/showcase/first-room.arch"],

  // RM9.516: a default sill is marked `sill_default` (was f071aba6); RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 835da8c9). net room stamps and basis note (was cc477f1c); SR7.1a: `dims auto rooms`, with the overall dims and the garden jamb chain kept by hand; terrace set, lounger and motorcycle moved (was 66e25b3e); SR7.73: lounger drawn along its length (was 32856312); SR7.37 (was 1b205086; label mask); SR2: new showcase file, measured on this tree; CV11 examples step 2 (hob landings): the fridge-side counter 400 mm (was 600), the stove 200 mm along, a 400 mm counter before an 800 mm sink (was 1000) (was 7161e5ea); writes `slide`: measured at `1e80c1e6b` for test/slide-both-byte-identity.test.ts
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 6daa41ed).
  ["042ae1b2eaf91f527941f64834350da5daf3345248dc8bb546a65fa74ec07f1a", "examples/showcase/garden-cottage.arch"],

  // RM9.299: fridge redrawn (was 8a2d4f86). net room stamps and basis note (was 1907b70b); SR7.74a: garden-courtyard's raised bed and slide moved off the overall chain (slide turned) (was 4877f365); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was 8598636c); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 9a0362f3); SR7.1 (was 2d2ec221; chains stand off the building, not the ground); SR7.37 (was f71aacc2; label mask); CV13 (was 54adc1b8): example source edited (chairs added)
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 5845f0d3).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 5845f0d3).
  ["aa519978f442bc1db93e3818624d4d00498c10048a24b740e9e07c7a2c30122c", "examples/showcase/garden-courtyard.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 067cdd63). RM9.516: a default sill is marked `sill_default` (was 5bcb330a); RM9.299: fridge redrawn (was a334e747). net room stamps and basis note (was 85f34624); SR7.1a: `dims auto all` replaces the hand dims; two west trees smaller and moved clear of the chains (was 16174e47); SR7.37 (was 66eda22a; label mask); SR2: new showcase file, measured on this tree
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 9e90be8c).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 9e90be8c).
  ["ceace779512d0c8592ed354f3ba4fdc8a1c6dfbc40de56eaea7d4e76e98c33f6", "examples/showcase/health-centre.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 50de1864). RM9.516: a default sill is marked `sill_default` (was 4c4b7093); RM9.299: dishwasher, fridge redrawn (was d3cf8af6); RM9.133: balcony rail written out on its three free sides, none along the door (was a84c5015); Net stamp precision (was 6799f296). single rounding of room stamps (was a84c5015); net room stamps and basis note (was 043613a0); SR7.1a: `dims auto all` replaces the hand dims; the balcony's bistro set stands on the outer strip (was 20efc1a2); SR7.37 (was cfb882a2; label mask); SR2: new showcase file, measured on this tree. RM9.45 round 4: half-up net rounding (was f9989af0)
  // RM9.651: the 4.225 m² net floor rounds to 4.23 and the printed rows add to 90.76 (was 47a05aa8).
  // RM9.667: round deducted stamps once (was 4c0cc7f7).
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was d1f56446).
  ["85cd127c8e0a9eae1f33bcebf6a7bdbb3987d86b5d24b8bc5bce1d369e5c9c64", "examples/showcase/kit-of-parts.arch"],

  // SR7.1a: `dims auto all` replaces the hand dims; the balcony's bistro set stands on the outer strip (was 2aabec00)
  [
    "fa24218d2719a00f5c887083c2813f625b31a4e15363201547ad3ef1488fb785",
    "examples/showcase/kit-of-parts.arch (no world)",
  ],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 50de1864). RM9.516: a default sill is marked `sill_default` (was 4c4b7093); RM9.299: dishwasher, fridge redrawn (was d3cf8af6); RM9.133: balcony rail written out on its three free sides, none along the door (was a84c5015); Net stamp precision (was 6799f296). single rounding of room stamps (was a84c5015); net room stamps and basis note (was 043613a0); SR7.1a: `dims auto all` replaces the hand dims; the balcony's bistro set stands on the outer strip (was 20efc1a2); SR7.37 (was cfb882a2; label mask); SR2: new showcase file, measured on this tree. RM9.45 round 4: half-up net rounding (was f9989af0)
  // RM9.651: the 4.225 m² net floor rounds to 4.23 and the printed rows add to 90.76 (was 47a05aa8).
  // RM9.667: round deducted stamps once (was 4c0cc7f7).
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was d1f56446).
  ["85cd127c8e0a9eae1f33bcebf6a7bdbb3987d86b5d24b8bc5bce1d369e5c9c64", "examples/showcase/kit-of-parts.inline.arch"],

  // RM9.1047: the library files without an element report W_EMPTY_PLAN, and its sentence, which the rows hash, changed.
  // With the old sentence put back, compile, describe and lint of all 68 examples are byte-identical. They were:
  //   showcase/lib/bathrooms.arch  3a82849517b2be87feaacf26f839adb6cc2a4ce37dc5ce0f48b50fc5be1b2dab
  //   showcase/lib/furniture-sets.arch  55be5f354a09b0b6515210be793da674401a7937cf007072e502e61516a5e0f6
  //   showcase/lib/kitchens.arch  5e2a982bff2bf07b886814c479afddd7eca4ad23d2b138b0381a55bf12ca9165
  // SR2: new showcase file, measured on this tree
  ["29178618ccc09463bed7539cd69dfeaa780c1296d96ab43f03ea1b76cf9fd5ba", "examples/showcase/lib/bathrooms.arch"],

  // SR2: new showcase file, measured on this tree
  ["c1aafb21d3eb5dd23c2eee1a6f959d7474426a18921eb12005b0fd8878510760", "examples/showcase/lib/furniture-sets.arch"],

  // SR2: new showcase file, measured on this tree
  ["a36b2e8bff77efbea36423497ea0fe12c184bb4020eb9ca6792629731b50fc8d", "examples/showcase/lib/kitchens.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 5b1d2ad0). RM9.516: a default sill is marked `sill_default` (was fea2963c); RM9.299: fridge redrawn (was ab9bf8a5); Net stamp precision (was 68dd8974). single rounding of room stamps (was ab9bf8a5); net room stamps and basis note (was bb81252a); SR7.1a: `dims auto all` replaces the hand dims; section A lengthened; three chairs a reading table; the room label placed (was 33ab4ccb); SR7.2: upper storey drops the lot line and its frame (was 02a33d4c); SR7.37 (was 757767d0; label mask); SR2: new showcase file, measured on this tree. RM9.45 round 4: half-up net rounding (was b8b0bc48)
  // RM9.630: parallel jambs on curved doorways (was 1065abb2).
  // RM9.667: round deducted stamps once (was ca825cbf).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 5ca58b98).
  // RM9.984: the walk from the lending hall to the children's library is held to the 555 mm between the drum and a door jamb, so its widest way is the cafe's and reads 840 (was 940); describe() only (was 5ca58b98).
  ["0e438f4540add827ccd58aa79e543a0695b79fa798e7d1b65dad50a99fca53ef", "examples/showcase/library-pavilion.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 2e17a312). RM9.516: a default sill is marked `sill_default` (was 848a7c7d); RM9.438: example source edited (was bb22ad57); RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was df63aca9). net room stamps and basis note (was a907341f); SR7.1a: `dims auto all` replaces the hand dims (was 77bcc192); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 2021a6aa); SR7.32 (was ef2b5e8a; re-taken in review: the in-line infill drawn its own length); SR7.37 (was 536fdcf6; label mask); SR2: new showcase file, measured on this tree; CV11 examples step 2 (hob landings): a 600 mm fridge and sink (were 700), a 400 mm counter either side of the stove (was 1c774ce9)
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was f7c74932).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was f7c74932).
  ["450e1a3c0d2de624723c5c9132f8618e60acc1816392e7b2052f0445e746851d", "examples/showcase/renovation.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was 8568f6eb). RM9.516: a default sill is marked `sill_default` (was 662f3280); RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 27899b44). net room stamps and basis note (was fa8e1259); SR7.1a review of the dims auto showcase: the car 150 mm west in its drive, off the site line (was 6da9b624); SR7.1a: `dims auto all` replaces the hand dims; sections A and B lengthened; car, gate, two trees and the dining set moved (was 5d158a8d); SR7.76: the island's hob plate stands a pan landing (HOB_LANDING_MM) from its end (was 2b4d62bf); review of #1152: two stools on the hob-free half of the island (were three, one across from the hob); dims comment made exact (was 0e97ba07); SR7.73: lounger drawn along its length; the kitchen cooks on an `island` where a `bar_counter` stood in, its wall hob and hood gone; dims comment corrected (was de50df0b); SR7.2: upper storey drops the lot line and its frame (was d06a82fd); SR7.37 (was 739d0f70; label mask); SR2: new showcase file, measured on this tree
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 29016564).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 29016564).
  ["4154a56754a6dd02fc99d5fa14e5cffcbebff796455101460cc4270d01c55677", "examples/showcase/riverside-house.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was 5f2ba23b). RM9.516: a default sill is marked `sill_default` (was 6d6e8c88); RM1.3e: the garden doors of h2, h3 and h4 open onto fenced-in patios, so are no entrances (was 16d6229c); RM9.299: fridge redrawn (was 6294fee6); RM9.299: the bicycle redrawn (was 70350e50); net room stamps and basis note (was be73bb4f); SR7.1a: `dims auto all` replaces the hand dims; a bicycle 100 mm nearer the street (was 002760cc); SR7.2: upper storey drops the lot line and its frame (was f605e64f); SR7.37 (was c02d25fe; label mask); SR2: new showcase file, measured on this tree; SR7.8 (was 24041f74 on main): example source edited, separate chairs drawn twice round dining_table (W_SEAT_DRAWN_TWICE, SR7.8): the four chairs round each ground-floor dining_table removed; the old source gives 24041f74 with the rule out of LINT_RULES and 105cf44f with it
  // RM9.735: row-house fences over lawns (was a353c9cd).
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 3a50d070).
  ["8244436ffdf37c7ebb3fa4703754be5f84318d47cc860e6987ed4e4bc734e349", "examples/showcase/row-houses.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 39cb26be). RM9.516: a default sill is marked `sill_default` (was d1c4d7eb); RM9.469: rack, two pods, one WC moved off columns (was 2254dad0); RM9.299: dishwasher, fridge redrawn (was fc7069f8). net room stamps and basis note (was 40aac189); SR7.1a: `dims auto all` on A2 landscape (was A3) replaces the hand dims; its W_DRAWING_OVERFLOW is gone (was f1c37768); SR7.1e (was ed9d92cb): the sheet fit now reserves the margin its axis bubbles take past the `dims auto` chains, so `describe().sheet.drawing_fits` is false and `W_DRAWING_OVERFLOW` reports 110 mm down, as much as its A3 page grows (it grew with no warning before); SVG and lint() unchanged; SR7.37 (was fc41587c; label mask); SR2: new showcase file, measured on this tree; SR7.1h (was 9aefcf06): the `W_DRAWING_OVERFLOW` message text reworded (the overrun is what is drawn beyond the building's outer faces; no margin gives way first), still 110 mm down
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was abba1288).
  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was d45475a2).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was abba1288).
  ["63d1299850df4d3ce2ec0ecc2cd0ab8f1e487f2a9425359c69cbb6d90848fc1d", "examples/showcase/studio-office.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was a5707603). net room stamps and basis note (was 32dad3e2)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 653e8396).
  ["9f5f7112ff0c7859e3193a7a912d388af46e5f7719772806066833a36f8fd1c5", "test/fixtures/axes-grid.arch"],

  // new fixture, see the header of test/import-module-lets.test.ts; #367, see test/byte-identity-baseline.ts; new fixture, see the header of test/while-byte-identity-baseline.ts; #367, see test/byte-identity-baseline.ts; net room stamps and basis note (was ce81264e); #367, see test/byte-identity-baseline.ts
  ["1fcb35a67ad17035f6b2f02b2fe4508af217fde6dcc08bc04a9d5bfd69bc94f5", "test/fixtures/chain30.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 8c3c7fa9). RM9.516: a default sill is marked `sill_default` (was 134a5edb). net room stamps and basis note (was b6b2c4f4); SR7.37 (was 8318594d; tag fill)
  [
    "908f921334ef4e94d5c478afa583b9873790088e26addd8b449e1e6a33e5b9ee",
    "test/fixtures/corner-window/corner-window.arch",
  ],

  // RM1.5b: a printed negative half rounds away from zero (was a4a7b007). net room stamps and basis note (was 9f4ad453)
  // RM9.718 (was a480ceb0). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 2854d1fd). W_HABITABLE_NO_WINDOW hint only.
  ["ba6ba8395c5d6110ad979612c8ea5075608e8b4ec166cd49f30b299a05be94b9", "test/fixtures/dense-bays.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was e13a79fe). RM9.299: fridge redrawn (was 25edd3ce); Net stamp precision (was 7691c3fa). single rounding of room stamps (was 25edd3ce); net room stamps and basis note (was 1601b5f0); SR.15 (was 344ce7a8); AL6: a new row; E.18 (was 46d130d3), see test/byte-identity-baseline.ts
  // RM9.667: round deducted stamps once (was 97ec2780).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 36295b10).
  ["0d489090c5b5c268cc58d01a41117fe1b202875107192d31b6490fe6def98f93", "test/fixtures/dense-office.arch"],

  // net room stamps and basis note (was 33a377ed); re-measured for PS2.4, see the header of test/import-module-lets.test.ts; re-measured, see the header of test/while-byte-identity-baseline.ts
  ["4fe9279ce5da8a45169e71793bfb6c14068dafca84e41bed7d95321cb2f6f702", "test/fixtures/diff-a.arch"],

  // net room stamps and basis note (was 1d4aaeba); re-measured, see the header of test/while-byte-identity-baseline.ts
  ["8b352d9814ec1434d329b6d8c5dc1a5882c3bef22180bbca9975c8a44fc049e6", "test/fixtures/diff-b.arch"],

  // net room stamps and basis note (was e5bebcb2)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was bc433924).
  ["14f781baf68892697c834332ac21431ae894bbb1c60651d31b2d0ee1479c1410", "test/fixtures/diff-circ-a.arch"],

  // net room stamps and basis note (was e52a2d0d)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 18c3cf51).
  ["e96387a21fd6d55250070b2191d126cd5c9d8b93c138fe6d0e0e1e0fe8976521", "test/fixtures/diff-circ-b.arch"],

  // RM9.1013: a `sofa_l` is checked by the L it draws (was b42feceb). net room stamps and basis note (was 757e8cea); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 055a1379); SR7.37 (was 179bce35; label mask)
  ["29588e9f7bba1e1b685ab9a873f6827fcb3508794c8e3380f1100e83c6174ae6", "test/fixtures/gaps/gaps.arch"],

  // net room stamps and basis note (was 23d883d8); new fixture (B1), see the header of test/import-module-lets.test.ts; new fixture (B1), see the header of test/while-byte-identity-baseline.ts
  // RM-D488: `detourRatio` counts from the door's inner wall face (was d79c1bbb).
  ["e3a24a534cf147f0ffe8bfd9750cee33f66b252014cee13d5ecbccee13a4071b", "test/fixtures/lock-before.arch"],

  // net room stamps and basis note (was 8a18c466); new fixture (B1), see the header of test/import-module-lets.test.ts; new fixture (B1), see the header of test/while-byte-identity-baseline.ts
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 6470c8ca).
  ["41cbb1a0f8927488b88fb408053bb447e411def0a7b5bbefbfa0e84c775d39b1", "test/fixtures/lock-partition-moved.arch"],

  // net room stamps and basis note (was 5178ac32); new fixture (B1), see the header of test/import-module-lets.test.ts; new fixture (B1), see the header of test/while-byte-identity-baseline.ts
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 4a3b7f0a).
  ["cfec221083a9a6778c263574b575563744b4e9cc4344c9625d40c597249e70a8", "test/fixtures/lock-window-moved.arch"],

  // RM9.551: lint hints name a change that was tried (was 204118fc); RM9.552: door hints offer only what fits (was f934032f). net room stamps and basis note (was 3c4ca1f8); new fixture, see the header of test/import-module-lets.test.ts; PS2.11e, see the header of test/import-module-lets.test.ts; AF9 (was 81ef92c3): `W_DOORWAY_BLOCKED` on d_d gains a maybe-incorrect move to `at 1570` (its position alone) in lint(); SVG, describe() and the diagnostics are unchanged, and with that fix taken out the old digest returns; new fixture, see the header of test/while-byte-identity-baseline.ts; PS2.11e, see the header of test/while-byte-identity-baseline.ts
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 87237fb8).
  ["8724cdcaa8980ae9a29ae3982d21b635f0e53924db571a37f4b84cc3409f8bcd", "test/fixtures/off-path-bypass.arch"],

  // RM9.72's acceptance fixtures (declared roof planes), new files: measured by this digest body on the card's branch, since no earlier `src/` parses their plane clauses. No existing row moved.
  ["7e02a0b4300c5317c2d5c71cc98f2517190ede7692dba9d206997e8b6504f810", "test/fixtures/roof-planes/entry-canopy.arch"],

  ["4bc73e0e392d3bf36fb76d4455a40d9db85197c9af46c30cba60948d29315675", "test/fixtures/roof-planes/gable-room.arch"],

  // RM9.210, taken on the card's branch; no existing row moved; RM9.516: a default sill is marked `sill_default` (was 5fda283e). measured at c53a24b53
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was f4b33de3).
  [
    "69e54c79c8f2869edddd8f0b590d57e7132ff7d988ccded034b5ef022bdce2e7",
    "test/fixtures/roof-planes/measured-living-room.arch",
  ],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 82133815). net room stamps and basis note (was 9ab39419); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 7894657c); re-measured, see the header of test/import-module-lets.test.ts; PS2.29: message text only, same code, same span; re-measured, see the header of test/while-byte-identity-baseline.ts
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 0eaaa008).
  ["b438dd5167f5d6afd973bc9af2718f52b5f977e41a16d60141bc4892264eea1b", "test/fixtures/schedule-sheet.arch"],

  // RM9.516: a default sill is marked `sill_default` (was 2d8efdce). net room stamps and basis note (was 0a55c674); CV-F1 (was f3f86bd0): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  // RM9.718 (was 41c9abd3). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 2afd098e). W_HABITABLE_NO_WINDOW hint only.
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 2afd098e).
  ["8522048cd9deedda3d86e162adb91f3be10c18b60f47ecd54b832b4573251af1", "test/fixtures/section/marks.arch"],

  // net room stamps and basis note (was 13b94a1b)
  ["26c58f07943d2a8c94f9bd245d7d6663d7dbd1f419ceeab4830a2c0fac6fc53c", "test/fixtures/shared-grid/shared-grid.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was f62dd452). RM1.5b: a printed negative half rounds away from zero (was 31fdd59a). net room stamps and basis note (was 560030a5); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 08e703cd); SR7.1+SR7.38 (was 2c4d21fa; chains off the ground; thickness figure outside); SR7.37 (was 897cb42b; tag fill and label mask)
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 84fa82e7).
  ["e861791606c3ccb25bca1a1a4206cb355b96887b3454e000bcb5c9664135fc8c", "test/fixtures/sheet-text/sheet-text.arch"],

  // RM1.5b: a printed negative half rounds away from zero (was 86961eef). net room stamps and basis note (was 336af332)
  // RM9.718 (was 301bede0). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 43e2b68f). W_HABITABLE_NO_WINDOW hint only.
  ["254a7a2d37e6c66fcf948399f27f2d9c2616e2262fc99cdeff5a48f415078d2e", "test/fixtures/slab-clear/levels.arch"],

  // net room stamps and basis note (was 00da85f6)
  // RM9.718 (was 065fe3fd). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 66cdd6ca). W_HABITABLE_NO_WINDOW hint only.
  ["8982748860f1f647e5b59fcbd5460c90bdaf3a71c9bd5315fcee0a6c70baed90", "test/fixtures/slab-clear/single.arch"],

  // net room stamps and basis note (was 13122e9c); new fixture, see the header of test/import-module-lets.test.ts; #367, see test/byte-identity-baseline.ts; new fixture, see the header of test/while-byte-identity-baseline.ts; #367, see test/byte-identity-baseline.ts; SR.15 (was 5104211c); #367, see test/byte-identity-baseline.ts
  // RM-D488: `detourRatio` counts from the door's inner wall face (was e7e9ea55).
  ["700cfec6dc182a412f3e41d81639bbe45aaac43107b0e6cdf17a9f81ee120a7b", "test/fixtures/star30.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 69b622b3). RM1.5b: a printed negative half rounds away from zero; RM9.516: a default sill is marked `sill_default`; RM9.551: lint hints name a change that was tried (was 3302ed71); RM9.438: lint gains W_FURN_CLEARANCE (was 9cf9db2b); RM9.299: fridge redrawn (was 770d2088). net room stamps and basis note (was 8aeccb10); new fixture (PS2.77), see the header of test/import-module-lets.test.ts; RM1.3a, see test/byte-identity-baseline.ts; RM1.2a, see test/byte-identity-baseline.ts; RM1.2a review, see test/byte-identity-baseline.ts; RM9.2, see test/byte-identity-baseline.ts; SR7.1b/SR7.1e (was 68492d11): the fixture now carries 3000 mm eaves, since eaves out to 2000 mm fit once the sheet fit reserves only what the layout places around the drawing; its source and upper storey moved with them, and its `W_DRAWING_OVERFLOW` now quotes 14200×13200 mm against 20025×12150 mm, 1050 mm down, as much as its upper page grows; with main's fixture (1000 mm eaves) put back, this branch gives 99862f75, in which neither storey warns; SR7.1h (was 6de92a33): the `W_DRAWING_OVERFLOW` message text reworded (the overrun is what is drawn beyond the building's outer faces; no margin gives way first); its numbers and every other diagnostic unchanged; CV11 (was 81704863): W_HOB_NO_LANDING registered; new fixture (PS2.77), see the header of test/while-byte-identity-baseline.ts; RM1.2a, see the header of test/while-byte-identity-baseline.ts; RM1.2a review, see the header of test/while-byte-identity-baseline.ts
  ["3662da6e5f8fec0bfd147fc4461579e0b64a7e5ac8d86cdf46d2455e3dd92b5f", "test/fixtures/storeys-eaves-overflow.arch"],

  // RM9.510: a free wall end stops on its last point (was a33e369c); RM1.5b: a printed negative half rounds away from zero (was 5654674b). net room stamps and basis note (was 0cc9b782)
  ["4e983071ba0b7ec836b642b87a8defed3bca9f3886f181eb5a53cc8e3b997c32", "test/fixtures/wall-closure/annex-garage.arch"],

  // RM9.510: a free wall end stops on its last point (was 66754811); net room stamps and basis note (was 4ba3a56b)
  ["cd0f0231c0746124426e53e1bdd50590b0934ac093b2c1a14a9031f6cf937c7b", "test/fixtures/wall-closure/annex-porch.arch"],

  // RM9.510: a free wall end stops on its last point (was af70c2f1); net room stamps and basis note (was 96be1fd8)
  [
    "d611b26efc2c30ddb1b29f34d566a1228714ec3067e2f2bf9e4c06ff79c6dfe8",
    "test/fixtures/wall-closure/not-boundary-wall.arch",
  ],

  // net room stamps and basis note (was fe296e92)
  ["692d41643167f965d0a9a9c755a23e49c12f2565e07a5992c4e0bb6ae686cc90", "test/fixtures/wall-closure/not-fence.arch"],

  // RM9.510: a free wall end stops on its last point (was b70325de); net room stamps and basis note (was 37b6b432)
  [
    "0cc55f12436c1ff413c90f0923b43217741d890eabae5e735a95569b1994d38b",
    "test/fixtures/wall-closure/not-free-standing.arch",
  ],

  // RM9.510: a free wall end stops on its last point (was ca3f8787); net room stamps and basis note (was 1bc3a623)
  [
    "a6ca3f65350da554c676db1168eb7ccaaea7512c06491b34bdec52161c04fb4f",
    "test/fixtures/wall-closure/not-garden-wall.arch",
  ],

  // RM9.510: a free wall end stops on its last point (was 6ffdfe76); RM1.5b: a printed negative half rounds away from zero; RM9.516: a default sill is marked `sill_default` (was 09a267a1). net room stamps and basis note (was 859c140e)
  ["a68ad28c5237efb8759294fb80b87099875d7ac4fe8ef5096216c02a8d06245a", "test/fixtures/wall-closure/not-parapet.arch"],

  // RM9.510: a free wall end stops on its last point (was 8aee8021); RM1.5b: a printed negative half rounds away from zero (was 1e494d56); net room stamps and basis note (was 2c2f8ffe)
  [
    "739d6981a04baaefb1c3170c9beb8772888563bee1204b7508a3cedf46261bd8",
    "test/fixtures/wall-closure/not-roof-terrace.arch",
  ],

  // RM9.510: a free wall end stops on its last point (was 374e2a82); net room stamps and basis note (was ebbd2dcc)
  ["ffa91fb75cd56f030b160cee54a9921b01a06b6bfbde49a30d0517dd85255ac3", "test/fixtures/wall-closure/open-ring.arch"],

  // RM9.516: a default sill is marked `sill_default` (was 3aed9e39). net room stamps and basis note (was 966eed64); SR7.37 (was b9512ce7; tag fill)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was c94fbf76).
  ["b0466ea806bdb5589634f57ce18103d5f3e3935ee2cd33b428de3e521b998a73", "test/fixtures/window-kinds/window-kinds.arch"],

  // re-measured for PS2.4, see the header of test/import-module-lets.test.ts; RM9.2, see test/byte-identity-baseline.ts; was 05693d9e. D27: this plan's stair stands in no wall, so `bounds()` reaching its break line widens the drawing 156 mm. Only the SVG, the Scene and the overlay moved: with the old ones put back the old digest returns.; re-measured for PS2.4, see the header of test/while-byte-identity-baseline.ts
  // RM9.952 (was 21c4b504): `W_BOUNDARY_NO_WALL` first hint only.
  ["ee9c2db28ce470c2c1e2bb56b627f02e0fb8d6b11cb0899eb7e7f5dc9c585a37", "test/fixtures/zones-levels.arch"],

  // net room stamps and basis note (was 392675a2); re-measured for PS2.4, see the header of test/import-module-lets.test.ts; re-measured for PS2.4, see the header of test/while-byte-identity-baseline.ts
  // RM9.952 (was 52d00f96): `W_BOUNDARY_NO_WALL` first hint only.
  // RM9.909 (was b58eb325). W_BOUNDARY_NO_WALL measures to the wall faces.
  ["9cc903ee3d287872891255041eb0e4da1d810170ac1687d1e09965bce5c77355", "test/fixtures/zones-wings.arch"],

  // net room stamps and basis note (was 07995653)
  ["d337c30863b6fa49153709bd8040af20ae9c909454d99f27a3466440d57c505d", "test/recovery-corpus/attached.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was ec668c04). single rounding of room stamps (was ec668c04); net room stamps and basis note (was 1b10115f); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was db090e0b); SR.15 (was 46e1dfe1); PS2.74: the frozen clinic gains W_ACCESSIBLE_WC_SIDE_WALL, see the header of test/import-module-lets.test.ts. RM9.45 round 4: half-up net rounding (was cb8a5f59)
  // RM9.667: round deducted stamps once (was b2f5e59c).
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 6d2b87e3).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 6d2b87e3).
  ["1790847124e0e98f9a7038fd6fa719af2be00fc4bcab1049279fb5ae70b8edeb", "test/recovery-corpus/clinic.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was ab47e6b0). net room stamps and basis note (was cd44f311); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was dd084498); RM9.424: the corner of two walls is mitred (was a87f36ff); RM9.460: bbox_outer follows the drawn corner; owner agreed 2026-12-25 (was 7faad0c0)
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was f85609ba).
  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was 2e432719).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was f85609ba).
  ["b689079f37ea4757eaab0824ee8c857bff1db3b63da2c334b5ba4572403d4fa7", "test/recovery-corpus/materials.arch"],

  // net room stamps and basis note (was 90631722)
  ["d79c84a2c4f12e11aa44d7a8be88a11329d9d5f17bb1175b8eb05b98f874baaf", "test/recovery-corpus/parametric.arch"],

  // RM9.551: lint hints name a change that was tried (was 28b186d2); RM9.438: lint gains W_FURN_CLEARANCE (was 1c832c85); RM9.299: fridge redrawn (was f33d2325). net room stamps and basis note (was 717178d9); PS2.11e, see the header of test/import-module-lets.test.ts; RM9.572: a hob next to a fridge has no landing, so lint gains W_HOB_NO_LANDING and W_HOB_FRIDGE_GAP's hint names the move that clears both (was cf29579b)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 5e572408).
  ["c2d70dfdf6c4b878c5f4557e79f089556983abcf6ea9882cda7deb37caf72f35", "test/recovery-corpus/studio.arch"],

  // RM1.5b: a printed negative half rounds away from zero (was 02ae5307); RM9.299: fridge redrawn (was e675c101); Net stamp precision (was 144ca41c). single rounding of room stamps (was e675c101); net room stamps and basis note (was a6d9d6ac); RM9.6 CV08 (was 776d912f): lint() gains W_SEAT_FACING_WALL x4 (this copy keeps the sofa the example turned); RM9.572: a hob next to a fridge has no landing, so lint gains W_HOB_NO_LANDING and W_HOB_FRIDGE_GAP's hint names the move that clears both (was 2ba32fb8)
  // RM9.667: round deducted stamps once (was 673d162a).
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 2523bd53).
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 2523bd53).
  ["bf493f8ccfe656ab79f38cb702234c0da5009c28317ab22545010cc8c23b99a6", "test/recovery-corpus/terrace-row.arch"],

  // RM1.5b: a printed negative half rounds away from zero; RM9.551: lint hints name a change that was tried (was 15fd06ad). net room stamps and basis note (was 03129395); PS2.11e, see the header of test/import-module-lets.test.ts; Re-measured 2026-10-18 (PS0.7): a copy of `examples/themed.arch`, the same cause and value.
  ["4e6e014353cf19e2868d42f7854fbdc127632d532245656cf77117941b91711e", "test/recovery-corpus/themed.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was dbf62d32). RM9.516: a default sill is marked `sill_default`; RM9.551: lint hints name a change that was tried (was 64704cb6); RM9.438: the suggested shower stands clear of the basin (was 367887b6). net room stamps and basis note (was 8065e049); re-measured for S2 (#362): `W_STAIR_TOO_STEEP`'s hint reworded, nothing else; was 2102a710477b9a23e3eb5a99256840119629b128297515d9603ec459c800ff99; RM1.3a, see test/byte-identity-baseline.ts; RM1.2a review, see test/byte-identity-baseline.ts; RM9.2, see test/byte-identity-baseline.ts; RM9.6 CV14: W_STAIR_NO_VOID reports this plan (was ea270416); CV-F1 (was 98124d8d): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["5038e6316dd2e75e7339af21ff4d3f61a1514a7735931f621ba48aab89b43efb", "test/recovery-corpus/two-storey.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 28ef220e). RM9.516: a default sill is marked `sill_default` (was 472f0eff). single rounding of room stamps (was c3d281ef); net room stamps and basis note (was dfa69983); CV11 (was a0f32331): W_HOB_NO_LANDING registered; CV11 (was eaf13d29): the Kueche hint now says the landed set's check spent the clearance allowance (landing-unverified), not no run here. RM9.45 round 4: half-up net rounding (was e7e473cb); RM9.568: a stair drawn `up` on its last stop is reported, so lint gains W_STAIR_DIR_MISMATCH (was c3d281ef)
  // RM9.667: round deducted stamps once (was 6b1b6ba2).
  // RM9.949 (was 7356d79e): a sliding door is read by its one moving panel, or the example door changed.
  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was 7a1bc04f).
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 7356d79e).
  ["cfc790b59d44b744a73263eef20eb05243bc0f0fbf7dd34a9accc30a5a662d5e", "test/stair-facts-fixtures/haus_winders.arch"],

  ["ffd6838397e46cf3c96b41cb00a4fc55f9d3839b9f962646bb3e41b219b5e799", "inline:datum-and-theme-from-once"],

  // RM1.5b: a printed negative half rounds away from zero (was d205d049). net room stamps and basis note (was a8af51b7)
  // RM9.909 (was 61fa01b7). W_BOUNDARY_NO_WALL measures to end-wall faces.
  ["da25a94f2f5800155d4ec8fcfe8cfe83161abcb6391ae691dd4b376a4added10", "inline:datum-ground-words-as-names"],

  // RM1.5b: a printed negative half rounds away from zero (was 6bb5f5cf). net room stamps and basis note (was 66c3434b)
  ["228066bbc3822382b9a5cb3449650faa0ebc87507d75fae8c943a69cb61afdee", "inline:datum-words-in-storeys"],

  ["70496488c3153bd5982e9be5770077e4b146b760676c63302e9bf01cea4ec705", "inline:every-setting-once"],

  ["94ca7c5a7baff9ee7ce3ade1a6e19a6abbd1bbec566f2ebadac1198da1c699b0", "inline:legacy-polygon"],

  // RM9.510: a free wall end stops on its last point (was d51ca0ac)
  ["e84573a29ff50c829cf73e0d38fcd6387a96d97dad2fa49b884732dbb0ab70db", "inline:retaining-mirrored-component"],

  // RM9.510: a free wall end stops on its last point (was 73a7f535); RM1.5b: a printed negative half rounds away from zero (was f75455e2)
  ["db66d3b762c0f678b30e46c15bebc105806e970e0c016289154edafac766c6d8", "inline:retaining-other-head-clauses"],

  ["743490bde0ac12c2683b5e691e8628f3d6ec4d3df5b019ab8ba6214edbf3fe1c", "inline:retaining-pairwise-walls"],

  // RM9.923 F2, the walk's cells stand in the middle of the plan (was 6932234f).
  ["bd9a528cb83c3a4265ae8ca2db75d66370926fd1a4257809ded7a47491859c5f", "inline:retaining-words-as-names"],

  // net room stamps and basis note (was ed16822e)
  ["e30e92ada691e721016bf3428bb9e613b6ee85486aefc47ce0c43eeb8373f350", "inline:site-and-heights-without-the-forms"],

  ["591559a784a2ca9b99743a1282a7e970931a81b5ea2ec70742da87525f5b384c", "inline:site-datum-level-and-ground"],

  ["9e75af4cd194f7b490ecc719cfe578cc3be3237ee82451cbdda7aa46f1682624", "inline:site-datum-no-street"],

  // RM9.909 (was 44a1da9d). W_BOUNDARY_NO_WALL measures to end-wall faces.
  ["f2c0257c78096b8cb7e80edd56654dddf44590d41fcc6e75ee27028d1f036bd2", "inline:site-datum-words-as-names"],

  // RM9.516: a default sill is marked `sill_default` (was 20a89a29). net room stamps and basis note (was 76952cfe)
  ["02fb42580a3499e5c26752155e81bfb663ce2cadcee401b1c9c3a0e0dd9fff3f", "inline:site-every-field-storeys"],

  // net room stamps and basis note (was 91d8d46e)
  ["8a60d0e831f390d2e2096558de7c7f8ed700c601387d1351920d1f186a76fc38", "inline:site-street-rule-fires"],

  // net room stamps and basis note (was f427f010)
  ["a872a51cdc5be41ab22223161eb509aa09042e89e205073a17153ac6b257aa4c", "inline:site-street-south-turned"],

  // RM9.551: lint hints name a change that was tried (was b76de272); RM9.552: door hints offer only what fits (was 9b28603c). net room stamps and basis note (was 84a24569); PS2.11e, see the header of test/import-module-lets.test.ts
  // RM9.755. The chest leaves only a point route on the grid. (was a7e55e7886860c7dc5fd7138fe0cb19152346c64c9584ac895f73d330ff62e56)
  // RM9.777. The chest leaves 150 mm of the door, which was read as a point, and the warning names it. (was 920eca7d8caa7dc3992e8ac7f4cbd950c1dca0f8cf71cce99590461901ee4eff)
  ["31a4dbbb2e03bbd15c547011e3222d5b75bcc381c698b9976116126c020ac6a0", "eval/faults/blocked-doorway.arch"],

  // RM9.551: lint hints name a change that was tried (was 1ac07baa); RM9.552: door hints offer only what fits (was f6a73b0a). net room stamps and basis note (was a6b4816b); PS2.11e, see the header of test/import-module-lets.test.ts
  // RM9.755. The chest leaves only a point route on the grid. (was 54cdadde679bd4170fc5aef568ab00c204ce4e5990573dbd1df8c7d95d55b6cb)
  // RM9.777. The chest leaves 150 mm of the door, which was read as a point, and the warning names it. (was 22464ccd6fe672c58d7c5c49673c0a3d8cec271c6d0a6d9b80ca4feff73421c6)
  ["e27e0fe7e86f22093a7252083e2d8c568d97ffac003a81f2dcfff4b01d2d92ea", "eval/faults/combined.arch"],

  // net room stamps and basis note (was 20190dd1)
  ["967b43f06cf645f2573a64da0c070f139a3e22b034fc9db8d0317c0c3475b572", "eval/faults/furniture-through-wall.arch"],

  // net room stamps and basis note (was b213f8bb)
  ["e2f0339fd667c0fb4f48ff0ef6106a9ed7f4093d46d2385645f690777cbcafce", "eval/faults/off-wall-door.arch"],

  // net room stamps and basis note (was 43fb1307)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was f9bacff6).
  ["dedc4af1e4fcb64a76ebe07f7578a7a5981ef9f48e6f9f2a99043b2f0e9948db", "eval/faults/off-wall-opening.arch"],

  // net room stamps and basis note (was 49231dd8)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was d7d4661f).
  ["438fdad2d700f89f1295c131d026e024e06283f09ee319ebbb75b4a397933f6f", "eval/faults/off-wall-window.arch"],

  // RM1.5b: a printed negative half rounds away from zero (was b480ecc6); RM9.552: door hints offer only what fits (was 7c298139). net room stamps and basis note (was 03b236fb); PS2.29: message text and the new door-id hint of W_SWING_OBSTRUCTED, same codes, same spans
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 3440cb9b).
  [
    "11d2891d57bf6c13439638b4dd56ce7d69301280a4e7cd2ef0cce045b7b24ab9",
    "eval/fidelity-plans/capped-wet-room.laundered.arch",
  ],

  // single rounding of room stamps (was 7525664f); net room stamps and basis note (was 6846f91e); Net stamp precision (was 25f8d4e2)
  // RM9.667: round deducted stamps once (was 7525664f).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 25f8d4e2).
  [
    "71a6ee8dbff50d65adb318d5d0891d6fb0b72fe5286153d640c3ad7d94ec9811",
    "eval/fidelity-plans/four-bed-cap.laundered.arch",
  ],

  // net room stamps and basis note (was 5c98e61c); #367, see test/byte-identity-baseline.ts; CV-F1 (was 5ccd03f6): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 6e8ae65b).
  [
    "d0625e613b508f846923fd8ef3efe2f155661d40bc3974a6cca3726cb1c932d9",
    "eval/fidelity-plans/min-bedroom-flat.faithful.arch",
  ],

  // Net stamp precision (was caf68eb8). net room stamps and basis note (was b5df0a5a); CV-F1 (was 144db7eb): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns. RM9.45 round 4: half-up net rounding (was 18a797c5)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was caf68eb8).
  [
    "d9af0c6ef2f21392e0955865dab3a6dcc19a063bd85f80bcbbdd6d55c37ed468",
    "eval/fidelity-plans/min-bedroom-flat.laundered.arch",
  ],

  // net room stamps and basis note (was 08052b9b); CV-F1 (was bd25f8cb): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  // RM9.651: the 18.705 m² net area rounds to 18.71 (was c9034338).
  [
    "fa0f08e8ac8487990ba25c5ffef35c5a7140f8ad1a77abf17dc4f5740117c9c3",
    "eval/fidelity-plans/over-programmed-flat.laundered.arch",
  ],

  // Net stamp precision (was f5f8e225). single rounding of room stamps (was fc39790a); net room stamps and basis note (was 5b189415); CV-F1 (was b12281ae): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  // RM9.667: round deducted stamps once (was fc39790a).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was f5f8e225).
  [
    "2659e0bb756febd2d6c44bbfebdc238e1af491401bb0fada881d88ed8ed8df2d",
    "eval/fidelity-plans/two-bed-min-area.faithful.arch",
  ],

  // single rounding of room stamps (was 72254b54); net room stamps and basis note (was 5d728d9e); Net stamp precision (was eee85c23)
  // RM9.667: round deducted stamps once (was 72254b54).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was eee85c23).
  [
    "cd4be7ec0f7b688c4269d5c4ef938a7374a90ec5d55b6b6dd7de6f397a0cc76e",
    "eval/fidelity-plans/two-bed-min-area.laundered.arch",
  ],

  // net room stamps and basis note (was 29e4afbf); CV-F1 (was df29e492): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  // RM-D488: `detourRatio` counts from the door's inner wall face (was c1426b13).
  [
    "ebdbfe293bee9a023edb28b48b49b3c68907f75b8b6124cc18c9433209b7daf9",
    "eval/fidelity-plans/wide-doorways.faithful.arch",
  ],

  // net room stamps and basis note (was 5299e8a6); CV-F1 (was 5e6c84fb): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 3402f681).
  [
    "1b3132af275f56bd8d9a8838003106ac71244c5771c9ba54606aaed482862657",
    "eval/fidelity-plans/wide-doorways.laundered.arch",
  ],

  // net room stamps and basis note (was 8c08093c); CV11 (was d92fb8bf and 3809f585): W_HOB_NO_LANDING registered
  // RM-D488: `detourRatio` counts from the door's inner wall face (was c452bc67).
  ["fa2e4f143b7bf4aa7ba23b4f24f29b591de772ee149f8f8b9406a9d3777b7a85", "eval/goldens/accessible-bath.arch"],

  // RM1.5b: a printed negative half rounds away from zero (was 90fe151e). net room stamps and basis note (was 569cf7c8); CV11 (was d92fb8bf and 3809f585): W_HOB_NO_LANDING registered
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 85b88928).
  ["954e18acd027b3fc5da7be3a3a555c43e191c2a969e72bdcbb88ccdbde0ef476", "eval/goldens/accessible-flat.arch"],

  // net room stamps and basis note (was fcc465ad); PS2.11e, see the header of test/import-module-lets.test.ts
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 0beb00aa).
  ["bdd299e730568069df8aaf8412ea1f75f876c69b77ed1c4ecfea02707db43d9d", "eval/goldens/against-wall-bath.arch"],

  // RM1.5b: a printed negative half rounds away from zero (was d0cdcc64); Net stamp precision (was 1e39bd2b). single rounding of room stamps (was d0cdcc64); net room stamps and basis note (was 3c33e40f); RM9.6 CV13 (was 9be77fd0): W_TABLE_NO_SEAT reports its table (a table in a home's day room with nothing to sit on); with the rule taken out the old digest returns
  // RM9.667: round deducted stamps once (was 862dfa7d).
  ["e48998ae5a65351d54d2d59bf1bfb4d2e96488d3482963d900c4058974701e1e", "eval/goldens/anchor-furniture.arch"],

  // net room stamps and basis note (was 658dd5a6); PS2.11e, see the header of test/import-module-lets.test.ts
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 617ce277).
  ["58fdfbc14ee6fba32f40028ba08a33d4ddf69a5494c2d415c90c083facc51667", "eval/goldens/attach-openings.arch"],

  // net room stamps and basis note (was 6b6a7e99); RM1.4: snapping is now reported (eval golden, not edited: W_GRID_SNAPPED x2) (was 4271ab6f); RM1.4: the W_GRID_SNAPPED span points at the written value (was a85eb29f); steps 465 -> 593, +128 = two DIAGNOSTIC_STEPS; CV11 (was 8c685c18): W_HOB_NO_LANDING registered
  // RM1.4c: W_GRID_SNAPPED marks the window coordinates alone (was 922f681d).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 5407d766).
  ["d7f890148d6443409df662c2c3963447aa97a2f0a1f3b01afb9ef822d4accff7", "eval/goldens/bungalow.arch"],

  // RM9.551: lint hints name a change that was tried (was a7ccfca0). single rounding of room stamps (was 3724a180); net room stamps and basis note (was 478f5aab); PS2.11e, see the header of test/import-module-lets.test.ts; CV-F1 (was 36b588ea): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns. RM9.45 round 4: half-up net rounding (was ff0a845b)
  // RM9.667: round deducted stamps once (was 5d7e60b1).
  ["c4683ffd9b167043af1a6b4cd03ab354a30112f727ab4612210787d5d74a3aed", "eval/goldens/compact-studio.arch"],

  // RM9.551: lint hints name a change that was tried (was c8a9da40). net room stamps and basis note (was 03c83efb); SR.15 (was d9b566a0); PS2.11e, see the header of test/import-module-lets.test.ts; RM1.4: snapping is now reported (eval golden, not edited: W_GRID_SNAPPED x2) (was b84aa455); RM1.4: the W_GRID_SNAPPED span points at the written value (was e036e8fc); steps 284 -> 412, +128 = two DIAGNOSTIC_STEPS; CV-F1 (was 5a5529c3): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  // RM9.651: the 18.705 m² net area rounds to 18.71 (was 1d99d6d0).
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 6e272e05).
  ["fe3e2fffb3efb8ade0fcc52b7bd7277501f6adde1864ebcd932aa215f3871150", "eval/goldens/core-and-shell.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was aa24306a). RM9.551: lint hints name a change that was tried (was fc95c51a). net room stamps and basis note (was 5e37da59); PS2.11e, see the header of test/import-module-lets.test.ts; CV11 (was a26077dd): W_HOB_NO_LANDING registered
  ["5031c02a3418262d9aecf142995c2b71057ab57a2dcdc8c414127b4635d85476", "eval/goldens/dims-auto-cottage.arch"],

  // RM9.551: lint hints name a change that was tried (was dd437cf1); RM9.299: fridge redrawn (was 312847c1); Net stamp precision (was c781142d). single rounding of room stamps (was 312847c1); net room stamps and basis note (was adf155f3); PS2.11e, see the header of test/import-module-lets.test.ts; CV11 (was 34aeb256): W_HOB_NO_LANDING registered
  // RM9.667: round deducted stamps once (was 7a9bb352).
  ["e7459a0f0862aba873f95a49ce9b2bee279998c1795532ce326786f6ad573f3d", "eval/goldens/galley-kitchen.arch"],

  // net room stamps and basis note (was f0b3fd0f); #367, see test/byte-identity-baseline.ts; CV11 (was 432dd9f0): W_HOB_NO_LANDING registered
  // RM9.718 (was a7b3ecdc). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was c047e8f9). W_HABITABLE_NO_WINDOW hint only.
  ["2ee52d380b0bcecb6d63d96fe70f995b3e7295f4203395e102ff01468e62b3a4", "eval/goldens/l-shaped-flat.arch"],

  // net room stamps and basis note (was e7c677f4); CV-F1 (was 1a973564): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns; Re-measured 2026-10-20 for PS2.19 (`describe()` only: "Open Office" reads `office`) and again for PS2.18 (`lint()` only: the kitchenette's daylight warning declines); see the header of test/import-module-lets.test.ts.
  ["f394aabe8b4a39dc550664503f87cb696134bb27f429996408675bfbdb922a70", "eval/goldens/office.arch"],

  // net room stamps and basis note (was 8884aa13); CV11 (was 63b2581c): W_HOB_NO_LANDING registered
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 0f64c0a0).
  ["7373ee4b9ec773def9515dc801e1b95c634f6eb7424133e5c5ed86149b7930fd", "eval/goldens/open-plan-loft.arch"],

  // net room stamps and basis note (was 08e6ae57); #367, see test/byte-identity-baseline.ts; RM1.4: snapping is now reported (eval golden, not edited: W_GRID_SNAPPED x1; steps 439 -> 503, +64 = one DIAGNOSTIC_STEPS) (was 01663fc8); CV-F1 (was 9def9ad2): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 6f0bea0e).
  ["86fd40015558fb5fc6565afa1e6c6242b1ac5a42fe633857fadbd6ef7f31a269", "eval/goldens/reception-suite.arch"],

  // Net stamp precision (was 2b373eee). single rounding of room stamps (was 77457feb); net room stamps and basis note (was 2533aaeb); CV11 (was e4eec5ae): W_HOB_NO_LANDING registered
  // RM9.667: round deducted stamps once (was 77457feb).
  // RM9.718 (was 2b373eee). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was f6041732). W_HABITABLE_NO_WINDOW hint only.
  ["d77272b56b25c3c6d1fcdc7329818a28a1ad82f0fd362ccc8d3dd1129b2ac644", "eval/goldens/relational-studio.arch"],

  // net room stamps and basis note (was d60c4a28)
  ["9d273c352fca9afad0b8187f8f09899c7cd36451199bbd2be27f94ba01ba7f0e", "eval/goldens/scripting-units.arch"],

  // Net stamp precision (was 3ac49247). single rounding of room stamps (was 0d6cb81a); net room stamps and basis note (was 2760820b)
  // RM9.667: round deducted stamps once (was 0d6cb81a).
  // RM9.718 (was 3ac49247). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 129ebbc1). W_HABITABLE_NO_WINDOW hint only.
  ["7dcaac581def1340d4d316ec2a4132524a61220049e652ce153da2b7db699856", "eval/goldens/sized-bedrooms.arch"],

  // RM9.299: fridge redrawn (was b9aec50d); Net stamp precision (was 9a3a5caa). single rounding of room stamps (was b9aec50d); net room stamps and basis note (was 2511975d); PS2.11e, see the header of test/import-module-lets.test.ts; RM9.572: a hob next to a fridge has no landing, so lint gains W_HOB_NO_LANDING and W_HOB_FRIDGE_GAP's hint names the move that clears both (was 701f4a73)
  // RM9.667: round deducted stamps once (was eaac3d54).
  // RM9.718 (was b9aa4554). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was e863cf8e). W_HABITABLE_NO_WINDOW hint only.
  ["f425f300f2de985c3b8ba62d05961ac07c0895d93f73b5c92a4cfa4bb0502f9e", "eval/goldens/sized-kitchen-flat.arch"],

  // RM9.299: fridge redrawn (was 23e512a1). net room stamps and basis note (was 91dc14b9); RM1.4: snapping is now reported (eval golden, not edited: W_GRID_SNAPPED x1; steps 325 -> 389, +64 = one DIAGNOSTIC_STEPS) (was d129cf5e); CV-F1 (was 8991b392): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["387742a2399f2bd52a51874546e89ad08d23a2013eb65efc277feb0c03c88503", "eval/goldens/sized-office-mix.arch"],

  // RM9.299: fridge redrawn (was c4a3f22b). net room stamps and basis note (was 8d6896db); PS2.11e, see the header of test/import-module-lets.test.ts; RM9.572: a hob next to a fridge has no landing, so lint gains W_HOB_NO_LANDING and W_HOB_FRIDGE_GAP's hint names the move that clears both (was 6de77e3d)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 57e628bb).
  ["0a5b25638f9b130baf83a701bcf3b9b13e98be066f82aa1b55510c93b9611d11", "eval/goldens/sized-wet-room.arch"],

  // net room stamps and basis note (was de82e3e6); re-measured, see the header of test/import-module-lets.test.ts
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 8c2005bc).
  ["7eac6cec15e81e1488b68c996f092b242793a5fb10db9ed89b69b6859ceb6728", "eval/goldens/strip-attach-clean.arch"],

  // net room stamps and basis note (was 3f4df475)
  ["96e675ed7af30b91846458e7827eea187198ff48c02e318a8571bc1472492088", "eval/goldens/strip-corridor.arch"],

  // RM1.5b: a printed negative half rounds away from zero (was 0c979d3c); RM9.299: fridge redrawn (was 627e3d8e). net room stamps and basis note (was a2bbd5ab); SR.15 (was 03d290c7); PS2.11e, see the header of test/import-module-lets.test.ts; RM9.572: a hob next to a fridge has no landing, so lint gains W_HOB_NO_LANDING and W_HOB_FRIDGE_GAP's hint names the move that clears both (was ab24c116)
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 7f08a6b5).
  ["47f24c9bd9a3daeae86b03611e42647406cbca58dd2600b8301241e31076763c", "eval/goldens/three-bed-2bath.arch"],

  // Net stamp precision (was bd45306e). single rounding of room stamps (was 931439dd); net room stamps and basis note (was c0d88bc6); CV11 (was f080683e): W_HOB_NO_LANDING registered
  // RM9.667: round deducted stamps once (was 931439dd).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was bd45306e).
  ["f86630cb99ee169564f9302f09a12359829d22a20a71a68961ef16bc6b3b34d3", "eval/goldens/two-bath-flat.arch"],

  // net room stamps and basis note (was 2b1b6de5); CV11 (was fdabacbc): W_HOB_NO_LANDING registered
  // RM-D488: `detourRatio` counts from the door's inner wall face (was cd4d436c).
  ["2792d21ab6ca7c76fb83b0a30bed89fe33f64682f227d00a2dad69e056ff84dc", "eval/goldens/two-bed-hall.arch"],

  // net room stamps and basis note (was 38671a09)
  ["a3629e948dfac42e1c4a5599f36b491215f1a0677b1a9339aba43343cac6a7c0", "half-turn dir down, height 2750"],

  // net room stamps and basis note (was 3b55d301)
  ["e23f007a18236d49fe413c4416102611bfd17d23de1cdb520d8ef4d15f65afd0", "half-turn dir down, no height"],

  // net room stamps and basis note (was 500c423c)
  ["04ddced6120a4ae2bb968e547da04d5fc3b0d4ec5234e43a8c8eab9d9d5c1c7c", "half-turn dir up, height 2750"],

  // net room stamps and basis note (was 78b29bb5)
  ["b3de75e7f82a528fd8195a5cd336ecf07a51924948178a0de111cc003eb79fb8", "half-turn dir up, no height"],

  // net room stamps and basis note (was 412ca32d)
  ["c1923c3dc9b912c1a78bd1060c036fb1ffbacdea7aa94d437e2816c33637be02", "in-line dir down, height 2750"],

  // net room stamps and basis note (was 5b375dcd)
  ["fa1a4844e0efcca673055ec5cb910d57c6a39c96395b226220facdac4684e2e0", "in-line dir down, no height"],

  // net room stamps and basis note (was 1f51031d); RM1.2a, see test/byte-identity-baseline.ts; RM1.2a review, see test/byte-identity-baseline.ts
  ["ec364a76c3da11307e61110848413dbe5e12b0bc7d4eb49cc7c841f1717c0cf7", "in-line dir up, height 2750"],

  // net room stamps and basis note (was 1d3110b5)
  ["269840f086a5eb53d6d8438f17543e221495f3ca9d0a8d90199ba8d505c2b599", "in-line dir up, no height"],

  // net room stamps and basis note (was 10682e3d)
  ["aa04d00a9fd0eaa80fc08cb31d13411573d3ceb5a6b507ce0b6020cd30637951", "quarter-turn dir down, height 2750"],

  // net room stamps and basis note (was 2955a883)
  ["1cba089c386a9153e429564de8c95f77f02a1698f2336c639b4c658a651e0a0a", "quarter-turn dir down, no height"],

  // RM9.551: lint hints name a change that was tried (was 1f5f72af). net room stamps and basis note (was f03bc7c4); RM1.2a review, see test/byte-identity-baseline.ts
  ["7804bbd0645fc480c058ae3d70400508bf5e41ec6042d4a18f559c35900dd478", "quarter-turn dir up, height 2750"],

  // net room stamps and basis note (was 575e7d3d)
  ["4f6a20821e86f3e3bedacbe9b9fbe7f39558b65eefb0261cda02686d6053bcc0", "quarter-turn dir up, no height"],

  // net room stamps and basis note (was 0010b137); RM1.2a review, see test/byte-identity-baseline.ts
  ["4f92e648aeea334f63149f5993eff1994007622d41950ce522b5a9f788d28178", "quarter-turn placed mirror x"],

  // RM1.5b: a printed negative half rounds away from zero (was ff0334b3). net room stamps and basis note (was 098ea766); RM1.2a review, see test/byte-identity-baseline.ts
  ["482f039b14e9bc27c3c3f8951be25afb9b5f87235966cef7053a30e6b601801f", "quarter-turn placed rotate 90"],

  // net room stamps and basis note (was 7060bc12)
  ["9849da4088a7ac924d2989c16e6c9a385d682b94cd764c97aa618c61110558e0", "quarter-turn winders 2 dir up"],

  // net room stamps and basis note (was bf9b930f)
  ["f29e101753a061c6ebbd4d4cc3cd5d3e31f71a5238f7cd98a96ee78dd1a54dc2", "quarter-turn winders 3 dir up"],

  // net room stamps and basis note (was 8c5c3956)
  ["2f441c96715e78143e10e085c5e8e8bfb14ea5dd512a2b32d30eeab39d0699d7", "quarter-turn winders 4 dir down"],

  // net room stamps and basis note (was aa6a4038)
  ["3e29f171f45aad6694eb61fe77964f73c21bc505bbb0be1c5ede037da663762d", "quarter-turn winders 4 dir up"],

  // RM9.551: lint hints name a change that was tried (was a929757c). net room stamps and basis note (was 74feebbd)
  ["0e51e33fe218fb360630a8ca55a23cf44ebdfd17e60957e5dde723bf5872a665", "quarter-turn winders 4 dir up, height 3300"],

  // net room stamps and basis note (was 8f1462ad)
  ["587b83156cf67058b90401cb472e8002b48c3711120999d981eeac091c0daed6", "quarter-turn winders 4 placed mirror x"],

  // RM1.5b: a printed negative half rounds away from zero (was 3810150e). net room stamps and basis note (was e513ae9e)
  ["960901cc0b9e25a9d1101e76781d209b16151fbd628d680af055c54f63d0495a", "quarter-turn winders 4 placed rotate 90"],

  // net room stamps and basis note (was a22660a6)
  ["f2920fa9a1193fba271d89eee69ea40a715e3324e9bd6584157674cdfde69544", "quarter-turn winders 6 dir up"],

  // net room stamps and basis note (was 5f83d96b)
  ["ecb242c80ffc97da55ab106a2857a27a66eec7e92562192920b82e32d46339f4", "quarter-turn winders 8 dir up"],

  // RM9.528: what lights a room, stair arrivals and slides that fit (was a8df1048). net room stamps and basis note (was 9eeca3bb); RM9.2, see test/byte-identity-baseline.ts; RM9.6 CV14: W_STAIR_NO_VOID reports this plan (was abf61c08)
  ["eca14b40d32c83595d6fcefc20857fd67e6530cff7133321709af236813c2918", "shaft winders 4, up below and down above"],

  // net room stamps and basis note (was 5c125fe8)
  ["b8e592db2050b759fd1657cea349ca628cff7f79811ade93cb75f453c3f8873c", "short-axis dir down, height 2750"],

  // net room stamps and basis note (was 37b618a7)
  ["262ea9521de5727cc4302e4d3fa3505a758c48d1617788d1cd94b882f59c3e30", "short-axis dir down, no height"],

  // net room stamps and basis note (was 8c319638); RM1.2a, see test/byte-identity-baseline.ts; RM1.2a review, see test/byte-identity-baseline.ts
  ["bf85a39a7bade24d15d8c466638839173207abbb0acff0d06f73c494cc6b10ff", "short-axis dir up, height 2750"],

  // net room stamps and basis note (was 713c5c9e)
  ["2efade350eaad7da85d5bc501ca50ccba4caa5857164205a4f5a3031006f0c1d", "short-axis dir up, no height"],

  // RM9.820: overall size rounded to 0.01 mm (was de5ce4ae).
  ["d4e3fe48d1ee3a30c5e1deda24876b3b0dd3771e1d6512d014da60a99ae314b5", "table:arc-openings-plans#BAY"],

  [
    "99cd4bdf4374d924901c0244458c8bffa6aacc15b6fc97c813bd6e992b933da0",
    "table:arc-openings-plans#STRAIGHT_ROWS[inline:corner-window]",
  ],

  // RM1.5b: a printed negative half rounds away from zero (was 137492fc)
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 40e0587f).
  [
    "405b838b06ec282040890666e5ad8474e4a7cb49551e88e839bcc936eee4d92a",
    "table:arc-openings-plans#STRAIGHT_ROWS[inline:every-window-kind-straight]",
  ],

  // RM8.8d: three openings off their slanted walls' lines now cut them right through (was 473d24ba; with the cut back at the opening's own point it returns); RM9.520: three openings on slanted walls move up to 24 mm onto their lines (was bf6fe941)
  // RM9.820: overall size rounded to 0.01 mm (was a3e10058).
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was a3e10058).
  [
    "de43fe2d23d84b734eea5cc29e189b0383c2be47e1baff7e98dd75731f840b9c",
    "table:arc-openings-plans#STRAIGHT_ROWS[inline:oblique-wall]",
  ],

  // RM9.820: overall size rounded to 0.01 mm (was 7ddbd45b).
  // RM9.923 F2, the walk's cells stand in the middle of the plan (was 7ddbd45b).
  [
    "aa38a17f84805cc2ca5a530f946d2605d970767b75f0d2ace9e2c93a0c9a72d2",
    "table:arc-openings-plans#STRAIGHT_ROWS[inline:straight-runs-of-a-curved-wall]",
  ],

  ["4de8d34bb497a03596031ff657623b0ec2a737dabe330d6cbcbe68824b36b47c", "table:corner-window-plans#ABSOLUTE"],

  ["9bb9b3c1cb2c6e0f93678a623a6315dba2474dd3be6eaf6ab02b328ddc2d89f6", "table:corner-window-plans#CORNER"],

  // RM9.718 (was 23cb4be2). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 5b2b6688). W_HABITABLE_NO_WINDOW hint only.
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 5b2b6688).
  [
    "eb1ed0257d166f086e405d607a2e9612c3a83233aba1dd74675196713432d288",
    "table:corner-window-plans#CORNER_INLINE_ROWS[inline:open-whole-and-narrow]",
  ],

  // RM9.718 (was 2432fad9). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 17f16b45). W_HABITABLE_NO_WINDOW hint only.
  [
    "073dc03e9d8c7b775503f3bf01aba94f4bc26587ea36b0ac015d3a6f9e3c1718",
    "table:corner-window-plans#CORNER_INLINE_ROWS[inline:opening-between]",
  ],

  [
    "6efe9225409ff77e1bc1083bf8e4c9e05f476239ba1dbef27de98edeee070a1d",
    "table:corner-window-plans#CORNER_INLINE_ROWS[inline:the-word-corner]",
  ],

  [
    "00bc4f56683f7fff3490b55a8308724282e27e5d1f08e0f21957c2a50e2a7e4b",
    "table:corner-window-plans#CORNER_INLINE_ROWS[inline:windows-at-the-junction]",
  ],

  // RM9.516: a default sill is marked `sill_default` (was 23b036ad)
  [
    "63fecb73cab2da232f62f9fafc7af1d79a3e8a48d5859be9f00d4e55b889a2ab",
    "table:corner-window-plans#CORNER_INLINE_ROWS[inline:windows-on-edges]",
  ],

  [
    "67e984691883b1b50af9e2482b9bd7629e8f2998ef75f96148c9953e4d34b287",
    "table:corner-window-plans#CORNER_INLINE_ROWS[inline:windows-through-a-frame]",
  ],

  // RM9.718 (was 2a4f7f04). W_HABITABLE_NO_WINDOW hint only. RM9.893 (was 719bed5e): a gap of ~2800 mm, was ~3000.
  // RM9.909 (was b72f5818). W_BOUNDARY_NO_WALL measures to end-wall faces.
  // RM9.905 (was 3f4d5725): W_HABITABLE_NO_WINDOW hint and JSON fix only.
  [
    "b7ae3ef7de64e7289ef9f2f2ad9238b00d404affad954a4e10e76921ac20397c",
    "table:floor-materials-plans#FLOOR_MATERIALS_INLINE_ROWS[inline:floor-old-words-rendered]",
  ],

  // RM1.5b: a printed negative half rounds away from zero (was a325f8f5)
  // RM9.718 (was b1b72b0e). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 3dd3fc72). W_HABITABLE_NO_WINDOW hint only.
  [
    "311c8eb91ed755a533f54e9a9b5a840ee070d595fe657c948b99b809dcb08431",
    "table:floor-materials-plans#FLOOR_MATERIALS_INLINE_ROWS[inline:floor-words-as-names]",
  ],

  [
    "7faef8d7e6177ccc68d667f44eb477543b247b4692c8c85adb2a01b75bbe5a7e",
    "table:floor-materials-plans#FLOOR_MATERIALS_INLINE_ROWS[inline:outdoor-old-kinds-rendered]",
  ],

  // RM9.552: door hints offer only what fits (was cfd8b96d). net room stamps and basis note (was 996428ef); `centreline_at`, see test/byte-identity-baseline.ts; `W_SWING_OBSTRUCTED`'s hints name no `<wall>` on a derived wall (#401 residue): lint text only; PS2.54: `lint()` gains one `W_DOORWAY_BLOCKED`, its dining table 250 mm off a door's face (300 from the wall's centreline, on the old datum's edge); SVG, `describe()` and diagnostics unchanged. PS2.69: `lint()` gains one `W_EXIT_APPROACH_BLOCKED`, its sofa 400 mm inside the living room's 900 mm exterior door over 250 mm of it (under the 914 mm clear floor); nothing else moved. SR7.8: `lint()` alone gains `W_SEAT_DRAWN_TWICE` on the chairs pulled up to a 900 x 900 `dining_table`, whose symbol draws its own four (relations: one chair; frames: two in each of the eight instances, sixteen). SVG, `describe()` and diagnostics unchanged; with the rule taken out of `LINT_RULES` the branch gives the old rows again (relations dceaf3d1, frames f3805544).
  // RM9.718 (was 8a6fcfe0). W_HABITABLE_NO_WINDOW hint only.
  // RM9.777. What the furniture leaves of the door is 763 mm, not the 840 mm of its leaf. (was 6882e83b7caebb8be08b97572cbb446c97060bf52e569d0b23f266d816028c3b)
  // RM9.905 (was c2ff7ef3). W_HABITABLE_NO_WINDOW hint only.
  // RM-D488: `detourRatio` counts from the door's inner wall face (was c2ff7ef3).
  [
    "19835e1dfa004776e25d3ebe375afab17d4bf9f17832756ab50dcc129f39115e",
    "table:furniture-relations-plans#FURNITURE_RELATION_PLANS[0][1]",
  ],

  // net room stamps and basis note (was 43c846c8); PS2.29: message text only, same code, same span; SR7.8 (was f3805544), see test/furniture-relations-digests.test.ts
  // RM9.718 (was 4e4a06a1). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 1b2df156). W_HABITABLE_NO_WINDOW hint only.
  [
    "04eda7fd0dda4d12bbd366d061fbe08a147bb36640c735d2de4438e0da989654",
    "table:furniture-relations-plans#FURNITURE_RELATION_PLANS[1][1]",
  ],

  // net room stamps and basis note (was bf2afb0a); seat hint reworded (red team round 1),; `centreline_at`, see test/byte-identity-baseline.ts
  // RM9.718 (was 71e57f41). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 1e2e8cea). W_HABITABLE_NO_WINDOW hint only.
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 1e2e8cea).
  [
    "7d312c451fd1ad6209684cd85e44607061193c5ef90f77bf2f237092664c66db",
    "table:furniture-relations-plans#FURNITURE_RELATION_PLANS[2][1]",
  ],

  // RM9.937 (RM-D487, was 77a135b3): `E_FACING_TRANSPOSED` says "on the wrong side of its footprint".
  [
    "dd169769b5519a1bccd4e1792ff9bf137a679317531e0f58ce69f4bc6fbcd8b1",
    "table:furniture-relations-plans#FURNITURE_RELATION_PLANS[3][1]",
  ],

  [
    "938471d43fda794bcf3cc5dfae15e8be6a3074a7a7c897070155c463e48da632",
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:floor-builtin]",
  ],

  [
    "cd98efbe07fc34530192b23c44d55ff7c60f78b9f28bcc3ef1e047c11f6db997",
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:floor-macro]",
  ],

  // RM1.5b: a printed negative half rounds away from zero (was 34066543)
  // RM9.909 (was 6ab2ec5b). The 900 mm clear opening no longer raises W_BOUNDARY_NO_WALL.
  [
    "4a85c09a3c8d677355fab5b46ca8f2434527e1fa31daacf8c6dc5953d46d5b32",
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:floor-on-the-next-line]",
  ],

  // RM1.5b: a printed negative half rounds away from zero (was 41a56193)
  [
    "8375e3bd882db0586cc0545927c3ebcd65c39e227f195cf6eeb4df8d4dcc8a02",
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:floor-word-as-names]",
  ],

  [
    "407b6237b8aecbb110404d6e69f04b6250cb9dd017f48377dc77843d9f78b8ce",
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:hatch-list]",
  ],

  [
    "61ea7c3b9731afbcfbe13ac4b3cf823912c68e57d79a9c553d402f7dca05a5ee",
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:hidden-near-miss-0]",
  ],

  [
    "6c4989eadc511f032741debf5ae04cdc8465cbc5a0c37ef59c382b18557dcf9f",
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:hidden-near-miss-1]",
  ],

  // RM9.146 (was 30961256): its `E_PARSE.expected` gains `roof_window`, a new statement keyword; taking it back out of every `expected` gives 30961256
  // AF12b (was 817493ff, now 93493935): `expect` can start a plan statement here. Removing it from `E_PARSE.expected` restores the old digest.
  [
    "93493935db4f8e456d22cda6690cbe990e2f128df97a31f2e785e7a4e58bf4e9",
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:hidden-near-miss-2]",
  ],

  [
    "895112e16898fe3b1db7fbeea5c7434992d42d01e340f830518bccd7b5efb153",
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:hidden-near-miss-3]",
  ],

  [
    "f5e7868e4bbbaecc9baef425d816871454c34f0ad2cc63326100f653e51725c9",
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:hidden-near-miss-4]",
  ],

  [
    "03d8f0177594c28e9021b7359f964e7fde1f98d1b42ea179fc5f026671319939",
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:hidden-near-miss-5]",
  ],

  [
    "ca80d76b345552b153459e7fe27162d1b4e45cf38fb04347618124ec3929b325",
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:hidden-on-the-next-line]",
  ],

  [
    "e52d819727d8ab76e059ab5fd544c88a8c58186088c60a3b46d44ebbe80c28fa",
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:hidden-reassigned]",
  ],

  // RM1.5b: a printed negative half rounds away from zero (was 7cebac34)
  [
    "981f4e24f7f425181859de1f43d2adfc3fa149f7f790170ef4b615e8d32df1d3",
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:hidden-word-as-names]",
  ],

  // RM9.1013: a `sofa_l` is checked by the L it draws (was d94f91a6). RM1.5b: a printed negative half rounds away from zero (was 4148c1d6)
  [
    "8d6bd5acbe4c9d7fd1169faff07e2accbad0a2d7e1bbf6c0f8fc697ffc2ddb8e",
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:mirror-macro]",
  ],

  // RM9.1013: a `sofa_l` is checked by the L it draws (was 1ffaebad).
  [
    "03a9ca46bfd81543b7be21df4a2d98050e9e5caa45c1fed6379ce5cf0b77c877",
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:mirror-on-the-next-line]",
  ],

  // RM9.1013: a `sofa_l` is checked by the L it draws (was 56f97dfa).
  [
    "e8f017d97d981915f27c15ca8149141d33badbdea06698dcd3ba2c64fc5e6be9",
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:mirror-place]",
  ],

  // RM1.5b: a printed negative half rounds away from zero (was f4ec3412)
  [
    "3578e860cd8b74ca6fce0ee0908985aeb2dd6d2a13d567335f2f86f1d9a103b7",
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:mirror-word-as-names]",
  ],

  // RM9.718 (was 0cac1acc). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was d7636b5f). W_HABITABLE_NO_WINDOW hint only.
  [
    "7cb247686d45eb811d6d826222ccb4af22d4c56294342227b7ed248c22cd9118",
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:overlap-no-grid]",
  ],

  // RM9.718 (was c78cc292). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 77b99be9). W_HABITABLE_NO_WINDOW hint only.
  [
    "de49915e79e4b7faac0fcd345fedbf973128589325e582fc50a11cdedd51e41f",
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:overlap-past-the-grid]",
  ],

  // RM9.718 (was 2578deef). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 172af106). W_HABITABLE_NO_WINDOW hint only.
  [
    "02bee830bddf2594fda626f325fa4bbacf65470dd8d6bf7e9fdfc10a703e550f",
    "table:helpers/rectilinear-rooms-law#INLINE_ROWS[inline:clauses]",
  ],

  // RM9.718 (was 8e970d70). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 0dc8fd0e). W_HABITABLE_NO_WINDOW hint only.
  [
    "6dcf8695ea14a27b7c387c501e4cb39ac1207d89bae8d25c75f659e061d23d45",
    "table:helpers/rectilinear-rooms-law#INLINE_ROWS[inline:door-beside-excepted-L]",
  ],

  // RM9.552: door hints offer only what fits (was eb8270d5)
  // RM9.718 (was 4b213c7d). W_HABITABLE_NO_WINDOW hint only.
  // RM9.952 (was 19cc1f49): `W_OPENING_OVERLAP` also points at the other opening.
  // RM9.905 (was d77acb32). W_HABITABLE_NO_WINDOW hint only.
  // RM9.949 (was d77acb32): a sliding door is read by its one moving panel, or the example door changed.
  // RM-D488: `detourRatio` counts from the door's inner wall face (was d77acb32).
  [
    "dfa54968286664117e09438d214b6810b5e1ba98608f38e1cee0df9bf65e790f",
    "table:helpers/rectilinear-rooms-law#INLINE_ROWS[inline:door-positions]",
  ],

  // RM9.657 (was 05c53e9a): d5's bare offset gets two checked ends in compile and describe.
  // 1084 -> 1114 steps (+30): 8 for advice, 1 to evaluate 800, 9 to find the host
  // (2 walls + 6 points + 1), then 6 per end to check its junctions (5 segments + 1).
  // Restoring only d5's diagnostic and the step count restores the previous digest.
  [
    "35546fbc5779a9b4c4f6f4ac888afadd9eb2b7a8a74b99f5d96072e191081585",
    "table:helpers/rectilinear-rooms-law#INLINE_ROWS[inline:door-refusals]",
  ],

  // RM9.718 (was 4f919d38). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was a0435fc7). W_HABITABLE_NO_WINDOW hint only.
  [
    "f68b4eecb91e4afe8b9b01816262fa108e70a0a5dd3aa8556e1974d7f741325b",
    "table:helpers/rectilinear-rooms-law#INLINE_ROWS[inline:except-slanted]",
  ],

  // RM-D488: `detourRatio` counts from the door's inner wall face (was 003aa83a).
  [
    "6713af72bbd78852ed1b74d1b34d42c3dbe2f74169bca12fad61e34c4eb9381c",
    "table:helpers/rectilinear-rooms-law#INLINE_ROWS[inline:issue-hybrid]",
  ],

  // RM9.718 (was e824ff96). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was c6572dd0). W_HABITABLE_NO_WINDOW hint only.
  [
    "3d078a7e7a14650765b5379ab5b4d867b83e38f1829262e8d83f67b6c064d62b",
    "table:helpers/rectilinear-rooms-law#INLINE_ROWS[inline:typed-walls]",
  ],

  // RM1.5b: a printed negative half rounds away from zero (was 14258416). net room stamps and basis note (was 021a86ea); CV-F1 (was d98dae7a): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  // RM9.718 (was bffb2568). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 2c785039). W_HABITABLE_NO_WINDOW hint only.
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 2c785039).
  ["b143932212457fc56ca1fc532f85ebb0f60715f12eafef9672800af718d17783", "table:open-crossing-plans#FLUSH[0][1]"],

  // RM1.5b: a printed negative half rounds away from zero (was a820031b). net room stamps and basis note (was a6f1495e); CV-F1 (was 8ffa05c8): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  // RM9.718 (was 3eeb04b4). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 584cfb9d). W_HABITABLE_NO_WINDOW hint only.
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 584cfb9d).
  ["211dc424083e12f4c312d1a98d077d4dd652342cc2e699865bd357fab3551135", "table:open-crossing-plans#FLUSH[10][1]"],

  // RM1.5b: a printed negative half rounds away from zero (was 6896813e). net room stamps and basis note (was 24c51767); CV-F1 (was a4c0f984): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  // RM9.718 (was fef44f61). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was a3c1f86e). W_HABITABLE_NO_WINDOW hint only.
  // RM-D488: `detourRatio` counts from the door's inner wall face (was a3c1f86e).
  ["25458b4393307d79eabeaa0911444a3c61b3bc9e2a43a536bdbfea377df3da8d", "table:open-crossing-plans#FLUSH[1][1]"],

  // RM1.5b: a printed negative half rounds away from zero (was 80e13c24). net room stamps and basis note (was 2a501667); CV-F1 (was 83a6e877): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  // RM9.718 (was 5eed2bbd). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was bc6059f7). W_HABITABLE_NO_WINDOW hint only.
  // RM-D488: `detourRatio` counts from the door's inner wall face (was bc6059f7).
  ["6e74326ead3ae50882b93d020a4bd135803ddeb9f3e5192366d72b5ea8eeafa3", "table:open-crossing-plans#FLUSH[2][1]"],

  // RM1.5b: a printed negative half rounds away from zero (was 988cb740). net room stamps and basis note (was eeedcaa6); CV-F1 (was 01609ebd): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  // RM9.718 (was 35ded6ff). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was b1832b4e). W_HABITABLE_NO_WINDOW hint only.
  // RM-D488: `detourRatio` counts from the door's inner wall face (was b1832b4e).
  ["8df01e427bc77c6c32d8dbf0ceb50bb0a81c79dd344b49607b8b175f23b6d4c8", "table:open-crossing-plans#FLUSH[3][1]"],

  // RM1.5b: a printed negative half rounds away from zero (was 71950ae5). net room stamps and basis note (was c66350f2); CV-F1 (was 1689fbad): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  // RM9.718 (was b03cbb1f). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 07f68eec). W_HABITABLE_NO_WINDOW hint only.
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 07f68eec).
  ["375e4a070191a012162e827bc7c3545e1f437af46c4c4b623bd612f77ad0d256", "table:open-crossing-plans#FLUSH[4][1]"],

  // RM1.5b: a printed negative half rounds away from zero (was 289fe606). net room stamps and basis note (was 38247ede); CV-F1 (was cd44cfff): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  // RM9.718 (was ef024196). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was f9a17b34). W_HABITABLE_NO_WINDOW hint only.
  // RM-D488: `detourRatio` counts from the door's inner wall face (was f9a17b34).
  ["7f4d3b5c8d420540da842ba44240d0ccd733b5a590c330b02f0a1c43718fdf46", "table:open-crossing-plans#FLUSH[5][1]"],

  // RM1.5b: a printed negative half rounds away from zero (was 81ad1ea4). net room stamps and basis note (was cdd40b6e); CV-F1 (was 1fe71128): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  // RM9.718 (was 6c321468). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was a69ca856). W_HABITABLE_NO_WINDOW hint only.
  // RM-D488: `detourRatio` counts from the door's inner wall face (was a69ca856).
  ["870ecf893e91b26d9488a137111165bcce0b87aad2a24cf9284d4e929a28ad4e", "table:open-crossing-plans#FLUSH[6][1]"],

  // RM1.5b: a printed negative half rounds away from zero (was 42c63bf6). net room stamps and basis note (was 0286333c); CV-F1 (was cc034f7e): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  // RM9.718 (was d9333969). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 3e73ad51). W_HABITABLE_NO_WINDOW hint only.
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 3e73ad51).
  ["34063fba76c535b7257f806d81e37eb552fe50b50b43ecced810a74b1da785b3", "table:open-crossing-plans#FLUSH[7][1]"],

  // RM1.5b: a printed negative half rounds away from zero (was 6c9d81ac); RM9.528: what lights a room, stair arrivals and slides that fit (was 16bdace7); net room stamps and basis note (was ebcf80e7)
  // RM9.718 (was 00f3924d). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 682e2b7f). W_HABITABLE_NO_WINDOW hint only.
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 682e2b7f).
  ["7d90e964e036f6e9018f7854e7bb652ef334506392c34c859d7540e403fd3174", "table:open-crossing-plans#FLUSH[8][1]"],

  // RM1.5b: a printed negative half rounds away from zero (was fc21293c). net room stamps and basis note (was 700af7f1); CV-F1 (was 812e65c5): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  // RM9.718 (was bbc9fb26). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 129cce71). W_HABITABLE_NO_WINDOW hint only.
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 129cce71).
  ["50ffef9f70a59eb5efc2a72b7e34ca36de6942f579f6941d26bf288c8ad1da39", "table:open-crossing-plans#FLUSH[9][1]"],

  // RM1.5b: a printed negative half rounds away from zero (was bc56b344)
  // RM9.718 (was 29cce44e). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 81a03bf4). W_HABITABLE_NO_WINDOW hint only.
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 81a03bf4).
  ["653b8ad16c9db93763df9bf59ef54d4e01f5d7f3a71ad70bcf9c81d4f6a7aed9", "table:open-crossing-plans#FOUR_OPEN"],

  // RM9.718 (was 4c6bb011). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was f1a33eea). W_HABITABLE_NO_WINDOW hint only.
  ["ac87306b1e40bdb36aa33d29a9ad168e5ae2c0a04939924101c7fec604e5e82a", "table:open-crossing-plans#FOUR_OPEN_PLACED"],

  // RM1.5b: a printed negative half rounds away from zero (was 0009c3b5)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was ec609e1d).
  ["fd68e07678652ec89e3c9557ed5af9f945f147a2defc656c12d7fd932005af98", "table:open-crossing-plans#NIB.acrossLine"],

  // RM1.5b: a printed negative half rounds away from zero (was 59fb6044). net room stamps and basis note (was a80f92c3)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was a9f6b944).
  [
    "3be75d1de7b7b814a0544bd5c2d0c3d1512ce679bf87244bb5490cc7ba350de4",
    "table:open-crossing-plans#NIB.acrossLineNarrower",
  ],

  // RM1.5b: a printed negative half rounds away from zero (was 0c449518)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 07c9ee2a).
  ["a272886ac69a3203a1e9fc3fc022f10a72b5df03ddcbdb21e6a41f89b979d012", "table:open-crossing-plans#NIB.byPoint"],

  // RM1.5b: a printed negative half rounds away from zero (was 27c2b55b). net room stamps and basis note (was f5a70b89)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was b02693d8).
  ["2b41fa7e6dfcdfd5b65bd8bb173373466dd34c17963493f6fe0590b1a012117c", "table:open-crossing-plans#NIB.byPointNarrower"],

  // still refused, and `W_SWING_ROOM_NOT_ADJACENT` no longer follows the refusal (#401 residue); AF9 (was ac0fea08): the refusal gains a maybe-incorrect move fix, `at 1632.5 from start`; with it taken out the old digest returns
  ["7f10eb9d7f700523b46a683ed2952666a829249373a244f2abe038d2562a1a9f", "table:open-crossing-plans#NIB.closed"],

  // still refused, and `W_SWING_ROOM_NOT_ADJACENT` no longer follows the refusal (#401 residue); AF9 (was 894a64b8): the refusal gains a maybe-incorrect move fix, `at 1632.5 from start`; with it taken out the old digest returns
  ["23f56a8d98643ccd2f4cac2f5cfa1dfa09fb8c84cd8eea177f42ba37cf968293", "table:open-crossing-plans#NIB.narrower"],

  ["93c25ed9069c75bf7edcba9fa81783a792790129e6032c3c5693cbb8f80c11a0", "table:open-crossing-plans#NIB.pastTheEdge"],

  // RM1.5b: a printed negative half rounds away from zero (was 60bd86b5)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was beeff127).
  ["3fe9391544aa76726b592ed2a6f5a8b036813907fcb099c8a11d538e1b6544a0", "table:open-crossing-plans#NIB.whole"],

  // RM1.5b: a printed negative half rounds away from zero (was 60bd86b5)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was beeff127).
  ["3fe9391544aa76726b592ed2a6f5a8b036813907fcb099c8a11d538e1b6544a0", "table:open-crossing-plans#NIB.wholeWritten"],

  // still refused, and `W_SWING_ROOM_NOT_ADJACENT` no longer follows the refusal (#401 residue); AF9 (was 8b652497): the refusal gains a maybe-incorrect move fix, `at 560 from start`; with it taken out the old digest returns
  [
    "69900e8e55bf459092d87ab9200d203e4a8eb5479c0bd03f87f3b24d5d2fd684",
    "table:open-crossing-plans#NIB_HOSTS.stemAtFreeEnd",
  ],

  [
    "37245de2b4c49fc59cb906adcc9fa789756e27f03bf20827026a6af8672df81b",
    "table:open-crossing-plans#NIB_HOSTS.stemAtWall",
  ],

  // RM1.5b: a printed negative half rounds away from zero (was c7ecd874)
  // RM9.718 (was 29aa3449). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 0ed9a246). W_HABITABLE_NO_WINDOW hint only.
  [
    "43f9aa07f23053ba758bb873390300e9ec945cdd53c170d1199413f5cdfb9e18",
    "table:open-crossing-plans#NIB_HOSTS.stemByPoint",
  ],

  // RM1.5b: a printed negative half rounds away from zero (was e4ed167e)
  // RM9.718 (was 6902100b). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 902b6d2f). W_HABITABLE_NO_WINDOW hint only.
  [
    "ce5321ef44a890c606847a5cb911b7bcf20270ba08895213bb933c35414c655f",
    "table:open-crossing-plans#NIB_HOSTS.stemByPointOver",
  ],

  // RM1.5b: a printed negative half rounds away from zero (was 029f7e27)
  // RM9.718 (was 649772d0). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 278a57f8). W_HABITABLE_NO_WINDOW hint only.
  ["9d7cb0d228412ac16b8465e1ab62cb84e892a399d48952f303230cf9829fa258", "table:open-crossing-plans#NIB_HOSTS.stemClear"],

  [
    "b8288503d9379bbec2e0d37c628f4be42b22ec8bbf6df91493db78a435b6c8c1",
    "table:open-crossing-plans#NIB_HOSTS.stemFromFreeEnd",
  ],

  // RM1.5b: a printed negative half rounds away from zero (was e00f44de)
  // RM9.718 (was fca6e87a). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was e9193724). W_HABITABLE_NO_WINDOW hint only.
  // RM-D488: `detourRatio` counts from the door's inner wall face (was e9193724).
  ["3fe1041c6ebc55a75e994e24051746db49a5b0ceb5f4a74c9b06f57261ab0e4b", "table:open-crossing-plans#NIB_HOSTS.under"],

  // still refused, and `W_SWING_ROOM_NOT_ADJACENT` no longer follows the refusal (#401 residue); AF9 (was 67631e9c): the refusal gains a maybe-incorrect move fix, `at 1850 from start`; with it taken out the old digest returns
  [
    "d11c86aac016c9ff1613fc2a243d94e7dcaa42596de926db1987d87941aa2109",
    "table:open-crossing-plans#NIB_HOSTS.underNarrower",
  ],

  ["c44ce562526dca2736f37bfdf6e118e935f648454aac16f6e6307a179c1e69ad", "table:open-crossing-plans#NIB_HOSTS.underOpen"],

  // RM9.718 (was 45c78491). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 4ab44bc5). W_HABITABLE_NO_WINDOW hint only.
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 4ab44bc5).
  ["5976bb87d89e9fe80d7d5fe31f4cfdab03b28761c3a27616537172a830784acc", "table:open-crossing-plans#NIB_PLACED"],

  // RM9.718 (was 3dac9f35). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 9033ebbc). W_HABITABLE_NO_WINDOW hint only.
  ["659c31e3bf398158c7b985bf8efb127f23823edcff4c9ed5c301b9a3ae8ca7bb", "table:open-crossing-plans#THREE_OPEN_PLACED"],

  // RM1.5b: a printed negative half rounds away from zero (was b4146a07). net room stamps and basis note (was c287dad1); CV-F1 (was e89d040b): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  // RM9.718 (was 07f4e9ce). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was c5ff1249). W_HABITABLE_NO_WINDOW hint only.
  ["582fa1a3e545c5dd06d7ca3f8aa0789b395e5b0446720f2146082b8db63e0c65", "table:open-crossing-plans#UNMOVED[0][1]"],

  // RM1.5b: a printed negative half rounds away from zero (was a1572b7c). net room stamps and basis note (was b5dee64b); CV-F1 (was 7bbebfa5): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  // RM9.718 (was 895e3622). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 6fc6600d). W_HABITABLE_NO_WINDOW hint only.
  ["8e217a37c82b17d419ae473c3277b7bfe6f255629cb9b58896dbcbea25d1ceea", "table:open-crossing-plans#UNMOVED[1][1]"],

  // RM1.5b: a printed negative half rounds away from zero (was 04f029b7). net room stamps and basis note (was 0700e992); CV-F1 (was cbfd782f): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  // RM9.718 (was 9192f25e). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 2b9913a0). W_HABITABLE_NO_WINDOW hint only.
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 2b9913a0).
  ["0e4628db6423e4b350fff7e29472c563afc33d8819f5fa51b59cd9a8c7ab5f3b", "table:open-crossing-plans#UNMOVED[2][1]"],

  // RM9.510: a free wall end stops on its last point (was 6c25dec9); RM1.5b: a printed negative half rounds away from zero (was deed2d88). net room stamps and basis note (was 5705e661); CV-F1 (was 45f54c9e): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  // RM9.718 (was 07748b94). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 0cfcf328). W_HABITABLE_NO_WINDOW hint only.
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 0cfcf328).
  ["7b9058752b5fbefa1eab8ea890c9b0f6f6080cef1ccce6c85b97fae4f6412a1e", "table:open-crossing-plans#UNMOVED[3][1]"],

  // RM1.5b: a printed negative half rounds away from zero (was 1522a3c6). net room stamps and basis note (was 13ffcf3d); CV-F1 (was b063a68e): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  // RM9.718 (was 13e05b86). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was d5852cc2). W_HABITABLE_NO_WINDOW hint only.
  // RM-D488: `detourRatio` counts from the door's inner wall face (was d5852cc2).
  ["192e80f1b600d3fb7622ccdfd5ae37fcdc7b3f048e39efe2374b0e5513e0484a", "table:open-crossing-plans#UNMOVED[4][1]"],

  // RM1.5b: a printed negative half rounds away from zero (was c968edb7). net room stamps and basis note (was 61c8f0c1); CV-F1 (was feb4d99b): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  // RM9.718 (was dc8fa7a9). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was f99e1513). W_HABITABLE_NO_WINDOW hint only.
  // RM-D488: `detourRatio` counts from the door's inner wall face (was f99e1513).
  ["67c7da8ac3c1c5331443bd6a1afd52621e49b779ba84175fd62feba4841b6b4e", "table:open-crossing-plans#UNMOVED[5][1]"],

  // RM1.5b: a printed negative half rounds away from zero (was ed94d0de). net room stamps and basis note (was fd9f696d); CV-F1 (was d8516588): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  // RM9.718 (was ac787b2b). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 6adb2f82). W_HABITABLE_NO_WINDOW hint only.
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 6adb2f82).
  ["784a4ed8a2bc806ea2d10186cfaaab9035c3130dd27d13e9a7f24affffcb77db", "table:open-crossing-plans#UNMOVED[6][1]"],

  // RM9.516: a default sill is marked `sill_default` (was aaf83a11). net room stamps and basis note (was d7d72933); `centreline_at`, see test/byte-identity-baseline.ts
  [
    "5a459091d9b8624114c34e6a609219cc8ad6f8eea03a35588ad4e411885b085b",
    "table:openings-between-plans#OPENINGS_BETWEEN_PLANS[0][1]",
  ],

  // net room stamps and basis note (was ed32136b)
  // RM9.718 (was 41c48aa4). W_HABITABLE_NO_WINDOW hint only.
  // RM9.952 (was a6488b2a): `W_OPENING_OVERLAP` also points at the other opening.
  // RM9.905 (was af57f3e7). W_HABITABLE_NO_WINDOW hint only.
  [
    "15e603950cbaaf61950ae9c23fe504f3c065dea2ab56524a5b6ec79ddd7d549d",
    "table:openings-between-plans#OPENINGS_BETWEEN_PLANS[1][1]",
  ],

  // net room stamps and basis note (was d0465c15); PS2.29: message text only, same code, same span; `centreline_at`, see test/byte-identity-baseline.ts; AL3a: SVG only, see test/byte-identity-baseline.ts
  // RM9.718 (was 4ddd41cf). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was f6cb15d7). W_HABITABLE_NO_WINDOW hint only.
  [
    "1726f16e9f5b9f0a3512800d67ba1eb157acec7780deec6da363eb08cef939a0",
    "table:openings-between-plans#OPENINGS_BETWEEN_PLANS[2][1]",
  ],

  // net room stamps and basis note (was ac27ff05); `centreline_at`, see test/byte-identity-baseline.ts
  // RM9.718 (was fc34cc55). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was b839947c). W_HABITABLE_NO_WINDOW hint only.
  // RM-D488: `detourRatio` counts from the door's inner wall face (was b839947c).
  [
    "d3643fb019ce20b508b2d7257e9e88741b42a5969dadda4737646ccee44bac2d",
    "table:openings-between-plans#OPENINGS_BETWEEN_PLANS[3][1]",
  ],

  // RM1.5b: a printed negative half rounds away from zero (was 85cfe718). net room stamps and basis note (was a0ad0823); `centreline_at`, see test/byte-identity-baseline.ts
  // RM9.718 (was e5805a12). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was bcef9cbd). W_HABITABLE_NO_WINDOW hint only.
  // RM-D488: `detourRatio` counts from the door's inner wall face (was bcef9cbd).
  [
    "fb391e33705dcbaa9250f8f32d7bfef2b2f5ec5024a056e0c613c0b5c69a0875",
    "table:openings-between-plans#OPENINGS_BETWEEN_PLANS[4][1]",
  ],

  // AF9 (was 8f8d8a2c): the no-position `E_OPENING_DATUM` gains a placeholder fix, `E_OPENING_NIB` a maybe-incorrect move to `at 650 from start`, and the window's `E_OPENING_NO_SHARED_WALL` a placeholder fix and a hint that no longer offers `between` (which a window cannot take); with those fixes taken out and main's hints put back the old digest returns
  [
    "6c8ac9bf441b747bfc7f34df2b3e60b0f3ff3b56f13115d5dee3a663b9eabb3b",
    "table:openings-between-plans#OPENINGS_BETWEEN_PLANS[5][1]",
  ],

  // net room stamps and basis note (was e8cc696a)
  // RM9.718 (was b3673593). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was b3cac3c2). W_HABITABLE_NO_WINDOW hint only.
  ["809aa2fdf234f09c358aa00c5de905e2cd499026d4f9da904ae0ec57b65a46ba", "table:rectilinear-rooms-plans#COMB_PLAN"],

  // net room stamps and basis note (was 62946cee)
  // RM9.718 (was b229bafb). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 9826c4f3). W_HABITABLE_NO_WINDOW hint only.
  [
    "533fec9cb9a16f4e3bce93f44a200864abdb4aec02ddc034989e9da022ed844f",
    "table:rectilinear-rooms-plans#INTERLOCKED_PLAN",
  ],

  // net room stamps and basis note (was 5f2d0bbf)
  // RM9.718 (was b022b210). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was d2cd529a). W_HABITABLE_NO_WINDOW hint only.
  ["49fcc9011cb419ceb3ef0c1e4f6316ad2fa1f8896e7e7cd9f5b0d8bf2d3a294d", "table:rectilinear-rooms-plans#ISSUE_PLAN"],

  // net room stamps and basis note (was 8cf9a11a)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was c4771741).
  [
    "efe37e0560089d96a9806de9c375c995498a6f6c64091d21cbd0b964a60a4a95",
    "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[10][1]",
  ],

  // net room stamps and basis note (was 70d9682e)
  // RM9.718 (was 66e6d9ce). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was cfe94fd8). W_HABITABLE_NO_WINDOW hint only.
  [
    "e9d2fc8675f1167263e388d094dfbc687b107d652622cb55a018f6e1a1e017bd",
    "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[11][1]",
  ],

  // net room stamps and basis note (was 0f051e46); `centreline_at`, see test/byte-identity-baseline.ts
  // RM9.718 (was 2d926752). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 8569a3c0). W_HABITABLE_NO_WINDOW hint only.
  [
    "3d5600980b3670d61273303a2f10a22baf44fc4cb50a3501bbb089bf507b3aae",
    "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[12][1]",
  ],

  // net room stamps and basis note (was 4fcb697a); `centreline_at`, see test/byte-identity-baseline.ts
  // RM9.718 (was 6b47e528). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 19e90109). W_HABITABLE_NO_WINDOW hint only.
  [
    "5a88512e8495937d3d603effa988c7c4ab74c5d7f2d68116e7522e5daa861cf5",
    "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[13][1]",
  ],

  // net room stamps and basis note (was 7f8fd6e2); `centreline_at`, see test/byte-identity-baseline.ts
  // RM9.718 (was 019ccebb). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 5ae025f2). W_HABITABLE_NO_WINDOW hint only.
  [
    "e3f8310f8f9b48d7a4b0fecb8c89b64abc1ceee7f30ca0b57ea188cb611ded57",
    "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[14][1]",
  ],

  // RM9.551: lint hints name a change that was tried (was 5fd35cfc). net room stamps and basis note (was 39215ac1)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was fe4e9bf7).
  [
    "5a6bdb80800470cf3192d3cf64a9b4c048e44368cc747328b7508fb38bfe7c75",
    "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[15][1]",
  ],

  // net room stamps and basis note (was 8b299f20); RM9.6 CV08 (was 816e177d): lint() gains W_SEAT_FACING_WALL (its sofa, `anchor bottom-left flush` at rotate 0)
  // RM9.718 (was a11a43b6). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 928bc39c). W_HABITABLE_NO_WINDOW hint only.
  [
    "56078cf286275baa9b09b8652db1b7151359fe65ca2e3eea621c25568abb2901",
    "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[16][1]",
  ],

  // net room stamps and basis note (was 46f0683f); `centreline_at`, see test/byte-identity-baseline.ts
  // RM9.718 (was 25f8cf57). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 4d3e115e). W_HABITABLE_NO_WINDOW hint only.
  [
    "009a91f50226df799d2ec57a060155989c3b477c4bdf4c9a63bb9a076452a4ca",
    "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[17][1]",
  ],

  // net room stamps and basis note (was 0e3c48a4)
  // RM9.718 (was d323196b). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 10f2c423). W_HABITABLE_NO_WINDOW hint only.
  [
    "ccb1b716ab7fded77e009bf29c9546173783e3aef1364f7b8b24d9e9c140569b",
    "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[1][1]",
  ],

  // net room stamps and basis note (was 88304076)
  // RM9.718 (was 871ef7c5). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was c15d30d2). W_HABITABLE_NO_WINDOW hint only.
  [
    "4283343ea967bf43182f491fbeb0fee3854c82778a58678d4adc864c7ed42c81",
    "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[2][1]",
  ],

  // net room stamps and basis note (was 797dbf8b)
  // RM9.718 (was b623ece8). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 9fd40172). W_HABITABLE_NO_WINDOW hint only.
  [
    "aa0cc06744524f79b7643a6f65b9fad07419e478d36020078f7d46bffd7decce",
    "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[3][1]",
  ],

  // net room stamps and basis note (was 3a73d893)
  // RM9.718 (was 0584db96). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was f1ac882f). W_HABITABLE_NO_WINDOW hint only.
  [
    "41d6bd1bc2c7c877a1f795b148280e747e68a2b4e04a337da2ac8901ddd39975",
    "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[6][1]",
  ],

  // net room stamps and basis note (was 95511dfd)
  // RM9.718 (was a991e5e3). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 4dfb46a9). W_HABITABLE_NO_WINDOW hint only.
  [
    "c2da16c405d9ace9708a450caa5cbfb99767ba4b80ed3e5a60767453f4aaf3e7",
    "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[7][1]",
  ],

  // net room stamps and basis note (was de0183f0)
  // RM9.718 (was 9fbfaa6b). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 5be7caa1). W_HABITABLE_NO_WINDOW hint only.
  [
    "db9595c00163acd01e38e12664d007c5d361374d8bf0b94ff2b4472b814ad176",
    "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[8][1]",
  ],

  // net room stamps and basis note (was 818566c7)
  // RM9.718 (was 1f96bdf0). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 67b9aaa5). W_HABITABLE_NO_WINDOW hint only.
  [
    "a0366a4357e9a451e37467d5f3c0d7a415154ded47f3475174180d2e877dceaf",
    "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[9][1]",
  ],

  // net room stamps and basis note (was b0e71529); PS2.29: message text only, same code, same span
  // RM9.718 (was f9511d53). W_HABITABLE_NO_WINDOW hint only.
  // RM9.909 (was 70d627e6). W_BOUNDARY_NO_WALL measures to the end faces.
  // RM9.905 (was d7082c66): W_HABITABLE_NO_WINDOW hint and JSON fix only.
  [
    "ea51d0b48934237fc535fe86eaf350a3b5f4ddfa1759cb766cc8f609046dc177",
    "table:segment-select-plans#SEGMENT_SELECT_PLANS[0][1]",
  ],

  // RM9.510: a free wall end stops on its last point (was 95bc7ec5); net room stamps and basis note (was 1f3887ca); H1: lint() gains W_EXTERIOR_RING_OPEN, true of this plan (an L on two of the room's four sides closes nothing); take that one diagnostic out and the digest is the old b084b3a9…; SVG, describe() and compile().diagnostics did not move. PS2.29: message text only, same code, same span
  // RM9.718 (was a7c4f03e). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 1bf17eaa). W_HABITABLE_NO_WINDOW hint only.
  [
    "5d1a79fc125b784a0f4a7df710e7b4bec022e82bc5078a0e67cf22f6347d5eaf",
    "table:segment-select-plans#SEGMENT_SELECT_PLANS[1][1]",
  ],

  // net room stamps and basis note (was 0e9ba98a); PS2.29: message text only, same code, same span
  // RM9.718 (was a71971af). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 661dd461). W_HABITABLE_NO_WINDOW hint only.
  [
    "545e55795a6f83f819b51b73d9d1c1d18d43fbccf70e698f87837f4780b581f8",
    "table:segment-select-plans#SEGMENT_SELECT_PLANS[2][1]",
  ],

  // net room stamps and basis note (was fa90e924); PS2.29: message text only, same code, same span
  [
    "9f94f33a0c92def567773ba6f9457662b40fe8e9b2815c709fe9057a3f8f7ad7",
    "table:segment-select-plans#SEGMENT_SELECT_PLANS[3][1]",
  ],

  // AF7 (RM-D69): only added related notes (was 67352892, AF7_MAIN); A slanted polygon's datum refusal now reads "rectangular or rectilinear": message text only. With the old words put back this plan's payload hashes to the digest before it, 81a19f28.
  [
    "6018d8a035d705bb75fcc144f5aa378b64074eefe2f9c9e11e98389eca14ecee",
    "table:segment-select-plans#SEGMENT_SELECT_PLANS[4][1]",
  ],

  [
    "bdfa0c557e5c3653610eee94b8f9f9c1983a262b0f91b31ea86e1a7f4708e741",
    "table:segment-select-plans#SEGMENT_SELECT_PLANS[5][1]",
  ],

  [
    "095db4b5ee5ada4892e5d2f88e1d125ce3744af166b335f43335cd2c0134624c",
    "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-a-datum-in-a-function]",
  ],

  [
    "10e183379b2156015cb8edf4742c947db6fed2a865207dbb300b649dafb292cc",
    "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-a-datum-too-early]",
  ],

  // RM9.510: a free wall end stops on its last point (was c4f48e50)
  // RM9.715: the page holds the scale bar's label, which its edge cut (was c7f3aed5)
  [
    "394c50638787e405b3c0325db695c898986462f7a0e5aaacea8fa0a721bc48c6",
    "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-a-placed-wall]",
  ],

  // RM9.510: a free wall end stops on its last point (was 6683b15d)
  [
    "6e9db05e6e0430cdc3f7c5fbe45f09a38af95abfe0a8b46a050045f2cb387c44",
    "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-a-room-named-axis]",
  ],

  // RM9.510: a free wall end stops on its last point (was 37a68012)
  [
    "872010a2bbe018e919240a9dc23bac74fdd18cdfc1e69f62b521c7e57cd2e06c",
    "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-at-axis-the-binding]",
  ],

  // RM9.510: a free wall end stops on its last point (was 75cbbbc1)
  [
    "ae5cebc5fac910542e2a314e48aac95bc6756996685d3ecf69f15bb2133a53b7",
    "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-at-axis-the-datum]",
  ],

  [
    "c09d342b5e6bb79f781ac07402304a4a4f66abbe61476998fc05fee88d91e755",
    "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-at-axis-unknown]",
  ],

  [
    "f2dd345fa40070956a4b7f2b7851c1ffb5231c96959340dc7fe081e1755d907a",
    "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-keep-a-column-aligned]",
  ],

  [
    "58bdb72df6b9d6d6a67f2aad369a9782a339d87d8aba96176350687a75726ff7",
    "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-keep-a-column-fixed]",
  ],

  [
    "08b1f3688de5403c68c9c31b5944a0a6d9d47623d460def3a570ed7883311044",
    "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-keep-a-room]",
  ],

  // RM9.510: a free wall end stops on its last point (was 49e43a79)
  // RM9.15: W_KEEP_VIOLATED suffix (was 18c2a606).
  [
    "6029f7ab2998f6b0d1076d437f29f3b4320b0a9c5aee713ec31761e7500acf99",
    "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-keep-on-a-wall]",
  ],

  [
    "314f8a53b552adfcd12243fbad0c58efb7be004a2a0fe974bb36b37911e591ae",
    "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-keep-unknown-label]",
  ],

  // RM9.510: a free wall end stops on its last point (was e281fe67)
  [
    "1a042c8891a097eb609b4f0a31b8a8ea04adee12eb5229939e95e11ea2de8368",
    "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-the-word-as-a-name]",
  ],

  // RM9.510: a free wall end stops on its last point (was f4fa9953)
  // RM9.715: the title block stands beside the scale bar, which it printed over (was 87ff5bb0)
  [
    "85645ca8ea18ffc9f9564d6a865041d167f1db834b06851d712a096562fb6347",
    "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-two-storeys-one-value]",
  ],

  // RM9.510: a free wall end stops on its last point (was 113f7ed9)
  // RM9.715: the title block stands beside the scale bar, which it printed over (was 7710d212)
  [
    "92b6e9731b74fae3fbbf3c51026b8ccc11574319f7b5c01adf6b07bbb14722e9",
    "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-two-storeys]",
  ],

  // RM9.737 C1 removes 48 partition spans sampled from a circular room with no written corners.
  // Previous digest dde11a9e239ff895560fff89e5a078e14b0815bac041eac28f5d368a5eeb8f2c
  // RM9.776: the overall span now reaches the outer arc face, 7661.77 mm (was 0f7c7634).
  // RM9.820: overall size rounded to 0.01 mm (was db2f65e9).
  [
    "5dfda1ced90e6b440ebaaabba67b2e2bfa9dfc74053d9cd99b911288f254c120",
    "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:curve-call-outs]",
  ],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 826eb9e5). RM1.5b: a printed negative half rounds away from zero (was 99c9d3fc); RM9.528: what lights a room, stair arrivals and slides that fit (was 9921c9d0)
  // RM9.923 F2, the walk's cells stand in the middle of the plan (was 4d2f1340).
  [
    "5b61129c48f3e89ffe18cde6d0e723c366ba769fee4b4835dab68a6b9f69ba32",
    "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:every-table]",
  ],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 0fc1746d). RM1.5b: a printed negative half rounds away from zero (was a1f46a10)
  [
    "55a93c34cb024a36327216c99af6c0165df3406a65ce22730558e07a21ce31f7",
    "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:fractional-sites]",
  ],

  [
    "0998cfc75f7d36ecc385b1ea14dc50f420603296846137400918ae035576b986",
    "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:sheet-macro]",
  ],

  // RM9.146 (was 3fe51ab3): its `E_PARSE.expected` gains `roof_window`, a new statement keyword; taking it back out of every `expected` gives 3fe51ab3
  // AF12b (was 69b501aa, now ed33eee0): `expect` can start a plan statement here. Removing it from `E_PARSE.expected` restores the old digest.
  [
    "ed33eee05988dcab7b38a07abc218555ba703b53992bfcba3e8a42a1a39fe987",
    "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:sheet-near-miss-0]",
  ],

  // RM9.146 (was 3fe51ab3): its `E_PARSE.expected` gains `roof_window`, a new statement keyword; taking it back out of every `expected` gives 3fe51ab3
  // AF12b (was 69b501aa, now ed33eee0): `expect` can start a plan statement here. Removing it from `E_PARSE.expected` restores the old digest.
  [
    "ed33eee05988dcab7b38a07abc218555ba703b53992bfcba3e8a42a1a39fe987",
    "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:sheet-near-miss-1]",
  ],

  // RM9.146 (was 3fe51ab3): its `E_PARSE.expected` gains `roof_window`, a new statement keyword; taking it back out of every `expected` gives 3fe51ab3
  // AF12b (was 69b501aa, now ed33eee0): `expect` can start a plan statement here. Removing it from `E_PARSE.expected` restores the old digest.
  [
    "ed33eee05988dcab7b38a07abc218555ba703b53992bfcba3e8a42a1a39fe987",
    "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:sheet-near-miss-2]",
  ],

  // RM9.146 (was 3fe51ab3): its `E_PARSE.expected` gains `roof_window`, a new statement keyword; taking it back out of every `expected` gives 3fe51ab3
  // AF12b (was 69b501aa, now ed33eee0): `expect` can start a plan statement here. Removing it from `E_PARSE.expected` restores the old digest.
  [
    "ed33eee05988dcab7b38a07abc218555ba703b53992bfcba3e8a42a1a39fe987",
    "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:sheet-near-miss-3]",
  ],

  // RM9.146 (was 3fe51ab3): its `E_PARSE.expected` gains `roof_window`, a new statement keyword; taking it back out of every `expected` gives 3fe51ab3
  // AF12b (was 69b501aa, now ed33eee0): `expect` can start a plan statement here. Removing it from `E_PARSE.expected` restores the old digest.
  [
    "ed33eee05988dcab7b38a07abc218555ba703b53992bfcba3e8a42a1a39fe987",
    "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:sheet-near-miss-4]",
  ],

  // AF12b (was f7523cfe, now a619f6c2): `expect` can start a level statement here. Removing it from `E_PARSE.expected` restores the old digest.
  [
    "a619f6c287be7e7a5ca1a2e3baacd606b69b222badfc89d1ec010c21ea998df3",
    "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:sheet-near-miss-in-a-level-0]",
  ],

  // AF12b (was f7523cfe, now a619f6c2): `expect` can start a level statement here. Removing it from `E_PARSE.expected` restores the old digest.
  [
    "a619f6c287be7e7a5ca1a2e3baacd606b69b222badfc89d1ec010c21ea998df3",
    "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:sheet-near-miss-in-a-level-1]",
  ],

  // AF12b (was f7523cfe, now a619f6c2): `expect` can start a level statement here. Removing it from `E_PARSE.expected` restores the old digest.
  [
    "a619f6c287be7e7a5ca1a2e3baacd606b69b222badfc89d1ec010c21ea998df3",
    "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:sheet-near-miss-in-a-level-2]",
  ],

  // RM1.5b: a printed negative half rounds away from zero (was 749ee56d)
  [
    "c582884f66f018cafd8b2d6ee47bd58662a8ea69b6e0dc7e6045b8cf109723d7",
    "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:sheet-word-as-names]",
  ],

  // RM1.5b: a printed negative half rounds away from zero (was 9b0749f3)
  [
    "fbe876c4acc31619031cc3a92e1c215d52a07aef9b89d77c0a348682a76817e9",
    "table:slab-clear-plans#SLAB_CLEAR_INLINE_ROWS[inline:section-words-as-names]",
  ],

  // RM1.5b: a printed negative half rounds away from zero (was 3cb2d742)
  [
    "616424875e1d2648814fe1239fb884611ed0b24ef7f243e36fd0f063297f6fd8",
    "table:slab-clear-plans#SLAB_CLEAR_INLINE_ROWS[inline:slab-clear-macro-after-height]",
  ],

  [
    "00eb0874bf5de5abed7cb052b2dd77be7dd9035ab21b3dc5dc97c686e845c23c",
    "table:slab-clear-plans#SLAB_CLEAR_INLINE_ROWS[inline:slab-clear-storeys-without]",
  ],

  // RM1.5b: a printed negative half rounds away from zero (was 3889d762)
  // RM9.909 (was bf86abda). W_BOUNDARY_NO_WALL measures to end-wall faces.
  [
    "9efa5aecaba922a4eb98f55035646b709fbe26f9da28a3fe3c15111b187c6c2f",
    "table:slab-clear-plans#SLAB_CLEAR_INLINE_ROWS[inline:slab-clear-words-as-names]",
  ],

  // net room stamps and basis note (was db09ae89); PS2.29: message text only, same code, same span
  // RM9.718 (was 96b2a18d). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was ffa3ff53). W_HABITABLE_NO_WINDOW hint only.
  [
    "1a86f3854e6585474d19f1c62aac7e7860b5e9dee8ddf765d6e2b99d866b9fd3",
    "table:swing-building-plans#SWING_BUILDING_PLANS[0][1]",
  ],

  // net room stamps and basis note (was a04b7169); PS2.29: message text only, same code, same span
  // RM9.718 (was 068dbff2). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 5c266e4e). W_HABITABLE_NO_WINDOW hint only.
  [
    "4d22c5e3becea71d7350bbf4e92c30f43aa5ba7c1e2a89542aafbf39e6f425db",
    "table:swing-building-plans#SWING_BUILDING_PLANS[1][1]",
  ],

  // net room stamps and basis note (was 6a6e5e95); PS2.29: message text only, same code, same span
  // RM9.718 (was 23816bbd). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was c1019b49). W_HABITABLE_NO_WINDOW hint only.
  [
    "882f5fca649768ba36633b846674480f72193711659d9894e872f71b0091cf65",
    "table:swing-building-plans#SWING_BUILDING_PLANS[2][1]",
  ],

  // net room stamps and basis note (was 116b5a92); `centreline_at`, see test/byte-identity-baseline.ts
  // RM9.718 (was d34aaae1). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 6194e473). W_HABITABLE_NO_WINDOW hint only.
  [
    "c95fb5d0b8b448c6357499818245460f0ddafdab052eb3774781b4698f3ff39c",
    "table:swing-building-plans#SWING_BUILDING_PLANS[3][1]",
  ],

  // net room stamps and basis note (was b48f0f6b); PS2.29: message text only, same code, same span
  // RM9.718 (was a14230c5). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 872b7dab). W_HABITABLE_NO_WINDOW hint only.
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 872b7dab).
  [
    "a373ddda872177caae92bf37cd811ee200877cd56c640841620c4d1efeacd68b",
    "table:swing-building-plans#SWING_BUILDING_PLANS[4][1]",
  ],

  // Moved once, by review round 1 (N1): the "both faces" message dropped "(it stands between two rooms)", which was false for a wall free-standing inside one room. Message text only. PS2.11e: the pocket door's `E_DOOR_KIND_CLAUSE` hint lists the kinds that take `swing`, now `double` too (derived from DOOR_KIND_CLAUSES); the code, span and message are unchanged.
  [
    "0f71f9060ab451219f69b2a31f60843dc40207d5c9790e62decc6138635fd493",
    "table:swing-building-plans#SWING_BUILDING_PLANS[5][1]",
  ],

  [
    "573f5069c6048aa2a6b796efccaa9ce39511c538bd7f44b67532a9b32e4de922",
    "table:void-rail-plans#VOID_INLINE_ROWS[inline:balcony-rails]",
  ],

  [
    "f48cc5a1ac02668717a03efb4b537476fe72a46b7ff98d27284f7c0fbd77b8be",
    "table:void-rail-plans#VOID_INLINE_ROWS[inline:outdoor-polygon-and-rail-refusals]",
  ],

  // RM9.510: a free wall end stops on its last point (was b9c8c691)
  // RM9.718 (was 103d6469). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 7f29def5). W_HABITABLE_NO_WINDOW hint only.
  [
    "4e9424ca196e7ec61e80ffd6989f37eeb0934db3925e988db1f6fb364269917b",
    "table:void-rail-plans#VOID_INLINE_ROWS[inline:void-in-tiling]",
  ],

  // RM9.780: w3 overlaps room a despite its centre being outside the wall (was ea2e65fd).
  [
    "54d17204d311abac7acf039763245143b43555894a809be2955e6e3147d63248",
    "table:void-rail-plans#VOID_INLINE_ROWS[inline:void-placed]",
  ],

  // RM1.5a: the on-void hint quotes the gap from its room (was f1ea90d6)
  [
    "4bcedc16f0e0e26405b03b5b7b2ab27c7aaa16d98e39675250fe081bd1340409",
    "table:void-rail-plans#VOID_INLINE_ROWS[inline:void-rectangles]",
  ],

  [
    "83cfb06c5aae4f7c37f58f904f13fc9a32106429e210f7eebed9352ea4e920a5",
    "table:void-rail-plans#VOID_INLINE_ROWS[inline:void-refusals]",
  ],

  // RM1.5b: a printed negative half rounds away from zero (was 48878edb)
  // RM9.909 (was b1891472). W_BOUNDARY_NO_WALL measures to end-wall faces.
  [
    "661b87f9ec98ae9a61a1b3dd1b09183cdc1fe48a58c55e1ce03ab403033f39ce",
    "table:void-rail-plans#VOID_INLINE_ROWS[inline:void-words-as-names]",
  ],

  // RM9.516: a default sill is marked `sill_default` (was 46c756a3). net room stamps and basis note (was 40e35506); `centreline_at`, see test/byte-identity-baseline.ts; PS2.69: `lint()` only, in the first three rows of test/wall-between-around-digests.test.ts: kitchen "C"'s `W_ROOM_NO_FIXTURE` hint no longer quotes its fixture set (the counter's placement would stand in front of the exterior door and raise `W_EXIT_APPROACH_BLOCKED`, which the hint's set verification now re-lints, PS2.17), so it names the fixtures and says why; same code, same span, no new code.
  // RM9.718 (was 5e70fe39). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 69ac06e4). W_HABITABLE_NO_WINDOW hint only.
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 69ac06e4).
  [
    "71b24daafa96df6733fc4d7506cad2b56e07224ed29ffe19eeb780f90bdff65d",
    "table:wall-between-around-plans#WALL_BETWEEN_AROUND_PLANS[0][1]",
  ],

  // RM1.5b: a printed negative half rounds away from zero (was 8447853a). net room stamps and basis note (was 2b099428); `centreline_at`, see test/byte-identity-baseline.ts
  // RM9.718 (was 05373d68). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was bdc4f3da). W_HABITABLE_NO_WINDOW hint only.
  // RM9.994: the 150 mm partition no longer shows 25 mm past the far face of the 100 mm walls it meets; describe()
  // and lint() are the same (was 4bf59c4a).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was bdc4f3da).
  [
    "4a140f9b477bebffbb8bc73730d962b18ca456a35c271bc53a7e8aee9dc6475e",
    "table:wall-between-around-plans#WALL_BETWEEN_AROUND_PLANS[1][1]",
  ],

  // RM9.516: a default sill is marked `sill_default` (was d27f327f). net room stamps and basis note (was 9538cf26); `centreline_at`, see test/byte-identity-baseline.ts; #367, see test/byte-identity-baseline.ts; AL3a: SVG + lint, see test/byte-identity-baseline.ts; CV-F1 (was d9f1e88d): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  // RM9.718 (was d4aa9f0d). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was fa669780). W_HABITABLE_NO_WINDOW hint only.
  // RM-D488: `detourRatio` counts from the door's inner wall face (was fa669780).
  [
    "c3345adea17e8574eb86a4ce7b4a114eb0e8b9e3ba95360aa57c30c5fea21bc1",
    "table:wall-between-around-plans#WALL_BETWEEN_AROUND_PLANS[2][1]",
  ],

  // net room stamps and basis note (was c728d0c5); `centreline_at`, see test/byte-identity-baseline.ts
  // RM9.718 (was c510a75d). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 53af6bc9). W_HABITABLE_NO_WINDOW hint only.
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 53af6bc9).
  [
    "5a66685c401b2ac45f313ccf37089010c90a7250b449616d662a9103d3067557",
    "table:wall-between-around-plans#WALL_BETWEEN_AROUND_PLANS[3][1]",
  ],

  // RM1.5b: a printed negative half rounds away from zero (was ce08de4a). net room stamps and basis note (was 867ccff0); `centreline_at`, see test/byte-identity-baseline.ts
  // RM9.718 (was 19be71b6). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was a1f74d63). W_HABITABLE_NO_WINDOW hint only.
  // RM-D488: `detourRatio` counts from the door's inner wall face (was a1f74d63).
  [
    "766a698e61cf3e197c105dabaafb48a03f0de066a618fe0eccd781bf0cce9ae5",
    "table:wall-between-around-plans#WALL_BETWEEN_AROUND_PLANS[4][1]",
  ],

  // PS2.29: message text only, same code, same span // AF7 (RM-D69): only added related notes (was 7e18b4bf, AF7_MAIN)
  [
    "1f4fb408b16b085005e80e9768e4f6b1c4e13e13eb8041750d808a7b622e6328",
    "table:wall-between-around-plans#WALL_BETWEEN_AROUND_PLANS[5][1]",
  ],

  // net room stamps and basis note (was 4e933ef4); PS2.29: message text only, same code, same span (round 2: no capital mid-sentence); PS2.11e, see the header of test/walls-from-rooms-digests.test.ts; CV-F1 (was 344521e8): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  // RM9.718 (was 5459983f). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was d1734cc7). W_HABITABLE_NO_WINDOW hint only.
  [
    "6a1d0312e9ff100aecbc1dac55464262856d87109ac56af45fd71da2fc294103",
    "table:walls-from-rooms-plans#WALLS_FROM_ROOMS_PLANS[10][1]",
  ],

  // net room stamps and basis note (was ec35a226); PS2.29: message text only, same code, same span; PS2.11e, see the header of test/walls-from-rooms-digests.test.ts; CV-F1 (was 9cc496c9): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  // RM9.718 (was 75acd488). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 00dcf475). W_HABITABLE_NO_WINDOW hint only.
  [
    "0aecf26bd9ae2633a844451c680999279cb92405dc78bdb0007e622c2f93044e",
    "table:walls-from-rooms-plans#WALLS_FROM_ROOMS_PLANS[11][1]",
  ],

  [
    "2ee033192ebca84b6e8d593937ed348915530b2805b38f8d339ad7a5a6d6fe02",
    "table:walls-from-rooms-plans#WALLS_FROM_ROOMS_PLANS[12][1]",
  ],

  // net room stamps and basis note (was 27db3b88); PS2.29: message text only, same code, same span; CV-F1 (was ddab5231): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns; RM9.613: a door onto a walled-in court is no entrance (was aeafac70)
  // RM9.718 (was d3e88861). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 57c21dbd). W_HABITABLE_NO_WINDOW hint only.
  [
    "ce70c1757a9c033dbdbb55ff8d7415d1f799eba5f4cfd072263f19aed75bec4f",
    "table:walls-from-rooms-plans#WALLS_FROM_ROOMS_PLANS[4][1]",
  ],

  // RM9.510: a free wall end stops on its last point (was da6c3145); RM1.5b: a printed negative half rounds away from zero (was 74854dc0). net room stamps and basis note (was a69e9566); PS2.29: message text only, same code, same span; CV-F1 (was 1f2cc21d): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  // RM9.718 (was d6a52562). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 4c55ec90). W_HABITABLE_NO_WINDOW hint only.
  [
    "6710d79bde55870ff6a54a566a8265ff2abd4d26fb577ae9516cbbb116c5b5db",
    "table:walls-from-rooms-plans#WALLS_FROM_ROOMS_PLANS[5][1]",
  ],

  // net room stamps and basis note (was 9cee7cee); PS2.29: message text only, same code, same span
  // RM9.718 (was 17eedb14). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 86c1fda9). W_HABITABLE_NO_WINDOW hint only.
  [
    "008db5dd33394ad8f7939bf3a2698e1d2c29ce40115b172c32c9da8d12cdea99",
    "table:walls-from-rooms-plans#WALLS_FROM_ROOMS_PLANS[6][1]",
  ],

  // net room stamps and basis note (was edbb7e71); PS2.29: message text only, same code, same span
  // RM9.718 (was b0b5c7d3). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 4e6065e7). W_HABITABLE_NO_WINDOW hint only.
  [
    "74a95eed3cfb16e932b0e2694958cabc7137e186117c42aa3c64f72c10c5d312",
    "table:walls-from-rooms-plans#WALLS_FROM_ROOMS_PLANS[7][1]",
  ],

  // PS2.29: message text only, same code, same span // AF7 (RM-D69): only added related notes (was 76e0b471, AF7_MAIN)
  [
    "5175630e99b1863600e2ab57f5b803c7ea953d08e7d5264b52612b31b87c8052",
    "table:walls-from-rooms-plans#WALLS_FROM_ROOMS_PLANS[8][1]",
  ],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was b2be562f). net room stamps and basis note (was e5da613f); SR7.1c (was c233f37c; SVG only: the 100 thickness figure leaves the boundary `open between a and b` voids whole, which the drawing does not show, for the drawn b|c wall; with that fix off the old digest returns); SR7.38 (was e3f97cbc; thickness figure outside its unchained wall); SR7.37 (was 6f208a40; tag fill); PS2.29: message text only, same code, same span; PS2.11e, see the header of test/walls-from-rooms-digests.test.ts; CV-F1 (was b867a283): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns; Part C, the pair clauses: pinned after the twins held (`test/walls-from-rooms-clauses.test.ts`). Re-pinned in red team round 1 (S1): the first pin carried a false W_OPENING_AT_JUNCTION (a 25 mm "nib" beside the thinner wall at the a|c (150) / b|c (100) end); with the HEAD rule restored the old digest reproduces exactly, so the rule fix is the only change.
  // RM9.718 (was a6a885f8). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was a5c009e0). W_HABITABLE_NO_WINDOW hint only.
  // RM-D488: `detourRatio` counts from the door's inner wall face (was a5c009e0).
  [
    "5bfe8c99be4221b06a2afd4c083ba23c6ce8fec66551621d69ee0d0d392f03f4",
    "table:walls-from-rooms-plans#WALLS_FROM_ROOMS_PLANS[9][1]",
  ],

  // RM9.516: a default sill is marked `sill_default` (was 6a398546)
  [
    "99e4f6929bfee10da73bbe122f19a14e9f1eec72bd5b36502f60859bce444276",
    "table:window-kinds-plans#WINDOW_INLINE_ROWS[inline:balcony-windows]",
  ],

  // RM1.5b: a printed negative half rounds away from zero (was ad29ef7a)
  // RM9.718 (was 362a4ed6). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 50a9bbcc). W_HABITABLE_NO_WINDOW hint only.
  // RM9.949 (was 50a9bbcc): a sliding door is read by its one moving panel, or the example door changed.
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 50a9bbcc).
  [
    "129b7d2b57d0fdfa02e9572103436ed57558c6e9e9147a3b4f4e018dca3f259c",
    "table:window-kinds-plans#WINDOW_INLINE_ROWS[inline:door-every-older-kind]",
  ],

  // RM1.5b: a printed negative half rounds away from zero (was 0114fea3)
  // RM9.718 (was f80c0df7). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 65ec1357). W_HABITABLE_NO_WINDOW hint only.
  // RM9.949 (was 65ec1357): a sliding door is read by its one moving panel, or the example door changed.
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 65ec1357).
  [
    "511bd94cde233f800055f3d37697325559d74a05960408c101b83a6c7d5231c1",
    "table:window-kinds-plans#WINDOW_INLINE_ROWS[inline:door-narrow-and-double]",
  ],

  // RM9.718 (was daa4259a). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 35f4e564). W_HABITABLE_NO_WINDOW hint only.
  // RM9.949 (was 35f4e564): a sliding door is read by its one moving panel, or the example door changed.
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 35f4e564).
  [
    "36918524c628952df4e6dfc8ae9fc61d74a3ced8fad8ce21fca4bc061df0fcaa",
    "table:window-kinds-plans#WINDOW_INLINE_ROWS[inline:door-sliding-mirrored]",
  ],

  // RM1.5b: a printed negative half rounds away from zero; RM9.516: a default sill is marked `sill_default` (was cd0df5da)
  [
    "20dbf8eb3192ccf784e55f5c925d54590016fd22ffc54ab7aaa7d62f49098697",
    "table:window-kinds-plans#WINDOW_INLINE_ROWS[inline:window-every-path]",
  ],

  [
    "a6a1cc4a65be485a7f2a29bf4b6884faf90d37e0c8689ba5c5c0a85d8685e949",
    "table:window-kinds-plans#WINDOW_INLINE_ROWS[inline:window-parse-refusal]",
  ],

  // RM9.510: a free wall end stops on its last point (was acfa7f43)
  // RM9.820: overall size rounded to 0.01 mm (was 11097bcb).
  [
    "add9e904b9158a045eca09762f258349a756f3ffca4bd79b01e56c2c3faa6047",
    "table:window-kinds-plans#WINDOW_INLINE_ROWS[inline:window-placed-and-curved]",
  ],

  // RM9.637b (was 6888bdcf). At 50% the window would straddle the (8000,5000) turn. No attachment edit.
  // RM9.675 (was a5f28187). Hint only for the window at the (8000,5000) turn.
  [
    "2fda58ec571685d4dcc1af1e29a89505eaefa702e5e1631d1e098c4bcca517a6",
    "table:window-kinds-plans#WINDOW_INLINE_ROWS[inline:window-refusals]",
  ],

  // RM-D488: `detourRatio` counts from the door's inner wall face (was 97dde6bd).
  [
    "437441f680cffdbdaa103d586cd5315925a565fb9ca53c7caee906f8d6679886",
    "table:window-kinds-plans#WINDOW_INLINE_ROWS[inline:window-words-as-names]",
  ],

  // net room stamps and basis note (was 3bf15d0d)
  ["196917bba259161504098a1eedf8dc7e284fff542ac8c99f14ef57b0beb572a0", "three flights dir down, height 2750"],

  // net room stamps and basis note (was 2a7fcb99)
  ["44a21d1c62b5769349d6ef95ebd3ad2dd7912659b5d7ab3ce8dd61ed5271779a", "three flights dir down, no height"],

  // net room stamps and basis note (was 2901fe8d)
  ["421b84e078db4a951771368ffea3bbce17f4bc8c1ea2dd84a8803e60d4d36db6", "three flights dir up, height 2750"],

  // net room stamps and basis note (was c92beffa)
  ["ef7c0fcf491ceabb69b41ad2fea5027573150e4f9980be0694aca8247e58991f", "three flights dir up, no height"],

  // net room stamps and basis note (was ef3708d8)
  ["4eec6654891040bbdf07ec56b03d6f69455ae0959cd962f0bb3075099e4a3e8a", "three flights winders 3 and 3 dir down"],

  // net room stamps and basis note (was 8d0b0d93)
  ["443dc344faf34f68a9601a5de81343df73303d419c8c953f11a8097590d35b8d", "three flights winders 3 and 3 dir up"],

  // net room stamps and basis note (was f338461e)
  ["65db04675dc9b96fddb99ae98c5bc14caa7e03962ac686062e57fcf5a30e522d", "three flights winders 3 then level dir up"],
]);
