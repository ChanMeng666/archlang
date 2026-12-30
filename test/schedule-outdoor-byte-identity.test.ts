/**
 * `schedule outdoor` (card RM9.80, ruling RM-D191) is opt-in. Every pin below was measured with
 * allStoreysDigestWithDiagnostics (every page's SVG, `compile().diagnostics`, `describe()`, `lint()`)
 * against `main` at 879997dc9, before the form existed, with imports rooted at each example; the
 * measurement reproduced the `test/opening-size-tags-byte-identity.test.ts` pins row for row. No shipped
 * example writes `schedule outdoor`, so none of them may move.
 *
 * The second law writes `schedule outdoor` into each example and compares it with an equal-length twin
 * that writes spaces: `lint()` and `compile().diagnostics` minus the sheet-fit warnings stay equal, and
 * `describe()` only gains `schedule_outdoor` and `schedule_outdoor_totals` (on the summary and each
 * level) and, on paper, a sheet-fit verdict (SR-D10: the table's rows count toward the sheet)
 * on exactly the examples `FIT_MOVES` names. Rooms, the room schedule and `totals` stay put.
 */
import { expect, it } from "vitest";
import { compile, describe, lint } from "../src/index.js";
import { makeNodeWorld } from "../src/cli/io.js";
import { allStoreysDigestWithDiagnostics } from "./helpers/byte-identity-digest.js";
import { legendLawRows } from "./helpers/legend-all-law.js";
import { ROOT } from "./helpers/rectilinear-rooms-law.js";
import { WHOLE } from "./corpus-digests/whole.js";

const pins = WHOLE.rows([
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
  "examples/lib/doors.arch",
  "examples/lib/fixtures.arch",
  "examples/lib/furniture.arch",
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
  "examples/showcase/ferry-terminal.arch",
  "examples/showcase/first-room.arch",
  "examples/showcase/garden-cottage.arch",
  "examples/showcase/garden-courtyard.arch",
  "examples/showcase/health-centre.arch",
  "examples/showcase/kit-of-parts.arch",
  "examples/showcase/kit-of-parts.inline.arch",
  "examples/showcase/lib/bathrooms.arch",
  "examples/showcase/lib/furniture-sets.arch",
  "examples/showcase/lib/kitchens.arch",
  "examples/showcase/library-pavilion.arch",
  "examples/showcase/renovation.arch",
  "examples/showcase/riverside-house.arch",
  "examples/showcase/row-houses.arch",
  "examples/showcase/studio-office.arch",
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
]);

/** The sheet-fit warnings: the only diagnostics a drawn table may add (SR-D10). */
const FIT_CODES = new Set(["W_DRAWING_OVERFLOW", "W_SCALE_OVERFLOW"]);

type Json = Record<string, unknown>;

/** A summary with the outdoor table and the sheet-fit verdicts taken out, level by level. */
function withoutTable(summary: unknown): unknown {
  const s = { ...(summary as Json) };
  delete s.schedule_outdoor;
  delete s.schedule_outdoor_totals;
  const sheet = s.sheet as Json | undefined;
  if (sheet) {
    const { fits: _fits, drawing_fits: _drawn, ...rest } = sheet;
    // An auto-fitted scale may step to make room for the table; an authored one never moves.
    s.sheet = rest.scale_auto === true ? { ...rest, scale_denominator: "auto" } : rest;
  }
  if (Array.isArray(s.diagnostics))
    s.diagnostics = (s.diagnostics as Json[]).filter((d) => !FIT_CODES.has(String(d.code)));
  if (Array.isArray(s.levels)) s.levels = (s.levels as unknown[]).map(withoutTable);
  return s;
}

/**
 * The examples whose sheet fit moves when the table is added: every one of them, exactly. A plan that
 * newly loses (or gains) its fit fails here, so the SR-D10 exception never widens unseen. Measured on
 * this branch: A3 portrait at 1:100 has no room left for garden-cottage's twenty named surfaces.
 *
 * RM9.100 (SR-D10): the sheet fit counts the margin-table row's WIDTH. The drafting-sheets plans and
 * their eight theme twins (A3 portrait, 1:100) already draw rooms, openings and a legend; the
 * OUTDOOR SCHEDULE beside them makes the row 288.5 mm across against the 277 mm the paper holds
 * beside the left margin, and the page comes out 308.5 mm wide against A3's 297 on main and here
 * alike. Main reported `fits: true` with no warning; this reports `W_SCALE_OVERFLOW`.
 */
const FIT_MOVES = new Set([
  "examples/showcase/garden-cottage.arch",
  "examples/showcase/drafting-sheets.arch",
  "examples/showcase/drafting-sheets.blueprint.arch",
  "examples/showcase/drafting-sheets.dark.arch",
  "examples/showcase/drafting-sheets.materials.arch",
  "examples/showcase/drafting-sheets.mono.arch",
  "examples/showcase/drafting-sheets.presentation.arch",
  "examples/showcase/drafting-sheets.rendered.arch",
  "examples/showcase/drafting-sheets.theme-from.arch",
  "examples/showcase/drafting-sheets.theme-override.arch",
]);

/** Every sheet-fit verdict a plan carries: each summary's `fits`, `drawing_fits` and auto scale, and
 *  the fit warnings `compile()` raises. */
function fitVerdicts(summary: unknown, diagnostics: readonly { code?: string; message: string }[]): unknown {
  const sheetOf = (s: Json): unknown => {
    const sheet = s.sheet as Json | undefined;
    return [
      sheet && [sheet.fits, sheet.drawing_fits, sheet.scale_auto === true ? sheet.scale_denominator : null],
      Array.isArray(s.levels) ? (s.levels as Json[]).map(sheetOf) : null,
    ];
  };
  return [
    sheetOf(summary as Json),
    diagnostics.filter((d) => FIT_CODES.has(d.code ?? "")).map((d) => [d.code, d.message]),
  ];
}

const rows = legendLawRows(ROOT);
it("pins every shipped example, including the showcase and imported plans", () => {
  expect(rows.map((row) => row.name)).toEqual(pins.map(([name]) => name));
  for (const name of FIT_MOVES) expect(pins.map(([n]) => n as string)).toContain(name);
});

for (const [i, [name, digest]] of pins.entries()) {
  const { src, dir } = rows[i]!;
  const opts = { world: makeNodeWorld(dir) };
  it(`preserves every page, summary and diagnostic of ${name} without schedule outdoor`, () => {
    expect(allStoreysDigestWithDiagnostics({ compile, describe, lint }, src, opts)).toBe(digest);
  }, 30_000);

  it(`adds only the outdoor rows and totals (and a sheet-fit verdict) to ${name} with schedule outdoor`, () => {
    // Written at the root, so every example takes it. Equal-length twins keep every span comparable.
    const end = src.lastIndexOf("}");
    const twin = (line: string) => `${src.slice(0, end)}\n  ${line}\n${src.slice(end)}`;
    const word = "schedule outdoor";
    const on = twin(word);
    const off = twin(" ".repeat(word.length));
    const compiled = compile(on, opts);
    expect(compiled.errors).toEqual([]);
    const fitFree = (plan: string) => compile(plan, opts).diagnostics.filter((d) => !FIT_CODES.has(d.code ?? ""));
    expect(fitFree(on)).toEqual(fitFree(off));
    expect(lint(on, opts)).toEqual(lint(off, opts));
    const withRows = describe(on, opts);
    expect(withRows.schedule_outdoor).toBeDefined();
    expect(describe(off, opts).schedule_outdoor).toBeUndefined();
    const without = describe(off, opts);
    for (const page of [withRows, ...(withRows.levels ?? [])]) {
      const cents = page.schedule_outdoor!.reduce((sum, row) => sum + Math.round(row.area_m2 * 100), 0);
      expect(page.schedule_outdoor_totals?.total_m2).toBe(cents / 100);
    }
    for (const page of [without, ...(without.levels ?? [])]) expect(page).not.toHaveProperty("schedule_outdoor_totals");
    expect(withoutTable(withRows)).toEqual(withoutTable(without));
    const moved =
      JSON.stringify(fitVerdicts(withRows, compiled.diagnostics)) !==
      JSON.stringify(fitVerdicts(without, compile(off, opts).diagnostics));
    expect(moved, `the sheet fit of ${name} ${moved ? "moved" : "stayed"} with the table`).toBe(FIT_MOVES.has(name));
  }, 30_000);
}
