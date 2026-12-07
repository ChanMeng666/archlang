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
  ["bb4c5242ffe70859586e7809fb2b1046164d9df84829395a8b936b14d3e41184", "examples/clinic.arch"],
  ["2439eb68368ef550af739f37e592718143a116b7223ea950b0625d8519e1f041", "examples/corner-cafe.arch"],
  ["ecc346020d50ca8009ca84e8674d7398b121b9e53c03ad657c3062cfec4a7e53", "examples/courtyard-family.arch"], // SR7.74h: courtyard-family's patio 500 mm deeper, pergola 2800x2000, fire pit and chairs moved west (was 77ad7637); SR7.74a: courtyard-family's garden pieces moved off the overall chain (pergola 3000x2000) (was ea643a46); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was fdfe165d)
  ["71e7ee05f7497daea7db879aa13f2f96c064cf709a24cb891784e987e517c643", "examples/courtyard-house.arch"],
  ["4c391a11325dd6a3566c03a4d19193995f674e8925d8f382d66e14c7da37121e", "examples/garden-house.arch"], // SR7.74h: garden-house's patio table and umbrella moved 500 mm east and 400 mm north (was 4847bd6e); SR7.74a: garden-house's patio table and umbrella moved off the overall chain (was acf804d2); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was 56d60196); SR7.73: lounger drawn along its length (was 1829e769)
  ["e17a2aeb7f0ed74114ff707e93570647fe755b98abbcd0eee01b5937e285e3f3", "examples/hillside-villa.arch"], // SR7.76: the island's hob plate stands a pan landing (HOB_LANDING_MM) from its end (was e6a2d15c); SR7.73: lounger drawn along its length (was e4f13367)
  ["14f1b29341ec82c8a0c4919f6d635f0456c8471e863902eff8a86fd104285409", "examples/library.arch"],
  ["fb50fcb4dad6a797c8a6c15af8799e952bae23e1ece7a9e4d463a0225a166c66", "examples/materials.arch"],
  ["c6676d5c892577411e6721013c9a6c5134b6b720c3d6ccde18f758882b32eab7", "examples/remodel.arch"],
  ["b1fbc512145df5cb22f5b70ae20de7f094cfe46596c5de9da29471e38cfa456a", "examples/showcase/drafting-sheets.arch"], // SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 01a8345f); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 19670981); SR7.73: lounger drawn along its length (was 2474dade)
  [
    "42ef7e641a931a99136bacd31154bff6a2d46eecbe732632eb348c35ca05cf34", // SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 538a4520); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 59d6ad3a); SR7.73: lounger drawn along its length (was cdb64ab1)
    "examples/showcase/drafting-sheets.blueprint.arch",
  ],
  ["152055c0fe820463fafa4867269c9d661b46cd9f5b99e5833282314dfd895177", "examples/showcase/drafting-sheets.dark.arch"], // SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was a1fa9517); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was af417379); SR7.73: lounger drawn along its length (was 2f1164ec)
  [
    "f63a568ec5e8d686c0cd6cdec3a96c2b20c35a67ef6ee78a8e0e16c072b30504", // SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was c21c7d3a); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 6c9303c5); SR7.73: lounger drawn along its length (was b041c757)
    "examples/showcase/drafting-sheets.materials.arch",
  ],
  ["d10a07ef0e91e3690a9e862dea14f6d51bac1daf8f77f5fcd28699787dd81ca6", "examples/showcase/drafting-sheets.mono.arch"], // SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 1587c5af); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 6074bc77); SR7.73: lounger drawn along its length (was 3a0d2759)
  [
    "65064b0e5020b7fd4579e03f944c9cbf0b4282a316130ff16fbb638a105a3c5f", // SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 4ec319ab); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 2dc66bcb); SR7.73: lounger drawn along its length (was 2df2fba3)
    "examples/showcase/drafting-sheets.presentation.arch",
  ],
  [
    "2b0558ee9db0a5fef409ca04fc183dd09102cdecd04e935010e19b3fb2e7701d", // SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was c59934d0); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was cadfd9ea); SR7.73: lounger drawn along its length (was 48da6f82)
    "examples/showcase/drafting-sheets.rendered.arch",
  ],
  [
    "797b317284f0b1af39d9278f5e25161f3ecd37c33ebdce9ca312b56d7fcec6ec", // SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 4b4a1079); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 24bb2126); SR7.73: lounger drawn along its length (was 3e2caf92)
    "examples/showcase/drafting-sheets.theme-from.arch",
  ],
  [
    "1e4da57635fc822d8cc419a95f18090e106176add7948738586d2a98d97e54e8", // SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 4f797670); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 75416cfc); SR7.73: lounger drawn along its length (was 2cfbe1a9)
    "examples/showcase/drafting-sheets.theme-override.arch",
  ],
  ["8fa5010f74e731ed372711841cf96d6100eb9658cc35192466bb5fd0e52831a8", "examples/showcase/ferry-terminal.arch"], // SR7.1a: `dims auto all` replaces the hand dims; two trees smaller and moved clear of the chains (was 16bcff6d); SR7.1e (was 340bf631): the `legend all` twin's `W_DRAWING_OVERFLOW` quotes 56400×23540 mm of drawing area, 3960 mm down (was 22840, 4660 down): the fit no longer reserves the sheet margin under the title block and margin tables, and 3960 mm is what its page grows; SVG unchanged; SR2c: new showcase file, measured on this tree; re-measured after review round 1 (quay stair, core doors, balustrade a partition, legend word); SR7.1h (was 5b533eaf): the `legend all` twin's `W_DRAWING_OVERFLOW` message text reworded (the overrun is what is drawn beyond the building's outer faces; no margin gives way first); its numbers unchanged
  ["8186fe758a3544a92e5160ed0113e790479d67f031adacf9790950c7d9b9705d", "examples/showcase/garden-courtyard.arch"], // SR7.74a: garden-courtyard's raised bed and slide moved off the overall chain (slide turned) (was 25e873a5); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was dab3bd11)
  ["dc618690cbde0fd8458e094d381f114afb67ca828ca85c409a49beba85ce9025", "examples/showcase/renovation.arch"], // SR7.1a: `dims auto all` replaces the hand dims (was 3ba5f864)
];

/** Measured at `9db74100`: the shipped plans that write no `legend` (47), one `name digest` line each. */
const REST = "0993153c23497d1fa334b26d43ce60c61d693802ef7fec8c8f86ae2d280811d6"; // SR7.74h/SR7.1n: the corpus digest holds garden-house and courtyard-family (sources edited) and aquarium (one witness line) (was 40401238); SR7.1a review of the dims auto showcase: riverside-house, one of the plans that write no `legend`, moves its car 150 mm west; the other plans reproduce (was 11dca407); SR7.1a: the showcase plans that write no `legend` draw their dimensions with `dims auto` (cafe-bakery, city-apartment, courtyard-home, garden-cottage, health-centre, kit-of-parts and its twin, library-pavilion, riverside-house, row-houses, studio-office); the other plans reproduce (was efd9a9b0); SR7.1e (was 01f51cc8): studio-office, one of the plans that write no `legend`: `drawing_fits: false` and `W_DRAWING_OVERFLOW` 110 mm down (its axis bubbles; see test/clause-order-byte-identity.test.ts); the other 46 reproduce; SR7.76: the island's hob plate stands a pan landing (HOB_LANDING_MM) from its end (was 5e7ba90b); review of #1152: riverside-house, one of the plans that write no `legend`: two stools on the hob-free half of the island (was e4c0712f); riverside-house (SR7.73: lounger drawn along its length; the kitchen cooks on an `island` where a `bar_counter` stood in) and garden-cottage (SR7.73), two of the plans that write no `legend` (was 66c0ecdd); SR7.1h (was 14807add): studio-office's `W_DRAWING_OVERFLOW` message text reworded (the overrun is what is drawn beyond the building's outer faces; no margin gives way first); the other plans reproduce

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
    });
  }

  it("a shipped plan that writes no `legend` is byte-identical", () => {
    const rest = ROWS.filter((r) => legendWordEnd(r.src) === null);
    expect(rest).toHaveLength(47);
    const lines = rest.map((r) => `${r.name} ${legendLawDigest(API, r.src, makeNodeWorld(r.dir))}`);
    expect(sha256(lines.join("\n"))).toBe(REST);
  });
});
