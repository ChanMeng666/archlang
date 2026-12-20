/**
 * The `rendered` theme (visual-assets card V4; ADR 0023, the 2026-11-04 amendment).
 *
 * 1. **The byte-identity law.** Every shipped example and the inline rows of
 *    `test/helpers/rendered-theme-law.ts`, under the default and each of the four themes that existed before
 *    `rendered`, draw, describe, lint and diagnose exactly as they did. Each row is
 *    {@link themeLawDigest}, **measured against `src/` at `241fbfc3`** (`main` before the theme) by
 *    the law's own body, run with that tree's compiler and themes. A digest moving is a finding to
 *    explain before it is a diff to re-measure.
 * 2. **A theme draws only.** Under `rendered` — as a `CompileOptions.theme` and as the plan's own
 *    `theme rendered` — `describe()`, `lint()` and `compile().diagnostics` equal the default's.
 * 3. **The family→material table** covers every canonical family exactly, aliases resolve through
 *    their family, and the export from the package root is that table itself.
 * 4. **Tints are fills only.** Under `rendered`, every symbol draws the same nodes, geometry, pens
 *    and strokes as `rendered` with its tints removed; only a fill may differ, and only to the tint
 *    of the family's own material. The outline ink keeps at least 3:1 on every tint.
 * 5. **An author's one furniture colour wins** over the tints (`theme rendered { furniture … }`,
 *    `style furniture { fill … }`, a later `CompileOptions.theme` naming another base).
 *
 * Re-measured for AL1 (the north arrow keeps off the dimension and axis bands): 22 digests, of the
 * 22 plans here whose arrow moved off a band. On each moved page exactly one SVG line moved, the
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
import { describe as suite, expect, it } from "vitest";
import * as core from "../src/index.js";
import { compile, describe, lint } from "../src/index.js";
import { makeNodeWorld } from "../src/cli/io.js";
import { defaultFootprint } from "../src/fixtures-catalog.js";
import {
  CANONICAL_FIXTURES,
  FIXTURE_CATEGORIES,
  FIXTURE_FAMILY_MATERIALS,
  FIXTURE_MATERIALS,
  type FixtureMaterial,
  canonicalFixture,
  fixtureGlyph,
  familyMaterials,
} from "../src/elements/fixtures-glyphs.js";
import { glyphCtx, parseHexColor, symbolInk } from "../src/elements/glyph-lib.js";
import type { SceneNode } from "../src/scene.js";
import { DEFAULT_THEME, mergeTheme, sanitizeTheme, THEMES, type Theme } from "../src/theme.js";
import type { World } from "../src/world.js";
import { yieldToEventLoop } from "./helpers/event-loop.js";
import { ROOT } from "./helpers/rectilinear-rooms-law.js";
import {
  LEGACY_THEMES,
  MEASURED_FAMILIES,
  perThemeDigests,
  type ThemeLawApi,
  themeLawDigest,
  themeLawRows,
} from "./helpers/rendered-theme-law.js";

const sceneOf = () =>
  compile(`plan "G" { units mm room id=r at (0,0) size 4000x3000 label "R" }`, { noCache: true }).scene!;

const API: ThemeLawApi = { compile, describe, lint, themes: THEMES };
const ROWS = themeLawRows(ROOT, CANONICAL_FIXTURES);
const worldOf = (dir: string | undefined): World | undefined => (dir ? makeNodeWorld(dir) : undefined);

/** Measured at `241fbfc3` (see the header): `[digest, row]`. */
const BASELINE: [string, string][] = [
  ["ac74760a233566b21f2f6462f501d6ccffe8e90f14b30c7a2bda9c5515866a58", "examples/accessible.arch"], // net room stamps and basis note (was 7c828f62)
  ["14be22ef571570013dac8074bffc0af2df1a22bb7173ec1d8c2d4fc3fb6d9563", "examples/aquarium.arch"], // Net stamp precision (was 14be22ef). net room stamps and basis note (was f0c7c61e). RM9.45 round 4: half-up net rounding (was d85c4e88)
  ["6786f684d55016db42fb0c56b29cc0f975c07cf2dd994bc6812fdf406f79e094", "examples/attached.arch"], // net room stamps and basis note (was 4bca852d)
  ["734a3b0e172fb01f7a2fbb1b133a82619357b8a995bef06c78ebead5c57a64fe", "examples/bungalow.arch"], // RM9.299: fridge redrawn (was a0a7967f). net room stamps and basis note (was 22a74516); CV13 (was bbac7be3): example source edited (chairs added); CV11-examples (was 660fc41f): example source edited (hob landings added)
  ["954cfd0aa63219e06116717a993014cebd59767343dd90adf46a7430eefeb4b3", "examples/classroom-block.arch"], // net room stamps and basis note (was 49800e96); SR7.37 (was c19f4ae4; tag fill)
  ["dbeba84f53ba307fcb7e9482b8b7f5cf6c3518698147f1c4e0159431873d399a", "examples/clinic.arch"], // single rounding of room stamps (was dbeba84f); net room stamps and basis note (was c1b269ce); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 4e386077). RM9.45 round 4: half-up net rounding (was 4c3b7cea)
  ["8b4d5d0ef0544e73ca46e1be3b29976ae9f0b9fc1a9689dc5306d27865c81127", "examples/corner-cafe.arch"], // RM9.299: fridge redrawn (was 9971c07f). net room stamps and basis note (was 7f7072e6); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 99fbf058); CV11-examples (was 0ff8f3ad): example source edited (hob landings added)
  ["4e5c8fae2fa06f1b77f38b261bf183bafea6d390c0efe100f5b6e1b05c263455", "examples/courtyard-family.arch"], // RM9.299: fridge redrawn (was 9b91d712). net room stamps and basis note (was d3230215); SR7.74h: courtyard-family's patio 500 mm deeper, pergola 2800x2000, fire pit and chairs moved west (was 2d6878cd); SR7.74a: courtyard-family's garden pieces moved off the overall chain (pergola 3000x2000) (was 777f9c0c); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was 25bebe9b); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 4e37c9e0); SR7.1 (was 946dc33a; chains stand off the building, not the ground); SR7.37 (was 2c48d0cb; label mask); new example (RM8.5, the courtyard-family showcase); CV11-examples (was 281a83d2): example source edited (hob landings added)
  ["aace06d3b2dacc9cb680635259414e248e80bb4c90b2cf332bbe6abb073e312c", "examples/courtyard-house.arch"], // RM9.299: fridge redrawn (was 095f7c9d). Net stamp precision (was 095f7c9d). net room stamps and basis note (was 49b8f003); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 772bc206); CV13 (was 15c1cd92): example source edited (chairs added); CV11-examples (was 59ba7ade): example source edited (hob landings added). RM9.45 round 4: half-up net rounding (was ec457fa5)
  ["933e5324c4503b64a89d203e0fb814bd514fd6d1d5576c775fa5ac7ca251e066", "examples/furnished-flat.arch"], // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 057b8e40). net room stamps and basis note (was 05c77a5f); CV11-examples (was fe320765): example source edited (hob landings added)
  ["9eeeb1774d984e206c651d30dc8e0ad66c9950c40fad12d20155f1e9e116a6e1", "examples/gallery-l.arch"], // Net stamp precision (was 5ecd83cf). single rounding of room stamps (was 9eeeb177); net room stamps and basis note (was 7c2d19e3)
  ["37e12caefb964c9bb0d7f6f59af7a42144d320576d9c64a48d8b37af79c58ece", "examples/garden-house.arch"], // RM9.299: dryer, fridge redrawn (was 612a8ebf). RM9.133: balcony rail written out on its three free sides, none along the door (was 09b97f60); single rounding of room stamps (was 09b97f60); net room stamps and basis note (was 933b2d54); SR7.74h: garden-house's patio table and umbrella moved 500 mm east and 400 mm north (was 0dfdc40f); SR7.74a: garden-house's patio table and umbrella moved off the overall chain (was 76ee3daa); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was 98e20890); SR7.73: lounger drawn along its length (was ed7d672e); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 3bacba1b); SR7.2: level 2 draws only a balcony, no ground, so it drops the lot line and its frame (was 04e7fef3); plan fix: lounger moved out of the dims band (SR7.1 review M2) (was feca2846); SR7.1 (was 56cc6460; chains stand off the building, not the ground); SR7.37 (was 3cff226e; label mask); RM1.3a, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 5e8ad002); CV11-examples (was 5b1833f6): example source edited (hob landings added). RM9.45 round 4: half-up net rounding (was cc720daa)
  ["e98d611d7a3bd7a38a1fc1ba9daaa0aa6230ea862cce10e1a2d2413be3482c7e", "examples/garden-loft.arch"], // RM9.299: fridge redrawn (was 84b6c478). net room stamps and basis note (was 7a2b75cc); CV13 (was f878ff2a): example source edited (chairs added); CV11-examples (was 05a0e987): example source edited (hob landings added)
  ["8ab0f685af6b1b0edd4fac5d52d26a07314e71e4b927cfd5ea6891f8a847ff58", "examples/hexagon-pavilion.arch"], // net room stamps and basis note (was ae8ee0fe); CV13 (was 2184afc6): example source edited (chairs added)
  ["f8dab29817786255ae4d836b920b71c09be54a4b5e46fa21ace17261c45c99d2", "examples/hillside-villa.arch"], // RM9.299: dishwasher, dryer, fridge redrawn (was 2baa07d4). net room stamps and basis note (was 8a050d75); SR7.76: the island's hob plate stands a pan landing (HOB_LANDING_MM) from its end (was 0c80acc9); SR7.73: lounger drawn along its length (was 4bb92d13); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 212b1b7b); SR7.1 (was dab9cf9d; chains stand off the building, not the ground); SR7.37 (was 1789ffcc; label mask); RM1.3a, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was c4da52d8); CV11-examples (was a4e589c2): example source edited (hob landings added)
  ["4fdacb6490a3391f4cbb3f5092c65356c812113df6116802fe7b30612099df59", "examples/imports.arch"], // net room stamps and basis note (was ef1de107); CV11-examples (was dcc2b467): example source edited (hob landings added)
  ["e0938da1bc7a86b178737575021c8a51937c9d65321bdbe17390ad465f63e4ff", "examples/knob-flat.arch"], // net room stamps and basis note (was e258ea7a); new example (P4, the knobs example); CV11-examples (was 54ef5cae): example source edited (hob landings added)
  ["c8a22f27e453f6c9013d7a6ddbc350659d14aa1c06a8916c8600cb10e7c8489b", "examples/laneway-house.arch"], // RM9.299: fridge redrawn (was a953fd10). net room stamps and basis note (was 2f6fb021); CV13 (was 9216c7fc): example source edited (chairs added); CV11-examples (was c8fc6c43): example source edited (hob landings added)
  ["fda318a2e07e3088de37d817334cb7ae54f644813f4c09252ab5e44997bf34cc", "examples/library.arch"], // RM9.299: fridge redrawn (was 6fd85c98). net room stamps and basis note (was 3b688e56); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 39bf1331); CV11-examples (was e2c4c9a0): example source edited (hob landings added)
  ["7f6e6f32e52652c86134db39ca68651c2f7f90f226f4ed87d64b15dd7bf84cbc", "examples/materials.arch"], // net room stamps and basis note (was bbcd18ba); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was e7c86098)
  ["c01b345acc7a586c68da13c12306970f5e81503528faa96e2ae3475a58bdb74f", "examples/museum-wing.arch"], // net room stamps and basis note (was 5012abb6)
  ["f558d882a0c1fc4ce3aa3442c5f68abb636a4aab90eb444ae2d43d2015cc3c30", "examples/museum-wings.arch"], // net room stamps and basis note (was 82e7a2f4)
  ["4b49694d586b3d63be8c79b1251578d871e71ccf24098028c478ce2b2db6e672", "examples/museum.arch"], // Net stamp precision (was 4b49694d). net room stamps and basis note (was baf86b84). RM9.45 round 4: half-up net rounding (was c959bbc2)
  ["b9efdb8ac630eaa3aa0c88ca25262ea700dae0847be15c40a4acbbdebeffa2b2", "examples/one-room.arch"], // net room stamps and basis note (was 1a39f73a)
  ["a78fd25f92e71839a1574d738282ebe6436d4d23fbed2deca8df0811cd4fd6ff", "examples/parametric.arch"], // net room stamps and basis note (was f029b53c); RM-D228, RM9.124 (4) B (was 6cf458eb): the example declares `paper A4 landscape`
  ["8ac91a8754fc6a00020d9d5d09bbaf0020f911f612adb358cedc0d079c86880e", "examples/practice-office.arch"], // RM9.299: fridge redrawn (was 04732266). single rounding of room stamps (was 04732266); net room stamps and basis note (was 3514d32a); SR7.37 (was 292c2812; tag fill); CV11-examples (was b2069358): example source edited (hob landings added). RM9.45 round 4: half-up net rounding (was 41651187)
  ["6d1302f5dca641665d0644cd2aa1dd5016bbad9633ef3d97b1956afa4aa3f51d", "examples/relational.arch"], // RM9.299: fridge redrawn (was ee43d613). net room stamps and basis note (was 247e5e65); CV11-examples (was e69cb131): example source edited (hob landings added)
  ["714264466adf525f2848476ac9423a0ae352d8748f045fffe3f2ef41d3842923", "examples/remodel.arch"], // RM9.299: fridge redrawn (was 2648fa96). net room stamps and basis note (was dbda239f); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 1e8d709c); SR7.32 (was 38b23eb6); SR.15 (was 50a972fd); CV13 (was a79c8cfd): example source edited (chairs added); CV11-examples (was 00f7e303): example source edited (hob landings added)
  ["65d2b66ff44a67be5cdc45d1a0cf09dbfff93d4e231eae804452a93759fb8803", "examples/sheet-notes.arch"], // issued sheet note (was be069a70); net room stamps and basis note (was 53916d47); SR7.37 (was 9b7a2d16; tag fill)
  ["f1b27f6a41677b232a5793485a5087ac465ccf0d9737c626cf0439a8347a7085", "examples/studio.arch"], // RM9.299: fridge redrawn (was 58e7e703). net room stamps and basis note (was c9c9d9a8); CV11-examples (was 58bfb74a): example source edited (hob landings added)
  ["6635cdda3f042d43b4b8a1f39c91fbaa0a86aeeecf1b3a8911e9303da7b38130", "examples/terrace-row.arch"], // RM9.299: fridge redrawn (was ebfff48a). Net stamp precision (was 59471894). single rounding of room stamps (was ebfff48a); net room stamps and basis note (was 08405d3e); CV08 (was d311b42f): example source edited (sofa turned to face the room); CV11-examples (was 7aaf67c6): example source edited (hob landings added)
  ["5dcfe18101e589a43cbe6af02a10c873c09bb45acdde36213923431e2e5fa2ae", "examples/themed.arch"], // net room stamps and basis note (was 98dc578f)
  ["47d92f78fd81f4ca11d6aacd5eccf80e5f0c4767b65d17d0a5b7f481d2dbb8cc", "examples/tiny-house.arch"], // RM9.299: fridge redrawn (was 76f41ad8). net room stamps and basis note (was c6df17b7); CV11-examples (was 9691a3cc): example source edited (hob landings added)
  ["26059e33833e8ade58e112520f6da178a8e53c48f24a43d01efe094e411cb6dc", "examples/townhouse.arch"], // RM9.299: fridge redrawn (was 1ff18a1b). net room stamps and basis note (was c67d6777); SR7.38 (was 736cea40; thickness figure outside its unchained wall); RM1.3a, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; CV13 (was 99d00adc): example source edited (chairs added); CV08 (was dbae02ed): example source edited (sofa turned to face the room); CV14: example source edited (stairwell void added) (was b20c150c); CV11-examples (was 2202f212): example source edited (hob landings added)
  ["ed60c38cf429586052e736bd63406c50482a44308856f2a511dac943f7ef54e0", "examples/transit-hall.arch"], // net room stamps and basis note (was bd690a3b)
  ["df43acb3921a1a0bef9f45a1abfab0fdf7cfabb7a46260b1d6e53d0481cec4c7", "examples/turning-stair.arch"], // net room stamps and basis note (was 03a70056); SR7.38 (was b8a1663c; thickness figure outside its unchained wall); RM1.3a, see ./byte-identity-baseline.ts; RM1.2a, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 2b978c23)
  ["d38657e2f496245673122c8e2c8bb26f10a526671214f868b5590e801eb496a0", "examples/two-bed.arch"], // RM9.299: fridge redrawn (was 93cafa13). net room stamps and basis note (was 2359250e); CV13 (was caf049e3): example source edited (chairs added); CV11-examples (was a8f1f8b2): example source edited (hob landings added)
  ["c69cc080cb183224406e6216a729664dc81a4ea3bb2167a8cd4482dba1701a80", "examples/two-storey.arch"], // RM9.299: fridge redrawn (was 9ff2776d). net room stamps and basis note (was 46060513); RM1.3a, see ./byte-identity-baseline.ts; RM1.2a, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; CV11-examples (was 48ac5c2d): example source edited (hob landings added)
  ["c9c5ec799b31ca628c17db478726a3f5b36280166782bf313589410d7fe34afc", "inline:every-family-1:50"], // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was f7812528). net room stamps and basis note (was ae5989cc); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was ba0a6396); SR7.8 (was 9bf24456): lint() alone gains one W_SEAT_DRAWN_TWICE, the grid's chair 400 mm right of its dining_table, behind the end chair that table draws; with the rule out of LINT_RULES this row is 9bf24456 again; CV11 (was fb12059d): W_HOB_NO_LANDING registered
  ["8ba9aadcfd1f759d7c54eda82b70ce4a8f976d45d0f0859f95c80230eb1097b3", "inline:every-family-unscaled"], // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 28b203cf). net room stamps and basis note (was 9967d56e); AL3b: one label placed again on its own floor, its report gone; SR7.8 (was bf7b18dd): lint() alone gains one W_SEAT_DRAWN_TWICE, the grid's chair 400 mm right of its dining_table, behind the end chair that table draws; with the rule out of LINT_RULES this row is bf7b18dd again; CV11 (was aa6aca61): W_HOB_NO_LANDING registered
  ["cc5079ce067932f6ccdf9d3514266319713c1405f0f010622a8f89540031b445", "inline:style-furniture"], // net room stamps and basis note (was f710bc79)
  ["69e440f1fe7870ac93f442abae80fda2b3c2d8ab19cb06ec357460b8fb3cae28", "inline:theme-override"], // net room stamps and basis note (was 6b8da741); CV-F1 (was e9c2a013): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["c159aadab030d6926db820d6fb94a7f01e7db04577a55fee8d99c747ebcfd18c", "inline:uncatalogued"], // net room stamps and basis note (was 92ea18e1)
];

suite("rendered theme — byte-identity law over the earlier themes", () => {
  it("the themes the law sweeps are exactly the ones before `rendered`", () => {
    expect(Object.keys(THEMES)).toEqual([...LEGACY_THEMES, "rendered"]);
    for (const name of LEGACY_THEMES) expect(THEMES[name]!.materialTints, name).toBeUndefined();
    expect(DEFAULT_THEME.materialTints).toBeUndefined();
  });

  it("the every-family rows are measured over a family table at least as long as the one measured", () => {
    expect(CANONICAL_FIXTURES.length).toBeGreaterThanOrEqual(MEASURED_FAMILIES);
  });

  it("the table pins every row the law reads, in order", () => {
    expect(BASELINE.map(([, name]) => name)).toEqual(ROWS.map((r) => r.name));
  });

  // One case per row, so a red run names the plan; the message names the per-theme digests.
  for (const [want, name] of BASELINE) {
    it(`${name} is byte-identical under the default and every earlier theme`, async () => {
      const row = ROWS.find((r) => r.name === name)!;
      const world = worldOf(row.dir);
      const got = themeLawDigest(API, row.src, world);
      await yieldToEventLoop();
      expect(
        got,
        `per theme [default, ${LEGACY_THEMES.join(", ")}]: ${perThemeDigests(API, row.src, world).join(" ")}`,
      ).toBe(want);
    }, 120_000);
  }
});

/** `describe()`, `lint()` and `compile().diagnostics`, as JSON — the surfaces a theme must not reach. */
const semantic = (src: string, opts: Record<string, unknown>): string =>
  [
    JSON.stringify(describe(src, opts)),
    JSON.stringify(lint(src, opts)),
    JSON.stringify(compile(src, { noCache: true, ...opts }).diagnostics),
  ].join(" ");

/** The plan with `theme rendered` written into it, as its first statement. */
const withDirective = (src: string): string => src.replace(/^(plan "[^"]*" \{)$/m, "$1\n  theme rendered");

suite("rendered theme — a theme draws only", () => {
  for (const row of ROWS) {
    it(`${row.name}: describe(), lint() and diagnostics under rendered equal the default's`, () => {
      const w = row.dir ? { world: worldOf(row.dir) } : {};
      const plain = semantic(row.src, w);
      expect(semantic(row.src, { ...w, theme: THEMES.rendered })).toBe(plain);
      // The directive form, for the rows that carry no theme of their own. Inserting a line moves
      // every byte span below it, so the comparison is against the same edited source under an
      // untinted theme: `mono`, padded to the same length, so every span is where it was.
      if (!/^\s*theme\b/m.test(row.src) && /^plan "[^"]*" \{$/m.test(row.src)) {
        const edited = withDirective(row.src);
        const untinted = edited.replace("  theme rendered", "  theme mono    ");
        expect(semantic(edited, w)).toBe(semantic(untinted, w));
      }
    }, 30_000);
  }

  it("the rendered drawing does differ from the default (the theme is not a no-op)", () => {
    const flat = ROWS.find((r) => r.name === "examples/furnished-flat.arch")!;
    const tinted = compile(flat.src, { noCache: true, theme: THEMES.rendered }).svg;
    expect(tinted).not.toBe(compile(flat.src, { noCache: true }).svg);
    for (const m of ["wood", "fabric", "ceramic", "stone"] as const) {
      expect(tinted, m).toContain(`fill="${THEMES.rendered!.materialTints![m]}"`);
    }
  });
});

suite("rendered theme — the family→material table", () => {
  it("names a material for every canonical family, and nothing else", () => {
    expect(Object.keys(FIXTURE_FAMILY_MATERIALS).sort()).toEqual([...CANONICAL_FIXTURES].sort());
  });

  it("every alias resolves through its family; an uncatalogued word has none", () => {
    for (const word of FIXTURE_CATEGORIES) {
      expect(familyMaterials(word), word).toBe(FIXTURE_FAMILY_MATERIALS[canonicalFixture(word)!]);
    }
    expect(familyMaterials("tub")).toBe(FIXTURE_FAMILY_MATERIALS.bathtub);
    for (const w of ["widget", "__proto__", "constructor", "toString", ""])
      expect(familyMaterials(w), w).toBeUndefined();
  });

  it("every named material is in the closed vocabulary", () => {
    const vocab = new Set<string>(FIXTURE_MATERIALS);
    for (const [family, m] of Object.entries(FIXTURE_FAMILY_MATERIALS)) {
      expect(vocab.has(m.primary), `${family}.primary`).toBe(true);
      if (m.secondary !== undefined) expect(vocab.has(m.secondary), `${family}.secondary`).toBe(true);
    }
  });

  it("is exported from the package root as the table itself (additive)", () => {
    expect(core.FIXTURE_FAMILY_MATERIALS).toBe(FIXTURE_FAMILY_MATERIALS);
    expect(core.FIXTURE_MATERIALS).toBe(FIXTURE_MATERIALS);
    expect(core.familyMaterials).toBe(familyMaterials);
  });

  it("is frozen on a null prototype: no inherited key reads as a family, nothing can be edited", () => {
    expect(Object.getPrototypeOf(FIXTURE_FAMILY_MATERIALS)).toBeNull();
    expect(Object.isFrozen(FIXTURE_FAMILY_MATERIALS)).toBe(true);
    for (const m of Object.values(FIXTURE_FAMILY_MATERIALS)) expect(Object.isFrozen(m)).toBe(true);
    for (const k of ["constructor", "toString", "hasOwnProperty"]) {
      expect((FIXTURE_FAMILY_MATERIALS as Record<string, unknown>)[k], k).toBeUndefined();
    }
    expect(() => {
      (FIXTURE_FAMILY_MATERIALS as Record<string, unknown>).sofa = { primary: "glass" };
    }).toThrow();
  });

  it("`rendered` tints every material", () => {
    const tints = THEMES.rendered!.materialTints!;
    expect(Object.keys(tints).sort()).toEqual([...FIXTURE_MATERIALS].sort());
    for (const m of FIXTURE_MATERIALS) expect(parseHexColor(tints[m]!), m).not.toBeNull();
  });
});

const lum = (hex: string): number => {
  const [r, g, b] = parseHexColor(hex)!;
  const lin = (c: number): number => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
};
const contrast = (a: string, b: string): number => {
  const [hi, lo] = [lum(a), lum(b)].sort((p, q) => q - p) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};

suite("rendered theme — fills only, and the line work still leads", () => {
  const rendered = mergeTheme(THEMES.rendered);
  const tints = rendered.materialTints!;
  const ink = symbolInk(rendered.furnitureStroke, rendered.wallStroke);

  it("the outline ink keeps at least 3:1 on every tint", () => {
    for (const m of FIXTURE_MATERIALS) {
      expect(contrast(ink, tints[m]!), `${ink} on ${m} ${tints[m]}`).toBeGreaterThanOrEqual(3);
    }
  });

  it("a glyph surface without tints is the surface it always was, on every earlier theme", () => {
    const { sizes } = sceneOf();
    for (const t of [DEFAULT_THEME, ...LEGACY_THEMES.map((n) => mergeTheme(THEMES[n]))]) {
      for (const c of CANONICAL_FIXTURES) {
        const g = glyphCtx(t, sizes, familyMaterials(c));
        expect(g.body).toBe(t.furnitureFill);
        expect(g.basin).toBe(t.opening);
        for (const m of FIXTURE_MATERIALS) {
          expect(g.fillFor(m)).toBe(t.furnitureFill);
          expect(g.fillFor(m, "none")).toBe("none");
        }
      }
    }
  });

  /** Families that stay unfilled under every theme. The overhead pieces drawn as an outline
   *  (upper cabinet, pergola, range hood, wall AC, wall art) are dashed above the cut plane
   *  (ADR 0023 d4), so a tint would hide the piece below; the gazebo and the greenhouse are
   *  outlines, after the pergola, because the furniture standing in them is drawn as its own
   *  pieces and an opaque deck or glass would hide it or not by source order; the rug is an
   *  underlay that would hide what the furniture pass draws before it and the datum axes on the
   *  pass below (see the rug case in the next suite). Listed in family order. */
  const UNFILLED: string[] = [
    "upper_cabinet",
    "rug",
    "pergola",
    "range_hood",
    "wall_ac",
    "gazebo",
    "greenhouse",
    "wall_art",
  ];

  /** Every node with its fill blanked, so two drawings can be compared for all but their fills. */
  const shape = (nodes: SceneNode[]): string =>
    JSON.stringify(nodes.map((n) => ({ ...n, paint: { ...n.paint, fill: undefined } })));

  it("each family draws the same nodes with tints as without; a fill changes only to its own material's tint", () => {
    const { sizes } = sceneOf();
    const untinted: Theme = { ...rendered };
    delete untinted.materialTints;
    const bare: string[] = [];
    for (const c of CANONICAL_FIXTURES) {
      const fp = defaultFootprint(c);
      const r = { x: 0, y: 0, w: fp?.along ?? 1000, h: fp?.depth ?? 600 };
      const a = fixtureGlyph(c, r, rendered, sizes)!;
      const b = fixtureGlyph(c, r, untinted, sizes)!;
      expect(shape(a), c).toBe(shape(b));
      const m = familyMaterials(c)!;
      const allowed = new Set([tints[m.primary], ...(m.secondary ? [tints[m.secondary]] : [])]);
      let tinted = 0;
      a.forEach((n, i) => {
        const before = b[i]!.paint.fill;
        if (n.paint.fill === before) return;
        tinted++;
        expect(allowed.has(n.paint.fill), `${c} node ${i}: ${before} → ${n.paint.fill}`).toBe(true);
      });
      if (tinted === 0) bare.push(c);
    }
    // Every family shows its material somewhere — no symbol is left untinted by accident — except
    // the ones drawn as an outline over what stands beneath them, which a fill would hide.
    expect(bare).toEqual(UNFILLED);
  });

  it("each part takes the material it is made of (bunk bed, crib, shower, appliances, tyres)", () => {
    const { sizes } = sceneOf();
    const fills = (c: string): (string | undefined)[] => {
      const fp = defaultFootprint(c);
      return fixtureGlyph(c, { x: 0, y: 0, w: fp?.along ?? 1000, h: fp?.depth ?? 600 }, rendered, sizes)!.map(
        (n) => n.paint.fill,
      );
    };
    const blank = rendered.opening;
    // Bunk bed: frame and headboard wood, the mattress linen, the pillow white, the ladder wood.
    expect(fills("bunk_bed").slice(0, 4)).toEqual([tints.wood, tints.wood, tints.linen, blank]);
    expect(fills("bunk_bed")).toContain(tints.wood);
    // Crib: frame wood, mattress linen, blanket linen, its turned-down band white.
    expect(fills("crib").slice(0, 4)).toEqual([tints.wood, tints.linen, tints.linen, blank]);
    // Shower: tray and tray floor both ceramic; its glass is the screen, which the plan does not fill.
    expect(fills("shower").slice(0, 2)).toEqual([tints.ceramic, tints.ceramic]);
    expect(fills("shower")).not.toContain(tints.glass);
    // An appliance's control strip is white, never the door glass; a treadmill's console likewise.
    for (const c of ["washer", "dryer", "dishwasher"]) expect(fills(c), c).toContain(blank);
    expect(fills("dryer")).not.toContain(tints.glass);
    expect(fills("treadmill")).toContain(blank);
    // Tyres are rubber; the frame or body metal.
    for (const c of ["bicycle", "motorcycle"]) expect(fills(c).slice(0, 2), c).toEqual([tints.rubber, tints.rubber]);
    expect(fills("sandpit")).toContain(tints.soil);
  });

  it("a non-object `materialTints` (null from an untyped caller) is no tints, never a throw", () => {
    const src = `plan "N" {\n  units mm\n  room id=r at (0,0) size 4000x3000\n  furniture sofa at (300,300) size 2200x900 in r\n}\n`;
    for (const bad of [null, "wood", 7]) {
      const theme = { ...THEMES.rendered, materialTints: bad } as unknown as Partial<Theme>;
      const out = compile(src, { noCache: true, theme });
      expect(
        out.diagnostics.filter((d) => d.severity === "error"),
        String(bad),
      ).toEqual([]);
      const sofa = out.scene!.nodes.find((n) => n.layer === "furniture")!;
      expect(sofa.paint.fill, String(bad)).toBe(THEMES.rendered!.furnitureFill);
      expect("materialTints" in sanitizeTheme(mergeTheme(theme))).toBe(false);
    }
    // A glyph surface handed a raw null table directly reads it as none too.
    const g = glyphCtx(
      { ...rendered, materialTints: null } as unknown as Theme,
      sceneOf().sizes,
      familyMaterials("sofa"),
    );
    expect(g.body).toBe(rendered.furnitureFill);
    expect(g.basin).toBe(rendered.opening);
  });

  it("the tints are escaped like every theme colour", () => {
    const t = sanitizeTheme(mergeTheme({ materialTints: { wood: '#fff"/><x' } }));
    expect(t.materialTints!.wood).toBe("#fff&quot;/&gt;&lt;x");
    // A theme without tints gets no key at all.
    expect("materialTints" in sanitizeTheme(mergeTheme(THEMES.presentation))).toBe(false);
  });
});

suite("rendered theme — the rug hides nothing", () => {
  /** The probe from review: a column written BEFORE the rug, both on the furniture pass. */
  const PROBE = `plan "R" {
  units mm
  theme rendered
  axes {
    x at 4200
  }
  room id=r at (0,0) size 8000x6000
  column at (4000,3000) size 400x400
  furniture rug at (2500,2000) size 3000x2000 in r
  furniture sofa at (500,500) size 2200x900 in r
}
`;
  type Box = { x0: number; y0: number; x1: number; y1: number };
  const boxOf = (n: SceneNode): Box | null => {
    const p = n.prim;
    const pts =
      p.t === "polygon"
        ? p.pts
        : p.t === "path"
          ? p.loops.flatMap((l) => [l.start, ...l.edges.map((e) => e.to)])
          : p.t === "circle"
            ? [
                { x: p.center.x - p.r, y: p.center.y - p.r },
                { x: p.center.x + p.r, y: p.center.y + p.r },
              ]
            : null;
    if (!pts || pts.length === 0) return null;
    const xs = pts.map((q) => q.x);
    const ys = pts.map((q) => q.y);
    return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
  };
  const covers = (b: Box, x: number, y: number): boolean => b.x0 <= x && x <= b.x1 && b.y0 <= y && y <= b.y1;

  it("draws the column, and no filled node drawn after it covers it", () => {
    const scene = compile(PROBE, { noCache: true }).scene!;
    expect(compile(PROBE, { noCache: true }).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const furn = scene.nodes.filter((n) => n.layer === "furniture");
    const col = furn.findIndex((n) => {
      const b = boxOf(n);
      return b !== null && n.paint.fill !== "none" && covers(b, 4200, 3200) && b.x1 - b.x0 <= 400.0001;
    });
    expect(col, "the column is drawn").toBeGreaterThanOrEqual(0);
    for (const n of furn.slice(col + 1)) {
      const b = boxOf(n);
      if (b === null || n.paint.fill === undefined || n.paint.fill === "none") continue;
      expect(covers(b, 4200, 3200), `a ${n.prim.t} filled ${n.paint.fill} covers the column`).toBe(false);
    }
  });

  it("leaves the datum axis on the pass below visible through the rug: no furniture fill covers it", () => {
    const scene = compile(PROBE, { noCache: true }).scene!;
    expect(scene.nodes.some((n) => n.layer === "axes")).toBe(true);
    // The axis runs along x = 4200 through the rug at y = 2500; nothing filled on the furniture
    // pass may cover that point (the column stands at y 3000–3400, clear of it).
    for (const n of scene.nodes.filter((m) => m.layer === "furniture")) {
      const b = boxOf(n);
      if (b === null || n.paint.fill === undefined || n.paint.fill === "none") continue;
      expect(covers(b, 4200, 2500), `a ${n.prim.t} filled ${n.paint.fill} covers the axis`).toBe(false);
    }
  });
});

suite("rendered theme — an author's furniture colour wins", () => {
  const plan = (head: string): string =>
    `plan "A" {\n  units mm\n${head}\n  room id=r at (0,0) size 5000x4000\n  furniture sofa at (300,300) size 2200x900 in r\n}\n`;
  const sofaOutlineFill = (src: string, opts: Record<string, unknown> = {}): string | undefined =>
    compile(src, { noCache: true, ...opts }).scene!.nodes.find((n) => n.layer === "furniture")!.paint.fill;
  const fabric = THEMES.rendered!.materialTints!.fabric;

  it("`theme rendered` tints the sofa fabric", () => {
    expect(sofaOutlineFill(plan("  theme rendered"))).toBe(fabric);
  });

  it("`theme rendered { furniture … }` replaces the tints with that colour", () => {
    expect(sofaOutlineFill(plan('  theme rendered { furniture: "#123456" }'))).toBe("#123456");
  });

  it("`style furniture { fill … }` replaces them too", () => {
    expect(sofaOutlineFill(plan('  theme rendered\n  style furniture { fill: "#abcdef" }'))).toBe("#abcdef");
  });

  it("a later CompileOptions.theme naming another base drops them; one that leaves the fill keeps them", () => {
    expect(sofaOutlineFill(plan("  theme rendered"), { theme: THEMES.presentation })).toBe(
      THEMES.presentation!.furnitureFill,
    );
    expect(sofaOutlineFill(plan("  theme rendered"), { theme: { wallStroke: "#000000" } })).toBe(fabric);
    expect(sofaOutlineFill(plan(""), { theme: THEMES.rendered })).toBe(fabric);
  });
});

// Kept for the type: a material key outside the vocabulary must not type-check as one.
// @ts-expect-error — "marble" is not a FixtureMaterial.
const _notAMaterial: FixtureMaterial = "marble";
void _notAMaterial;
