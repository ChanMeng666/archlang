/**
 * Card AF9 (moves and skeletons for refused openings and blocked doorways): the byte-identity law.
 *
 * AF9 attaches fixes to five codes (`E_OPENING_NIB`, `E_OPENING_HOST_AMBIGUOUS`,
 * `E_OPENING_NO_SHARED_WALL`, `E_OPENING_DATUM`, `W_DOORWAY_BLOCKED`), corrects the hints of the
 * first and of a window's third (findings F1, F2), charges its search on those refusal paths alone,
 * and carries the lead clause of a literal position on the IR as `_lead`, which nothing draws or
 * reports. So a plan that raises none of the five resolves, draws, describes and lints exactly as
 * before, down to its Scene and its steps, in the accessibility profile and on the circulation
 * overlay too.
 *
 * Two halves:
 * - The rows of the widest law the repository has (`stairLawRows`, `test/helpers/block-stair-law.ts`)
 *   are already pinned with this very body by `test/block-stair-byte-identity.test.ts`; here only
 *   which of them raise one of the five is pinned ({@link RAISING}), so a plan that starts or stops
 *   raising one is a finding, not a silent move.
 * - The near misses of AF9's paths ({@link AF9_NEAR_MISS}, `test/helpers/opening-moves.ts`): each
 *   passes a check a refusal or the warning forks from, at its edge. Each digest is
 *   {@link stairLawDigest}, **measured against `src/` at `4e514311`** (`main` before AF9), that tree
 *   extracted by `git archive` and handed this body; the branch measures the same.
 *
 * The rows AF9 moves by design, the step-digesting rows of failing plans and `lint()` of the plans
 * the warning fires on, are named in the PR with their swap-back.
 */

// Room labels now use net area. Restoring the previous stamps and sheet note recovers the preceding drawing pins.
import { resolveAll } from "../src/resolve-full.js";
import { describe as suite, expect, it } from "vitest";
import { compile, describe, lint } from "../src/index.js";
import { makeNodeWorld } from "../src/cli/io.js";
import { clearResolveCache } from "../src/ir.js";
import { evaluationSteps } from "../src/ir/side-table-reads.js";
import { link } from "../src/import.js";
import { parse } from "../src/parser.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { NULL_WORLD, type World } from "../src/world.js";
import { type StairLawApi, stairLawDigest, stairLawRows } from "./helpers/block-stair-law.js";
import { AF9_CODES, AF9_NEAR_MISS, AF9_PLANS } from "./helpers/opening-moves.js";
import { ROOT } from "./helpers/rectilinear-rooms-law.js";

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

/** The five codes a plan raises: compile, and lint under both profiles (the law hashes both). */
function raised(src: string, world: World | undefined): string[] {
  const o = world ? { world } : {};
  const ds = [
    ...compile(src, { noCache: true, ...o }).diagnostics,
    ...lint(src, o),
    ...lint(src, { ...o, profile: "accessibility-advisory" }),
  ];
  return [...new Set(ds.flatMap((d) => (d.code && AF9_CODES.has(d.code) ? [d.code] : [])))].sort();
}

/** The law rows that raise one of the five, and which: the rows AF9 may move. */
const RAISING: [string, string[]][] = [
  // `W_DOORWAY_BLOCKED` under `accessibility-advisory` only (its 450 mm landing), but for off-path-bypass.
  // `examples/courtyard-family.arch` left this list in SR7.74a: its pergola, which stood 100 mm too
  // close to the bedroom's garden door, moved off the overall chain and so off that landing.
  ["examples/hillside-villa.arch", ["W_DOORWAY_BLOCKED"]],
  ["examples/laneway-house.arch", ["W_DOORWAY_BLOCKED"]],
  ["examples/relational.arch", ["W_DOORWAY_BLOCKED"]],
  ["examples/tiny-house.arch", ["W_DOORWAY_BLOCKED"]],
  ["test/fixtures/off-path-bypass.arch", ["W_DOORWAY_BLOCKED"]],
  ["test/walls-from-rooms/relational.arch", ["W_DOORWAY_BLOCKED"]],
  ["inline:door-refusals", ["E_OPENING_DATUM", "E_OPENING_NIB"]],
];

/** Measured at `4e514311` with this body: `[digest, row]`. */
const BASELINE: [string, string][] = [
  ["0055b3db0eae04a158fa042dd0b79e8535fc80bc39657044a0ba17d50be94296", "inline:af9-nib-exact"],
  ["8ba988b79ce3ada1e4f4d543d35273ea5edcac41a906bbd6ba5344196277229a", "inline:af9-flush-jamb"],
  ["561e8848a8da4eb84ba181e8b2bae8349b3acd5dfd7a300d9d0e6c8172d04d69", "inline:af9-tee-bays"],
  ["0213e2ca2996c8929559d6d1da0b2c981397fccc5cfc67078efbb0d8c9ea50d8", "inline:af9-edge-two-walls"],
  // RM-D488: `detourRatio` counts from the door's inner wall face (was b4b65d91).
  ["0ca0ca15d85887cb9adfd2b2b804fe02cf5271482e3d75234eedc9377a9c801f", "inline:af9-edge-exterior"],
  ["9f764bb379ed37d097257b44ef1cd07dcf4d36f6766523defd86a379cec070a2", "inline:af9-datum-through-end"],
  ["1c64135d994348595828b6ab010463045a65cb4f87aaf4811c91ffabc81a6aad", "inline:af9-one-exterior-edge"],
  ["91f2d13ac445d2053a79d6c3b89b3c858fb0ab9a2f4c264cbc29d625e9d9927b", "inline:af9-doorway-clear"], // RM9.552: door hints offer only what fits (was 7ab41bae). RM9.496: swing gap wording (was 6637eb23). RM9.777: under the 900 mm minimum the hint widens both doors, for door `d` at 960 mm would stand partly behind the wc (was 469fea8494b7f6af8a442c3c37d38e657a8f78802ca84747b629f2f2ed1900c1).
  ["2ed75e5a63f9566a9024df4167bc76f505aa08ce94518ce48475b15687ffcd4e", "inline:af9-placed-relational"],
];

const worldOf = (dir: string | undefined): World | undefined => (dir ? makeNodeWorld(dir) : undefined);

suite("AF9: the byte-identity law", () => {
  const ROWS = stairLawRows(ROOT);
  it("the pinned raising rows are rows of the law", () => {
    expect(RAISING.map(([n]) => n).filter((n) => !ROWS.some((r) => r.name === n))).toEqual([]);
  });

  it.each(ROWS.map((r) => [r.name, r] as const))(
    "%s raises exactly the pinned ones of the five",
    (name, r) => {
      expect(raised(r.src, worldOf(r.dir))).toEqual(RAISING.find(([n]) => n === name)?.[1] ?? []);
    },
    30_000,
  );

  it("the premise can fail: the same check sees each of the design's plans raise its code", () => {
    expect(raised(AF9_PLANS.nib, undefined)).toEqual(["E_OPENING_NIB"]);
    expect(raised(AF9_PLANS.blocked, undefined)).toEqual(["W_DOORWAY_BLOCKED"]);
  });

  it("the table pins every near miss, and no near miss raises one of the five", () => {
    expect(BASELINE.map((b) => b[1])).toEqual(AF9_NEAR_MISS.map((r) => r.name));
    expect(AF9_NEAR_MISS.filter((r) => raised(r.src, undefined).length > 0).map((r) => r.name)).toEqual([]);
  });

  it.each(BASELINE)("%s %s", (digest, name) => {
    const row = AF9_NEAR_MISS.find((r) => r.name === name)!;
    expect(stairLawDigest(API, row.src, undefined)).toBe(digest);
  });
});
