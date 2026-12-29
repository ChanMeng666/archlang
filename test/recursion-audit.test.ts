/**
 * Every recursive component found by name in src/ has an exact entry in test/recursion.allow.json.
 * AF119. The synthetic modules exercise the same parser, graph and comparison as the repository scan.
 */
import { expect, it } from "vitest";
// @ts-expect-error — the standalone .mjs audit has no declarations.
import * as script from "../scripts/recursion-audit.mjs";

type Row = { functions: string[]; bound: string; test: string };
const { repositoryAudit, compare, findCycles } = script as {
  repositoryAudit(): {
    paths: string[];
    unregisteredSelfCalls(path: string): string[];
    audit(): { count: number; problems: string[] };
  };
  compare(groups: string[][], rows: Row[]): string[];
  findCycles(files: [string, string][]): string[][];
};

const sample = (source: string) => findCycles([["src/a.ts", source]]);
const pair: Row = {
  functions: ["src/a.ts:left", "src/a.ts:right"],
  bound: "The counter decreases on each call.",
  test: "test/recursion-audit.test.ts",
};
const original = `
  function left(n: number) { if (n > 0) right(n - 1) }
  function right(n: number) { if (n > 0) left(n - 1) }
`;

// Direct calls can fail locally. Bound each batch and let Vitest yield between batches
// on slower hosts. The global pass also covers self-calls and can run on its own.
const repo = repositoryAudit();
const batchSize = 20;
for (let i = 0; i < repo.paths.length; i += batchSize) {
  const paths = repo.paths.slice(i, i + batchSize);
  it(`registers direct self-calls in ${paths[0]} through ${paths.at(-1)}`, { timeout: 10_000 }, () => {
    for (const path of paths) expect(repo.unregisteredSelfCalls(path)).toEqual([]);
  });
}

it("checks src/ once against the recursion register in both directions", { timeout: 20_000 }, () => {
  const { count, problems } = repo.audit();
  expect(problems).toEqual([]);
  expect(count).toBeGreaterThan(0);
});

it("rejects a newly self-recursive helper beside a registered pair", () => {
  expect(compare(sample(original), [pair])).toEqual([]);
  const added = sample(original + "const visit = (n: number) => n && visit(n - 1)");
  expect(compare(added, [pair])).toEqual(["Unregistered: src/a.ts:visit"]);
});

it("rejects a third function inserted in a registered cycle and a member removed from it", () => {
  const larger = sample(`
    function left() { right() }
    function right() { middle() }
    function middle() { left() }
  `);
  expect(compare(larger, [pair])).toEqual([
    "Stale or duplicate: src/a.ts:left, src/a.ts:right",
    "Unregistered: src/a.ts:left, src/a.ts:middle, src/a.ts:right",
  ]);
  expect(compare(sample("function left() { left() }"), [pair])).toEqual([
    "Stale or duplicate: src/a.ts:left, src/a.ts:right",
    "Unregistered: src/a.ts:left",
  ]);
});

it("keeps intersecting cycles together across relative imports, aliases and a re-export", () => {
  const groups = findCycles([
    ["src/a.ts", 'import { call as run } from "./barrel.js"; export function start() { run() }'],
    ["src/barrel.ts", 'export { again as call } from "./lib/b.mjs"'],
    [
      "src/lib/b.mjs",
      'import * as a from "../a.js"; export function again() { a.start(); more() } function more() { again() }',
    ],
    ["src/c.ts", "function start() { again() } function again() {}"],
    ["test/example.test.ts", "function helper() { helper() }"],
    ["packages/example/src/foo.ts", "function other() { other() }"],
  ]);
  expect(groups).toEqual([["src/a.ts:start", "src/lib/b.mjs:again", "src/lib/b.mjs:more"]]);
});

it("separates scopes, callbacks passed by name and dynamically selected methods", () => {
  const groups = sample(`
    function visit() {}
    function first() { const visit = function inner() { inner() }; visit() }
    function second() { function visit() {} visit() }
    function forward(forward: () => void) { forward() }
    function outside() { function unused() { outside() } }
    function leaf() { return "leaf()" }
    function indirect() { values.map(indirect); registry[method]() }
    function 真() { return values.map(x => 真(x)) }
    class Reader { read() { this.#child() } #child() { this.read() } }
    class Other { read() {} }
    const walker = { go() { walker.go() } };
  `);
  expect(groups).toEqual([
    ["src/a.ts:Reader.#child", "src/a.ts:Reader.read"],
    ["src/a.ts:first.visit"],
    ["src/a.ts:walker.go"],
    ["src/a.ts:真"],
  ]);
});

it("keeps names stable across unrelated lines and distinguishes duplicate local names", () => {
  const scopes = `
    function walk() {
      { function step() { step() } }
      { function step() { step() } }
    }
  `;
  expect(sample("// a new comment\n" + scopes)).toEqual([["src/a.ts:walk.step"], ["src/a.ts:walk.step@2"]]);
});

it("refuses broken syntax, missing bounds, missing tests and duplicate registrations", () => {
  expect(() => sample("function bad(")).toThrow("src/a.ts");
  const groups = sample(original);
  expect(compare(groups, [{ ...pair, bound: " " }])).toEqual([
    "Expected one bound or known gap: src/a.ts:left, src/a.ts:right",
  ]);
  expect(compare(groups, [{ ...pair, test: "test/missing.test.ts" }])).toEqual([
    "Missing test: src/a.ts:left, src/a.ts:right",
  ]);
  expect(compare(groups, [pair, pair])).toEqual(["Stale or duplicate: src/a.ts:left, src/a.ts:right"]);
});

it("caps the mismatch report for a large cycle and many new cycles", () => {
  const ring = Array.from({ length: 2000 }, (_, i) => "src/ring.ts:f" + i);
  const singles = Array.from({ length: 20 }, (_, i) => ["src/a.ts:" + i + "x".repeat(60_000)]);
  const problems = compare([ring, ...singles], []);
  expect(problems[0]).toContain("(+1996)");
  expect(problems.at(-1)).toBe("And 11 more");
  expect(Buffer.byteLength(problems.join("\n"))).toBeLessThan(2000);
});
