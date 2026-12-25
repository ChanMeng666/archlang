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
  ["299e7d91692ce60ba9ec51dcc4500f6ff980ba9091c0b28bac175e571aa514ac", "examples/corner-cafe.arch"], // RM9.299: fridge redrawn (was 1a98ccca). net room stamps and basis note (was 2439eb68)
  ["f425a9487d96c6c10e0379e8d09d578ec78d9c68447ca3f65d9b82587083283b", "examples/courtyard-family.arch"], // RM9.299: fridge redrawn (was 8eadfb2b). RM9.299: bunk_bed and crib redrawn (was 767f6f63); net room stamps and basis note (was ecc34602); SR7.74h: courtyard-family's patio 500 mm deeper, pergola 2800x2000, fire pit and chairs moved west (was 77ad7637); SR7.74a: courtyard-family's garden pieces moved off the overall chain (pergola 3000x2000) (was ea643a46); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was fdfe165d)
  ["70a5fd48dad744faf8b31f7c99d647ae34053403d8cdab65322f1559b9b32de4", "examples/courtyard-house.arch"], // RM9.299: fridge redrawn (was 5454e442). Net stamp precision (was 5454e442). net room stamps and basis note (was 71e7ee05). RM9.45 round 4: half-up net rounding (was ea3cf25c)
  ["91c39da21e43d97226196276fb6f4ab002f16343fc25cc063e2b7d040a8e391d", "examples/garden-house.arch"], // RM9.299: dryer, fridge redrawn (was e0bb7578). RM9.299: the bicycle redrawn (was d5af5a21); RM9.133: balcony rail written out on its three free sides, none along the door (was 48a1d3cf); single rounding of room stamps (was 48a1d3cf); net room stamps and basis note (was 4c391a11); SR7.74h: garden-house's patio table and umbrella moved 500 mm east and 400 mm north (was 4847bd6e); SR7.74a: garden-house's patio table and umbrella moved off the overall chain (was acf804d2); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was 56d60196); SR7.73: lounger drawn along its length (was 1829e769). RM9.45 round 4: half-up net rounding (was 6d68c851)
  ["be7326c8eb04c181f846cfd9912f50e9c2f393a6eb99836eaa88b5969ae9418d", "examples/hillside-villa.arch"], // RM9.552: door hints offer only what fits (was 730c62cd). RM9.496: swing gap wording (was 1ff8527f). RM9.299: dishwasher, dryer, fridge redrawn (was f609907e). net room stamps and basis note (was e17a2aeb); SR7.76: the island's hob plate stands a pan landing (HOB_LANDING_MM) from its end (was e6a2d15c); SR7.73: lounger drawn along its length (was e4f13367)
  ["efc727566ce1899da6dd643dc7f7da9b8ca751ef74d5e4a2353715f47397c056", "examples/library.arch"], // RM9.367: remove duplicate R8000 and φ16000 (was 32c12391). RM9.299: fridge redrawn (was 83553d2d). net room stamps and basis note (was 14f1b293)
  ["eb057b2ec9fe97308c42b227532417b56aab14f75c93795be3c77c2ced87ee90", "examples/materials.arch"], // RM9.552: door hints offer only what fits (was d6560046). RM9.496: swing gap wording and width at equality (was f25ca25b). net room stamps and basis note (was fb50fcb4); RM9.424: the corner of two walls is mitred (was af03c071); RM9.460: bbox_outer follows the drawn corner; owner agreed 2026-12-25 (was d36ed187)
  ["82e9dd6141051b01ef3f22d006916b8f89e3ce1c67c253aef701e381271d8bf1", "examples/remodel.arch"], // RM9.510: a free wall end stops on its last point (was eb3188dc). RM9.552: door hints offer only what fits (was af6feb3d). RM9.299: fridge redrawn (was 6b132856). net room stamps and basis note (was eda54c29)
  ["056f2676954ad7da81888d68df8234630463e11f9780a50094a86876cb75abfe", "examples/showcase/drafting-sheets.arch"], // RM9.552: door hints offer only what fits (was 19dd8c88). RM9.496: swing gap wording and width at equality (was 1211a90d). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 2aa8034a). net room stamps and basis note (was 8fc33d3b); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 01a8345f); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 19670981); SR7.73: lounger drawn along its length (was 2474dade); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was b1fbc512)
  [
    "65827b9ea5e6f8a6cfdad35e5e432ff4d7a27a1e0939e528500b8e2739513bcf", // RM9.552: door hints offer only what fits (was d32dd996). RM9.496: swing gap wording and width at equality (was 0416bd6c). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was b0a4fc52). net room stamps and basis note (was c2c0c7f4); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 538a4520); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 59d6ad3a); SR7.73: lounger drawn along its length (was cdb64ab1); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 42ef7e64)
    "examples/showcase/drafting-sheets.blueprint.arch",
  ],
  ["31f7f05fde21bb7e2a2ce285d7230f97d4a985448be87562e097ef09c2f31508", "examples/showcase/drafting-sheets.dark.arch"], // RM9.552: door hints offer only what fits (was 8e4e478c). RM9.496: swing gap wording and width at equality (was 53b32c3c). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 119fff30). net room stamps and basis note (was bcacb86f); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was a1fa9517); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was af417379); SR7.73: lounger drawn along its length (was 2f1164ec); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 152055c0)
  [
    "6883e55e59ff3bfcf6a39fb89ca25b8f7485e16d21f2c3cf9015e10241ac307f", // RM9.552: door hints offer only what fits (was c78c8011). RM9.496: swing gap wording and width at equality (was bcb049d9). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 23358b23). Net stamp precision (was 23358b23). net room stamps and basis note (was 8f33458e); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was c21c7d3a); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 6c9303c5); SR7.73: lounger drawn along its length (was b041c757); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was f63a568e). RM9.45 round 4: half-up net rounding (was ead73404)
    "examples/showcase/drafting-sheets.materials.arch",
  ],
  ["c13f0b3b348dc45949f58b91a909156f098cb10850747afa09f7cc3c329fbb40", "examples/showcase/drafting-sheets.mono.arch"], // RM9.552: door hints offer only what fits (was e77cb7b6). RM9.496: swing gap wording and width at equality (was 44d459f7). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 4e545283). net room stamps and basis note (was 6c4f9a39); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 1587c5af); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 6074bc77); SR7.73: lounger drawn along its length (was 3a0d2759); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was d10a07ef)
  [
    "ef79375c30352ec2ca960ffa064e7221eb5f5866ce79849706d37667b610e797", // RM9.552: door hints offer only what fits (was ff791a18). RM9.496: swing gap wording and width at equality (was 406ffd41). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 623847e1). net room stamps and basis note (was c46064b7); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 4ec319ab); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 2dc66bcb); SR7.73: lounger drawn along its length (was 2df2fba3); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 65064b0e)
    "examples/showcase/drafting-sheets.presentation.arch",
  ],
  [
    "975674ee267b5b8cd0fd1ba35be897615ba3001c95cc3f520bd26f8d57dd4b7e", // RM9.552: door hints offer only what fits (was 92bf18ff). RM9.496: swing gap wording and width at equality (was 9773ec87). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was b2ac356a). net room stamps and basis note (was bd38fe17); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was c59934d0); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was cadfd9ea); SR7.73: lounger drawn along its length (was 48da6f82); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 2b0558ee)
    "examples/showcase/drafting-sheets.rendered.arch",
  ],
  [
    "6d696da688cc0c7b864fc8a15d761f9dfcecef8ea1f35a5e33212486e0e0470e", // RM9.552: door hints offer only what fits (was 465a416c). RM9.496: swing gap wording and width at equality (was 06c9f2a5). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was e8023f76). net room stamps and basis note (was 23fee645); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 4b4a1079); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 24bb2126); SR7.73: lounger drawn along its length (was 3e2caf92); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 797b3172)
    "examples/showcase/drafting-sheets.theme-from.arch",
  ],
  [
    "4165dcb5060891e26b531a41229276444cabba8b8eb260c3925b882bc497377c", // RM9.552: door hints offer only what fits (was a289ef76). RM9.496: swing gap wording and width at equality (was 88f92631). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was a58cf500). net room stamps and basis note (was af514eb0); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 4f797670); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 75416cfc); SR7.73: lounger drawn along its length (was 2cfbe1a9); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 1e4da576)
    "examples/showcase/drafting-sheets.theme-override.arch",
  ],
  ["48a1531c6cf9e9cfc880f27e859dfbb4b8ab3db1b062e97428afe75e758121dc", "examples/showcase/ferry-terminal.arch"], // RM9.299: fridge redrawn (was 9b9678ef). net room stamps and basis note (was 8fa5010f); SR7.1a: `dims auto all` replaces the hand dims; two trees smaller and moved clear of the chains (was 16bcff6d); SR7.1e (was 340bf631): the `legend all` twin's `W_DRAWING_OVERFLOW` quotes 56400×23540 mm of drawing area, 3960 mm down (was 22840, 4660 down): the fit no longer reserves the sheet margin under the title block and margin tables, and 3960 mm is what its page grows; SVG unchanged; SR2c: new showcase file, measured on this tree; re-measured after review round 1 (quay stair, core doors, balustrade a partition, legend word); SR7.1h (was 5b533eaf): the `legend all` twin's `W_DRAWING_OVERFLOW` message text reworded (the overrun is what is drawn beyond the building's outer faces; no margin gives way first); its numbers unchanged
  ["8e8fc745f2e119ff8374a953ec5530e533a87d02a9876cfb45f3fb1af84e1481", "examples/showcase/garden-courtyard.arch"], // RM9.299: fridge redrawn (was 2079c3c1). net room stamps and basis note (was 8186fe75); SR7.74a: garden-courtyard's raised bed and slide moved off the overall chain (slide turned) (was 25e873a5); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was dab3bd11)
  ["994ac3e0067d3be44898e23d725a5013ac30581adfefc80d3392edc7a24062dc", "examples/showcase/renovation.arch"], // RM9.510: a free wall end stops on its last point (was 26d8fd0d). RM9.552: door hints offer only what fits (was 13114432). RM9.496: swing gap wording and width at equality (was 54760733). RM9.438: example source edited (was 442055c1). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was bc0b3bdf). net room stamps and basis note (was 8dd8ebbe); SR7.1a: `dims auto all` replaces the hand dims (was 3ba5f864); CV11 examples step 2 (hob landings): a 600 mm fridge and sink (were 700), a 400 mm counter either side of the stove (was dc618690)
];

/** Measured at `9db74100`: the shipped plans that write no `legend` (47), one `name digest` line each. */
// RM9.299 kitchen redraw: only these plans move REST. All others reproduce main.
// fridge: bungalow, garden-loft, laneway-house, practice-office, relational, showcase/health-centre, showcase/library-pavilion, showcase/row-houses, studio, terrace-row, tiny-house, townhouse, two-bed, two-storey.
// dishwasher, dryer, fridge, laundry_sink: furnished-flat, showcase/garden-cottage, showcase/riverside-house.
// dishwasher, fridge: showcase/cafe-bakery, showcase/courtyard-home, showcase/kit-of-parts, showcase/kit-of-parts.inline, showcase/studio-office.
// condenser, dishwasher, fridge: showcase/city-apartment.
const REST = "08c8dbc45d74af7f5b699475f26461d9749c15a06a0fe20ed8151cc211088d9c"; // RM9.510: a free wall end stops on its last point (was d8a78ed7). RM9.552: door hints offer only what fits (was 4412294c). RM1.3e: courtyard-home's and row-houses' doors onto closed ground are no entrances (was 76f9b112). RM9.519: courtyard-home's double door is walked by its free leaf (was d1ec0790). RM1.3c: museum-wings' two main leaves are one doorway (was 58d65078). RM9.469: studio-office source edited (was c2fbaa28). RM9.496: wording, sector distance and equality (was 0d80a19c). RM9.438: seven example sources edited (was aaa6ba02). RM9.367: remove duplicate φ6000 (was 35e97e4d). RM9.299: condenser, dishwasher, dryer, fridge, laundry_sink redrawn (was 5bdfdd39). RM9.299: bunk_bed, crib and vanity redrawn; only `examples/furnished-flat.arch`, `examples/showcase/city-apartment.arch` (vanity) and `examples/showcase/courtyard-home.arch` (bunk_bed, crib), which write no `legend`, draw one (was 64885cfc); RM9.299: the bicycle redrawn; only `examples/showcase/courtyard-home.arch` and `examples/showcase/row-houses.arch`, which write no `legend`, draw one (was 57bdd826); RM9.299: the bidet redrawn; only `examples/furnished-flat.arch` and `examples/showcase/city-apartment.arch`, which write no `legend`, draw one (was 29f061ca); RM-D332 (RM9.283 item 2): `W_SWING_OBSTRUCTED` lists every piece the leaf meets; only `examples/showcase/city-apartment.arch` moves, its `d_bath` warning under `accessibility-advisory` now also naming "mirror" and "bidet" (was 7b806852); RM9.133: balcony rail written out on its three free sides, none along the door (was 2e9fd2d5); Net stamp precision (was bcdf1354). single rounding of room stamps (was 6de3e19d); net room stamps and basis note (was 288a55ea); SR7.1a review of the dims auto showcase: riverside-house, one of the plans that write no `legend`, moves its car 150 mm west; the other plans reproduce (was 11dca407); SR7.1a: the showcase plans that write no `legend` draw their dimensions with `dims auto` (cafe-bakery, city-apartment, courtyard-home, garden-cottage, health-centre, kit-of-parts and its twin, library-pavilion, riverside-house, row-houses, studio-office); the other plans reproduce (was efd9a9b0); SR7.1e (was 01f51cc8): studio-office, one of the plans that write no `legend`: `drawing_fits: false` and `W_DRAWING_OVERFLOW` 110 mm down (its axis bubbles; see test/clause-order-byte-identity.test.ts); the other 46 reproduce; SR7.76: the island's hob plate stands a pan landing (HOB_LANDING_MM) from its end (was 5e7ba90b); review of #1152: riverside-house, one of the plans that write no `legend`: two stools on the hob-free half of the island (was e4c0712f); riverside-house (SR7.73: lounger drawn along its length; the kitchen cooks on an `island` where a `bar_counter` stood in) and garden-cottage (SR7.73), two of the plans that write no `legend` (was 66c0ecdd); SR7.1h (was 14807add): studio-office's `W_DRAWING_OVERFLOW` message text reworded (the overrun is what is drawn beyond the building's outer faces; no margin gives way first); the other plans reproduce; CV11 examples step 2 (hob landings): cafe-bakery, city-apartment and garden-cottage, plans that write no `legend`, stand their hobs between counters; the other plans reproduce (was 40401238). RM9.45 round 4: half-up net rounding (was a8e68766); RM-D228, RM9.124 (4) B (was 98f8ca3b): the example declares `paper A4 landscape` (was 1f50ff93): the example's comment lines cut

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
