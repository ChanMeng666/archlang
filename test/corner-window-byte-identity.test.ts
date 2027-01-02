/**
 * The corner window and the position on an open boundary (issue #401): the byte-identity law.
 *
 * A plan that writes neither form resolves, draws, describes and lints exactly as before, down to
 * its Scene and the steps its resolution spends, in the accessibility profile and on the circulation
 * overlay too. Each digest is {@link stairLawDigest}, the widest law body the repository has
 * (`test/helpers/block-stair-law.ts`), **measured against `src/` at `129b7dda`** (`main` before the forms),
 * that tree extracted by `git archive`, the body and the rows imported from this branch and handed
 * that tree's compiler. The rows are every plan the block-stair law pins, then
 * {@link CORNER_INLINE_ROWS}: the near misses on each path the forms fork from.
 *
 * In this table the digest comes first, for the reason the block-stair law's does: a row keyed by a
 * path holding `access` is the shape the secret scanner reads as a credential.
 *
 * Why the rows hold: the form's path is reached only from its word. `_corner` is present on a window
 * only when `at corner` placed it, so `settle` returns at once and charges nothing, `render` builds
 * a plain window from the same expressions in the same order, and the lint's one filter passes every
 * junction. The one sanctioned move is the parse error itself: `corner <dotted name>` in the position
 * slot, and `at` after an `open` clause, were each an `E_PARSE` with other words, and no row writes
 * either.
 *
 * `test/fixtures/corner-window/corner-window.arch` writes the form. It stands in a folder of its own
 * because the corpus tables read `test/fixtures` flat and each pins a plan that does not use it, and
 * the premise test below holds it to the form.
 *
 * A digest moving is a finding to explain before it is a diff to re-measure.
 *
 * Re-measured for CO.1 (RM-D56): `against` with no `size` now reports a footprint the `grid`
 * snapped (`W_GRID_SNAPPED`, "catalogued size"). Two kinds of row moved, each proven before it was
 * re-taken by a scratch script that runs this suite's own digest body (the PR states the method and
 * its output). A plan that relies on the snap (`test/walls-from-rooms/two-bed.arch` and its table
 * twin) moved by the added entries only: its source as `main` has it, through this branch's
 * compiler, with exactly those entries removed from `compile().diagnostics` and
 * `describe().diagnostics` and the 64 steps (`DIAGNOSTIC_STEPS`) each one charged taken back,
 * reproduces the old digest; SVG and `lint()` did not move. The examples that relied on it now write
 * the snapped size out (RM-D56 condition 3: warning-free, the drawing unchanged); their rows moved by
 * the inserted bytes alone: with every span mapped back across the inserted `size` clauses
 * and the step count `main` measured put back (a written size costs 2 steps), the old digest returns.
 *
 * Re-measured for AL1 (the north arrow keeps off the dimension and axis bands): 26 digests, of the
 * 26 plans here whose arrow moved off a band. On each moved page exactly one SVG line moved, the
 * arrow's `<g>`, and where the body hashes the Scene, the added `chrome.north` with it; `describe()`,
 * `lint()`, the diagnostics and the steps did not move. Put `main`'s SVG back (`a9db286e`) and drop
 * `chrome.north`, and this body reproduces every old digest; the new ones are this body on the branch.
 *
 * re-measured by AF7 (#977): only added related notes; strip==old proven (RM-D69; the check is the
 * `AF7_MAIN` test below, through `test/helpers/af7-notes.ts`).
 *
 * Re-measured for SR.15 (a wrapped room name keeps the spaces its break removed, each run in a
 * `<tspan font-size="0" xml:space="preserve">` between its lines): the rows of plans that draw a
 * wrapped name moved, SVG only. Strip those separators from the branch's SVG and this body
 * reproduces every old digest (`test/byte-identity-baseline.ts`, § SR.15); `describe()`, `lint()`,
 * the diagnostics and the steps did not move.
 */

// Room labels now use net area. Restoring the previous stamps and sheet note recovers the preceding drawing pins.
import { resolveAll } from "../src/resolve-full.js";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { af7StrippedApi } from "./helpers/af7-notes.js";
import { describe as suite, expect, it } from "vitest";
import { type ByteRow, expectByteRows } from "./helpers/byte-rows.js";
import { compile, describe, lint } from "../src/index.js";
import { makeNodeWorld } from "../src/cli/io.js";
import { clearResolveCache } from "../src/ir.js";
import { evaluationSteps } from "../src/ir/side-table-reads.js";
import { link } from "../src/import.js";
import { parse } from "../src/parser.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { NULL_WORLD, type World } from "../src/world.js";
import { type StairLawApi, stairLawDigest, stairLawRows } from "./helpers/block-stair-law.js";
import { CORNER, CORNER_FIXTURE, CORNER_INLINE_ROWS } from "./tables/corner-window-plans.js";
import { ROOT } from "./helpers/rectilinear-rooms-law.js";
import { STAIR, STAIR_WITHOUT_NOTES } from "./corpus-digests/stair.js";

const stepsOf = (src: string, world: World | undefined): number => {
  clearResolveCache();
  const { plan: ast } = parse(src, BUILTIN_REGISTRY);
  if (!ast) return 0;
  const w = world ?? NULL_WORLD;
  return evaluationSteps(resolveAll(link(ast, w, BUILTIN_REGISTRY).plan, BUILTIN_REGISTRY, w));
};

const API: StairLawApi = {
  compile,
  describe,
  lint,
  stepsOf,
  lintA11y: (src, world) => lint(src, { ...(world ? { world } : {}), profile: "accessibility-advisory" }),
  overlaySvgs(src, world) {
    const o = compile(src, { noCache: true, overlays: ["circulation"], ...(world ? { world } : {}) });
    return o.pages ? o.pages.map((p) => p.svg) : [o.svg];
  },
};

const ROWS = [...stairLawRows(ROOT), ...CORNER_INLINE_ROWS];
const worldOf = (dir: string | undefined): World | undefined => (dir ? makeNodeWorld(dir) : undefined);

/** Does a source write the form? Read off the parse, at any depth. */
const writesCorner = (src: string): boolean => {
  const { plan } = parse(src, BUILTIN_REGISTRY);
  return plan !== undefined && JSON.stringify(plan).includes('"kind":"corner"');
};

/** Measured at `129b7dda` (see the header): `[digest, row]`. */
const BASELINE: [string, string][] = STAIR.digestFirst([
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
  "test/walls-from-rooms/relational.arch",
  "test/walls-from-rooms/studio.arch",
  "test/walls-from-rooms/two-bed.arch",
  "test/walls-from-rooms/widen-after-authored.arch",
  "test/walls-from-rooms/widen.arch",
  "plans:studio-twin",
  "plans:two-bed-twin",
  "plans:widen-4000",
  "plans:widen-4500",
  "plans:courtyard",
  "plans:void-hole",
  "plans:instances",
  "plans:coexist",
  "plans:refused",
  "plans:open-plan",
  "plans:open-width",
  "plans:open-instances",
  "plans:clauses-refused",
  "inline:issue-hybrid",
  "inline:typed-walls",
  "inline:except-slanted",
  "inline:clauses",
  "inline:door-beside-excepted-L",
  "inline:door-positions",
  "inline:door-refusals",
  "test/defect-corpus/stair-safety/door-onto-flank.arch",
  "test/defect-corpus/stair-safety/door-onto-flank.clean.arch",
  "test/defect-corpus/stair-safety/foot-against-partition.arch",
  "test/defect-corpus/stair-safety/foot-against-partition.clean.arch",
  "test/defect-corpus/stair-safety/furniture-on-flight.arch",
  "test/defect-corpus/stair-safety/furniture-on-flight.clean.arch",
  "test/defect-corpus/stair-safety/furniture-on-landing.arch",
  "test/defect-corpus/stair-safety/furniture-on-landing.clean.arch",
  "test/defect-corpus/stair-safety/head-against-wall.arch",
  "test/defect-corpus/stair-safety/head-against-wall.clean.arch",
  "test/defect-corpus/stair-safety/next-flight.arch",
  "test/defect-corpus/stair-safety/next-flight.clean.arch",
  "test/defect-corpus/stair-safety/riser-too-high.arch",
  "test/defect-corpus/stair-safety/riser-too-high.clean.arch",
  "test/defect-corpus/stair-safety/shaft-footprint-mismatch.arch",
  "test/defect-corpus/stair-safety/shaft-footprint-mismatch.clean.arch",
  "test/defect-corpus/stair-safety/stair-too-steep.arch",
  "test/defect-corpus/stair-safety/stair-too-steep.clean.arch",
  "test/defect-corpus/stair-safety/swing-at-stair-foot.arch",
  "test/defect-corpus/stair-safety/swing-at-stair-foot.clean.arch",
  "test/defect-corpus/stair-safety/swing-over-stair.arch",
  "test/defect-corpus/stair-safety/swing-over-stair.clean.arch",
  "test/defect-corpus/stair-safety/void-at-stair-head.arch",
  "test/defect-corpus/stair-safety/void-at-stair-head.clean.arch",
  "inline:stair-words-as-names",
  "inline:stair-square-and-narrow",
  "inline:stair-placed",
  "inline:stair-arrival",
  "inline:stair-refusals",
  "inline:stair-parse-refusals",
  // RM9.516: a default sill is marked `sill_default` (was 7c23e2d9). net room stamps and basis note (was e1b33e45)
  ["inline:windows-on-edges", "47e8fc2e2140a167b880370c1a7780fe676d05b36604a9bee45a9378f5ca895a"],
  // net room stamps and basis note (was a5f01ce4)
  ["inline:windows-at-the-junction", "29bacc0f45341762859782d933593f8db52a8690a722098de5dd230b6fb8ab4b"],
  // net room stamps and basis note (was a02cac39)
  ["inline:windows-past-the-junction", "910c21276167b9b1faea6c3ab116dbcecf9cace165555360c888fe8605d893a4"],
  // net room stamps and basis note (was 6a9eab35)
  // RM9.1003 (was b54619c6): only W_PATH_TOO_NARROW under accessibility-advisory; it names the other rooms it holds.
  ["inline:the-word-corner", "b1da702183cb98aac208c1fed37641a0820918bf46dd6f5553418acea26c92a7"],
  // net room stamps and basis note (was 8ce0fb7c); CV-F1 (was a0ad5260): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  // RM9.718 (was df5e514e). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was e95b49de). W_HABITABLE_NO_WINDOW hint only.
  // RM9.1003 (was a0c0f425): only W_PATH_TOO_NARROW under accessibility-advisory; it is on the room nearest the entrance, not the first written.
  // RM9.923 F6: under `accessibility-advisory` `W_PATH_TOO_NARROW` (840 mm) is told of "Hall", not "Living". RM-D488: "Living"'s `detourRatio` 1.4 -> 1.39 (was e95b49de).
  ["inline:open-whole-and-narrow", "68d7eacb3da51fe880580e61b66bd4f03f6af79bc94950826e64d081b485d456"],
  // net room stamps and basis note (was 68aed91c); CV-F1 (was a039c78e): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  // RM9.718 (was f89f9460). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was a35826f7). W_HABITABLE_NO_WINDOW hint only.
  // RM9.1003 (was 957029ba): only W_PATH_TOO_NARROW under accessibility-advisory; it names the other rooms it holds.
  ["inline:opening-between", "7208c96fba84ee9c9e107f92603cea348f0da1dbc3cb98ded4cec3aa06a4bdb3"],
  // net room stamps and basis note (was 25438c61)
  ["inline:windows-through-a-frame", "3bc76d6037b09b42dd3e922ec5da6b682620f5b04375720e89f3ecb29330e0dc"],
]);

/** AF7 (RM-D69): `main`'s digest of each row AF7 re-measured. The law's own digest body, with AF7's
 *  related notes taken out of `compile().diagnostics` and `describe()`, gives it back. */
const AF7_MAIN: [string, string][] = [["plans:refused", STAIR_WITHOUT_NOTES.of("plans:refused")]];

suite("the corner window: the byte-identity law", () => {
  it("the table pins every row, and no row reaches the form", () => {
    expect(BASELINE.map((b) => b[1])).toEqual(ROWS.map((r) => r.name));
    expect(ROWS.filter((r) => writesCorner(r.src)).map((r) => r.name)).toEqual([]);
  });

  it("the premise can fail: the same check sees the fixture write the form", () => {
    expect(writesCorner(readFileSync(join(ROOT, CORNER_FIXTURE), "utf8"))).toBe(true);
    expect(writesCorner(CORNER)).toBe(true);
    expect(CORNER_INLINE_ROWS.find((r) => r.name === "inline:the-word-corner")!.src).toContain("corner");
  });

  it("the digest can fail: the form on one plain window of a row moves it", () => {
    const row = CORNER_INLINE_ROWS.find((r) => r.name === "inline:windows-on-edges")!;
    const written = row.src
      .replace(
        "window id=m on a.top at 900 from a.right width 1000",
        "window id=m on a.top at corner a.right width 1000",
      )
      .replace(
        "window id=o on a.right at 900 from a.top width 1000 sill 300 head 2400",
        "window id=o on a.right at corner a.top width 1000",
      );
    expect(written).not.toBe(row.src);
    expect(stairLawDigest(API, written, undefined)).not.toBe(stairLawDigest(API, row.src, undefined));
  });

  it("AF7: each re-measured row moved by its added related notes alone (strip==old)", () => {
    const rows: ByteRow[] = [];
    for (const [name, digest] of AF7_MAIN) {
      const row = ROWS.find((r) => r.name === name)!;
      rows.push([name, digest, stairLawDigest(af7StrippedApi(API), row.src, worldOf(row.dir))]);
    }
    expectByteRows(rows);
  });

  it.each(BASELINE)(
    "%s %s",
    (digest, name) => {
      const row = ROWS.find((r) => r.name === name)!;
      expect(stairLawDigest(API, row.src, worldOf(row.dir))).toBe(digest);
    },
    30_000,
  );
});
