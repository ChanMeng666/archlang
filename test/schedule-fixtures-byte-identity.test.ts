/**
 * RM4.2. No shipped example opts in. Reuse the measured pre-feature SHA-256 for every page,
 * compile diagnostics, describe and lint, with each example's own import root.
 */
import { expect, it } from "vitest";
import { compile, describe, lint, type SceneSummary } from "../src/index.js";
import { makeNodeWorld } from "../src/cli/io.js";
import { WHOLE } from "./corpus-digests/whole.js";
import { allStoreysDigestWithDiagnostics } from "./helpers/byte-identity-digest.js";
import { legendLawRows } from "./helpers/legend-all-law.js";
import { ROOT } from "./helpers/rectilinear-rooms-law.js";

const examples = legendLawRows(ROOT);

// In equal-length twins with the table added, only these sheets overflow. Pin the
// precise change, including whether the building still fits. No scale may move.
const scaleOverflow = new Set([
  "examples/clinic.arch",
  "examples/furnished-flat.arch",
  "examples/showcase/cafe-bakery.arch",
  "examples/showcase/city-apartment.arch",
  "examples/showcase/courtyard-home.arch",
  "examples/showcase/drafting-sheets.arch",
  "examples/showcase/drafting-sheets.blueprint.arch",
  "examples/showcase/drafting-sheets.dark.arch",
  "examples/showcase/drafting-sheets.materials.arch",
  "examples/showcase/drafting-sheets.mono.arch",
  "examples/showcase/drafting-sheets.presentation.arch",
  "examples/showcase/drafting-sheets.rendered.arch",
  "examples/showcase/drafting-sheets.theme-from.arch",
  "examples/showcase/drafting-sheets.theme-override.arch",
  "examples/showcase/health-centre.arch",
  "examples/showcase/kit-of-parts.arch",
  "examples/showcase/kit-of-parts.inline.arch",
]);
const drawingOverflow = new Set([
  "examples/showcase/ferry-terminal.arch",
  "examples/showcase/garden-cottage.arch",
  "examples/showcase/riverside-house.arch",
]);

it("covers the shipped examples and imported plans", () => {
  expect(examples.length).toBeGreaterThan(60);
  for (const name of [...scaleOverflow, ...drawingOverflow]) expect(examples.map((e) => e.name)).toContain(name);
});

for (const { name, src, dir } of examples) {
  it(`keeps every byte of ${name} without schedule fixtures`, () => {
    expect(src).not.toContain("schedule fixtures");
    const opts = { world: makeNodeWorld(dir) };
    expect(allStoreysDigestWithDiagnostics({ compile, describe, lint }, src, opts)).toBe(WHOLE.of(name));
  }, 30_000);

  it(`adds only fixture rows and the expected sheet fit to ${name}`, () => {
    const opts = { world: makeNodeWorld(dir) };
    const end = src.lastIndexOf("}");
    const twin = (line: string) => `${src.slice(0, end)}\n  ${line}\n${src.slice(end)}`;
    const word = "schedule fixtures";
    const on = twin(word);
    const off = twin(" ".repeat(word.length));
    const compiled = compile(on, opts);
    const original = compile(off, opts);
    expect(compiled.errors).toEqual([]);
    expect(original.errors).toEqual([]);
    expect(lint(on, opts)).toEqual(lint(off, opts));

    const scale = scaleOverflow.has(name);
    const overflow = scale || drawingOverflow.has(name);
    const code = scale ? "W_SCALE_OVERFLOW" : "W_DRAWING_OVERFLOW";
    const warning = overflow ? compiled.diagnostics.find((d) => d.code === code) : undefined;
    if (overflow) expect(warning).toBeDefined();
    expect(compiled.diagnostics.filter((d) => d !== warning)).toEqual(original.diagnostics);

    const withTable = describe(on, opts);
    const without = describe(off, opts);
    expect(withTable.diagnostics).toEqual(compiled.diagnostics);
    expect(without.diagnostics).toEqual(original.diagnostics);

    // Compare every field except the new rows. Derive the expected fit from the
    // original sheet, including its scale, and the measured list above.
    const checkPage = (page: Pick<SceneSummary, "schedule_fixtures" | "sheet">, base: typeof page) => {
      const { schedule_fixtures, ...rest } = page;
      expect(schedule_fixtures).toBeDefined();
      expect(base.schedule_fixtures).toBeUndefined();
      if (overflow) expect(base.sheet?.fits).toBe(true);
      expect(rest).toEqual(overflow ? { ...base, sheet: { ...base.sheet, fits: !scale, drawing_fits: false } } : base);
    };
    const { levels, diagnostics: _on, ...page } = withTable;
    const { levels: originals, diagnostics: _off, ...base } = without;
    checkPage(page, base);
    expect(levels?.length).toBe(originals?.length);
    levels?.forEach((level, i) => {
      checkPage(level, originals![i]!);
    });
  }, 30_000);
}
