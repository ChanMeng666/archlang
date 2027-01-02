/**
 * `clear <W>x<D>` (RM9.87, ADR 0039): the byte-identity law.
 *
 * A plan that writes no `clear <W>x<D>` and no `faces <edge> …` room clause parses, resolves,
 * draws, describes and lints exactly as before the form existed, and spends the same steps. The
 * form forks from a rectangle room's size (the absolute and the relational path now share one
 * helper), from the room's clause reader (two new clause words), from the group resolver (a
 * hook only a `clear` room calls) and from `walls from rooms` (a check that runs only where a
 * room of the group was sized from `clear`). The rows are every top-level example and
 * `test/tables/room-clear-plans.ts`: card RM9.65's two rooms on the centrelines, a pair thickness
 * with a `keep`, a placed component (plain, `rotate 90`, `mirror x`) on one of two storeys, and
 * the two words as what they have always been (`clear` on a piece of furniture and a `dim`,
 * `faces` on a `dim`, each as a binding, `clear` as a component called on the line after a room).
 *
 * Each digest is {@link lawDigest} (every storey's SVG, `describe()`, `lint()`,
 * `compile().diagnostics`, every page's Scene and the evaluation steps), **measured against `src/`
 * at `192bbca6c`** (the tree this form was written on), that tree's compiler handed this suite's
 * own digest body and these very rows (`test/helpers/room-clear-law.ts`). Measured again at
 * `4494bda9a`, where the row `inline:the-words-on-a-room-line` was added: every digest the same.
 *
 * Proved able to fail: with the `clear` clause read wherever the word stands (the same-line
 * condition removed), `inline:the-words-as-they-were` went red and the other rows stayed green.
 * And again: with `clear` read after a `size` whenever no `=` follows, and the two words taken as
 * the room's clauses after `floor boards` whatever follows them, `inline:the-words-on-a-room-line`
 * is `E_PARSE` (a call and two board widths on a room's own line).
 *
 * RM9.700 shares these same example rows, pins and step measurements with the wall-face
 * law. Every row predates measured walls. Check this here so the full example corpus runs
 * once for both laws. Old uses of the word itself live in wall-face-byte-identity.test.ts.
 *
 * A digest here moving is a finding to explain before it is a diff to re-measure.
 */

import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe as suite, expect, it } from "vitest";
import { compile, describe as describePlan, lint } from "../src/index.js";
import { makeNodeWorld } from "../src/cli/io.js";
import { resolveAll } from "../src/resolve-full.js";
import { clearResolveCache } from "../src/ir.js";
import { evaluationSteps } from "../src/ir/side-table-reads.js";
import { link } from "../src/import.js";
import { parse } from "../src/parser.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { NULL_WORLD, type World } from "../src/world.js";
import { type LawApi, lawDigest } from "./helpers/law-digest.js";
import { roomClearLawRows } from "./helpers/room-clear-law.js";
import { SCENE_AND_STEPS } from "./corpus-digests/scene-and-steps.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

const stepsOf = (src: string, world: World | undefined): number => {
  clearResolveCache();
  const { plan: ast } = parse(src, BUILTIN_REGISTRY);
  if (!ast) return 0;
  const w = world ?? NULL_WORLD;
  return evaluationSteps(resolveAll(link(ast, w, BUILTIN_REGISTRY).plan, BUILTIN_REGISTRY, w));
};

const API: LawApi = { compile, describe: describePlan, lint, stepsOf };

/** Measured at `192bbca6c` and again at `4494bda9a` (see the header): `[digest, row]`. */
const BASELINE: [string, string][] = SCENE_AND_STEPS.digestFirst([
  "examples/accessible.arch",
  "examples/aquarium.arch",
  "examples/attached.arch",
  "examples/bungalow.arch",
  "examples/classroom-block.arch",
  "examples/clinic.arch",
  "examples/corner-cafe.arch",
  // RM9.347: courtyard-family bedroom window moved along the wall (was 143ac7b5).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 17ecb639).
  ["examples/courtyard-family.arch", "85dfe1e6fd54d43f8c738892ee2d2ca67a2692b98766e44c2202ff0d356222f1"], // RM9.949 (was 17ecb639); RM9.613: a door onto a walled-in court is no entrance (was 4491d901)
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
  // RM9.718 (was 7240cab8). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 1f9f1e73). W_HABITABLE_NO_WINDOW hint only.
  ["inline:two-rooms-by-size", "86216f73b7ea164745cb5ce8051b84cd753dee3e4b7233fd04853e88b41509ec"],
  // RM1.5b: a printed negative half rounds away from zero (was d970a356)
  // RM9.15: W_KEEP_VIOLATED suffix (was 40d23d5a).
  ["inline:pair-thickness-and-keep", "b8d00bd6d2fc3c8bfa3e9a9d20f756032a8bc55c07b2a2bc4461ad5d16fb3195"],
  // RM1.5b: a printed negative half rounds away from zero (was 6e0bab74)
  // RM9.737 hint text only (was 02acbfc8).
  // RM9.869: "a exterior wall" reads "an exterior wall", nothing else (was aedb0f3d).
  // RM9.909 (was a669cea6). W_BOUNDARY_NO_WALL measures to end-wall faces.
  ["inline:the-words-as-they-were", "2a95dc0d412a572675625f1338c9d6dbf5ced3c1d2c5256d1b846cbf76f4a146"],
  ["inline:the-words-on-a-room-line", "4aa3564cce6d5ced1e1b1e1d9832f464257f4a9abb0cc22dcdfab73af4414562"],
  // RM1.5b: a printed negative half rounds away from zero (was fc46b95c)
  ["inline:component-and-storeys", "fcd55f03540507a62798aa4e4fe41926bbcf9a9d9e289afbe094bd0458a95d84"],
]);

/** Does any room of the plan, at any depth, write `clear <W>x<D>` or a `faces` clause? */
function writesClear(src: string): boolean {
  const seen = (x: unknown): boolean => {
    if (Array.isArray(x)) return x.some(seen);
    if (typeof x !== "object" || x === null) return false;
    const o = x as Record<string, unknown>;
    if (o.kind === "room" && (o.clear !== undefined || o.faces !== undefined)) return true;
    return Object.values(o).some(seen);
  };
  return seen(parse(src, BUILTIN_REGISTRY).plan?.body);
}

const ROWS = new Map(roomClearLawRows(ROOT).map((r) => [r.name, r]));

suite("`clear <W>x<D>` — the byte-identity law", () => {
  it("the table and the rows are the same set", () => {
    expect(BASELINE.map(([, name]) => name)).toEqual([...ROWS.keys()]);
  });

  it.each(BASELINE.map(([digest, name]) => [name, digest]))(
    "%s: the payload measured before the form existed",
    (name, digest) => {
      const row = ROWS.get(name)!;
      expect(writesClear(row.src)).toBe(false);
      expect(row.src).not.toMatch(/(?:\b|\d)face[ \t]+(?:left|right)\s*\{/);
      expect(lawDigest(API, row.src, row.dir ? makeNodeWorld(row.dir) : undefined)).toBe(digest);
    },
    30_000,
  );
});
