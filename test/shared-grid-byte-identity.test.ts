/**
 * The shared grid (issue #345): the byte-identity law.
 *
 * A plan that reads no axis by `axis.<label>`, holds no column with `keep on axis` and does not
 * come out as two grids resolves, draws, describes and lints exactly as before, down to its Scene
 * and the steps its resolution spends, in the accessibility profile and on the circulation overlay
 * too. Each digest is {@link stairLawDigest}, the widest law body the repository has
 * (`test/helpers/block-stair-law.ts`), **measured against `src/` at `3f3060a3`** (`main` before the form),
 * that tree extracted by `git archive`, the body and the rows imported from this branch and handed
 * that tree's compiler. The rows are every plan the block-stair law pins, then
 * {@link GRID_INLINE_ROWS}: the near misses on each path the form forks from.
 *
 * In this table the digest comes first, for the reason the block-stair law's does: a row keyed by a
 * path holding `access` is the shape the secret scanner reads as a credential.
 *
 * Why the rows hold: the form is reached only from its word. A dotted name that is not `axis.<label>`
 * goes on through the readers as it did, and no step is charged before the word is matched; the
 * column's path starts from a column named by `on axis`, which used to be a refusal; and
 * `W_AXES_DIFFER` compares what is already resolved, unmetered, and says nothing on one grid.
 *
 * `test/fixtures/shared-grid/shared-grid.arch` writes the form. It stands in a folder of its own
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
import { axisRead } from "../src/room-datums.js";
import { NULL_WORLD, type World } from "../src/world.js";
import { type StairLawApi, stairLawDigest, stairLawRows } from "./helpers/block-stair-law.js";
import { ROOT } from "./helpers/rectilinear-rooms-law.js";
import { GRID_FIXTURE, GRID_INLINE_ROWS } from "./tables/shared-grid-plans.js";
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

const ROWS = [...stairLawRows(ROOT), ...GRID_INLINE_ROWS];
const worldOf = (dir: string | undefined): World | undefined => (dir ? makeNodeWorld(dir) : undefined);

/** Does a source read an axis by label, or hold a column on one? Read off the parse, at any depth. */
const writesGrid = (src: string): boolean => {
  const { plan } = parse(src, BUILTIN_REGISTRY);
  if (plan === undefined) return false;
  let reads = false;
  const columns = new Set<string>();
  const held = new Set<string>();
  JSON.stringify(plan, (k, v) => {
    if (k === "name" && typeof v === "string" && axisRead(v) !== undefined) reads = true;
    if (v?.kind === "column") columns.add(v.id);
    if (v?.form === "on-axis" && v.wall?.t === "el") held.add(v.wall.id);
    return v;
  });
  return reads || [...held].some((id) => columns.has(id));
};

/** Measured at `3f3060a3` (see the header): `[digest, row]`. */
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
  // Net stamp precision (was a035f3f3). net room stamps and basis note (was b4c47f57). RM9.45 round 4: half-up net rounding (was e38937f5)
  ["inline:grid-the-word-as-a-name", "f627b62f3a30c4a9b8b10e0f419af721a916700b3b27569d64aa419483a1f066"], // RM9.510: a free wall end stops on its last point (was a035f3f3).
  // Net stamp precision (was 75b168c5). net room stamps and basis note (was db589121). RM9.45 round 4: half-up net rounding (was 929a633a)
  ["inline:grid-a-room-named-axis", "8648d1f512075c4f4bbfbe691e8db7348b08e90e69ae48f3215b36db30fbc861"], // RM9.510: a free wall end stops on its last point (was 75b168c5).
  ["inline:grid-at-axis-the-binding", "2394bdbf1712875fade93437f18086e6951e7fb1aaf5a8e4e3103f6d966dc829"], // RM9.510: a free wall end stops on its last point (was 66f1a019).
  ["inline:grid-at-axis-the-datum", "0cb4dbe4873e2aa654ae9a55d8442305362aed281a3b6c848eb9bb561d272813"], // RM9.510: a free wall end stops on its last point (was c06c80cb).
  ["inline:grid-at-axis-unknown", "8361e005a8553219462eae1a6a60a0cd92ce5176239a09aeeaf4b4b025627f96"],
  // AF7 (RM-D69): only added related notes (was e08f3bc0, AF7_MAIN)
  // RM9.15: W_KEEP_VIOLATED suffix (was 1da40b96).
  ["inline:grid-keep-on-a-wall", "988cf2524a80956d3dec577b9147b9eb16ae285b040608e4104446f158997c34"], // RM9.510: a free wall end stops on its last point (was ab57eb40).
  ["inline:grid-keep-a-column-aligned", "ac4f2e05e3dc56b667b48d9c186bdb6ce3f545e74dd0bb256a079cf104c630e9"],
  ["inline:grid-keep-a-column-fixed", "4fe84962b3516be8567ead2ebfc660ce0ab2e557f3a9cda5b28eccb5abdcf9a1"],
  ["inline:grid-keep-a-room", "6325c4f4289cfda123811182522813a128973d53e1633f086a92884a4d9da7bc"],
  ["inline:grid-keep-unknown-label", "7af7a431b01736f8e2002ef969fd27eb0d1452c9d2a8dd144ba373fc5c702f19"],
  // RM9.2, see ./byte-identity-baseline.ts
  ["inline:grid-two-storeys", "4462f91ff63b164a0e4e4f4188eec7ca75e3576a8a060620ef4ed3806c7b5e9b"], // RM9.510: a free wall end stops on its last point (was 4f7b4231). RM9.715: the title block stands beside the scale bar, which it printed over (was c989d0a8).
  // RM9.2, see ./byte-identity-baseline.ts
  ["inline:grid-two-storeys-one-value", "f65ab33444341edb15338bf4a4264780370a8ca4782b7fa7c25cbc2f737eb1cb"], // RM9.510: a free wall end stops on its last point (was 7a95da44). RM9.715: the title block stands beside the scale bar, which it printed over (was 93322171).
  ["inline:grid-a-placed-wall", "2382ac694becdcb64095d7008a1b6415c1d2968e9d7557df7eb790f6db9a9a97"], // RM9.510: a free wall end stops on its last point (was b6860b36). RM9.715: the page holds the scale bar's label, which its edge cut (was 6c460896).
  // AF3 (was 473e30db): `room b at (a.right, 0)` reads a datum in the room pass, which is refused and
  // now reads as the error value, so `b` is dropped and the `W_ROOM_OVERLAP` its garbage 0 made with
  // `a` goes; `E_DATUM_BEFORE_ROOMS` is its one report. Only compile().diagnostics and describe()'s
  // copy of them moved (steps 169 both); that diagnostic put back gives 473e30db.
  // AF3 sweep (was 0f09ce97 / c051801e): both plans already fail, and only the step count moved,
  // by the sweeps that carry the error value on to what reads a dropped element, charged before
  // the work (one step per room, then one per statement, per round): too-early 169 -> 173 (a room
  // round over a and b, 2, and a statement round over both, 2), in-a-function 119 -> 121 (a
  // statement round, 2). Diagnostics, scenes, describe(), lint(), the a11y lint and the overlay are
  // unchanged; head's output with the old step count put back gives 0f09ce97 and c051801e exactly.
  ["inline:grid-a-datum-too-early", "c9d9095c05e146b5b8db5c0c0b601625f8c6d633038ce7af5b194883af21c466"],
  ["inline:grid-a-datum-in-a-function", "c11dcd909964181b03b13568c7ec679106c95ac98b41ad30ea48f9d4f94d82d9"],
]);

/** AF7 (RM-D69): `main`'s digest of each row AF7 re-measured. The law's own digest body, with AF7's
 *  related notes taken out of `compile().diagnostics` and `describe()`, gives it back. */
const AF7_MAIN: [string, string][] = [
  ["plans:refused", STAIR_WITHOUT_NOTES.of("plans:refused")],
  // RM9.15: W_KEEP_VIOLATED suffix without AF7 notes (was 6298dd85).
  ["inline:grid-keep-on-a-wall", "82db05b76d5ee06402590109ca621ff026010114608dab142b4b788def440a54"], // RM9.510: a free wall end stops on its last point (was e08f3bc0).
];

suite("the shared grid: the byte-identity law", () => {
  it("the table pins every row, and no row reaches the form", () => {
    expect(BASELINE.map((b) => b[1])).toEqual(ROWS.map((r) => r.name));
    expect(ROWS.filter((r) => writesGrid(r.src)).map((r) => r.name)).toEqual([]);
  });

  it("the premise can fail: the same check sees the fixture write the form", () => {
    expect(writesGrid(readFileSync(join(ROOT, GRID_FIXTURE), "utf8"))).toBe(true);
    const held = GRID_INLINE_ROWS.find((r) => r.name === "inline:grid-keep-a-column-aligned")!;
    expect(writesGrid(held.src.replace("keep align axis 2 c", "keep on axis 2 c"))).toBe(true);
  });

  it("the digest can fail: the form on one wall of a row moves it", () => {
    const row = GRID_INLINE_ROWS.find((r) => r.name === "inline:grid-keep-on-a-wall")!;
    const written = row.src.replace("(6100,0) (6100,2000)", "(axis.2,0) (axis.2,2000)");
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
