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
  ["c31fcd6923e8fcb94ef9483299c303e5ec90205df7befd985a222bfdf99e0602", "examples/clinic.arch"], // single rounding of room stamps (was c31fcd69); net room stamps and basis note (was bb4c5242). RM9.45 round 4: half-up net rounding (was 11206415)
  ["1a98ccca6d5c701ef8416adb4e258313fb5bf3bbfb17c49f94b4522c37066536", "examples/corner-cafe.arch"], // net room stamps and basis note (was 2439eb68)
  ["8eadfb2b271fc5c7e8d3ef76141bc599972d55b067c3ee43ce3be3938c6f4b3e", "examples/courtyard-family.arch"], // RM9.299: bunk_bed and crib redrawn (was 767f6f63); net room stamps and basis note (was ecc34602); SR7.74h: courtyard-family's patio 500 mm deeper, pergola 2800x2000, fire pit and chairs moved west (was 77ad7637); SR7.74a: courtyard-family's garden pieces moved off the overall chain (pergola 3000x2000) (was ea643a46); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was fdfe165d)
  ["5454e4423f15205fc8af999f21ad73113461a17e05115e82656ace16769bdd93", "examples/courtyard-house.arch"], // Net stamp precision (was 5454e442). net room stamps and basis note (was 71e7ee05). RM9.45 round 4: half-up net rounding (was ea3cf25c)
  ["e0bb75784a60bdbe5350d29da25a4a74592720a9835bbab02bedad48524bb817", "examples/garden-house.arch"], // RM9.299: the bicycle redrawn (was d5af5a21); RM9.133: balcony rail written out on its three free sides, none along the door (was 48a1d3cf); single rounding of room stamps (was 48a1d3cf); net room stamps and basis note (was 4c391a11); SR7.74h: garden-house's patio table and umbrella moved 500 mm east and 400 mm north (was 4847bd6e); SR7.74a: garden-house's patio table and umbrella moved off the overall chain (was acf804d2); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was 56d60196); SR7.73: lounger drawn along its length (was 1829e769). RM9.45 round 4: half-up net rounding (was 6d68c851)
  ["f609907eb05f97e10ce5f7c4a0892136abcb9fc2856ce9da1e4b41dba858aed9", "examples/hillside-villa.arch"], // net room stamps and basis note (was e17a2aeb); SR7.76: the island's hob plate stands a pan landing (HOB_LANDING_MM) from its end (was e6a2d15c); SR7.73: lounger drawn along its length (was e4f13367)
  ["83553d2deec2dc306b3522323df683ddf6ed2bbee320ff3d498509a8012edb71", "examples/library.arch"], // net room stamps and basis note (was 14f1b293)
  ["af03c071542bf4c6016150a48ae939246d904e8f8b6c15f454b8d132c7c11f5c", "examples/materials.arch"], // net room stamps and basis note (was fb50fcb4)
  ["6b132856541fede585275b494d50cb6e53b5597f9d9a28c928d885e9b9367fe1", "examples/remodel.arch"], // net room stamps and basis note (was eda54c29)
  ["2aa8034ae898ef87419e38771d3a95b696f301c17fd4e1f74eb51a35df6bfdea", "examples/showcase/drafting-sheets.arch"], // net room stamps and basis note (was 8fc33d3b); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 01a8345f); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 19670981); SR7.73: lounger drawn along its length (was 2474dade); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was b1fbc512)
  [
    "b0a4fc527b9a7d59f9076dbc5077a7371a751d0ac61ddf1c648a6536bd0ef214", // net room stamps and basis note (was c2c0c7f4); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 538a4520); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 59d6ad3a); SR7.73: lounger drawn along its length (was cdb64ab1); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 42ef7e64)
    "examples/showcase/drafting-sheets.blueprint.arch",
  ],
  ["119fff304db6555b54aea46cd07de027ba6eaa126432618f5700dfb329c64d82", "examples/showcase/drafting-sheets.dark.arch"], // net room stamps and basis note (was bcacb86f); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was a1fa9517); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was af417379); SR7.73: lounger drawn along its length (was 2f1164ec); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 152055c0)
  [
    "23358b235529cf7f4528456106d57021b05e9c0b8683564c19a25a3a3f95be32", // Net stamp precision (was 23358b23). net room stamps and basis note (was 8f33458e); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was c21c7d3a); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 6c9303c5); SR7.73: lounger drawn along its length (was b041c757); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was f63a568e). RM9.45 round 4: half-up net rounding (was ead73404)
    "examples/showcase/drafting-sheets.materials.arch",
  ],
  ["4e545283c7ff394a0d53ac8897ed78a9299d22e9a95ea793758229ac8ff3c355", "examples/showcase/drafting-sheets.mono.arch"], // net room stamps and basis note (was 6c4f9a39); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 1587c5af); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 6074bc77); SR7.73: lounger drawn along its length (was 3a0d2759); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was d10a07ef)
  [
    "623847e1a00fb1c1cfa421c6bfdf7b8abc0be04861314a9846daa4b6e273c9b4", // net room stamps and basis note (was c46064b7); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 4ec319ab); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 2dc66bcb); SR7.73: lounger drawn along its length (was 2df2fba3); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 65064b0e)
    "examples/showcase/drafting-sheets.presentation.arch",
  ],
  [
    "b2ac356a4b3b3d242e6dac07cc76bed15af71025db11fb183797d3cd7b663b14", // net room stamps and basis note (was bd38fe17); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was c59934d0); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was cadfd9ea); SR7.73: lounger drawn along its length (was 48da6f82); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 2b0558ee)
    "examples/showcase/drafting-sheets.rendered.arch",
  ],
  [
    "e8023f76892931c9cf741d99be2e5e90bbf37704462f8011a0687036c5a8d5a9", // net room stamps and basis note (was 23fee645); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 4b4a1079); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 24bb2126); SR7.73: lounger drawn along its length (was 3e2caf92); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 797b3172)
    "examples/showcase/drafting-sheets.theme-from.arch",
  ],
  [
    "a58cf5001ef980bf471657ba482a4c0f3e6c0b3da98ac02de755b1cee4e00ff1", // net room stamps and basis note (was af514eb0); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 4f797670); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 75416cfc); SR7.73: lounger drawn along its length (was 2cfbe1a9); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 1e4da576)
    "examples/showcase/drafting-sheets.theme-override.arch",
  ],
  ["9b9678ef5c5764b600382a36818cad34450d4c81b8e46232c3abdc7dffe75103", "examples/showcase/ferry-terminal.arch"], // net room stamps and basis note (was 8fa5010f); SR7.1a: `dims auto all` replaces the hand dims; two trees smaller and moved clear of the chains (was 16bcff6d); SR7.1e (was 340bf631): the `legend all` twin's `W_DRAWING_OVERFLOW` quotes 56400×23540 mm of drawing area, 3960 mm down (was 22840, 4660 down): the fit no longer reserves the sheet margin under the title block and margin tables, and 3960 mm is what its page grows; SVG unchanged; SR2c: new showcase file, measured on this tree; re-measured after review round 1 (quay stair, core doors, balustrade a partition, legend word); SR7.1h (was 5b533eaf): the `legend all` twin's `W_DRAWING_OVERFLOW` message text reworded (the overrun is what is drawn beyond the building's outer faces; no margin gives way first); its numbers unchanged
  ["2079c3c158d24a4a3ff60117080044a0043bd921af2d9e72f11bbaa7f546a81a", "examples/showcase/garden-courtyard.arch"], // net room stamps and basis note (was 8186fe75); SR7.74a: garden-courtyard's raised bed and slide moved off the overall chain (slide turned) (was 25e873a5); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was dab3bd11)
  ["bc0b3bdfd69a4757668547cc15a8c29ef50f042ca343483a22a4a605820ba8a5", "examples/showcase/renovation.arch"], // net room stamps and basis note (was 8dd8ebbe); SR7.1a: `dims auto all` replaces the hand dims (was 3ba5f864); CV11 examples step 2 (hob landings): a 600 mm fridge and sink (were 700), a 400 mm counter either side of the stove (was dc618690)
];

/** Measured at `9db74100`: the shipped plans that write no `legend` (47), one `name digest` line each. */
const REST = "5bdfdd3955158f15fa03c8e5c2cef579ace81ad996e4e8feb571cba1fa15685b"; // RM9.299: bunk_bed, crib and vanity redrawn; only `examples/furnished-flat.arch`, `examples/showcase/city-apartment.arch` (vanity) and `examples/showcase/courtyard-home.arch` (bunk_bed, crib), which write no `legend`, draw one (was 64885cfc); RM9.299: the bicycle redrawn; only `examples/showcase/courtyard-home.arch` and `examples/showcase/row-houses.arch`, which write no `legend`, draw one (was 57bdd826); RM9.299: the bidet redrawn; only `examples/furnished-flat.arch` and `examples/showcase/city-apartment.arch`, which write no `legend`, draw one (was 29f061ca); RM-D332 (RM9.283 item 2): `W_SWING_OBSTRUCTED` lists every piece the leaf meets; only `examples/showcase/city-apartment.arch` moves, its `d_bath` warning under `accessibility-advisory` now also naming "mirror" and "bidet" (was 7b806852); RM9.133: balcony rail written out on its three free sides, none along the door (was 2e9fd2d5); Net stamp precision (was bcdf1354). single rounding of room stamps (was 6de3e19d); net room stamps and basis note (was 288a55ea); SR7.1a review of the dims auto showcase: riverside-house, one of the plans that write no `legend`, moves its car 150 mm west; the other plans reproduce (was 11dca407); SR7.1a: the showcase plans that write no `legend` draw their dimensions with `dims auto` (cafe-bakery, city-apartment, courtyard-home, garden-cottage, health-centre, kit-of-parts and its twin, library-pavilion, riverside-house, row-houses, studio-office); the other plans reproduce (was efd9a9b0); SR7.1e (was 01f51cc8): studio-office, one of the plans that write no `legend`: `drawing_fits: false` and `W_DRAWING_OVERFLOW` 110 mm down (its axis bubbles; see test/clause-order-byte-identity.test.ts); the other 46 reproduce; SR7.76: the island's hob plate stands a pan landing (HOB_LANDING_MM) from its end (was 5e7ba90b); review of #1152: riverside-house, one of the plans that write no `legend`: two stools on the hob-free half of the island (was e4c0712f); riverside-house (SR7.73: lounger drawn along its length; the kitchen cooks on an `island` where a `bar_counter` stood in) and garden-cottage (SR7.73), two of the plans that write no `legend` (was 66c0ecdd); SR7.1h (was 14807add): studio-office's `W_DRAWING_OVERFLOW` message text reworded (the overrun is what is drawn beyond the building's outer faces; no margin gives way first); the other plans reproduce; CV11 examples step 2 (hob landings): cafe-bakery, city-apartment and garden-cottage, plans that write no `legend`, stand their hobs between counters; the other plans reproduce (was 40401238). RM9.45 round 4: half-up net rounding (was a8e68766); RM-D228, RM9.124 (4) B (was 98f8ca3b): the example declares `paper A4 landscape` (was 1f50ff93): the example's comment lines cut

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
