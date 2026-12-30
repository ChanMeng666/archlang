/**
 * `hidden`, a piece's `mirror` and a room's `floor` (issue #405): the byte-identity law.
 *
 * A plan that writes none of the three resolves, draws, describes and lints exactly as before, down to
 * its Scene and the steps its resolution spends, in the accessibility profile and on the circulation
 * overlay too. Each digest is {@link stairLawDigest}, the widest law body the repository has
 * (`test/helpers/block-stair-law.ts`), **measured against `src/` at `cac37af4`** (`main` before the forms), that
 * tree extracted by `git archive`, the body and the rows imported from this branch and handed that
 * tree's compiler. The rows are every plan the block-stair law pins, then the `sheet text` law's inline
 * rows (every table and the chrome around it), then {@link GAPS_INLINE_ROWS}: each word as the names it
 * has always been, on the next line after the statement it could now trail, and near misses.
 *
 * In this table the digest comes first, for the reason the block-stair law's does: a row keyed by a
 * path holding `access` is the shape the secret scanner reads as a credential.
 *
 * Why the rows hold: each word is read only where its clause can stand and only when no `=` or `(`
 * follows it. Nothing is evaluated, so no step is charged. `hide` and `floor` are optional fields that
 * join the IR, the Scene and the chrome only when written, and every band arithmetic reduces to the old
 * one without them. `_mirror` was already on the IR, set by a reflecting `place`.
 *
 * The one thing outside this law is the hint `W_ROOM_OVERLAP` gains for rooms within one grid step of
 * touching: it is not a language form, it moves a diagnostic only on such a plan, and
 * `test/grid-overlap-hint.test.ts` holds it. No row here reaches it.
 *
 * `test/fixtures/gaps/gaps.arch` writes the forms. It stands in a folder of its own because the corpus
 * tables read `test/fixtures` flat and each pins a plan that does not use them, and the premise test
 * below holds it to them.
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
import { withoutExpect } from "./helpers/without-expect.js";
import { resolveAll } from "../src/resolve-full.js";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describeWithRowSums } from "./helpers/room-union-law.js";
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
import { GAPS_INLINE_ROWS } from "./tables/gaps-plans.js";
import { ROOT } from "./helpers/rectilinear-rooms-law.js";
import { SHEET_INLINE_ROWS } from "./tables/sheet-text-plans.js";
import { STAIR, STAIR_WITHOUT_NOTES, STAIR_WITH_ROW_SUMS } from "./corpus-digests/stair.js";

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

const FIXTURE = "test/fixtures/gaps/gaps.arch";
const ROWS = [...stairLawRows(ROOT), ...SHEET_INLINE_ROWS, ...GAPS_INLINE_ROWS];
const worldOf = (dir: string | undefined): World | undefined => (dir ? makeNodeWorld(dir) : undefined);

/** Does a source write any of the forms? Read off the parse. */
const writesAForm = (src: string): boolean => {
  const plan = parse(src, BUILTIN_REGISTRY).plan;
  if (!plan) return false;
  // A parse tree holds no `mirror` key but a piece's: a `place`'s axis is the string, never `true`.
  const tree = JSON.stringify([plan.body, [...plan.components.values()]]);
  return plan.hide !== undefined || tree.includes('"mirror":true') || tree.includes('"floor":{');
};

const WITH = (form: string): string =>
  `plan "T" {\n  units mm\n  ${form}\n  room id=a at (0,0) size 4000x3000 label "A"\n  title { project "P" }\n}\n`;

/** Measured at `cac37af4` (see the header): `[digest, row]`. */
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
  "inline:sheet-word-as-names",
  "inline:sheet-macro",
  "inline:every-table",
  "inline:fractional-sites",
  "inline:curve-call-outs",
  "inline:sheet-near-miss-0",
  "inline:sheet-near-miss-1",
  "inline:sheet-near-miss-2",
  "inline:sheet-near-miss-3",
  "inline:sheet-near-miss-4",
  "inline:sheet-near-miss-in-a-level-0",
  "inline:sheet-near-miss-in-a-level-1",
  "inline:sheet-near-miss-in-a-level-2",
  "inline:hidden-word-as-names",
  "inline:hidden-on-the-next-line",
  "inline:hidden-reassigned",
  "inline:hidden-near-miss-0",
  "inline:hidden-near-miss-1",
  "inline:hidden-near-miss-2",
  "inline:hidden-near-miss-3",
  "inline:hidden-near-miss-4",
  "inline:hidden-near-miss-5",
  "inline:mirror-word-as-names",
  "inline:mirror-on-the-next-line",
  "inline:mirror-macro",
  "inline:mirror-place",
  "inline:floor-word-as-names",
  "inline:floor-builtin",
  "inline:floor-on-the-next-line",
  "inline:floor-macro",
  "inline:hatch-list",
  "inline:overlap-past-the-grid",
  "inline:overlap-no-grid",
]);

/** AF7 (RM-D69): `main`'s digest of each row AF7 re-measured. The law's own digest body, with AF7's
 *  related notes taken out of `compile().diagnostics` and `describe()`, gives it back. */
const AF7_MAIN: [string, string, string?][] = [
  ["plans:refused", STAIR_WITHOUT_NOTES.of("plans:refused")],
  // net room stamps and basis note (was 4ee5b0cc) · RM9.67: overlapping rooms counted once in totals (was a4746332)
  [
    "inline:sheet-word-as-names",
    STAIR_WITHOUT_NOTES.of("inline:sheet-word-as-names"),
    // RM1.5b: a printed negative half rounds away from zero (was a4746332)
    STAIR_WITH_ROW_SUMS.of("inline:sheet-word-as-names"),
  ],
  // net room stamps and basis note (was 77ecc92e) · RM9.67: overlapping rooms counted once in totals (was b4b8e8e2)
  ["inline:sheet-macro", STAIR_WITHOUT_NOTES.of("inline:sheet-macro"), STAIR_WITH_ROW_SUMS.of("inline:sheet-macro")],
  // RM9.67: overlapping rooms counted once in totals (was d351b7c1)
  [
    "inline:overlap-past-the-grid",
    STAIR_WITHOUT_NOTES.of("inline:overlap-past-the-grid"),
    STAIR_WITH_ROW_SUMS.of("inline:overlap-past-the-grid"),
  ],
  // RM9.67: overlapping rooms counted once in totals (was 5c4c306e)
  [
    "inline:overlap-no-grid",
    STAIR_WITHOUT_NOTES.of("inline:overlap-no-grid"),
    STAIR_WITH_ROW_SUMS.of("inline:overlap-no-grid"),
  ],
];

suite("hidden, mirror and floor: the byte-identity law", () => {
  it.each([
    ["inline:hidden-near-miss-2", "fde0df6d089aec339b4608049b620956138c1e5047c1a21c7bfa16b6d85431e9"],
    ["inline:sheet-near-miss-0", "b9337519648798bb2ea3538af82fb8769be60c3460b0191850f08a60856e3573"],
    ["inline:sheet-near-miss-1", "b9337519648798bb2ea3538af82fb8769be60c3460b0191850f08a60856e3573"],
    ["inline:sheet-near-miss-2", "b9337519648798bb2ea3538af82fb8769be60c3460b0191850f08a60856e3573"],
    ["inline:sheet-near-miss-3", "b9337519648798bb2ea3538af82fb8769be60c3460b0191850f08a60856e3573"],
    ["inline:sheet-near-miss-4", "b9337519648798bb2ea3538af82fb8769be60c3460b0191850f08a60856e3573"],
    ["inline:sheet-near-miss-in-a-level-0", "93c71098bef6e6816ebe9bbc8d464f1ff60b3e7af7c58e675feb08935babc6db"],
    ["inline:sheet-near-miss-in-a-level-1", "93c71098bef6e6816ebe9bbc8d464f1ff60b3e7af7c58e675feb08935babc6db"],
    ["inline:sheet-near-miss-in-a-level-2", "93c71098bef6e6816ebe9bbc8d464f1ff60b3e7af7c58e675feb08935babc6db"],
  ])("%s: restores the pre-expect digest", (name, was) => {
    const row = ROWS.find((r) => r.name === name)!;
    expect(stairLawDigest(withoutExpect(API), row.src, worldOf(row.dir))).toBe(was);
  });

  it("the table pins every row, and no row reaches a form", () => {
    expect(BASELINE.map((b) => b[1])).toEqual(ROWS.map((r) => r.name));
    expect(ROWS.filter((r) => writesAForm(r.src)).map((r) => r.name)).toEqual([]);
  });

  it("the premise can fail: the same check sees the fixture write the forms", () => {
    expect(writesAForm(readFileSync(join(ROOT, FIXTURE), "utf8"))).toBe(true);
    expect(writesAForm(WITH("north hidden"))).toBe(true);
    expect(writesAForm(WITH("scale hidden"))).toBe(true);
    expect(writesAForm(WITH("title hidden"))).toBe(true);
    expect(writesAForm(WITH("furniture sofa_l at (0,0) size 2600x1600 mirror"))).toBe(true);
    expect(writesAForm(WITH("room id=b at (0,0) size 1000x1000 floor tile"))).toBe(true);
  });

  it("the digest can fail: each form on a row moves it", () => {
    const base = stairLawDigest(API, WITH("north up"), undefined);
    expect(stairLawDigest(API, WITH("north up hidden"), undefined)).not.toBe(base);
    expect(stairLawDigest(API, WITH("scale hidden"), undefined)).not.toBe(base);
    expect(stairLawDigest(API, WITH("title hidden"), undefined)).not.toBe(base);
    const room = "room id=b at (5000,0) size 1000x1000";
    expect(stairLawDigest(API, WITH(`${room} floor tile`), undefined)).not.toBe(
      stairLawDigest(API, WITH(room), undefined),
    );
    const piece = "furniture sofa_l at (0,0) size 2600x1600";
    expect(stairLawDigest(API, WITH(`${piece} mirror`), undefined)).not.toBe(
      stairLawDigest(API, WITH(piece), undefined),
    );
  });

  it("AF7: each re-measured row moved by its added related notes alone (strip==old)", () => {
    const rows: ByteRow[] = [];
    for (const [name, digest, beforeUnion] of AF7_MAIN) {
      const row = ROWS.find((r) => r.name === name)!;
      rows.push([name, digest, stairLawDigest(af7StrippedApi(API), row.src, worldOf(row.dir))]);
      if (beforeUnion) {
        const historical = af7StrippedApi({ ...API, describe: describeWithRowSums });
        rows.push([`${name} (before union)`, beforeUnion, stairLawDigest(historical, row.src, worldOf(row.dir))]);
      }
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
