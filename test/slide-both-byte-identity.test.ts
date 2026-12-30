/**
 * `slide both` (card RM9.144, design `docs/plans/product-roadmap/design/two-leaf-sliding-door.md`):
 * the byte-identity law. Every plan directly in `examples/` and `test/fixtures/`, and the plans in their
 * subfolders that write `slide`, render, describe and lint exactly as before the word existed.
 *
 * The digests are {@link allStoreysDigestWithDiagnostics} (every storey's SVG, `describe()` and
 * `lint()`, plus `compile().diagnostics`), measured against `src/` at `5ec30eb7a` (`main` without the
 * word) with that tree extracted by `git archive` and this suite's own digest body
 * (`test/helpers/byte-identity-digest.ts`) run against it, and measured again against `main`'s
 * `src/` at `b223a5b8d`: all 55 digests identical. The subfolder rows were measured the same way at
 * `main` `1e80c1e6b`, which also gives the same 55. The new arms are
 * reachable only from the word `both`. A digest here moving is a finding to explain before it is a diff to re-measure.
 */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe as suite, expect, it } from "vitest";
import { compile, describe as describePlan, lint } from "../src/index.js";
import { type CompilerApi, allStoreysDigestWithDiagnostics } from "./helpers/byte-identity-digest.js";
import { WHOLE } from "./corpus-digests/whole.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const API: CompilerApi = { compile, describe: describePlan, lint };

/** Measured at `5ec30eb7a`, the same at `b223a5b8d` (see the header). */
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
  // Subfolder plans that write `slide`, measured at `1e80c1e6b`.
  "examples/showcase/garden-cottage.arch",
  "examples/showcase/garden-courtyard.arch",
  "examples/showcase/health-centre.arch",
  "test/fixtures/window-kinds/window-kinds.arch",
]);

suite("`slide both` — the byte-identity law", () => {
  it.each(BASELINE)(
    "%s: the payload is the one measured before the word existed",
    (path, digest) => {
      const src = readFileSync(join(ROOT, path), "utf8");
      expect(/\bslide\s+both\b/.test(src)).toBe(false);
      expect(allStoreysDigestWithDiagnostics(API, src)).toBe(digest);
    },
    30_000,
  );
});
