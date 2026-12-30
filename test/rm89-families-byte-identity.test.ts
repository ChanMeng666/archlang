/**
 * The byte-identity law for the new-families batch (product-roadmap card RM8.9): **a plan that names
 * none of the sixteen new fixture families renders, describes, lints and diagnoses exactly as before
 * they existed** — under the default theme and under `rendered`, the one theme whose fills read the
 * family table.
 *
 * ## Why a law of its own
 *
 * The V8 law (`test/new-families-byte-identity.test.ts`) states the same claim for the twenty
 * families before these and was measured at `8233acc4`; its rows and baseline do not change, and
 * its premise now holds its twenty by name instead of by the table's length, which this batch's
 * append would have broken. It cannot be this batch's law: its inline legend row draws the first 83
 * families, so a family 84–103 that this batch moved would go unseen there, and its near words are
 * its own. So this law re-weighs the corpus over the 103 families that existed before the batch,
 * in a module of its own (`test/helpers/families-law-rm89.ts`, which says why the V8 module is not
 * edited), with one digest body shared by both laws.
 *
 * ## Where the hashes came from
 *
 * Measured on `main` at `70e5b207` (the tip before the batch), with `src/`, `examples/` and
 * `test/helpers/` extracted by `git archive` and this law's module copied in, by THIS law's body
 * handed that tree's `compile`/`describe`/`lint`, its `rendered` theme, its family table and its
 * `makeNodeWorld`, not a lookalike (see `test/helpers/byte-identity-digest.ts`). The branch measured
 * the same 40 rows, row for row. The sweep was proved able to fail first: a planted 0.97 → 0.971 on
 * the urinal bowl's depth (a family no example draws) in the extract moved exactly
 * `inline:families-before-rm89-legend`, and no other row. The example rows equal the V8 law's,
 * since neither the examples nor what they draw moved between the two measurements.
 *
 * ## What each row is for
 *
 * - `examples/*.arch` — the shipped corpus, the V8 law's own list of it; none of it names a new
 *   word (the first case below holds that premise over every plan, Markdown fence and code or data
 *   string the repository ships, skipping only the closed `SHOWCASE_PLANS` list, which is never a
 *   row; "ships" means tracked by git, or untracked and not ignored,
 *   `test/helpers/shipped-sources.ts`, so gitignored local output is never read).
 * - `inline:families-before-rm89-legend` — all 103 families that existed before the batch on one
 *   sheet with its legend, which lists fixture rows in `FIXTURE_FAMILIES` order: a family slotted
 *   in rather than appended would move it.
 * - `inline:rm89-near-words` — words near the batch that stay uncatalogued (`gate`, `freezer`,
 *   `screen`, `divider`, `art`), each still the labelled rectangle.
 *
 * ## What the law does not cover, said so
 *
 * A plan that names an UNCATALOGUED furniture word with no `label` gets a spelling hint
 * (`W_UNKNOWN_FURNITURE`, `src/elements/furniture.ts`); a new word near it could change that hint.
 * No such word in the shipped corpus is within the hint's distance of a new word (checked by script
 * in the PR). A `sheet text` key may be any furniture word (`src/sheet-text.ts`), so a plan keyed by
 * a new word reads differently; no shipped plan has one.
 *
 * ## When one of these moves
 *
 * A finding to explain before it is a digest to re-measure. A drawing change landing from elsewhere
 * moves the SVG half of a row on purpose; prove it by substitution, as `docs/testing.md` § 3
 * describes, and record the reason here.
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
import {
  FAMILIES_BEFORE_RM89,
  type FamiliesLawApi,
  familiesLawDigest,
  NEAR_WORDS_RM89,
  perThemeDigests,
  rm89LawRows,
} from "./helpers/families-law-rm89.js";
import { ROOT } from "./helpers/rectilinear-rooms-law.js";
import { SHOWCASE_PLANS } from "./helpers/showcase-plans.js";
import { shippedSources } from "./helpers/shipped-sources.js";
import { FAMILIES } from "./corpus-digests/families.js";

const API: FamiliesLawApi = { compile, describe, lint, rendered: THEMES.rendered! };
const ROWS = rm89LawRows(ROOT, CANONICAL_FIXTURES);
const worldOf = (dir: string | undefined): World | undefined => (dir ? makeNodeWorld(dir) : undefined);

/** The batch's sixteen families, frozen by name: rows 104–119 of the append-only table. */
const BATCH: readonly string[] = [
  "wall_ac",
  "condenser",
  "chest_freezer",
  "wine_fridge",
  "display_cabinet",
  "folding_screen",
  "daybed",
  "pool",
  "garden_gate",
  "gazebo",
  "greenhouse",
  "wall_art",
  "climber",
  "bamboo",
  "potted_tree",
  "stepping_stones",
];

/** Every word of the batch: its sixteen families' words, aliases included, and no other. */
const NEW_WORDS: readonly string[] = FIXTURE_CATEGORIES.filter((w) => BATCH.includes(canonicalFixture(w)!));

/** Measured at `70e5b207` (see the header): `[digest, row]`. */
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
  "examples/split-level-house.arch",
  "examples/studio.arch",
  "examples/terrace-row.arch",
  "examples/themed.arch",
  "examples/tiny-house.arch",
  "examples/townhouse.arch",
  "examples/transit-hall.arch",
  "examples/turning-stair.arch",
  "examples/two-bed.arch",
  "examples/two-storey.arch",
  // RM9.551: lint hints name a change that was tried (was d1a99a98). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was cf317ba5). RM9.299: bunk_bed, crib and vanity redrawn (was b7c515db); RM9.299: the bicycle redrawn (was 98576bc6); RM9.299: the bidet redrawn (was 362c2b4a); net room stamps and basis note (was 40dbc88b); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was b4fbce24); SR7.8 (was a1ade8ea): lint() alone gains one W_SEAT_DRAWN_TWICE, the grid's chair 400 mm right of its dining_table, behind the end chair that table draws; with the rule out of LINT_RULES this row is a1ade8ea again; CV11 (was 878ef154): W_HOB_NO_LANDING registered
  ["inline:families-before-rm89-legend", "478bf5d4ed905fca246a86008b0636da1b3a50ff005b1fe7d26b71a7cb7b7ec5"],
  // net room stamps and basis note (was 8843ef1c)
  ["inline:rm89-near-words", "5b8ae47219e4afaad6a0ccc5f023a056e85cfaeae73e45d37b7c1889a2615142"],
]);

suite("new-families batch (RM8.9) — byte-identity law", () => {
  it("names exactly the sixteen families appended after the first 103, aliases included", () => {
    expect(CANONICAL_FIXTURES.slice(FAMILIES_BEFORE_RM89, FAMILIES_BEFORE_RM89 + BATCH.length)).toEqual(BATCH);
    expect(BATCH).toHaveLength(16);
    expect(NEW_WORDS[0]).toBe("wall_ac");
    expect(NEW_WORDS.at(-1)).toBe("stepping_stones");
    expect(NEW_WORDS).toHaveLength(39);
    for (const w of NEW_WORDS) expect(hasFixtureGlyph(w), w).toBe(true);
    for (const w of NEAR_WORDS_RM89) {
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
    expect(words.test("furniture id=ac1 wall_ac at (0,0)"), "the guard sees the id= form").toBe(true);
    expect(words.test("furniture pool at (0,0)"), "the guard sees the bare form").toBe(true);
    expect(words.test("furniture pool_table at (0,0)"), "a longer word is not a new one").toBe(false);
    // The showcase plans (RM8.5) are skipped, as the V8 law skips them, and are never one of this
    // law's rows, which are the top-level examples.
    for (const p of SHOWCASE_PLANS) {
      expect(
        ROWS.map((r) => r.name),
        "a showcase plan is never a row of the law",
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
        if (SHOWCASE_PLANS.includes(rel)) continue;
        if (words.test(readFileSync(join(ROOT, rel), "utf8"))) users.push(rel);
      }
    }
    for (const f of ["README.md", "spec.llm.md", "llms-full.txt"]) {
      if (words.test(readFileSync(join(ROOT, f), "utf8"))) users.push(f);
    }
    expect(users).toEqual([]);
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
