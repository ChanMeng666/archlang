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

import { withoutExpect } from "./helpers/without-expect.js";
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
  // RM1.5b: a printed negative half rounds away from zero (was d58d9138)
  ["inline:gable-storey", "5d8b2f7df7a4304c4b8b85769026c884aa4ac046b147d4f183944c005682381f"],
  // RM1.5b: a printed negative half rounds away from zero (was 07157653)
  ["inline:gable-lined", "9e0fa581f237fcc306568f1bd7c9fe3e2b9c78b5738a0ce596d8656e99337bcc"],
  // RM1.5b: a printed negative half rounds away from zero (was 734b2587)
  ["inline:gable-collar", "c86d84110f5d459298754b46a47428bd9b0074067cdb8d6b668935d0c2ead02c"],
  // RM1.5b: a printed negative half rounds away from zero (was 75fd2b25)
  ["inline:gable-own-slope", "718ff32e38b6626ec437483b98c06106325b6b87b4a5453f1657916d2b89e289"],
  ["inline:gable-polygon", "090d7122e1677a4df0d5bb3332b1a234695d0cee84f6e3f4054c445cb8df5e50"],
  // RM1.5b: a printed negative half rounds away from zero (was e584eb99)
  // RM9.667: round deducted stamps once (was dea95406).
  // RM9.718 (was b5499751). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 13dc1732). W_HABITABLE_NO_WINDOW hint only.
  ["inline:gable-about-origin", "fe901bf481d5ec3100ab6cc2ff0a2beb3f3a190678c21c00fdb3b75007f0445c"],
  // RM1.5b: a printed negative half rounds away from zero (was 35f0bbb7)
  ["inline:mono", "73abf01b131cb0a9122215e6cfb1e01deda25b9b88594eb97c2d1831dc38d7d7"],
  // RM1.5b: a printed negative half rounds away from zero (was 17f31151)
  ["inline:edges", "182f2ac5e435a6402a0678e2f0435ecac8596c69b340e9675c523596619bcd4d"],
  ["inline:refused-kneewall", "d03bc482c95f0ee825c2654e1ebb38356dc5b2a534092a79a4a47a1e883cd76a"],
  // RM9.464 (was 5375457d): only the refusal's sentence moved, "must lie above `ceiling`" to "must lie no lower than `ceiling`"; swapping it back gives 5375457d
  ["inline:refused-collar", "87845ec0804fe613a259c85994fb486b7365eaa44a06eea0cf569c9fe8d906ce"],
  // RM1.5b: a printed negative half rounds away from zero (was ed45a12b)
  ["inline:side-words-as-names", "21f0447f0710aa8d2b41bfd2506668cef297f6bdd094b2a00134970dcf881035"],
  // RM1.5b: a printed negative half rounds away from zero (was 62e37296)
  ["inline:up-reassigned-after-roof", "63d1abf459b9126a52b9ffc995cfeadfea79d67743c3a398b70bf17bc9f42625"],
  // RM1.5b: a printed negative half rounds away from zero (was 011252d3)
  ["inline:verge-called-after-roof", "0feb5444c15793dd04133ef4e3b0b8c7149cbeaaf825145c26245f7752644176"],
  // AF12b (was e88453df, now a5814a16): `expect` can start a plan statement here. Removing it from `E_PARSE.expected` restores the old digest.
  ["inline:malformed-after-gable", "a5814a161103620914c460d3c86b849fe72c3715edd5a8b53577d31c89984090"],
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
  it.each([["inline:malformed-after-gable", "e88453dfee722df2d3922fe0a386885f4f5bab7768e549af3ba707cfa16c6bec"]])(
    "%s: restores the pre-expect digest",
    (name, was) => {
      const row = ROWS.get(name)!;
      const world = row.dir ? makeNodeWorld(row.dir) : undefined;
      expect(liningDigest(withoutExpect(API), row.src, world)).toBe(was);
    },
  );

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
