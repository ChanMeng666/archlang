/**
 * RM9.702. The clear-room law already checks lawDigest (SVG, Scene, diagnostics,
 * describe, lint and evaluation steps) on every top-level example. Complete
 * that same law for all the example subdirectories without running the top
 * level twice. Measured on b92e0bc14 with the same world per example.
 * The row-houses case was remeasured on 7a0441a00 after RM9.683.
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
  ["examples/showcase/courtyard-home.arch", "57a6b4b2521b369341190abb2822fa4d49ce9fc23744c2b9b68177d2d5349169"],
  ["examples/showcase/drafting-sheets.arch", "bb8c5e85c6d0eefb428b7583d2345900112952afb2a0c1e9686c7e3cd1470424"],
  [
    "examples/showcase/drafting-sheets.blueprint.arch",
    "b2988461623cabfa38d5d7c7b9ecc4b77f4b04bd5528f3c3f1c7c8ecd662f211",
  ],
  ["examples/showcase/drafting-sheets.dark.arch", "bd1330575c25f1cff14543a375e09d6ed5dedd0f96642ea26cf2948aa046c0a4"],
  [
    "examples/showcase/drafting-sheets.materials.arch",
    "6ffbd3b0afb82a403873a240e42a161fe140eea44bd7cc086c2f1046168faf7b",
  ],
  ["examples/showcase/drafting-sheets.mono.arch", "b0af48ea3846bc5ec458f34f07880a30a9e6d521c7694224d6d49d16cfd8e9f6"],
  [
    "examples/showcase/drafting-sheets.presentation.arch",
    "23117d9df7821b43eb842a7bd84a0f5b7839d6957c03c6af83ffc858eb036978",
  ],
  [
    "examples/showcase/drafting-sheets.rendered.arch",
    "5fd2ac7dcd0b667a1333b5fd154bfbf8152439e61dd6a32979fa69db44aff2b5",
  ],
  [
    "examples/showcase/drafting-sheets.theme-from.arch",
    "29587ea9a575bf4676fb625de6714e15de954831718176a773623b96c8f0fdf4",
  ],
  [
    "examples/showcase/drafting-sheets.theme-override.arch",
    "df84c80436b5ac94330bcfc2b274c7adf3cd0a8ce1adf095cdf83e4a1b1fcfea",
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
  ["examples/showcase/library-pavilion.arch", "58e1a9893d11a9bebe63887416e736b354b09ff3f6fe37a4c4b345f9cfd014c4"],
  ["examples/showcase/renovation.arch", "bd0627e9b408c03868560ba4a2508c56db91fa9528c15e92d37955aa013d4b54"],
  ["examples/showcase/riverside-house.arch", "5530f616ccc513d94e65069e678df987850905dccd781ac98425fa33b4b35b5d"],
  // RM9.683 charges each extra collinear face on merge and read: 2 × (14 + 26) = 80 more steps.
  // Only steps changed. Previous digest: 82589097a1ea6620b0595f394bf4e7afdbe2fb93f350d9ee781dc349025a1580
  ["examples/showcase/row-houses.arch", "2c49e61a6390ed3f1f93eb4a9db025d2c4f4f93165f85d54f6b32fa99cef2ac2"],
  ["examples/showcase/studio-office.arch", "8150b7f388a1e1b03126ca900fe763a122f04357a425cfff2a1aab2a8e3288f4"],
];

it("covers the entire examples tree together with the clear-room law", () => {
  const rootRows = roomClearLawRows(ROOT)
    .map((r) => r.name)
    .filter((n) => n.startsWith("examples/"));
  const paths = corpusFiles({ dirs: ["examples"] });
  expect([...rootRows, ...subdirectories.map(([name]) => name)].sort()).toEqual(paths.sort());
});

it.each(subdirectories)("%s keeps its pre-inference drawing, analyses and steps", (name, digest) => {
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
});
