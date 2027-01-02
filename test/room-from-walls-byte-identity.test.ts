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
  // RM9.1047: the library files without an element report W_EMPTY_PLAN, and its sentence, which the rows hash, changed.
  // With the old sentence put back, compile, describe and lint of all 68 examples are byte-identical. They were:
  //   lib/doors.arch  2928de3e901a805e594f4e34f83086fdbc055368af8b00649f4c165e1c5140d1
  //   lib/fixtures.arch  80a8255096c22f8c00b13eefce68f55a6e24b13213b93859d77a3050699d9987
  //   lib/furniture.arch  d580f515d7820f3c06a1e8828099e15c67248dbf43c9b0b35932b744c2be8d1c
  ["examples/lib/doors.arch", "8d4f4598786a6a64f41610da7ab246ef486d7a79dcd4c29a32813652ea484f04"],
  ["examples/lib/fixtures.arch", "22665aaea8187ba5e08b1b0e7bf641db864c3c4da8dcff95ce1f9ef85d356952"],
  ["examples/lib/furniture.arch", "3d0bb5b94d7cd48ce925aaf3819d5094221e7dfe614774e57d456eccc5be6ac3"],
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 3a844229).
  ["examples/showcase/cafe-bakery.arch", "3d356dd160692cb5bcb6d224decbc5d2942f6716a337da9af70c6c8c36843061"],
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 6207c9e5).
  ["examples/showcase/city-apartment.arch", "444572d097007f97380e866d761c741d4dab1a7933f937bef3d4b4fe28eb08c1"], // RM9.949 (was 6207c9e5): a sliding door is read by its one moving panel, or the example door changed
  // RM9.820: overall size rounded to 0.01 mm (was 54b6ba7a).
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 54b6ba7a).
  ["examples/showcase/courtyard-home.arch", "3ee920b7ff1c490d74d494e09344640dfae8fe81ba77095162e84f8fd7194de5"],
  // RM-D488: `detourRatio` counts from the door's inner wall face (was bd481bc5).
  ["examples/showcase/drafting-sheets.arch", "88193ff6fbd9f2ecb8ece0b588f61ef88ccc53651d4f9d8c1f33a2f306139d51"],
  [
    "examples/showcase/drafting-sheets.blueprint.arch",
    // RM-D488: `detourRatio` counts from the door's inner wall face (was 4609eaa9).
    "66082042f27d146247549cbc45bc933c51e8de3f7f6472d2f0944e25945fdfb1",
  ],
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 8717e952).
  ["examples/showcase/drafting-sheets.dark.arch", "4300c4feb2ce005721dae80c59f83f3e68232aba1fe86027d4ca44377bef9a10"],
  [
    "examples/showcase/drafting-sheets.materials.arch",
    // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was 2228629a).
    // RM-D488: `detourRatio` counts from the door's inner wall face (was 2228629a).
    "d32d12b44fd63b4b19cd293f6926205c6b7e492205614b702cab7ef8aa452f38",
  ],
  // RM-D488: `detourRatio` counts from the door's inner wall face (was e221a941).
  ["examples/showcase/drafting-sheets.mono.arch", "e7802f0c96bb90cafd31d1eea86db76d0922eb7675f73740e3614c4aeb7978f2"],
  [
    "examples/showcase/drafting-sheets.presentation.arch",
    // RM-D488: `detourRatio` counts from the door's inner wall face (was 07fab16b).
    "502db3c6ebce6a8da642b4820f575a883e72f14ebd77f3e0e0c5d124307eebea",
  ],
  [
    "examples/showcase/drafting-sheets.rendered.arch",
    // RM-D488: `detourRatio` counts from the door's inner wall face (was 5384ec1a).
    "1f10fe1dc6a58ff39e93a8cf7f8150e1769eb86815c5b8abe604d979b1ce8518",
  ],
  [
    "examples/showcase/drafting-sheets.theme-from.arch",
    // RM-D488: `detourRatio` counts from the door's inner wall face (was ff8b2828).
    "fd14c274fd6d9652e6f5dc76885020ac8c2617269f60e5c5f94f3d48a5a44d3a",
  ],
  [
    "examples/showcase/drafting-sheets.theme-override.arch",
    // RM-D488: `detourRatio` counts from the door's inner wall face (was b440b167).
    "9c845eb1af66b25bd1e5dcbe51339a7c14b0b6d52a96cbf4efaf220b39d598ac",
  ],
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 8ad6818c).
  ["examples/showcase/ferry-terminal.arch", "2205b0332e9c637d6545148722c10ea79f020e6533b12455ea79c486c99759bb"], // RM9.949 (was 8ad6818c)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was c40ed6c2).
  ["examples/showcase/first-room.arch", "bf9db92c3dc967b981ed21a7cc100b24e0ed076ab577400ea0bfc13535965038"],
  // RM-D488: `detourRatio` counts from the door's inner wall face (was e81ba305).
  // RM9.1103: this example's sliding door writes `slide right` (was 0716a702).
  ["examples/showcase/garden-cottage.arch", "a9e4d40ce260f402193b2af92fccde177ead280eff12cfa5ccbd20cfe9ffec2f"],
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 46676283).
  ["examples/showcase/garden-courtyard.arch", "0c25bbd8e0b022bc82be266dae1b706720844480ea4114045457984b50e5759f"], // RM9.949 (was 46676283)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was efbc2e62).
  ["examples/showcase/health-centre.arch", "5b8ba884a127609f6f511b00a9a35a6b72ef54bbb76012894c90879f420dc4ca"], // RM9.949 (was efbc2e62)
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was c0d6e21c).
  ["examples/showcase/kit-of-parts.arch", "8f54429caacc809d9c1d88fde66079a92f6a6727373a84612396d360ab8ede2c"],
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 6d11f60c).
  ["examples/showcase/kit-of-parts.inline.arch", "1db69dad750046b68d327b7db00907d035e719d0ca844180fafaea2aba701c15"],
  // RM9.1047: the library files without an element report W_EMPTY_PLAN, and its sentence, which the rows hash, changed.
  // With the old sentence put back, compile, describe and lint of all 68 examples are byte-identical. They were:
  //   showcase/lib/bathrooms.arch  586c739e8035a7139f8af511fbefb5cd37e1322943896e56c81ce703a73a58ad
  //   showcase/lib/furniture-sets.arch  9f46c15f1abb958af709acbfc5136b248ce2b4d294cc314cf32222d6105fea8c
  //   showcase/lib/kitchens.arch  821a0a3cb90eaca179be9591bf1341a36f77f52e6f9f50223165bda3672dcb30
  ["examples/showcase/lib/bathrooms.arch", "17944eb0f4846ef63979bb26c57a040f4b92235c6814caf8ae8c587ee6ae8edb"],
  ["examples/showcase/lib/furniture-sets.arch", "5ee07a40c5b0963a7e5da0a337b908c13038b766b9f5c7bf10dccda62b246983"],
  ["examples/showcase/lib/kitchens.arch", "da465eae9f0c9c19ecac6d3219d97971d26f90ba5eea0527fd8b0ad8c72fa14d"],
  // RM9.1069 (was 74b0331b): the opening over a stair is drawn over it.
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 74b0331b).
  // RM9.984: the walk from the lending hall to the children's library is held to the 555 mm between the drum and a door jamb, so its widest way is the cafe's and reads 840 (was 940); describe() only (was 74b0331b).
  // RM9.984: the walk to the children's library reads 840 mm, held by the drum and a door jamb; RM-D488: `detourRatio` counts from the door's inner wall face, on the tree joined with the third batch's paint order (RM9.1069) (was 5aef2071).
  ["examples/showcase/library-pavilion.arch", "50482898272541525a6b021f0082582f9848e71c67e4da5f6fd2fe00dbe7fef7"],
  // RM-D488: `detourRatio` counts from the door's inner wall face (was bd0627e9).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was ba42ffd0).
  ["examples/showcase/renovation.arch", "0a74a07ed0d4ac4803b4590bdc02bb8548fd148f2794540db60bb6e5bf86153d"], // RM9.949 (was bd0627e9)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 5530f616).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 6474ac66).
  ["examples/showcase/riverside-house.arch", "034f453d1af55bbf93294741788092c06978b23c1b804887bf8f4d1372f664b6"], // RM9.949 (was 5530f616)
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 455d3204).
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 455d3204).
  ["examples/showcase/row-houses.arch", "87e214fb32a5ca6301fbea8c26eb930eeef6db0667769d5e733783171c7fc33e"],
  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was 2e29f99c).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 8150b7f3).
  ["examples/showcase/studio-office.arch", "402a3db7d23514b14901cd5dafeca8f2de5889178db8634a45d0e86020ebfd40"], // RM9.949 (was 8150b7f3)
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
