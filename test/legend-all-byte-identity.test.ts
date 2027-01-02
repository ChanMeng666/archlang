/**
 * `legend all` (card SR7.34): the byte-identity law.
 *
 * A plain `legend` now lists only what the drawing needs explained (its hatches, the `status` walls,
 * the window kinds and a `glazed_sliding` door), and `legend all` keeps the full list, a row per
 * fixture symbol too. So `legend all` must draw, describe and lint every shipped plan exactly as its
 * `legend` did before the change, and a plan that writes no `legend` must not move at all.
 *
 * The digests are {@link legendLawDigest} (every page's SVG, `compile().diagnostics`, `describe()`,
 * and `lint()` in the default and the accessibility-advisory profile), **measured against `src/` at
 * `9db74100`** (`main` before the form), that tree extracted by `git archive` and handed to this
 * very body and these rows, imported from this branch.
 *
 * - {@link TWINS}: each shipped plan that writes `legend`, measured as `main` compiled it. The test
 *   compiles its `legend all` twin (` all` written after the word) on this branch, with every span
 *   mapped back across the four inserted bytes, and must reproduce it.
 * - {@link REST}: one digest over the shipped plans that write no `legend`, each row's name and
 *   digest a line, measured on `main`. They compile here as they are and must reproduce it.
 *
 * The law was proved able to fail before it was trusted: the plain `legend` plans, compiled as they
 * are on this branch, move every one of the 20 rows.
 *
 * A digest moving is a finding to explain before it is a diff to re-measure.
 */

// Room labels now use net area. Restoring the previous stamps and sheet note recovers the preceding drawing pins.
import { describe as suite, expect, it } from "vitest";
import { compile, describe, lint } from "../src/index.js";
import { makeNodeWorld } from "../src/cli/io.js";
import { sha256 } from "./helpers/digest.js";
import {
  type LegendLawApi,
  legendAllTwin,
  legendLawDigest,
  legendLawRows,
  legendWordEnd,
} from "./helpers/legend-all-law.js";
import { ROOT } from "./helpers/rectilinear-rooms-law.js";

const API: LegendLawApi = { compile, describe, lint } as unknown as LegendLawApi;
const ROWS = legendLawRows(ROOT);

/** Measured at `9db74100` (see the header): `[digest, plan]`, each plan as `main` compiled its `legend`. */
const TWINS: [string, string][] = [
  // RM9.667: round deducted stamps once (was d5705151).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was b268c2c8).
  ["164bacaeeff22196ec51dd95bc59d467b47798bcd92a378a57e079018b3a5dac", "examples/clinic.arch"], // RM9.949 (was b268c2c8); RM9.621: the wall-thickness figures leave the floor for one line of words (was c31fcd69). single rounding of room stamps (was c31fcd69); net room stamps and basis note (was bb4c5242). RM9.45 round 4: half-up net rounding (was 11206415)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 0e304b0d).
  ["6b852acfabceb08f77737422b98aef2fdfbf127bb50387bf68df057ce2ce0973", "examples/corner-cafe.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 299e7d91). RM9.299: fridge redrawn (was 1a98ccca). net room stamps and basis note (was 2439eb68)
  // RM9.347: courtyard-family bedroom window moved along the wall (was 7f5657f4).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was de65b5df).
  ["f89000e91204b0ec9a434771a869e7b24b42160763226931288491f3e0f4f430", "examples/courtyard-family.arch"], // RM9.949 (was de65b5df); RM9.299: fridge redrawn (was 8eadfb2b). RM9.299: bunk_bed and crib redrawn (was 767f6f63); net room stamps and basis note (was ecc34602); SR7.74h: courtyard-family's patio 500 mm deeper, pergola 2800x2000, fire pit and chairs moved west (was 77ad7637); SR7.74a: courtyard-family's garden pieces moved off the overall chain (pergola 3000x2000) (was ea643a46); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was fdfe165d); RM9.613: a door onto a walled-in court is no entrance (was f425a948)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 50489f15).
  ["630e9e96cd9e252ea6082e521708054dc9f48f5938d017da9b49647ab5773f4d", "examples/courtyard-house.arch"], // RM9.949 (was 50489f15); RM9.621: the wall-thickness figures leave the floor for one line of words (was 70a5fd48). RM9.299: fridge redrawn (was 5454e442). Net stamp precision (was 5454e442). net room stamps and basis note (was 71e7ee05). RM9.45 round 4: half-up net rounding (was ea3cf25c)
  // RM9.667: round deducted stamps once (was 7420f367).
  // RM9.949 (was 51354a38): a sliding door is read by its one moving panel, or the example door changed.
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 51354a38).
  ["7dc2cb51ff396a283ec94345dafe77b2812d16329efa066aea61643fa771450f", "examples/garden-house.arch"], // RM9.735: pool fence over lawn (was 4575d26a). RM1.5b: a printed negative half rounds away from zero (was 91c39da2). RM9.299: dryer, fridge redrawn (was e0bb7578). RM9.299: the bicycle redrawn (was d5af5a21); RM9.133: balcony rail written out on its three free sides, none along the door (was 48a1d3cf); single rounding of room stamps (was 48a1d3cf); net room stamps and basis note (was 4c391a11); SR7.74h: garden-house's patio table and umbrella moved 500 mm east and 400 mm north (was 4847bd6e); SR7.74a: garden-house's patio table and umbrella moved off the overall chain (was acf804d2); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was 56d60196); SR7.73: lounger drawn along its length (was 1829e769). RM9.45 round 4: half-up net rounding (was 6d68c851)
  // RM9.936 (RM-D487, was 4e4cdc49): hillside-villa's garage is 200 mm short of two bays and says `expect`.
  // RM9.949 (was a889f88d): a sliding door is read by its one moving panel, or the example door changed.
  // RM9.820 (was a889f88d): overall size rounded to 0.01 mm.
  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was 829d8d2b).
  // RM9.1069: the opening over a stair is drawn over it (was ac17eb5a).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 4e4cdc49).
  // RM9.1103: hints of one accessibility-advisory `W_DOORWAY_BLOCKED` name one lounger, not two; RM-D488: `detourRatio` counts from the door's inner wall face, on the tree joined with the third batch's paint order (RM9.1069) (was b2cc7fd0).
  ["74d16d281276ac63d120935639a29ddedc9ed7b1a7d54fcd601b682b9df09148", "examples/hillside-villa.arch"], // RM9.1013: a `sofa_l` is checked by the L it draws (was 6c0bdae9). RM9.621: the wall-thickness figures leave the floor for one line of words (was 96fcecbd). RM9.594: `W_DOORWAY_BLOCKED` names the second piece in the approach, `sun_lounger`, under the accessibility profile (was 5fcb3e63). RM1.5b: a printed negative half rounds away from zero; RM9.551: lint hints name a change that was tried (was be7326c8). RM9.552: door hints offer only what fits (was 730c62cd). RM9.496: swing gap wording (was 1ff8527f). RM9.299: dishwasher, dryer, fridge redrawn (was f609907e). net room stamps and basis note (was e17a2aeb); SR7.76: the island's hob plate stands a pan landing (HOB_LANDING_MM) from its end (was e6a2d15c); SR7.73: lounger drawn along its length (was e4f13367)
  // RM9.630: parallel jambs on curved doorways (was 640563dd).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 9cd06927).
  ["cdecfa1f16f9307a1ad4572230acaf220241bd22dd7cfebf1c3289b9350b1dc7", "examples/library.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was efc72756). RM9.367: remove duplicate R8000 and φ16000 (was 32c12391). RM9.299: fridge redrawn (was 83553d2d). net room stamps and basis note (was 14f1b293)
  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was dffa8a1c).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 6a685130).
  ["7cd9364ff48e9d397843cbd61aac6dd4faa88f4817e76bd0534d657cd72c878f", "examples/materials.arch"], // RM9.949 (was 6a685130); RM9.621: the wall-thickness figures leave the floor for one line of words (was eb057b2e). RM9.552: door hints offer only what fits (was d6560046). RM9.496: swing gap wording and width at equality (was f25ca25b). net room stamps and basis note (was fb50fcb4); RM9.424: the corner of two walls is mitred (was af03c071); RM9.460: bbox_outer follows the drawn corner; owner agreed 2026-12-25 (was d36ed187)
  // RM9.1003 (was eb3188dc): only W_PATH_TOO_NARROW under accessibility-advisory; it is on the room nearest the entrance, not the first written.
  // RM-D488: `detourRatio` counts from the door's inner wall face (was eb3188dc).
  ["d72df1fb7eef0fc1a0c4883062e62a22092d95020dbb6f84bf4e2c8d3b45b5a0", "examples/remodel.arch"], // RM9.552: door hints offer only what fits (was af6feb3d). RM9.299: fridge redrawn (was 6b132856). net room stamps and basis note (was eda54c29)
  // RM9.651: 17.955 m² of terrace rounds to 17.96 and adds 0.01 to the outdoor total (was 190e4b0b).
  // RM9.755. The garage side path changes the walk and its advisory. (was 59217be59d5fbb19f7b4ca055df55141ccad8233289def17e1aed26b545e6d33)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 33834841).
  ["41b13132cfe72266465237e8d410ef39bda95b6417222abab7754deef0876703", "examples/showcase/drafting-sheets.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 4cb755a8). RM9.516: a default sill is marked `sill_default`; RM9.551: lint hints name a change that was tried (was 056f2676). RM9.552: door hints offer only what fits (was 19dd8c88). RM9.496: swing gap wording and width at equality (was 1211a90d). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 2aa8034a). net room stamps and basis note (was 8fc33d3b); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 01a8345f); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 19670981); SR7.73: lounger drawn along its length (was 2474dade); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was b1fbc512)
  [
    // RM9.651: 17.955 m² of terrace rounds to 17.96 and adds 0.01 to the outdoor total (was 8cadc0bb).
    // RM9.755. The garage side path changes the walk and its advisory. (was 8d4a938417c3e9ee0ec0c2ec0cf646915e5ad691663a8982c9c7b9661d768a2e)
    // RM-D488: `detourRatio` counts from the door's inner wall face (was 0f55062b).
    "65cae0c7c2ea4fa584f0bd1468136ac4773409b92af6c6be6b6ff7c46d0cf25d", // RM9.621: the wall-thickness figures leave the floor for one line of words (was fc31a06b). RM9.516: a default sill is marked `sill_default`; RM9.551: lint hints name a change that was tried (was 65827b9e). RM9.552: door hints offer only what fits (was d32dd996). RM9.496: swing gap wording and width at equality (was 0416bd6c). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was b0a4fc52). net room stamps and basis note (was c2c0c7f4); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 538a4520); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 59d6ad3a); SR7.73: lounger drawn along its length (was cdb64ab1); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 42ef7e64)
    "examples/showcase/drafting-sheets.blueprint.arch",
  ],
  // RM9.651: 17.955 m² of terrace rounds to 17.96 and adds 0.01 to the outdoor total (was e3c6c725).
  // RM9.755. The garage side path changes the walk and its advisory. (was 39bbdda5036b57ea7424bc677344ec0ad7e5b1faa3a18066c7991f4080d6e2a4)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was f4ba3010).
  ["acfc0a7e4bce788847b29ed3a20cd0efb573af0b8252cfd03365e1f936f5da0e", "examples/showcase/drafting-sheets.dark.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was fa0507c7). RM9.516: a default sill is marked `sill_default`; RM9.551: lint hints name a change that was tried (was 31f7f05f). RM9.552: door hints offer only what fits (was 8e4e478c). RM9.496: swing gap wording and width at equality (was 53b32c3c). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 119fff30). net room stamps and basis note (was bcacb86f); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was a1fa9517); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was af417379); SR7.73: lounger drawn along its length (was 2f1164ec); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 152055c0)
  [
    // RM9.651: 17.955 m² of terrace rounds to 17.96 and adds 0.01 to the outdoor total (was 3d9137bc).
    // RM9.755. The garage side path changes the walk and its advisory. (was b968ffda4c52b0658bb54c35fd7ae5459658b75f8960426fd114924c7f080f47)
    // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was fc924d7a).
    // RM-D488: `detourRatio` counts from the door's inner wall face (was fc924d7a).
    "8d0b7c03220c506710f6bda6aeb368cd888a5fd759504c2bd659b913eb51c3c5", // RM9.621: the wall-thickness figures leave the floor for one line of words, and door tag D09 stands where it does with no figure (was 8a959437). RM9.516: a default sill is marked `sill_default`; RM9.551: lint hints name a change that was tried (was 6883e55e). RM9.552: door hints offer only what fits (was c78c8011). RM9.496: swing gap wording and width at equality (was bcb049d9). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 23358b23). Net stamp precision (was 23358b23). net room stamps and basis note (was 8f33458e); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was c21c7d3a); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 6c9303c5); SR7.73: lounger drawn along its length (was b041c757); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was f63a568e). RM9.45 round 4: half-up net rounding (was ead73404)
    "examples/showcase/drafting-sheets.materials.arch",
  ],
  // RM9.651: 17.955 m² of terrace rounds to 17.96 and adds 0.01 to the outdoor total (was b299441b).
  // RM9.755. The garage side path changes the walk and its advisory. (was d8eb17e93c040587af8f1aade5a9f1d61fc24ffd20841f2dc1afcbbead654cd4)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was cb085030).
  ["9baa11c379907725d9744b7acc580192f5cbd81f013114fe3c2e2ab7e7fc82b5", "examples/showcase/drafting-sheets.mono.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was cf29ea64). RM9.516: a default sill is marked `sill_default`; RM9.551: lint hints name a change that was tried (was c13f0b3b). RM9.552: door hints offer only what fits (was e77cb7b6). RM9.496: swing gap wording and width at equality (was 44d459f7). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 4e545283). net room stamps and basis note (was 6c4f9a39); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 1587c5af); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 6074bc77); SR7.73: lounger drawn along its length (was 3a0d2759); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was d10a07ef)
  [
    // RM9.651: 17.955 m² of terrace rounds to 17.96 and adds 0.01 to the outdoor total (was 682ae691).
    // RM9.755. The garage side path changes the walk and its advisory. (was 14a65c8ec514f70f0f8eefa02be27d8640e637a6692f53db52baae87dd7e23ac)
    // RM-D488: `detourRatio` counts from the door's inner wall face (was 61d2adb2).
    "c96d473110b9bd64e0bd46285b3221a0f4d6dc2bba302f9f091d7758da656058", // RM9.621: the wall-thickness figures leave the floor for one line of words (was caa9757e). RM9.516: a default sill is marked `sill_default`; RM9.551: lint hints name a change that was tried (was ef79375c). RM9.552: door hints offer only what fits (was ff791a18). RM9.496: swing gap wording and width at equality (was 406ffd41). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 623847e1). net room stamps and basis note (was c46064b7); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 4ec319ab); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 2dc66bcb); SR7.73: lounger drawn along its length (was 2df2fba3); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 65064b0e)
    "examples/showcase/drafting-sheets.presentation.arch",
  ],
  [
    // RM9.651: 17.955 m² of terrace rounds to 17.96 and adds 0.01 to the outdoor total (was 6b1c251c).
    // RM9.755. The garage side path changes the walk and its advisory. (was 2f0dbdd4cc39594f349a94b4d43bc9f3206e4c3752251ed46c8f17c865b1b474)
    // RM-D488: `detourRatio` counts from the door's inner wall face (was 632a0f2e).
    "2cc27a6d9629f61b0515a88e443973368386cdb70e62e9a3a7b16339efd432d9", // RM9.621: the wall-thickness figures leave the floor for one line of words (was 61b7e179). RM9.516: a default sill is marked `sill_default`; RM9.551: lint hints name a change that was tried (was 975674ee). RM9.552: door hints offer only what fits (was 92bf18ff). RM9.496: swing gap wording and width at equality (was 9773ec87). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was b2ac356a). net room stamps and basis note (was bd38fe17); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was c59934d0); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was cadfd9ea); SR7.73: lounger drawn along its length (was 48da6f82); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 2b0558ee)
    "examples/showcase/drafting-sheets.rendered.arch",
  ],
  [
    // RM9.651: 17.955 m² of terrace rounds to 17.96 and adds 0.01 to the outdoor total (was 7b939449).
    // RM9.755. The garage side path changes the walk and its advisory. (was 703d55673d4745db2a82d9f741a1bae600d6f25aba9dd80bef4dbd3bb140eb94)
    // RM-D488: `detourRatio` counts from the door's inner wall face (was 10ef85bb).
    "e076feb61a2a1dc3838390b23f53084020f0d862575a241760d2437b02cf656e", // RM9.621: the wall-thickness figures leave the floor for one line of words (was 735ace98). RM9.516: a default sill is marked `sill_default`; RM9.551: lint hints name a change that was tried (was 6d696da6). RM9.552: door hints offer only what fits (was 465a416c). RM9.496: swing gap wording and width at equality (was 06c9f2a5). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was e8023f76). net room stamps and basis note (was 23fee645); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 4b4a1079); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 24bb2126); SR7.73: lounger drawn along its length (was 3e2caf92); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 797b3172)
    "examples/showcase/drafting-sheets.theme-from.arch",
  ],
  [
    // RM9.651: 17.955 m² of terrace rounds to 17.96 and adds 0.01 to the outdoor total (was 714ec781).
    // RM9.755. The garage side path changes the walk and its advisory. (was 1592938f1de7035265eb04aa83eb1f22d57173399b7fc9b044ccefe952426ef7)
    // RM-D488: `detourRatio` counts from the door's inner wall face (was 1c38fccc).
    "856b8555215584504272dd0ada1984e96f73e8e6906d29b3edc5c01df3e7523d", // RM9.621: the wall-thickness figures leave the floor for one line of words (was 58de145c). RM9.516: a default sill is marked `sill_default`; RM9.551: lint hints name a change that was tried (was 4165dcb5). RM9.552: door hints offer only what fits (was a289ef76). RM9.496: swing gap wording and width at equality (was 88f92631). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was a58cf500). net room stamps and basis note (was af514eb0); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 4f797670); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 75416cfc); SR7.73: lounger drawn along its length (was 2cfbe1a9); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 1e4da576)
    "examples/showcase/drafting-sheets.theme-override.arch",
  ],
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 2a25ba0d).
  ["5aa90bb959d441dec933f719cde231bbe25f44fd1b1bdf852fc530745bb3caab", "examples/showcase/ferry-terminal.arch"], // RM9.949 (was 2a25ba0d); RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was 4140a00b). RM9.516: a default sill is marked `sill_default` (was 48a1531c). RM9.299: fridge redrawn (was 9b9678ef). net room stamps and basis note (was 8fa5010f); SR7.1a: `dims auto all` replaces the hand dims; two trees smaller and moved clear of the chains (was 16bcff6d); SR7.1e (was 340bf631): the `legend all` twin's `W_DRAWING_OVERFLOW` quotes 56400×23540 mm of drawing area, 3960 mm down (was 22840, 4660 down): the fit no longer reserves the sheet margin under the title block and margin tables, and 3960 mm is what its page grows; SVG unchanged; SR2c: new showcase file, measured on this tree; re-measured after review round 1 (quay stair, core doors, balustrade a partition, legend word); SR7.1h (was 5b533eaf): the `legend all` twin's `W_DRAWING_OVERFLOW` message text reworded (the overrun is what is drawn beyond the building's outer faces; no margin gives way first); its numbers unchanged
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 8e8fc745).
  ["2e34fd2b8f460d15ca8c5160a6b251d6ab72ee5f2f585e76dbdb0fc92c668a0e", "examples/showcase/garden-courtyard.arch"], // RM9.949 (was 8e8fc745); RM9.299: fridge redrawn (was 2079c3c1). net room stamps and basis note (was 8186fe75); SR7.74a: garden-courtyard's raised bed and slide moved off the overall chain (slide turned) (was 25e873a5); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was dab3bd11)
  // RM9.1003 (was 9b0669de): only W_PATH_TOO_NARROW under accessibility-advisory; the nearer room, written later, has its own.
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 7f0a98eb).
  ["2716bafd9450edd3e511088b7d8d9e286d26711dfd5c58a219803d2be262aa0c", "examples/showcase/renovation.arch"], // RM9.949 (was 7f0a98eb); RM9.621: the wall-thickness figures leave the floor for one line of words (was ee4d065e). RM1.5b: a printed negative half rounds away from zero; RM9.516: a default sill is marked `sill_default` (was 26d8fd0d). RM9.552: door hints offer only what fits (was 13114432). RM9.496: swing gap wording and width at equality (was 54760733). RM9.438: example source edited (was 442055c1). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was bc0b3bdf). net room stamps and basis note (was 8dd8ebbe); SR7.1a: `dims auto all` replaces the hand dims (was 3ba5f864); CV11 examples step 2 (hob landings): a 600 mm fridge and sink (were 700), a 400 mm counter either side of the stove (was dc618690)
];

/** Measured at `9db74100`: the shipped plans that write no `legend` (47), one `name digest` line each. */
// RM9.299 kitchen redraw: only these plans move REST. All others reproduce main.
// fridge: bungalow, garden-loft, laneway-house, practice-office, relational, showcase/health-centre, showcase/library-pavilion, showcase/row-houses, studio, terrace-row, tiny-house, townhouse, two-bed, two-storey.
// dishwasher, dryer, fridge, laundry_sink: furnished-flat, showcase/garden-cottage, showcase/riverside-house.
// dishwasher, fridge: showcase/cafe-bakery, showcase/courtyard-home, showcase/kit-of-parts, showcase/kit-of-parts.inline, showcase/studio-office.
// RM9.621: the wall-thickness figures leave the floor for one line of words, and the names a figure had pushed aside go back (was 00124680). condenser, dishwasher, fridge: showcase/city-apartment.
// RM9.630: parallel jambs on curved doorways (was a3d9521b).
// RM9.347: knob-flat bedroom window moved to the right wall (was a3d9521b).
// RM9.651: the two kit net rows and transit-hall schedule change in the no-legend set (was acfc51d0).
// RM9.667: round deducted stamps once (was 5e152e53).
// RM9.1003 (was b1a9c97a): only W_PATH_TOO_NARROW under accessibility-advisory; one or more of: it names the other rooms it holds; it is on the room nearest the entrance, not the first written; the nearer room, written later, has its own.
// RM9.1047: the sentence of W_EMPTY_PLAN, in the library files (was decffdcc, with RM9.1003; c58d1b58 without it).
// RM9.994: the thicker of two walls in line stops where a third meets them squarely (was 9cdc98ea).
// RM9.1069: the opening over a stair is drawn over it (was 683fb658).
// RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 3ab52bb0).
// RM9.984: of these plans only showcase/library-pavilion moves, its describe(): the walk from the lending hall to the children's library is held to the 555 mm between the drum and a door jamb, so its widest way is the cafe's and reads 840 (was 940); describe() only (was 3ab52bb0).
// The fifth batch moved it in two steps. First 4f6241e6 (was fb4cf775): RM-D488, `detourRatio` counts from the door's inner wall face; RM9.923 F2, the walk's cells stand in the middle of the plan; RM9.984, library-pavilion's walk to the children's library reads 840 mm.
// Then RM9.1103 (was 4f6241e6): W_EXIT_APPROACH_BLOCKED under accessibility-advisory is new in garden-cottage and row-houses, says 550 of 1500 mm in riverside-house and has one more hint in city-apartment and courtyard-home; hexagon-pavilion and garden-cottage write `slide right`.
const REST = "832e4b6131bb3257be76f7ba92d83956e9f6154487c04cc73c1bf8d2e3d0acaf"; // RM9.949 (was 3ab52bb0): a sliding door is read by its one moving panel, or the example door changed; RM9.820: overall size rounded to 0.01 mm (was 3ab52bb0). RM9.735: row-house fences over lawns (was 18a4d9fd). RM9.609: hexagon-pavilion's east and west partitions run into the drum (was 8604e33c). RM9.510: a free wall end stops on its last point (was 22257848). RM1.5b: a printed negative half rounds away from zero; RM9.516: a default sill is marked `sill_default`; RM9.542: classroom-block's first pupil pan stands 25 mm along its wall; RM9.551: lint hints name a change that was tried (was d8a78ed7). RM9.552: door hints offer only what fits (was 4412294c). RM1.3e: courtyard-home's and row-houses' doors onto closed ground are no entrances (was 76f9b112). RM9.519: courtyard-home's double door is walked by its free leaf (was d1ec0790). RM1.3c: museum-wings' two main leaves are one doorway (was 58d65078). RM9.469: studio-office source edited (was c2fbaa28). RM9.496: wording, sector distance and equality (was 0d80a19c). RM9.438: seven example sources edited (was aaa6ba02). RM9.367: remove duplicate φ6000 (was 35e97e4d). RM9.299: condenser, dishwasher, dryer, fridge, laundry_sink redrawn (was 5bdfdd39). RM9.299: bunk_bed, crib and vanity redrawn; only `examples/furnished-flat.arch`, `examples/showcase/city-apartment.arch` (vanity) and `examples/showcase/courtyard-home.arch` (bunk_bed, crib), which write no `legend`, draw one (was 64885cfc); RM9.299: the bicycle redrawn; only `examples/showcase/courtyard-home.arch` and `examples/showcase/row-houses.arch`, which write no `legend`, draw one (was 57bdd826); RM9.299: the bidet redrawn; only `examples/furnished-flat.arch` and `examples/showcase/city-apartment.arch`, which write no `legend`, draw one (was 29f061ca); RM-D332 (RM9.283 item 2): `W_SWING_OBSTRUCTED` lists every piece the leaf meets; only `examples/showcase/city-apartment.arch` moves, its `d_bath` warning under `accessibility-advisory` now also naming "mirror" and "bidet" (was 7b806852); RM9.133: balcony rail written out on its three free sides, none along the door (was 2e9fd2d5); Net stamp precision (was bcdf1354). single rounding of room stamps (was 6de3e19d); net room stamps and basis note (was 288a55ea); SR7.1a review of the dims auto showcase: riverside-house, one of the plans that write no `legend`, moves its car 150 mm west; the other plans reproduce (was 11dca407); SR7.1a: the showcase plans that write no `legend` draw their dimensions with `dims auto` (cafe-bakery, city-apartment, courtyard-home, garden-cottage, health-centre, kit-of-parts and its twin, library-pavilion, riverside-house, row-houses, studio-office); the other plans reproduce (was efd9a9b0); SR7.1e (was 01f51cc8): studio-office, one of the plans that write no `legend`: `drawing_fits: false` and `W_DRAWING_OVERFLOW` 110 mm down (its axis bubbles; see test/clause-order-byte-identity.test.ts); the other 46 reproduce; SR7.76: the island's hob plate stands a pan landing (HOB_LANDING_MM) from its end (was 5e7ba90b); review of #1152: riverside-house, one of the plans that write no `legend`: two stools on the hob-free half of the island (was e4c0712f); riverside-house (SR7.73: lounger drawn along its length; the kitchen cooks on an `island` where a `bar_counter` stood in) and garden-cottage (SR7.73), two of the plans that write no `legend` (was 66c0ecdd); SR7.1h (was 14807add): studio-office's `W_DRAWING_OVERFLOW` message text reworded (the overrun is what is drawn beyond the building's outer faces; no margin gives way first); the other plans reproduce; CV11 examples step 2 (hob landings): cafe-bakery, city-apartment and garden-cottage, plans that write no `legend`, stand their hobs between counters; the other plans reproduce (was 40401238). RM9.45 round 4: half-up net rounding (was a8e68766); RM-D228, RM9.124 (4) B (was 98f8ca3b): the example declares `paper A4 landscape` (was 1f50ff93): the example's comment lines cut

suite("`legend all` byte-identity (SR7.34)", () => {
  it("the twins are exactly the shipped plans that write one plain `legend`", () => {
    const writing = ROWS.filter((r) => /^[ \t]*legend\b/m.test(r.src)).map((r) => r.name);
    expect(writing).toEqual(TWINS.map(([, name]) => name));
    for (const r of ROWS.filter((x) => writing.includes(x.name))) {
      expect(legendWordEnd(r.src), r.name).not.toBeNull();
      expect(legendAllTwin(r.src), r.name).toMatch(/^[ \t]*legend all\b/m);
    }
  });

  for (const [pinned, name] of TWINS) {
    it(`\`legend all\` draws, describes and lints ${name} as its \`legend\` did`, () => {
      const row = ROWS.find((r) => r.name === name)!;
      const at = legendWordEnd(row.src)!;
      expect(legendLawDigest(API, legendAllTwin(row.src), makeNodeWorld(row.dir), at)).toBe(pinned);
    }, 30_000);
  }

  it("a shipped plan that writes no `legend` is byte-identical", () => {
    const rest = ROWS.filter((r) => legendWordEnd(r.src) === null);
    expect(rest).toHaveLength(47);
    const lines = rest.map((r) => `${r.name} ${legendLawDigest(API, r.src, makeNodeWorld(r.dir))}`);
    expect(sha256(lines.join("\n"))).toBe(REST);
  }, 60_000);
});
