/**
 * `void … polygon` and `void … rail` (issue #405, plan decision CR-D8): the byte-identity law.
 *
 * A plan that writes neither form resolves, draws, describes and lints exactly as before, down to its
 * Scene and the steps its resolution spends, in the accessibility profile and on the circulation
 * overlay too. Each digest is {@link stairLawDigest}, the widest law body the repository has
 * (`test/helpers/block-stair-law.ts`), **measured against `src/` at `659f509f`** (`main` before the forms),
 * that tree extracted by `git archive`, the body and the rows imported from this branch and handed
 * that tree's compiler. The rows are every plan the block-stair law pins, the `sheet text` and gaps
 * laws' inline rows, then {@link VOID_INLINE_ROWS}: a rectangle void on every path that now reads a
 * void's pieces, the balcony railing whose drawing the void's now shares, the two words as names,
 * and the refusals.
 *
 * In this table the digest comes first, for the reason the block-stair law's does: a row keyed by a
 * path holding `access` is the shape the secret scanner reads as a credential.
 *
 * Why the rows hold: a rectangle void is its own one piece (`voidPieces` returns it), so every
 * reader of the hole gets the list it got before; `poly`, `parts`, `rail` and `railEdges` join the IR
 * only when written; the rectangle draws its three nodes and nothing more; `drawCost` is `1 + 2 + 0`;
 * and the balcony's railing is the same arithmetic in the same order, moved into `railRun`. Nothing
 * new is evaluated, so no step is charged.
 *
 * {@link VOID_FIXTURE} writes the forms. It is inline, not a file, because several corpus tables walk
 * `test/fixtures` and pin its counts, and the premise test below holds it to them.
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
import { VOID_FIXTURE, VOID_INLINE_ROWS } from "./tables/void-rail-plans.js";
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

const ROWS = [...stairLawRows(ROOT), ...SHEET_INLINE_ROWS, ...GAPS_INLINE_ROWS, ...VOID_INLINE_ROWS];
const worldOf = (dir: string | undefined): World | undefined => (dir ? makeNodeWorld(dir) : undefined);

/** Does a source write either form? A `void` node with a `polygon` or a `rail`, at any depth of the parse. */
const writesAForm = (src: string): boolean => {
  const plan = parse(src, BUILTIN_REGISTRY).plan;
  if (!plan) return false;
  const seen = (v: unknown): boolean => {
    if (Array.isArray(v)) return v.some(seen);
    if (v === null || typeof v !== "object") return false;
    const o = v as Record<string, unknown>;
    if (o.kind === "void" && (o.polygon !== undefined || o.rail !== undefined)) return true;
    return Object.values(o).some(seen);
  };
  return seen([plan.body, [...plan.components.values()]]);
};

const WITH = (form: string): string =>
  `plan "T" {\n  units mm\n  room id=a at (0,0) size 6000x5000 label "A" uses hall\n  ${form}\n}\n`;
const L = "(1000,1000) (4000,1000) (4000,2000) (2000,2000) (2000,4000) (1000,4000)";

/** Measured at `659f509f` (see the header): `[digest, row]`. */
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
  // RM1.5a: the on-void hint quotes the gap from its room (was 6d40961d). net room stamps and basis note (was ce113645)
  // RM9.1069 (was 22af0eca, RM-D508): the void's dashes lie over the stair's edge where both stand on y=3500.
  ["inline:void-rectangles", "2c5b8327b8ec46bf823c9b401aa41ec925938357cf174eb2a10b90788fffde62"],
  // net room stamps and basis note (was 5384e5d6)
  // RM9.780: w3 overlaps room a despite its centre being outside the wall (was 7b2938f6).
  ["inline:void-placed", "277dc813a9db82a869fc08032d6e52309b61b16e0b2aa71f57464422abd9ca60"],
  // net room stamps and basis note (was 910eea99)
  // RM9.718 (was e3c27f34). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 5348a4e1). W_HABITABLE_NO_WINDOW hint only.
  ["inline:void-in-tiling", "7828fb3503f898ad2947da091995745638405fed41394fe4dc296dd20f069df6"], // RM9.510: a free wall end stops on its last point (was 50ae486a).
  // net room stamps and basis note (was 38eeac22)
  ["inline:balcony-rails", "7247143946cae4015d6b5cf92187b8045a9d6a7256d04588be90cd3d57d6d9e6"],
  // RM1.5b: a printed negative half rounds away from zero (was 9d9a1600). net room stamps and basis note (was 7bf19576)
  // RM9.909 (was 28dc9253). W_BOUNDARY_NO_WALL measures to end-wall faces.
  ["inline:void-words-as-names", "3dbc60aef8e1e86ccaf427c39be22cc34d88e576fcec3d5cf6d6a13b44b63463"],
  ["inline:void-refusals", "eb1f68a452587766a267b1ca78df2d4fc27aa43f8ae77007c6a8b5e17eb262c7"],
  ["inline:outdoor-polygon-and-rail-refusals", "8ffff9ee262d84a26645191896892c2f158fb4695f11ee045c662bdb644dcffa"],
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

suite("void polygon and rail: the byte-identity law", () => {
  it("the table pins every row, and no row reaches a form", () => {
    expect(BASELINE.map((b) => b[1])).toEqual(ROWS.map((r) => r.name));
    expect(ROWS.filter((r) => writesAForm(r.src)).map((r) => r.name)).toEqual([]);
  });

  it("the premise can fail: the same check sees the fixture write the forms", () => {
    expect(writesAForm(VOID_FIXTURE)).toBe(true);
    expect(writesAForm(WITH(`void id=w polygon ${L}`))).toBe(true);
    expect(writesAForm(WITH("void id=w at (1000,1000) size 2000x1000 rail top"))).toBe(true);
    expect(writesAForm(WITH(`component c() {\n    void id=w polygon ${L} rail all\n  }`))).toBe(true);
    expect(writesAForm(WITH("void id=w at (1000,1000) size 2000x1000"))).toBe(false);
  });

  it("the digest can fail: each form on a row moves it", () => {
    const rect = "void id=w at (1000,1000) size 3000x1000";
    const base = stairLawDigest(API, WITH(rect), undefined);
    expect(stairLawDigest(API, WITH(`${rect} rail top`), undefined)).not.toBe(base);
    expect(stairLawDigest(API, WITH(`${rect} rail none`), undefined)).not.toBe(base);
    expect(stairLawDigest(API, WITH(`void id=w polygon ${L}`), undefined)).not.toBe(base);
    expect(stairLawDigest(API, WITH(`void id=w polygon ${L} rail 0`), undefined)).not.toBe(
      stairLawDigest(API, WITH(`void id=w polygon ${L}`), undefined),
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
