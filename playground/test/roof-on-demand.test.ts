/**
 * What only a plan with a `roof`, an island with a `seating` clause (`src/elements/seating.ts`), a tall cabinet with
 * `sections` (`src/elements/cabinet-sections.ts`), a shower with a `drain` (`src/elements/shower-drain.ts`) or a piece drawn from its `back` line (`src/elements/back-line.ts`), runs is not in the compiler chunk but in the opening reader's (`src/elements/roof-body.ts`,
 * `src/elements/roof-window-body.ts`, `playground/src/opening-reader.ts`). Here the page's forwarders stand in the place
 * of those two modules, and of what other files take from `roof-edges.ts` and `geometry/roof-plane.ts`, as in the build, over every plan of the repository: one with no `roof` draws, is
 * described and is linted without the reader, and every other compile either gives what `compile()` gives or ends with
 * `OPENING_FAILED`, for a source whose words had already asked for the reader.
 */
import { readFileSync } from "node:fs";
import { dirname } from "node:path";
import { expect, it, vi } from "vitest";

vi.mock("../../src/elements/roof-body.js", () => import("../src/opening-reader.js"));
vi.mock("../../src/elements/roof-window-body.js", () => import("../src/opening-reader.js"));
vi.mock("../../src/elements/seating.js", () => import("../src/opening-reader.js"));
vi.mock("../../src/elements/shower-drain.js", () => import("../src/opening-reader.js"));
vi.mock("../../src/elements/back-line.js", () => import("../src/opening-reader.js"));
vi.mock("../../src/elements/cabinet-sections.js", () => import("../src/opening-reader.js"));
// The rest of these two is called only beside the code that loads with them.
vi.mock("../../src/elements/roof-edges.js", async (original) => {
  const { faceOrder } = await import("../src/opening-reader.js");
  return { ...(await original<typeof import("../../src/elements/roof-edges.js")>()), faceOrder };
});
vi.mock("../../src/geometry/roof-plane.js", async () => {
  const { axisRectangle, planeOf, zAt } = await import("../src/opening-reader.js");
  return { axisRectangle, planeOf, zAt };
});

import * as core from "../../src/index.js";
import { extractArchBlocks } from "../../src/markdown.js";
import { corpusFiles, walkFiles } from "../../test/helpers/corpus.js";
import { worldFor } from "../../test/helpers/world.js";
import { needsOpenings } from "../src/opening-preflight.js";
import { installOpenings, OPENING_FAILED } from "../src/opening-reader.js";

const plans: { name: string; source: string; opts: core.CompileOptions }[] = corpusFiles().map((name) => ({
  name,
  source: readFileSync(name, "utf8"),
  opts: { world: worldFor(dirname(name)) },
}));
for (const where of [
  "at (1000,1000) size 2000x1000 seating top",
  "polygon (0,0) (2000,0) (2000,900) (0,900) seating edge from (0,0) to (2000,0)",
])
  plans.push({
    name: `seated island ${where}`,
    source: `plan "P" {\n  furniture island ${where} stools 3 overhang 300 clear behind 900\n}`,
    opts: {},
  });
for (const where of [
  "worktop back (100,2500) (100,100) (3700,100) (3700,2500) depth 600 clear front 1000",
  "worktop back(700,2700) (700,700) (3700,700) depth 600 side right",
  "hutch back # the line\n (0,0) (900,0) depth 600",
  "kitchen_sink at (1500,100) size 800x600 clear front 900\n  furniture worktop back (100,100) (3700,100) depth 600",
])
  plans.push({
    name: `back line ${where}`,
    source: `plan "P" {\n  wall exterior thickness 200 { (0,0) (5000,0) (5000,4000) (0,4000) close }\n  room id=k at (0,0) size 5000x4000\n  furniture ${where}\n  furniture sofa at (900,900) size 1800x800\n}`,
    opts: {},
  });
for (const rest of ["rotate 90 drain channel top offset 100", "drain # the channel\n channel left"])
  plans.push({
    name: `drained shower ${rest}`,
    source: `plan "P" {\n  furniture shower at (100,100) size 1000x1400 ${rest}\n  legend all\n}`,
    opts: {},
  });
for (const [what, block] of [
  ["drawn", "sections height 2000 { drawer height 2000/3 oven height 2000/3 cabinet height 2000/3 }"],
  ["refused", "sections height 2000 { drawer height 300 }"],
])
  plans.push({
    name: `sectioned cabinet, ${what}`,
    source: `plan "P" {\n  furniture larder at (0,0) size 600x600 ${block}\n}`,
    opts: {},
  });
for (const path of ["README.md", "spec.llm.md", ...walkFiles("docs", (f) => f.endsWith(".md"))])
  for (const { index, source } of extractArchBlocks(readFileSync(path, "utf8")))
    plans.push({ name: `${path}#${index}`, source, opts: {} });

/** A source and what its imports may bring in, as the page's preflight reads them. */
const asks = (source: string) => needsOpenings(source) || /\bimport\b/.test(source);
function readAll({ source, opts }: (typeof plans)[number], from: typeof core = core): string {
  const { svg, diagnostics } = from.compile(source, opts);
  return JSON.stringify([svg, diagnostics, from.describe(source, opts), from.lint(source, opts)]);
}
const cold: typeof plans = [];

it("draws, describes and lints every plan with no roof without the reader, and asks for it by the word", () => {
  for (const plan of plans) {
    try {
      readAll(plan);
    } catch (error) {
      expect(error, plan.name).toBe(OPENING_FAILED);
      expect(asks(plan.source), plan.name).toBe(true);
      cold.push(plan);
    }
  }
  expect(cold.length).toBeGreaterThan(30);
  expect(cold.filter((p) => p.name.startsWith("seated island"))).toHaveLength(2);
  expect(cold.filter((p) => p.name.startsWith("back line"))).toHaveLength(4);
  expect(cold.filter((p) => p.name.startsWith("drained shower"))).toHaveLength(2);
  expect(cold.filter((p) => p.name.startsWith("sectioned cabinet"))).toHaveLength(2);
  expect(plans.length - cold.length).toBeGreaterThan(200);
}, 120_000);

it("gives what compile() gives once the reader is in", async () => {
  const body = await vi.importActual<typeof import("../../src/elements/roof-body.js")>(
    "../../src/elements/roof-body.js",
  );
  const windows = await vi.importActual<typeof import("../../src/elements/roof-window-body.js")>(
    "../../src/elements/roof-window-body.js",
  );
  const { faceOrder } = await vi.importActual<typeof import("../../src/elements/roof-edges.js")>(
    "../../src/elements/roof-edges.js",
  );
  const seats = await vi.importActual<typeof import("../../src/elements/seating.js")>("../../src/elements/seating.js");
  const lines = await vi.importActual<typeof import("../../src/elements/back-line.js")>(
    "../../src/elements/back-line.js",
  );
  const drains = await vi.importActual<typeof import("../../src/elements/shower-drain.js")>(
    "../../src/elements/shower-drain.js",
  );
  const stacks = await vi.importActual<typeof import("../../src/elements/cabinet-sections.js")>(
    "../../src/elements/cabinet-sections.js",
  );
  const planes = await vi.importActual<typeof import("../../src/geometry/roof-plane.js")>(
    "../../src/geometry/roof-plane.js",
  );
  // The same library with nothing in the modules' place.
  vi.doUnmock("../../src/elements/roof-body.js");
  vi.doUnmock("../../src/elements/roof-window-body.js");
  vi.doUnmock("../../src/elements/seating.js");
  vi.doUnmock("../../src/elements/back-line.js");
  vi.doUnmock("../../src/elements/shower-drain.js");
  vi.doUnmock("../../src/elements/cabinet-sections.js");
  vi.doUnmock("../../src/elements/roof-edges.js");
  vi.doUnmock("../../src/geometry/roof-plane.js");
  vi.resetModules();
  const whole = await import("../../src/index.js");
  installOpenings("test", {
    ...body,
    ...windows,
    ...seats,
    ...stacks,
    ...drains,
    ...lines,
    ...planes,
    faceOrder,
  } as never);
  expect(cold.length).toBeGreaterThan(30);
  for (const plan of cold) {
    core.clearCache();
    expect(readAll(plan) === readAll(plan, whole), plan.name).toBe(true);
  }
}, 120_000);
