/**
 * `reroll()`'s work budget (AF25): every example's suggestions stay byte-identical to the unbounded
 * search's, each charge is taken before the work it pays for, and a 64 KiB plan stops after a
 * small multiple of one compile.
 *
 * The law's rows were taken with this file's own digest (`test/helpers/reroll-law.ts`) over
 * `main`'s `src/` at 5fe544ef2, before the budget existed (unpacked with `git archive`); the same
 * digest over the bounded `src/` gave all 68 rows back unchanged. A budget too small for the
 * corpus moves rows: at a trial bound of 524,288 units `showcase/riverside-house.arch` lost its
 * third suggestion. A red row is a finding to explain, never a row to re-take.
 */

import { describe, expect, it } from "vitest";
import { compile, formatChecked, parse, reroll, rerollChecked } from "../src/index.js";
import { MAX_EVAL_STEPS } from "../src/expr.js";
import { MAX_REROLL_PROOF_STEPS, rerollWithin, type RerollRun } from "../src/reroll.js";
import { rerollDigest, rerollLawFiles } from "./helpers/reroll-law.js";

const PINNED: [string, string][] = [
  // Keep a blank line between digest rows (corpus-digests.test.ts).
  ["examples/accessible.arch", "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945"],

  ["examples/aquarium.arch", "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945"],

  ["examples/attached.arch", "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945"],

  ["examples/bungalow.arch", "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945"],

  ["examples/classroom-block.arch", "f8e7c091922f19e4416d99036d0ab12c087dbc067e0f76ca812e335a46da0ffb"], // RM9.542: classroom-block's first pupil pan stands 25 mm along its wall (was b0202cfd)

  ["examples/clinic.arch", "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945"],

  ["examples/corner-cafe.arch", "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945"],

  ["examples/courtyard-family.arch", "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945"],

  ["examples/courtyard-house.arch", "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945"],

  ["examples/furnished-flat.arch", "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945"],

  ["examples/gallery-l.arch", "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945"],

  ["examples/garden-house.arch", "f6c07a8a3504923e87b56d228c9483e99017eee3aba5f6a5db2635ad29e1fc42"],

  ["examples/garden-loft.arch", "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945"],

  ["examples/hexagon-pavilion.arch", "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945"],

  // RM9.936 (RM-D487, was b1ceaa4e): hillside-villa's garage is 200 mm short of two bays and says `expect`.
  ["examples/hillside-villa.arch", "4401200aed28d1654c0a682327473c18d3ed1099ff015beac297a68d94dd3ce1"],

  ["examples/imports.arch", "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945"],

  ["examples/knob-flat.arch", "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945"],

  ["examples/laneway-house.arch", "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945"],

  ["examples/lib/doors.arch", "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945"],

  ["examples/lib/fixtures.arch", "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945"],

  ["examples/lib/furniture.arch", "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945"],

  ["examples/library.arch", "20b6ce131107d85f2dd6090abfd708b669d5ccc27fa70a77387437b5927c0529"],

  ["examples/materials.arch", "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945"],

  ["examples/museum-wing.arch", "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945"],

  ["examples/museum-wings.arch", "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945"],

  ["examples/museum.arch", "d4fe72f2c925452f689641a7363cae16821d58caabb72a9900c2938f7566f9d7"],

  ["examples/one-room.arch", "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945"],

  ["examples/parametric.arch", "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945"],

  ["examples/practice-office.arch", "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945"],

  ["examples/relational.arch", "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945"],

  ["examples/remodel.arch", "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945"],

  ["examples/sheet-notes.arch", "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945"],

  ["examples/showcase/cafe-bakery.arch", "c2ca40312006adad3ec14030e2a69cb38c2aa8e72cec6cc278cc9ed0fcae50a2"],

  ["examples/showcase/city-apartment.arch", "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945"],

  ["examples/showcase/courtyard-home.arch", "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945"],

  ["examples/showcase/drafting-sheets.arch", "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945"],

  [
    "examples/showcase/drafting-sheets.blueprint.arch",
    "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  ],

  ["examples/showcase/drafting-sheets.dark.arch", "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945"],

  [
    "examples/showcase/drafting-sheets.materials.arch",
    "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  ],

  ["examples/showcase/drafting-sheets.mono.arch", "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945"],

  [
    "examples/showcase/drafting-sheets.presentation.arch",
    "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  ],

  [
    "examples/showcase/drafting-sheets.rendered.arch",
    "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  ],

  [
    "examples/showcase/drafting-sheets.theme-from.arch",
    "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  ],

  [
    "examples/showcase/drafting-sheets.theme-override.arch",
    "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  ],

  ["examples/showcase/ferry-terminal.arch", "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945"],

  ["examples/showcase/first-room.arch", "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945"],

  ["examples/showcase/garden-cottage.arch", "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945"],

  ["examples/showcase/garden-courtyard.arch", "060552d987c17bce475f654feaaf2cd9271a08ec96a0ee97a3c60694820f3994"],

  ["examples/showcase/health-centre.arch", "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945"],

  ["examples/showcase/kit-of-parts.arch", "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945"],

  ["examples/showcase/kit-of-parts.inline.arch", "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945"],

  ["examples/showcase/lib/bathrooms.arch", "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945"],

  ["examples/showcase/lib/furniture-sets.arch", "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945"],

  ["examples/showcase/lib/kitchens.arch", "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945"],

  ["examples/showcase/library-pavilion.arch", "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945"],

  ["examples/showcase/renovation.arch", "18ee78d85a0f244b7fedce4448aeaf9aa539a1ab9a30fdb1a23c1c5f41001396"], // RM9.949 (was cdf4cd6f)

  ["examples/showcase/riverside-house.arch", "285a9a24671a1283525388ffd4c04da72483a70348d0f11e4d24638592db8fd3"], // RM9.949 (was 92629fd1)

  ["examples/showcase/row-houses.arch", "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945"],

  ["examples/showcase/studio-office.arch", "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945"],

  ["examples/studio.arch", "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945"],

  ["examples/terrace-row.arch", "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945"],

  ["examples/themed.arch", "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945"],

  ["examples/tiny-house.arch", "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945"],

  ["examples/townhouse.arch", "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945"],

  ["examples/transit-hall.arch", "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945"],

  ["examples/turning-stair.arch", "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945"],

  ["examples/two-bed.arch", "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945"],

  ["examples/two-storey.arch", "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945"],
];

describe("reroll() byte-identity law over examples/ (AF25)", () => {
  it("every example offers what it did before the budget, and none runs out", () => {
    const runs = new Map<string, RerollRun>();
    const files = rerollLawFiles();
    const rows = files.map((f): [string, string] => [
      f,
      rerollDigest((source, opts) => {
        const run = rerollWithin(source, opts, MAX_REROLL_PROOF_STEPS);
        runs.set(f, run);
        return run.suggestions;
      }, f),
    ]);
    expect(rows).toEqual(PINNED);
    expect(files.filter((f) => !runs.get(f)!.complete)).toEqual([]);
    // The margin: the costliest example spent 25,847,019 of the 40,000,000 when measured (24,101,004
    // before its evaluation and analysis steps were charged 5 and 14 a step).
    const costliest = Math.max(...[...runs.values()].map((r) => r.steps));
    expect(costliest).toBeLessThan(MAX_REROLL_PROOF_STEPS);
  }, 120_000);
});

// Three runs of three (walls, rooms, doors), each offered as one loop.
const ROW = `plan "Row" {
  units mm
  grid 50
  north up
  wall exterior thickness 200 { (0,0) (4000,0) (4000,5000) (0,5000) close }
  wall exterior thickness 200 { (4000,0) (8000,0) (8000,5000) (4000,5000) close }
  wall exterior thickness 200 { (8000,0) (12000,0) (12000,5000) (8000,5000) close }
  room at (0,0) size 4000x5000 label "Studio"
  room at (4000,0) size 4000x5000 label "Studio"
  room at (8000,0) size 4000x5000 label "Studio"
  door at (2000,5000) width 900 wall exterior hinge left
  door at (6000,5000) width 900 wall exterior hinge left
  door at (10000,5000) width 900 wall exterior hinge left
}
`;

describe("reroll()'s budget is charged before the work", () => {
  it("the budget is eight evaluator budgets", () => {
    expect(MAX_REROLL_PROOF_STEPS).toBe(8 * MAX_EVAL_STEPS);
  });

  it("reroll() is rerollChecked()'s suggestions; a plan under the budget is complete", () => {
    const checked = rerollChecked(ROW);
    expect(checked.complete).toBe(true);
    expect(checked.suggestions).toHaveLength(3);
    expect(reroll(ROW)).toEqual(checked.suggestions);
  });

  it("one step short of a run's cost leaves its last proof untried and says so", () => {
    const whole = rerollWithin(ROW, {}, Infinity);
    expect(whole.proofs).toBe(3);
    expect(rerollWithin(ROW, {}, whole.steps)).toEqual(whole);
    const short = rerollWithin(ROW, {}, whole.steps - 1);
    // Charged before: the third proof does not run and then overspend; it is never started.
    expect(short.proofs).toBe(2);
    expect(short.complete).toBe(false);
    expect(short.suggestions).toEqual(whole.suggestions.slice(0, 2));
    expect(short.steps).toBeLessThan(whole.steps);
  });

  it("detection is charged too: a run its comment refuses, again at every start, runs out", () => {
    const rooms = Array.from({ length: 200 }, (_, i) => `  room at (${i * 1000},0) size 900x900`);
    const src = `plan "Q" {\n  units mm\n${rooms.join("\n")} # trailing\n}\n`;
    const whole = rerollWithin(src, {}, Infinity);
    expect(whole).toMatchObject({ suggestions: [], complete: true, proofs: 0 });
    expect(whole.steps).toBeGreaterThan(0);
    expect(rerollWithin(src, {}, whole.steps - 1)).toMatchObject({ suggestions: [], complete: false, proofs: 0 });
  });

  it("a plan with an error offers nothing and is complete, without throwing", () => {
    const bad = `plan "x" { room at (0,0) size 1x }`;
    const errors = compile(bad, { noCache: true }).diagnostics.filter((d) => d.severity === "error");
    expect(errors.length).toBeGreaterThan(0);
    // The errors of the one compile it made, as `compile()` reports them, so a caller need not compile again.
    expect(rerollChecked(bad)).toEqual({ suggestions: [], complete: true, diagnostics: errors });
    expect(rerollChecked(ROW)).not.toHaveProperty("diagnostics");
  });

  it("a 64 KiB plan of three-window runs stops after at most two proofs", () => {
    const lines: string[] = [];
    let len = 0;
    for (let k = 0; len < 64 * 1024; k++) {
      const row = Math.floor(k / 8);
      const x0 = (k % 8) * 4000;
      const y = row * 2000;
      const g: string[] = [];
      if (k % 8 === 0) g.push(`  wall id=w${row} exterior thickness 200 { (0,${y}) (32000,${y}) }`);
      for (let i = 0; i < 3; i++) g.push(`  window at (${x0 + 500 + i * 1000},${y}) width 600 wall w${row}`);
      g.push(`  window id=s${k} at (${x0 + 3500},${y}) width 600 wall w${row}`);
      for (const l of g) len += l.length + 1;
      lines.push(...g);
    }
    const src = `plan "Windows" {\n  units mm\n${lines.join("\n")}\n}\n`;
    expect(src.length).toBeGreaterThanOrEqual(64 * 1024);
    expect(compile(src, { noCache: true }).errors).toEqual([]);
    const run = rerollWithin(src, {}, MAX_REROLL_PROOF_STEPS);
    // Measured: one proof, 27,207,976 steps; unbounded it proves every run (88 at 16 KiB).
    expect(run.complete).toBe(false);
    expect(run.proofs).toBeGreaterThanOrEqual(1);
    expect(run.proofs).toBeLessThanOrEqual(2);
    expect(run.steps).toBeLessThanOrEqual(MAX_REROLL_PROOF_STEPS);
  }, 120_000);
});

describe("parse() and formatChecked() are public (AF25)", () => {
  it("parse() returns a tree of its own, equal to the one compile() parses", () => {
    const src = `plan "x" {\n  units mm\n  room at (0,0) size 3000x3000\n}\n`;
    const a = parse(src);
    const b = parse(src);
    expect(a.diagnostics).toEqual([]);
    expect(a.plan).not.toBe(b.plan);
    const compiled = compile(src);
    expect(a.plan).not.toBe(compiled.ast);
    expect(JSON.stringify(a.plan)).toBe(JSON.stringify(compiled.ast));
    // Changing the returned tree changes nothing the compiler holds.
    a.plan!.body.length = 0;
    expect(compile(src).svg).toBe(compiled.svg);
    expect(parse(src).plan!.body).toHaveLength(1);
  });

  it("errors in the source come back as diagnostics, never thrown", () => {
    const bad = `plan "x" { room at (0,0) size 1x }`;
    expect(() => parse(bad)).not.toThrow();
    expect(parse(bad).diagnostics.some((d) => d.severity === "error")).toBe(true);
    const f = formatChecked(bad);
    expect(f).toMatchObject({ formatted: bad, parsed: false });
    expect(f.diagnostics.map((d) => d.code)).toEqual(parse(bad).diagnostics.map((d) => d.code));
    expect(formatChecked(`plan "x" {   units mm }`)).toEqual({
      formatted: `plan "x" {\n  units mm\n}\n`,
      parsed: true,
      diagnostics: [],
    });
  });
});
