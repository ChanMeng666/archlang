/**
 * Every recursive component found by name in src/ has an exact entry in test/recursion.allow.json.
 * AF119. The synthetic modules exercise the same parser, graph and comparison as the repository scan.
 */
import { readdirSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";
// @ts-expect-error — the standalone .mjs audit has no declarations.
import * as script from "../scripts/recursion-audit.mjs";

type Metadata = { bound: string; test: string; coverage?: string };
type Row = Metadata & { functions: string[] };
type Invisible = Metadata & { path: string };
const { repositoryAudit, compare, findCycles, registrationHelp } = script as {
  registrationHelp: string;
  repositoryAudit(files: string[], read: (path: string) => string): { count: number; problems: string[] };
  compare(groups: string[][], rows: Row[], knownInvisible?: Invisible[]): string[];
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

it("checks src/ once against the recursion register in both directions", { timeout: 30_000 }, () => {
  const files = readdirSync("src", { recursive: true, encoding: "utf8" });
  const { count, problems } = repositoryAudit(files, (path) => readFileSync(path, "utf8"));
  expect(problems, registrationHelp).toEqual([]);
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

it("follows direct calls through type wrappers and recursive constructors", () => {
  const groups = sample(`
    function loop<T>() { ((loop<string>)!)() }
    const step = ((x: number) => (step as any)(x)) satisfies Function
    class Cell { constructor() { new Cell() } }
  `);
  expect(groups).toEqual([["src/a.ts:Cell"], ["src/a.ts:loop"], ["src/a.ts:step"]]);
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

it("checks test files and coverage for indirect paths as well as named cycles", () => {
  const path = "src/a.ts:walk -> some(walk)";
  const manual = { path, bound: "Each call takes a child of a bounded tree.", test: pair.test };
  const groups = sample(original);
  expect(compare(groups, [pair], [{ ...manual, coverage: "upstream limit" }])).toEqual([]);
  expect(compare(groups, [pair], [{ ...manual, test: "test/missing.test.ts" }])).toEqual([`Missing test: ${path}`]);
  expect(compare(groups, [{ ...pair, coverage: "nearby" }], [{ ...manual, coverage: "unknown" }])).toEqual([
    "Invalid coverage: src/a.ts:left, src/a.ts:right",
    `Invalid coverage: ${path}`,
  ]);
});

it("shows how to register the group and accepts the corrected entry", () => {
  const groups = sample("function visit(n: number) { if (n > 0) visit(n - 1) }");
  expect(() => compare(groups, [{ ...pair, functions: [] }])).toThrow(registrationHelp);
  for (const word of ["test/recursion.allow.json", "functions", "bound", "gap", "test/"])
    expect(registrationHelp).toContain(word);
  const fixed = { ...pair, functions: ["src/a.ts:visit"], bound: "n decreases by one until it reaches zero." };
  expect(compare(groups, [fixed])).toEqual([]);
  // Membership cannot prove that a guard in the implementation is still present.
  expect(compare(sample("function visit(n: number) { visit(n) }"), [fixed])).toEqual([]);
});

it("caps the mismatch report for a large cycle and many new cycles", () => {
  const ring = Array.from({ length: 2000 }, (_, i) => "src/ring.ts:f" + i);
  const singles = Array.from({ length: 20 }, (_, i) => ["src/a.ts:" + i + "x".repeat(60_000)]);
  const problems = compare([ring, ...singles], []);
  expect(problems[0]).toContain("(+1996)");
  expect(problems.at(-1)).toBe("And 11 more");
  expect(Buffer.byteLength(problems.join("\n"))).toBeLessThan(2000);
});
