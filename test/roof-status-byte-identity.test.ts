/**
 * `status existing|demolish|new` on `roof` and `roof_window`: the byte-identity law.
 * The plans listed from `examples/`, `test/fixtures/` and `test/fixtures/roof-planes/`, and two inline plans
 * with roof windows, write no status on a roof or roof window, and each renders, describes and lints exactly as before the clause existed.
 *
 * The digests are {@link allStoreysDigestWithDiagnostics} (every storey's SVG, `describe()` and
 * `lint()`, plus `compile().diagnostics`), measured against `src/` at `92b416c47` (`main`, which this
 * branch is based on) with that tree extracted by `git archive` and this suite's own digest body
 * (`test/helpers/byte-identity-digest.ts`) run against it: all 57 digests identical with the branch. The 58th,
 * `measured-living-room`, and the two inline plans were measured the same way at `c53a24b53`.
 * RM9.276 re-pinned one inline plan, `refused: under two roofs, under none`: only the sentence of its
 * `E_ROOF_WINDOW_HOST` changed, and the old sentence put back gives the old digest.
 * A digest here moving is a finding to explain before it is a diff to re-measure.
 */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe as suite, expect, it } from "vitest";
import { compile, describe as describePlan, lint } from "../src/index.js";
import { type CompilerApi, allStoreysDigestWithDiagnostics, sha256 } from "./helpers/byte-identity-digest.js";
import { headroomLawRows } from "./helpers/headroom-law.js";
import { WHOLE } from "./corpus-digests/whole.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const API: CompilerApi = { compile, describe: describePlan, lint };

/** Measured at `92b416c47` (see the header). */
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
  "test/fixtures/roof-planes/entry-canopy.arch",
  "test/fixtures/roof-planes/gable-room.arch",
  "test/fixtures/roof-planes/measured-living-room.arch",
]);

/** Two roofs and roof windows: no file of the corpus writes one. A refused window empties `describe()`, so it is a plan of its own. */
const windowsPlan = (windows: string) => `plan "Windows" {
  units mm
  height 2600
  wall exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }
  room id=attic at (100,100) size 7800x4800 label "Attic" uses bedroom
  roof polygon (-600,-600) (8600,-600) (8600,5600) (-600,5600) ridge x pitch 30
  roof polygon (6000,-600) (12000,-600) (12000,5600) (6000,5600) rise up pitch 12
${windows}
}
`;
/** Measured at `c53a24b53`, as the header says. */
const WINDOWS: [string, string, string][] = [
  [
    "hosted by point and by name",
    "b1e5d5fe5fe3ce4cc71164b1820fac15128b1123a716df1810a5c8253ae5e724", // RM9.528: what lights a room, stair arrivals and slides that fit (was a56a6975).
    "  roof_window at (2000,1200) width 780 length 1180\n  roof_window at (10000,1200) width 680 length 980 roof roof_2",
  ],
  [
    "refused: under two roofs, under none",
    "e590a93a44715fd82f1395481e4c011bcce4773cb43686e291ce3cbafa344dea",
    "  roof_window at (7000,1200) width 680 length 980\n  roof_window at (2000,9000) width 680 length 980",
  ],
];

suite("roof status and overhang edges — shared byte-identity laws", () => {
  it.each(BASELINE)(
    "%s: the payload is the one measured before the clause existed",
    (path, digest) => {
      const src = readFileSync(join(ROOT, path), "utf8");
      expect(/^\s*roof(_window)?\b[^\n]*\bstatus\b/m.test(src)).toBe(false);
      // The same files measured again on main (14329cee6) before overhang took edges.
      expect(/^\s*roof\s+overhang\b[^\n]*\bedges\b/m.test(src)).toBe(false);
      // RM9.202a shares these pre-list pins over every storey, including compile diagnostics.
      expect(/^\s*roof\s+overhang\b[^\n]*\bwall\s*\(/m.test(src)).toBe(false);
      expect(allStoreysDigestWithDiagnostics(API, src)).toBe(digest);
    },
    30_000,
  );

  it.each(WINDOWS)("roof windows %s: as before the clause existed", (_name, digest, windows) => {
    expect(allStoreysDigestWithDiagnostics(API, windowsPlan(windows))).toBe(digest);
  });
});

// The attic plans exercise both opt-in facts too, absent from the default payload above.
// Measured on main 14329cee6 before the first source edit, with the same JSON and digest.
const ATTICS: [string, string][] = [
  ["inline:attic-before", "d83e4a6656667210fb0715ac8dfd8babbd71c2c87a12ea0314f897c0361a26c6"],
  ["inline:attic-flat-2000", "d3ed8db147afc49b107d316910cfcb6add5deb75919b72fd6b9a8b888a7e45ea"],
  ["inline:attic-partition-void", "f47fd5e64a9ae7de79ff6343ac2766420a5ae381478a8c040ae4510d9da70d31"],
  ["inline:attic-partly-covered", "31632e8f6db6a606abbaa2cc88f0994c22d2194b14657ecbf9960b293116a5b8"],
];
const sources = new Map(headroomLawRows(ROOT).map((r) => [r.name, r.src]));
it.each(ATTICS)("%s: rectangular headroom and WoFlV before overhang edges", (name, digest) => {
  const src = sources.get(name)!;
  expect(src).toContain("roof overhang");
  expect(src).not.toContain(" edges ");
  expect(sha256(JSON.stringify(describePlan(src, { facts: ["headroom", "woflv"] })))).toBe(digest);
});
