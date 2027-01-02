/**
 * `level … slab <mm>`, `level … clear <mm>`, `height <mm> clear <mm>` (RM6.1: MF-D1, RM-D17) and the
 * `section <name> (x,y)->(x,y) look <compass>` mark (RM6.1, design `slab-and-section.md` §2): the
 * byte-identity law, one for each form.
 *
 * A plan that writes none of the four forms resolves, draws, describes and lints exactly as before,
 * down to its Scene, its `compile().diagnostics` and the steps its resolution spends, in the
 * accessibility profile and on the circulation overlay too. Each digest is {@link stairLawDigest}, the
 * widest law body the repository has (`test/helpers/block-stair-law.ts`), **measured against `src/` at
 * `21d3e0f4`** (`main` without the forms), that tree extracted by `git archive`, the body and the rows
 * imported from this branch and handed that tree's compiler. The rows are every plan the block-stair
 * law pins, then {@link SLAB_CLEAR_INLINE_ROWS}: the words `slab`, `clear`, `section` and `look` as the
 * names they have always been, and storeys that author heights without either clause. The table was
 * first measured against `bfd63c4c`; re-measured against `21d3e0f4`, the 106 rows it had kept every
 * digest, and the two new ones (`examples/courtyard-family.arch`, which `main` added, and
 * `inline:section-words-as-names`) joined; the review added a line to that row (an expression continued
 * onto a line that begins with `section`), and it was measured again against `21d3e0f4`, the 107
 * other rows unchanged. The rows the two laws share measured the digests
 * `test/sheet-text-byte-identity.test.ts` pins.
 *
 * Why the rows hold: every new step sits behind `plansAuthorCeiling` (`src/datum.ts`), which is false
 * unless a `slab` or a `clear` is written. Then `levelPlanFor` adds no field, the resolver evaluates
 * and charges nothing more, the IR gains no `_ceiling`, `deriveCeilings` never runs, and
 * `describe().heights` gains no key and the Plan JSON `level` row no text. Neither clause counts
 * toward `plansAuthorHeights` (the review's ruling), so lint, Plan JSON and the quantities never read
 * them, even on a plan that writes them. The parser reads `slab` and `clear` only in a `level` header after `height`,
 * and `clear` after a plan's `height` only on its line and never before `=` or `(`, so no row's parse
 * moves; neither word is a statement start. `section` starts a statement only before a name and `(`
 * (`ElementDef.contextual`), a source that was a parse error before, and is no statement start for
 * recovery either; with no mark written no element of the kind exists, so nothing resolves, draws,
 * describes or is dropped from Plan JSON for it, and `levelPlanFor`'s filter keeps every other
 * statement as it was.
 *
 * `test/fixtures/slab-clear/` and `test/fixtures/section/` write the forms. They stand in folders of
 * their own because the corpus tables read `test/fixtures` flat and each pins a plan that does not use
 * them, and the premise test below holds them to the forms.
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
import { ROOT } from "./helpers/rectilinear-rooms-law.js";
import { SLAB_CLEAR_INLINE_ROWS, storeys } from "./tables/slab-clear-plans.js";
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

const FIXTURES = [
  "test/fixtures/slab-clear/levels.arch",
  "test/fixtures/slab-clear/single.arch",
  "test/fixtures/section/marks.arch",
] as const;
const ROWS = [...stairLawRows(ROOT), ...SLAB_CLEAR_INLINE_ROWS];
const worldOf = (dir: string | undefined): World | undefined => (dir ? makeNodeWorld(dir) : undefined);

/** The four forms, each read off the parse. A `section` is a plan-level statement only, so the
 *  plan's own body is where one is written (anywhere else it is an `error` node, `E_SECTION_SCOPE`). */
const FORMS = ["level slab", "level clear", "plan clear", "section"] as const;
type Form = (typeof FORMS)[number];
const writes = (src: string, form: Form): boolean => {
  const plan = parse(src, BUILTIN_REGISTRY).plan;
  if (!plan) return false;
  if (form === "plan clear") return plan.clear !== undefined;
  if (form === "section") return plan.body.some((s) => s.kind === "section");
  return plan.body.some((s) => s.kind === "level" && (form === "level slab" ? s.slab : s.clear) !== undefined);
};

/** Measured at `21d3e0f4` (see the header): `[digest, row]`. */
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
  // RM1.5b: a printed negative half rounds away from zero (was 6820aadc). net room stamps and basis note (was 4ccf78bc); AF7 (RM-D69): only added related notes (was 7fa38724, AF7_MAIN) · RM9.67: overlapping rooms counted once in totals (was c4b331d1)
  // RM9.909 (was d29d2181). W_BOUNDARY_NO_WALL measures to end-wall faces.
  ["inline:slab-clear-words-as-names", "2b4396b3f0f929c6b697f2967dfc53054a9b1f6756fa5df6133ef5ef7cffbc7d"],
  // RM1.5b: a printed negative half rounds away from zero (was 96d5b8a7). net room stamps and basis note (was 6852f6ab); RM9.2, see ./byte-identity-baseline.ts; AF7 (RM-D69): only added related notes (was 9dd46925, AF7_MAIN) · RM9.67: overlapping rooms counted once in totals (was 315f3973)
  ["inline:section-words-as-names", "b81173cecd6a5a756f5d6412d5120c793ec3649080744db58d9753cf721ef5bf"],
  // RM1.5b: a printed negative half rounds away from zero (was 89bd8b1e). net room stamps and basis note (was a99e77bd)
  ["inline:slab-clear-macro-after-height", "add391e9b3d677a57a4d9eacadefccffad42c199952d4950e3c4d3be6cbda399"],
  // net room stamps and basis note (was d1e9abba); RM9.2, see ./byte-identity-baseline.ts
  ["inline:slab-clear-storeys-without", "aacc01a00794022fffdd098073e0e038d32205bf520f3ed57c4490d8cdc0b414"],
]);

const pinned = new Map(BASELINE.map(([digest, name]) => [name, digest]));

/** AF7 (RM-D69): `main`'s digest of each row AF7 re-measured. The law's own digest body, with AF7's
 *  related notes taken out of `compile().diagnostics` and `describe()`, gives it back. */
const AF7_MAIN: [string, string, string?][] = [
  ["plans:refused", STAIR_WITHOUT_NOTES.of("plans:refused")],
  // net room stamps and basis note (was 7fa38724) · RM9.67: overlapping rooms counted once in totals (was ca1983c2)
  [
    "inline:slab-clear-words-as-names",
    // RM9.909 (was 445df566). W_BOUNDARY_NO_WALL measures to end-wall faces.
    "d6733adc5efdb5423ca87ea8abb9aab0069a7fa4d8932697bd18301791acac33", // RM1.5b: a printed negative half rounds away from zero (was 92f46fca)
    // RM9.909 (was 9ad96a67). W_BOUNDARY_NO_WALL measures to end-wall faces.
    "9fe020cc78a8b2b882c3075bf0ff2e4931cfe343b92e34075e99fcad36045129", // RM1.5b: a printed negative half rounds away from zero (was ca1983c2)
  ],
  // net room stamps and basis note (was 9dd46925) · RM9.67: overlapping rooms counted once in totals (was 834008d6)
  [
    "inline:section-words-as-names",
    "6263888618ee771c63504aad6901b756d71bbceea1467bdafaa0736983181ce8", // RM1.5b: a printed negative half rounds away from zero (was 6fec1ebb)
    "8dff3a51d1be3a178aa1d015fcac9213daa7982113c9cb7853361c81f929638d", // RM1.5b: a printed negative half rounds away from zero (was 834008d6)
  ],
];

suite("slab, clear and section: the byte-identity law", () => {
  it("the table pins every row, and no row writes any of the forms", () => {
    expect(BASELINE.map((b) => b[1])).toEqual(ROWS.map((r) => r.name));
    for (const form of FORMS) expect(ROWS.filter((r) => writes(r.src, form)).map((r) => r.name)).toEqual([]);
  });

  it("the premise can fail: the same check sees each form written", () => {
    const [levels, single, marks] = FIXTURES.map((f) => readFileSync(join(ROOT, f), "utf8"));
    expect(writes(levels!, "level slab")).toBe(true);
    expect(writes(levels!, "level clear")).toBe(true);
    expect(writes(single!, "plan clear")).toBe(true);
    expect(writes(marks!, "section")).toBe(true);
    expect(writes(storeys(" slab 200"), "level slab")).toBe(true);
    expect(writes(storeys(" clear 2400"), "level clear")).toBe(true);
  });

  it("the digest can fail: each form moves it", { timeout: 60_000 }, () => {
    const plain = stairLawDigest(API, storeys(""), undefined);
    for (const head of [" slab 200", " clear 2400"])
      expect(stairLawDigest(API, storeys(head), undefined)).not.toBe(plain);
    const single = readFileSync(join(ROOT, FIXTURES[1]), "utf8");
    const without = single.replace("height 2600 clear 2340", "height 2600");
    expect(without).not.toBe(single);
    expect(stairLawDigest(API, single, undefined)).not.toBe(stairLawDigest(API, without, undefined));
    // A section mark moves it too: the fixture with its two marks, and without them.
    const marks = readFileSync(join(ROOT, FIXTURES[2]), "utf8");
    const unmarked = marks.replace(/^ {2}section .*\r?\n/gm, "");
    expect(unmarked).not.toBe(marks);
    expect(writes(unmarked, "section")).toBe(false);
    expect(stairLawDigest(API, marks, undefined)).not.toBe(stairLawDigest(API, unmarked, undefined));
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

  // One law per form: every row that does not write the form is byte-identical to `21d3e0f4`.
  for (const form of FORMS) {
    const rows = ROWS.filter((r) => !writes(r.src, form)).map((r) => [pinned.get(r.name)!, r.name] as const);
    it.each(rows)(
      `no ${form}: %s %s`,
      (digest, name) => {
        const row = ROWS.find((r) => r.name === name)!;
        expect(stairLawDigest(API, row.src, worldOf(row.dir))).toBe(digest);
      },
      30_000,
    );
  }
});
