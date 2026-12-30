/**
 * `datum level <n>` and `site { … ground <mm> }` (borrow plan BW11, issue #1106): the byte-identity law.
 *
 * A plan that writes neither form renders, describes and lints exactly as before the forms existed,
 * with the same `compile().diagnostics` (both forms are read by the parser, and `datum` is a word
 * that could have changed how a statement starts). The digests below are the whole agent-facing
 * payload ({@link allStoreysDigestWithDiagnostics}: every storey's SVG, `describe()` and `lint()`,
 * plus `compile().diagnostics`), **measured against `src/` at `ff7b369a`** (the BW13 head this branch
 * starts from), that tree extracted by `git archive` and handed to this suite's own digest body
 * (`test/helpers/byte-identity-digest.ts`) and rows (`test/tables/datum-ground-plans.ts`), never a
 * rebuilt working tree. The rows are every plan of `examples/` and `test/fixtures/`, gerontec's
 * `test/stair-facts-fixtures/haus_winders.arch` (three storeys with heights and a `slab`, the case
 * the forms are for), and {@link DATUM_GROUND_INLINE_ROWS}: the words `datum` and `ground` as the
 * names they have always been, and a `site` and storey heights with every other clause. None moved.
 * When measured, the rows for `examples/accessible.arch` and `test/fixtures/zones-levels.arch` equalled
 * the ones `wall-status-byte-identity.test.ts` held. Both laws read one row now
 * (`test/corpus-digests/whole.ts`), so that is history, not a check.
 *
 * The sweep was proved able to fail before it was trusted: with `describe()` planted to report a
 * `ground` of 0 on every plan (which opens the `heights` block), 57 of the 59 rows went red. The
 * other two, `examples/imports.arch` and `examples/museum-wings.arch`, `import` a module, which this
 * digest body compiles without a world, so they stop at the resolve error and describe nothing.
 *
 * Why the rows hold: `datum` is a statement only when `level` and a number follow it, and `ground`
 * only as a field inside `site { … }`; a storey's elevation is reported from the datum only when a
 * `datum` is written (`datumElevationOf`, a side table the resolved storeys never carry), and the
 * `heights` block opens on a `datum` or a `ground` only when one is written. Nothing is evaluated,
 * so no step is charged.
 *
 * A digest here moving is a finding to explain before it is a diff to re-measure.
 */

// Room labels now use net area. Restoring the previous stamps and sheet note recovers the preceding drawing pins.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe as suite, expect, it } from "vitest";
import { compile, describe as describePlan, lint } from "../src/index.js";
import { parse } from "../src/parser.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { type CompilerApi, allStoreysDigestWithDiagnostics } from "./helpers/byte-identity-digest.js";
import { DATUM_GROUND_INLINE_ROWS } from "./tables/datum-ground-plans.js";
import { WHOLE } from "./corpus-digests/whole.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const API: CompilerApi = { compile, describe: describePlan, lint };

/** The source of a row: a file under the root, or an inline table row. */
const sourceOf = (row: string): string =>
  row.startsWith("inline:")
    ? DATUM_GROUND_INLINE_ROWS.find((r) => r.name === row)!.src
    : readFileSync(join(ROOT, row), "utf8");

/** Does a source write either form? Read off the parse. */
const writesAForm = (src: string): boolean => {
  const plan = parse(src, BUILTIN_REGISTRY).plan;
  return plan?.datum !== undefined || plan?.site?.ground !== undefined;
};

/** Measured at `ff7b369a` (see the header). */
const BASELINE: [string, string][] = WHOLE.rows([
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
  ["examples/imports.arch", WHOLE.of("examples/imports.arch (no world)")],
  "examples/knob-flat.arch",
  "examples/laneway-house.arch",
  "examples/library.arch",
  "examples/materials.arch",
  "examples/museum-wing.arch",
  ["examples/museum-wings.arch", WHOLE.of("examples/museum-wings.arch (no world)")],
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
  "test/fixtures/axes-grid.arch",
  "test/fixtures/chain30.arch",
  "test/fixtures/dense-bays.arch",
  "test/fixtures/dense-office.arch",
  "test/fixtures/diff-a.arch",
  "test/fixtures/diff-b.arch",
  "test/fixtures/diff-circ-a.arch",
  "test/fixtures/diff-circ-b.arch",
  "test/fixtures/lock-before.arch",
  "test/fixtures/lock-partition-moved.arch",
  "test/fixtures/lock-window-moved.arch",
  "test/fixtures/off-path-bypass.arch",
  "test/fixtures/schedule-sheet.arch",
  "test/fixtures/star30.arch",
  "test/fixtures/storeys-eaves-overflow.arch",
  "test/fixtures/zones-levels.arch",
  "test/fixtures/zones-wings.arch",
  "test/stair-facts-fixtures/haus_winders.arch",
  "inline:datum-ground-words-as-names",
  "inline:datum-words-in-storeys",
  "inline:site-and-heights-without-the-forms",
]);

suite("`datum` and `ground` — the byte-identity law", () => {
  it.each(BASELINE)(
    "%s: the payload is the one measured before the forms existed",
    (row, digest) => {
      const src = sourceOf(row);
      expect(writesAForm(src)).toBe(false);
      expect(allStoreysDigestWithDiagnostics(API, src)).toBe(digest);
    },
    30_000,
  );

  it("every inline row has a digest", () => {
    const rows = new Set(BASELINE.map(([row]) => row));
    expect(DATUM_GROUND_INLINE_ROWS.map((r) => r.name).filter((row) => !rows.has(row))).toEqual([]);
  });
});
