/** check:quick finds offline tool checks from CI suites and their source and data dependencies. */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { expect, it } from "vitest";
import {
  ALWAYS_GUARDS,
  NAMED_MAX_FILES,
  NAMED_MAX_SECS,
  offlineChecks,
  planTests,
  toolChecks,
  // @ts-expect-error Plain Node gate module.
} from "../scripts/gate-select.mjs";
// @ts-expect-error Plain Node gate module.
import { gitPaths } from "../scripts/nearest-tests.mjs";
import { withTmpDir } from "./helpers/tmp.js";

const ROOT = process.cwd();
const files: string[] = gitPaths(ROOT, "ls-files", "-z", "--cached");
type Check = { file: string; programs: string[]; why?: string };
const checks: Check[] = toolChecks(files);
const suite = (name: string) => `test/tools-${name}.test.ts`;

it("requires a CI reader for every tool directory and wires every check program into the quick plan", () => {
  const tools = files.filter((f) => /^tools\/[^/]+\//.test(f));
  for (const name of new Set(tools.map((f) => f.split("/")[1]!))) {
    const reader = suite(name);
    expect(files, name).toContain(reader);
    expect(readFileSync(reader, "utf8")).toContain(`tools/${name}/`);
  }
  const programs = tools.filter((f) => /(?:^|[/_-])check(?:[_.-])/.test(f) && /\.(mjs|py)$/.test(f));
  expect(programs.length).toBeGreaterThan(0);
  expect(checks.flatMap((c) => c.programs).sort()).toEqual(programs.sort());
  for (const { file, programs } of checks) {
    const text = readFileSync(file, "utf8");
    for (const program of programs.filter((p) => p.endsWith("/check.mjs"))) {
      const entries = [...text.matchAll(/(?:from\s*|entryPoints:\s*\[\s*)["'](?:\.\.\/)?([^"']+)["']/g)];
      expect(
        entries.map((m) => m[1]),
        file,
      ).toContain(program);
    }
  }
});

const stair = suite("stair-elevations");
const near = "packages/archlang-3d/src/section/near.ts";
const inputs = [...ALWAYS_GUARDS, ...files.filter((f) => f.startsWith("tools/")), ...checks.map((c) => c.file)];
it("runs the RM9.668 check even when all ordinary slots are taken and never buys a second copy", () => {
  const opts = { ROOT, files: inputs, changed: [near], max: 1 };
  const p = planTests({ ...opts, related: ["test/nearby.test.ts", stair] });
  expect(p.picked).toEqual(expect.arrayContaining([stair, "test/nearby.test.ts"]));
  expect(p.tools.extra).toEqual([expect.objectContaining({ file: stair, why: expect.stringContaining(near) })]);
  expect(p.tools.skipped).toBe(checks.length - 1);
  const held = planTests({ ...opts, related: [stair] });
  expect(held.picked.filter((f: string) => f === stair)).toHaveLength(1);
  expect(held.tools.extra).toEqual([]);
  expect(held.tools.run).toEqual([expect.objectContaining({ file: stair, budget: "already selected" })]);
}, 10_000);

it.each([
  ["packages/archlang-3d/src/replay/walk.ts", []],
  ["tools/turning-space/turning_space.mjs", ["bed-access", "dishwasher-door"]],
  ["tools/bed-access/room.arch", ["bed-access"]],
  ["tools/dishwasher-door/example.arch", ["dishwasher-door"]],
  ["tools/reusable-parts/parts/bedroom.arch", ["reusable-parts"]],
  ["tools/reusable-parts/results.txt", ["reusable-parts"]],
  ["tools/stair-elevations/stair.arch", ["stair-elevations"]],
  ["tools/mask-to-plan/example/areas.json", ["mask-to-plan"]],
  ["examples/remodel.arch", ["remodel"]],
  ["tools/extend-without-fork/example/flat.arch", []],
] as const)("selects exactly the readers of %s", (input, want) => {
  const rows: Check[] = offlineChecks(ROOT, files, [input]);
  expect(
    rows
      .filter((r) => r.why)
      .map((r) => r.file)
      .sort(),
  ).toEqual(want.map(suite).sort());
});

it("follows a new tool through a named re-export and a cycle to a deleted module", async () => {
  await withTmpDir((dir) => {
    const sources = {
      "test/tools-楼梯.test.ts": 'import "../tools/楼梯/check.mjs";',
      "tools/楼梯/check.mjs": 'import { view as check } from "@chanmeng666/archlang-3d";',
      "packages/archlang-3d/src/index.ts":
        'export { draw as view } from "./a.js";\nexport { other } from "./other.js";',
      "packages/archlang-3d/src/a.ts": 'import "./b.js";',
      "packages/archlang-3d/src/b.ts": 'import "./a.js";\nimport "./gone.js";',
      "packages/archlang-3d/src/other.ts": "",
    };
    for (const [path, text] of Object.entries(sources)) {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), text);
    }
    const gone = "packages/archlang-3d/src/gone.ts";
    const hit = (path: string) => offlineChecks(dir, Object.keys(sources), [path], new Set([gone]))[0].why;
    expect(hit(gone)).toContain(gone);
    expect(hit("packages/archlang-3d/src/other.ts")).toBeUndefined();
  });
});

it("respects both time limits and the file limit after existing picks, listing each omission once", async () => {
  await withTmpDir((dir) => {
    const paths: string[] = [];
    const put = (path: string, body = "") => {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), body);
      paths.push(path);
    };
    for (const f of ALWAYS_GUARDS) put(f);
    const shared = "tools/shared.mjs";
    put(shared);
    const readers = Array.from({ length: NAMED_MAX_FILES + 2 }, (_, i) => suite(`t${i}`));
    for (const [i, reader] of readers.entries()) {
      const entry = `tools/t${i}/check.mjs`;
      put(entry, 'import "../shared.mjs";');
      put(reader, `import "../${entry}";`);
    }
    const plan = (price: number, sampleSecs: number) =>
      planTests({
        ROOT: dir,
        files: paths,
        changed: [shared],
        related: [],
        max: 0,
        sampleSecs,
        durations: Object.fromEntries(readers.map((r) => [r, price])),
      });
    expect(plan(0.1, 0).tools.extra).toHaveLength(NAMED_MAX_FILES);
    const exact = plan(NAMED_MAX_SECS, NAMED_MAX_SECS);
    expect(exact.tools.extra.map((g: Check) => g.file)).toEqual(readers.slice(0, 2));
    expect(exact.tools.cut.map((g: Check) => g.file)).toEqual(readers.slice(2));
    expect(plan(NAMED_MAX_SECS, NAMED_MAX_SECS - 0.1).tools.extra).toHaveLength(1);
    expect(plan(NAMED_MAX_SECS + 0.1, NAMED_MAX_SECS).tools.extra).toEqual([]);
  });
});
