/**
 * `floor boards` (`docs/plans/product-roadmap/design/floor-boards.md`): the
 * byte-identity law.
 *
 * A plan that writes no `floor boards <w>x<l> …` parses, resolves, draws, describes and lints exactly
 * as before the form existed. The form forks from a room's `floor` clause (the rectangle, a strip's
 * room and a placed component share it), from the scene's pattern list and from the room's
 * `drawCost` and `measures()`. The rows are every top-level example and
 * `test/tables/floor-boards-plans.ts`: the issue's two-room plan with no floor, the older floor
 * words, a strip and a component placed plain, `mirror x` and `rotate 90` with floors, and
 * `floor boards` as the bare word it has always been (an unknown floor, `W_UNKNOWN_MATERIAL`).
 *
 * Each digest is {@link allStoreysDigestWithDiagnostics} (every storey's SVG, `describe()`,
 * `lint()` and `compile().diagnostics`), **measured against `src/` at `8b1d5259`** (`main` before
 * the form, when `main` was merged in), that tree's compiler handed this suite's own digest body and
 * these very rows (`test/helpers/floor-boards-law.ts`). First measured at `a894e896`; every row moved
 * between the two `main`s (and `examples/sheet-notes.arch` changed its own text), and the same body
 * reproduces the older table there.
 *
 * Proved able to fail: with a bare `floor boards` planted to resolve as a default board field,
 * `inline:bare-boards-word` went red and the other 42 rows stayed green.
 *
 * A digest here moving is a finding to explain before it is a diff to re-measure.
 */

import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe as suite, expect, it } from "vitest";
import { compile, describe as describePlan, lint } from "../src/index.js";
import { makeNodeWorld } from "../src/cli/io.js";
import { parse } from "../src/parser.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { type CompilerApi, allStoreysDigestWithDiagnostics } from "./helpers/byte-identity-digest.js";
import { floorBoardsLawRows } from "./helpers/floor-boards-law.js";
import { WHOLE } from "./corpus-digests/whole.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const API: CompilerApi = { compile, describe: describePlan, lint };

/** Measured at `8b1d5259` (see the header): `[digest, row]`. */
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
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was e5413e84).
  ["inline:two-rooms", "6af90145b9122cbe11b5888f4ee48c239362d7e46f70e9f4fcffdd68e3d1055b"],
  // RM1.5b: a printed negative half rounds away from zero (was d63af7d6)
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was f37d57cc).
  ["inline:older-floor-words", "ec07a3e33023ab4d8e36d618a46a60c726be0f01d1b0afcd3c117c5e97caa322"],
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was a23bc33c).
  ["inline:bare-boards-word", "51ce25706bf82a25846f93b1d739498d476afe8a73fbb579e59c7c0758dcea24"],
  // RM9.718 (was 61b27526). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was d84626e6). W_HABITABLE_NO_WINDOW hint only.
  ["inline:strip-and-component", "d5143922a181ec0f84ca11ac5c1a8246a130f0f939c4776dfb87d56fb8e51df2"],
]);

/** Does any room of the plan, at any depth, write `floor boards <w>x<l> …`? */
function writesBoards(src: string): boolean {
  const seen = (x: unknown): boolean => {
    if (Array.isArray(x)) return x.some(seen);
    if (typeof x !== "object" || x === null) return false;
    const o = x as Record<string, unknown>;
    if ((o.floor as { boards?: unknown } | undefined)?.boards !== undefined) return true;
    return Object.values(o).some(seen);
  };
  return seen(parse(src, BUILTIN_REGISTRY).plan?.body);
}

const ROWS = new Map(floorBoardsLawRows(ROOT).map((r) => [r.name, r]));

suite("`floor boards` — the byte-identity law", () => {
  it("the table and the rows are the same set", () => {
    expect(BASELINE.map(([, name]) => name)).toEqual([...ROWS.keys()]);
  });

  it.each(BASELINE.map(([digest, name]) => [name, digest]))(
    "%s: the payload measured before the form existed",
    (name, digest) => {
      const row = ROWS.get(name)!;
      expect(writesBoards(row.src)).toBe(false);
      const opts = row.dir ? { world: makeNodeWorld(row.dir) } : {};
      expect(allStoreysDigestWithDiagnostics(API, row.src, opts)).toBe(digest);
    },
    30_000,
  );
});
