/**
 * The floor words `timber`, `carpeting`, `stone` (`room … floor <word>`) and the `outdoor` kinds `sand`,
 * `soil` (card RM8.7, design `docs/plans/product-roadmap/design/visual-language.md` §3): the
 * byte-identity law, one for each form.
 *
 * A plan that writes none of the five words as a floor or a ground resolves, draws, describes and
 * lints exactly as before, down to its Scene, its `compile().diagnostics` and the steps its resolution
 * spends, in the accessibility profile and on the circulation overlay too. Each digest is
 * {@link stairLawDigest}, the widest law body the repository has (`test/helpers/block-stair-law.ts`),
 * **measured against `src/` at `35ed277f`** (`main` without the words), that tree extracted by
 * `git archive`, the body and the rows imported from this branch and handed that tree's compiler.
 * The rows are every plan the block-stair law pins, `examples/turning-stair.arch` (which that law
 * leaves out for its own form), then {@link FLOOR_MATERIALS_INLINE_ROWS}: the five words as the names
 * they have always been, and the older floor words and kinds under `rendered`, the one theme whose
 * floor fill the new words change.
 *
 * Why the rows hold: the words only widen closed lists (`FLOOR_MATERIALS`, `GROUND_MATERIALS`,
 * `OUTDOOR_KINDS`, `KEYWORDS.enum`) and add five `<pattern>` builders a plan reaches only by writing
 * one; a room's floor fill changes only under a theme with `materialTints` and only for the three
 * floor-only words (`roomFloorFill`, `src/elements/room.ts`). An enum word is no reserved word, so the
 * names row parses as it did. The words also became `sheet text` keys (`src/sheet-text.ts`), the
 * law's third form: a block that writes one was `E_PARSE` before and now renames the word on the
 * sheet. Two texts can move without any of the three forms, because each names the known words: the
 * warning on a MISTYPED floor or ground word, and the parse error on a mistyped `sheet text` key,
 * whose "did you mean" now may name a new word (`sandd` → `sand`). No row has either (asserted
 * below), and the new texts are pinned by `test/room-floor.test.ts`, `test/outdoor.test.ts` and
 * `test/sheet-text.test.ts`.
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
import { af7StrippedApi } from "./helpers/af7-notes.js";
import { describe as suite, expect, it } from "vitest";
import { type ByteRow, expectByteRows } from "./helpers/byte-rows.js";
import { compile, describe, lint } from "../src/index.js";
import { makeNodeWorld } from "../src/cli/io.js";
import { OUTDOOR_KINDS } from "../src/ast.js";
import { FLOOR_MATERIALS, FLOOR_PATTERNS } from "../src/hatches.js";
import { clearResolveCache } from "../src/ir.js";
import { evaluationSteps } from "../src/ir/side-table-reads.js";
import { link } from "../src/import.js";
import { parse } from "../src/parser.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { NULL_WORLD, type World } from "../src/world.js";
import { type StairLawApi, stairLawDigest, stairLawRows, WRITES_THE_FORM } from "./helpers/block-stair-law.js";
import { lawRows, ROOT } from "./helpers/rectilinear-rooms-law.js";
import { FLOOR_MATERIALS_INLINE_ROWS } from "./tables/floor-materials-plans.js";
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

const ROWS = [
  ...stairLawRows(ROOT),
  ...lawRows(ROOT).filter((r) => WRITES_THE_FORM.includes(r.name)),
  ...FLOOR_MATERIALS_INLINE_ROWS,
];
const worldOf = (dir: string | undefined): World | undefined => (dir ? makeNodeWorld(dir) : undefined);

/** The new ground kinds: `OUTDOOR_KINDS` past the nine it had before the card. */
const NEW_KINDS: readonly string[] = ["sand", "soil"];
/** The floor words before the card: every other word of `FLOOR_MATERIALS` is new. */
const OLD_FLOORS: readonly string[] = ["tile", "paving", "deck", "concrete"];

/** Every parse node of a plan, at any depth (a `level`, a `component`, a `strip`, a block). */
function* nodes(x: unknown): Generator<Record<string, unknown>> {
  if (Array.isArray(x)) for (const v of x) yield* nodes(v);
  else if (typeof x === "object" && x !== null) {
    const o = x as Record<string, unknown>;
    if (typeof o.kind === "string") yield o;
    for (const v of Object.values(o)) yield* nodes(v);
  }
}

/** The five words RM8.7 added, each now a `sheet text` key as well. */
const NEW_WORDS: readonly string[] = [...FLOOR_PATTERNS, ...NEW_KINDS];

const FORMS = ["floor word", "outdoor kind", "sheet text key"] as const;
type Form = (typeof FORMS)[number];
const writes = (src: string, form: Form): boolean => {
  const plan = parse(src, BUILTIN_REGISTRY).plan;
  if (!plan) return false;
  if (form === "sheet text key") return (plan.sheetText?.entries ?? []).some((e) => NEW_WORDS.includes(e.key));
  for (const n of nodes(plan.body)) {
    if (form === "floor word" && n.kind === "room") {
      const word = (n.floor as { word?: string } | undefined)?.word;
      if (word !== undefined && !OLD_FLOORS.includes(word)) return true;
    }
    if (form === "outdoor kind" && n.kind === "outdoor" && NEW_KINDS.includes(String(n.surface))) return true;
  }
  return false;
};
/**
 * A floor, ground or `sheet text` word that is no word at all: its message lists or suggests the known
 * words, which grew.
 */
const mistyped = (src: string): boolean => {
  const plan = parse(src, BUILTIN_REGISTRY).plan;
  if (!plan) return false;
  for (const n of nodes(plan.body)) {
    const word = n.kind === "room" ? (n.floor as { word?: string } | undefined)?.word : undefined;
    if (word !== undefined && !(FLOOR_MATERIALS as readonly string[]).includes(word)) return true;
  }
  return compile(src, { noCache: true }).diagnostics.some(
    (d) => d.message.includes("Unknown outdoor kind") || d.message.includes("Unknown sheet text key"),
  );
};

/** Measured at `35ed277f` (see the header): `[digest, row]`. */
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
  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 93c9b846). RM9.516: a default sill is marked `sill_default` (was 633c2185). net room stamps and basis note (was 0903ddde); SR7.38 (was ec36dffb; thickness figure outside its unchained wall); RM1.3b overlay, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was d4fb3835)
  // RM9.923 F6, a narrow door is named once; RM-D488: `detourRatio` counts from the door's inner wall face (was 2dc50899).
  ["examples/turning-stair.arch", "2e6656e015b734a5b3b591d125f3dfa3ee7fae267945a4c3d0ecd4fc44a1d11d"],
  // RM1.5b: a printed negative half rounds away from zero (was e323ae9c). net room stamps and basis note (was 92f0ab42); SR7.37 (was 4143ec5a; label mask)
  // RM9.718 (was fa10df84). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 89a77d19). W_HABITABLE_NO_WINDOW hint only.
  ["inline:floor-words-as-names", "9a5dff66d1d2042e29d573625de0318b7f4d25c3c40e8fa4386c082c9f588fb1"],
  // net room stamps and basis note (was 9b944d37); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was a3401d81); SR7.37 (was 8d3b15bc; label mask)
  // RM9.718 (was a54a11c0). W_HABITABLE_NO_WINDOW hint only. RM9.893 (was 893be2dd): a gap of ~2800 mm, was ~3000.
  // RM9.909 (was b0b369b6). W_BOUNDARY_NO_WALL measures to end-wall faces.
  // RM9.905 (was c712484e): W_HABITABLE_NO_WINDOW hint and JSON fix only.
  ["inline:floor-old-words-rendered", "98174b9c8bb5fc38007369d62d3fdcf399d2532ce33008724d7e79e6b7115a4c"],
  // net room stamps and basis note (was 89bfb73c); SR7.37 (was ef4ef5eb; label mask)
  ["inline:outdoor-old-kinds-rendered", "437ba0d2a414e7b66b78d08df7893d5a2a8f4d8ae356590f57722ff42767a77a"],
]);

const pinned = new Map(BASELINE.map(([digest, name]) => [name, digest]));

/** AF7 (RM-D69): `main`'s digest of each row AF7 re-measured. The law's own digest body, with AF7's
 *  related notes taken out of `compile().diagnostics` and `describe()`, gives it back. */
const AF7_MAIN: [string, string][] = [["plans:refused", STAIR_WITHOUT_NOTES.of("plans:refused")]];

suite("floor words and ground kinds: the byte-identity law", () => {
  it("the table pins every row, and no row writes any of the words or mistypes one", () => {
    expect(BASELINE.map((b) => b[1])).toEqual(ROWS.map((r) => r.name));
    for (const form of FORMS) expect(ROWS.filter((r) => writes(r.src, form)).map((r) => r.name)).toEqual([]);
    expect(ROWS.filter((r) => mistyped(r.src)).map((r) => r.name)).toEqual([]);
  }, 30_000);

  it("the premise can fail: the same check sees each word written, and the lists are the card's", () => {
    expect([...FLOOR_PATTERNS]).toEqual(FLOOR_MATERIALS.filter((w) => !OLD_FLOORS.includes(w)));
    expect(OUTDOOR_KINDS.slice(-2)).toEqual(NEW_KINDS);
    const room = (floor: string) => `plan "P" {\n  units mm\n  room id=a at (0,0) size 3000x3000${floor}\n}\n`;
    for (const w of FLOOR_PATTERNS) expect(writes(room(` floor ${w}`), "floor word"), w).toBe(true);
    for (const w of OLD_FLOORS) expect(writes(room(` floor ${w}`), "floor word"), w).toBe(false);
    const ground = (k: string) =>
      `plan "P" {\n  units mm\n  level 1 {\n    outdoor ${k} at (0,0) size 3000x3000\n  }\n}\n`;
    for (const k of NEW_KINDS) expect(writes(ground(k), "outdoor kind"), k).toBe(true);
    expect(writes(ground("lawn"), "outdoor kind")).toBe(false);
    expect(mistyped(room(" floor marble"))).toBe(true);
    expect(mistyped(ground("sandy"))).toBe(true);
    const sheet = (block: string) => `plan "P" {\n  units mm\n  ${block}\n  room id=a at (0,0) size 3000x3000\n}\n`;
    for (const w of NEW_WORDS) expect(writes(sheet(`sheet text { ${w} "x" }`), "sheet text key"), w).toBe(true);
    expect(writes(sheet('sheet text { tile "Fliese" }'), "sheet text key")).toBe(false);
    expect(mistyped(sheet('sheet text { sandd "x" }'))).toBe(true);
    expect(mistyped(sheet('sheet text { tile "Fliese" }'))).toBe(false);
  });

  it("the digest can fail: each word moves it, under the default theme and under `rendered`", () => {
    const room = (theme: string, floor: string) =>
      `plan "P" {\n  units mm\n${theme}  room id=a at (0,0) size 3000x3000 uses living${floor}\n}\n`;
    for (const theme of ["", "  theme rendered\n"]) {
      const plain = stairLawDigest(API, room(theme, ""), undefined);
      for (const w of FLOOR_PATTERNS)
        expect(stairLawDigest(API, room(theme, ` floor ${w}`), undefined), w).not.toBe(plain);
    }
    const ground = (k: string) => `plan "P" {\n  units mm\n  outdoor ${k} at (0,0) size 3000x3000\n}\n`;
    for (const k of NEW_KINDS)
      expect(stairLawDigest(API, ground(k), undefined), k).not.toBe(stairLawDigest(API, ground("paving"), undefined));
    // A `sheet text` key that names a new word renames its legend row.
    const legend = (block: string) =>
      `plan "P" {\n  units mm\n  legend\n  ${block}\n  room id=a at (0,0) size 3000x3000 floor timber\n}\n`;
    expect(stairLawDigest(API, legend('sheet text { timber "Holz" }'), undefined)).not.toBe(
      stairLawDigest(API, legend('sheet text { tile "Fliese" }'), undefined),
    );
  });

  it("AF7: each re-measured row moved by its added related notes alone (strip==old)", () => {
    const rows: ByteRow[] = [];
    for (const [name, digest] of AF7_MAIN) {
      const row = ROWS.find((r) => r.name === name)!;
      rows.push([name, digest, stairLawDigest(af7StrippedApi(API), row.src, worldOf(row.dir))]);
    }
    expectByteRows(rows);
  });

  // One law per form: every row that does not write the form is byte-identical to `35ed277f`.
  for (const form of FORMS) {
    const rows = ROWS.filter((r) => !writes(r.src, form)).map((r) => [pinned.get(r.name)!, r.name] as const);
    it.each(rows)(
      `no ${form}: %s %s`,
      (digest, name) => {
        const row = ROWS.find((r) => r.name === name)!;
        expect(stairLawDigest(API, row.src, worldOf(row.dir))).toBe(digest);
      },
      60_000,
    );
  }
});
