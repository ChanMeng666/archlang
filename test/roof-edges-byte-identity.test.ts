/**
 * A `polygon` roof's faces by edge (`roof polygon … edges eave|verge|wall … pitch <deg> [eaves <mm>]`, card
 * RM9.140, `docs/plans/product-roadmap/design/roof-polygon-pitches.md`): the byte-identity law.
 *
 * A plan that writes no `edges` parses, resolves, draws, describes and lints exactly as before the form
 * existed. The rows are every top-level example and `test/tables/roof-edges-plans.ts`: the `polygon`
 * spelling bare and with a rectangle's `rise`/`ridge` planes (the rectangle path stays as written), the
 * new words spelt as names (`edges` is unreserved, `eave` and `verge` are no keywords), a malformed
 * `polygon` roof line, and statements that start with `edges` on the line after a roof (a reassignment
 * and a component call): the clause is read only on the roof's line and never before `=` or `(`.
 *
 * Each digest is {@link allStoreysDigestWithDiagnostics} (every storey's SVG, `describe()`, `lint()` and
 * `compile().diagnostics`), **measured against `src/` at `0c5ac5961`** (`main` before the form), that
 * tree's compiler handed this suite's own digest body and these very rows (`test/helpers/roof-edges-law.ts`).
 *
 * One row moved, and on purpose: `inline:malformed-polygon-roof` (`roof polygon … foo`). Its parse error's
 * `expected` list (card AF4: what the grammar would have read there) now names `edges`, because after a
 * `polygon` ring that word is legal. The swap-back below takes it out of every `expected` list and gets
 * `0c5ac5961`'s digest back, so nothing else moved. The spec cuts C3 and C6a are already on `main`
 * (`f64878815`, before `0c5ac5961`), so `examples/parametric.arch` is the same on both sides; this PR's
 * spec text, the `edges` words on the roof line, is prose that no plan reads.
 *
 * A digest here moving is a finding to explain before it is a diff to re-measure.
 */

import { withoutExpect } from "./helpers/without-expect.js";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe as suite, expect, it } from "vitest";
import { compile, describe as describePlan, lint } from "../src/index.js";
import { makeNodeWorld } from "../src/cli/io.js";
import { parse } from "../src/parser.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { type CompilerApi, allStoreysDigestWithDiagnostics } from "./helpers/byte-identity-digest.js";
import { roofEdgesLawRows } from "./helpers/roof-edges-law.js";
import { WHOLE } from "./corpus-digests/whole.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const API: CompilerApi = { compile, describe: describePlan, lint };

/** Measured at `0c5ac5961` (see the header): `[digest, row]`. */
const BASELINE: [string, string][] = WHOLE.digestFirst([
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
  "examples/turning-stair.arch",
  "examples/two-bed.arch",
  "examples/two-storey.arch",
  ["inline:polygon", WHOLE.of("inline:legacy-polygon")],
  ["inline:polygon-rise", "94ca7c5a7baff9ee7ce3ade1a6e19a6abbd1bbec566f2ebadac1198da1c699b0"],
  ["inline:polygon-ridge", "4388091732654fb18754765112911c72df6f4f21448e02f0928d37e9719714e1"],
  // RM9.637b (was d6345bf3). The tied 15% edit spanned the Verge/Edges split at x=3000 and made Edges unreachable.
  // RM9.675 (was 5c1596b3). Hint only for the Verge/Edges split between the jambs.
  // RM9.718 (was f5394147). W_HABITABLE_NO_WINDOW hint only.
  // RM9.952 (was b4bea3da): `W_BOUNDARY_NO_WALL` first hint only.
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 6cdbb578).
  // RM9.909 (was 6cdbb578). W_BOUNDARY_NO_WALL measures to the wall faces.
  // RM9.905 (was a3fd31a1): W_HABITABLE_NO_WINDOW hint and JSON fix only.
  ["inline:edge-words-as-names", "dc258a5e9367521b007991d696826653e6063792a0451bb07b0c36842f738895"],
  ["inline:malformed-polygon-roof", "0ba7ac9520c0538791f1ada59975a6ffa60a0f56600db556dec8e47617a0967d"],
  ["inline:edges-reassigned-after-roof", "e8c0df8662be99885eecfd517004d11f92da09f79aca00df469af5637acf21dd"],
  ["inline:edges-called-after-roof", "a7f4067e0f25f67889e29655a1b60749c33a9b6a0933c4423644a4ce228bd150"],
]);

/** The one moved row (see the header): its digest now, and `0c5ac5961`'s, which the swap-back recovers. */
const MOVED: Record<string, { now: string; was: string }> = {
  "inline:malformed-polygon-roof": {
    // RM9.146 (was b78391e5): its `expected` gains `roof_window`, a new statement keyword; taking it back out gives b78391e5.
    // roof status (was cf09742d): its `E_PARSE.expected` gains `status`, a new roof clause; taking it back out of every `expected` gives cf09742d.
    // AF12b (was 0dab8a13, now 2d83fe07): `expect` can start a plan statement here. Removing it from `E_PARSE.expected` restores the old digest.
    now: "2d83fe0779272121d1a8e46a56cbbfd3f59cda5a45800b92f6e50b38a1139912",
    was: "0ba7ac9520c0538791f1ada59975a6ffa60a0f56600db556dec8e47617a0967d",
  },
};

/** Does any statement of the plan, at any depth, write `edges` on a roof? */
function writesEdges(src: string): boolean {
  const seen = (x: unknown): boolean => {
    if (Array.isArray(x)) return x.some(seen);
    if (typeof x !== "object" || x === null) return false;
    const o = x as Record<string, unknown>;
    if (o.kind === "roof" && o.edges !== undefined) return true;
    return Object.values(o).some(seen);
  };
  return seen(parse(src, BUILTIN_REGISTRY).plan?.body);
}

/** {@link API} with `edges` taken out of every diagnostic's `expected` list, and `roof_window` (RM9.146) and the roof `status` clause, later words. */
const WITHOUT_NEW_WORD: CompilerApi = (() => {
  const strip = <T>(v: T): T =>
    JSON.parse(JSON.stringify(v), (k, x) =>
      k === "expected" && Array.isArray(x)
        ? x.filter((w) => w !== "edges" && w !== "roof_window" && w !== "status")
        : x,
    ) as T;
  return {
    compile: (src, opts) => {
      const out = compile(src, opts);
      return { ...out, diagnostics: strip(out.diagnostics) };
    },
    describe: (src, opts) => strip(describePlan(src, opts)),
    lint: (src, opts) => strip(lint(src, opts)),
  };
})();

const ROWS = new Map(roofEdgesLawRows(ROOT).map((r) => [r.name, r]));

suite("roof edges — the byte-identity law", () => {
  it.each([["inline:malformed-polygon-roof", "0dab8a13f7dbd3f8c2a68ebf2426651210cb06fd51ecfecd496252f08af95d65"]])(
    "%s: restores the pre-expect digest",
    (name, was) => {
      const row = ROWS.get(name)!;
      const opts = row.dir ? { world: makeNodeWorld(row.dir) } : {};
      expect(allStoreysDigestWithDiagnostics(withoutExpect(API), row.src, opts)).toBe(was);
    },
  );

  it("the table and the rows are the same set", () => {
    expect(BASELINE.map(([, name]) => name)).toEqual([...ROWS.keys()]);
  });

  it.each(BASELINE.map(([digest, name]) => [name, digest]))(
    "%s: the payload measured before the form existed",
    (name, digest) => {
      const row = ROWS.get(name)!;
      expect(writesEdges(row.src)).toBe(false);
      const opts = row.dir ? { world: makeNodeWorld(row.dir) } : {};
      const moved = MOVED[name];
      expect(allStoreysDigestWithDiagnostics(API, row.src, opts)).toBe(moved ? moved.now : digest);
      if (moved) {
        expect(digest).toBe(moved.was);
        expect(allStoreysDigestWithDiagnostics(withoutExpect(WITHOUT_NEW_WORD), row.src, opts)).toBe(moved.was);
      }
    },
    30_000,
  );
});
