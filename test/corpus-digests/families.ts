/**
 * Measured digests several byte-identity laws read (card RM9.579), one row to a plan: change a row here and every law
 * that names it follows. A row moves only as `docs/testing.md` § 3 says, its reason in the comment above it
 * ("was" is the digest before). Keep the blank line between two rows: with it, branches that move different
 * plans merge without a conflict.
 */

import { digestTable } from "../helpers/digest-table.js";

/**
 * `familiesLawDigest` (`test/helpers/new-families-law.ts`, which `families-law-rm89.ts` re-exports).
 */
export const FAMILIES = digestTable("FAMILIES", [
  // net room stamps and basis note (was 1defb1a9)
  ["0fef2a3271d0208cb4e47b32ca2f112fa786fa3b9269b74b7c95793058b60abf", "examples/accessible.arch"],

  // Net stamp precision (was 3edb64cc). net room stamps and basis note (was 716e2346); RM9.45 round 4: half-up net rounding (was 21b55444)
  ["3edb64ccdd0ab6cd4c8a3ed9d8f0730c65001d8a949eb04a77380357ecbd5be8", "examples/aquarium.arch"],

  // net room stamps and basis note (was b65120c0)
  ["6d3442eebc0865bbc16f0d75a065f5b5a00b2af9f12c845199c21cd30884079a", "examples/attached.arch"],

  // RM9.299: fridge redrawn (was fd5e2afd). net room stamps and basis note (was 66953696); CV13 (was 49d92a00): example source edited (chairs added); CV11-examples (was 385eb047): example source edited (hob landings added)
  ["c961bdd5f41540d56a160c2cb1536be57b8e12b44e6058a56ab20a4bf2037918", "examples/bungalow.arch"],

  // RM9.510: a free wall end stops on its last point (was 747ac1e5); RM9.542: classroom-block's first pupil pan stands 25 mm along its wall (was 34b203fd). net room stamps and basis note (was 56c76d32); SR7.37 (was 7bdbe984; tag fill)
  ["6561138be034d5aec68a3206024e4da7d5fb596b2acec3b2acd53e080b1a7ec2", "examples/classroom-block.arch"],

  // single rounding of room stamps (was d21fd4a7); net room stamps and basis note (was a04cf9ae); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 4cc89ece); RM9.45 round 4: half-up net rounding (was d0f08e52)
  ["d21fd4a7f4dab2850efc8e77114c540818cad5ee0339e9e15951ffc3398f6544", "examples/clinic.arch"],

  // RM9.299: fridge redrawn (was 6b2e3a77). net room stamps and basis note (was b2a6c7ac); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was ed3c8eae); CV11-examples (was 85fb5d78): example source edited (hob landings added)
  ["f2a2911ff356502193321fa1eda0ee192fcfcd6b9b1d90eefc2e194015b08f30", "examples/corner-cafe.arch"],

  // RM9.299: fridge redrawn (was 8d1fc383); RM9.299: bunk_bed and crib redrawn (was 0862fbce); net room stamps and basis note (was b6792cfa); SR7.74h: courtyard-family's patio 500 mm deeper, pergola 2800x2000, fire pit and chairs moved west (was cef68fe0); SR7.74a: courtyard-family's garden pieces moved off the overall chain (pergola 3000x2000) (was 52082cd9); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was 878163e7); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 64fb062d); SR7.1 (was 6fdc202a; chains stand off the building, not the ground); SR7.37 (was a526e515; label mask); new example (RM8.5, the courtyard-family showcase); CV11-examples (was fbd2bd10): example source edited (hob landings added); RM9.613: a door onto a walled-in court is no entrance (was 22673f9a)
  ["8d9447230de2f4663fcc95ed5a95c808daceb40327501a9025067996f9150e83", "examples/courtyard-family.arch"],

  // RM9.299: fridge redrawn (was 0faf6893); Net stamp precision (was 0faf6893). net room stamps and basis note (was dfa48b44); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was adaaed7c); CV13 (was 54e3c3c5): example source edited (chairs added); CV11-examples (was 042a55e6): example source edited (hob landings added); RM9.45 round 4: half-up net rounding (was 2819520d)
  ["ced11e08a1a80aaf45fa8744a19118c607437789336fb4c0b44c965c5a744f97", "examples/courtyard-house.arch"],

  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 87fd2007); RM9.299: vanity redrawn (was 309d2af2); RM9.299: the bidet redrawn (was 99fcf847); net room stamps and basis note (was 64306dad); CV11-examples (was 4cc9df18): example source edited (hob landings added)
  ["fb4520d3580e15ff2978d381ae37b06ecea9f8b427e0a81f4271d64752fbd846", "examples/furnished-flat.arch"],

  // Net stamp precision (was 2b463f5b). single rounding of room stamps (was ac12265e); net room stamps and basis note (was 258681d9)
  ["ac12265e8b59966461463576c8b592cab2d2664780b23d59f57790249fa7054e", "examples/gallery-l.arch"],

  // RM9.299: dryer, fridge redrawn (was fe955cd9); RM9.299: the bicycle redrawn (was 5c54719f); RM9.133: balcony rail written out on its three free sides, none along the door (was 461d89c8); single rounding of room stamps (was 461d89c8); net room stamps and basis note (was 337e2800); SR7.74h: garden-house's patio table and umbrella moved 500 mm east and 400 mm north (was 4ea6712e); SR7.74a: garden-house's patio table and umbrella moved off the overall chain (was addd7232); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was 09f8bc99); SR7.73: lounger drawn along its length (was c3371f59); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 51d80d92); SR7.2: level 2 draws only a balcony, no ground, so it drops the lot line and its frame (was 8b84dfbc); plan fix: lounger moved out of the dims band (SR7.1 review M2) (was 6d0ed42b); SR7.1 (was 8f9ac031; chains stand off the building, not the ground); SR7.37 (was 016d1381; label mask); RM1.3a, see test/byte-identity-baseline.ts; RM9.2, see test/byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was f751c9de); CV11-examples (was 5d5e7b26): example source edited (hob landings added); RM9.45 round 4: half-up net rounding (was 2e7966b7)
  ["d8d699bce800ad08e785b43c495740b702fa7dff4513e1b3dcea0a9a0083f5c7", "examples/garden-house.arch"],

  // RM9.438: example source edited (was 9a7d4fe4); RM9.299: fridge redrawn (was f50787f9). net room stamps and basis note (was a6a83806); CV13 (was 4b4d7b00): example source edited (chairs added); CV11-examples (was 55957d57): example source edited (hob landings added)
  ["f88ac0e87a57557ae6d5f3ffaf91e97304ddecb398be612df7a559dcf27e05b1", "examples/garden-loft.arch"],

  // RM9.609: hexagon-pavilion's east and west partitions run into the drum (was 58abb823). RM9.510: a free wall end stops on its last point (was eaff6cd9); RM9.367: remove duplicate φ6000 (was 52385097). net room stamps and basis note (was bfca72ce); CV13 (was 8bd6a37e): example source edited (chairs added)
  ["91ef1a92a21dbf7f6efba369c05f877a86c9882a197d565972bfae901b467daa", "examples/hexagon-pavilion.arch"],

  // RM9.299: dishwasher, dryer, fridge redrawn (was e06f4a10). net room stamps and basis note (was e8ebc133); SR7.76: the island's hob plate stands a pan landing (HOB_LANDING_MM) from its end (was 3b2840c1); SR7.73: lounger drawn along its length (was af9a8542); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 61f4a6be); SR7.1 (was 41e2159a; chains stand off the building, not the ground); SR7.37 (was 4494e993; label mask); RM1.3a, see test/byte-identity-baseline.ts; RM9.2, see test/byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was a7f940b3); CV11-examples (was 24c97182): example source edited (hob landings added)
  ["dd250c54c48a98018e96c34abace666bbcff16284bd87466501f4f3df8b07967", "examples/hillside-villa.arch"],

  // net room stamps and basis note (was 23e22d18); CV11-examples (was b3ed32c9): example source edited (hob landings added)
  ["df8fa2a6703d5e6ae27282ba1c4d350049b14f44848d97f70eb1adde03e5a68a", "examples/imports.arch"],

  // net room stamps and basis note (was 843afb4e); new example (P4, the knobs example); CV11-examples (was d9a87f34): example source edited (hob landings added)
  ["2f4dcb6b48df92981818beb959680a02ad4af31c89880820a05f13281e8c8c5d", "examples/knob-flat.arch"],

  // RM1.5b: the north arrow's last decimal rounds a half away from zero (was a6356afc); RM9.299: fridge redrawn (was 8a967c20). net room stamps and basis note (was 57dfcbbd); CV13 (was b9093b92): example source edited (chairs added); CV11-examples (was 1381be2e): example source edited (hob landings added)
  ["6082956306630d94ba7dd29ce4fbe54e95602b2b84e5175d52eef98b2f0ca7dc", "examples/laneway-house.arch"],

  // RM9.367: remove duplicate R8000 and φ16000 (was 9f0141e2); RM9.299: fridge redrawn (was d6f42b85). net room stamps and basis note (was 95bfcd62); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 632355c7); CV11-examples (was b8a131dd): example source edited (hob landings added)
  ["aa862393467b52b8560ff891143bf4a0b72d52e9a15f3cb6910e8444a764ac43", "examples/library.arch"],

  // net room stamps and basis note (was 5c36c400); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was f7dd7ef9); RM9.424: the corner of two walls is mitred (was 6b09e3f2); RM9.460: bbox_outer follows the drawn corner; owner agreed 2026-12-25 (was fb9e573b)
  ["e6264431ae4a0f53dc35db74fba4360a9ec3d7da77f670a5a6529518b36b4c0f", "examples/materials.arch"],

  // net room stamps and basis note (was b82630a3)
  ["3a9a953757573d58eeb3c006f896f33f6a69492e4aad2da2edd24eae717616eb", "examples/museum-wing.arch"],

  // RM1.3c: museum-wings' two main leaves are one doorway (was eeed84d3). net room stamps and basis note (was 25ce0b46)
  ["bc8da8574391e9ad637a16f33ad06e27a98b247d8f4e14a84ed6358e7b7805f2", "examples/museum-wings.arch"],

  // Net stamp precision (was 0d4065a8). net room stamps and basis note (was ed71bbdd); RM9.45 round 4: half-up net rounding (was d3cf2d28)
  ["0d4065a808eb9c1d3c8d01e522e054f0e213189d0b07b35f381a7fef46f96660", "examples/museum.arch"],

  // net room stamps and basis note (was 45f4b26a)
  ["175abdf059b67f2c09058f95ab40d41e3cf0d3eee340df0c7d13ccceb962b837", "examples/one-room.arch"],

  // net room stamps and basis note (was bb69d8b2); RM-D228, RM9.124 (4) B (was bdfbfbe9): the example declares `paper A4 landscape`
  ["6c09de8fba62488df8edab9a559587cc5224cddd142082e94410268ac7412c5c", "examples/parametric.arch"],

  // RM9.299: fridge redrawn (was 2c87a225). single rounding of room stamps (was 2c87a225); net room stamps and basis note (was e26378b3); SR7.37 (was 3e8f017a; tag fill); CV11-examples (was de77b7b0): example source edited (hob landings added); RM9.45 round 4: half-up net rounding (was a8270a64)
  ["0073b923804b96abdec25ee6dcc4e47b9ac20fc6e7b3778d1e69cee514632140", "examples/practice-office.arch"],

  // RM9.299: fridge redrawn (was ffbacf13). net room stamps and basis note (was dd1ef77b); CV11-examples (was 438ead3b): example source edited (hob landings added)
  ["484a0bd74ef73529ec655d0d19036ff025a8f481d9ae8cd754cd68d2577ca895", "examples/relational.arch"],

  // RM9.299: fridge redrawn (was 541dc434). net room stamps and basis note (was 569d3f5f); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 31f6991e); SR7.32 (was 982eeb5c); SR.15 (was 131d7956); CV13 (was e034f7f8): example source edited (chairs added); CV11-examples (was bbbdef1a): example source edited (hob landings added)
  ["e1330788e40f73caa32b359dbe133a426543032e80cb3cb1fed1d9c6c2a9494f", "examples/remodel.arch"],

  // issued sheet note (was 8aa43f24); net room stamps and basis note (was e63aa1e2); SR7.37 (was 157e38a1; tag fill)
  ["92730e3827d491b18a52f339e74e1faf3102218461da8eb560f5c9e391a5111b", "examples/sheet-notes.arch"],

  // RM9.299: fridge redrawn (was d2e8dd20). net room stamps and basis note (was a8312d30); CV11-examples (was 1d9c8a9a): example source edited (hob landings added)
  ["263188421ddea80325e226e48eff148943237baa75723d8a3b57f14736f124c5", "examples/studio.arch"],

  // RM1.5b: the north arrow's last decimal rounds a half away from zero (was be601957); RM9.299: fridge redrawn (was 8018826c); Net stamp precision (was 73415ca9). single rounding of room stamps (was 8018826c); net room stamps and basis note (was 8401b7ca); CV08 (was 7784e0a7): example source edited (sofa turned to face the room); CV11-examples (was c43011c1): example source edited (hob landings added)
  ["83e0718dd30f6302f7a6b9f383a94e6cc44fcb54ca075b71b6e325b49deb1e95", "examples/terrace-row.arch"],

  // RM1.5b: a printed negative half rounds away from zero (was 9958d0a5). net room stamps and basis note (was 69248516)
  ["2e80973fa324041d27623c1c47c493abe19d811f3bab2514c1790944be5bbc02", "examples/themed.arch"],

  // RM9.438: example source edited (was dbec06b2); RM9.299: fridge redrawn (was 13e89953). net room stamps and basis note (was 299fef3d); CV11-examples (was 1183ede6): example source edited (hob landings added)
  ["0fae2ba82d8bfe2e36b911bd5a9b962e01b536851dadfc3744c15b34fb1bdcf1", "examples/tiny-house.arch"],

  // RM9.299: fridge redrawn (was 5c60b7f2). net room stamps and basis note (was e175ea40); SR7.38 (was c0376570; thickness figure outside its unchained wall); RM1.3a, see test/byte-identity-baseline.ts; RM9.2, see test/byte-identity-baseline.ts; CV13 (was 3b76fb02): example source edited (chairs added); CV08 (was 067489db): example source edited (sofa turned to face the room); CV14: example source edited (stairwell void added) (was d33a7ae4); CV11-examples (was d53b3a4b): example source edited (hob landings added)
  ["3002260c528705a30212687a1bc698e1a9aa4404fa540714ef3920e12dfdb443", "examples/townhouse.arch"],

  // net room stamps and basis note (was 7d968036)
  ["75a5e8795ec8380af2cd726a5118d7a882f709a68e335ba9ef39fb9d5c41961d", "examples/transit-hall.arch"],

  // RM9.516: a default sill is marked `sill_default` (was 6daebc95). net room stamps and basis note (was bb52787a); SR7.38 (was 6e3014ee; thickness figure outside its unchained wall); RM1.3a, see test/byte-identity-baseline.ts; RM1.2a, see test/byte-identity-baseline.ts; RM9.2, see test/byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 9914c01d)
  ["6293536e694170f5d353622ddbf0ca9a432ca4201b0962d902162cc322becbb5", "examples/turning-stair.arch"],

  // RM9.299: fridge redrawn (was 93af68ba). net room stamps and basis note (was d30eb81f); CV13 (was 1e2e65d0): example source edited (chairs added); CV11-examples (was 5befb53f): example source edited (hob landings added)
  ["4539910ef43e9e537aec9f5b84c21befee76a21296d7e3af07ffe380ae4b49ba", "examples/two-bed.arch"],

  // RM9.516: a default sill is marked `sill_default` (was 9189c4a4); RM9.438: example source edited (was c5b613b0); RM9.299: fridge redrawn (was f7485dbb). net room stamps and basis note (was 913f2cb9); RM1.3a, see test/byte-identity-baseline.ts; RM1.2a, see test/byte-identity-baseline.ts; RM9.2, see test/byte-identity-baseline.ts; CV11-examples (was c309fa15): example source edited (hob landings added)
  ["2b6079120e3f4d8189da15339ec8c5254bac2b717730a337eb12076956217254", "examples/two-storey.arch"],
]);
