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
  ["examples/showcase/cafe-bakery.arch", "3a844229d1e0550b90d6528e2f7e7c0f2dfd312fe2914c4114a0239e4b77ccdd"],
  ["examples/showcase/city-apartment.arch", "8632c738d53215c164f0589b201a261a5944e8d22d114410d5e315fd244d7551"], // RM9.949 (was 6207c9e5): a sliding door is read by its one moving panel, or the example door changed
  // RM9.820: overall size rounded to 0.01 mm (was 54b6ba7a).
  ["examples/showcase/courtyard-home.arch", "e5e87768a201d7b20670bf9acb00e06017f1c266a720a4a3fe8f9295d80e6d23"],
  ["examples/showcase/drafting-sheets.arch", "bd481bc5de3a8c8571d4d3f420084f5a53f819024856d039d1ebb07c62807b08"],
  [
    "examples/showcase/drafting-sheets.blueprint.arch",
    "4609eaa960e496033ecefea964bd7a55b789bb29d3c122d7917b8ee26d20d9d8",
  ],
  ["examples/showcase/drafting-sheets.dark.arch", "8717e952b31659d7e7f350541595a30fe397b3c2c322978240997c9a0b28ebc6"],
  [
    "examples/showcase/drafting-sheets.materials.arch",
    // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was 2228629a).
    "4b92bb179fe78efdc1be59b039e157cc681418b8e6d9b5bf35835cac5a18185f",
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
  ["examples/showcase/ferry-terminal.arch", "71faf3563dedb79ddc2757e5a8a5e7d0ae5d05f2fe5bcd619c787153eba54c79"], // RM9.949 (was 8ad6818c)
  ["examples/showcase/first-room.arch", "c40ed6c26ab5ecdd53481ba1ce3a0861eb43bd0fa0231fd958145daa186b744f"],
  ["examples/showcase/garden-cottage.arch", "e81ba305fbf00ebd946e63551204c346865ca3084b739aba9979c1b42244fd21"],
  ["examples/showcase/garden-courtyard.arch", "dca35fdaae186c69c572b2d37e059083c81a1381e67968b3112393e730638ec7"], // RM9.949 (was 46676283)
  ["examples/showcase/health-centre.arch", "30457140816ac6837e4ea03a86318c6e46e69cb9accca84d2078d2ccf440b8be"], // RM9.949 (was efbc2e62)
  ["examples/showcase/kit-of-parts.arch", "c0d6e21c8d5837f776122e9d98d46ea9206b3415e2543c82b17fc0a3a6abaaf1"],
  ["examples/showcase/kit-of-parts.inline.arch", "6d11f60c8f66bbae71ce6d966be418b40a5edf19c0fb141e42679e6cae36ffe8"],
  // RM9.1047: the library files without an element report W_EMPTY_PLAN, and its sentence, which the rows hash, changed.
  // With the old sentence put back, compile, describe and lint of all 68 examples are byte-identical. They were:
  //   showcase/lib/bathrooms.arch  586c739e8035a7139f8af511fbefb5cd37e1322943896e56c81ce703a73a58ad
  //   showcase/lib/furniture-sets.arch  9f46c15f1abb958af709acbfc5136b248ce2b4d294cc314cf32222d6105fea8c
  //   showcase/lib/kitchens.arch  821a0a3cb90eaca179be9591bf1341a36f77f52e6f9f50223165bda3672dcb30
  ["examples/showcase/lib/bathrooms.arch", "17944eb0f4846ef63979bb26c57a040f4b92235c6814caf8ae8c587ee6ae8edb"],
  ["examples/showcase/lib/furniture-sets.arch", "5ee07a40c5b0963a7e5da0a337b908c13038b766b9f5c7bf10dccda62b246983"],
  ["examples/showcase/lib/kitchens.arch", "da465eae9f0c9c19ecac6d3219d97971d26f90ba5eea0527fd8b0ad8c72fa14d"],
  // RM9.1069 (was 74b0331b): the opening over a stair is drawn over it.
  ["examples/showcase/library-pavilion.arch", "5aef2071b8e69a6e3f1fc0fc4bd4ecd84f0fed8b2053d2b0eb9558044be310c6"],
  ["examples/showcase/renovation.arch", "ba42ffd0a45f6bba21a1b9edce7547bfe157e6b1f5499ef8b210d4d7e2c0b94a"], // RM9.949 (was bd0627e9)
  ["examples/showcase/riverside-house.arch", "6474ac66c15c34da470f7b5793311f539a9ca777a0f1789eb39493d542106d0b"], // RM9.949 (was 5530f616)
  ["examples/showcase/row-houses.arch", "455d3204b88365cb11b4a72b5f73e5e46e390c689593815902c6103c76e5596a"],
  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was 2e29f99c).
  ["examples/showcase/studio-office.arch", "94d6d3bc9510230059ef2bda7f39093a9df35f19a3ef84819e98fc794c092291"], // RM9.949 (was 8150b7f3)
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
