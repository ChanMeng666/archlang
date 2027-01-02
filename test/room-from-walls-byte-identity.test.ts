/**
 * RM9.702. The clear-room law already checks lawDigest (SVG, Scene, diagnostics,
 * describe, lint and evaluation steps) on every top-level example. Complete
 * that same law for all the example subdirectories without running the top
 * level twice. Measured on main at c2530c28cc38a9fe687ca706f669f84ff6177678
 * with one world per example. If other changes on main affect a drawing,
 * remeasure it in a clean checkout of main. Never take the expected digest
 * from the branch under test.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { corpusFiles, REPO_ROOT as ROOT } from "./helpers/corpus.js";
import { expect, it } from "vitest";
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

const stepsOf = (src: string, world: World | undefined): number => {
  clearResolveCache();
  const { plan: ast } = parse(src, BUILTIN_REGISTRY);
  if (!ast) throw new Error("Example did not parse");
  const w = world ?? NULL_WORLD;
  return evaluationSteps(resolveAll(link(ast, w, BUILTIN_REGISTRY).plan, BUILTIN_REGISTRY, w));
};

const subdirectories: [string, string][] = [
  ["examples/lib/doors.arch", "2928de3e901a805e594f4e34f83086fdbc055368af8b00649f4c165e1c5140d1"],
  ["examples/lib/fixtures.arch", "80a8255096c22f8c00b13eefce68f55a6e24b13213b93859d77a3050699d9987"],
  ["examples/lib/furniture.arch", "d580f515d7820f3c06a1e8828099e15c67248dbf43c9b0b35932b744c2be8d1c"],
  ["examples/showcase/cafe-bakery.arch", "3a844229d1e0550b90d6528e2f7e7c0f2dfd312fe2914c4114a0239e4b77ccdd"],
  ["examples/showcase/city-apartment.arch", "6207c9e5edf5c3c671e58089a28956019e7b53653a1601525fc4b7d3ad26b6e4"],
  ["examples/showcase/courtyard-home.arch", "54b6ba7a09bdcba4ad90ac70e1d899c0421a1193e6a9558db74be2faaa7031e8"],
  ["examples/showcase/drafting-sheets.arch", "bd481bc5de3a8c8571d4d3f420084f5a53f819024856d039d1ebb07c62807b08"],
  [
    "examples/showcase/drafting-sheets.blueprint.arch",
    "4609eaa960e496033ecefea964bd7a55b789bb29d3c122d7917b8ee26d20d9d8",
  ],
  ["examples/showcase/drafting-sheets.dark.arch", "8717e952b31659d7e7f350541595a30fe397b3c2c322978240997c9a0b28ebc6"],
  [
    "examples/showcase/drafting-sheets.materials.arch",
    "2228629adbdd0f16333af23e3be219dcb7be2af4c1517961ad8d1ee206d7beef",
  ],
  ["examples/showcase/drafting-sheets.mono.arch", "e221a941eb2abe690dfb4a46d517feb11ff5d2b77da33e62dff0740ad609664e"],
  [
    "examples/showcase/drafting-sheets.presentation.arch",
    "07fab16b1f3ebb23b17a0baf90a6db8c62e52973721925dea962eb8fc162164b",
  ],
  [
    "examples/showcase/drafting-sheets.rendered.arch",
    "5384ec1ade7c66970f823e2d38e0f10462b892b914f839981b22f33659b469c4",
  ],
  [
    "examples/showcase/drafting-sheets.theme-from.arch",
    "ff8b2828f7ae8e5c1b3ac45ec307ae67d64cd141a0c4a915ab3cc0aea287518a",
  ],
  [
    "examples/showcase/drafting-sheets.theme-override.arch",
    "b440b16760f28cda0aacc4d5c3b890577252b317f68233c9fc4285e3df603f75",
  ],
  ["examples/showcase/ferry-terminal.arch", "8ad6818cdc90aae5635a3205fe621ac36c265d8b23f731e444d35c3a3cb6c88c"],
  ["examples/showcase/first-room.arch", "c40ed6c26ab5ecdd53481ba1ce3a0861eb43bd0fa0231fd958145daa186b744f"],
  ["examples/showcase/garden-cottage.arch", "e81ba305fbf00ebd946e63551204c346865ca3084b739aba9979c1b42244fd21"],
  ["examples/showcase/garden-courtyard.arch", "46676283c8c70ba2648936250373aef4c2945944db7dd6f1357c79f38e2d71f1"],
  ["examples/showcase/health-centre.arch", "efbc2e627a5c74ebcfa07c4098f7211ec47390ac7f70e1e59ad3b4189f7d5175"],
  ["examples/showcase/kit-of-parts.arch", "c0d6e21c8d5837f776122e9d98d46ea9206b3415e2543c82b17fc0a3a6abaaf1"],
  ["examples/showcase/kit-of-parts.inline.arch", "6d11f60c8f66bbae71ce6d966be418b40a5edf19c0fb141e42679e6cae36ffe8"],
  ["examples/showcase/lib/bathrooms.arch", "586c739e8035a7139f8af511fbefb5cd37e1322943896e56c81ce703a73a58ad"],
  ["examples/showcase/lib/furniture-sets.arch", "9f46c15f1abb958af709acbfc5136b248ce2b4d294cc314cf32222d6105fea8c"],
  ["examples/showcase/lib/kitchens.arch", "821a0a3cb90eaca179be9591bf1341a36f77f52e6f9f50223165bda3672dcb30"],
  // RM9.984: the walk from the lending hall to the children's library is held to the 555 mm between the drum and a door jamb, so its widest way is the cafe's and reads 840 (was 940); describe() only (was 74b0331b).
  ["examples/showcase/library-pavilion.arch", "d9a6146f515109b0ef39f448b26e832f01765729c3d7a1091cd56029a9bcfe33"],
  ["examples/showcase/renovation.arch", "bd0627e9b408c03868560ba4a2508c56db91fa9528c15e92d37955aa013d4b54"],
  ["examples/showcase/riverside-house.arch", "5530f616ccc513d94e65069e678df987850905dccd781ac98425fa33b4b35b5d"],
  ["examples/showcase/row-houses.arch", "455d3204b88365cb11b4a72b5f73e5e46e390c689593815902c6103c76e5596a"],
  ["examples/showcase/studio-office.arch", "8150b7f388a1e1b03126ca900fe763a122f04357a425cfff2a1aab2a8e3288f4"],
];

it("covers the entire examples tree together with the clear-room law", () => {
  const rootRows = roomClearLawRows(ROOT)
    .map((r) => r.name)
    .filter((n) => n.startsWith("examples/"));
  const paths = corpusFiles({ dirs: ["examples"] });
  expect([...rootRows, ...subdirectories.map(([name]) => name)].sort()).toEqual(paths.sort());
});

it.each(subdirectories)(
  "%s keeps its pre-inference drawing, analyses and steps",
  { timeout: 60_000 },
  (name, digest) => {
    const file = join(ROOT, name);
    const src = readFileSync(file, "utf8");
    expect(src).not.toMatch(/from\s+walls\s+at\b/);
    // lawDigest asks for the same uncached drawing twice (Scene and SVG).
    // Use one fresh compile per file for both, keeping the pinned payload.
    const world = makeNodeWorld(dirname(file));
    const drawing = compile(src, { noCache: true, world });
    expect(drawing.errors).toEqual([]);
    const api: LawApi = { compile: () => drawing, describe: describePlan, lint, stepsOf };
    expect(lawDigest(api, src, world)).toBe(digest);
  },
);
