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
  ["90db6dadceeb4c8ebda69435201a449aedb02e64e060f3a18b7c80b3b4cd9789", "examples/accessible.arch"],

  // Net stamp precision (was 8e8dd808). net room stamps and basis note (was 0d4ae229); re-measured for PS2.4, see the header of test/import-module-lets.test.ts; PS2.10 dims fixed (byte-identity-baseline.ts); PS2.11e, see the header of test/import-module-lets.test.ts. RM9.45 round 4: half-up net rounding (was b9a763ab); re-measured for PS2.4, see the header of test/while-byte-identity-baseline.ts; PS2.11e, see the header of test/while-byte-identity-baseline.ts. RM9.45 round 4: half-up net rounding (was b9a763ab); RM1.4: benches written 1200x500. RM9.45 round 4: half-up net rounding (was b9a763ab)
  ["8e8dd80882545c2d777c7dcbc00566e0507fd34142072d75917a60043ee14301", "examples/aquarium.arch"],

  // net room stamps and basis note (was 07995653)
  ["d337c30863b6fa49153709bd8040af20ae9c909454d99f27a3466440d57c505d", "examples/attached.arch"],

  // RM9.299: fridge redrawn (was 53c2ffed). net room stamps and basis note (was 852b984b); PS2.11e, see the header of test/import-module-lets.test.ts; CV13 (was 074d5531): example source edited (chairs added); CV11-examples (was 0dd331e2): example source edited (hob landings added); PS2.11e, see the header of test/while-byte-identity-baseline.ts
  ["c83dd3aea8038ce0123b32b3c8636ca5d793b426e7d944375b810524881d0643", "examples/bungalow.arch"],

  // net room stamps and basis note (was aea6fc4e); SR7.37 (was 4d558795; tag fill); SR.15 (was cca7c3df); added with the example, re-measured for net area, see the header of test/import-module-lets.test.ts; PS2.11e, see the header of test/import-module-lets.test.ts; added with the example, re-measured for net area, see the header of test/while-byte-identity-baseline.ts; PS2.11e, see the header of test/while-byte-identity-baseline.ts
  ["99d88f74540cba67bbc81b2a83c1583ea776eddfc8fdf94ef695ffbe836d536c", "examples/classroom-block.arch"],

  // single rounding of room stamps (was f1544fcb); net room stamps and basis note (was 2a9eaea4); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 6a8b78ce); RM9.45 round 4: half-up net rounding (was 6b6fb44e)
  ["f1544fcb815d57b85c8f9d3152404b636cf60bc0787e703d5b4eb1b2f724496e", "examples/clinic.arch"],

  // RM9.299: fridge redrawn (was d740f0f9). net room stamps and basis note (was e9cd9492); added with the example, re-measured for net area, see the header of test/import-module-lets.test.ts; #367, see test/byte-identity-baseline.ts; CV11-examples (was d669e11a): example source edited (hob landings added); added with the example, re-measured for net area, see the header of test/while-byte-identity-baseline.ts; #367, see test/byte-identity-baseline.ts; SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was cc77f230); #367, see test/byte-identity-baseline.ts
  ["c13be8a595eb01189d90b109d6886256e77087972108b02c8de367f5fe0139ae", "examples/corner-cafe.arch"],

  // RM9.299: fridge redrawn (was 651f25bc); RM9.299: bunk_bed and crib redrawn (was 0710ea72); net room stamps and basis note (was 50131370); SR7.74h: courtyard-family's patio 500 mm deeper, pergola 2800x2000, fire pit and chairs moved west (was 1bf49ceb); SR7.74a: courtyard-family's garden pieces moved off the overall chain (pergola 3000x2000) (was 78ab9f5f); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was c109a881); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was a9d47a7c); SR7.1 (was 09f3d352; chains stand off the building, not the ground); SR7.37 (was b55fd23f; label mask); new example (RM8.5, the courtyard-family showcase); CV11-examples (was 50c9cc31): example source edited (hob landings added)
  ["b296d002716fce1849ff8f73980ae532f79a06d31f877255e5b4a81a5cee63b8", "examples/courtyard-family.arch"],

  // RM9.299: fridge redrawn (was 889ec701); Net stamp precision (was 889ec701). net room stamps and basis note (was 764dd817); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 127d39a3); re-measured for PS2.4, see the header of test/import-module-lets.test.ts; PS2.11e, see the header of test/import-module-lets.test.ts; CV13 (was 0f6dddac): example source edited (chairs added); CV11-examples (was 3ce3c72f): example source edited (hob landings added); RM9.45 round 4: half-up net rounding (was c4e54189); re-measured for PS2.4, see the header of test/while-byte-identity-baseline.ts; PS2.11e, see the header of test/while-byte-identity-baseline.ts
  ["b9ef5206f792cf84fac58334e3cb8ec22309318c809ee5b07bf60e5509671442", "examples/courtyard-house.arch"],

  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was a6c9de10); RM9.299: vanity redrawn (was 22ab6bd0); PS2.11e, see the header of test/import-module-lets.test.ts; CV11-examples (was cdb42b5c): example source edited (hob landings added); Re-measured 2026-10-20 (PS2.19), `describe()` only: "Utility" reads `utility` (`byte-identity-baseline.ts`).; RM9.299: the bidet redrawn (was 18632c5a). net room stamps and basis note (was 4a8ce457); PS2.11e, see the header of test/while-byte-identity-baseline.ts
  ["35fe5e2deee006d09d928ba461ee89ae8d5360b9f2b5c5aabf11b8b7f75be8de", "examples/furnished-flat.arch"],

  // Net stamp precision (was cd26884b). single rounding of room stamps (was 18a96064); net room stamps and basis note (was f3d86da1); PS2.10 dims fixed (byte-identity-baseline.ts); PS2.11e, see the header of test/import-module-lets.test.ts; PS2.11e, see the header of test/while-byte-identity-baseline.ts; RM1.4: partitions written 200
  ["18a96064fb9da89162e146ddd18b316cb6db1b548a6eff89f186ba4ae1037bfa", "examples/gallery-l.arch"],

  // RM9.299: dryer, fridge redrawn (was 0a246a2e); RM9.299: the bicycle redrawn (was b23e8fb4); RM9.133: balcony rail written out on its three free sides, none along the door (was d8193e1c); single rounding of room stamps (was d8193e1c); net room stamps and basis note (was 1314f10e); SR7.74h: garden-house's patio table and umbrella moved 500 mm east and 400 mm north (was f02c8dfe); SR7.74a: garden-house's patio table and umbrella moved off the overall chain (was fcb90ae3); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was e1465884); SR7.73: lounger drawn along its length (was 562281bd); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 1af2b2ca); SR7.2: level 2 draws only a balcony, no ground, so it drops the lot line and its frame (was 25228625); plan fix: lounger moved out of the dims band (SR7.1 review M2) (was 7681bbd2); SR7.1 (was 938af5fd; chains stand off the building, not the ground); SR7.37 (was 9ce80944; label mask); re-measured, see the header of test/while-byte-identity-baseline.ts; RM1.3a, see test/byte-identity-baseline.ts; RM9.2, see test/byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 72528a5f); CV11-examples (was 5b0ec567): example source edited (hob landings added); RM9.45 round 4: half-up net rounding (was 654b6d96); Re-measured because the EXAMPLE changed (backlog D.1, its doubled chairs removed), and again for the legend's ground swatches (backlog D.3, level 1's SVG only): the same row, with the same digest body, as `test/while-byte-identity-baseline.ts`, whose header has the reasons.; RM1.4: four pieces on the grid
  ["d2e64d738d6b768b9ffe27dd4ae6546ee1753bc4d97cac71137541683c00f68c", "examples/garden-house.arch"],

  // RM9.438: example source edited (was 30e7c6fd); RM9.299: fridge redrawn (was 0e156cc7). net room stamps and basis note (was 3e3be924); PS2.11e, see the header of test/import-module-lets.test.ts; CV13 (was e0ce8a5f): example source edited (chairs added); CV11-examples (was 2814a292): example source edited (hob landings added); PS2.11e, see the header of test/while-byte-identity-baseline.ts
  ["c3ad3303c3e595f613cc868cfb076628a6511b636c2255375db7ce16deb85965", "examples/garden-loft.arch"],

  // RM9.367: remove duplicate φ6000 (was 5e14cae9). net room stamps and basis note (was 710beb6b); CV13 (was 3078765c): example source edited (chairs added)
  ["4e8e51f9b0f7436a320f7ae8701829c73c886625ab37c942235eda2cdeb9c3c2", "examples/hexagon-pavilion.arch"],

  // RM9.299: dishwasher, dryer, fridge redrawn (was bc081e81). net room stamps and basis note (was 90afea4a); SR7.76: the island's hob plate stands a pan landing (HOB_LANDING_MM) from its end (was 84ce07e0); SR7.73: lounger drawn along its length (was 55ff1b97); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 6f3c8e38); SR7.1 (was afc3780b; chains stand off the building, not the ground); SR7.37 (was 9cc9775a; label mask); re-measured, see the header of test/import-module-lets.test.ts; PS2.11e, see the header of test/import-module-lets.test.ts; RM1.3a, see test/byte-identity-baseline.ts; RM9.2, see test/byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 123f2af2); CV11-examples (was 846971b8): example source edited (hob landings added); Re-measured for the facade-probe fix (level 2's `dims auto` chains only), and again because the EXAMPLE changed (backlog D.2, its piano turned and moved): the same row, with the same digest body, as `test/while-byte-identity-baseline.ts`, whose header has the reasons.; re-measured, see the header of test/while-byte-identity-baseline.ts; PS2.11e, see the header of test/while-byte-identity-baseline.ts; RM1.4: 17 values on the grid
  ["96602d892eb43b05ede4aae195ed151e02c53d60a301d1f572d64884157ac6c4", "examples/hillside-villa.arch"],

  // net room stamps and basis note (was 5a91a382); CV11-examples (was 3aa7b2d5): example source edited (hob landings added)
  ["949341c0b02b21c01e40ff3974bc5209daeb71fb31802ffd63dec43f74ed9dfa", "examples/imports.arch"],

  // CV11-examples (was a0341285): example source edited (hob landings added)
  ["bd045b4503d79af0349bec0876a4daba760c16995ae7cb24008f4381079c3fa9", "examples/imports.arch (no world)"],

  // net room stamps and basis note (was 8d632bdf); new example (P4, the knobs example), see the header of test/double-door-byte-identity.test.ts; CV11-examples (was 578ec755): example source edited (hob landings added); new example (P4, the knobs example), see the header of test/import-module-lets.test.ts; new example (P4, the knobs example), see the header of test/while-byte-identity-baseline.ts; new example (P4, the knobs example), see the header of test/open-crossing.test.ts
  ["78121ce7f68f9a8fff844f0c369160855971c9e9dec82f60d8195f6ccac71658", "examples/knob-flat.arch"],

  // RM9.299: fridge redrawn (was 559e9ffd). net room stamps and basis note (was 967ae840); PS2.11e, see the header of test/import-module-lets.test.ts; CV13 (was 958934b4): example source edited (chairs added); CV11-examples (was 21f4d5bc): example source edited (hob landings added); PS2.11e, see the header of test/while-byte-identity-baseline.ts
  ["280a574d745a0740d87b2510e3238504aea87d8ecc750981ceed3d44eca70b44", "examples/laneway-house.arch"],

  // RM9.367: remove duplicate R8000 and φ16000 (was 505c9984); RM9.299: fridge redrawn (was 9814b7cb). net room stamps and basis note (was 1715ba3d); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 88817f60); SR.15 (was acbc3325); PS2.11e, see the header of test/import-module-lets.test.ts; CV11-examples (was aa107b1b): example source edited (hob landings added); PS2.11e, see the header of test/while-byte-identity-baseline.ts
  ["d14896a61e680552837bd3f818930faf57fbe462dd8eef32cb6c68cad0e2e5e4", "examples/library.arch"],

  // net room stamps and basis note (was 1c510145); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was b3d62967); RM9.424: the corner of two walls is mitred (was 576019fb); RM9.460: bbox_outer follows the drawn corner; owner agreed 2026-12-25 (was 84ed2b03)
  ["f9fc0baaa40f452daae1f2ea0f1add0b9e227466a3ba1cfddde77bb2be90e195", "examples/materials.arch"],

  // net room stamps and basis note (was add9b13a)
  ["4533ff6cff3dab15d558c785314f3b72bccc72a9f49e37b5dcaab815ce5ce6b6", "examples/museum-wing.arch"],

  // RM1.3c: museum-wings' two main leaves are one doorway (was 6ba8e1e8). net room stamps and basis note (was 4acccb8e); re-measured, see the header of test/while-byte-identity-baseline.ts; PS2.11e, see the header of test/while-byte-identity-baseline.ts; PS2.11e, see the header of test/import-module-lets.test.ts
  ["c351a53ad16aae5c3d0031b7e9a559b710494da6f63de63d2e7314a86d14d479", "examples/museum-wings.arch"],

  ["c6dbf64c3a35e4021c173e5a10e875cb9abdc6319bb2d1cd297bdde36a6a3794", "examples/museum-wings.arch (no world)"],

  // Net stamp precision (was 65efe54e). net room stamps and basis note (was bf1d425c); PS2.11e, see the header of test/import-module-lets.test.ts; PS2.74 source edit, see the header of test/import-module-lets.test.ts. RM9.45 round 4: half-up net rounding (was 04de0961); PS2.11e, see the header of test/while-byte-identity-baseline.ts; PS2.74 source edit, see the header of test/while-byte-identity-baseline.ts. RM9.45 round 4: half-up net rounding (was 04de0961)
  ["65efe54e8fc184e91b697802cfcb2e493e8af25f78002ee8449dcc2eb3af16b3", "examples/museum.arch"],

  // net room stamps and basis note (was 8c47e263)
  ["3cb63c1c69dace44f28f1ebe13d7e334743be2234ef787cf2e831a1469cd67a5", "examples/one-room.arch"],

  // net room stamps and basis note (was 8fe64d76); RM-D228, RM9.124 (4) B (was 9d5cc323): the example declares `paper A4 landscape`
  ["1d1e292f3a2a718c845d8ead56c532293645b6ac5fea15506fba3e5ca8fe1cce", "examples/parametric.arch"],

  // RM9.299: fridge redrawn (was 1d151495). single rounding of room stamps (was 1d151495); net room stamps and basis note (was c6d08be2); SR7.37 (was effc9993; tag fill); SR.15 (was f655cd0d); added with the example, re-measured for net area, see the header of test/import-module-lets.test.ts; PS2.11e, see the header of test/import-module-lets.test.ts; PS2.74 source edit, see the header of test/import-module-lets.test.ts; CV11-examples (was bf127fd8): example source edited (hob landings added); RM9.45 round 4: half-up net rounding (was 9152d151); added with the example, re-measured for net area, see the header of test/while-byte-identity-baseline.ts; PS2.11e, see the header of test/while-byte-identity-baseline.ts; PS2.74 source edit, see the header of test/while-byte-identity-baseline.ts
  ["7af5a92058c6539631c4968a130dcffdb2e868f6ed6b715232d6016729ed4b1f", "examples/practice-office.arch"],

  // RM9.299: fridge redrawn (was 10e13b28). net room stamps and basis note (was 28d82677); re-measured for PS2.4, see the header of test/import-module-lets.test.ts; PS3.6 source rewrite, see test/byte-identity-baseline.ts; PS2.11e, see the header of test/import-module-lets.test.ts; `centreline_at`, see test/byte-identity-baseline.ts; CV11-examples (was d99a898c): example source edited (hob landings added); Re-measured 2026-10-18 (PS0.7, the label classifier emits living; `describe()` only): the same row, with the same digest body, as `test/while-byte-identity-baseline.ts`, whose header has the reasons.; re-measured for PS2.4, see the header of test/while-byte-identity-baseline.ts; PS2.11e, see the header of test/while-byte-identity-baseline.ts
  ["f6dc90078ef71c8d069b5730bd012e18ea23f5f7ba09e368c7fe5557e28dbf19", "examples/relational.arch"],

  // RM9.299: fridge redrawn (was 793b3090). net room stamps and basis note (was 42e944e1); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 1f173b82); SR7.32 (was b73fe28b); SR.15 (was 5fd914bb); new example (B3b), see the header of test/import-module-lets.test.ts; `centreline_at`, see test/byte-identity-baseline.ts; CV13 (was f0f4a5aa): example source edited (chairs added); CV11-examples (was b7fc3b7f): example source edited (hob landings added); ADDED with the new example (the issued-sheet statements), then re-measured once when the thickness call-out change met it (drawing only): the same row, with the same digest body, as `test/while-byte-identity-baseline.ts`, whose header has both.; new example (B3b), see the header of test/while-byte-identity-baseline.ts
  ["c040566daf93de50857536ae225c364cf39db157fca1bb2e719474967349f2d7", "examples/remodel.arch"],

  // issued sheet note (was 27e4713c); net room stamps and basis note (was a269821b); SR7.37 (was 708332c1; tag fill); re-measured, see the header of test/while-byte-identity-baseline.ts
  ["4b57206ddc28314545753b20e4a1b560f48de9d4d613d29a90de924b66b34f7f", "examples/sheet-notes.arch"],

  // RM9.299: fridge redrawn (was 596c87df). net room stamps and basis note (was 92e5f9d0); PS2.11e, see the header of test/import-module-lets.test.ts; CV11-examples (was b64f7234): example source edited (hob landings added); PS2.11e, see the header of test/while-byte-identity-baseline.ts
  ["a9b58bb664be21438d87ceebcd84aef9ff13ff1cee874ce0353ee6184ee8dfef", "examples/studio.arch"],

  // RM9.299: fridge redrawn (was 84613296); Net stamp precision (was 5d42ac0c). single rounding of room stamps (was 84613296); net room stamps and basis note (was fa5792f3); CV08 (was 6667da00): example source edited (sofa turned to face the room); CV11-examples (was 3e8d6696): example source edited (hob landings added)
  ["590c3bbdad5bf25c5960f6dd8b17b0bcaa491666b25b0b45c6f9f45a4336777d", "examples/terrace-row.arch"],

  // net room stamps and basis note (was cd70df9b); PS2.11e, see the header of test/import-module-lets.test.ts; Re-measured 2026-10-18 (PS0.7, the label classifier emits living; `describe()` only): the same row, with the same digest body, as `test/while-byte-identity-baseline.ts`, whose header has the reasons.; PS2.11e, see the header of test/while-byte-identity-baseline.ts
  ["b560bb35c21655923abdad5a3425836533c0341919ed3a1939bc538f9ebb60d1", "examples/themed.arch"],

  // RM9.438: example source edited (was 2007cec1); RM9.299: fridge redrawn (was e3b75eb1). net room stamps and basis note (was 23afd6e9); PS2.11e, see the header of test/import-module-lets.test.ts; CV11-examples (was 7dec52e5): example source edited (hob landings added); PS2.11e, see the header of test/while-byte-identity-baseline.ts
  ["cf0acbf812c70f2f540f822a962968d2aeca4aaac4aab3a4ff7c6e98f73f495b", "examples/tiny-house.arch"],

  // RM9.299: fridge redrawn (was a8048bf0). net room stamps and basis note (was 1de04443); SR7.38 (was 15b7dca5; thickness figure outside its unchained wall); PS2.11e, see the header of test/import-module-lets.test.ts; RM1.3a, see test/byte-identity-baseline.ts; RM9.2, see test/byte-identity-baseline.ts; CV13 (was 3657648f): example source edited (chairs added); CV08 (was 3395a3eb): example source edited (sofa turned to face the room); CV14: example source edited (stairwell void added) (was e51de067); CV11-examples (was 42be4e4d): example source edited (hob landings added); PS2.11e, see the header of test/while-byte-identity-baseline.ts
  ["ce645eaa1baafe8d6b58d8e8c50ac5d2b6ea372462316deb40a731056ab4f453", "examples/townhouse.arch"],

  // net room stamps and basis note (was 649e39d3); PS2.11e, see the header of test/import-module-lets.test.ts; PS2.11e, see the header of test/while-byte-identity-baseline.ts
  ["c806b489447742f5b23c275f574cb3517bf03f9e19a81cedd53f554e50c786de", "examples/transit-hall.arch"],

  // net room stamps and basis note (was 547f1250); SR7.38 (was 4278a96b; thickness figure outside its unchained wall); new example (S2), see the header of test/double-door-byte-identity.test.ts; `centreline_at`, see test/byte-identity-baseline.ts; RM1.3a, see test/byte-identity-baseline.ts; RM1.2a, see test/byte-identity-baseline.ts; RM9.2, see test/byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 4d2fb9dc); new example (S2), see the header of test/import-module-lets.test.ts; new example (S2), see the header of test/open-crossing.test.ts; new example (S2), see the header of test/while-byte-identity-baseline.ts; RM1.2a, see the header of test/while-byte-identity-baseline.ts
  ["96bc8c1a796d342ba4815ffec3efe494ac9bef300ccfa4f80a2815d994ebe4af", "examples/turning-stair.arch"],

  // RM9.299: fridge redrawn (was faa904f4). net room stamps and basis note (was 9c7b7d3e); PS3.6 source rewrite, see test/byte-identity-baseline.ts; PS2.11e, see the header of test/import-module-lets.test.ts; `centreline_at`, see test/byte-identity-baseline.ts; CV13 (was fe871cbb): example source edited (chairs added); CV11-examples (was 6393e032): example source edited (hob landings added); Re-measured 2026-10-18 (PS0.7, the label classifier emits living; `describe()` only): the same row, with the same digest body, as `test/while-byte-identity-baseline.ts`, whose header has the reasons.; PS2.11e, see the header of test/while-byte-identity-baseline.ts; RM1.4: sofa and basin on the grid
  ["ba94c20998ccb7d7ffc2218b8b1f718b72aa5651a0a4649c17038feb9bf7d473", "examples/two-bed.arch"],

  // RM9.438: example source edited (was 626ffd42); RM9.299: fridge redrawn (was b021c696). net room stamps and basis note (was 9eb43412); RM1.3a, see test/byte-identity-baseline.ts; RM1.2a, see test/byte-identity-baseline.ts; RM9.2, see test/byte-identity-baseline.ts; CV11-examples (was 92a71843): example source edited (hob landings added); RM1.2a, see the header of test/while-byte-identity-baseline.ts
  ["e40b0696d564fc6aa1fc48b53487922cd635cabcebdb1fd1e40b6c59edf50644", "examples/two-storey.arch"],

  ["f57eaea084d2e6e62b85b8450ef96675e9f1466bea9aff24e2869f2d6f0c9804", "examples/lib/doors.arch"],

  ["57d6c78e2eea8451a9b32a5828f3babb24b0251cc5c3b72675b431be22b3f310", "examples/lib/fixtures.arch"],

  ["adf16d60e17d76d76f092f95fb24dab4b7ba5ebaa977ed32bcc3a8eaddc7e05b", "examples/lib/furniture.arch"],

  // RM9.438: example source edited (was 15eb6948); RM9.299: dishwasher, fridge redrawn (was fa34161f); Net stamp precision (was fa34161f). net room stamps and basis note (was dae2e3af); SR7.1a: `dims auto rooms` replaces the hand dims but the shopfront's; the west overall dim moved to the outer slot (was 21b0447e); SR7.37 (was 615cc422; tag fill and label mask); SR2: new showcase file, measured on this tree; CV11 examples step 2 (hob landings): the stove to the free west end of the oven bank, between two 400 mm counters (was 6b7465f7); RM9.45 round 4: half-up net rounding (was bc9c9712)
  ["86c46b0f9a0f6a659dac7e18c7c0e874cedb527107fcfe364f1431d8f7a48c60", "examples/showcase/cafe-bakery.arch"],

  // RM9.438: example source edited (was 34ea0345); RM9.299: condenser, dishwasher, fridge redrawn (was 4eed0e3d); RM9.299: vanity redrawn (was 3cb8c464); RM9.299: the bidet redrawn (was ce3110e0); Net stamp precision (was ce3110e0). net room stamps and basis note (was f71e0122); SR7.1a: `dims auto walls`, with the overall dims and the south jamb chain kept by hand; balcony pieces moved south (was 1c8ee8e3); SR7.37 (was c2d865d0; label mask); SR2: new showcase file, measured on this tree; folding_screen footprint was transposed (SR2b review) (was 6875ae3c); CV11 examples step 2 (hob landings): a 400 mm counter between the stove and the oven; the oven and microwave 400 mm along the run (was 23ac1b97); RM9.45 round 4: half-up net rounding (was 91c69802); folding_screen footprint was transposed (SR2b review): `rotate 90` added (was 6875ae3c)
  ["cb47d9a5cb192da53a53b91ee1ac72691bcf3efcf215ab47ed7c1f90929fb67d", "examples/showcase/city-apartment.arch"],

  // RM9.519: a double door is walked by its free leaf, five `circulation` values; its start door changes, and the kitchen route's extra 100 mm is the room's representative cell moving one along (was 95042c99); RM9.438: example source edited (was 330b8458); RM9.299: dishwasher, fridge redrawn (was 008ddfd0); RM9.299: bunk_bed and crib redrawn (was bb73aa8a); RM9.299: the bicycle redrawn (was 310ea148); net room stamps and basis note (was 3ba4f14f); SR7.1a: `dims auto rooms`, with the street-side dims kept by hand; garden pieces moved clear of the chains (was 2dc4b6ac); SR7.37 (was 62335792; label mask); SR2: new showcase file, measured on this tree
  ["8c0e12f9e2d95bfc2a69268269a462c98914923ab88b679e24850d123b8d7fe1", "examples/showcase/courtyard-home.arch"],

  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 91c3a002). net room stamps and basis note (was 0a602fe6); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was db65ff0c); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 628a5ef4); SR7.73: lounger drawn along its length (was df64c6e5); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 0912d24a); SR7.37 (was 0dbfd664; tag fill and label mask); SR2: new showcase file, measured on this tree; CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was eeb0c4d8)
  ["b30109efca34fac918ac34df42c611f005c8ebb42093fc46f2c004d83b57631a", "examples/showcase/drafting-sheets.arch"],

  // SR2: new showcase file, measured on this tree; RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was cd4f5362). net room stamps and basis note (was 1f4a71b3); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 7f1a20d5); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was bfc43aff); SR7.73: lounger drawn along its length (was 9b01af9b); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was a8561e09); SR7.37 (was 972da9f1; tag fill and label mask); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 5008a9c6)
  [
    "7f28799e13cc9570adc2571f9d7e87d39bca30ea73140c5dce2b20217cd3c1e7",
    "examples/showcase/drafting-sheets.blueprint.arch",
  ],

  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was fce3b93f). net room stamps and basis note (was d916c49f); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 0e0485e4); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 5489b174); SR7.73: lounger drawn along its length (was 5437aee8); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was a4beca2a); SR7.37 (was 14904264; tag fill and label mask); SR2: new showcase file, measured on this tree; CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 5dc7440e)
  ["a29729b72c07ddef7ea42b5e0693d9549d9be28d26064dd947a3d3ec2c647cca", "examples/showcase/drafting-sheets.dark.arch"],

  // SR2: new showcase file, measured on this tree; RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 6fa2e562); Net stamp precision (was 6fa2e562). net room stamps and basis note (was bcb4553f); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 57b5800e); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 2bb6eb0c); SR7.73: lounger drawn along its length (was a5f4d0e3); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 196e86df); SR7.37 (was a6150940; tag fill and label mask); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was d87474ee); RM9.45 round 4: half-up net rounding (was d0715b5b)
  [
    "54e75c6eb25fc21c04fac104259fada903899f72ee1cfa899cf1969a270d8d07",
    "examples/showcase/drafting-sheets.materials.arch",
  ],

  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 4678d85d). net room stamps and basis note (was 37ad37e0); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 8fec2183); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was a654638e); SR7.73: lounger drawn along its length (was ff15286a); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 35af4f7f); SR7.37 (was 6b5cc3a2; tag fill and label mask); SR2: new showcase file, measured on this tree; CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 40a5bfaf)
  ["ca8eedb9eb9a3f1553fdd4f7d15eab8129c2700423e00a27e91b2387193dab06", "examples/showcase/drafting-sheets.mono.arch"],

  // SR2: new showcase file, measured on this tree; RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 16efdcc4). net room stamps and basis note (was e3190045); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 363e17f0); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 77556c4d); SR7.73: lounger drawn along its length (was 4b7fa2ab); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 9ade50cb); SR7.37 (was 77b7a1fb; tag fill and label mask); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was b8f4856f)
  [
    "df0907892934263d67ec32a2760ee6ffd41df8074a20debdeb7a8c7e0fabce46",
    "examples/showcase/drafting-sheets.presentation.arch",
  ],

  // SR2: new showcase file, measured on this tree; RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 6aba76a8). net room stamps and basis note (was 07ff37d4); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 46155d99); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 8f6c88e8); SR7.73: lounger drawn along its length (was 54c46efe); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 1f4fbb09); SR7.37 (was 07fde798; tag fill and label mask); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 6f75b7ed)
  [
    "6be1348e6ff1349d9c4c6bdf8a524bc5afac44e7178011b36f0a4e45311996ed",
    "examples/showcase/drafting-sheets.rendered.arch",
  ],

  // SR2: new showcase file, measured on this tree; RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was a749d4c0). net room stamps and basis note (was 2db768ab); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was e343573a); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 0cd344e4); SR7.73: lounger drawn along its length (was ec3a4418); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 72136a1e); SR7.37 (was 59bf4eba; tag fill and label mask); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 6ec7c392)
  [
    "7c4437e99b3b30e951c60a5022381cb32eaf8c41c9148a50e2441a94cf1e98c5",
    "examples/showcase/drafting-sheets.theme-from.arch",
  ],

  // SR2: new showcase file, measured on this tree; RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was b24128d3). net room stamps and basis note (was aa1655d8); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was eff91b73); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 93251928); SR7.73: lounger drawn along its length (was 94a608bc); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was dba31cd3); SR7.37 (was 54a22336; tag fill and label mask); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 7928cfa9)
  [
    "b87003b5cc23bdadb573cfc9ab9e8b3352d2b719e157c153d1011ac2bdd98429",
    "examples/showcase/drafting-sheets.theme-override.arch",
  ],

  // RM9.299: fridge redrawn (was ae036a3e). net room stamps and basis note (was 4907f8d6); SR7.1a: `dims auto all` replaces the hand dims; two trees smaller and moved clear of the chains (was 8444f5c7); SR2c: new showcase file, measured on this tree; re-measured after review round 1 (quay stair, core doors, balustrade a partition)
  ["7d6609852a31ab5814328cdfdc8dab1af162d50e6e0dd4396695ae6f1c8bb756", "examples/showcase/ferry-terminal.arch"],

  // net room stamps and basis note (was 848f4163); SR7.38 (was c73f0e2b; thickness figure outside its unchained wall); SR2: new showcase file, measured on this tree
  ["bbf1c984ff87b61236077b584152d045d54400aed0187bc237b2159056811613", "examples/showcase/first-room.arch"],

  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 835da8c9). net room stamps and basis note (was cc477f1c); SR7.1a: `dims auto rooms`, with the overall dims and the garden jamb chain kept by hand; terrace set, lounger and motorcycle moved (was 66e25b3e); SR7.73: lounger drawn along its length (was 32856312); SR7.37 (was 1b205086; label mask); SR2: new showcase file, measured on this tree; CV11 examples step 2 (hob landings): the fridge-side counter 400 mm (was 600), the stove 200 mm along, a 400 mm counter before an 800 mm sink (was 1000) (was 7161e5ea); writes `slide`: measured at `1e80c1e6b` for test/slide-both-byte-identity.test.ts
  ["f071aba65e71973564159434603d87275d9631706a4eaab6a6e906e3e0c42571", "examples/showcase/garden-cottage.arch"],

  // RM9.299: fridge redrawn (was 8a2d4f86). net room stamps and basis note (was 1907b70b); SR7.74a: garden-courtyard's raised bed and slide moved off the overall chain (slide turned) (was 4877f365); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was 8598636c); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 9a0362f3); SR7.1 (was 2d2ec221; chains stand off the building, not the ground); SR7.37 (was f71aacc2; label mask); CV13 (was 54adc1b8): example source edited (chairs added)
  ["5845f0d3682e756f0c48a8d9cfb283dbee2e38d79e1c9e9be35c3728323e1b82", "examples/showcase/garden-courtyard.arch"],

  // RM9.299: fridge redrawn (was a334e747). net room stamps and basis note (was 85f34624); SR7.1a: `dims auto all` replaces the hand dims; two west trees smaller and moved clear of the chains (was 16174e47); SR7.37 (was 66eda22a; label mask); SR2: new showcase file, measured on this tree
  ["5bcb330a39d05ab62bba24ea05cc6e02bac9e9d7bd3ace97b87ae796e8c4bcd7", "examples/showcase/health-centre.arch"],

  // RM9.299: dishwasher, fridge redrawn (was d3cf8af6); RM9.133: balcony rail written out on its three free sides, none along the door (was a84c5015); Net stamp precision (was 6799f296). single rounding of room stamps (was a84c5015); net room stamps and basis note (was 043613a0); SR7.1a: `dims auto all` replaces the hand dims; the balcony's bistro set stands on the outer strip (was 20efc1a2); SR7.37 (was cfb882a2; label mask); SR2: new showcase file, measured on this tree. RM9.45 round 4: half-up net rounding (was f9989af0)
  ["4c4b7093f6ec6d185dec080d2f8f57cde2ef054697814f4cd9f635f09fc87736", "examples/showcase/kit-of-parts.arch"],

  // SR7.1a: `dims auto all` replaces the hand dims; the balcony's bistro set stands on the outer strip (was 2aabec00)
  [
    "fa24218d2719a00f5c887083c2813f625b31a4e15363201547ad3ef1488fb785",
    "examples/showcase/kit-of-parts.arch (no world)",
  ],

  // RM9.299: dishwasher, fridge redrawn (was d3cf8af6); RM9.133: balcony rail written out on its three free sides, none along the door (was a84c5015); Net stamp precision (was 6799f296). single rounding of room stamps (was a84c5015); net room stamps and basis note (was 043613a0); SR7.1a: `dims auto all` replaces the hand dims; the balcony's bistro set stands on the outer strip (was 20efc1a2); SR7.37 (was cfb882a2; label mask); SR2: new showcase file, measured on this tree. RM9.45 round 4: half-up net rounding (was f9989af0)
  ["4c4b7093f6ec6d185dec080d2f8f57cde2ef054697814f4cd9f635f09fc87736", "examples/showcase/kit-of-parts.inline.arch"],

  // SR2: new showcase file, measured on this tree
  ["3a82849517b2be87feaacf26f839adb6cc2a4ce37dc5ce0f48b50fc5be1b2dab", "examples/showcase/lib/bathrooms.arch"],

  // SR2: new showcase file, measured on this tree
  ["55be5f354a09b0b6515210be793da674401a7937cf007072e502e61516a5e0f6", "examples/showcase/lib/furniture-sets.arch"],

  // SR2: new showcase file, measured on this tree
  ["5e2a982bff2bf07b886814c479afddd7eca4ad23d2b138b0381a55bf12ca9165", "examples/showcase/lib/kitchens.arch"],

  // RM9.299: fridge redrawn (was ab9bf8a5); Net stamp precision (was 68dd8974). single rounding of room stamps (was ab9bf8a5); net room stamps and basis note (was bb81252a); SR7.1a: `dims auto all` replaces the hand dims; section A lengthened; three chairs a reading table; the room label placed (was 33ab4ccb); SR7.2: upper storey drops the lot line and its frame (was 02a33d4c); SR7.37 (was 757767d0; label mask); SR2: new showcase file, measured on this tree. RM9.45 round 4: half-up net rounding (was b8b0bc48)
  ["fea2963c3ded2b7ab068626ecc150591d444a7eec93fd1f2e1b651baf04fcad7", "examples/showcase/library-pavilion.arch"],

  // RM9.438: example source edited (was bb22ad57); RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was df63aca9). net room stamps and basis note (was a907341f); SR7.1a: `dims auto all` replaces the hand dims (was 77bcc192); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 2021a6aa); SR7.32 (was ef2b5e8a; re-taken in review: the in-line infill drawn its own length); SR7.37 (was 536fdcf6; label mask); SR2: new showcase file, measured on this tree; CV11 examples step 2 (hob landings): a 600 mm fridge and sink (were 700), a 400 mm counter either side of the stove (was 1c774ce9)
  ["848a7c7dd640740fda8d7ae029e2ccb2a199f2650e6c4f439c3288100c05a102", "examples/showcase/renovation.arch"],

  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 27899b44). net room stamps and basis note (was fa8e1259); SR7.1a review of the dims auto showcase: the car 150 mm west in its drive, off the site line (was 6da9b624); SR7.1a: `dims auto all` replaces the hand dims; sections A and B lengthened; car, gate, two trees and the dining set moved (was 5d158a8d); SR7.76: the island's hob plate stands a pan landing (HOB_LANDING_MM) from its end (was 2b4d62bf); review of #1152: two stools on the hob-free half of the island (were three, one across from the hob); dims comment made exact (was 0e97ba07); SR7.73: lounger drawn along its length; the kitchen cooks on an `island` where a `bar_counter` stood in, its wall hob and hood gone; dims comment corrected (was de50df0b); SR7.2: upper storey drops the lot line and its frame (was d06a82fd); SR7.37 (was 739d0f70; label mask); SR2: new showcase file, measured on this tree
  ["662f32808d4200ddbb586ef41000f848ac6f3cb9bd060b765cd10ba4d70757cd", "examples/showcase/riverside-house.arch"],

  // RM9.299: fridge redrawn (was 6294fee6); RM9.299: the bicycle redrawn (was 70350e50); net room stamps and basis note (was be73bb4f); SR7.1a: `dims auto all` replaces the hand dims; a bicycle 100 mm nearer the street (was 002760cc); SR7.2: upper storey drops the lot line and its frame (was f605e64f); SR7.37 (was c02d25fe; label mask); SR2: new showcase file, measured on this tree; SR7.8 (was 24041f74 on main): example source edited, separate chairs drawn twice round dining_table (W_SEAT_DRAWN_TWICE, SR7.8): the four chairs round each ground-floor dining_table removed; the old source gives 24041f74 with the rule out of LINT_RULES and 105cf44f with it
  ["16d6229c3762f1c29d4596a0ac195d99d07ef5d77925755cf1ef9a0a185e21bb", "examples/showcase/row-houses.arch"],

  // RM9.469: rack, two pods, one WC moved off columns (was 2254dad0); RM9.299: dishwasher, fridge redrawn (was fc7069f8). net room stamps and basis note (was 40aac189); SR7.1a: `dims auto all` on A2 landscape (was A3) replaces the hand dims; its W_DRAWING_OVERFLOW is gone (was f1c37768); SR7.1e (was ed9d92cb): the sheet fit now reserves the margin its axis bubbles take past the `dims auto` chains, so `describe().sheet.drawing_fits` is false and `W_DRAWING_OVERFLOW` reports 110 mm down, as much as its A3 page grows (it grew with no warning before); SVG and lint() unchanged; SR7.37 (was fc41587c; label mask); SR2: new showcase file, measured on this tree; SR7.1h (was 9aefcf06): the `W_DRAWING_OVERFLOW` message text reworded (the overrun is what is drawn beyond the building's outer faces; no margin gives way first), still 110 mm down
  ["d1c4d7eb39e30517a6ece17ccc95ee7e1e3b81f117448cd0a29fbd52e20181fc", "examples/showcase/studio-office.arch"],

  // net room stamps and basis note (was 32dad3e2)
  ["a5707603286515132e9d1bdc2fd68d8e371a79cc3886324c4eb08fbb107bd0d3", "test/fixtures/axes-grid.arch"],

  // new fixture, see the header of test/import-module-lets.test.ts; #367, see test/byte-identity-baseline.ts; new fixture, see the header of test/while-byte-identity-baseline.ts; #367, see test/byte-identity-baseline.ts; net room stamps and basis note (was ce81264e); #367, see test/byte-identity-baseline.ts
  ["1fcb35a67ad17035f6b2f02b2fe4508af217fde6dcc08bc04a9d5bfd69bc94f5", "test/fixtures/chain30.arch"],

  // net room stamps and basis note (was b6b2c4f4); SR7.37 (was 8318594d; tag fill)
  [
    "134a5edba3bb9b7091a4fcedd9be36279f8d1320cd9ec2a772a15f6ea204a20d",
    "test/fixtures/corner-window/corner-window.arch",
  ],

  // net room stamps and basis note (was 9f4ad453)
  ["a4a7b007c232ef42667a781ebf313e013320275a4757a757b45c1bc520afa173", "test/fixtures/dense-bays.arch"],

  // RM9.299: fridge redrawn (was 25edd3ce); Net stamp precision (was 7691c3fa). single rounding of room stamps (was 25edd3ce); net room stamps and basis note (was 1601b5f0); SR.15 (was 344ce7a8); AL6: a new row; E.18 (was 46d130d3), see test/byte-identity-baseline.ts
  ["e13a79fe567db37046aeb1459bf6a10d463573e0e4e5e9a903c857c1480765a4", "test/fixtures/dense-office.arch"],

  // net room stamps and basis note (was 33a377ed); re-measured for PS2.4, see the header of test/import-module-lets.test.ts; re-measured, see the header of test/while-byte-identity-baseline.ts
  ["4fe9279ce5da8a45169e71793bfb6c14068dafca84e41bed7d95321cb2f6f702", "test/fixtures/diff-a.arch"],

  // net room stamps and basis note (was 1d4aaeba); re-measured, see the header of test/while-byte-identity-baseline.ts
  ["8b352d9814ec1434d329b6d8c5dc1a5882c3bef22180bbca9975c8a44fc049e6", "test/fixtures/diff-b.arch"],

  // net room stamps and basis note (was e5bebcb2)
  ["bc43392433c02b2d05e3b50f423a493071bd0f8c1788bd19ca10d8d897bc2ef3", "test/fixtures/diff-circ-a.arch"],

  // net room stamps and basis note (was e52a2d0d)
  ["18c3cf510f585a3ad7a8187ad0510f3c98b87410b14e98d9d4dd35b04924eeb9", "test/fixtures/diff-circ-b.arch"],

  // net room stamps and basis note (was 757e8cea); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 055a1379); SR7.37 (was 179bce35; label mask)
  ["b42feceb3890f3743475638b1b0a182ba05e2542b722bf158ea7ad165530aa54", "test/fixtures/gaps/gaps.arch"],

  // net room stamps and basis note (was 23d883d8); new fixture (B1), see the header of test/import-module-lets.test.ts; new fixture (B1), see the header of test/while-byte-identity-baseline.ts
  ["d79c1bbb7cfba5015694247f6792edb60d2482538d410e45f15f17cb1218761f", "test/fixtures/lock-before.arch"],

  // net room stamps and basis note (was 8a18c466); new fixture (B1), see the header of test/import-module-lets.test.ts; new fixture (B1), see the header of test/while-byte-identity-baseline.ts
  ["6470c8ca56441c5fe55f7b0bc4fdce4ce2da48d8cffe23ed66b38dc0b2f44930", "test/fixtures/lock-partition-moved.arch"],

  // net room stamps and basis note (was 5178ac32); new fixture (B1), see the header of test/import-module-lets.test.ts; new fixture (B1), see the header of test/while-byte-identity-baseline.ts
  ["4a3b7f0a004e6ab484ee669708f2a64c3f6e07a8bd4928ef472243987684b9a8", "test/fixtures/lock-window-moved.arch"],

  // net room stamps and basis note (was 3c4ca1f8); new fixture, see the header of test/import-module-lets.test.ts; PS2.11e, see the header of test/import-module-lets.test.ts; AF9 (was 81ef92c3): `W_DOORWAY_BLOCKED` on d_d gains a maybe-incorrect move to `at 1570` (its position alone) in lint(); SVG, describe() and the diagnostics are unchanged, and with that fix taken out the old digest returns; new fixture, see the header of test/while-byte-identity-baseline.ts; PS2.11e, see the header of test/while-byte-identity-baseline.ts
  ["f934032f9bbe548604eb56b70e9471d09c91c0647207d3514c53d72d7c00fe9c", "test/fixtures/off-path-bypass.arch"],

  // RM9.72's acceptance fixtures (declared roof planes), new files: measured by this digest body on the card's branch, since no earlier `src/` parses their plane clauses. No existing row moved.
  ["7e02a0b4300c5317c2d5c71cc98f2517190ede7692dba9d206997e8b6504f810", "test/fixtures/roof-planes/entry-canopy.arch"],

  ["4bc73e0e392d3bf36fb76d4455a40d9db85197c9af46c30cba60948d29315675", "test/fixtures/roof-planes/gable-room.arch"],

  // RM9.210, taken on the card's branch; no existing row moved; measured at c53a24b53
  [
    "5fda283e4179dae1a69a3d5322bf2f66d73368cb44d3ad70e4386d4476471b9b",
    "test/fixtures/roof-planes/measured-living-room.arch",
  ],

  // net room stamps and basis note (was 9ab39419); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 7894657c); re-measured, see the header of test/import-module-lets.test.ts; PS2.29: message text only, same code, same span; re-measured, see the header of test/while-byte-identity-baseline.ts
  ["821338154783c54020a76c14e5379bf272ea9083ae1c4bdb461421879595a899", "test/fixtures/schedule-sheet.arch"],

  // net room stamps and basis note (was 0a55c674); CV-F1 (was f3f86bd0): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["2d8efdce98892518cd26625dc6c68d984d296d126374fe1cf93a3d11b12cfc9f", "test/fixtures/section/marks.arch"],

  // net room stamps and basis note (was 13b94a1b)
  ["26c58f07943d2a8c94f9bd245d7d6663d7dbd1f419ceeab4830a2c0fac6fc53c", "test/fixtures/shared-grid/shared-grid.arch"],

  // net room stamps and basis note (was 560030a5); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 08e703cd); SR7.1+SR7.38 (was 2c4d21fa; chains off the ground; thickness figure outside); SR7.37 (was 897cb42b; tag fill and label mask)
  ["31fdd59ab04ca85d828cca8c71577ac843d08fd4696ee55486890d7b75eb9134", "test/fixtures/sheet-text/sheet-text.arch"],

  // net room stamps and basis note (was 336af332)
  ["86961eef77df1f470d139fd310208c676224176e96e25ebda65231677a24a2f8", "test/fixtures/slab-clear/levels.arch"],

  // net room stamps and basis note (was 00da85f6)
  ["065fe3fdf04851b6813c11db93514a2f56c323f96fb8aa9d28487897c69e9ee5", "test/fixtures/slab-clear/single.arch"],

  // net room stamps and basis note (was 13122e9c); new fixture, see the header of test/import-module-lets.test.ts; #367, see test/byte-identity-baseline.ts; new fixture, see the header of test/while-byte-identity-baseline.ts; #367, see test/byte-identity-baseline.ts; SR.15 (was 5104211c); #367, see test/byte-identity-baseline.ts
  ["e7e9ea55219ba15cfdf493c37e53ad1020ca1cfb24e390be276d7b4b18c39447", "test/fixtures/star30.arch"],

  // RM9.438: lint gains W_FURN_CLEARANCE (was 9cf9db2b); RM9.299: fridge redrawn (was 770d2088). net room stamps and basis note (was 8aeccb10); new fixture (PS2.77), see the header of test/import-module-lets.test.ts; RM1.3a, see test/byte-identity-baseline.ts; RM1.2a, see test/byte-identity-baseline.ts; RM1.2a review, see test/byte-identity-baseline.ts; RM9.2, see test/byte-identity-baseline.ts; SR7.1b/SR7.1e (was 68492d11): the fixture now carries 3000 mm eaves, since eaves out to 2000 mm fit once the sheet fit reserves only what the layout places around the drawing; its source and upper storey moved with them, and its `W_DRAWING_OVERFLOW` now quotes 14200×13200 mm against 20025×12150 mm, 1050 mm down, as much as its upper page grows; with main's fixture (1000 mm eaves) put back, this branch gives 99862f75, in which neither storey warns; SR7.1h (was 6de92a33): the `W_DRAWING_OVERFLOW` message text reworded (the overrun is what is drawn beyond the building's outer faces; no margin gives way first); its numbers and every other diagnostic unchanged; CV11 (was 81704863): W_HOB_NO_LANDING registered; new fixture (PS2.77), see the header of test/while-byte-identity-baseline.ts; RM1.2a, see the header of test/while-byte-identity-baseline.ts; RM1.2a review, see the header of test/while-byte-identity-baseline.ts
  ["3302ed7123b0bd6d87fbc8b4bafe2c75f84bc0a0483dbd7bb9514141fa6d5cac", "test/fixtures/storeys-eaves-overflow.arch"],

  // net room stamps and basis note (was 0cc9b782)
  ["5654674bdec5df43b945cb89c0bfdd99b6dc6e64ee235ad976927d53c0ee9a5e", "test/fixtures/wall-closure/annex-garage.arch"],

  // net room stamps and basis note (was 4ba3a56b)
  ["667548115b384b2a44b4e1358f175cadb0d34068c90e63de22f5e5bea9add30d", "test/fixtures/wall-closure/annex-porch.arch"],

  // net room stamps and basis note (was 96be1fd8)
  [
    "af70c2f171a8e8f7b8b1f3f3b2cf3ccaafc18c7461a6b839891cdef397a95d53",
    "test/fixtures/wall-closure/not-boundary-wall.arch",
  ],

  // net room stamps and basis note (was fe296e92)
  ["692d41643167f965d0a9a9c755a23e49c12f2565e07a5992c4e0bb6ae686cc90", "test/fixtures/wall-closure/not-fence.arch"],

  // net room stamps and basis note (was 37b6b432)
  [
    "b70325de47ac21807e11a59169cc72d5763337e47aa628ee136e2d21f1d85a58",
    "test/fixtures/wall-closure/not-free-standing.arch",
  ],

  // net room stamps and basis note (was 1bc3a623)
  [
    "ca3f8787dce1efca5f6ace3fdaec1b5f39e3194bf7b7d2bbc75b9c9a423436f3",
    "test/fixtures/wall-closure/not-garden-wall.arch",
  ],

  // net room stamps and basis note (was 859c140e)
  ["09a267a128412824d927d6bb7ed4da4077a5bdfc83e4780314754f08dede1b6e", "test/fixtures/wall-closure/not-parapet.arch"],

  // net room stamps and basis note (was 2c2f8ffe)
  [
    "1e494d56415368ae52a4ee6a5620d6d29671a79484803feafe692f35450047de",
    "test/fixtures/wall-closure/not-roof-terrace.arch",
  ],

  // net room stamps and basis note (was ebbd2dcc)
  ["374e2a82ba103c693877d8a07105888032a228901993004b01709efa65764785", "test/fixtures/wall-closure/open-ring.arch"],

  // net room stamps and basis note (was 966eed64); SR7.37 (was b9512ce7; tag fill)
  ["3aed9e3916d60de103a6f4f9ff67640683ae4538d674b5ee05e84545ab6c8547", "test/fixtures/window-kinds/window-kinds.arch"],

  // re-measured for PS2.4, see the header of test/import-module-lets.test.ts; RM9.2, see test/byte-identity-baseline.ts; was 05693d9e. D27: this plan's stair stands in no wall, so `bounds()` reaching its break line widens the drawing 156 mm. Only the SVG, the Scene and the overlay moved: with the old ones put back the old digest returns.; re-measured for PS2.4, see the header of test/while-byte-identity-baseline.ts
  ["21c4b504af358718519aea5578a13c3a441ea218c01732f688c8cafff5059d1c", "test/fixtures/zones-levels.arch"],

  // net room stamps and basis note (was 392675a2); re-measured for PS2.4, see the header of test/import-module-lets.test.ts; re-measured for PS2.4, see the header of test/while-byte-identity-baseline.ts
  ["765e742eb1654f83f553e480944b676eca5a4ca9e758d683bdeb68deb125a2ed", "test/fixtures/zones-wings.arch"],

  // net room stamps and basis note (was 07995653)
  ["d337c30863b6fa49153709bd8040af20ae9c909454d99f27a3466440d57c505d", "test/recovery-corpus/attached.arch"],

  // single rounding of room stamps (was ec668c04); net room stamps and basis note (was 1b10115f); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was db090e0b); SR.15 (was 46e1dfe1); PS2.74: the frozen clinic gains W_ACCESSIBLE_WC_SIDE_WALL, see the header of test/import-module-lets.test.ts. RM9.45 round 4: half-up net rounding (was cb8a5f59)
  ["ec668c04ae35258788c0374c32ffe3378cf2688a2d819815c79b5705e0df695e", "test/recovery-corpus/clinic.arch"],

  // net room stamps and basis note (was cd44f311); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was dd084498); RM9.424: the corner of two walls is mitred (was a87f36ff); RM9.460: bbox_outer follows the drawn corner; owner agreed 2026-12-25 (was 7faad0c0)
  ["ab47e6b06764b66476b422fb2220c317e21e677df9917bfacfae8274c6f59b39", "test/recovery-corpus/materials.arch"],

  // net room stamps and basis note (was 90631722)
  ["d79c84a2c4f12e11aa44d7a8be88a11329d9d5f17bb1175b8eb05b98f874baaf", "test/recovery-corpus/parametric.arch"],

  // RM9.438: lint gains W_FURN_CLEARANCE (was 1c832c85); RM9.299: fridge redrawn (was f33d2325). net room stamps and basis note (was 717178d9); PS2.11e, see the header of test/import-module-lets.test.ts
  ["cf29579b2e7c1212501d8e8765f49abf930b43321a4400904123757423fdae24", "test/recovery-corpus/studio.arch"],

  // RM9.299: fridge redrawn (was e675c101); Net stamp precision (was 144ca41c). single rounding of room stamps (was e675c101); net room stamps and basis note (was a6d9d6ac); RM9.6 CV08 (was 776d912f): lint() gains W_SEAT_FACING_WALL x4 (this copy keeps the sofa the example turned)
  ["2ba32fb845e652017a5a73f4cbe3c7047e111924bbac2ab2d20545e4a4e4b404", "test/recovery-corpus/terrace-row.arch"],

  // net room stamps and basis note (was 03129395); PS2.11e, see the header of test/import-module-lets.test.ts; Re-measured 2026-10-18 (PS0.7): a copy of `examples/themed.arch`, the same cause and value.
  ["15fd06ad46fbc80f52c3ecfccbffa784e1cb7862180bb1e4dbc2a59b04d1cd81", "test/recovery-corpus/themed.arch"],

  // RM9.438: the suggested shower stands clear of the basin (was 367887b6). net room stamps and basis note (was 8065e049); re-measured for S2 (#362): `W_STAIR_TOO_STEEP`'s hint reworded, nothing else; was 2102a710477b9a23e3eb5a99256840119629b128297515d9603ec459c800ff99; RM1.3a, see test/byte-identity-baseline.ts; RM1.2a review, see test/byte-identity-baseline.ts; RM9.2, see test/byte-identity-baseline.ts; RM9.6 CV14: W_STAIR_NO_VOID reports this plan (was ea270416); CV-F1 (was 98124d8d): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["64704cb678fd6193b81215ec080ac8a5c5337f9a1cf1774bfb4fde911be8b7cb", "test/recovery-corpus/two-storey.arch"],

  // single rounding of room stamps (was c3d281ef); net room stamps and basis note (was dfa69983); CV11 (was a0f32331): W_HOB_NO_LANDING registered; CV11 (was eaf13d29): the Kueche hint now says the landed set's check spent the clearance allowance (landing-unverified), not no run here. RM9.45 round 4: half-up net rounding (was e7e473cb)
  ["c3d281efcd35d9f62c9971cab495217f4de83bfd9e709b2e94c66dffcef28710", "test/stair-facts-fixtures/haus_winders.arch"],

  ["ffd6838397e46cf3c96b41cb00a4fc55f9d3839b9f962646bb3e41b219b5e799", "inline:datum-and-theme-from-once"],

  // net room stamps and basis note (was a8af51b7)
  ["d205d0499ea6a8354e1bde82e5f3842c160024a06c8ce0dbfda3f6225f40e8ac", "inline:datum-ground-words-as-names"],

  // net room stamps and basis note (was 66c3434b)
  ["6bb5f5cf51abad8251ceeefb94174e96161741034da69b6cb0f1ebe8cef317d8", "inline:datum-words-in-storeys"],

  ["70496488c3153bd5982e9be5770077e4b146b760676c63302e9bf01cea4ec705", "inline:every-setting-once"],

  ["94ca7c5a7baff9ee7ce3ade1a6e19a6abbd1bbec566f2ebadac1198da1c699b0", "inline:legacy-polygon"],

  ["d51ca0acf3bdda76d06bf1f9d638ba1a3ad75bb89b227cabb3197e2d304788fe", "inline:retaining-mirrored-component"],

  ["f75455e2e91674a16b11f41051f3e8d98c3bcb8e00c2296c8c10ae99f52491c6", "inline:retaining-other-head-clauses"],

  ["743490bde0ac12c2683b5e691e8628f3d6ec4d3df5b019ab8ba6214edbf3fe1c", "inline:retaining-pairwise-walls"],

  ["6932234f59c0307335266330d1ea907517ed4e576637793c16393b0bf283f77c", "inline:retaining-words-as-names"],

  // net room stamps and basis note (was ed16822e)
  ["e30e92ada691e721016bf3428bb9e613b6ee85486aefc47ce0c43eeb8373f350", "inline:site-and-heights-without-the-forms"],

  ["591559a784a2ca9b99743a1282a7e970931a81b5ea2ec70742da87525f5b384c", "inline:site-datum-level-and-ground"],

  ["9e75af4cd194f7b490ecc719cfe578cc3be3237ee82451cbdda7aa46f1682624", "inline:site-datum-no-street"],

  ["44a1da9d0dfec716b79a4f2261b0a893a43a6ebd4f62cb757cf024633f92f2e1", "inline:site-datum-words-as-names"],

  // net room stamps and basis note (was 76952cfe)
  ["20a89a29a0c0bace50c4a7c6f514bd52a99025c6f8a37732739e209b8e28753c", "inline:site-every-field-storeys"],

  // net room stamps and basis note (was 91d8d46e)
  ["8a60d0e831f390d2e2096558de7c7f8ed700c601387d1351920d1f186a76fc38", "inline:site-street-rule-fires"],

  // net room stamps and basis note (was f427f010)
  ["a872a51cdc5be41ab22223161eb509aa09042e89e205073a17153ac6b257aa4c", "inline:site-street-south-turned"],

  // net room stamps and basis note (was 84a24569); PS2.11e, see the header of test/import-module-lets.test.ts
  ["9b28603c677428ebcdbdbdef008a65e4bab54d99e8341b75a64642ea1b11d293", "eval/faults/blocked-doorway.arch"],

  // net room stamps and basis note (was a6b4816b); PS2.11e, see the header of test/import-module-lets.test.ts
  ["f6a73b0a53b94c70f65697d2cfaefa4e1dbdf76281274f527bbab8a19fbf2ab6", "eval/faults/combined.arch"],

  // net room stamps and basis note (was 20190dd1)
  ["967b43f06cf645f2573a64da0c070f139a3e22b034fc9db8d0317c0c3475b572", "eval/faults/furniture-through-wall.arch"],

  // net room stamps and basis note (was b213f8bb)
  ["e2f0339fd667c0fb4f48ff0ef6106a9ed7f4093d46d2385645f690777cbcafce", "eval/faults/off-wall-door.arch"],

  // net room stamps and basis note (was 43fb1307)
  ["f9bacff6744869c593495aeaf70bbad14fd83120ea1f6ac68b707689c0a93377", "eval/faults/off-wall-opening.arch"],

  // net room stamps and basis note (was 49231dd8)
  ["d7d4661ff74975a2165205c68bc0d9f10d8e7ead04c17322e2674408cd84caae", "eval/faults/off-wall-window.arch"],

  // net room stamps and basis note (was 03b236fb); PS2.29: message text and the new door-id hint of W_SWING_OBSTRUCTED, same codes, same spans
  [
    "7c2981396af8b782810c0102809a9682c75bdb4db0639e2e76e46649b701e48f",
    "eval/fidelity-plans/capped-wet-room.laundered.arch",
  ],

  // single rounding of room stamps (was 7525664f); net room stamps and basis note (was 6846f91e); Net stamp precision (was 25f8d4e2)
  [
    "7525664fdfbc475e349688370a01847126943c7d26483d31e7a1c29a9e19ded8",
    "eval/fidelity-plans/four-bed-cap.laundered.arch",
  ],

  // net room stamps and basis note (was 5c98e61c); #367, see test/byte-identity-baseline.ts; CV-F1 (was 5ccd03f6): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  [
    "6e8ae65bfd5460f13e0b71a9c735ca3055b193bf18ce2b8e6b6f739ac7e790ee",
    "eval/fidelity-plans/min-bedroom-flat.faithful.arch",
  ],

  // Net stamp precision (was caf68eb8). net room stamps and basis note (was b5df0a5a); CV-F1 (was 144db7eb): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns. RM9.45 round 4: half-up net rounding (was 18a797c5)
  [
    "caf68eb87bb0adc1656ebc9fc14291568e9fe4f87385d81cbafa5d1e5526efd7",
    "eval/fidelity-plans/min-bedroom-flat.laundered.arch",
  ],

  // net room stamps and basis note (was 08052b9b); CV-F1 (was bd25f8cb): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  [
    "c90343386ad0401fd4dc52357c14783b264e00e5ce8db0a0791c5e1c50cab3da",
    "eval/fidelity-plans/over-programmed-flat.laundered.arch",
  ],

  // Net stamp precision (was f5f8e225). single rounding of room stamps (was fc39790a); net room stamps and basis note (was 5b189415); CV-F1 (was b12281ae): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  [
    "fc39790ad0866896d9ed268fbe8457374d96851b050197467ffffa494363c75d",
    "eval/fidelity-plans/two-bed-min-area.faithful.arch",
  ],

  // single rounding of room stamps (was 72254b54); net room stamps and basis note (was 5d728d9e); Net stamp precision (was eee85c23)
  [
    "72254b54feb01c6d6db6a523968090e011b30647624b6912476497d1fa019726",
    "eval/fidelity-plans/two-bed-min-area.laundered.arch",
  ],

  // net room stamps and basis note (was 29e4afbf); CV-F1 (was df29e492): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  [
    "c1426b13fafdc78a243d7ab69df80af192ae687450b7ef0289ec2433e01e155e",
    "eval/fidelity-plans/wide-doorways.faithful.arch",
  ],

  // net room stamps and basis note (was 5299e8a6); CV-F1 (was 5e6c84fb): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  [
    "3402f681ffa3c1539560e5264060501a1b581b3aedb320b17ee02ccbe900f23c",
    "eval/fidelity-plans/wide-doorways.laundered.arch",
  ],

  // net room stamps and basis note (was 8c08093c); CV11 (was d92fb8bf and 3809f585): W_HOB_NO_LANDING registered
  ["c452bc67828c096a39d7bb8402e03f6e464936c9b8eb5eb696fcc860fad284c4", "eval/goldens/accessible-bath.arch"],

  // net room stamps and basis note (was 569cf7c8); CV11 (was d92fb8bf and 3809f585): W_HOB_NO_LANDING registered
  ["90fe151efd6e436f2acb7c809e3ef408bc81a55f6497e45e9adc0d087ad629b9", "eval/goldens/accessible-flat.arch"],

  // net room stamps and basis note (was fcc465ad); PS2.11e, see the header of test/import-module-lets.test.ts
  ["0beb00aa8d53097b094015641cf405ffc51906c0d8e73ffed9ca0d0d53cdb591", "eval/goldens/against-wall-bath.arch"],

  // Net stamp precision (was 1e39bd2b). single rounding of room stamps (was d0cdcc64); net room stamps and basis note (was 3c33e40f); RM9.6 CV13 (was 9be77fd0): W_TABLE_NO_SEAT reports its table (a table in a home's day room with nothing to sit on); with the rule taken out the old digest returns
  ["d0cdcc6424ae2919c8b662dbe1e8331ec6326aa218f126df7dffde2d2e51085f", "eval/goldens/anchor-furniture.arch"],

  // net room stamps and basis note (was 658dd5a6); PS2.11e, see the header of test/import-module-lets.test.ts
  ["617ce2770236f6bb3cb5f7c17985c8fa7e7491266392a2f407fddd466f7d3864", "eval/goldens/attach-openings.arch"],

  // net room stamps and basis note (was 6b6a7e99); RM1.4: snapping is now reported (eval golden, not edited: W_GRID_SNAPPED x2) (was 4271ab6f); RM1.4: the W_GRID_SNAPPED span points at the written value (was a85eb29f); steps 465 -> 593, +128 = two DIAGNOSTIC_STEPS; CV11 (was 8c685c18): W_HOB_NO_LANDING registered
  ["2dd3b1c94834fe56f913b8d569de45d9c535352989f0be2b1d2ec5c0c7542916", "eval/goldens/bungalow.arch"],

  // single rounding of room stamps (was 3724a180); net room stamps and basis note (was 478f5aab); PS2.11e, see the header of test/import-module-lets.test.ts; CV-F1 (was 36b588ea): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns. RM9.45 round 4: half-up net rounding (was ff0a845b)
  ["a7ccfca0f1d7b647a3504844afa39ad7eef477cbc234da93405395640563ac29", "eval/goldens/compact-studio.arch"],

  // net room stamps and basis note (was 03c83efb); SR.15 (was d9b566a0); PS2.11e, see the header of test/import-module-lets.test.ts; RM1.4: snapping is now reported (eval golden, not edited: W_GRID_SNAPPED x2) (was b84aa455); RM1.4: the W_GRID_SNAPPED span points at the written value (was e036e8fc); steps 284 -> 412, +128 = two DIAGNOSTIC_STEPS; CV-F1 (was 5a5529c3): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["c8a9da404d055a30e123def89980244de52c81aea6a8b2dfc44626414788a13b", "eval/goldens/core-and-shell.arch"],

  // net room stamps and basis note (was 5e37da59); PS2.11e, see the header of test/import-module-lets.test.ts; CV11 (was a26077dd): W_HOB_NO_LANDING registered
  ["fc95c51a41b795eb80ac4c0bf40825b7d0da14b3cace9c95b73fcfe95bed02c2", "eval/goldens/dims-auto-cottage.arch"],

  // RM9.299: fridge redrawn (was 312847c1); Net stamp precision (was c781142d). single rounding of room stamps (was 312847c1); net room stamps and basis note (was adf155f3); PS2.11e, see the header of test/import-module-lets.test.ts; CV11 (was 34aeb256): W_HOB_NO_LANDING registered
  ["dd437cf1323e197bef04b07bdcf468b6f9cce0856919675bb555b6b569449275", "eval/goldens/galley-kitchen.arch"],

  // net room stamps and basis note (was f0b3fd0f); #367, see test/byte-identity-baseline.ts; CV11 (was 432dd9f0): W_HOB_NO_LANDING registered
  ["a7b3ecdc3e464a43f00a52bd3e0247e0ed6889e121f3a20e98ce18225daca46e", "eval/goldens/l-shaped-flat.arch"],

  // net room stamps and basis note (was e7c677f4); CV-F1 (was 1a973564): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns; Re-measured 2026-10-20 for PS2.19 (`describe()` only: "Open Office" reads `office`) and again for PS2.18 (`lint()` only: the kitchenette's daylight warning declines); see the header of test/import-module-lets.test.ts.
  ["f394aabe8b4a39dc550664503f87cb696134bb27f429996408675bfbdb922a70", "eval/goldens/office.arch"],

  // net room stamps and basis note (was 8884aa13); CV11 (was 63b2581c): W_HOB_NO_LANDING registered
  ["0f64c0a0516dd18e74f7444d7001d963219213b7d53414b56bf7ffa8d6764fa6", "eval/goldens/open-plan-loft.arch"],

  // net room stamps and basis note (was 08e6ae57); #367, see test/byte-identity-baseline.ts; RM1.4: snapping is now reported (eval golden, not edited: W_GRID_SNAPPED x1; steps 439 -> 503, +64 = one DIAGNOSTIC_STEPS) (was 01663fc8); CV-F1 (was 9def9ad2): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["6f0bea0ee8fa5a9fc77bba7c1784f4c80112dc408632e9d91f9bc7c329b1bd1c", "eval/goldens/reception-suite.arch"],

  // Net stamp precision (was 2b373eee). single rounding of room stamps (was 77457feb); net room stamps and basis note (was 2533aaeb); CV11 (was e4eec5ae): W_HOB_NO_LANDING registered
  ["77457febe1ff4821f7899bcbe084b1375699367e66acdb1fea53ff31123dc64a", "eval/goldens/relational-studio.arch"],

  // net room stamps and basis note (was d60c4a28)
  ["9d273c352fca9afad0b8187f8f09899c7cd36451199bbd2be27f94ba01ba7f0e", "eval/goldens/scripting-units.arch"],

  // Net stamp precision (was 3ac49247). single rounding of room stamps (was 0d6cb81a); net room stamps and basis note (was 2760820b)
  ["0d6cb81a6a118b56fdffcad61ecfe06a24a6a8fd8250bf4ff47d528762db1359", "eval/goldens/sized-bedrooms.arch"],

  // RM9.299: fridge redrawn (was b9aec50d); Net stamp precision (was 9a3a5caa). single rounding of room stamps (was b9aec50d); net room stamps and basis note (was 2511975d); PS2.11e, see the header of test/import-module-lets.test.ts
  ["701f4a735a021b7c4431e45ae5dec4e055ae346dd1926f6aa3d63a9ab4648a5c", "eval/goldens/sized-kitchen-flat.arch"],

  // RM9.299: fridge redrawn (was 23e512a1). net room stamps and basis note (was 91dc14b9); RM1.4: snapping is now reported (eval golden, not edited: W_GRID_SNAPPED x1; steps 325 -> 389, +64 = one DIAGNOSTIC_STEPS) (was d129cf5e); CV-F1 (was 8991b392): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["387742a2399f2bd52a51874546e89ad08d23a2013eb65efc277feb0c03c88503", "eval/goldens/sized-office-mix.arch"],

  // RM9.299: fridge redrawn (was c4a3f22b). net room stamps and basis note (was 8d6896db); PS2.11e, see the header of test/import-module-lets.test.ts
  ["6de77e3d38b7a1e4abc4860e5e5f0cda8365e9fe46aaa6d66ceeb252f79441c1", "eval/goldens/sized-wet-room.arch"],

  // net room stamps and basis note (was de82e3e6); re-measured, see the header of test/import-module-lets.test.ts
  ["8c2005bcb8f883157bba82d621c2289f3bd515123406351cab46c4380e2eb003", "eval/goldens/strip-attach-clean.arch"],

  // net room stamps and basis note (was 3f4df475)
  ["96e675ed7af30b91846458e7827eea187198ff48c02e318a8571bc1472492088", "eval/goldens/strip-corridor.arch"],

  // RM9.299: fridge redrawn (was 627e3d8e). net room stamps and basis note (was a2bbd5ab); SR.15 (was 03d290c7); PS2.11e, see the header of test/import-module-lets.test.ts
  ["ab24c116ab676c522c580364203dd0a1b86d2ca2481626520e44e54618edce20", "eval/goldens/three-bed-2bath.arch"],

  // Net stamp precision (was bd45306e). single rounding of room stamps (was 931439dd); net room stamps and basis note (was c0d88bc6); CV11 (was f080683e): W_HOB_NO_LANDING registered
  ["931439dd0c739e954ba79a5723c552119047042b4dcdd794d6a2a1e945147b91", "eval/goldens/two-bath-flat.arch"],

  // net room stamps and basis note (was 2b1b6de5); CV11 (was fdabacbc): W_HOB_NO_LANDING registered
  ["cd4d436c3d42988f559f77668bb9d5d8062d569c30433d4af9352d1e6de4ea53", "eval/goldens/two-bed-hall.arch"],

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

  // net room stamps and basis note (was f03bc7c4); RM1.2a review, see test/byte-identity-baseline.ts
  ["1f5f72afda9a329ef169721c9e88379733918555818ce98a58cbf5f541819b11", "quarter-turn dir up, height 2750"],

  // net room stamps and basis note (was 575e7d3d)
  ["4f6a20821e86f3e3bedacbe9b9fbe7f39558b65eefb0261cda02686d6053bcc0", "quarter-turn dir up, no height"],

  // net room stamps and basis note (was 0010b137); RM1.2a review, see test/byte-identity-baseline.ts
  ["4f92e648aeea334f63149f5993eff1994007622d41950ce522b5a9f788d28178", "quarter-turn placed mirror x"],

  // net room stamps and basis note (was 098ea766); RM1.2a review, see test/byte-identity-baseline.ts
  ["ff0334b3172532141cf03afb7026bb96ef8d017a38862f85a8cbbbf77f651d63", "quarter-turn placed rotate 90"],

  // net room stamps and basis note (was 7060bc12)
  ["9849da4088a7ac924d2989c16e6c9a385d682b94cd764c97aa618c61110558e0", "quarter-turn winders 2 dir up"],

  // net room stamps and basis note (was bf9b930f)
  ["f29e101753a061c6ebbd4d4cc3cd5d3e31f71a5238f7cd98a96ee78dd1a54dc2", "quarter-turn winders 3 dir up"],

  // net room stamps and basis note (was 8c5c3956)
  ["2f441c96715e78143e10e085c5e8e8bfb14ea5dd512a2b32d30eeab39d0699d7", "quarter-turn winders 4 dir down"],

  // net room stamps and basis note (was aa6a4038)
  ["3e29f171f45aad6694eb61fe77964f73c21bc505bbb0be1c5ede037da663762d", "quarter-turn winders 4 dir up"],

  // net room stamps and basis note (was 74feebbd)
  ["a929757c3ea70013bd680ab2211eedd571bc1100c0274a1c76a79302a7892cf3", "quarter-turn winders 4 dir up, height 3300"],

  // net room stamps and basis note (was 8f1462ad)
  ["587b83156cf67058b90401cb472e8002b48c3711120999d981eeac091c0daed6", "quarter-turn winders 4 placed mirror x"],

  // net room stamps and basis note (was e513ae9e)
  ["3810150ec86c0cecbabb75b7342570ff019aad343616e70d6502a387286daffa", "quarter-turn winders 4 placed rotate 90"],

  // net room stamps and basis note (was a22660a6)
  ["f2920fa9a1193fba271d89eee69ea40a715e3324e9bd6584157674cdfde69544", "quarter-turn winders 6 dir up"],

  // net room stamps and basis note (was 5f83d96b)
  ["ecb242c80ffc97da55ab106a2857a27a66eec7e92562192920b82e32d46339f4", "quarter-turn winders 8 dir up"],

  // net room stamps and basis note (was 9eeca3bb); RM9.2, see test/byte-identity-baseline.ts; RM9.6 CV14: W_STAIR_NO_VOID reports this plan (was abf61c08)
  ["a8df104898c068cfb13958995b01404c2f71da7c50efd159f129901fe19cf699", "shaft winders 4, up below and down above"],

  // net room stamps and basis note (was 5c125fe8)
  ["b8e592db2050b759fd1657cea349ca628cff7f79811ade93cb75f453c3f8873c", "short-axis dir down, height 2750"],

  // net room stamps and basis note (was 37b618a7)
  ["262ea9521de5727cc4302e4d3fa3505a758c48d1617788d1cd94b882f59c3e30", "short-axis dir down, no height"],

  // net room stamps and basis note (was 8c319638); RM1.2a, see test/byte-identity-baseline.ts; RM1.2a review, see test/byte-identity-baseline.ts
  ["bf85a39a7bade24d15d8c466638839173207abbb0acff0d06f73c494cc6b10ff", "short-axis dir up, height 2750"],

  // net room stamps and basis note (was 713c5c9e)
  ["2efade350eaad7da85d5bc501ca50ccba4caa5857164205a4f5a3031006f0c1d", "short-axis dir up, no height"],

  ["de5ce4aec8964ac8e0b33ff7707e7a064c6761811ab56d82fbb10b2b861df455", "table:arc-openings-plans#BAY"],

  [
    "99cd4bdf4374d924901c0244458c8bffa6aacc15b6fc97c813bd6e992b933da0",
    "table:arc-openings-plans#STRAIGHT_ROWS[inline:corner-window]",
  ],

  [
    "137492fcc11aba9ff25744d683689c07770ab45c430c4d3c035f6b49c97e8ab7",
    "table:arc-openings-plans#STRAIGHT_ROWS[inline:every-window-kind-straight]",
  ],

  // RM8.8d: three openings off their slanted walls' lines now cut them right through (was 473d24ba; with the cut back at the opening's own point it returns)
  [
    "bf6fe941ba27930877539ab0022e6fa23aaa19b58b97579112e69c7f61c5cebd",
    "table:arc-openings-plans#STRAIGHT_ROWS[inline:oblique-wall]",
  ],

  [
    "7ddbd45baaa9a3e8d779454a4f1c8bcf8c092167aa25e3b618d04485f22210e3",
    "table:arc-openings-plans#STRAIGHT_ROWS[inline:straight-runs-of-a-curved-wall]",
  ],

  ["4de8d34bb497a03596031ff657623b0ec2a737dabe330d6cbcbe68824b36b47c", "table:corner-window-plans#ABSOLUTE"],

  ["9bb9b3c1cb2c6e0f93678a623a6315dba2474dd3be6eaf6ab02b328ddc2d89f6", "table:corner-window-plans#CORNER"],

  [
    "23cb4be263ba5f0760407228d6d96388778e3a8adccc2157e4a6750223250031",
    "table:corner-window-plans#CORNER_INLINE_ROWS[inline:open-whole-and-narrow]",
  ],

  [
    "2432fad95be97aa74af3faf05d9f9dc2a6b3b24b9d13c414c4395e7e328d599a",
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

  [
    "23b036ade852751fb34f09f73e043ec083031d21a5db90e7bfccb9bf5bebbee0",
    "table:corner-window-plans#CORNER_INLINE_ROWS[inline:windows-on-edges]",
  ],

  [
    "d69b38ef719ca5fa5014e0d3500d4c05018fafd03decfcc53c00072a6b5f25fe",
    "table:corner-window-plans#CORNER_INLINE_ROWS[inline:windows-through-a-frame]",
  ],

  [
    "2a4f7f04446519312a69fc92ed5f6d21fb598b7f867649d3d57386668dc598e9",
    "table:floor-materials-plans#FLOOR_MATERIALS_INLINE_ROWS[inline:floor-old-words-rendered]",
  ],

  [
    "a325f8f5f352ae83d09a3d12eab2784d118a44204625230928d56aaec08dd8a7",
    "table:floor-materials-plans#FLOOR_MATERIALS_INLINE_ROWS[inline:floor-words-as-names]",
  ],

  [
    "7faef8d7e6177ccc68d667f44eb477543b247b4692c8c85adb2a01b75bbe5a7e",
    "table:floor-materials-plans#FLOOR_MATERIALS_INLINE_ROWS[inline:outdoor-old-kinds-rendered]",
  ],

  // net room stamps and basis note (was 996428ef); `centreline_at`, see test/byte-identity-baseline.ts; `W_SWING_OBSTRUCTED`'s hints name no `<wall>` on a derived wall (#401 residue): lint text only; PS2.54: `lint()` gains one `W_DOORWAY_BLOCKED`, its dining table 250 mm off a door's face (300 from the wall's centreline, on the old datum's edge); SVG, `describe()` and diagnostics unchanged. PS2.69: `lint()` gains one `W_EXIT_APPROACH_BLOCKED`, its sofa 400 mm inside the living room's 900 mm exterior door over 250 mm of it (under the 914 mm clear floor); nothing else moved. SR7.8: `lint()` alone gains `W_SEAT_DRAWN_TWICE` on the chairs pulled up to a 900 x 900 `dining_table`, whose symbol draws its own four (relations: one chair; frames: two in each of the eight instances, sixteen). SVG, `describe()` and diagnostics unchanged; with the rule taken out of `LINT_RULES` the branch gives the old rows again (relations dceaf3d1, frames f3805544).
  [
    "cfd8b96d1bdba81800f1ca402c46698e0fbb7fe7e5488c3cecc4dc1e7e36c4a5",
    "table:furniture-relations-plans#FURNITURE_RELATION_PLANS[0][1]",
  ],

  // net room stamps and basis note (was 43c846c8); PS2.29: message text only, same code, same span; SR7.8 (was f3805544), see test/furniture-relations-digests.test.ts
  [
    "4e4a06a1e7a0027ac900ef92ec041d554f8ed3ff3d6514c9503d8b1e1748e7cc",
    "table:furniture-relations-plans#FURNITURE_RELATION_PLANS[1][1]",
  ],

  // net room stamps and basis note (was bf2afb0a); seat hint reworded (red team round 1),; `centreline_at`, see test/byte-identity-baseline.ts
  [
    "71e57f41005df9efcc9fe08a65801dd59b3b8545e573795ca7a725ad8c1bd403",
    "table:furniture-relations-plans#FURNITURE_RELATION_PLANS[2][1]",
  ],

  [
    "77a135b355d61ee48ed2f265c7dbb99da75edcb9ab381ead6c615e4cf8facd39",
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

  [
    "34066543a6040d3ed2f234abe339606a414c7536f8ec38bc9675f47824a0044c",
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:floor-on-the-next-line]",
  ],

  [
    "41a561930cc003f2e70984d71246eaff037136a89b547359beebbe11f4666001",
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
  [
    "817493ffbe786e673553f91240749e2925069d15247889fdfd920aa23643c6ae",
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

  [
    "7cebac34ffea8e8b664c07aaaf2236fe8b62835cfad21842c76859d2218ab045",
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:hidden-word-as-names]",
  ],

  [
    "4148c1d6cfb7d9393bfd980f5c0f4b7f8cd64a1059547163c437fa843c149b1d",
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:mirror-macro]",
  ],

  [
    "1ffaebadefaa8822cf0d694bce68a1d1fea5d1728a01a9f256536633da650a37",
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:mirror-on-the-next-line]",
  ],

  [
    "56f97dfa22b6cd4db3bf3447492d270e7f2316e37a32792214d7089de0055966",
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:mirror-place]",
  ],

  [
    "f4ec341222a35ef788a8d4d8187f4bad9c6cc9e9229c12d224423412a2c72f6f",
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:mirror-word-as-names]",
  ],

  [
    "0cac1acc5e24b45201264f82c7832209bc281e2640e94f93d2dbd228f29785d8",
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:overlap-no-grid]",
  ],

  [
    "c78cc29240264624be579ec776c50da50ea0b7835388ad2698a076ce4ce18436",
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:overlap-past-the-grid]",
  ],

  [
    "2578deefd23d40ae1980c3d6c4eefb94e94d8096694e1be01e9530aaa58e0bb3",
    "table:helpers/rectilinear-rooms-law#INLINE_ROWS[inline:clauses]",
  ],

  [
    "8e970d70e8e94b23f126dfed4a21cbd0370c8287f5b31829901e62cd33853077",
    "table:helpers/rectilinear-rooms-law#INLINE_ROWS[inline:door-beside-excepted-L]",
  ],

  [
    "eb8270d5381d6bdc2d00c4ea51d9d2afa7268701b5af627f4764edbd523608d3",
    "table:helpers/rectilinear-rooms-law#INLINE_ROWS[inline:door-positions]",
  ],

  [
    "05c53e9aad6a01848c5e726121f148d899dc288ea14b39545d46882742809bab",
    "table:helpers/rectilinear-rooms-law#INLINE_ROWS[inline:door-refusals]",
  ],

  [
    "4f919d38018e7ca1433d802f79ccd8031c27afb8c5da1eab189e5860d72e05cf",
    "table:helpers/rectilinear-rooms-law#INLINE_ROWS[inline:except-slanted]",
  ],

  [
    "003aa83ad23fc80edd1db9fe108ec57de155a9c5a11d1175db0ee804ea805d06",
    "table:helpers/rectilinear-rooms-law#INLINE_ROWS[inline:issue-hybrid]",
  ],

  [
    "e824ff960798eb7cf695cb7ccdbb5a1f63a7622d79eb9c27b0cb27c764dcd848",
    "table:helpers/rectilinear-rooms-law#INLINE_ROWS[inline:typed-walls]",
  ],

  // net room stamps and basis note (was 021a86ea); CV-F1 (was d98dae7a): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["142584166597851b38bab888d2d4530eadc8fb8a17a18517413d6f1faf059923", "table:open-crossing-plans#FLUSH[0][1]"],

  // net room stamps and basis note (was a6f1495e); CV-F1 (was 8ffa05c8): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["a820031b38d08338ea2a7a7e166f947f559ed3548c5af0e9c06229ea0fa866e3", "table:open-crossing-plans#FLUSH[10][1]"],

  // net room stamps and basis note (was 24c51767); CV-F1 (was a4c0f984): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["6896813e706270b3b63be633ed2bdca9247d4666f1dfd9a4f939d40b12f8c3fc", "table:open-crossing-plans#FLUSH[1][1]"],

  // net room stamps and basis note (was 2a501667); CV-F1 (was 83a6e877): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["80e13c24c3275dec013b6d490887166e2328df6b124945275d810906fe16d121", "table:open-crossing-plans#FLUSH[2][1]"],

  // net room stamps and basis note (was eeedcaa6); CV-F1 (was 01609ebd): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["988cb74066032c394994c1c321fe19d1ac085037561682c10beb1135f3f47d08", "table:open-crossing-plans#FLUSH[3][1]"],

  // net room stamps and basis note (was c66350f2); CV-F1 (was 1689fbad): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["71950ae5d5403bbbbaacdcd2654fd4ae4c362a59fdc5263d046f736d0af7dcb7", "table:open-crossing-plans#FLUSH[4][1]"],

  // net room stamps and basis note (was 38247ede); CV-F1 (was cd44cfff): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["289fe60697e8880e48252e2256f1f7f1a66fe98508244937dd5eed2a81a7e9a0", "table:open-crossing-plans#FLUSH[5][1]"],

  // net room stamps and basis note (was cdd40b6e); CV-F1 (was 1fe71128): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["81ad1ea4c26dfb7e5342dfddd3802a8ed28fcdde2344d41b48a60cf8182f5707", "table:open-crossing-plans#FLUSH[6][1]"],

  // net room stamps and basis note (was 0286333c); CV-F1 (was cc034f7e): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["42c63bf6fc7830df7573f5fad400fe86070b7621eea78299dce1b68ffabd926c", "table:open-crossing-plans#FLUSH[7][1]"],

  // net room stamps and basis note (was ebcf80e7)
  ["16bdace761fc305e17d21176ac704f64209d01417eac721df73bc7e58bed1f42", "table:open-crossing-plans#FLUSH[8][1]"],

  // net room stamps and basis note (was 700af7f1); CV-F1 (was 812e65c5): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["fc21293c0cf10ad2f0e0a392b484ea79c09de46930c5c038e60ceca881754081", "table:open-crossing-plans#FLUSH[9][1]"],

  ["bc56b34410ace7f9d5bcd364f1dff0f5fcd2c0b271f4494a3dba9371d6515b21", "table:open-crossing-plans#FOUR_OPEN"],

  ["07e4ceae0fe9efb89e79fc3de97952de57feb92e8b58158a8f9a5bec8296e138", "table:open-crossing-plans#FOUR_OPEN_PLACED"],

  ["0009c3b5a0666df55d7a18821d17f08403a9c1198bd99730ec47edb025b3d235", "table:open-crossing-plans#NIB.acrossLine"],

  // net room stamps and basis note (was a80f92c3)
  [
    "59fb6044cb3eac9bb693d559e898295bc4152411166be7dce86b6ee5366b8c9c",
    "table:open-crossing-plans#NIB.acrossLineNarrower",
  ],

  ["0c44951840aa9a46ccd8f48f618bb7d8e786a27a8b7ef6c14645439b0e572023", "table:open-crossing-plans#NIB.byPoint"],

  // net room stamps and basis note (was f5a70b89)
  ["27c2b55b86cf688774bf00ccb2604672b9967b38391741dfc3088e6678c4c586", "table:open-crossing-plans#NIB.byPointNarrower"],

  // still refused, and `W_SWING_ROOM_NOT_ADJACENT` no longer follows the refusal (#401 residue); AF9 (was ac0fea08): the refusal gains a maybe-incorrect move fix, `at 1632.5 from start`; with it taken out the old digest returns
  ["7f10eb9d7f700523b46a683ed2952666a829249373a244f2abe038d2562a1a9f", "table:open-crossing-plans#NIB.closed"],

  // still refused, and `W_SWING_ROOM_NOT_ADJACENT` no longer follows the refusal (#401 residue); AF9 (was 894a64b8): the refusal gains a maybe-incorrect move fix, `at 1632.5 from start`; with it taken out the old digest returns
  ["23f56a8d98643ccd2f4cac2f5cfa1dfa09fb8c84cd8eea177f42ba37cf968293", "table:open-crossing-plans#NIB.narrower"],

  ["93c25ed9069c75bf7edcba9fa81783a792790129e6032c3c5693cbb8f80c11a0", "table:open-crossing-plans#NIB.pastTheEdge"],

  ["60bd86b53314d8bde7b18c63bd689952270b3a845b924b5429d0b64df90e670a", "table:open-crossing-plans#NIB.whole"],

  ["60bd86b53314d8bde7b18c63bd689952270b3a845b924b5429d0b64df90e670a", "table:open-crossing-plans#NIB.wholeWritten"],

  // still refused, and `W_SWING_ROOM_NOT_ADJACENT` no longer follows the refusal (#401 residue); AF9 (was 8b652497): the refusal gains a maybe-incorrect move fix, `at 560 from start`; with it taken out the old digest returns
  [
    "69900e8e55bf459092d87ab9200d203e4a8eb5479c0bd03f87f3b24d5d2fd684",
    "table:open-crossing-plans#NIB_HOSTS.stemAtFreeEnd",
  ],

  [
    "37245de2b4c49fc59cb906adcc9fa789756e27f03bf20827026a6af8672df81b",
    "table:open-crossing-plans#NIB_HOSTS.stemAtWall",
  ],

  [
    "c7ecd874bc673720edbbf760ddf077d4afbccd3dd99fe83902c585999b0f820b",
    "table:open-crossing-plans#NIB_HOSTS.stemByPoint",
  ],

  [
    "e4ed167e4efbada3c9fe793c51fd532eb3c94b0afacdd3362b4a1153b199fa9b",
    "table:open-crossing-plans#NIB_HOSTS.stemByPointOver",
  ],

  ["029f7e27926deaf120d40fe537b9efed499ec7ab70e19807eb5eec091054963d", "table:open-crossing-plans#NIB_HOSTS.stemClear"],

  [
    "b8288503d9379bbec2e0d37c628f4be42b22ec8bbf6df91493db78a435b6c8c1",
    "table:open-crossing-plans#NIB_HOSTS.stemFromFreeEnd",
  ],

  ["e00f44de58dea5815b00a42232d13beedf7790fb06f74a00d1018126c5ba3a1d", "table:open-crossing-plans#NIB_HOSTS.under"],

  // still refused, and `W_SWING_ROOM_NOT_ADJACENT` no longer follows the refusal (#401 residue); AF9 (was 67631e9c): the refusal gains a maybe-incorrect move fix, `at 1850 from start`; with it taken out the old digest returns
  [
    "d11c86aac016c9ff1613fc2a243d94e7dcaa42596de926db1987d87941aa2109",
    "table:open-crossing-plans#NIB_HOSTS.underNarrower",
  ],

  ["c44ce562526dca2736f37bfdf6e118e935f648454aac16f6e6307a179c1e69ad", "table:open-crossing-plans#NIB_HOSTS.underOpen"],

  ["624d3b9d2e2d290da81089bcc79a1d2c4bc25fb1eccc5bffeb3f3a534477c033", "table:open-crossing-plans#NIB_PLACED"],

  ["69b5e929d557bae1e72c0132dedcd1cfee3acb274abc3fd9676263ac780ef05e", "table:open-crossing-plans#THREE_OPEN_PLACED"],

  // net room stamps and basis note (was c287dad1); CV-F1 (was e89d040b): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["b4146a0753f030f52e974f8c924bbfe97d0a240cfae30e35ed54bde4fa4740f0", "table:open-crossing-plans#UNMOVED[0][1]"],

  // net room stamps and basis note (was b5dee64b); CV-F1 (was 7bbebfa5): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["a1572b7c7860fbe4c2d9dfca3bbd95f2b84f63a4df2f0a222a09cd8ad2d95f55", "table:open-crossing-plans#UNMOVED[1][1]"],

  // net room stamps and basis note (was 0700e992); CV-F1 (was cbfd782f): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["04f029b76c8cfbe4731351ec2d986f4525a11a2965fe7b9ea7e079563a29b02c", "table:open-crossing-plans#UNMOVED[2][1]"],

  // net room stamps and basis note (was 5705e661); CV-F1 (was 45f54c9e): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["deed2d8862b30ff80f75b74cf66901f659377251058317b46f064d3ec9093e1f", "table:open-crossing-plans#UNMOVED[3][1]"],

  // net room stamps and basis note (was 13ffcf3d); CV-F1 (was b063a68e): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["1522a3c674d6436bedcca41577b3c66c188792fe10b5e662d842365f5d0f61ec", "table:open-crossing-plans#UNMOVED[4][1]"],

  // net room stamps and basis note (was 61c8f0c1); CV-F1 (was feb4d99b): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["c968edb7aac1cb22e85396cd67730c370229e751974206279c65b49573aa06e1", "table:open-crossing-plans#UNMOVED[5][1]"],

  // net room stamps and basis note (was fd9f696d); CV-F1 (was d8516588): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["ed94d0de80c982e7bba8e308609ba01c6731031f68f1559a1a304c07d73322f2", "table:open-crossing-plans#UNMOVED[6][1]"],

  // net room stamps and basis note (was d7d72933); `centreline_at`, see test/byte-identity-baseline.ts
  [
    "aaf83a11d0810b9a0bbd3d6541534beb16299b72e91a74faacbfc8f364c5e1fb",
    "table:openings-between-plans#OPENINGS_BETWEEN_PLANS[0][1]",
  ],

  // net room stamps and basis note (was ed32136b)
  [
    "41c48aa4bcc4b1f20e1dda4dae0984af00445c498fce6364f5d798a2f1a54f71",
    "table:openings-between-plans#OPENINGS_BETWEEN_PLANS[1][1]",
  ],

  // net room stamps and basis note (was d0465c15); PS2.29: message text only, same code, same span; `centreline_at`, see test/byte-identity-baseline.ts; AL3a: SVG only, see test/byte-identity-baseline.ts
  [
    "1950813ad5caae9b1b7c570c0932da158a195716d348ff7db32c143ea6c68d93",
    "table:openings-between-plans#OPENINGS_BETWEEN_PLANS[2][1]",
  ],

  // net room stamps and basis note (was ac27ff05); `centreline_at`, see test/byte-identity-baseline.ts
  [
    "fc34cc55838967e0e99c39f8e25b2052d8da695850210f45a59f9a38cd2b8637",
    "table:openings-between-plans#OPENINGS_BETWEEN_PLANS[3][1]",
  ],

  // net room stamps and basis note (was a0ad0823); `centreline_at`, see test/byte-identity-baseline.ts
  [
    "85cfe7180801a1199ea45ec90201e3351ab322c4e806a2f27df83c3a1b75c465",
    "table:openings-between-plans#OPENINGS_BETWEEN_PLANS[4][1]",
  ],

  // AF9 (was 8f8d8a2c): the no-position `E_OPENING_DATUM` gains a placeholder fix, `E_OPENING_NIB` a maybe-incorrect move to `at 650 from start`, and the window's `E_OPENING_NO_SHARED_WALL` a placeholder fix and a hint that no longer offers `between` (which a window cannot take); with those fixes taken out and main's hints put back the old digest returns
  [
    "6c8ac9bf441b747bfc7f34df2b3e60b0f3ff3b56f13115d5dee3a663b9eabb3b",
    "table:openings-between-plans#OPENINGS_BETWEEN_PLANS[5][1]",
  ],

  // net room stamps and basis note (was e8cc696a)
  ["b3673593302c05e9ade8c6e4cd0b00563334b5ce48bbbce775218f9354ab0ba3", "table:rectilinear-rooms-plans#COMB_PLAN"],

  // net room stamps and basis note (was 62946cee)
  [
    "b229bafbf59ca1fb429b448f0c313e3bc4808cc1ba1a3cb186a504814a913f29",
    "table:rectilinear-rooms-plans#INTERLOCKED_PLAN",
  ],

  // net room stamps and basis note (was 5f2d0bbf)
  ["b022b21048e56b8de7e49f0482b051f1361763a61e23a05be570265e9c8c3b02", "table:rectilinear-rooms-plans#ISSUE_PLAN"],

  // net room stamps and basis note (was 8cf9a11a)
  [
    "c47717416d0954cf16695be25f768d4e9d6220cc142c33bf62b6e20b408a30eb",
    "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[10][1]",
  ],

  // net room stamps and basis note (was 70d9682e)
  [
    "66e6d9cee8eb634ae69cbf03a0d57350f74027fcd655011288a76919779808fe",
    "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[11][1]",
  ],

  // net room stamps and basis note (was 0f051e46); `centreline_at`, see test/byte-identity-baseline.ts
  [
    "2d9267520b700e62da1ffa63c00a852ac940023f643fe711ad42ff552abf54a4",
    "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[12][1]",
  ],

  // net room stamps and basis note (was 4fcb697a); `centreline_at`, see test/byte-identity-baseline.ts
  [
    "6b47e52878435a1a25fadf9f6b5f9ac57f65feca6d9d1abc2d1fa756dc9cd351",
    "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[13][1]",
  ],

  // net room stamps and basis note (was 7f8fd6e2); `centreline_at`, see test/byte-identity-baseline.ts
  [
    "019ccebb2d4684de2ddaeede8579428d6fc1d644a0d5c6ed2297b06424db1cdc",
    "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[14][1]",
  ],

  // net room stamps and basis note (was 39215ac1)
  [
    "5fd35cfc83882b2ffd16eefdc7bf001826f2c2059acee393c818de82d4a691f8",
    "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[15][1]",
  ],

  // net room stamps and basis note (was 8b299f20); RM9.6 CV08 (was 816e177d): lint() gains W_SEAT_FACING_WALL (its sofa, `anchor bottom-left flush` at rotate 0)
  [
    "a11a43b6519fd0688b40f1b6aa4b2ce3ba292c77e35ae341811a24e8e706154c",
    "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[16][1]",
  ],

  // net room stamps and basis note (was 46f0683f); `centreline_at`, see test/byte-identity-baseline.ts
  [
    "25f8cf57005e99c18df0bf56cb7c448cdeeb47cb29976c3ec539e39770a3ca46",
    "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[17][1]",
  ],

  // net room stamps and basis note (was 0e3c48a4)
  [
    "d323196be6030a93395a8cce964ce95f7960f705d14400fbff0b2bf081544258",
    "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[1][1]",
  ],

  // net room stamps and basis note (was 88304076)
  [
    "871ef7c50078f983ae4e062e3f6115eba21efbb4e8e4001516dfbcd1cd9aedf2",
    "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[2][1]",
  ],

  // net room stamps and basis note (was 797dbf8b)
  [
    "b623ece8b2ca1e495c79dd5289d9b080cb91fba7ffc603140f2d609731a8e0af",
    "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[3][1]",
  ],

  // net room stamps and basis note (was 3a73d893)
  [
    "0584db965c549a34be56449a3e1d6e54998a3136709d61b2e6c0f8cf78b37115",
    "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[6][1]",
  ],

  // net room stamps and basis note (was 95511dfd)
  [
    "a991e5e39886fa73f387777c5dbbc6afe2c2281982e178c1b7a4dd00aa8de6a8",
    "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[7][1]",
  ],

  // net room stamps and basis note (was de0183f0)
  [
    "9fbfaa6bf5824ffe443c21c8613dade5768ffcde2913a058e2673c11c9fb38c2",
    "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[8][1]",
  ],

  // net room stamps and basis note (was 818566c7)
  [
    "1f96bdf04bb7acec002f3bf23fcd67fcd07f43fcdd0eb5b7c1686f79ef3afb18",
    "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[9][1]",
  ],

  // net room stamps and basis note (was b0e71529); PS2.29: message text only, same code, same span
  [
    "f9511d53104e4783997f4e03db2e2f9c6800d329444a4cfe4db4697f7d407109",
    "table:segment-select-plans#SEGMENT_SELECT_PLANS[0][1]",
  ],

  // net room stamps and basis note (was 1f3887ca); H1: lint() gains W_EXTERIOR_RING_OPEN, true of this plan (an L on two of the room's four sides closes nothing); take that one diagnostic out and the digest is the old b084b3a9…; SVG, describe() and compile().diagnostics did not move. PS2.29: message text only, same code, same span
  [
    "95bc7ec52d5f6995e860a4b31542a9cd5df5d76a60b89338378d818306d6e4f5",
    "table:segment-select-plans#SEGMENT_SELECT_PLANS[1][1]",
  ],

  // net room stamps and basis note (was 0e9ba98a); PS2.29: message text only, same code, same span
  [
    "a71971af60f942c362a99e5e4f9d1b72215023aa8a94774a804a5f7b0d30ecf3",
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

  [
    "c4f48e50c9b0273b4ae6eba8dd01359108e022d6e51190456dbfafd293e8b02e",
    "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-a-placed-wall]",
  ],

  [
    "6683b15ddf327a6b87f756c3cfd78aa956238b5ccd1334fbb6bd2a09ee15aa5d",
    "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-a-room-named-axis]",
  ],

  [
    "37a680123c7ea03942d990e10ea8c0ebb339b7a403d8e12193633b58bf725566",
    "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-at-axis-the-binding]",
  ],

  [
    "75cbbbc1436ac3118237fddee426f4e8b6033a79e3c138362860c3d9ac0c4008",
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

  [
    "49e43a79241a523443875421b5c9dd88c2c8b41868a4ae0cb7ec68f75157c0d3",
    "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-keep-on-a-wall]",
  ],

  [
    "314f8a53b552adfcd12243fbad0c58efb7be004a2a0fe974bb36b37911e591ae",
    "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-keep-unknown-label]",
  ],

  [
    "e281fe670e21173f4800e7c2f8305faaa5f22f78fa57d57bc2c0e6634c84ad1d",
    "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-the-word-as-a-name]",
  ],

  [
    "f4fa99537518ae6fce12d8a70d1a39002bc34facef432a91207f2628accb48da",
    "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-two-storeys-one-value]",
  ],

  [
    "113f7ed9d6ab254f925252060ab5586ceca468c032e158149061a8120af5c0c0",
    "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-two-storeys]",
  ],

  [
    "dde11a9e239ff895560fff89e5a078e14b0815bac041eac28f5d368a5eeb8f2c",
    "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:curve-call-outs]",
  ],

  [
    "9921c9d0b49c98972d7fddeac970df6249c6f622c709e25a1877b3f8e75b675d",
    "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:every-table]",
  ],

  [
    "a1f46a10a3aaff16e53660b0bfba0adece4dee95f41f352acbffa3550b7e563b",
    "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:fractional-sites]",
  ],

  [
    "0998cfc75f7d36ecc385b1ea14dc50f420603296846137400918ae035576b986",
    "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:sheet-macro]",
  ],

  // RM9.146 (was 3fe51ab3): its `E_PARSE.expected` gains `roof_window`, a new statement keyword; taking it back out of every `expected` gives 3fe51ab3
  [
    "69b501aab6cc09962d3c4a5a04be01f2e2812f9e696ff891d1107321c08fc5ee",
    "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:sheet-near-miss-0]",
  ],

  // RM9.146 (was 3fe51ab3): its `E_PARSE.expected` gains `roof_window`, a new statement keyword; taking it back out of every `expected` gives 3fe51ab3
  [
    "69b501aab6cc09962d3c4a5a04be01f2e2812f9e696ff891d1107321c08fc5ee",
    "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:sheet-near-miss-1]",
  ],

  // RM9.146 (was 3fe51ab3): its `E_PARSE.expected` gains `roof_window`, a new statement keyword; taking it back out of every `expected` gives 3fe51ab3
  [
    "69b501aab6cc09962d3c4a5a04be01f2e2812f9e696ff891d1107321c08fc5ee",
    "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:sheet-near-miss-2]",
  ],

  // RM9.146 (was 3fe51ab3): its `E_PARSE.expected` gains `roof_window`, a new statement keyword; taking it back out of every `expected` gives 3fe51ab3
  [
    "69b501aab6cc09962d3c4a5a04be01f2e2812f9e696ff891d1107321c08fc5ee",
    "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:sheet-near-miss-3]",
  ],

  // RM9.146 (was 3fe51ab3): its `E_PARSE.expected` gains `roof_window`, a new statement keyword; taking it back out of every `expected` gives 3fe51ab3
  [
    "69b501aab6cc09962d3c4a5a04be01f2e2812f9e696ff891d1107321c08fc5ee",
    "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:sheet-near-miss-4]",
  ],

  [
    "f7523cfea413edd4d4815493eae3d600d86b0d687c443c61f8e0725b8af103a6",
    "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:sheet-near-miss-in-a-level-0]",
  ],

  [
    "f7523cfea413edd4d4815493eae3d600d86b0d687c443c61f8e0725b8af103a6",
    "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:sheet-near-miss-in-a-level-1]",
  ],

  [
    "f7523cfea413edd4d4815493eae3d600d86b0d687c443c61f8e0725b8af103a6",
    "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:sheet-near-miss-in-a-level-2]",
  ],

  [
    "749ee56df070a2709a39da1b16af7f3c6ef87146cc8d0713845b5f7d422cc2c2",
    "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:sheet-word-as-names]",
  ],

  [
    "9b0749f390b51da402d6342ffe09837d8f6907f1f1c03f749722c27f80792daf",
    "table:slab-clear-plans#SLAB_CLEAR_INLINE_ROWS[inline:section-words-as-names]",
  ],

  [
    "3cb2d742e71081ee7731c535683e5e934cb30c857e6ab59dacbefa4d47930930",
    "table:slab-clear-plans#SLAB_CLEAR_INLINE_ROWS[inline:slab-clear-macro-after-height]",
  ],

  [
    "00eb0874bf5de5abed7cb052b2dd77be7dd9035ab21b3dc5dc97c686e845c23c",
    "table:slab-clear-plans#SLAB_CLEAR_INLINE_ROWS[inline:slab-clear-storeys-without]",
  ],

  [
    "3889d76243ae28cf4ea607223fd95c55c48b3b613acd99a350bbf0e9df0a6c8c",
    "table:slab-clear-plans#SLAB_CLEAR_INLINE_ROWS[inline:slab-clear-words-as-names]",
  ],

  // net room stamps and basis note (was db09ae89); PS2.29: message text only, same code, same span
  [
    "96b2a18dc12769130e33a0855b192125c18492ceaa39328dd823970b8892728b",
    "table:swing-building-plans#SWING_BUILDING_PLANS[0][1]",
  ],

  // net room stamps and basis note (was a04b7169); PS2.29: message text only, same code, same span
  [
    "068dbff2b254a7ef274b2d1e1873055b8df390c5fab75d6380c681551a104b8e",
    "table:swing-building-plans#SWING_BUILDING_PLANS[1][1]",
  ],

  // net room stamps and basis note (was 6a6e5e95); PS2.29: message text only, same code, same span
  [
    "23816bbd8d527c6b7a93e654eb3be4519ecef9be4af4f3813d168bcb867efddc",
    "table:swing-building-plans#SWING_BUILDING_PLANS[2][1]",
  ],

  // net room stamps and basis note (was 116b5a92); `centreline_at`, see test/byte-identity-baseline.ts
  [
    "d34aaae101a5d8580a39da1b98284b935634ec7a741343f3201d6028f2a85770",
    "table:swing-building-plans#SWING_BUILDING_PLANS[3][1]",
  ],

  // net room stamps and basis note (was b48f0f6b); PS2.29: message text only, same code, same span
  [
    "a14230c50f68d18b48bbfd7da23af589cd7bee8ca38babb2c7c6b0102716fea2",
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

  [
    "b9c8c691cb5e798f03b7f8c387b38e87d33310f1aafcd412384498197a0f3d05",
    "table:void-rail-plans#VOID_INLINE_ROWS[inline:void-in-tiling]",
  ],

  [
    "ea2e65fdd926b5026f71b932336c40046b3791ce6966bf5152c37388e0d9174c",
    "table:void-rail-plans#VOID_INLINE_ROWS[inline:void-placed]",
  ],

  [
    "f1ea90d651b4321f56f50cbd87af23e49cbeb9ae4646cc3cd8119acc590c5292",
    "table:void-rail-plans#VOID_INLINE_ROWS[inline:void-rectangles]",
  ],

  [
    "83cfb06c5aae4f7c37f58f904f13fc9a32106429e210f7eebed9352ea4e920a5",
    "table:void-rail-plans#VOID_INLINE_ROWS[inline:void-refusals]",
  ],

  [
    "48878edb55ef0097f47c6f234f7a569cd5fbb6cdf9e82edafc4d47bf23a7c017",
    "table:void-rail-plans#VOID_INLINE_ROWS[inline:void-words-as-names]",
  ],

  // net room stamps and basis note (was 40e35506); `centreline_at`, see test/byte-identity-baseline.ts; PS2.69: `lint()` only, in the first three rows of test/wall-between-around-digests.test.ts: kitchen "C"'s `W_ROOM_NO_FIXTURE` hint no longer quotes its fixture set (the counter's placement would stand in front of the exterior door and raise `W_EXIT_APPROACH_BLOCKED`, which the hint's set verification now re-lints, PS2.17), so it names the fixtures and says why; same code, same span, no new code.
  [
    "46c756a39ddb1f529b1eef638c9a23fa028ad219f950d8079b5793ab6cb61a68",
    "table:wall-between-around-plans#WALL_BETWEEN_AROUND_PLANS[0][1]",
  ],

  // net room stamps and basis note (was 2b099428); `centreline_at`, see test/byte-identity-baseline.ts
  [
    "8447853a06fd5c53c00e84db65382a9ddfb198802358f1fe599110d45ccf628b",
    "table:wall-between-around-plans#WALL_BETWEEN_AROUND_PLANS[1][1]",
  ],

  // net room stamps and basis note (was 9538cf26); `centreline_at`, see test/byte-identity-baseline.ts; #367, see test/byte-identity-baseline.ts; AL3a: SVG + lint, see test/byte-identity-baseline.ts; CV-F1 (was d9f1e88d): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  [
    "d27f327f9170b7db6c111f21a1637562e2113a5040f5d1c1fd320a5b31f4c494",
    "table:wall-between-around-plans#WALL_BETWEEN_AROUND_PLANS[2][1]",
  ],

  // net room stamps and basis note (was c728d0c5); `centreline_at`, see test/byte-identity-baseline.ts
  [
    "c510a75dafd9df600fdaa9059b22ac936c842be5e19670ce2d2d0507f7de9773",
    "table:wall-between-around-plans#WALL_BETWEEN_AROUND_PLANS[3][1]",
  ],

  // net room stamps and basis note (was 867ccff0); `centreline_at`, see test/byte-identity-baseline.ts
  [
    "ce08de4af5b262d6ed695189f43a771eac3089ecabc6d152d8a03930514fd64d",
    "table:wall-between-around-plans#WALL_BETWEEN_AROUND_PLANS[4][1]",
  ],

  // PS2.29: message text only, same code, same span // AF7 (RM-D69): only added related notes (was 7e18b4bf, AF7_MAIN)
  [
    "1f4fb408b16b085005e80e9768e4f6b1c4e13e13eb8041750d808a7b622e6328",
    "table:wall-between-around-plans#WALL_BETWEEN_AROUND_PLANS[5][1]",
  ],

  // net room stamps and basis note (was 4e933ef4); PS2.29: message text only, same code, same span (round 2: no capital mid-sentence); PS2.11e, see the header of test/walls-from-rooms-digests.test.ts; CV-F1 (was 344521e8): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  [
    "5459983fe56184cb0fccbbca3d7b5c514dae4ccb6f62b1a01c76e11457d0f9bf",
    "table:walls-from-rooms-plans#WALLS_FROM_ROOMS_PLANS[10][1]",
  ],

  // net room stamps and basis note (was ec35a226); PS2.29: message text only, same code, same span; PS2.11e, see the header of test/walls-from-rooms-digests.test.ts; CV-F1 (was 9cc496c9): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  [
    "aee3665ae847bcdc99ab5244e9425e608f31ddbf31146c108f5d4fc43efd623b",
    "table:walls-from-rooms-plans#WALLS_FROM_ROOMS_PLANS[11][1]",
  ],

  [
    "2ee033192ebca84b6e8d593937ed348915530b2805b38f8d339ad7a5a6d6fe02",
    "table:walls-from-rooms-plans#WALLS_FROM_ROOMS_PLANS[12][1]",
  ],

  // net room stamps and basis note (was 27db3b88); PS2.29: message text only, same code, same span; CV-F1 (was ddab5231): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  [
    "aeafac70a36cb08ce88d4c572ea62b597fce1042665d4614093f0548f5155f3a",
    "table:walls-from-rooms-plans#WALLS_FROM_ROOMS_PLANS[4][1]",
  ],

  // net room stamps and basis note (was a69e9566); PS2.29: message text only, same code, same span; CV-F1 (was 1f2cc21d): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  [
    "74854dc09c79815ad8c59b918100a6ac7d4729203015ada46cc5617a2c61e74e",
    "table:walls-from-rooms-plans#WALLS_FROM_ROOMS_PLANS[5][1]",
  ],

  // net room stamps and basis note (was 9cee7cee); PS2.29: message text only, same code, same span
  [
    "17eedb146dc273ddda2bd2375317b8e43696e9be6d3188feb5b9072d7fafee19",
    "table:walls-from-rooms-plans#WALLS_FROM_ROOMS_PLANS[6][1]",
  ],

  // net room stamps and basis note (was edbb7e71); PS2.29: message text only, same code, same span
  [
    "b0b5c7d301aff3e4f37033aa7613141f302086b0037d47d1fc5cfefef53ae17c",
    "table:walls-from-rooms-plans#WALLS_FROM_ROOMS_PLANS[7][1]",
  ],

  // PS2.29: message text only, same code, same span // AF7 (RM-D69): only added related notes (was 76e0b471, AF7_MAIN)
  [
    "5175630e99b1863600e2ab57f5b803c7ea953d08e7d5264b52612b31b87c8052",
    "table:walls-from-rooms-plans#WALLS_FROM_ROOMS_PLANS[8][1]",
  ],

  // net room stamps and basis note (was e5da613f); SR7.1c (was c233f37c; SVG only: the 100 thickness figure leaves the boundary `open between a and b` voids whole, which the drawing does not show, for the drawn b|c wall; with that fix off the old digest returns); SR7.38 (was e3f97cbc; thickness figure outside its unchained wall); SR7.37 (was 6f208a40; tag fill); PS2.29: message text only, same code, same span; PS2.11e, see the header of test/walls-from-rooms-digests.test.ts; CV-F1 (was b867a283): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns; Part C, the pair clauses: pinned after the twins held (`test/walls-from-rooms-clauses.test.ts`). Re-pinned in red team round 1 (S1): the first pin carried a false W_OPENING_AT_JUNCTION (a 25 mm "nib" beside the thinner wall at the a|c (150) / b|c (100) end); with the HEAD rule restored the old digest reproduces exactly, so the rule fix is the only change.
  [
    "b2be562feb989354def3e52968d1bc32d18935408f30a63729c3c3e0887ec406",
    "table:walls-from-rooms-plans#WALLS_FROM_ROOMS_PLANS[9][1]",
  ],

  [
    "6a398546422ddb9c25ba828b10997983e385aee63177495e05c8302d18c8ad8a",
    "table:window-kinds-plans#WINDOW_INLINE_ROWS[inline:balcony-windows]",
  ],

  [
    "ad29ef7a8bde7cc432fbe24e3176d64c4ec82438fd5de0ca0c5f66aae1a1a5a9",
    "table:window-kinds-plans#WINDOW_INLINE_ROWS[inline:door-every-older-kind]",
  ],

  [
    "0114fea344a22041eea532e96ea8fdeca2fb55e4397c4b7c9c037584d33bf2ab",
    "table:window-kinds-plans#WINDOW_INLINE_ROWS[inline:door-narrow-and-double]",
  ],

  [
    "daa4259a5cedf9b05ae215ffc30a465b25abe93744910ff8f5827ec750822837",
    "table:window-kinds-plans#WINDOW_INLINE_ROWS[inline:door-sliding-mirrored]",
  ],

  [
    "cd0df5da73cd596e81da03ad67dd3ad7fb86cf5018b866798712efffcb27cabe",
    "table:window-kinds-plans#WINDOW_INLINE_ROWS[inline:window-every-path]",
  ],

  [
    "a6a1cc4a65be485a7f2a29bf4b6884faf90d37e0c8689ba5c5c0a85d8685e949",
    "table:window-kinds-plans#WINDOW_INLINE_ROWS[inline:window-parse-refusal]",
  ],

  [
    "acfa7f432f8cce5fa53dd7dfec7af3fc0ac02da9342cd47fd47b197da3fabce9",
    "table:window-kinds-plans#WINDOW_INLINE_ROWS[inline:window-placed-and-curved]",
  ],

  [
    "6888bdcf69aa234687897aa16ba5a5ef71882e2fc179cb0a55cf21c361135eea",
    "table:window-kinds-plans#WINDOW_INLINE_ROWS[inline:window-refusals]",
  ],

  [
    "97dde6bdba175a9b679a0eb43d37e74da5ee3feab0d9192ef0a2fedf1b33421c",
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
