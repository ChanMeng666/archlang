/**
 * A gable's two sides (`roof … ridge x|y pitch … [up|down|left|right [pitch …] [eaves …] [ceiling …]]…`, card
 * RM9.207, `docs/plans/product-roadmap/design/gable-sides-and-verge.md`): the byte-identity law.
 *
 * A plan that gives no side values of its own and writes no `verge` parses, resolves, draws, describes and lints exactly as before the
 * form existed. The rows are every top-level example and `test/tables/roof-sides-plans.ts`.
 *
 * Each digest is {@link liningDigest} (every storey's SVG, `describe()`, `lint()`, `compile().diagnostics`, then
 * every storey's resolved roofs, their planes included), **measured against `src/` at `7c7257f56`** (`main` before
 * the form), that tree's compiler handed that very digest body and these very rows (`test/helpers/roof-sides-law.ts`).
 *
 * No row moved for that form. RM9.367 (RM-D390) later moved the two rows marked below. `inline:malformed-after-gable` (`… eaves 2400 foo`) keeps its parse error's `expected` list too:
 * a side word is read only where it stands, as `edges` is.
 *
 * Proved able to fail: with the "equal sides meet midway" branch of `ridgeAt` dropped, `inline:gable-about-origin`
 * went red (the general formula leaves float noise beside a midpoint near 0). While the form was written, a second
 * plane that lost its `source` turned every gable row red.
 *
 * A digest here moving is a finding to explain before it is a diff to re-measure.
 */

import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe as suite, expect, it } from "vitest";
import { compile, describe as describePlan, lint, resolvePlan } from "../src/index.js";
import { makeNodeWorld } from "../src/cli/io.js";
import { parse } from "../src/parser.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { type LiningApi, liningDigest } from "./helpers/roof-lining-law.js";
import { roofSidesLawRows } from "./helpers/roof-sides-law.js";
import { LINING } from "./corpus-digests/lining.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const API: LiningApi = { compile, describe: describePlan, lint, resolvePlan };

/** Measured at `7c7257f56` (see the header): `[digest, row]`. */
const BASELINE: [string, string][] = LINING.digestFirst([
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
  ["inline:gable-storey", "d58d91382f1e7ab24dfbdc895ca0e17d0243431ad807d5587a9cbc653664ad60"],
  ["inline:gable-lined", "07157653f9b2fca10bdd457563e259dcb318cbad8cc2c058b535afc343febccd"],
  ["inline:gable-collar", "734b2587135fb5b70a4fe3fff2766f5acd96f7fface24c33c27c866b95bdf982"],
  ["inline:gable-own-slope", "75fd2b25f8e951460773aa251fb9aeebcac95275243d5e5da00e07ef3f846a60"],
  ["inline:gable-polygon", "090d7122e1677a4df0d5bb3332b1a234695d0cee84f6e3f4054c445cb8df5e50"],
  ["inline:gable-about-origin", "e584eb9903f9314e68724301fba8b9b42f51dc9f175251de77e1336154bb02b8"],
  ["inline:mono", "35f0bbb73c4ee6c2c3e030c22c6dac09a37dd2a1237fc43fdca44a2f8b37b0db"],
  ["inline:edges", "17f31151fa4260c566052116a7da9d866fba4dd17e123a8d426b4ecf67c35e0e"],
  ["inline:refused-kneewall", "d03bc482c95f0ee825c2654e1ebb38356dc5b2a534092a79a4a47a1e883cd76a"],
  // RM9.464 (was 5375457d): only the refusal's sentence moved, "must lie above `ceiling`" to "must lie no lower than `ceiling`"; swapping it back gives 5375457d
  ["inline:refused-collar", "87845ec0804fe613a259c85994fb486b7365eaa44a06eea0cf569c9fe8d906ce"],
  ["inline:side-words-as-names", "ed45a12bdec98083c3e9190d1c29afa2aec4ebc3f88e6ba40b867befc5159557"],
  ["inline:up-reassigned-after-roof", "62e37296fc0a9e427e6ec4ba31e2a29f548fd53e98f31a77937fb761a7d6fd69"],
  ["inline:verge-called-after-roof", "011252d393a7111811e1b8af6c89f7f686507d2ed49e0ca3f8037d77e243e1b4"],
  ["inline:malformed-after-gable", "e88453dfee722df2d3922fe0a386885f4f5bab7768e549af3ba707cfa16c6bec"],
]);

/** Does any statement of the plan, at any depth, give a side of a roof values of its own, or write `verge`? */
function writesSides(src: string): boolean {
  const seen = (x: unknown): boolean => {
    if (Array.isArray(x)) return x.some(seen);
    if (typeof x !== "object" || x === null) return false;
    const o = x as Record<string, unknown>;
    const planes = (o.slope ?? o.edges) as { sides?: unknown } | undefined;
    if (o.kind === "roof" && (planes?.sides !== undefined || o.verge !== undefined)) return true;
    return Object.values(o).some(seen);
  };
  return seen(parse(src, BUILTIN_REGISTRY).plan?.body);
}

const ROWS = new Map(roofSidesLawRows(ROOT).map((r) => [r.name, r]));

suite("roof sides — the byte-identity law", () => {
  it("the table and the rows are the same set", () => {
    expect(BASELINE.map(([, name]) => name)).toEqual([...ROWS.keys()]);
  });

  it.each(BASELINE.map(([digest, name]) => [name, digest]))(
    "%s: the payload measured before the form existed",
    (name, digest) => {
      const row = ROWS.get(name)!;
      expect(writesSides(row.src)).toBe(false);
      const world = row.dir ? makeNodeWorld(row.dir) : undefined;
      expect(liningDigest(API, row.src, world)).toBe(digest);
    },
    30_000,
  );
});
