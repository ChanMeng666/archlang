/**
 * Window kinds and the glazed sliding door (issue #369): the byte-identity law.
 *
 * A plan that writes neither form resolves, draws, describes and lints exactly as before, down to
 * its Scene and the steps its resolution spends, in the accessibility profile and on the circulation
 * overlay too. Each digest is {@link stairLawDigest}, the widest law body the repository has
 * (`test/helpers/block-stair-law.ts`), **measured against `src/` at `c46cbc81`** (`main` before the forms),
 * that tree extracted by `git archive`, the body and the rows imported from this branch and handed
 * that tree's compiler. The rows are every plan the block-stair law pins, then
 * {@link WINDOW_INLINE_ROWS}: plain windows and the older door kinds on each path the forms fork from.
 *
 * In this table the digest comes first, for the reason the block-stair law's does: a row keyed by a
 * path holding `access` is the shape the secret scanner reads as a credential.
 *
 * Why the rows hold: the kind's path is reached only from its word. `windowKind` and `hinge` are
 * present on a window only when written, so `render`, `drawCost`, `describe()`, the schedule,
 * the legend and Plan JSON take no new branch, and `door-panels.ts`'s `bypass` is the arithmetic
 * `sliding` always did, moved into one closure in the same order. The one sanctioned move is the parse
 * error itself: a kind word after `window`, or `hinge` after one, was an `E_PARSE`, and no row here
 * writes either.
 *
 * `test/fixtures/window-kinds/window-kinds.arch` writes both forms. It stands in a folder of its own
 * because the corpus tables read `test/fixtures` flat and each pins a plan that does not use it, and
 * the premise test below holds it to every word of the form.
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
 *
 * Re-measured for ARC-W1 (a door, window or opening on an arc is drawn on the curve): the rows of
 * the four examples with an opening on an arc and `inline:window-placed-and-curved`, opening ink
 * only; `main`'s window, door and opening nodes put back reproduce each old digest
 * (`test/byte-identity-baseline.ts`, § ARC-W1).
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
import { DOOR_KINDS, WINDOW_KINDS } from "../src/grammar/tokens.js";
import { NULL_WORLD, type World } from "../src/world.js";
import { type StairLawApi, stairLawDigest, stairLawRows } from "./helpers/block-stair-law.js";
import { ROOT } from "./helpers/rectilinear-rooms-law.js";
import { WINDOW_INLINE_ROWS } from "./tables/window-kinds-plans.js";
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

const FIXTURE = "test/fixtures/window-kinds/window-kinds.arch";
const ROWS = [...stairLawRows(ROOT), ...WINDOW_INLINE_ROWS];
const worldOf = (dir: string | undefined): World | undefined => (dir ? makeNodeWorld(dir) : undefined);

/** The kinds a source writes, read off the parse, at any depth. */
function kindsIn(src: string): { windows: string[]; glazed: boolean } {
  const { plan } = parse(src, BUILTIN_REGISTRY);
  if (!plan) return { windows: [], glazed: false };
  const text = JSON.stringify(plan);
  return {
    windows: [...new Set([...text.matchAll(/"windowKind":"([a-z_]+)"/g)].map((m) => m[1]!))].sort(),
    glazed: text.includes('"doorKind":"glazed_sliding"'),
  };
}

/** Measured at `c46cbc81` (see the header): `[digest, row]`. */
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
  // net room stamps and basis note (was bdda2e03); RM1.4: the unknown-furniture search is charged to the step meter (+46 steps: `tilt_turn`, 107 -> 153) (was 53c5af7d)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was e143d16a).
  ["inline:window-words-as-names", "93c96253f72082b904a56bc477f49d8f649c10eab12e312648f5cdea05a01223"],
  // RM1.5b: a printed negative half rounds away from zero; RM9.516: a default sill is marked `sill_default` (was d88577a9). net room stamps and basis note (was eab67e76); SR7.37 (was d847b604; tag fill)
  ["inline:window-every-path", "7dadf56291fa2c11b801f38f472581f1af12921c4ba4ab525add581111903ee7"],
  // net room stamps and basis note (was 419ec991)
  ["inline:window-placed-and-curved", "7375f113fc6c64b25ee96505a2b1a151c150b7d1e5b1d6ba074cf083524e0907"], // RM9.820: overall size rounded to 0.01 mm (was 325d96e4). RM9.510: a free wall end stops on its last point (was ec0597f1).
  // RM1.5b: a printed negative half rounds away from zero (was c6ca1598). net room stamps and basis note (was 7eec576f); SR7.37 (was f4212dfd; tag fill)
  // RM9.718 (was 847479f0). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 987125ed). W_HABITABLE_NO_WINDOW hint only.
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 987125ed).
  ["inline:door-every-older-kind", "023ad307b737ff64892d87611ee89058a0f141aed1d6285900d1c0cdbec2baa8"], // RM9.949 (was 987125ed): a sliding door is read by its one moving panel, or the example door changed
  // net room stamps and basis note (was c98fbf32)
  // RM9.718 (was 66490593). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was b7a19612). W_HABITABLE_NO_WINDOW hint only.
  // RM-D488: `detourRatio` counts from the door's inner wall face (was b7a19612).
  ["inline:door-sliding-mirrored", "6c69a66ab689f6a6a3ca5f3a4e529ae0581e6f63cb6cac42325a3a753f3a8d68"], // RM9.949 (was b7a19612): a sliding door is read by its one moving panel, or the example door changed
  // Card CO-1: this row writes `outdoor balcony id=one …`, which was an E_PARSE (the two balconies
  // were dropped) until `id=` became legal after the kind word. The digest below is the OLD tree's
  // (`main` at `3ca9556b`) for the same plan with `id=` before the kind (`outdoor id=one balcony`,
  // the same bytes long); the old tree still reproduces the old pin, `09329c81…`, on the row as written.
  // RM9.516: a default sill is marked `sill_default` (was e2033526). net room stamps and basis note (was 0c5d380b)
  ["inline:balcony-windows", "7694f1d60b361baf57eb91079bc2c20844f2713e13ff78171ebe031fbcb8dd14"],
  // RM1.5b: a printed negative half rounds away from zero (was 21b494e0). net room stamps and basis note (was e17bbe82)
  // RM9.718 (was f2e5ea1c). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was cd6c6e87). W_HABITABLE_NO_WINDOW hint only.
  // RM9.923 F6, a narrow door is named once; RM-D488: `detourRatio` counts from the door's inner wall face (was cd6c6e87).
  ["inline:door-narrow-and-double", "d47cc9123a28f24a19658b2f5bd09f392f0a1b6e62d45c35fd38c90b54ff7318"], // RM9.949 (was cd6c6e87): a sliding door is read by its one moving panel, or the example door changed
  // RM9.637b (was f795d756). No window edit at (8000,5000). Both straight runs stop at the proposed centre.
  // RM9.675 (was a709231b). Hint only for the window at the (8000,5000) turn.
  ["inline:window-refusals", "0d622f7dc0659ae7996b9a691cb5df5e506745fe1117ce24f689807a6f3d4692"],
  // AF4 (was 4685983c): its `E_PARSE` now says what the parser expected at the token it stopped at (`expected`); SVG, lint() and every other key are unchanged, and deleting that key gives 4685983c
  ["inline:window-parse-refusal", "66f56890c7a4ae8a8fe793f3e0543028b6c1078327041f6ca528173224a85772"],
]);

/** AF7 (RM-D69): `main`'s digest of each row AF7 re-measured. The law's own digest body, with AF7's
 *  related notes taken out of `compile().diagnostics` and `describe()`, gives it back. */
const AF7_MAIN: [string, string][] = [["plans:refused", STAIR_WITHOUT_NOTES.of("plans:refused")]];

suite("window kinds: the byte-identity law", () => {
  it("the table pins every row, and no row reaches the forms", () => {
    expect(BASELINE.map((b) => b[1])).toEqual(ROWS.map((r) => r.name));
    expect(ROWS.filter((r) => kindsIn(r.src).windows.length > 0 || kindsIn(r.src).glazed).map((r) => r.name)).toEqual(
      [],
    );
  });

  it("the premise can fail: the same check sees the fixture write every form", () => {
    const fixture = kindsIn(readFileSync(join(ROOT, FIXTURE), "utf8"));
    expect(fixture.windows).toEqual([...WINDOW_KINDS].sort());
    expect(fixture.glazed).toBe(true);
    expect(DOOR_KINDS).toContain("glazed_sliding");
    // The words as names, which no statement writes as a kind, are not a use of the form.
    expect(kindsIn(WINDOW_INLINE_ROWS[0]!.src)).toEqual({ windows: [], glazed: false });
  });

  it("the digest can fail: a kind on one plain window of a row moves it", () => {
    const row = WINDOW_INLINE_ROWS.find((r) => r.name === "inline:window-every-path")!;
    const kinded = row.src.replace("window on a.top at 1500", "window fixed on a.top at 1500");
    expect(kinded).not.toBe(row.src);
    expect(stairLawDigest(API, kinded, undefined)).not.toBe(stairLawDigest(API, row.src, undefined));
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
