/**
 * The byte-identity law for the visual-assets families (card V8): **a plan that names none of the
 * twenty new fixture families renders, describes, lints and diagnoses exactly as before they
 * existed** — under the default theme and under `rendered`, the one theme whose fills read the
 * family table.
 *
 * ## Where the hashes came from
 *
 * Measured on `main` at `8233acc4` (the tip before the tranche), with `src/` and `examples/`
 * extracted by `git archive`, by THIS law's body (`test/helpers/new-families-law.ts`) handed that tree's
 * `compile`/`describe`/`lint`, its `rendered` theme, its family table and its `makeNodeWorld` —
 * not a lookalike (see `test/helpers/byte-identity-digest.ts`). The branch measured the same table, row
 * for row. The sweep was proved able to fail first: a planted 0.05 → 0.051 corner radius on the
 * treadmill (a family no example draws) moved exactly `inline:families-before-legend`, and no
 * other row.
 *
 * ## What each row is for
 *
 * - `examples/*.arch` — the shipped corpus; none of it names a new word (the first case below holds
 *   that premise, over every `.arch` and Markdown file the repository ships, so the law cannot pass
 *   because a plan stopped being in its corpus; "ships" means tracked by git, or untracked and not
 *   ignored, `test/helpers/shipped-sources.ts`, so gitignored local output is never read). There
 *   are two exceptions. The first is `SHOWCASE_PLANS` (`test/helpers/showcase-plans.ts`, card RM8.5; since card SR2
 *   every `.arch` under `examples/showcase/`, derived from the directory): plans that show the new
 *   families on purpose. They are never rows (the rows are the top-level examples), so the law's
 *   statement, rows and baseline are unchanged; only the premise's coverage narrows, by exactly
 *   that directory. The second is `GENERATED_PAGES` below (card RM9.958): the one page `docs/error-codes.md`, which
 *   the error catalogue generates, whose `E_FURN_SECTIONS` example has to name a tall cabinet. It is never a row either.
 * - `inline:families-before-legend` — every family that existed before the tranche on one sheet,
 *   with its legend: the legend lists fixture rows in `FIXTURE_FAMILIES` order, so a family slotted
 *   in rather than appended would move this row.
 * - `inline:near-words` — words NEAR the new vocabulary that stay uncatalogued (`rack`, `lamp`,
 *   `trunk`, …), each still the labelled rectangle: a dispatch that caught more than the twenty
 *   families' exact words would move it.
 *
 * ## When one of these moves
 *
 * A finding to explain before it is a digest to re-measure. A drawing change landing from
 * elsewhere moves the SVG half of a row on purpose; prove it by substitution, as
 * `docs/testing.md` § 3 describes, and record the reason here.
 *
 * Re-measured for AL1 (the north arrow keeps off the dimension and axis bands): 22 digests, of the
 * 22 plans here whose arrow moved off a band. On each moved page exactly one SVG line moved, the
 * arrow's `<g>`, and where the body hashes the Scene, the added `chrome.north` with it; `describe()`,
 * `lint()`, the diagnostics and the steps did not move. Put `main`'s SVG back (`a9db286e`) and drop
 * `chrome.north`, and this body reproduces every old digest; the new ones are this body on the branch.
 *
 * `inline:near-words` re-taken for AL4 (an uncatalogued word's label is drawn only where it fits its
 * piece), for an edit to the ROW, not a digest bless: its pieces were 700 mm wide, and at the row's
 * 122.4 mm lettering `table_lamp` (759 mm by the shared estimate) and `planter_box` (835 mm) no longer
 * fit, so the branch left both labels out and the row stopped showing every near word as a labelled
 * rectangle. The pieces are now 850 mm wide, the layout otherwise unchanged. `main`'s compiler
 * (`48334285`) gives the old pin on the old row exactly and `6f9b9f86…` on the edited row, and the
 * branch gives that same digest on the edited row: every label fits, so it draws `main`'s bytes.
 *
 * Re-measured for SR.15 (a wrapped room name keeps the spaces its break removed, each run in a
 * `<tspan font-size="0" xml:space="preserve">` between its lines): the rows of plans that draw a
 * wrapped name moved, SVG only. Strip those separators from the branch's SVG and this body
 * reproduces every old digest (`test/byte-identity-baseline.ts`, § SR.15); `describe()`, `lint()`,
 * the diagnostics and the steps did not move.
 */

// Room labels now use net area. Restoring the previous stamps and sheet note recovers the preceding drawing pins.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe as suite, expect, it } from "vitest";
import { compile, describe, lint } from "../src/index.js";
import { makeNodeWorld } from "../src/cli/io.js";
import { FIXTURE_CATEGORIES, hasFixtureGlyph } from "../src/elements/fixtures-glyphs.js";
import { CANONICAL_FIXTURES } from "../src/elements/fixture-families.js";
import { canonicalFixture } from "../src/elements/fixture-families.js";
import { THEMES } from "../src/theme.js";
import type { World } from "../src/world.js";
import { ROOT } from "./helpers/rectilinear-rooms-law.js";
import {
  FAMILIES_BEFORE,
  type FamiliesLawApi,
  familiesLawDigest,
  familiesLawRows,
  NEAR_WORDS,
  perThemeDigests,
} from "./helpers/new-families-law.js";
import { SHOWCASE_PLANS } from "./helpers/showcase-plans.js";
import { shippedSources } from "./helpers/shipped-sources.js";
import { FAMILIES } from "./corpus-digests/families.js";

const API: FamiliesLawApi = { compile, describe, lint, rendered: THEMES.rendered! };
const ROWS = familiesLawRows(ROOT, CANONICAL_FIXTURES);
const worldOf = (dir: string | undefined): World | undefined => (dir ? makeNodeWorld(dir) : undefined);

/**
 * The tranche's twenty families, frozen by name. The table is append-only (its order is the
 * legend's), so they are rows 84–103 for good; a later batch appended after them (RM8.9) is not
 * this law's, and carries its own (`test/rm89-families-byte-identity.test.ts`).
 */
const TRANCHE: readonly string[] = [
  "floor_lamp",
  "side_table",
  "console_table",
  "ottoman",
  "bean_bag",
  "pantry",
  "towel_rail",
  "palm",
  "flower_bed",
  "boulder",
  "picnic_table",
  "slide",
  "bollard",
  "bike_rack",
  "raised_bed",
  "whiteboard",
  "printer",
  "server_rack",
  "hospital_bed",
  "workstation",
];

/** Every word of the tranche: the twenty families' words, aliases included, and no other. */
const NEW_WORDS: readonly string[] = FIXTURE_CATEGORIES.filter((w) => TRANCHE.includes(canonicalFixture(w)!));

/** Measured at `8233acc4` (see the header): `[digest, row]`. */
const BASELINE: [string, string][] = FAMILIES.digestFirst([
  "examples/accessible.arch",
  "examples/aquarium.arch",
  "examples/attached.arch",
  "examples/bungalow.arch",
  "examples/classroom-block.arch",
  "examples/clinic.arch",
  "examples/corner-cafe.arch",
  "examples/courtyard-family.arch",
  "examples/courtyard-house.arch",
  "examples/furnished-flat.arch",
  "examples/gallery-l.arch",
  "examples/garden-house.arch",
  "examples/garden-loft.arch",
  "examples/hexagon-pavilion.arch",
  "examples/hillside-villa.arch",
  "examples/imports.arch",
  "examples/knob-flat.arch",
  "examples/laneway-house.arch",
  "examples/library.arch",
  "examples/materials.arch",
  "examples/museum-wing.arch",
  "examples/museum-wings.arch",
  "examples/museum.arch",
  "examples/one-room.arch",
  "examples/parametric.arch",
  "examples/practice-office.arch",
  "examples/relational.arch",
  "examples/remodel.arch",
  "examples/sheet-notes.arch",
  "examples/studio.arch",
  "examples/terrace-row.arch",
  "examples/themed.arch",
  "examples/tiny-house.arch",
  "examples/townhouse.arch",
  "examples/transit-hall.arch",
  "examples/turning-stair.arch",
  "examples/two-bed.arch",
  "examples/two-storey.arch",
  // RM9.551: lint hints name a change that was tried (was dcdc0eb7). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 3c630e9f). RM9.299: bunk_bed, crib and vanity redrawn (was f637eb86); RM9.299: the bicycle redrawn (was 123c89ba); RM9.299: the bidet redrawn (was 024bda2f); net room stamps and basis note (was 394d10ec); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 3dff5e86); SR7.8 (was 20f6d2fd): lint() alone gains one W_SEAT_DRAWN_TWICE, the grid's chair 400 mm right of its dining_table, behind the end chair that table draws; with the rule out of LINT_RULES this row is 20f6d2fd again; CV11 (was 6a37557b): W_HOB_NO_LANDING registered
  ["inline:families-before-legend", "0d4f40cee746bcc90b16d57dcd11a8852daebe327c3f6202ac3cf4adc367a3ce"],
  // net room stamps and basis note (was 6f9b9f86); AL4: the row edited, see the header
  ["inline:near-words", "f40dbe719660808763f9722f42de8df6789fc72d0ad60a2b3cf3729da15b6862"],
]);

/**
 * The one published page that may name a new word. `docs/error-codes.md` is generated from the error catalogue, whose
 * `E_FURN_SECTIONS` example has to compile, and only a tall cabinet takes `sections`. Like {@link SHOWCASE_PLANS}, it is
 * never a row of the law, so no stored digest reads it.
 */
const GENERATED_PAGES: readonly string[] = ["docs/error-codes.md"];

suite("visual-assets families — byte-identity law", () => {
  it("names exactly the twenty families appended after the earlier ones, aliases included", () => {
    // Was `CANONICAL_FIXTURES.length === FAMILIES_BEFORE + 20`, which a later append broke; the
    // twenty are now held by name at their rows, a stronger claim than a count (RM8.9).
    expect(CANONICAL_FIXTURES.slice(FAMILIES_BEFORE, FAMILIES_BEFORE + TRANCHE.length)).toEqual(TRANCHE);
    expect(TRANCHE).toHaveLength(20);
    expect(NEW_WORDS[0]).toBe("floor_lamp");
    expect(NEW_WORDS.at(-1)).toBe("desk_pod");
    for (const w of NEW_WORDS) expect(hasFixtureGlyph(w), w).toBe(true);
    for (const w of NEAR_WORDS) {
      expect(FIXTURE_CATEGORIES, w).not.toContain(w);
      expect(hasFixtureGlyph(w), w).toBe(false);
    }
  });

  it("no shipped plan names a new word, so the law's corpus is a corpus that did not change", () => {
    // `furniture <word>` and `furniture id=<x> <word>` (the only two places a category stands),
    // in every plan file, Markdown fence and code or data string the repository ships plans in:
    // shipped means tracked by git, or untracked and not ignored (`test/helpers/shipped-sources.ts`),
    // so gitignored local output (a paid eval run's `eval/results.*`) is not scanned.
    const words = new RegExp(`\\bfurniture\\s+(?:id=(?:"[^"]*"|\\S+)\\s+)?(${NEW_WORDS.join("|")})\\b`);
    expect(words.test("furniture id=lamp1 floor_lamp at (0,0)"), "the guard sees the id= form").toBe(true);
    expect(words.test("furniture palm at (0,0)"), "the guard sees the bare form").toBe(true);
    // The showcase plans (RM8.5) name new words on purpose and are the only files skipped: since
    // card SR2 the whole `examples/showcase/` directory, derived from it (sorted, each under it, so
    // never one of the law's rows, which are the top-level examples). One plan of it naming no new
    // word is no longer a reason to drop it (it shows other families); the set as a whole must name
    // one, or the exemption is not needed.
    expect(SHOWCASE_PLANS.length).toBeGreaterThan(0);
    expect([...SHOWCASE_PLANS].sort()).toEqual(SHOWCASE_PLANS);
    expect(new Set(SHOWCASE_PLANS).size).toBe(SHOWCASE_PLANS.length);
    for (const p of SHOWCASE_PLANS) {
      expect(p, "a showcase plan lives under examples/showcase/").toMatch(
        /^examples\/showcase\/(?:[^/]+\/)*[^/]+\.arch$/,
      );
      expect(
        ROWS.map((r) => r.name),
        "a showcase plan is never a row of the law",
      ).not.toContain(p);
    }
    expect(
      SHOWCASE_PLANS.some((p) => words.test(readFileSync(join(ROOT, p), "utf8"))),
      "the showcase set names a new word",
    ).toBe(true);
    // Exactly this page, and only while it names one: when it no longer does, delete the exemption.
    expect(GENERATED_PAGES).toEqual(["docs/error-codes.md"]);
    for (const p of GENERATED_PAGES) {
      expect(words.test(readFileSync(join(ROOT, p), "utf8")), `${p} names no new word: drop it here`).toBe(true);
      expect(
        ROWS.map((r) => r.name),
        "an exempt page is never a row of the law",
      ).not.toContain(p);
    }
    const users: string[] = [];
    const dirs = [
      "examples",
      "docs",
      "test/fixtures",
      "test/recovery-corpus",
      "eval",
      "dataset",
      "skills",
      "playground/src",
      "docs-site",
      "packages",
      "editors/vscode/src",
    ];
    for (const dir of dirs) {
      for (const rel of shippedSources(ROOT, dir)) {
        // The plans under `docs/plans/` describe work; they are not compiled. A package's tests
        // build their own scenes and are not shipped plans.
        if (rel.startsWith("docs/plans/") || /^packages\/[^/]+\/test\//.test(rel)) continue;
        if (SHOWCASE_PLANS.includes(rel) || GENERATED_PAGES.includes(rel)) continue;
        if (words.test(readFileSync(join(ROOT, rel), "utf8"))) users.push(rel);
      }
    }
    for (const f of ["README.md", "spec.llm.md", "llms-full.txt"]) {
      if (words.test(readFileSync(join(ROOT, f), "utf8"))) users.push(f);
    }
    expect(users).toEqual([]);
  });

  it("the premise scan refuses a missing folder, so a renamed entry cannot make it vacuous", () => {
    // `git ls-files` lists nothing for a path that does not exist; the disk walk threw ENOENT.
    expect(() => shippedSources(ROOT, "no-such-dir")).toThrow(/no-such-dir is not a folder/);
    expect(() => shippedSources(ROOT, "README.md"), "a file is not a folder").toThrow(/is not a folder/);
    // A trailing separator names the same folder.
    const examples = shippedSources(ROOT, "examples");
    expect(examples.length).toBeGreaterThan(0);
    expect(shippedSources(ROOT, "examples/")).toEqual(examples);
    expect(shippedSources(ROOT, "examples\\")).toEqual(examples);
  });

  it("the table pins every row the law reads, in order", () => {
    expect(BASELINE.map(([, name]) => name)).toEqual(ROWS.map((r) => r.name));
  });

  // One case per row, so a red run names the plan; the message names the per-theme digests.
  for (const [want, name] of BASELINE) {
    it(`${name} is byte-identical under the default theme and \`rendered\``, () => {
      const row = ROWS.find((r) => r.name === name)!;
      const world = worldOf(row.dir);
      const got = familiesLawDigest(API, row.src, world);
      expect(got, `per theme [default, rendered]: ${perThemeDigests(API, row.src, world).join(" ")}`).toBe(want);
    }, 30_000);
  }
});
