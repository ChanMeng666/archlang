/** scripts/gen-test-durations.mjs: merging and median-of-runs into the duration table, and what it refuses. */

import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
// @ts-expect-error — a zero-dep .mjs script with no type declarations.
import { median, mergeTables, readRun, refusal } from "../scripts/gen-test-durations.mjs";

const SCRIPT = resolve(__dirname, "../scripts/gen-test-durations.mjs");
type Table = Record<string, number>;

describe("median", () => {
  it("is the middle value, the mean of the two middles for an even count, to 0.1", () => {
    expect(median([162.7, 53.5, 75.8])).toBe(75.8);
    expect(median([87.3, 136.5, 153.4])).toBe(136.5);
    expect(median([1, 2])).toBe(1.5);
    expect(median([0.12, 0.14])).toBe(0.1);
    expect(median([4])).toBe(4);
  });
});

describe("refusal", () => {
  it("refuses a vitest JSON report and anything but an object, and passes a map", () => {
    expect(refusal({ testResults: [] })).toMatch(/JSON report.*import and collect/);
    expect(refusal([1, 2])).toBeDefined();
    expect(refusal(null)).toBeDefined();
    expect(refusal(3)).toBeDefined();
    expect(refusal({ "test/a.test.ts": 1 })).toBeUndefined();
  });
});

describe("mergeTables", () => {
  const exists = (f: string) => !f.includes("deleted");
  const old: Table = { "test/a.test.ts": 1, "test/b.test.ts": 2, "test/deleted.test.ts": 3, "test/kept.test.ts": 4 };

  it("replaces the rows the runs have, keeps the rest while the file exists, drops deleted files", () => {
    const { table, rows, kept, dropped } = mergeTables({
      old,
      runs: [{ "test/b.test.ts": 9, "test/new.test.ts": 5 }],
      exists,
    });
    expect(table).toEqual({ "test/a.test.ts": 1, "test/b.test.ts": 9, "test/kept.test.ts": 4, "test/new.test.ts": 5 });
    expect(Object.keys(table)).toEqual(Object.keys(table).sort());
    expect([rows, kept, dropped]).toEqual([2, 2, 1]);
  });

  it("without --median a later run wins; with it each file gets the median of the runs that have it", () => {
    const runs: Table[] = [
      { "test/a.test.ts": 162.7, "test/b.test.ts": 10 },
      { "test/a.test.ts": 53.5, "test/b.test.ts": 30 },
      { "test/a.test.ts": 75.8 },
    ];
    expect(mergeTables({ runs, exists }).table).toEqual({ "test/a.test.ts": 75.8, "test/b.test.ts": 30 });
    expect(mergeTables({ runs, exists, useMedian: true }).table).toEqual({
      "test/a.test.ts": 75.8,
      "test/b.test.ts": 20,
    });
  });

  it("ignores a value that is not a finite number >= 0, and forgets a dropped file's row everywhere", () => {
    const runs = [{ "test/a.test.ts": -1, "test/b.test.ts": Number.NaN, "test/c.test.ts": "7" as unknown as number }];
    expect(mergeTables({ old: { "test/a.test.ts": 1 }, runs, exists }).table).toEqual({ "test/a.test.ts": 1 });
    const drop = ["test/a.test.ts"];
    expect(mergeTables({ old, runs: [{ "test/a.test.ts": 5 }], exists, drop }).table).not.toHaveProperty(
      "test/a.test.ts",
    );
  });
});

describe("the command", () => {
  let dir = "";
  const run = (...args: string[]) => {
    try {
      return {
        code: 0,
        out: execFileSync(process.execPath, [SCRIPT, ...args], { cwd: dir, encoding: "utf8", stdio: "pipe" }),
      };
    } catch (e) {
      const err = e as { status: number; stderr: string };
      return { code: err.status, out: err.stderr };
    }
  };
  const write = (p: string, v: unknown) => {
    mkdirSync(join(dir, p, ".."), { recursive: true });
    writeFileSync(join(dir, p), JSON.stringify(v));
  };
  const shard = (r: string, n: number) => `${r}/test-durations-${n}/test-durations-${n}.json`;
  /** `args` is refused with a message matching `why`, and the table is left as it was. */
  const refused = (why: RegExp, ...args: string[]) => {
    write("t.json", { "test/c.test.ts": 1 });
    const r = run("-o", "t.json", ...args);
    expect(r, args.join(" ")).toMatchObject({ code: 2, out: expect.stringMatching(why) });
    expect(table()).toEqual({ "test/c.test.ts": 1 });
  };
  const table = () => JSON.parse(readFileSync(join(dir, "t.json"), "utf8")) as Table;

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "gen-test-durations-"));
    for (const f of ["a", "b", "c"]) write(`test/${f}.test.ts`, "");
    // Two runs of seven shards each, as `gh run download -D <dir>` lays them out.
    for (const r of ["r1", "r2"]) for (let n = 1; n <= 7; n++) write(shard(r, n), {});
    write(shard("r1", 1), { "test/a.test.ts": 10 });
    write(shard("r1", 2), { "test/b.test.ts": 4 });
    write(shard("r2", 1), { "test/a.test.ts": 20, "test/b.test.ts": 6 });
    write("r3.json", { "test/a.test.ts": 90 });
    write("report.json", { testResults: [] });
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("reads a directory as one run, recursively, and takes the median of the runs", () => {
    write("t.json", { "test/c.test.ts": 1, "test/gone.test.ts": 2 });
    expect(run("-o", "t.json", "--median", "r1", "r2", "r3.json").code).toBe(0);
    // a: median(10, 20, 90) = 20; b: median(4, 6) = 5; c kept; gone dropped.
    expect(table()).toEqual({ "test/a.test.ts": 20, "test/b.test.ts": 5, "test/c.test.ts": 1 });
    expect(readRun(join(dir, "r1"))).toEqual({ "test/a.test.ts": 10, "test/b.test.ts": 4 });
  });

  it.each(["windows", "node18"])(
    "refreshes the %s table from complete runs of that platform",
    (platform) => {
      const out = `test/.ci.durations.${platform}.json`;
      const runs = [`${platform}-1`, `${platform}-2`, `${platform}-3`];
      const part = (run: string, n: number) => {
        const name = `${platform}-test-durations-${n}`;
        return `${run}/${name}/${name}.json`;
      };
      for (const [i, run] of runs.entries()) {
        for (let n = 1; n <= 7; n++) write(part(run, n), { [`test/${n}.test.ts`]: [10, 90, 20][i]! + n });
      }
      const result = run("-o", out, "--median", ...runs);
      expect(result.code, result.out).toBe(0);
      expect(result.out).not.toContain("budget check:");
      const table = JSON.parse(readFileSync(join(dir, out), "utf8"));
      expect(Object.keys(table)).toHaveLength(7);
      for (let n = 1; n <= 7; n++) expect(table[`test/${n}.test.ts`]).toBe(20 + n);

      const partial = `${platform}-partial`;
      for (let n = 1; n < 7; n++) write(part(partial, n), {});
      expect(() => readRun(join(dir, partial))).toThrow(/shard map 7 of 7 is missing/);
      expect(() => readRun(join(dir, runs[0]!), "test/.ci.durations.json")).toThrow(/platform/);
      const mixed = run("-o", out, "--median", runs[0]!, "r1");
      expect(mixed).toMatchObject({ code: 2, out: expect.stringMatching(/platform/) });
      expect(JSON.parse(readFileSync(join(dir, out), "utf8"))).toEqual(table);
      write(shard(partial, 7), {});
      expect(() => readRun(join(dir, partial))).toThrow(/platform/);
    },
    30_000,
  );

  it("only accepts Node 22 artifacts for the quick table", () => {
    const quick = "test/.durations.json";
    const old = { "test/c.test.ts": 1 };
    write(quick, old);
    expect(readRun(join(dir, "r1"), quick)).toEqual({ "test/a.test.ts": 10, "test/b.test.ts": 4 });
    const windows = "windows-test-durations-1.json";
    const node18 = "node18-test-durations-1.json";
    write(windows, { "test/a.test.ts": 5 });
    write(node18, { "test/b.test.ts": 6 });
    for (const file of [windows, node18, "r3.json"]) {
      expect(() => readRun(join(dir, file), quick)).toThrow(/node22/);
    }
    expect(run("-o", quick, windows)).toMatchObject({ code: 2, out: expect.stringMatching(/node22/) });
    expect(JSON.parse(readFileSync(join(dir, quick), "utf8"))).toEqual(old);
  }, 30_000);

  it("rejects mixed platforms across --median runs even when the output has no platform", () => {
    const windows = "w/windows-test-durations-1.json";
    const node18 = "n/node18-test-durations-1.json";
    write(windows, { "test/a.test.ts": 3 });
    write(node18, { "test/a.test.ts": 7 });
    refused(/platform/, "--median", windows, node18);
    refused(/platform/, "--median", "r1", windows);
  }, 30_000);

  it("requires -o: the old `<report> <out>` form is a usage error that leaves the table alone", () => {
    write("t.json", { "test/c.test.ts": 1 });
    const r = run("r3.json", "t.json");
    expect(r.code).toBe(2);
    expect(r.out).toMatch(/usage/);
    expect(table()).toEqual({ "test/c.test.ts": 1 });
  });

  it("refuses the table as an input, a JSON report, and --drop without a file", () => {
    write("t.json", { "test/c.test.ts": 1 });
    expect(run("-o", "t.json", "t.json").code).toBe(2);
    const r = run("-o", "t.json", "report.json");
    expect(r.code).toBe(2);
    expect(r.out).toMatch(/JSON report/);
    expect(run("-o", "t.json", "r3.json", "--drop").code).toBe(2);
    expect(table()).toEqual({ "test/c.test.ts": 1 });
  });

  it("--median refuses a single run, and one run named twice", () => {
    refused(/two or more different runs/, "--median", "r1");
    refused(/two or more different runs/, "--median", "r1", "./r1/");
    refused(/two or more different runs/, "--median", "r1", "r2", "r1");
    refused(/usage/, "--median");
  });

  it("refuses the parent directory of several runs, which would read as one run", () => {
    for (const r of ["x", "y"])
      for (let n = 1; n <= 7; n++) write(shard(`runs/${r}`, n), { [`test/s${n}.test.ts`]: 1 });
    refused(/both time test\/s1\.test\.ts; name one directory per run/, "runs");
    refused(/both time/, "--median", "runs", "r1");
    // One run below a parent is still one run.
    write("t.json", {});
    write("one/deep/test-durations.json", { "test/a.test.ts": 3 });
    expect(run("-o", "t.json", "one").code).toBe(0);
    expect(table()).toEqual({ "test/a.test.ts": 3 });
  });

  it("refuses a run directory that lacks a shard, the last one included; its map files by name still merge", () => {
    for (const gone of [1, 4, 7]) {
      for (let n = 1; n <= 7; n++) if (n !== gone) write(shard(`short${gone}`, n), { [`test/s${n}.test.ts`]: 1 });
      refused(new RegExp(`shard map ${gone} of 7 is missing`), `short${gone}`);
    }
    write("t.json", { "test/c.test.ts": 1 });
    expect(run("-o", "t.json", shard("r1", 1)).code).toBe(0);
    expect(table()).toEqual({ "test/a.test.ts": 10, "test/c.test.ts": 1 });
  });

  it("refuses a run directory that holds the output", () => {
    write("t.json", { "test/c.test.ts": 1 });
    const r = run("-o", "t.json", ".");
    expect(r).toMatchObject({ code: 2, out: expect.stringMatching(/holds the output t\.json/) });
    expect(table()).toEqual({ "test/c.test.ts": 1 });
  });

  it("refuses a --drop that names no row, saying how to write a backslash path", () => {
    refused(/no such row; write the path with \/ separators/, "--drop", "test\\a.test.ts", "r3.json");
    refused(/no such row\n/, "--drop", "test/typo.test.ts", "r3.json");
  });

  it("a CI refresh leaves --check pricing the quick table at both scales, including a missing pin", () => {
    execFileSync("git", ["init", "-q"], { cwd: dir });
    const clause = "test/clause-order-byte-identity.test.ts";
    const pin = "test/keep-digests.test.ts";
    write("src/lint.ts", "");
    write(clause, "");
    writeFileSync(join(dir, pin), 'import "../src/lint.js"; globSync("examples"); digest();');
    const table = { [clause]: 32 };
    write("test/.durations.json", table);
    const ci = { [clause]: 100, [pin]: 100 };
    write("slow.json", { [clause]: 120, [pin]: 150 });
    write("middle.json", ci);
    write("fast.json", { [clause]: 20, [pin]: 10 });
    const refresh = run("-o", "test/.ci.durations.json", "--median", "slow.json", "middle.json", "fast.json");
    expect(refresh.code, refresh.out).toBe(0);
    expect(refresh.out).not.toContain("budget check:");
    expect(JSON.parse(readFileSync(join(dir, "test/.ci.durations.json"), "utf8"))).toEqual(ci);
    const r = run("--check");
    expect(r.code, r.out).toBe(0);
    expect(r.out).toContain("Checking check:quick budgets against test/.durations.json");
    expect(JSON.parse(readFileSync(join(dir, "test/.ci.durations.json"), "utf8"))).toEqual(ci);
    expect(r.out).toContain(`x1 named src/clause-order.ts: ${clause} 32.0 s`);
    expect(r.out).toContain(`x1.3 named src/clause-order.ts: ${clause} 41.6 s`);
    expect(r.out).toContain(`x1.3 corpus pin: ${pin} 3.0 s (estimate)`);
    expect(JSON.parse(readFileSync(join(dir, "test/.durations.json"), "utf8"))).toEqual(table);
  }, 30_000);

  it("--drop forgets a row the runs and the table hold", () => {
    write("t.json", { "test/a.test.ts": 1, "test/c.test.ts": 1 });
    expect(run("-o", "t.json", "--drop", "test/a.test.ts", "r3.json").code).toBe(0);
    expect(table()).toEqual({ "test/c.test.ts": 1 });
  });
});
