/**
 * A roof's declared planes (`roof … ridge x|y | rise <side> pitch <deg> [eaves <mm>] [ceiling <mm> [flat
 * <mm>]]`, card RM9.72, `docs/plans/product-roadmap/design/sloped-ceilings.md`): the byte-identity law.
 *
 * A plan that declares no planes parses, resolves, draws, describes and lints exactly as before the
 * form existed. The rows are every top-level example and `test/tables/roof-planes-plans.ts`: both
 * legacy spellings, a named ring, the six clause words spelt as names (they are unreserved), a
 * malformed roof line, and statements that start with a clause word on the line after a roof (a
 * reassignment, `rise = 2`, and a component call, `ridge(1000)`): the clause is read only on the roof's
 * line and never before `=` or `(`, so each stays the statement it was.
 *
 * Each digest is {@link allStoreysDigestWithDiagnostics} (every storey's SVG, `describe()`, `lint()`
 * and `compile().diagnostics`), **measured against `src/` at `cbbd89dd1`** (`main` before the form),
 * that tree's compiler handed this suite's own digest body and these very rows
 * (`test/helpers/roof-planes-law.ts`).
 *
 * One row moved, and on purpose: `inline:malformed-roof` (`roof overhang 600 foo`). Its parse error's
 * `expected` list (card AF4: what the grammar would have read there) now names `ridge` and `rise`,
 * because after an outline those words are legal. Message, code, span and every other field are as
 * before; the swap-back below takes the two words out of every `expected` list and gets `cbbd89dd1`'s
 * digest back, so nothing else moved.
 *
 * Proved able to fail: with `plansAuthorHeights` planted to count every `roof` as a height clause
 * (`src/datum.ts`, the slip its "a kind that gains one moves up" comment invites), `describe()` grew
 * its heights block on every roofed plan and 40 of the 43 rows went red; the malformed row above
 * was the law's own first catch. With the clause words read by a bare keyword test (no line or
 * `=`/`(` guard), the `rise` and `ridge` after-roof rows went red. The other four words are read only
 * after a `ridge`/`rise`, which no row here may declare, so `test/roof-planes.test.ts` pins those.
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
import { roofPlanesLawRows } from "./helpers/roof-planes-law.js";
import { WHOLE } from "./corpus-digests/whole.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const API: CompilerApi = { compile, describe: describePlan, lint };

/** Measured at `cbbd89dd1` (see the header): `[digest, row]`. */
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
  ["inline:legacy-overhang", "da3f12a272ab2a835dd754e2820db0f81bfeb850d2703d4b3c194fbfaec91a70"],
  ["inline:legacy-overhang-named", "42135acb6e30f2eb249de138fab571f28cba544bc8375def4356ec2cc2d6a230"],
  "inline:legacy-polygon",
  // RM9.637b (was 0fd7a421). The tied 15% edit spanned the Flat/Rise split at x=3000 and made Rise unreachable.
  // RM9.675 (was 9de8c11a). Hint only for the Flat/Rise split between the jambs.
  // RM9.718 (was aec4551d). W_HABITABLE_NO_WINDOW hint only.
  // RM9.952 (was 6041586a): `W_BOUNDARY_NO_WALL` first hint only.
  // RM-D488: `detourRatio` counts from the door's inner wall face (was e2509db4).
  // RM9.909 (was e2509db4). W_BOUNDARY_NO_WALL measures to the wall faces.
  // RM9.905 (was 7ade458f): W_HABITABLE_NO_WINDOW hint and JSON fix only.
  ["inline:clause-words-as-names", "cebde9e623223f438705a0f6f494eb856c80046521c53f8d91eedc78575f1acc"],
  ["inline:malformed-roof", "1aec61976e74a7e19c408abd387fcb6888e5e133fe00bf722f3da55e570ba1e4"],
  ["inline:rise-reassigned-after-roof", "bebd5bdf6e8499138910db77329b799e85a0a9797f6b8b5953b4ec8740c936ff"],
  ["inline:ridge-called-after-roof", "3edb630aa0045e450cd9f747ac6ff2f1e73af6f8be93d846361942c51def8e99"],
  ["inline:words-reassigned-after-roof", "9e5e295b66757a8225947ef73c4da3cb196889c739d5afff89149bce2b02411b"],
]);

/** The one moved row (see the header): its digest now, and `cbbd89dd1`'s, which the swap-back recovers. */
const MOVED: Record<string, { now: string; was: string }> = {
  "inline:malformed-roof": {
    // RM9.146 (was 8800dbc7): its `E_PARSE.expected` gains `roof_window`, a new statement keyword; taking it back out of every `expected` gives 8800dbc7.
    // roof status (was 5a045efd): its `E_PARSE.expected` gains `status`, a new roof clause; taking it back out of every `expected` gives 5a045efd.
    // AF12b (was 88029995, now 831c58d3): `expect` can start a plan statement here. Removing it from `E_PARSE.expected` restores the old digest.
    now: "831c58d3e1ae0d09aab042c9481f9ed87c2cc7b4a372f08c52297db9bc2726e8",
    was: "1aec61976e74a7e19c408abd387fcb6888e5e133fe00bf722f3da55e570ba1e4",
  },
};

/** Does any statement of the plan, at any depth, declare roof planes? */
function declaresPlanes(src: string): boolean {
  const seen = (x: unknown): boolean => {
    if (Array.isArray(x)) return x.some(seen);
    if (typeof x !== "object" || x === null) return false;
    const o = x as Record<string, unknown>;
    if (o.kind === "roof" && o.slope !== undefined) return true;
    return Object.values(o).some(seen);
  };
  return seen(parse(src, BUILTIN_REGISTRY).plan?.body);
}

/** {@link API} with `ridge` and `rise` taken out of every diagnostic's `expected` list, and `roof_window` (RM9.146) and the roof `status` clause, later words. */
const WITHOUT_NEW_WORDS: CompilerApi = (() => {
  const strip = <T>(v: T): T =>
    JSON.parse(JSON.stringify(v), (k, x) =>
      k === "expected" && Array.isArray(x)
        ? x.filter((w) => w !== "ridge" && w !== "rise" && w !== "roof_window" && w !== "status")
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

const ROWS = new Map(roofPlanesLawRows(ROOT).map((r) => [r.name, r]));

suite("roof planes — the byte-identity law", () => {
  it.each([["inline:malformed-roof", "8802999516f18ee98019a8e338e246241d91fa6766ba398e166b1c223aadfc4e"]])(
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
      expect(declaresPlanes(row.src)).toBe(false);
      const opts = row.dir ? { world: makeNodeWorld(row.dir) } : {};
      const moved = MOVED[name];
      expect(allStoreysDigestWithDiagnostics(API, row.src, opts)).toBe(moved ? moved.now : digest);
      if (moved) {
        expect(digest).toBe(moved.was);
        expect(allStoreysDigestWithDiagnostics(withoutExpect(WITHOUT_NEW_WORDS), row.src, opts)).toBe(moved.was);
      }
    },
    30_000,
  );
});
