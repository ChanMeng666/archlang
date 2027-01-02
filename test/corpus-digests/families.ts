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
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 0fef2a32).
  ["84b7bc8bf7b0ffc5661eb6fdea9ee32bf52cb1397d81b1d86a950aaa5671a21f", "examples/accessible.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 3edb64cc). Net stamp precision (was 3edb64cc). net room stamps and basis note (was 716e2346); RM9.45 round 4: half-up net rounding (was 21b55444)
  // RM9.630: parallel jambs on curved doorways (was c0d1f98e).
  ["5b0860b8f77f9d76156d9d7be1360974cf96a79c589793c074704125bc60d737", "examples/aquarium.arch"],

  // net room stamps and basis note (was b65120c0)
  ["6d3442eebc0865bbc16f0d75a065f5b5a00b2af9f12c845199c21cd30884079a", "examples/attached.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was c961bdd5). RM9.299: fridge redrawn (was fd5e2afd). net room stamps and basis note (was 66953696); CV13 (was 49d92a00): example source edited (chairs added); CV11-examples (was 385eb047): example source edited (hob landings added)
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was c13f3ec3).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was c13f3ec3).
  ["8fc2912e1f142bef1afc250c9945cc0054ad7619ec932aec32b4502286552859", "examples/bungalow.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 6561138b). RM9.510: a free wall end stops on its last point (was 747ac1e5); RM9.542: classroom-block's first pupil pan stands 25 mm along its wall (was 34b203fd). net room stamps and basis note (was 56c76d32); SR7.37 (was 7bdbe984; tag fill)
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 8cbf508d).
  ["3fb6cfcf7abb78c8511b82923b891cb0745f33ff6c91300e333d13096e5f59c2", "examples/classroom-block.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was d21fd4a7). single rounding of room stamps (was d21fd4a7); net room stamps and basis note (was a04cf9ae); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 4cc89ece); RM9.45 round 4: half-up net rounding (was d0f08e52)
  // RM9.667: round deducted stamps once (was d954708f).
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was d08e83f0).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was d08e83f0).
  ["34a8ddf0824911588f77c5aaa77826f014cad5c6d8b40d6bce1b13d92b565a67", "examples/clinic.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was f2a2911f). RM9.299: fridge redrawn (was 6b2e3a77). net room stamps and basis note (was b2a6c7ac); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was ed3c8eae); CV11-examples (was 85fb5d78): example source edited (hob landings added)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was c9c47b92).
  ["e2ff7cc2e2c840157fc020850777cbc80944f087d04c3133652f4d498cf7bedd", "examples/corner-cafe.arch"],

  // RM9.299: fridge redrawn (was 8d1fc383); RM9.299: bunk_bed and crib redrawn (was 0862fbce); net room stamps and basis note (was b6792cfa); SR7.74h: courtyard-family's patio 500 mm deeper, pergola 2800x2000, fire pit and chairs moved west (was cef68fe0); SR7.74a: courtyard-family's garden pieces moved off the overall chain (pergola 3000x2000) (was 52082cd9); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was 878163e7); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 64fb062d); SR7.1 (was 6fdc202a; chains stand off the building, not the ground); SR7.37 (was a526e515; label mask); new example (RM8.5, the courtyard-family showcase); CV11-examples (was fbd2bd10): example source edited (hob landings added); RM9.613: a door onto a walled-in court is no entrance (was 22673f9a)
  // RM9.347: courtyard-family bedroom window moved along the wall (was 8d944723).
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 586a4ab2).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 586a4ab2).
  ["349e67dd5f8f91ccd88770769618997dc42b95222fcdbc24b68ac1f45e599fec", "examples/courtyard-family.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was ced11e08). RM9.299: fridge redrawn (was 0faf6893); Net stamp precision (was 0faf6893). net room stamps and basis note (was dfa48b44); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was adaaed7c); CV13 (was 54e3c3c5): example source edited (chairs added); CV11-examples (was 042a55e6): example source edited (hob landings added); RM9.45 round 4: half-up net rounding (was 2819520d)
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 71a0704d).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 71a0704d).
  ["39fcaf7a305af71909259df629883a92ec589724408d05ba56b0331361613ac2", "examples/courtyard-house.arch"],

  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 87fd2007); RM9.299: vanity redrawn (was 309d2af2); RM9.299: the bidet redrawn (was 99fcf847); net room stamps and basis note (was 64306dad); CV11-examples (was 4cc9df18): example source edited (hob landings added)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was fb4520d3).
  ["be50a39cea694c4ceb63519a990e616593d46c8a511f43d6169d740b2ecb26cc", "examples/furnished-flat.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was ac12265e). Net stamp precision (was 2b463f5b). single rounding of room stamps (was ac12265e); net room stamps and basis note (was 258681d9)
  // RM9.667: round deducted stamps once (was f6ec7d77).
  // RM9.820: overall size rounded to 0.01 mm (was 43500879).
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 43500879).
  ["bbcf993ee3763472e37eb977a968d27c9edc8634ef37daac6ea01cff00bd27f9", "examples/gallery-l.arch"],

  // RM9.299: dryer, fridge redrawn (was fe955cd9); RM9.299: the bicycle redrawn (was 5c54719f); RM9.133: balcony rail written out on its three free sides, none along the door (was 461d89c8); single rounding of room stamps (was 461d89c8); net room stamps and basis note (was 337e2800); SR7.74h: garden-house's patio table and umbrella moved 500 mm east and 400 mm north (was 4ea6712e); SR7.74a: garden-house's patio table and umbrella moved off the overall chain (was addd7232); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was 09f8bc99); SR7.73: lounger drawn along its length (was c3371f59); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 51d80d92); SR7.2: level 2 draws only a balcony, no ground, so it drops the lot line and its frame (was 8b84dfbc); plan fix: lounger moved out of the dims band (SR7.1 review M2) (was 6d0ed42b); SR7.1 (was 8f9ac031; chains stand off the building, not the ground); SR7.37 (was 016d1381; label mask); RM1.3a, see test/byte-identity-baseline.ts; RM9.2, see test/byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was f751c9de); CV11-examples (was 5d5e7b26): example source edited (hob landings added); RM9.45 round 4: half-up net rounding (was 2e7966b7)
  // RM9.667: round deducted stamps once (was d8d699bc).
  // RM9.735: pool fence over lawn (was 83160af0).
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was b94345b4).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was b94345b4).
  ["d306fe58d0ac73dc356f26328d6cf6d030ff722dd13cdb568da927d7f2a418b3", "examples/garden-house.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was f88ac0e8). RM9.438: example source edited (was 9a7d4fe4); RM9.299: fridge redrawn (was f50787f9). net room stamps and basis note (was a6a83806); CV13 (was 4b4d7b00): example source edited (chairs added); CV11-examples (was 55957d57): example source edited (hob landings added)
  ["2edee914869a3eadfb77257308192ce0f9ae513a59520a3f8081ff7e2edaf37f", "examples/garden-loft.arch"],

  // RM9.609: hexagon-pavilion's east and west partitions run into the drum (was 58abb823). RM9.510: a free wall end stops on its last point (was eaff6cd9); RM9.367: remove duplicate φ6000 (was 52385097). net room stamps and basis note (was bfca72ce); CV13 (was 8bd6a37e): example source edited (chairs added)
  // RM9.630: parallel jambs on curved doorways (was 91ef1a92).
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 7c0d35ee).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 7c0d35ee).
  ["690ce391fd36596cd7e670bd9e66aa897e6d6b1acae28d488915eaf846b9a3e9", "examples/hexagon-pavilion.arch"],

  // RM9.1013: a `sofa_l` is checked by the L it draws (was 2982a1d1). RM9.621: the wall-thickness figures leave the floor for one line of words (was dd250c54). RM9.299: dishwasher, dryer, fridge redrawn (was e06f4a10). net room stamps and basis note (was e8ebc133); SR7.76: the island's hob plate stands a pan landing (HOB_LANDING_MM) from its end (was 3b2840c1); SR7.73: lounger drawn along its length (was af9a8542); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 61f4a6be); SR7.1 (was 41e2159a; chains stand off the building, not the ground); SR7.37 (was 4494e993; label mask); RM1.3a, see test/byte-identity-baseline.ts; RM9.2, see test/byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was a7f940b3); CV11-examples (was 24c97182): example source edited (hob landings added)
  // RM9.936 (RM-D487, was a62b8b0e): hillside-villa's garage is 200 mm short of two bays and says `expect`.
  // RM9.949 (was 1c8addc6): a sliding door is read by its one moving panel, or the example door changed.
  // RM9.820 (was 1c8addc6): overall size rounded to 0.01 mm.
  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was 962b53c6).
  // RM9.621: the wall-thickness figures leave the floor for one line of words (was dd250c54). RM9.299: dishwasher, dryer, fridge redrawn (was e06f4a10). net room stamps and basis note (was e8ebc133); SR7.76: the island's hob plate stands a pan landing (HOB_LANDING_MM) from its end (was 3b2840c1); SR7.73: lounger drawn along its length (was af9a8542); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 61f4a6be); SR7.1 (was 41e2159a; chains stand off the building, not the ground); SR7.37 (was 4494e993; label mask); RM1.3a, see test/byte-identity-baseline.ts; RM9.2, see test/byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was a7f940b3); CV11-examples (was 24c97182): example source edited (hob landings added)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was a62b8b0e).
  ["4be82ae1430b8638b159ef1329921804536a5b55bd3c2a76a34efb5a8f34d642", "examples/hillside-villa.arch"],

  // net room stamps and basis note (was 23e22d18); CV11-examples (was b3ed32c9): example source edited (hob landings added)
  ["df8fa2a6703d5e6ae27282ba1c4d350049b14f44848d97f70eb1adde03e5a68a", "examples/imports.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 2f4dcb6b). net room stamps and basis note (was 843afb4e); new example (P4, the knobs example); CV11-examples (was d9a87f34): example source edited (hob landings added)
  // RM9.347: knob-flat bedroom window moved to the right wall (was f40d606e).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 78b6cbba).
  ["f13089e8fc5288dbc73a81f59b1d9901f7e742237fa683f1ca6701a74d6bde82", "examples/knob-flat.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 60829563). RM1.5b: the north arrow's last decimal rounds a half away from zero (was a6356afc); RM9.299: fridge redrawn (was 8a967c20). net room stamps and basis note (was 57dfcbbd); CV13 (was b9093b92): example source edited (chairs added); CV11-examples (was 1381be2e): example source edited (hob landings added)
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 52efb8bc).
  ["80c8f892053e67f20a9593e3c83d027c77b39f650f609b7f01f79a1d0a19624f", "examples/laneway-house.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was aa862393). RM9.367: remove duplicate R8000 and φ16000 (was 9f0141e2); RM9.299: fridge redrawn (was d6f42b85). net room stamps and basis note (was 95bfcd62); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 632355c7); CV11-examples (was b8a131dd): example source edited (hob landings added)
  // RM9.630: parallel jambs on curved doorways (was acc5957c).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was aaee6cab).
  ["238c9bd07b2ee2225a79b642c0b9c93400c484a1437e1b099b2a51832024c569", "examples/library.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was e6264431). net room stamps and basis note (was 5c36c400); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was f7dd7ef9); RM9.424: the corner of two walls is mitred (was 6b09e3f2); RM9.460: bbox_outer follows the drawn corner; owner agreed 2026-12-25 (was fb9e573b)
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was a2c03d96).
  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was 284122fd).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was a2c03d96).
  ["94c6cd663c6787228bf6bfd6eac47d5bad8c76e7ea20bee27d408875f419be88", "examples/materials.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 3a9a9537). net room stamps and basis note (was b82630a3)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 7b8521c5).
  ["c9c823daf00ab791cb4a07b014da2bf6b79ca5c6d6f5d374c8750eea8ff9cdf5", "examples/museum-wing.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was bc8da857). RM1.3c: museum-wings' two main leaves are one doorway (was eeed84d3). net room stamps and basis note (was 25ce0b46)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 151ba50a).
  ["3781bd36a9d0edc6f7bad6dc1a18e185fca24bd8e26438fe90257e72191ae939", "examples/museum-wings.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 0d4065a8). Net stamp precision (was 0d4065a8). net room stamps and basis note (was ed71bbdd); RM9.45 round 4: half-up net rounding (was d3cf2d28)
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 1b334405).
  ["2784dcb982dcc30a38f6a89677ca08ee400183cc79f0a03f585799480186c495", "examples/museum.arch"],

  // net room stamps and basis note (was 45f4b26a)
  ["175abdf059b67f2c09058f95ab40d41e3cf0d3eee340df0c7d13ccceb962b837", "examples/one-room.arch"],

  // net room stamps and basis note (was bb69d8b2); RM-D228, RM9.124 (4) B (was bdfbfbe9): the example declares `paper A4 landscape`
  ["6c09de8fba62488df8edab9a559587cc5224cddd142082e94410268ac7412c5c", "examples/parametric.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 0073b923). RM9.299: fridge redrawn (was 2c87a225). single rounding of room stamps (was 2c87a225); net room stamps and basis note (was e26378b3); SR7.37 (was 3e8f017a; tag fill); CV11-examples (was de77b7b0): example source edited (hob landings added); RM9.45 round 4: half-up net rounding (was a8270a64)
  // RM9.667: round deducted stamps once (was 0fdcf143).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was e7473733).
  ["c5985b7fdc74f85e119e512997a54e739d35c83a054b5506a6b91f415b441761", "examples/practice-office.arch"],

  // RM9.299: fridge redrawn (was ffbacf13). net room stamps and basis note (was dd1ef77b); CV11-examples (was 438ead3b): example source edited (hob landings added)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 484a0bd7).
  ["5481630617576f034262f3c7cb21821cc7316b9a3c0fb4faabe76a7d863fb269", "examples/relational.arch"],

  // RM9.299: fridge redrawn (was 541dc434). net room stamps and basis note (was 569d3f5f); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 31f6991e); SR7.32 (was 982eeb5c); SR.15 (was 131d7956); CV13 (was e034f7f8): example source edited (chairs added); CV11-examples (was bbbdef1a): example source edited (hob landings added)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was e1330788).
  ["a052baf28382a94169d8f19199d7e0ef78cf1224623478b3307d25ed49a9cc97", "examples/remodel.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 92730e38). issued sheet note (was 8aa43f24); net room stamps and basis note (was e63aa1e2); SR7.37 (was 157e38a1; tag fill)
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was c215d67a).
  ["4f3e6bab01161d55bc56f8e575b06b14e32fc1647eeed58acb6d8ac94b3d5cd2", "examples/sheet-notes.arch"],

  // RM9.299: fridge redrawn (was d2e8dd20). net room stamps and basis note (was a8312d30); CV11-examples (was 1d9c8a9a): example source edited (hob landings added)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 26318842).
  ["1afeac113986d3013829a02b33c07ce18c9a467e9ac9d92a02fbabcf693b2c5d", "examples/studio.arch"],

  // RM1.5b: the north arrow's last decimal rounds a half away from zero (was be601957); RM9.299: fridge redrawn (was 8018826c); Net stamp precision (was 73415ca9). single rounding of room stamps (was 8018826c); net room stamps and basis note (was 8401b7ca); CV08 (was 7784e0a7): example source edited (sofa turned to face the room); CV11-examples (was c43011c1): example source edited (hob landings added)
  // RM9.667: round deducted stamps once (was 83e0718d).
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 2b3db51c).
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 2b3db51c).
  ["2d635ab22337ff841b61b1bbd19c98f139f0963cdb03cf2ea4881d73216b71cc", "examples/terrace-row.arch"],

  // RM1.5b: a printed negative half rounds away from zero (was 9958d0a5). net room stamps and basis note (was 69248516)
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 2e80973f).
  ["d6bc00107305cc8ffd2806bedafe8195c81172fe7b39af2eee2141282ee686b2", "examples/themed.arch"],

  // RM9.438: example source edited (was dbec06b2); RM9.299: fridge redrawn (was 13e89953). net room stamps and basis note (was 299fef3d); CV11-examples (was 1183ede6): example source edited (hob landings added)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 0fae2ba8).
  ["c8ae6dc12332de58700f679f8404e39573f852dfee3e641df371f8bcb21e0853", "examples/tiny-house.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was 3002260c). RM9.299: fridge redrawn (was 5c60b7f2). net room stamps and basis note (was e175ea40); SR7.38 (was c0376570; thickness figure outside its unchained wall); RM1.3a, see test/byte-identity-baseline.ts; RM9.2, see test/byte-identity-baseline.ts; CV13 (was 3b76fb02): example source edited (chairs added); CV08 (was 067489db): example source edited (sofa turned to face the room); CV14: example source edited (stairwell void added) (was d33a7ae4); CV11-examples (was d53b3a4b): example source edited (hob landings added)
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 8e8429e4).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 8e8429e4).
  ["8c9a45824fee041d9dab97d419f96b62c257ed09ad9683db16581597712ec553", "examples/townhouse.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was 75a5e879). net room stamps and basis note (was 7d968036)
  // RM9.651: 65.475 m² rounds to 65.48 in the unpaid zone and adds 0.01 to both totals (was 5d987378).
  // RM9.949: a sliding door is read by its one moving panel, and too narrow ones in the examples changed (was 89738ced).
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 89738ced).
  ["bbd1a1a1fd88dae6ca6d0fb0b592d132c8711981af63d760602d44769bddca1d", "examples/transit-hall.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 6293536e). RM9.516: a default sill is marked `sill_default` (was 6daebc95). net room stamps and basis note (was bb52787a); SR7.38 (was 6e3014ee; thickness figure outside its unchained wall); RM1.3a, see test/byte-identity-baseline.ts; RM1.2a, see test/byte-identity-baseline.ts; RM9.2, see test/byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 9914c01d)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 05234c66).
  ["2f0189785b0adc6e60bc861897531cb65069872aeeb62850aede8705eb5c5256", "examples/turning-stair.arch"],

  // RM9.299: fridge redrawn (was 93af68ba). net room stamps and basis note (was d30eb81f); CV13 (was 1e2e65d0): example source edited (chairs added); CV11-examples (was 5befb53f): example source edited (hob landings added)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 4539910e).
  ["172abc6b7e9a819b21ec6814d1c3b521d160ec0408d68b042b456349b5f73c09", "examples/two-bed.arch"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 2b607912). RM9.516: a default sill is marked `sill_default` (was 9189c4a4); RM9.438: example source edited (was c5b613b0); RM9.299: fridge redrawn (was f7485dbb). net room stamps and basis note (was 913f2cb9); RM1.3a, see test/byte-identity-baseline.ts; RM1.2a, see test/byte-identity-baseline.ts; RM9.2, see test/byte-identity-baseline.ts; CV11-examples (was c309fa15): example source edited (hob landings added)
  ["7e408666276986bf7a6da9d33f80c39fbe658cae8acf667c8406026a3cfe9062", "examples/two-storey.arch"],
]);
