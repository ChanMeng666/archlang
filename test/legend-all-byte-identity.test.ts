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
  ["faf07c41aa6c336a51006b9da39583af7b7012a5391e4f73a9b2d383749a0b9c", "examples/corner-cafe.arch"], // RM9.299: fridge redrawn (was 1a98ccca). net room stamps and basis note (was 2439eb68)
  ["2ba5a5dd9280b8f22c8700a3b1d16fdf8488d7de9f8db0291a3e231d577b849d", "examples/courtyard-family.arch"], // RM9.299: fridge redrawn (was 8eadfb2b). net room stamps and basis note (was ecc34602); SR7.74h: courtyard-family's patio 500 mm deeper, pergola 2800x2000, fire pit and chairs moved west (was 77ad7637); SR7.74a: courtyard-family's garden pieces moved off the overall chain (pergola 3000x2000) (was ea643a46); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was fdfe165d)
  ["2bcec32326f0d6f729a972242b84b74203d045f8791961b656d47f0813b09fe7", "examples/courtyard-house.arch"], // RM9.299: fridge redrawn (was 5454e442). Net stamp precision (was 5454e442). net room stamps and basis note (was 71e7ee05). RM9.45 round 4: half-up net rounding (was ea3cf25c)
  ["cf8f51e08376ff9738344bd4bf92688e0fdcde95cfb6ec8520953923d1b2225b", "examples/garden-house.arch"], // RM9.299: dryer, fridge redrawn (was e0bb7578). RM9.133: balcony rail written out on its three free sides, none along the door (was 48a1d3cf); single rounding of room stamps (was 48a1d3cf); net room stamps and basis note (was 4c391a11); SR7.74h: garden-house's patio table and umbrella moved 500 mm east and 400 mm north (was 4847bd6e); SR7.74a: garden-house's patio table and umbrella moved off the overall chain (was acf804d2); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was 56d60196); SR7.73: lounger drawn along its length (was 1829e769). RM9.45 round 4: half-up net rounding (was 6d68c851)
  ["6044114202d7d53665592d34facc51edff401620d74d31825398a25586d5fed6", "examples/hillside-villa.arch"], // RM9.299: dishwasher, dryer, fridge redrawn (was f609907e). net room stamps and basis note (was e17a2aeb); SR7.76: the island's hob plate stands a pan landing (HOB_LANDING_MM) from its end (was e6a2d15c); SR7.73: lounger drawn along its length (was e4f13367)
  ["8f6adfc6ad32b5bd960324d0c1bf3b1fda93cc502f27b05a3ec0459b4419e91e", "examples/library.arch"], // RM9.299: fridge redrawn (was 83553d2d). net room stamps and basis note (was 14f1b293)
  ["af03c071542bf4c6016150a48ae939246d904e8f8b6c15f454b8d132c7c11f5c", "examples/materials.arch"], // net room stamps and basis note (was fb50fcb4)
  ["2f8fbfe6e4cf807c054e7d232b0689fc9669d2d8c3b530466d5b7dee8fa0db65", "examples/remodel.arch"], // RM9.299: fridge redrawn (was 6b132856). net room stamps and basis note (was eda54c29)
  ["110f43273e2ef8fb98d5b3fc2eee8ed45274224577317eb93fc157064872476c", "examples/showcase/drafting-sheets.arch"], // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 2aa8034a). net room stamps and basis note (was 8fc33d3b); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 01a8345f); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 19670981); SR7.73: lounger drawn along its length (was 2474dade); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was b1fbc512)
  [
    "b37667f14362b231cecc36c4a2eadbc89b06c4f6bcd8063da22a04fafa706897", // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was b0a4fc52). net room stamps and basis note (was c2c0c7f4); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 538a4520); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 59d6ad3a); SR7.73: lounger drawn along its length (was cdb64ab1); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 42ef7e64)
    "examples/showcase/drafting-sheets.blueprint.arch",
  ],
  ["820df25b31b15a6142eed1e46cf178562dd0d101cc5ee09c7389cb845b50b0dd", "examples/showcase/drafting-sheets.dark.arch"], // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 119fff30). net room stamps and basis note (was bcacb86f); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was a1fa9517); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was af417379); SR7.73: lounger drawn along its length (was 2f1164ec); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 152055c0)
  [
    "10cc51a5b64f50e74f1df4b0cf62ef979a134d443ed6a8bf41535bddd004546a", // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 23358b23). Net stamp precision (was 23358b23). net room stamps and basis note (was 8f33458e); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was c21c7d3a); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 6c9303c5); SR7.73: lounger drawn along its length (was b041c757); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was f63a568e). RM9.45 round 4: half-up net rounding (was ead73404)
    "examples/showcase/drafting-sheets.materials.arch",
  ],
  ["25863bd3708714ebd43db071e7ab37c830e12ad9b52d441b897efe3ca39e5ed4", "examples/showcase/drafting-sheets.mono.arch"], // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 4e545283). net room stamps and basis note (was 6c4f9a39); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 1587c5af); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 6074bc77); SR7.73: lounger drawn along its length (was 3a0d2759); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was d10a07ef)
  [
    "b32bb611d969ac57390360240274654c08014a58ba5b1f808920d2343db1a08e", // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 623847e1). net room stamps and basis note (was c46064b7); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 4ec319ab); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 2dc66bcb); SR7.73: lounger drawn along its length (was 2df2fba3); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 65064b0e)
    "examples/showcase/drafting-sheets.presentation.arch",
  ],
  [
    "b34b54b02d80d3d6c098de4ccb9060fa5c93694677b38828ae965ae36bd8eaa9", // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was b2ac356a). net room stamps and basis note (was bd38fe17); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was c59934d0); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was cadfd9ea); SR7.73: lounger drawn along its length (was 48da6f82); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 2b0558ee)
    "examples/showcase/drafting-sheets.rendered.arch",
  ],
  [
    "a072d5261a877932f24784d4f23e53bce6c04913276967612afb2488149c0760", // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was e8023f76). net room stamps and basis note (was 23fee645); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 4b4a1079); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 24bb2126); SR7.73: lounger drawn along its length (was 3e2caf92); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 797b3172)
    "examples/showcase/drafting-sheets.theme-from.arch",
  ],
  [
    "d0556224f5e55ccea4aaabe1565ced2ae055d56a9f7a502c791d83a8ba27ab84", // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was a58cf500). net room stamps and basis note (was af514eb0); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 4f797670); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 75416cfc); SR7.73: lounger drawn along its length (was 2cfbe1a9); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 1e4da576)
    "examples/showcase/drafting-sheets.theme-override.arch",
  ],
  ["017f308c413ecf71ec86f81f43d71a36df3b8fb35df5f8b2ae001aeab53fc749", "examples/showcase/ferry-terminal.arch"], // RM9.299: fridge redrawn (was 9b9678ef). net room stamps and basis note (was 8fa5010f); SR7.1a: `dims auto all` replaces the hand dims; two trees smaller and moved clear of the chains (was 16bcff6d); SR7.1e (was 340bf631): the `legend all` twin's `W_DRAWING_OVERFLOW` quotes 56400×23540 mm of drawing area, 3960 mm down (was 22840, 4660 down): the fit no longer reserves the sheet margin under the title block and margin tables, and 3960 mm is what its page grows; SVG unchanged; SR2c: new showcase file, measured on this tree; re-measured after review round 1 (quay stair, core doors, balustrade a partition, legend word); SR7.1h (was 5b533eaf): the `legend all` twin's `W_DRAWING_OVERFLOW` message text reworded (the overrun is what is drawn beyond the building's outer faces; no margin gives way first); its numbers unchanged
  ["69fe49a0f510f1072846cfeb3f4ff0daacda08c0b0bd3f00fc6ab7ac0f543588", "examples/showcase/garden-courtyard.arch"], // RM9.299: fridge redrawn (was 2079c3c1). net room stamps and basis note (was 8186fe75); SR7.74a: garden-courtyard's raised bed and slide moved off the overall chain (slide turned) (was 25e873a5); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was dab3bd11)
  ["6f1bd86c8e4a9ff454f62a1ff0ad6f5189b71678e193b47ae7121a4ff085e5c6", "examples/showcase/renovation.arch"], // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was bc0b3bdf). net room stamps and basis note (was 8dd8ebbe); SR7.1a: `dims auto all` replaces the hand dims (was 3ba5f864); CV11 examples step 2 (hob landings): a 600 mm fridge and sink (were 700), a 400 mm counter either side of the stove (was dc618690)
];

/** Measured at `9db74100`: the shipped plans that write no `legend` (47), one `name digest` line each. */
// Only these plans move the aggregate. All other rows reproduce main.
// fridge: bungalow, garden-loft, laneway-house, practice-office, relational, showcase/health-centre, showcase/library-pavilion, showcase/row-houses, studio, terrace-row, tiny-house, townhouse, two-bed, two-storey.
// dishwasher, dryer, fridge, laundry_sink: furnished-flat, showcase/garden-cottage, showcase/riverside-house.
// dishwasher, fridge: showcase/cafe-bakery, showcase/courtyard-home, showcase/kit-of-parts, showcase/kit-of-parts.inline, showcase/studio-office.
// condenser, dishwasher, fridge: showcase/city-apartment.
const REST = "57a209a62086f4fb694cb5ff97ce4d4d2f06654d1d34708efeb9f8ddd7586c2b"; // RM9.299: condenser, dishwasher, dryer, fridge, laundry_sink redrawn (was 5bdfdd39)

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
