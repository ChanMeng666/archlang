/**
 * The `double` door kind (plan-soundness PS2.11e): its byte-identity law, its printer and Plan
 * JSON round trips, and what it draws and refuses.
 *
 * ## The law: a plan that writes no `double` door renders, describes and lints as before
 *
 * The digests below are the whole agent-facing payload ({@link allStoreysDigestWithDiagnostics}:
 * every storey's SVG, `describe()` and `lint()`, plus `compile().diagnostics`), **measured against
 * `src/` at `e432c24a`** (`main` with PR #280's stair rules, which has no `double` kind; first taken
 * at `8c2d6150`, re-taken when PR #280's example edits moved `two-storey`) with that tree extracted
 * by `git archive` and this suite's own digest body (`test/helpers/byte-identity-digest.ts`) run against it.
 *
 * The set is every plan of `examples/` and `test/fixtures/` that writes no `double` door and whose
 * payload the same PR left byte-identical: 23 of the 40 (28 examples and 12 fixtures) that write
 * none. The other 17 moved for the PR's lint rules, not for the kind. See “Corpus movement” in
 * `f32afcb66:docs/plans/plan-soundness/research/2026-10-26-ps211e-as-built.md`. Of those, 15 examples were edited to
 * clear `W_HOB_UNDER_WINDOW`, `W_HOB_FRIDGE_GAP` (`garden-house` and `terrace-row` at exactly
 * 300 mm, inside the cited 305), `W_LEAF_TOO_WIDE` (`transit-hall` by becoming a `sliding` door)
 * or `W_DOORWAY_BLOCKED` read from the wall's face (PS2.54); `examples/relational.arch` was too,
 * and is back as `main` has it under the ruling on wide openings (it lints clean again, so its
 * whole payload is `main`'s, and its second-table pin is its whole digest); and
 * `test/fixtures/off-path-bypass.arch` gains `W_DOORWAY_BLOCKED` and is kept as written. Six
 * examples write `double` doors (their wide leaves fixed) and are the kind's own drawings.
 * (The agent gallery is left out: no test may read it, `test/agent-gallery.test.ts`.)
 *
 * The kind's own path is reachable only from its word: `doorLeaves` returns a hinged door's one
 * `doorSwing`, computed by the same arithmetic as before (`swingAlong`), and the resolver adds
 * nothing to a door that does not name the kind. Every plan below exercises hinged doors, and
 * `examples/two-storey.arch` (here) and `examples/terrace-row.arch` (in the second table) the
 * door-kind flagships' paths.
 *
 * Those 17 are pinned by a second table below, without `lint()`, on the source `main` has.
 *
 * `test/fixtures/storeys-eaves-overflow.arch` (PS2.77) was added after the kind: its row is the
 * same digest body run on `e432c24a`'s `src/` (equal to the current tree's).
 * `test/fixtures/lock-before.arch`, `lock-partition-moved.arch` and `lock-window-moved.arch`
 * (preview-and-remodel B1, `test/lock.test.ts`) were added after the kind too: each row is the
 * same digest body on the tree that adds them; they write no `double` door.
 * `examples/remodel.arch` (preview-and-remodel B3b, `test/wall-status-drawing.test.ts`) likewise.
 * `examples/turning-stair.arch` (issue #362, S2) likewise.
 * `examples/knob-flat.arch` likewise (public-surfaces P4: the playground's knobs example).
 * `examples/courtyard-family.arch` likewise (product-roadmap RM8.5: the vocabulary showcase).
 *
 * A digest here moving is a finding to explain before it is a diff to re-measure.
 *
 * Re-measured for AL1 (the north arrow keeps off the dimension and axis bands): 20 digests, of the
 * 20 plans here whose arrow moved off a band. On each moved page exactly one SVG line moved, the
 * arrow's `<g>`, and where the body hashes the Scene, the added `chrome.north` with it; `describe()`,
 * `lint()`, the diagnostics and the steps did not move. Put `main`'s SVG back (`a9db286e`) and drop
 * `chrome.north`, and this body reproduces every old digest; the new ones are this body on the branch.
 *
 * Re-measured for SR.15 (a wrapped room name keeps the spaces its break removed, each run in a
 * `<tspan font-size="0" xml:space="preserve">` between its lines): the rows of plans that draw a
 * wrapped name moved, SVG only. Strip those separators from the branch's SVG and this body
 * reproduces every old digest (`test/byte-identity-baseline.ts`, § SR.15); `describe()`, `lint()`,
 * the diagnostics and the steps did not move.
 */

// Room labels now use net area. Restoring the previous stamps and sheet note recovers the preceding drawing pins.
import { sha256 } from "./helpers/digest.js";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe as suite, expect, it } from "vitest";
import {
  compile,
  describe as describePlan,
  format,
  lint,
  type PlanJson,
  planFromJson,
  planToJson,
} from "../src/index.js";
import { doorLeaves } from "../src/geometry.js";
import { type CompilerApi, allStoreysDigestWithDiagnostics } from "./helpers/byte-identity-digest.js";
import { WHOLE } from "./corpus-digests/whole.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const API: CompilerApi = { compile, describe: describePlan, lint };

/** Measured at `e432c24a` (see the header). */
const BASELINE: [string, string][] = WHOLE.rows([
  "examples/accessible.arch",
  "examples/attached.arch",
  "examples/clinic.arch",
  "examples/corner-cafe.arch",
  "examples/courtyard-family.arch",
  "examples/hexagon-pavilion.arch",
  ["examples/imports.arch", WHOLE.of("examples/imports.arch (no world)")],
  "examples/knob-flat.arch",
  "examples/materials.arch",
  "examples/museum-wing.arch",
  "examples/one-room.arch",
  "examples/parametric.arch",
  "examples/remodel.arch",
  "examples/sheet-notes.arch",
  "examples/turning-stair.arch",
  "examples/two-storey.arch",
  "test/fixtures/axes-grid.arch",
  "test/fixtures/chain30.arch",
  "test/fixtures/dense-bays.arch",
  "test/fixtures/dense-office.arch",
  "test/fixtures/diff-a.arch",
  "test/fixtures/diff-b.arch",
  "test/fixtures/diff-circ-a.arch",
  "test/fixtures/diff-circ-b.arch",
  "test/fixtures/lock-before.arch",
  "test/fixtures/lock-partition-moved.arch",
  "test/fixtures/lock-window-moved.arch",
  "test/fixtures/schedule-sheet.arch",
  "test/fixtures/star30.arch",
  "test/fixtures/storeys-eaves-overflow.arch",
  "test/fixtures/zones-levels.arch",
  "test/fixtures/zones-wings.arch",
]);

suite("`double` door kind — the byte-identity law", () => {
  it.each(BASELINE)("%s: the payload is the one measured before the kind existed", (path, digest) => {
    const src = readFileSync(join(ROOT, path), "utf8");
    expect(/\bdouble\b/.test(src.replace(/double_bed/g, ""))).toBe(false);
    expect(allStoreysDigestWithDiagnostics(API, src)).toBe(digest);
  });
});

/**
 * ## The second law: the 17 plans the first table leaves out draw and describe as on `main`
 *
 * The first table cannot pin the 17 plans this PR moved for its lint rules, so the `doorLeaves`
 * refactor would go unwatched exactly where the edited examples hang most of their hinged doors.
 * This table pins them without `lint()`: every storey's SVG, `describe()` and
 * `compile().diagnostics` ({@link allStoreysDigestWithDiagnostics} with a `lint` that returns
 * nothing), of each plan's source **as it stands on `main`**, measured against `src/` at
 * `e432c24a` (`main` after PR #280, whose stair edits to `garden-house` and `hillside-villa` are in
 * `main`'s source here; first taken at `2c7ca200`) by the same digest body run on a `git archive`
 * of that tree.
 *
 * The test rebuilds `main`'s source from the branch's file by undoing this PR's edits, each a
 * block of whole lines found exactly once, and holds the result to the source SHA-256 recorded in
 * its row (`main`'s bytes when the row was taken; a later comment-only edit moves it, as the studio
 * row notes) before it digests it, so an edit table that drifts cannot pass. Two plans
 * need no edit: `examples/relational.arch` (its table inset is back to 300, the ruling on PR
 * #283; it lints clean, so `lint()` adds `[]` either way and this pin is its whole payload) and `test/fixtures/off-path-bypass.arch`, which gains a lint warning only.
 */
const MAIN_SOURCES: [path: string, payload: string, source: string, undo: [branch: string, main: string][]][] = [
  [
    "examples/bungalow.arch",
    // RM-D488: `detourRatio` counts from the door's inner wall face (was 0d76943e).
    "6087efa35ed569c28ed861cc6b0b11f3dc19b9c2aa55939c44895b696980fdc6", // RM9.949 (was 0d76943e); RM9.621: the wall-thickness figures leave the floor for one line of words (was be586274). RM9.299: fridge redrawn (was f1bd13e9). net room stamps and basis note (was 0eb546d4); CV13 (was 4125b726): example source edited (chairs added)
    "6d1634cdcf91a19381c6e8b36be0412cf8c379a8913b66f139d83770a2c3552d", // CV13 (was f6ba848b): example source edited (chairs added)
    [
      // CV11-examples: undo the hob-landing edits first, so the rows below rebuild the same source.
      [
        "  furniture kitchen_sink against wall shell segment 3 offset 1800 in r_kitchen  # under the window\n  furniture stove        against wall shell segment 3 offset 2900 in r_kitchen",
        "  furniture kitchen_sink against wall shell segment 3 offset 2000 in r_kitchen  # under the window\n  furniture stove        against wall shell segment 3 offset 2800 in r_kitchen",
      ],
      [
        "  furniture chair at (4050,2750) size 500x500 facing t_dining in r_living\n  furniture counter against wall shell segment 3 offset 2400 size 400x600 in r_kitchen\n  furniture counter against wall shell segment 3 offset 3400 size 400x600 in r_kitchen",
        "  furniture chair at (4050,2750) size 500x500 facing t_dining in r_living",
      ],
      [
        "  furniture kitchen_sink against wall shell segment 3 offset 2000 in r_kitchen  # under the window\n  furniture stove        against wall shell segment 3 offset 2800 in r_kitchen",
        "  furniture kitchen_sink against wall shell segment 3 offset 1900 in r_kitchen  # under the window\n  furniture stove        against wall shell segment 3 offset 1100 in r_kitchen",
      ],
      [
        "  furniture counter      against wall shell segment 3 offset 1100 in r_kitchen",
        "  furniture counter      against wall shell segment 3 offset 2600 in r_kitchen",
      ],
    ],
  ],
  [
    "examples/courtyard-house.arch",
    // RM-D488: `detourRatio` counts from the door's inner wall face (was 8b5d4e89).
    "a2a091acbb6ab76cc6d39edd2d9dd0df70a5a528509b531781427dcf0e752d56", // RM9.949 (was 8b5d4e89); RM9.621: the wall-thickness figures leave the floor for one line of words (was bc88d30d). RM9.299: fridge redrawn (was fd11f154). Net stamp precision (was fd11f154). net room stamps and basis note (was 67e96843); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 9dc281ff); CV13 (was 657cad4c): example source edited (chairs added). RM9.45 round 4: half-up net rounding (was d60addb8)
    // RM9.658: the rebuilt source includes the revised zone comment (was b38deef7).
    "50d126427a31d6e25f32345559c151d5cc09937d3dda83583b78761bf4ff85d6", // CV13 (was 0bc00da7): example source edited (chairs added)
    [
      // CV11-examples: undo the hob-landing edits first, so the rows below rebuild the same source.
      [
        "  furniture kitchen_sink against wall shell segment 0 offset 14500 in r_kitchen\n  furniture stove        against wall shell segment 0 offset 13200 in r_kitchen\n  furniture counter      against wall shell segment 0 offset 13800 in r_kitchen",
        "  furniture kitchen_sink against wall shell segment 0 offset 14400 in r_kitchen\n  furniture stove        against wall shell segment 0 offset 13100 in r_kitchen\n  furniture counter      against wall shell segment 0 offset 13700 in r_kitchen",
      ],
      [
        "  furniture chair at (r_dining.cx + 150, r_dining.cy + 500) size 500x500 facing t_dining in r_dining\n  furniture counter against wall shell segment 0 offset 12725 size 350x600 in r_kitchen",
        "  furniture chair at (r_dining.cx + 150, r_dining.cy + 500) size 500x500 facing t_dining in r_dining",
      ],
      [
        "  furniture kitchen_sink against wall shell segment 0 offset 14400 in r_kitchen\n  furniture stove        against wall shell segment 0 offset 13100 in r_kitchen\n  furniture counter      against wall shell segment 0 offset 13700 in r_kitchen",
        "  furniture kitchen_sink against wall shell segment 0 offset 13100 in r_kitchen\n  furniture stove        against wall shell segment 0 offset 13800 in r_kitchen\n  furniture counter      against wall shell segment 0 offset 14400 in r_kitchen",
      ],
    ],
  ],
  [
    "examples/furnished-flat.arch",
    // RM-D488: `detourRatio` counts from the door's inner wall face (was 5889cf2e).
    "f3eec288054b7925f5e886175be9fac248d7155d061c5bd288015af86551d65b", // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 8b24f015). RM9.299: vanity redrawn (was f1529fd9); RM9.299: the bidet redrawn (was 620f2299); net room stamps and basis note (was 890920d3)
    "24fbdc37c75eb776d93dd062d5d4870f74b4c7313ea04ed94de7d3b816d05861",
    [
      // CV11-examples: undo the hob-landing edits first, so the rows below rebuild the same source.
      [
        "  furniture counter       against wall w_north offset 5250 size 400x600 in r_kitchen\n  furniture kitchen_sink  against wall w_north offset 6800 in r_kitchen\n  furniture stove         against wall w_north offset 5750 in r_kitchen\n  furniture range_hood    against wall w_north offset 5750 in r_kitchen\n  furniture dishwasher    against wall w_north offset 7500 in r_kitchen",
        "  furniture counter       against wall w_north offset 5650 size 1200x600 in r_kitchen\n  furniture kitchen_sink  against wall w_north offset 6650 in r_kitchen\n  furniture stove         against wall w_north offset 7950 in r_kitchen\n  furniture range_hood    against wall w_north offset 7350 in r_kitchen\n  furniture dishwasher    against wall w_north offset 7350 in r_kitchen",
      ],
      [
        "  furniture bidet   against wall w_east  offset 8500 in r_bath\n  furniture counter against wall w_north offset 6225 size 350x600 in r_kitchen\n  furniture counter against wall w_north offset 8050 size 500x600 in r_kitchen",
        "  furniture bidet   against wall w_east  offset 8500 in r_bath",
      ],
      [
        "  furniture stove         against wall w_north offset 7950 in r_kitchen",
        "  furniture stove         against wall w_north offset 7350 in r_kitchen",
      ],
      [
        "  furniture dishwasher    against wall w_north offset 7350 in r_kitchen",
        "  furniture dishwasher    against wall w_north offset 7950 in r_kitchen",
      ],
    ],
  ],
  [
    "examples/garden-house.arch",
    // RM9.667: round deducted stamps once (was 62defc03).
    // RM-D488: `detourRatio` counts from the door's inner wall face (was d5c550e7).
    "79a9864e5eb5b869f21ee33d42f70f951476e1ff39953ae9f257494e17b1341b", // RM9.949 (was d5c550e7); RM9.735: pool fence over lawn (was c1217da2). RM9.299: dryer, fridge redrawn (was 4855945e). RM9.299: the bicycle redrawn (was 19afc573); RM9.133: balcony rail written out on its three free sides, none along the door (was ab927347); single rounding of room stamps (was ab927347); net room stamps and basis note (was 55c7e209); SR7.74h: garden-house's patio table and umbrella moved 500 mm east and 400 mm north (was 98821f3c); SR7.74a: garden-house's patio table and umbrella moved off the overall chain (was 540ea2cf); SR7.73: lounger drawn along its length (was d7ca8d18); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 2ae03606); SR7.2: level 2 draws only a balcony, no ground, so it drops the lot line and its frame (was f35b0542); plan fix: lounger moved out of the dims band (SR7.1 review M2) (was 4db42caf); SR7.1 (was 9fd6720a; chains stand off the building, not the ground); SR7.37 (was a9cf2cb3; label mask); RM1.3a, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was f6ce8908). RM9.45 round 4: half-up net rounding (was fea317ea)
    "a2bef9d82cdb3304100505ca64e496ac7c7075ce90eee73ed44a54ef31e423d1", // RM9.138: the example's comment on the derived rail corrected at the same length, and this digest reads the source text (was 30dd1aa3). RM9.133: balcony rail written out on its three free sides, none along the door (was d0f6cb97); SR7.74h: garden-house's patio table and umbrella moved 500 mm east and 400 mm north (was e6dc169b); SR7.74a: garden-house's patio table and umbrella moved off the overall chain (was e177dbc3); SR7.73: lounger drawn along its length (was 8c8d6738); plan fix: lounger moved out of the dims band (SR7.1 review M2) (was 847c9b74); source: RM1.4 writes the four snapped sizes (same length; was 7b0be7cc); CO.1 writes its snapped `against` sizes out, here and in the undo block: less those clauses the rebuilt source is main's, and the payload is unchanged (was 6ad0c1d8); CV14: example source edited (stairwell void added) (was 52ea7948)
    [
      // CV11-examples: undo the hob-landing edits first, so the rows below rebuild the same source.
      [
        "    furniture stove        against wall w_e1 offset 1700 in r_kitchen",
        "    furniture stove        against wall w_e1 offset 1600 in r_kitchen",
      ],
      [
        "    furniture counter      against wall w_e1 offset 2300 in r_kitchen",
        "    furniture counter      against wall w_e1 offset 2500 in r_kitchen",
      ],
      [
        "    furniture shrub      at (12600,1300)  size 900x900\n    furniture counter against wall w_e1 offset 1200 size 400x600 in r_kitchen",
        "    furniture shrub      at (12600,1300)  size 900x900",
      ],
      [
        "    furniture fridge       against wall w_e1 offset 3200 size 600x700 in r_kitchen\n    furniture counter      against wall w_e1 offset 2500 in r_kitchen",
        "    furniture fridge       against wall w_e1 offset 2500 size 600x700 in r_kitchen\n    furniture counter      against wall w_e1 offset 3200 in r_kitchen",
      ],
    ],
  ],
  [
    "examples/garden-loft.arch",
    // RM-D488: `detourRatio` counts from the door's inner wall face (was bbad4083).
    "f2b19ada8e9d87db4ca2264e47e0c7481dc6e9e5b2fc2e27a887936807de83be", // RM9.621: the wall-thickness figures leave the floor for one line of words (was 6cbb83a3). RM9.299: fridge redrawn (was f007f564). net room stamps and basis note (was dc48ea98); CV13 (was 869e2d6a): example source edited (chairs added)
    "90745712a9acd32053f024d8a55d9c7e134df43163a320508486b48c3ee6bf28", // RM9.880: the comment that opens the example corrected at the same length, and this digest is the source text's own; the payload above is unchanged (was f38979fb). CV13 (was e5124b3f): example source edited (chairs added)
    [
      // RM9.438: undo the basin's move off the shower first, so the rows below rebuild the same source.
      [
        "  furniture basin  in r_bath anchor top          flush size 600x450",
        "  furniture basin  in r_bath anchor bottom-right flush size 600x450",
      ],
      // CV11-examples: undo the hob-landing edits first, so the rows below rebuild the same source.
      [
        "  furniture stove        against wall w_west offset 1700 in r_live\n  furniture kitchen_sink against wall w_west offset 2800 in r_live",
        "  furniture stove        against wall w_west offset 1900 in r_live\n  furniture kitchen_sink against wall w_west offset 2700 in r_live",
      ],
      [
        "  furniture chair  in r_live anchor top inset TABLE_Y + TABLE_D + 50 size 500x500 facing t_dining\n  furniture counter against wall w_west offset 2200 size 400x600 in r_live",
        "  furniture chair  in r_live anchor top inset TABLE_Y + TABLE_D + 50 size 500x500 facing t_dining",
      ],
      [
        "  furniture stove        against wall w_west offset 1900 in r_live\n  furniture kitchen_sink against wall w_west offset 2700 in r_live\n  furniture counter      against wall w_west offset 1100 in r_live",
        "  furniture stove        against wall w_west offset 1100 in r_live\n  furniture kitchen_sink against wall w_west offset 1900 in r_live\n  furniture counter      against wall w_west offset 2700 in r_live",
      ],
    ],
  ],
  [
    "examples/hillside-villa.arch",
    // RM9.949 (was fa266c04): a sliding door is read by its one moving panel, or the example door changed.
    // RM9.820 (was fa266c04): overall size rounded to 0.01 mm.
    // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was a76bba6c).
    // RM9.1069: the opening over a stair is drawn over it (was 1acfa397).
    // RM-D488: `detourRatio` counts from the door's inner wall face (was fa266c04).
    // RM-D488: `detourRatio` counts from the door's inner wall face, on the tree joined with the third batch's paint order (RM9.1069) (was 5194424f).
    "01a4a38c90469fdd1d0b81903f9ff177f45f707d940b7656c0d90f2f0729640f", // RM9.1013: a `sofa_l` is checked by the L it draws (was 251c9dee). RM9.621: the wall-thickness figures leave the floor for one line of words (was 9ec73d42). RM9.299: dishwasher, dryer, fridge redrawn (was d93cfa07). net room stamps and basis note (was b8f8989a); SR7.76: the island's hob plate stands a pan landing (HOB_LANDING_MM) from its end (was f639aecb); SR7.73: lounger drawn along its length (was 30c01c1b); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 1bd99f3f); SR7.1 (was 1d76944e; chains stand off the building, not the ground); SR7.37 (was 67918842; label mask); RM1.3a, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 9e118d9f)
    // RM9.936 (RM-D487, was ec484bf0): hillside-villa's garage is 200 mm short of two bays and says `expect`.
    "69c5e8ffeca55afda36573fb1ea9512fe286c6bd5b48b21e7eaed05d478afae2", // RM1.5b: hillside-villa writes its garage door `at 2800`, was 2750: the same place (was c2e194f3). SR7.73: lounger drawn along its length (was 9e212d07); source: RM1.4 writes the 17 snapped values and its comment of one (same length; was 8aff5c59); CO.1 writes its snapped `against` sizes out, here and in the undo block: less those clauses the rebuilt source is main's, and the payload is unchanged (was 743e5cde); CV14: example source edited (stairwell void added) (was 44fdb87e)
    [
      // CV11-examples: undo the hob-landing edits first, so the rows below rebuild the same source.
      [
        "    furniture counter        against wall shell segment 1 offset 4800 size 1000x600 in r_kitchen\n    furniture kitchen_sink   against wall shell segment 1 offset 5700 in r_kitchen",
        "    furniture counter        against wall shell segment 1 offset 4900 size 1000x600 in r_kitchen\n    furniture kitchen_sink   against wall shell segment 1 offset 5800 in r_kitchen",
      ],
      [
        "    furniture dishwasher     against wall shell segment 1 offset 6400 in r_kitchen",
        "    furniture dishwasher     against wall shell segment 1 offset 6600 in r_kitchen",
      ],
      [
        "    furniture sun_lounger at (11200,8700) size 1900x700 rotate 90 in r_terrace\n    furniture counter against wall shell segment 1 offset 6900 size 400x600 in r_kitchen\n    furniture counter against wall shell segment 1 offset 7900 size 400x600 in r_kitchen",
        "    furniture sun_lounger at (11200,8700) size 1900x700 rotate 90 in r_terrace",
      ],
      [
        "    furniture stove          against wall shell segment 1 offset 7400 in r_kitchen\n    furniture dishwasher     against wall shell segment 1 offset 6600 in r_kitchen\n    furniture fridge         against wall w_l1_band_e offset 4700 size 600x700 in r_kitchen",
        "    furniture stove          against wall shell segment 1 offset 6500 in r_kitchen\n    furniture dishwasher     against wall shell segment 1 offset 7100 in r_kitchen\n    furniture fridge         against wall shell segment 1 offset 7700 size 600x700 in r_kitchen",
      ],
    ],
  ],
  [
    "examples/laneway-house.arch",
    "ed77e3d54fb8c2d23a73cc65dfced86ea517b4e2b3bc1bd1267b16ca7de20c8b", // RM9.949 (was ee7e3aa5); RM9.621: the wall-thickness figures leave the floor for one line of words (was 15633b79). RM1.5b: the north arrow's last decimal rounds a half away from zero (was e7ff193e). RM9.299: fridge redrawn (was fecee67b). net room stamps and basis note (was ab7e0a2c); CV13 (was 4d5dee59): example source edited (chairs added)
    "a86cb33a28aeb327593519251b8edef5872fe606639867cbb0cd51612a5f3d44", // CV13 (was cd383a3a): example source edited (chairs added)
    [
      // CV11-examples: undo the hob-landing edits first, so the rows below rebuild the same source.
      [
        "  furniture stove        against wall w_west offset 1000 in r_live\n  furniture kitchen_sink against wall w_west offset 2100 in r_live",
        "  furniture stove        against wall w_west offset 1200 in r_live\n  furniture kitchen_sink against wall w_west offset 2000 in r_live",
      ],
      [
        "  furniture chair  in r_live anchor top inset r_live.cy - r_live.top + 450 + 50 size 500x500 facing t_dining\n  furniture counter against wall w_west offset 1500 size 400x600 in r_live",
        "  furniture chair  in r_live anchor top inset r_live.cy - r_live.top + 450 + 50 size 500x500 facing t_dining",
      ],
      [
        "  furniture fridge       against wall w_west offset 3600 in r_live",
        "  furniture fridge       against wall w_west offset 400  in r_live",
      ],
      [
        "  furniture counter      against wall w_west offset 400  in r_live",
        "  furniture counter      against wall w_west offset 2800 in r_live",
      ],
    ],
  ],
  [
    "examples/practice-office.arch",
    // RM9.667: round deducted stamps once (was 8e46d527).
    // RM-D488: `detourRatio` counts from the door's inner wall face (was 6baab483).
    "531282c127ebf62ffb94a9c035d1c755c887e95090fee69d19c4bf9f3f952539", // RM9.621: the wall-thickness figures leave the floor for one line of words (was aa88174d). RM9.299: fridge redrawn (was 5d30a853). single rounding of room stamps (was 5d30a853); net room stamps and basis note (was 3ea0ea96); SR7.37 (was e2fb1bc8; tag fill). RM9.45 round 4: half-up net rounding (was 432ef02f)
    "a9ce310bf0cf4c4fb19e2f6601234f341ffa32daefd22e9679971bc979940a0b",
    [
      // CV11-examples: undo the hob-landing edits first, so the rows below rebuild the same source.
      [
        "  furniture counter against wall w_s2 offset 3100 in r_break",
        "  furniture counter against wall w_s2 offset 3600 in r_break",
      ],
      [
        "  furniture stove against wall w_s2 offset 3700 in r_break",
        "  furniture stove against wall w_s2 offset 4300 in r_break",
      ],
      [
        "  furniture basin against wall w_s3 offset 2200 in r_wc\n  furniture counter against wall w_s2 offset 4300 in r_break",
        "  furniture basin against wall w_s3 offset 2200 in r_wc",
      ],
      [
        "  furniture counter against wall w_s2 offset 3600 in r_break\n  furniture fridge against wall w_s2 offset 2400 in r_break",
        "  furniture counter against wall w_s2 offset 2400 in r_break\n  furniture fridge against wall w_s2 offset 3600 in r_break",
      ],
      // PS2.74: the accessible-WC pan moved into the 400–500 mm band.
      [
        "  furniture wc against wall shell segment 2 offset 8200 in r_wc",
        "  furniture wc against wall shell segment 2 offset 7450 in r_wc",
      ],
    ],
  ],
  [
    "examples/relational.arch",
    // RM-D488: `detourRatio` counts from the door's inner wall face (was f07977d5).
    "76cf5a4fbc3288713ba958a1f91af654e05e9e3735a5a080331d8608bbf7428d", // RM9.299: fridge redrawn (was 1e653579). net room stamps and basis note (was c663c258); `centreline_at`, see ./byte-identity-baseline.ts
    "8034d1bda180d886dd5fa3e053155b20f1508131985434735c5bdc283bd74053",
    [
      // CV11-examples: undo the hob-landing edits, so the row rebuilds the same source.
      [
        "  furniture counter against wall exterior segment 1 offset 1300 size 600x600 in kitchen\n  furniture sink    against wall exterior segment 1 offset 2000 size 800x600 in kitchen",
        "  furniture counter against wall exterior segment 1 offset 1500 size 600x600 in kitchen\n  furniture sink    against wall exterior segment 1 offset 2300 size 800x600 in kitchen",
      ],
      [
        "  furniture id=fridge fridge against wall exterior segment 1 offset 700 size 600x650 in kitchen\n  furniture counter against wall exterior segment 1 offset 2600 size 400x600 in kitchen\n  furniture counter against wall exterior segment 1 offset 3600 size 400x600 in kitchen",
        "  furniture id=fridge fridge against wall exterior segment 1 offset 700 size 600x650 in kitchen",
      ],
    ],
  ],
  [
    "examples/studio.arch",
    // RM-D488: `detourRatio` counts from the door's inner wall face (was 390dace9).
    "712092942d2e240d0aab4598122e4918565bb3b6b827e09e6c2fdf2ea3891ef7", // RM9.299: fridge redrawn (was 9e6bc6be). net room stamps and basis note (was ba207b41)
    // RM0.2b: the source hash moved c9c1f50e… -> 52ead9d1… because the header comment was corrected (comment only);
    // the payload digest above is unchanged, so SVG, describe() and lint() did not move.
    "52ead9d18570bac87fba18b6171e4f544f3603cb44e839fdbbb22be54c79350a",
    [
      // RM9.211: undo the header comment's correction (comment only, same bytes and lines), so the
      // rows below rebuild the source this row's hash was taken on.
      [
        "# Default lint reports one W_SCALE_WITHOUT_PAPER (scale 1:50, no paper); `uk-residential-advisory`\n# adds W_ROOM_TOO_SMALL (the bedroom). The front door opens into the living room, a cased opening\n# joins it to the hall; bedroom and bath each have a door off the hall.",
        "# Default lint reports no warning; `uk-residential-advisory` reports one W_ROOM_TOO_SMALL (the\n# bedroom). The front door opens into the living room, a cased opening joins it to the\n# hall; bedroom and bath each have a door off the hall. No door sweeps onto furniture.",
      ],
      // CV11-examples: undo the hob-landing edits first, so the rows below rebuild the same source.
      [
        "  # Kitchen run along the north wall: sink · counter · stove · counter · fridge (drawn as symbols).",
        "  # Kitchen run along the north wall: sink · stove · counter · fridge (drawn as symbols).",
      ],
      [
        "  furniture counter      at (2100,250) size 600x600\n  furniture stove        at (1500,250) size 600x600",
        "  furniture counter      at (1950,250) size 600x600\n  furniture stove        at (1200,250) size 600x600",
      ],
      [
        "  furniture wc     against r_bath.bottom offset 700 size 400x700\n  furniture counter at (1100,250) size 400x600",
        "  furniture wc     against r_bath.bottom offset 700 size 400x700",
      ],
      [
        "  # Kitchen run along the north wall: sink · stove · counter · fridge (drawn as symbols).",
        "  # Kitchen run along the north wall: sink · counter · stove · fridge (drawn as symbols).",
      ],
      [
        "  furniture counter      at (1950,250) size 600x600\n  furniture stove        at (1200,250) size 600x600",
        "  furniture counter      at (1200,250) size 600x600\n  furniture stove        at (1950,250) size 600x600",
      ],
    ],
  ],
  [
    "examples/terrace-row.arch",
    // RM9.667: round deducted stamps once (was 280bdd66).
    // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was c2c268bd).
    "e1586dc99efb0d4adcc7eb9e306caf69088bc84957c87b83bfad924daf30a529", // RM9.949 (was c2c268bd); RM1.5b: the north arrow's last decimal rounds a half away from zero (was 5ee73d24). RM9.299: fridge redrawn (was 51539b06). Net stamp precision (was 21d1178d). single rounding of room stamps (was 51539b06); net room stamps and basis note (was 682a2584); CV08 (was 5b45dd46): example source edited (sofa turned to face the room)
    "c4385d43d9030ec79ae4779b307dabf19d43cbe3c4660e43c74c27de44fc41c9", // CV08 (was ce926d75): example source edited (sofa turned to face the room)
    [
      // CV11-examples: undo the hob-landing edits first, so the rows below rebuild the same source.
      [
        "    furniture id=f_sink   kitchen_sink against wall shell segment 1 offset 6850 in living\n    furniture id=c_land_a counter      against wall shell segment 1 offset 7450 size 400x600 in living\n    furniture id=f_stove  stove        against wall shell segment 1 offset 7950 in living\n    furniture id=c_land_b counter      against wall shell segment 1 offset 8450 size 400x600 in living\n    furniture id=f_fridge fridge       against wall shell segment 1 offset 6150 in living",
        "    furniture id=f_sink   kitchen_sink against wall shell segment 1 offset 6300 in living\n    furniture id=f_stove  stove        against wall shell segment 1 offset 7200 in living\n    furniture id=f_fridge fridge       against wall shell segment 1 offset 8150 in living",
      ],
      [
        "    furniture id=f_fridge fridge       against wall shell segment 1 offset 8150 in living",
        "    furniture id=f_fridge fridge       against wall shell segment 1 offset 8100 in living",
      ],
    ],
  ],
  [
    "examples/themed.arch",
    // RM9.923 F2, the walk's cells stand in the middle of the plan (was 835b5ce5).
    "771ffc38d5aaed97d4102e6edcbd052cf1f459c28f18961673726f46f020d0b7", // RM1.5b: a printed negative half rounds away from zero (was 9a0a01ee). net room stamps and basis note (was 8481a83e)
    "e8195ad63a1af314dd906352eaedb04ebd9ce4f5f28fb7716eb24ad4c82a5bfb",
    [
      [
        "  door   at (3000,3000) width 900  wall partition hinge left swing in",
        "  door   at (3000,2000) width 900  wall partition hinge left swing in",
      ],
    ],
  ],
  [
    "examples/tiny-house.arch",
    // RM-D488: `detourRatio` counts from the door's inner wall face (was 4211c7b9).
    "0144b83dda39911100865ca180f86d494f2df5d781ac894a983782d0b44beca7", // RM9.299: fridge redrawn (was c6477f3f). net room stamps and basis note (was e2c6cec1)
    "720d91aae86b2b3a346c34faf45e2352a26da352ce103450ead8a1d248389efa",
    [
      // RM9.438: undo the sink and corner worktop changing places first, so the rows below rebuild the same source.
      [
        "  window id=n_galley at (700,0)     width 900  wall shell   # over the worktop",
        "  window id=n_galley at (700,0)     width 900  wall shell   # over the sink",
      ],
      [
        "  # from the stove and still ends where the bed begins. A worktop fills the corner and the sink\n  # stands past it on the west wall (segment 3, walked from (0,2800)), its front clear: a",
        "  # from the stove and still ends where the bed begins. A worktop also turns the corner onto\n  # the west wall (segment 3, walked from (0,2800)): a",
      ],
      [
        "  furniture counter      against wall shell segment 0 offset 400  size 600x600 in r_main",
        "  furniture kitchen_sink against wall shell segment 0 offset 400  size 600x600 in r_main",
      ],
      [
        "  furniture kitchen_sink against wall shell segment 3 offset 1900 size 400x600 in r_main",
        "  furniture counter      against wall shell segment 3 offset 1900 size 400x600 in r_main",
      ],
      // CV11-examples: undo the hob-landing edits first, so the rows below rebuild the same source.
      [
        "  # ---- galley: catalogued fixtures, no coordinates --------------------------",
        "  # ---- galley: four catalogued fixtures, no coordinates ---------------------",
      ],
      [
        "  # run, walked from (0,0) — and most footprints come from the catalogue, so no width,",
        "  # run, walked from (0,0) — and the footprints come from the catalogue, so no width,",
      ],
      [
        "  # the flames' curtain, and the fridge is a 500 mm slimline: it keeps a worktop's 350 mm\n  # from the stove and still ends where the bed begins. A worktop also turns the corner onto\n  # the west wall (segment 3, walked from (0,2800)): a",
        "  # the flames' curtain, and the fridge is a 500 mm slimline: it keeps a worktop's 305 mm\n  # from the stove and still ends where the bed begins. The worktop turns the corner onto the\n  # west wall (segment 3, walked from (0,2800)), the one run left beside the sink: a",
      ],
      [
        "  furniture kitchen_sink against wall shell segment 0 offset 400  size 600x600 in r_main",
        "  furniture kitchen_sink against wall shell segment 0 offset 500  in r_main",
      ],
      [
        '  furniture ladder   at (4650,100)  size 600x700   label "Ladder"   in r_main\n  furniture counter against wall shell segment 0 offset 925  size 450x600 in r_main\n  furniture counter against wall shell segment 0 offset 1925 size 350x600 in r_main',
        '  furniture ladder   at (4650,100)  size 600x700   label "Ladder"   in r_main',
      ],
      [
        "  # depth or wall face is written down twice. The stove stands past the window's end, off\n  # the flames' curtain, and the fridge is a 500 mm slimline: it keeps a worktop's 305 mm\n  # from the stove and still ends where the bed begins. The worktop turns the corner onto the",
        "  # depth or wall face is written down twice. The worktop turns the corner onto the",
      ],
      [
        "  furniture stove        against wall shell segment 0 offset 1450 in r_main\n  furniture fridge       against wall shell segment 0 offset 2350 size 500x650 in r_main",
        "  furniture stove        against wall shell segment 0 offset 1200 in r_main\n  furniture fridge       against wall shell segment 0 offset 1800 in r_main",
      ],
    ],
  ],
  [
    "examples/townhouse.arch",
    // RM-D488: `detourRatio` counts from the door's inner wall face (was 8b9c038c).
    "826e4d08e5dbe1283274409f97b5ba99dec2fec744b4b03fa792346a3155d34f", // RM9.949 (was 8b9c038c); RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was 557fa3c7). RM9.299: fridge redrawn (was 1778079d). net room stamps and basis note (was f53bf75d); SR7.38 (was 53ab5829; thickness figure outside its unchained wall); RM1.3a, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; CV13 (was 2cdbb29b): example source edited (chairs added); CV08 (was e741d25e): example source edited (sofa turned to face the room); CV14: example source edited (stairwell void added) (was b5f2d17b)
    "e42c90a5e62afa2142222aa8c232d20ac6f161399d1c38041566804ad1a9d72b", // RM9.949 (was 472a5c8b); CV13 (was 6173926c): example source edited (chairs added); CV08 (was 5ef67caa): example source edited (sofa turned to face the room); CV14: example source edited (stairwell void added) (was 8953b691)
    [
      // CV11-examples: undo the hob-landing edits first, so the rows below rebuild the same source.
      [
        "    furniture stove        against wall shell segment 3 offset 2300 in r_kitchen\n    furniture fridge       against wall shell segment 3 offset 3300 in r_kitchen",
        "    furniture stove        against wall shell segment 3 offset 2100 in r_kitchen\n    furniture fridge       against wall shell segment 3 offset 3200 in r_kitchen",
      ],
      [
        "    furniture chair at (r_kitchen.cx - 250, r_kitchen.cy + 500)  size 500x500 facing t_dining in r_kitchen\n    furniture counter against wall shell segment 3 offset 1800 size 400x600 in r_kitchen\n    furniture counter against wall shell segment 3 offset 2800 size 400x600 in r_kitchen",
        "    furniture chair at (r_kitchen.cx - 250, r_kitchen.cy + 500)  size 500x500 facing t_dining in r_kitchen",
      ],
      [
        "    furniture fridge       against wall shell segment 3 offset 3200 in r_kitchen",
        "    furniture fridge       against wall shell segment 3 offset 2900 in r_kitchen",
      ],
    ],
  ],
  [
    "examples/transit-hall.arch",
    // RM9.651: 65.475 m² rounds to 65.48 in the unpaid zone and adds 0.01 to both totals (was e826ac6b).
    // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 81200e0a).
    "c4e6f0e09e61249fc73013497722852f654e760174765224180c6be450547582", // RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was 68cfbc56). net room stamps and basis note (was 14ed0b47)
    "523c0f5bac7ee09915107b0595039e1c4d8b3378b4269636527e638ed6efdb16",
    [
      [
        "  door id=d_main sliding at (45000,40000) width 4000 wall shell",
        "  door id=d_main at (45000,40000) width 4000 wall shell swing into r_unpaid",
      ],
    ],
  ],
  [
    "examples/two-bed.arch",
    // RM-D488: `detourRatio` counts from the door's inner wall face (was 204db0d3).
    "0a5ced61c1e2be6a6dbd8b78766bff5c3ec0b67f9dbc163bdd2a850bd0e6fe0f", // RM9.299: fridge redrawn (was 0490b0b2). net room stamps and basis note (was cddc3536); `centreline_at`, see ./byte-identity-baseline.ts; CV13 (was 773304f8): example source edited (chairs added)
    "502b59c3033ecb085a481fa251d1845d4a9a90a128af1b1b23985f6a18df5571", // source: RM1.4 writes the two snapped sizes (same length; was 64900f55); CO.1 writes its fridge's snapped `against` size out: less that clause the rebuilt source is main's, and the payload is unchanged (was b2007915); CV13 (was a0afaf24): example source edited (chairs added)
    [
      // CV11-examples: undo the hob-landing edits first, so the rows below rebuild the same source.
      [
        "  furniture stove        against wall exterior segment 3 offset 5000 in r_living",
        "  furniture stove        against wall exterior segment 3 offset 5300 in r_living",
      ],
      [
        "  furniture chair  at (1200,6700) size 500x500 facing t_dining in r_living\n  furniture counter against wall exterior segment 3 offset 5500 size 400x600 in r_living\n  furniture counter against wall exterior segment 3 offset 4500 size 400x600 in r_living",
        "  furniture chair  at (1200,6700) size 500x500 facing t_dining in r_living",
      ],
      [
        "  furniture stove        against wall exterior segment 3 offset 5300 in r_living",
        "  furniture stove        against wall exterior segment 3 offset 6800 in r_living",
      ],
      [
        "  furniture counter      against wall exterior segment 3 offset 6800 in r_living",
        "  furniture counter      against wall exterior segment 3 offset 5300 in r_living",
      ],
    ],
  ],
  [
    "test/fixtures/off-path-bypass.arch",
    // RM-D488: `detourRatio` counts from the door's inner wall face (was c3f503a4).
    "4492447e1c3d673a4ba0e24108956b2024ad3573890416a7a6db5f1aa354e9a3", // net room stamps and basis note (was 406385c9)
    "bc33e0d50b0e1d1b22866d599c109389c9d506613fa0903ef5312d0562272981",
    [],
  ],
];

const NO_LINT: CompilerApi = { compile, describe: describePlan, lint: () => [] };
/** A `door … double …` statement (a comment's "double-height" or a `double_bed` is not one). */
const WRITES_DOUBLE = /^\s*door\b[^#\n]*\bdouble\b/m;

suite("`double` door kind — the plans its lint rules moved still draw and describe as on main", () => {
  it.each(MAIN_SOURCES)("%s: SVG, describe() and diagnostics of main's source", (path, payload, source, undo) => {
    let src = readFileSync(join(ROOT, path), "utf8");
    for (const [branch, main] of undo) {
      expect(src.split(branch).length - 1, `${path}: an edit block is found exactly once`).toBe(1);
      src = src.replace(branch, () => main);
    }
    expect(sha256(src), `${path}: the rebuilt source is main's`).toBe(source);
    expect(WRITES_DOUBLE.test(src)).toBe(false);
    expect(allStoreysDigestWithDiagnostics(NO_LINT, src)).toBe(payload);
  });

  it("the two tables together cover every plan of examples/ and test/fixtures/ that writes no `double` door", () => {
    const pinned = new Set([...BASELINE.map(([p]) => p), ...MAIN_SOURCES.map(([p]) => p)]);
    expect(pinned.size).toBe(BASELINE.length + MAIN_SOURCES.length);
    const all = ["examples", "test/fixtures"].flatMap((dir) =>
      readdirSync(join(ROOT, dir))
        .filter((f) => f.endsWith(".arch"))
        .map((f) => `${dir}/${f}`),
    );
    const none = all.filter((p) => !WRITES_DOUBLE.test(readFileSync(join(ROOT, p), "utf8")));
    expect(none.filter((p) => !pinned.has(p))).toEqual([]);
  });
});

const hall = (door: string): string => `plan "Hall" {
  units mm
  grid 50
  wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
  room id=r_hall at (0,0) size 8000x6000 label "Hall" uses entry
  ${door}
  window at (8000,3000) width 1200 wall shell
}`;
const DOUBLE = "door id=d_main double on r_hall.bottom at center width 1800 swing inward";

suite("`double` door kind — what it is", () => {
  it("two leaves of half the width, one per jamb, closing onto each other at the centre", () => {
    const leaves = doorLeaves({
      at: { x: 4000, y: 6000 },
      width: 1800,
      hinge: "left",
      swing: "in",
      host: { a: { x: 0, y: 6000 }, b: { x: 8000, y: 6000 }, thickness: 200 },
      doorKind: "double",
    });
    expect(leaves).toHaveLength(2);
    expect(leaves.map((s) => s.radius)).toEqual([900, 900]);
    expect(leaves.map((s) => s.hinge)).toEqual([
      { x: 3100, y: 6000 },
      { x: 4900, y: 6000 },
    ]);
    // Both latch jambs are the doorway's centre.
    expect(leaves.map((s) => s.farJamb)).toEqual([
      { x: 4000, y: 6000 },
      { x: 4000, y: 6000 },
    ]);
  });

  it("compiles clean, is `kind: double` in describe(), and draws two leaves and two arcs", () => {
    const src = hall(DOUBLE);
    const r = compile(src, { noCache: true });
    expect(r.errors).toEqual([]);
    expect(lint(src)).toEqual([]);
    const d = describePlan(src) as { doors: { id: string; kind?: string; width: number }[] };
    expect(d.doors.find((x) => x.id === "d_main")).toMatchObject({ kind: "double", width: 1800 });
    expect((r.svg.match(/ A /g) ?? []).length).toBeGreaterThanOrEqual(2);
  });

  it("takes `swing` and refuses `hinge`, `slide` and `open` (E_DOOR_KIND_CLAUSE)", () => {
    for (const clause of ["hinge left", "slide left", "open 0.5"]) {
      const src = hall(`door id=d_main double on r_hall.bottom at center width 1800 ${clause}`);
      const codes = compile(src, { noCache: true }).diagnostics.map((x) => x.code);
      expect(codes, clause).toContain("E_DOOR_KIND_CLAUSE");
    }
  });

  it("the printer round-trips it: `format` keeps the kind word where it was written", () => {
    const src = hall(DOUBLE);
    const out = format(src);
    expect(out).toContain("door id=d_main double on r_hall.bottom at center width 1800 swing inward");
    expect(format(out)).toBe(out);
    expect(compile(out).svg).toBe(compile(src).svg);
  });

  it("Plan JSON round-trips it: `door_kind: double`, no hinge, the same drawing back", () => {
    const src = hall(DOUBLE);
    const { json } = planToJson(src);
    const door = (json as unknown as { openings: { id: string; door_kind?: string; hinge?: string }[] }).openings.find(
      (o) => o.id === "d_main",
    );
    expect(door).toMatchObject({ door_kind: "double" });
    expect(door!.hinge).toBeUndefined();
    const { source, diagnostics } = planFromJson(json as PlanJson);
    expect(diagnostics.filter((x) => x.severity === "error")).toEqual([]);
    expect(compile(source!).svg).toBe(compile(src).svg);
  });

  it("each leaf is judged: a piece in either leaf's swing is `W_SWING_OBSTRUCTED`, once", () => {
    // The leaf on the east jamb sweeps x 4000-4900, y 5100-5900; a chest stands in it.
    const src = hall(`${DOUBLE}\n  furniture chest at (4500,5300) size 300x300`);
    expect(lint(src).filter((x) => x.code === "W_SWING_OBSTRUCTED")).toHaveLength(1);
    // The hinge-flip remedy is a hinged door's: never offered for a pair.
    const d = lint(src).find((x) => x.code === "W_SWING_OBSTRUCTED")!;
    expect(d.hints!.join(" ")).not.toContain("other jamb");
    expect(d.fixes ?? []).toEqual([]);
  });

  it("a mirrored `place` carries it: the swing face flips, nothing else is handed", () => {
    const comp = `plan "M" {
  units mm
  grid 50
  component Bay() {
    wall id=w exterior thickness 200 { (0,0) (4000,0) }
    door id=d double at (2000,0) width 1600 wall w swing in
  }
  place Bay() as a at (0,0)
  place Bay() as b at (10000,0) mirror y
}`;
    expect(compile(comp, { noCache: true }).errors).toEqual([]);
    const svg = compile(comp).svg;
    // Two doors, each drawn with two arcs.
    expect((svg.match(/ A /g) ?? []).length).toBeGreaterThanOrEqual(4);
    // The pair is symmetric about the doorway's centre, so a reflection can change only the face
    // it opens to (`door.transform` flips `swing`); both instances stay `double`.
    const doors = (describePlan(comp) as { doors: { id: string; kind?: string }[] }).doors;
    expect(doors.map((x) => x.kind)).toEqual(["double", "double"]);
  });
});
