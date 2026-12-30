/**
 * The nightly mutant sampler (`scripts/mutants.mjs`, nightly.yml `mutants`, report-only): each
 * operator rewrites a synthetic source the way its header says, the PRNG and the sample are fixed
 * by the seed, the allow-list matches a site exactly, and `--dry-run` lists sampled sites without
 * running vitest. The safety paths run against a throwaway git repository in a temp directory,
 * never the real `src/`: the dirty-tree refusal, the byte-for-byte restore (CRLF included), each
 * verdict with a stubbed runner, the budget, the report written before a failure midway, and the
 * real runner against a fake vitest (timeout, kill, a process that cannot start). The sampler's
 * nightly verdicts themselves are read from the job summary.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
// @ts-expect-error — a zero-dep .mjs script with no type declarations.
import * as sampler from "../scripts/mutants.mjs";
// @ts-expect-error — the sampler's import graph is also a plain Node script.
import * as graph from "../scripts/nearest-tests.mjs";

const {
  allowRow,
  applySite,
  classify,
  dateSeed,
  enumerateSites,
  globMatch,
  main,
  markdown,
  mulberry32,
  OPERATORS,
  parseAllow,
  rotation,
  runVitest,
  sampleSites,
  tally,
} = sampler;

type Site = {
  file: string;
  line: number;
  column: number;
  operator: string;
  start: number;
  end: number;
  replacement: string;
  before: string;
  after: string;
};

const SRC = [
  "export function f(a: number, b: number): number {",
  "  if (a < b && b >= 2) return a * b;",
  '  const s = "x" + a;',
  "  if (!(a === b)) return a - b / 2;",
  "  return a + b;",
  "}",
  "export function g(): void {",
  "  console.log(1 > 0);",
  "}",
  "export class C {",
  "  constructor() {",
  "    return;",
  "  }",
  "}",
  "",
].join("\n");

const sites = (): Site[] => enumerateSites("synthetic.ts", SRC);
const pick = (operator: string, before: string, after: string): Site => {
  const found = sites().filter((s) => s.operator === operator && s.after === after);
  expect(found, `${operator}: ${after}`).toHaveLength(1);
  const s = found[0] as Site;
  expect(s.before).toBe(before);
  return s;
};

describe("operators", () => {
  it("every operator finds a site in the synthetic source", () => {
    expect(new Set(sites().map((s) => s.operator))).toEqual(new Set(OPERATORS));
  });

  it("boundary: < ↔ <=, > ↔ >=", () => {
    pick("boundary", "if (a < b && b >= 2) return a * b;", "if (a <= b && b >= 2) return a * b;");
    pick("boundary", "if (a < b && b >= 2) return a * b;", "if (a < b && b > 2) return a * b;");
    pick("boundary", "console.log(1 > 0);", "console.log(1 >= 0);");
  });

  it("sign: + ↔ -, * ↔ /, never on a string operand", () => {
    pick("sign", "if (a < b && b >= 2) return a * b;", "if (a < b && b >= 2) return a / b;");
    pick("sign", "if (!(a === b)) return a - b / 2;", "if (!(a === b)) return a + b / 2;");
    pick("sign", "if (!(a === b)) return a - b / 2;", "if (!(a === b)) return a - b * 2;");
    pick("sign", "return a + b;", "return a - b;");
    expect(sites().filter((s) => s.line === 3)).toEqual([]);
  });

  it("negation and equality: !x → x, === ↔ !==", () => {
    pick("negation", "if (!(a === b)) return a - b / 2;", "if ((a === b)) return a - b / 2;");
    pick("equality", "if (!(a === b)) return a - b / 2;", "if (!(a !== b)) return a - b / 2;");
  });

  it("early-return: only a value-returning function body, never a constructor or a void function", () => {
    const er = sites().filter((s) => s.operator === "early-return");
    expect(er.map((s) => s.line)).toEqual([2]);
    pick("early-return", "if (a < b && b >= 2) return a * b;", "return; if (a < b && b >= 2) return a * b;");
  });

  it("constant: a numeric operand of a comparison, n → n+1", () => {
    pick("constant", "if (a < b && b >= 2) return a * b;", "if (a < b && b >= 3) return a * b;");
    pick("constant", "console.log(1 > 0);", "console.log(2 > 0);");
    pick("constant", "console.log(1 > 0);", "console.log(1 > 1);");
    // `b / 2` is arithmetic, not a comparison: its literal is no site.
    expect(sites().filter((s) => s.operator === "constant" && s.line === 4)).toEqual([]);
  });

  it("applySite rewrites exactly the edited span and keeps every other byte", () => {
    for (const s of sites()) {
      const out = applySite(SRC, s);
      expect(out.slice(0, s.start)).toBe(SRC.slice(0, s.start));
      expect(out.slice(s.start + s.replacement.length)).toBe(SRC.slice(s.end));
      expect(out.split("\n")[s.line - 1]?.trim()).toBe(s.after);
    }
  });

  it("a CRLF source prints its lines without the CR", () => {
    const crlf = enumerateSites("crlf.ts", SRC.replace(/\n/g, "\r\n")) as Site[];
    expect(crlf.map((s) => [s.operator, s.before, s.after])).toEqual(
      sites().map((s) => [s.operator, s.before, s.after]),
    );
  });
});

describe("sampling", () => {
  it("mulberry32 is deterministic for a seed and differs across seeds", () => {
    const draw = (seed: number) => {
      const r = mulberry32(seed);
      return Array.from({ length: 5 }, () => r());
    };
    expect(draw(42)).toEqual(draw(42));
    expect(draw(42)).not.toEqual(draw(43));
    for (const x of draw(7)) expect(x >= 0 && x < 1).toBe(true);
  });

  it("the sample is fixed by the seed, without replacement, in source order, capped at the site count", () => {
    const all = sites();
    const a = sampleSites(all, 4, 20261110) as Site[];
    expect(sampleSites(all, 4, 20261110)).toEqual(a);
    expect(new Set(a).size).toBe(4);
    expect([...a].sort((x, y) => x.start - y.start)).toEqual(a);
    expect(sampleSites(all, 1000, 1)).toHaveLength(all.length);
  });

  it("the default seed is the UTC date as YYYYMMDD", () => {
    expect(dateSeed(new Date(Date.UTC(2026, 10, 9, 23, 59)))).toBe(20261109);
  });

  it("advances the rotation one UTC day at a time across leap day and New Year", () => {
    const pair = ["src/num-format.ts", "src/expr.ts"];
    const rules = ["src/lint/rules/**/*.ts"];
    const analysis = ["src/analyze/**/*.ts"];
    expect([20240228, 20240229, 20240301].map(rotation)).toEqual([analysis, pair, rules]);
    expect([20261230, 20261231, 20270101, 20270102].map(rotation)).toEqual([pair, rules, analysis, pair]);
    expect(() => rotation(20260229)).toThrow(/YYYYMMDD/);
  });
});

it("each shipped planted fault names an existing rule, exact edit and test file", { timeout: 5_000 }, async () => {
  const faults = JSON.parse(readFileSync("test/planted-faults.json", "utf8"));
  expect(faults).toHaveLength(12);
  for (const { file, rule, test } of faults) {
    expect(readFileSync(file, "utf8"), file).toContain(`name: "${rule}"`);
    expect(existsSync(test), test).toBe(true);
  }
  const run = vi.fn();
  const log = vi.fn();
  const code = await main(["--planted", "--dry-run"], { run, log, env: {} });
  expect(code, log.mock.calls.flat().join("\n")).toBe(0);
  expect(run).not.toHaveBeenCalled();
});

describe("allow-list", () => {
  it("a row matches only its exact site", () => {
    const s = pick("boundary", "console.log(1 > 0);", "console.log(1 >= 0);");
    const row = { file: s.file, line: s.line, operator: s.operator, before: s.before, after: s.after, reason: "r" };
    expect(allowRow(s, [row])).toBe(row);
    for (const k of ["file", "line", "operator", "before", "after"] as const) {
      expect(allowRow(s, [{ ...row, [k]: k === "line" ? s.line + 1 : `${row[k]}x` }])).toBeUndefined();
    }
  });

  it("a row with no reason is refused; the shipped list parses", () => {
    expect(() => parseAllow('[{"file":"f","line":1,"operator":"sign","before":"a","after":"b","reason":" "}]')).toThrow(
      /no reason/,
    );
    expect(() => parseAllow('[{"file":"f"}]')).toThrow(/no `line`/);
    expect(Array.isArray(parseAllow(readFileSync("test/mutants.allow.json", "utf8")))).toBe(true);
  });
});

describe("the summary table", () => {
  it("escapes every cell character by character: pipe, backslash, backtick, line breaks", () => {
    const results = [
      {
        file: "src/a.ts",
        line: 3,
        operator: "equality",
        before: 'if (s === "a|b\\c`") x();',
        after: 'if (s !== "a|b\\c`") x();',
        verdict: "error",
        reason: "does not compile: x | y\r\nz \\ w",
        killer: "test/a.test.ts › p|q",
        seconds: 1,
      },
    ];
    const md: string = markdown({
      seed: 1,
      sitesTotal: 1,
      dryRun: false,
      final: true,
      budgetMinutes: 85,
      tests: { "src/a.ts": { list: ["test/a.test.ts"], related: 1 } },
      staleAllow: [],
      results,
      ...tally(results),
    });
    const row = md.split("\n").find((l) => l.startsWith("| 1 |")) ?? "";
    expect(row).toContain('`if (s === "a\\|b\\\\c\'") x();`');
    expect(row).toContain("error (does not compile: x \\| y  z \\\\ w)");
    expect(row).toContain("test/a.test.ts › p\\|q");
    // No unescaped pipe inside a cell: splitting on the unescaped ones gives exactly the 7 columns.
    expect(row.split(/(?<!\\)\|/).length).toBe(9);
  });

  it("globMatch: `*` stops at `/`, `**` crosses it (and `**/` may match no folder), `?` is one non-`/` character", () => {
    const yes = (p: string, f: string) => expect(globMatch(p, f), `${p} ~ ${f}`).toBe(true);
    const no = (p: string, f: string) => expect(globMatch(p, f), `${p} !~ ${f}`).toBe(false);
    yes("src/*.ts", "src/num-format.ts");
    no("src/*.ts", "src/geometry/polygon.ts");
    yes("src/**/*.ts", "src/geometry/polygon.ts");
    yes("src/**/*.ts", "src/a/b/c.ts");
    yes("src/**/*.ts", "src/num-format.ts");
    no("src/**/x.ts", "src/ax.ts");
    yes("src/**", "src/a/b.ts");
    yes("src/num-form?t.ts", "src/num-format.ts");
    no("src?num-format.ts", "src/num-format.ts");
    no("src/num-form?t.ts", "src/num-formt.ts");
    // Every other character is itself: regex syntax means nothing here.
    no("src/num.format.ts", "src/num-format.ts");
    yes("a+(b)[c]{d}$^|.ts", "a+(b)[c]{d}$^|.ts");
    no("a+(b).ts", "aa(b).ts");
    // Bounded on a hostile pattern: each position pair is decided once, so the decided pairs never
    // exceed (pattern length + 1) × (path length + 1). A count, not a clock.
    for (const [p, f] of [
      [`${"*".repeat(40)}x`, "a".repeat(200)],
      [`${"**/".repeat(20)}x`, "a/".repeat(100)],
    ] as const) {
      const meter = { steps: 0 };
      expect(globMatch(p, f, meter), `${p} !~ ${f}`).toBe(false);
      expect(meter.steps).toBeGreaterThan(0);
      expect(meter.steps).toBeLessThanOrEqual((p.length + 1) * (f.length + 1));
    }
  });

  it("a glob in --files matches tracked paths, its regex metacharacters taken literally", async () => {
    const out: string[] = [];
    expect(
      await main(["--files", "src/num-form?t.ts", "--mutants", "1", "--dry-run"], {
        inputs: checkout,
        log: (s: string) => out.push(s),
      }),
    ).toBe(0);
    expect(out.join("\n")).toContain("`src/num-format.ts:");
    const none: string[] = [];
    expect(await main(["--files", "src/num.format*.ts", "--dry-run"], { log: (s: string) => none.push(s) })).toBe(2);
    expect(none.join("\n")).toContain("--files matched nothing");
  });
});

// Both read-only dry runs on the real checkout walk the same imports. Index them just once.
const checkout = graph.selectionInputs(process.cwd());
beforeAll(() => {
  graph.nearestTests(process.cwd(), [], [], checkout);
});

describe("--dry-run", () => {
  it("lists a sampled site of the default files and never runs vitest", async () => {
    const out: string[] = [];
    const code = await main(["--mutants", "1", "--dry-run", "--seed", "1"], {
      inputs: checkout,
      log: (s: string) => out.push(s),
      run: () => {
        throw new Error("--dry-run ran vitest");
      },
    });
    expect(code).toBe(0);
    const text = out.join("\n");
    expect(text).toMatch(/1 of \d+ sites sampled; nothing run\./);
    expect(text).toMatch(/\| 1 \| `src\/(num-format|expr)\.ts:\d+` \| [a-z-]+ \| .+ \| not run \|/);
  });

  it("refuses a bad argument with exit 2", async () => {
    const out: string[] = [];
    expect(await main(["--mutants", "0", "--dry-run"], { log: (s: string) => out.push(s) })).toBe(2);
    expect(await main(["--files", "src/no-such-file.ts", "--dry-run"], { log: (s: string) => out.push(s) })).toBe(2);
  });
});

describe("classify (what one vitest run says about a mutant)", () => {
  const root = "/r";
  const file = (status: string, extra: object) => ({ name: "/r/test/x.test.ts", status, ...extra });
  it("a failed test is a kill; a file that failed to load is a kill unless the mutant does not compile", () => {
    expect(classify(0, undefined, root)).toEqual({ status: "pass" });
    expect(classify(1, undefined, root).status).toBe("error");
    expect(
      classify(
        1,
        { testResults: [file("failed", { assertionResults: [{ status: "failed", fullName: "x fails" }] })] },
        root,
      ),
    ).toEqual({ status: "fail", killer: "test/x.test.ts › x fails" });
    expect(
      classify(1, { testResults: [file("failed", { message: "TypeError: lt is not a function" })] }, root),
    ).toEqual({
      status: "fail",
      killer: "test/x.test.ts (failed to load)",
    });
    const noCompile = classify(
      1,
      {
        testResults: [
          file("failed", { message: 'Transform failed with 1 error:\n/r/src/a.ts:2:9: ERROR: Expected ";"' }),
        ],
      },
      root,
    );
    expect(noCompile.status).toBe("error");
    expect(noCompile.reason).toMatch(/^does not compile: Transform failed/);
    expect(classify(1, { testResults: [file("passed", { assertionResults: [] })] }, root)).toEqual({
      status: "error",
      reason: "unhandled error outside any test",
    });
  });

  const rule = "src/lint/rules/demo.ts";
  const ruleFrame = `    at check (${pathToFileURL(join(root, rule)).href}:42:9)`;
  const testFrame = "    at /r/test/x.test.ts:11:7";
  const failure = (message: string, plantedFile?: string) => {
    const assertion = { status: "failed", title: "red", failureMessages: [message] };
    return classify(1, { testResults: [file("failed", { assertionResults: [assertion] })] }, root, plantedFile);
  };

  it("treats a first frame in the edited rule as a crash only for planted faults", () => {
    for (const reason of ["TypeError: lt is not a function", "ReferenceError: x is not defined"]) {
      const message = [reason, ruleFrame, testFrame].join("\n");
      expect(failure(message, rule)).toEqual({ status: "error", reason });
      expect(classify(1, { testResults: [file("failed", { message })] }, root, rule)).toEqual({
        status: "error",
        reason,
      });
      expect(failure(message)).toEqual({ status: "fail", killer: "test/x.test.ts › red" });
      expect(failure(message, "src/lint/rules/other.ts").status).toBe("fail");
    }
    expect(failure("TypeError: bad host\n    at /r/src/lint/rules/demo.ts:12:3", rule).status).toBe("error");
  });

  it("credits a test reading a missing result even when the rule appears lower in the stack", () => {
    const reason = "TypeError: Cannot read properties of undefined (reading 'message')";
    const message = [reason, testFrame, ruleFrame].join("\r\n");
    expect(failure(message, rule)).toEqual({ status: "fail", killer: "test/x.test.ts › red", reason });
    expect(failure(reason, rule)).toEqual({ status: "fail", killer: "test/x.test.ts › red", reason });
    expect(failure(`AssertionError: expected TypeError: invalid width\n${ruleFrame}`, rule).status).toBe("fail");
    expect(failure("assertion failed\nstack", rule)).toMatchObject({ status: "fail", reason: "assertion failed" });
    expect(failure("x".repeat(60_000), rule).reason).toHaveLength(240);
  });

  it("recognizes Vitest timeouts in both failure paths only for planted faults", () => {
    for (const message of [
      "Test timed out in 5000ms.\nstack",
      "Error: Hook timed out in 10000ms.\nstack",
      "Hook timed out in 10000ms.",
      "Error: STACK_TRACE_ERROR\n at a.test.ts",
    ]) {
      const load = { testResults: [file("failed", { message })] };
      expect(failure(message, rule)).toEqual({ status: "timeout", reason: "Vitest timeout in test/x.test.ts › red" });
      expect(classify(1, load, root, rule)).toEqual({ status: "timeout", reason: "Vitest timeout in test/x.test.ts" });
      expect(failure(message)).toEqual({ status: "fail", killer: "test/x.test.ts › red" });
      expect(classify(1, load, root)).toEqual({ status: "fail", killer: "test/x.test.ts (failed to load)" });
    }
  });
});

describe("rotation and planted faults in a throwaway checkout", { timeout: 10_000 }, () => {
  const rule = "src/lint/rules/demo.ts";
  const analysis = "src/analyze/demo.ts";
  const pair = ["src/num-format.ts", "src/expr.ts"];
  const table = "test/planted-faults.json";
  const named = "test/z.test.ts";
  const other = "test/y.test.ts";
  const original = [
    "// 中庭",
    'const entry = { name: "demo", check() {',
    "  const limit = 50;",
    "  if (limit < 80) return [];",
    '  return ["warning"];',
    "} };",
    "",
  ].join("\r\n");
  const first = {
    rule: "demo",
    file: rule,
    operator: "double-threshold",
    before: "const limit = 50;",
    after: "const limit = 100;",
    test: named,
  };
  const second = {
    ...first,
    operator: "return-empty",
    before: "if (limit < 80) return [];",
    after: "return [];",
    test: other,
  };
  const faultArgs = ["--planted", "--report", "report.json"];
  let root = "";
  const read = () => readFileSync(join(root, rule));
  const report = () => JSON.parse(readFileSync(join(root, "report.json"), "utf8"));
  const write = (path: string, text: string) => writeFileSync(join(root, path), text);
  const quiet = () => ({ root, env: {}, log: () => {} });
  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), "archlang-rotation-"));
    for (const dir of ["src/lint/rules", "src/analyze", "test"]) mkdirSync(join(root, dir), { recursive: true });
    write(".gitattributes", "*.ts -text\n");
    write(rule, original);
    write(table, JSON.stringify([first, second]));
    write(named, "");
    write(other, "");
    // 21 direct importers. Files y and z aren't even in the graph.
    for (let i = 0; i < 21; i++) write(`test/d${i}.test.ts`, 'import "../src/lint/rules/demo.js";\n');
    const lines = Array.from({ length: 42 }, (_, i) => `const x${i + 1} = 1 + 1;`);
    write(pair[0]!, lines.slice(0, 21).join("\n"));
    write(pair[1]!, lines.slice(21).join("\n"));
    write(analysis, lines.join("\n"));
    const git = (...args: string[]) => execFileSync("git", args, { cwd: root });
    git("init", "-q");
    git("add", ".");
    git("-c", "user.email=test@example.invalid", "-c", "user.name=test", "commit", "--no-gpg-sign", "-qm", "init");
  });
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  it("keeps the original 40-site sample without rotation and replays each group without running tests", async () => {
    const dry = async (...args: string[]) => {
      const run = vi.fn();
      expect(await main(["--dry-run", "--report", "report.json", "--seed", ...args], { ...quiet(), run })).toBe(0);
      expect(run).not.toHaveBeenCalled();
      return report();
    };
    const sample = await dry("20261229");
    expect(sample).toMatchObject({ files: pair, sitesTotal: 42, timeoutSec: 180, budgetMinutes: 85 });
    // The pre-rotation shuffle omits positions 13 and 29 of this ordered 42-site population.
    const ids = Array.from({ length: 42 }, (_, i) => i + 1).filter((i) => i !== 13 && i !== 29);
    expect(sample.results.map((s: Site) => s.before)).toEqual(ids.map((i) => `const x${i} = 1 + 1;`));
    expect((await dry("20261230", "--rotate")).files).toEqual(pair);
    expect((await dry("20261231", "--rotate")).files).toEqual([rule]);
    const next = await dry("20270101", "--rotate");
    expect(next).toMatchObject({ files: [analysis], timeoutSec: 180, budgetMinutes: 85 });
    expect(next.results).toHaveLength(40);
  });

  it("attributes the first kill and flags each capped rule survivor only when related tests were omitted", async () => {
    for (const cap of [20, 21]) {
      const run = vi
        .fn()
        .mockResolvedValueOnce({ status: "pass" })
        .mockResolvedValueOnce({ status: "fail", killer: "test/d0.test.ts › threshold" })
        .mockResolvedValue({ status: "pass" });
      const args = ["--rotate", "--seed", "20261231", "--report", "report.json"];
      if (cap === 21) args.push("--max-tests", "21");
      expect(await main(args, { ...quiet(), run })).toBe(0);
      const r = report();
      expect(r.tests[rule].list).toHaveLength(cap);
      const { timeout, ...otherVerdicts } = r.byFile[rule];
      expect(timeout).toEqual([]);
      expect(otherVerdicts).toEqual({
        killed: [{ site: 1, test: "test/d0.test.ts" }],
        survived: [2, 3],
        equivalent: [],
        error: [],
        skipped: [],
      });
      expect(r.results[0].coverageNote).toBeUndefined();
      const md = markdown(r);
      expect(md).toContain("killed: #1 by `test/d0.test.ts`. Survived: #2, #3.");
      if (cap === 20) {
        expect(r.results[1].coverageNote).toContain("nearest 20 of 21");
        expect(md).toMatch(/\| 2 .*survived .*detecting test may be outside/);
        expect(md).toMatch(/\| 3 .*survived .*detecting test may be outside/);
      } else expect(md).not.toContain("detecting test may be outside");
      expect(read()).toEqual(Buffer.from(original));
    }
  });

  it("runs just the named file per fault with its own clean baseline and marks the exact miss", async () => {
    const seen: [string[], string][] = [];
    const run = async (tests: string[], _seconds: number, plantedFile?: string) => {
      expect(plantedFile).toBe(rule);
      seen.push([tests, read().toString()]);
      return seen.length === 2
        ? { status: "fail", killer: `${named} › limit`, reason: "AssertionError: expected 50" }
        : { status: "pass" };
    };
    expect(await main(faultArgs, { ...quiet(), run })).toBe(0);
    expect(seen).toEqual([
      [[named], original],
      [[named], original.replace("50", "100")],
      [[other], original],
      [[other], original.replace("if (limit < 80) ", "")],
    ]);
    const r = report();
    expect(r.results).toMatchObject([
      { test: named, verdict: "killed", killer: `${named} › limit`, reason: "AssertionError: expected 50" },
      { test: other, verdict: "survived", reason: `MISSED by ${other}` },
    ]);
    expect(markdown(r)).toContain("killed (AssertionError: expected 50)");
    expect(markdown(r)).toContain(`survived (MISSED by ${other})`);
    expect(read()).toEqual(Buffer.from(original));
  });

  it("marks both kinds of planted timeout as misses with zero score and keeps the cause", async () => {
    const run = vi
      .fn()
      .mockResolvedValueOnce({ status: "pass" })
      .mockResolvedValueOnce({ status: "timeout" })
      .mockResolvedValueOnce({ status: "pass" })
      .mockResolvedValueOnce({ status: "timeout", reason: "Vitest timeout in check" });
    expect(await main(faultArgs, { ...quiet(), run })).toBe(0);
    const r = report();
    expect(r.score).toBe(0);
    expect(r.counts).toMatchObject({ killed: 0, survived: 0, timeout: 2 });
    expect(r.results).toMatchObject([
      { verdict: "timeout", reason: `MISSED by ${named} (timeout)` },
      { verdict: "timeout", reason: `MISSED by ${other} (Vitest timeout in check)` },
    ]);
    expect(r.byFile[rule].killed).toEqual([]);
    expect(r.byFile[rule].timeout).toEqual([1, 2]);
    expect(markdown(r)).toContain("Timeouts: #1, #2.");
    expect(markdown(r)).toContain("Mutation score 0% (killed over killed + survived + timeout)");
    expect(read()).toEqual(Buffer.from(original));
  });

  it("credits neither a runtime crash nor a file that failed to load without an exception name", async () => {
    const run = vi
      .fn()
      .mockResolvedValueOnce({ status: "pass" })
      .mockResolvedValueOnce({ status: "error", reason: "TypeError: invalid width" })
      .mockResolvedValueOnce({ status: "pass" })
      .mockResolvedValueOnce({ status: "fail", killer: `${other} (failed to load)`, reason: "x is not defined" });
    expect(await main(faultArgs, { ...quiet(), run })).toBe(0);
    const r = report();
    expect(r.results).toMatchObject([
      { verdict: "error", reason: "TypeError: invalid width" },
      { verdict: "error", reason: "x is not defined" },
    ]);
    expect(r.score).toBeNull();
    expect(r.byFile[rule]).toMatchObject({ killed: [], error: [1, 2] });
    expect(read()).toEqual(Buffer.from(original));
  });

  it("never credits a failing baseline or a different test with a planted kill", async () => {
    const run = vi
      .fn()
      .mockResolvedValueOnce({ status: "fail" })
      .mockResolvedValueOnce({ status: "pass" })
      .mockResolvedValueOnce({ status: "fail", killer: `${named} › unrelated` });
    expect(await main(faultArgs, { ...quiet(), run })).toBe(0);
    const r = report();
    expect(r.results).toMatchObject([{ verdict: "skipped" }, { verdict: "error" }]);
    expect(r.byFile[rule]).toMatchObject({ killed: [], skipped: [1], error: [2] });
    expect(markdown(r)).toContain("Errors: #2. Skipped: #1.");
    expect(read()).toEqual(Buffer.from(original));
  });

  it("reports missing allow-list paths and stale selected sites but ignores files in another rotation", async () => {
    const missing = { ...first, file: "src/lint/rules/old-name.ts", line: 3, reason: "renamed" };
    const stale = { ...missing, file: rule, line: 999 };
    const unselected = { ...missing, file: analysis };
    write("stale.json", JSON.stringify([missing, stale, unselected]));
    const args = ["--rotate", "--seed", "20261231", "--allow", "stale.json", "--report", "report.json", "--dry-run"];
    expect(await main(args, quiet())).toBe(0);
    expect(report().staleAllow).toEqual([missing, stale]);
    expect(markdown(report())).toContain("src/lint/rules/old-name.ts:3");
  });

  it("refuses ambiguous options and a stale edit before starting even the first baseline", async () => {
    const run = vi.fn();
    const options = [
      ["--rotate", "--files", rule],
      ["--rotate", "--planted"],
      ["--planted", "--seed", "7"],
      ["--planted", "--max-tests", "1"],
      ["--rotate", "--seed", "20260229"],
      ["--rotate", "--seed"],
    ];
    for (const args of options) expect(await main(args, { ...quiet(), run }), args.join(" ")).toBe(2);
    try {
      write(table, JSON.stringify([first, { ...second, before: "const gone = true;" }]));
      expect(await main(faultArgs, { ...quiet(), run })).toBe(2);
      write(table, JSON.stringify([first, { ...second, before: "limit < 80" }]));
      expect(await main(faultArgs, { ...quiet(), run })).toBe(2);
      expect(run).not.toHaveBeenCalled();
      expect(read()).toEqual(Buffer.from(original));
    } finally {
      write(table, JSON.stringify([first, second]));
    }
  });

  it("refuses a Vitest substring filter matching a second test in a workspace", async () => {
    const shadow = "playground/test/z.test.ts";
    mkdirSync(join(root, "playground/test"), { recursive: true });
    write(shadow, "");
    try {
      const log = vi.fn();
      const run = vi.fn();
      expect(await main(faultArgs, { ...quiet(), log, run })).toBe(2);
      expect(log).toHaveBeenCalledWith(expect.stringContaining(`also selects ${shadow}`));
      expect(run).not.toHaveBeenCalled();
    } finally {
      rmSync(join(root, shadow));
    }
  });

  it("does not overwrite a target with the report or an edit made while the baseline ran", async () => {
    expect(await main(["--planted", "--dry-run", "--report", rule], quiet())).toBe(2);
    expect(read()).toEqual(Buffer.from(original));
    const updated = `${original}// newer change\r\n`;
    const run = vi.fn(async () => {
      write(rule, updated);
      return { status: "pass" };
    });
    try {
      await expect(main(faultArgs, { ...quiet(), run })).rejects.toThrow("changed since sampling");
      expect(run).toHaveBeenCalledTimes(1);
      expect(read()).toEqual(Buffer.from(updated));
    } finally {
      write(rule, original);
    }
  });

  it("restores the exact bytes on SIGTERM during a planted edit and keeps the interrupted report", () => {
    const url = pathToFileURL(join(process.cwd(), "scripts/mutants.mjs")).href;
    const body = `
      import { main } from ${JSON.stringify(url)};
      import { copyFileSync } from "node:fs";
      let baseline = true;
      await main(${JSON.stringify(faultArgs)}, {
        env: {},
        run: async () => {
          if (baseline) { baseline = false; return { status: "pass" }; }
          copyFileSync("${rule}", "observed");
          // Windows terminates the process outright on kill. Exercise the same JS handler there.
          if (process.platform === "win32") process.emit("SIGTERM");
          else process.kill(process.pid, "SIGTERM");
          return new Promise(() => setTimeout(() => process.exit(3), 2000));
        },
      });
    `;
    const child = spawnSync(process.execPath, ["--input-type=module", "-e", body], {
      cwd: root,
      encoding: "utf8",
      timeout: 8000,
    });
    expect(child.status, child.stderr).toBe(130);
    expect(readFileSync(join(root, "observed"))).toEqual(Buffer.from(original.replace("50", "100")));
    expect(read()).toEqual(Buffer.from(original));
    expect(report()).toMatchObject({ final: false, results: [{ verdict: "interrupted" }, { verdict: "not run" }] });
  });
});

describe("safety paths, in a throwaway git repository", () => {
  const SRC = "src/a.ts";
  // CRLF on purpose: the restore must give back these bytes, not a normalised copy.
  const A = [
    "export function lt(a: number, b: number): boolean {",
    "  return a < b;",
    "}",
    "export const big = (n: number): boolean => n > 10;",
    "",
  ].join("\r\n");
  let repo = "";
  const git = (...args: string[]) => execFileSync("git", args, { cwd: repo, encoding: "utf8" });
  const bytes = () => readFileSync(join(repo, SRC));
  const report = () => JSON.parse(readFileSync(join(repo, "report.json"), "utf8"));
  const verdicts = () => report().results.map((r: { verdict: string }) => r.verdict);
  const argv = (...extra: string[]) => [
    "--files",
    SRC,
    "--mutants",
    "4",
    "--seed",
    "7",
    "--report",
    "report.json",
    ...extra,
  ];

  type Res = { status: string; killer?: string; reason?: string };
  /** A runner that records the source it saw and answers from `plan` (an Error is thrown). */
  const stub = (plan: (Res | Error)[], tick?: () => void) => {
    const seen: string[] = [];
    const run = async (tests: string[]) => {
      expect(tests).toEqual(["test/a.test.ts"]);
      seen.push(readFileSync(join(repo, SRC), "utf8"));
      tick?.();
      const next = plan[seen.length - 1];
      if (next === undefined) throw new Error(`unplanned run ${seen.length}`);
      if (next instanceof Error) throw next;
      return { seconds: 1, ...next };
    };
    return { run, seen };
  };
  const quiet = { log: () => {} };

  beforeAll(() => {
    repo = mkdtempSync(join(tmpdir(), "archlang-mutants-test-"));
    mkdirSync(join(repo, "src"));
    mkdirSync(join(repo, "test"));
    writeFileSync(join(repo, SRC), A);
    writeFileSync(join(repo, "test/a.test.ts"), 'import { lt } from "../src/a.js";\nlt(1, 2);\n');
    writeFileSync(join(repo, ".gitattributes"), "src/a.ts -text\n");
    git("init", "-q");
    git("add", ".");
    git("-c", "user.email=test@example.invalid", "-c", "user.name=test", "commit", "--no-gpg-sign", "-qm", "init");

    // Only the bytes in a.ts change. Share the real import graph so the timed safety cases
    // launch just git status on Windows. The dirty-tree check must still run on every call.
    const related = graph.nearestTests(repo, [SRC]);
    expect(related).toEqual(["test/a.test.ts"]);
    const spy = vi.spyOn(graph, "nearestTests").mockImplementation((root: unknown, files: unknown) => {
      expect(root).toBe(repo);
      expect(files).toEqual([SRC]);
      return [...related];
    });
    return () => spy.mockRestore();
  });
  afterAll(() => rmSync(repo, { recursive: true, force: true }));

  const sites = (): Site[] => enumerateSites(SRC, A);

  it("the fixture has the four sites the cases below count on", () => {
    expect(sites().map((s) => s.operator)).toEqual(["early-return", "boundary", "boundary", "constant"]);
  });

  it("refuses a target with uncommitted changes (exit 2) and never runs", async () => {
    writeFileSync(join(repo, SRC), `${A}// edit\r\n`);
    try {
      const { run, seen } = stub([]);
      expect(await main(argv(), { root: repo, run, ...quiet })).toBe(2);
      expect(seen).toEqual([]);
    } finally {
      writeFileSync(join(repo, SRC), A);
    }
    expect(git("status", "--porcelain", "--", SRC)).toBe("");
  });

  it("killed, equivalent (allow-listed), survived and timeout; each mutant seen in place; bytes restored", async () => {
    const s = sites();
    const sb = s[1] as Site;
    const row = {
      file: sb.file,
      line: sb.line,
      operator: sb.operator,
      before: sb.before,
      after: sb.after,
      reason: "test",
    };
    writeFileSync(join(repo, "allow.json"), JSON.stringify([row]));
    const summary = join(repo, "summary.md");
    const { run, seen } = stub([
      { status: "pass" },
      { status: "fail", killer: "test/a.test.ts › lt" },
      { status: "pass" },
      { status: "pass" },
      { status: "timeout" },
    ]);
    const code = await main(argv("--allow", "allow.json"), {
      root: repo,
      run,
      env: { GITHUB_STEP_SUMMARY: summary },
      ...quiet,
    });
    expect(code).toBe(0);
    expect(verdicts()).toEqual(["killed", "equivalent (allow-listed)", "survived", "timeout"]);
    expect(seen[0]).toBe(A);
    for (let i = 0; i < 4; i++) {
      expect(seen[i + 1]).toBe(applySite(A, s[i]));
      expect(seen[i + 1]?.split("\r\n")).toHaveLength(A.split("\r\n").length);
    }
    expect(bytes().equals(Buffer.from(A, "utf8"))).toBe(true);
    expect(git("status", "--porcelain", "--", SRC)).toBe("");
    const r = report();
    expect(r.final).toBe(true);
    expect(r.counts).toMatchObject({ killed: 1, equivalent: 1, survived: 1, timeout: 1, pending: 0 });
    expect(r.score).toBe(66.7);
    expect(tally(r.results, true).score).toBe(33.3);
    expect(r.byFile[SRC].timeout).toEqual([4]);
    expect(r.byFile[SRC]).toMatchObject({ survived: [3], equivalent: [2] });
    const md = readFileSync(summary, "utf8");
    expect(md).toContain("Mutation score 66.7% (killed + timeout over killed + timeout + survived)");
    expect(md).toContain("all 1 related test files");
    expect(md).toContain("| killed | test/a.test.ts › lt |");
    expect(md).not.toContain("IN PROGRESS");
    // --fail-on-survivor turns the one survivor that is not allow-listed into exit 1.
    const again = stub([
      { status: "pass" },
      { status: "fail" },
      { status: "pass" },
      { status: "pass" },
      { status: "pass" },
    ]);
    expect(
      await main(argv("--allow", "allow.json", "--fail-on-survivor"), { root: repo, run: again.run, ...quiet }),
    ).toBe(1);
    rmSync(join(repo, "allow.json"));
  });

  it("a red baseline skips the file's mutants instead of calling them killed", async () => {
    const { run, seen } = stub([{ status: "fail", killer: "test/a.test.ts › lt" }]);
    expect(await main(argv(), { root: repo, run, ...quiet })).toBe(0);
    expect(seen).toEqual([A]);
    expect(verdicts()).toEqual(["skipped", "skipped", "skipped", "skipped"]);
    expect(report().results[0].reason).toBe("baseline fail");
  });

  it("starts no run once the budget is spent; the rest are `not run (budget)`", async () => {
    let clock = 0;
    const { run, seen } = stub([{ status: "pass" }, { status: "fail" }], () => {
      clock += 40_000;
    });
    expect(await main(argv("--budget-minutes", "1"), { root: repo, run, now: () => clock, ...quiet })).toBe(0);
    expect(seen).toHaveLength(2);
    expect(verdicts()).toEqual(["killed", "not run (budget)", "not run (budget)", "not run (budget)"]);
  });

  it("a runner failure midway leaves the report so far and the original bytes", async () => {
    rmSync(join(repo, "report.json"), { force: true });
    const { run } = stub([{ status: "pass" }, { status: "fail" }, new Error("boom")]);
    await expect(main(argv(), { root: repo, run, ...quiet })).rejects.toThrow("boom");
    expect(verdicts()).toEqual(["killed", "interrupted", "not run", "not run"]);
    expect(report().results[1].reason).toMatch(/boom/);
    expect(bytes().equals(Buffer.from(A, "utf8"))).toBe(true);
  });

  describe("the real runner, against a fake vitest", () => {
    let fake = "";
    const bin = (body: string) => {
      mkdirSync(join(fake, "node_modules", "vitest"), { recursive: true });
      writeFileSync(join(fake, "node_modules", "vitest", "vitest.mjs"), body);
    };
    beforeAll(() => {
      fake = mkdtempSync(join(tmpdir(), "archlang-mutants-fake-"));
    });
    afterAll(() => rmSync(fake, { recursive: true, force: true }));

    it("reads the kill from the JSON report", async () => {
      bin(
        [
          'import { writeFileSync } from "node:fs";',
          'const out = process.argv.find((a) => a.startsWith("--outputFile.json=")).slice(18);',
          'const name = process.cwd() + "/test/x.test.ts";',
          'const failed = { status: "failed", fullName: "x fails" };',
          'writeFileSync(out, JSON.stringify({ testResults: [{ name, status: "failed", assertionResults: [failed] }] }));',
          "process.exit(1);",
        ].join("\n"),
      );
      expect(await runVitest(["test/x.test.ts"], 30, fake)).toMatchObject({
        status: "fail",
        killer: "test/x.test.ts › x fails",
      });
    });

    it("kills a run past its timeout", { timeout: 60_000 }, async () => {
      bin("setTimeout(() => {}, 60_000);\n");
      const r = await runVitest([], 1, fake);
      expect(r.status).toBe("timeout");
      expect(r.seconds).toBeLessThan(5);
    });

    it("a process that cannot start is `error`, not a crash", async () => {
      const missing = join(fake, "no-such-node-binary");
      expect(existsSync(missing)).toBe(false);
      const r = await runVitest([], 5, fake, missing);
      expect(r.status).toBe("error");
      expect(r.reason).toMatch(/cannot run vitest/);
    });
  });
});
