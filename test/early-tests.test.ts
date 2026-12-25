/** The train-only failures, reported earlier: the Windows pick, the read-only guards, whose line each hit is, a new guard on the open PRs, the long-test hint. */

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
// @ts-expect-error — a zero-dep .mjs script with no type declarations.
import * as early from "../scripts/early-tests.mjs";
// @ts-expect-error — a zero-dep .mjs script with no type declarations.
import Reporter from "../scripts/early-tests/reporter.mjs";
// @ts-expect-error — a zero-dep .mjs script with no type declarations.
import * as fresh from "../scripts/new-guards.mjs";
import { LONG_STRETCH_MS, longestStretch, noteTurn, startStretch, stretchHint } from "./helpers/event-loop.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const FILES: string[] = early.trackedFiles(ROOT);
type Failure = { file: string; test: string; message: string; diff: string };
type Hit = { path: string; line: number; text: string };

const temps: string[] = [];
afterAll(() => {
  for (const d of temps) rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

/** A throwaway repository: `commit` writes files and returns the new SHA. */
function repo() {
  const dir = mkdtempSync(join(tmpdir(), "early-tests-test-"));
  temps.push(dir);
  const git = (...args: string[]) =>
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd: dir, encoding: "utf8" }).trim();
  git("init", "-q", "-b", "main");
  for (const [k, v] of [
    ["core.autocrlf", "false"],
    ["commit.gpgsign", "false"],
    ["gc.auto", "0"],
    ["maintenance.auto", "false"],
  ] as const)
    git("config", k, v);
  const commit = (files: Record<string, string>) => {
    for (const [f, text] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, f)), { recursive: true });
      writeFileSync(join(dir, f), text);
    }
    git("add", "-A");
    git("commit", "-q", "-m", "c");
    return git("rev-parse", "HEAD");
  };
  return { dir, git, commit };
}

describe("the tests an ordinary PR runs on Windows", () => {
  const pick = (changed: string[], files = FILES, durations = {}, max?: number) =>
    early.windowsTests(ROOT, changed, files, durations, max) as {
      picked: { file: string; why: string }[];
      cut: string[];
    };

  it("picks the two files whose Windows failure first showed on a train, and not a test that only reads", () => {
    const { picked } = pick(["test/merge-train.test.ts", "test/dist-lock.test.ts", "test/brand-assets.test.ts"]);
    expect(picked.map((p) => p.file).sort()).toEqual(["test/dist-lock.test.ts", "test/merge-train.test.ts"]);
  });

  it("reads code, not comments; a source or a helper alone starts nothing", () => {
    expect(early.windowsReason('import { spawn } from "node:child_process";')).toBe("starts a process");
    expect(early.windowsReason('import { rmSync } from "node:fs";\nrmSync(dir, { recursive: true });')).toBe(
      "deletes files or folders",
    );
    expect(early.windowsReason('// import { spawn } from "node:child_process";\nconst rm = 1;')).toBeUndefined();
    expect(pick(["scripts/merge-train.mjs", "test/helpers/cli.ts", "src/index.ts"])).toEqual({ picked: [], cut: [] });
  });

  it("follows the helpers a test imports, and names the one that starts the process", () => {
    const r = repo();
    r.commit({
      "test/a.test.ts": 'import { run } from "./helpers/run.js";\nrun();\n',
      "test/helpers/run.ts": 'import { execFileSync } from "node:child_process";\nexport const run = () => 1;\n',
    });
    expect(early.windowsTests(r.dir, ["test/a.test.ts"], early.trackedFiles(r.dir), {}).picked).toEqual([
      { file: "test/a.test.ts", why: "starts a process via test/helpers/run.ts" },
    ]);
  });

  it("stays within its seconds, cheapest first, and always runs one", () => {
    const [a, b, c] = ["test/dist-lock.test.ts", "test/merge-train.test.ts", "test/sync-main.test.ts"] as const;
    const secs = { [a]: 400, [b]: 500, [c]: 20 };
    expect(pick([a, b, c], FILES, secs)).toMatchObject({ picked: [{ file: c }], cut: [a, b] });
    expect(pick([a, b], FILES, secs)).toMatchObject({ picked: [{ file: a }], cut: [b] });
    expect(pick([a, b, c], FILES, secs, 1000).cut).toEqual([]);
  });
});

describe("the read-only guards", () => {
  const guards = (early.readOnlyGuards(ROOT, FILES) as { file: string }[]).map((g) => g.file);

  it("holds the two whose failure first showed on a train, and no test that is slow or compiles", () => {
    expect(guards).toContain("test/ci-proven.test.ts");
    expect(guards).toContain("test/no-argument-spread.test.ts");
    for (const slow of ["test/gate-select.test.ts", "test/merge-train.test.ts", "test/golden.test.ts"])
      expect(guards).not.toContain(slow);
  });

  it("stays an early check: under a minute and a half of recorded seconds on one worker", () => {
    const secs = (early.readOnlyGuards(ROOT, FILES) as { secs: number | null }[]).reduce(
      (s, g) => s + (g.secs ?? 1),
      0,
    );
    expect(secs).toBeLessThan(90);
  });

  const failure = (file: string): Failure => ({ file, test: "t", message: "m", diff: "" });

  it("runs a failed file once more alone, so a timeout on a busy machine is no verdict", () => {
    const calls: [string[], number][] = [];
    const run = (_: string, list: string[], forks: number) => {
      calls.push([list, forks]);
      const failures = calls.length === 1 ? ["test/a.test.ts", "test/b.test.ts"] : ["test/b.test.ts"];
      return { failures: failures.map(failure), unloaded: [] };
    };
    const r = early.runGuards(ROOT, ["test/a.test.ts", "test/b.test.ts", "test/c.test.ts"], run);
    expect(r).toMatchObject({ ran: 3, failures: [{ file: "test/b.test.ts" }] });
    expect(calls).toEqual([
      [["test/a.test.ts", "test/b.test.ts", "test/c.test.ts"], 3],
      [["test/a.test.ts", "test/b.test.ts"], 1],
    ]);
  });

  it("says why nothing ran: no guards, or no result", () => {
    expect(early.runGuards(ROOT, [])).toMatchObject({ ran: 0, why: "this tree has none" });
    expect(early.runGuards(ROOT, ["test/a.test.ts"], () => null)).toMatchObject({
      ran: 0,
      why: "vitest gave no result",
    });
  });

  it("the reporter keeps every line of a failure's list, and tells a file that did not load apart", () => {
    const dir = mkdtempSync(join(tmpdir(), "early-tests-test-"));
    temps.push(dir);
    const saved = process.env.EARLY_TESTS_OUT;
    process.env.EARLY_TESTS_OUT = join(dir, "out.json");
    try {
      const diff = `- []\n+ [\n${Array.from({ length: 60 }, (_, i) => `+   "x.ts:${i + 1} f",`).join("\n")}\n+ ]`;
      const reporter = new Reporter();
      reporter.onInit({ config: { root: dir } });
      reporter.onFinished([
        {
          filepath: join(dir, "test", "a.test.ts"),
          tasks: [
            {
              type: "suite",
              name: "s",
              tasks: [
                { type: "test", name: "ok", result: { state: "pass" } },
                { type: "test", name: "bad", result: { state: "fail", errors: [{ message: "[ …(60) ]", diff }] } },
              ],
            },
          ],
        },
        {
          filepath: join(dir, "test", "b.test.ts"),
          tasks: [],
          result: { state: "fail", errors: [{ message: "Cannot find package 'x'\nat y" }] },
        },
      ]);
      const out = JSON.parse(readFileSync(join(dir, "out.json"), "utf8"));
      expect(out.failures).toEqual([{ file: "test/a.test.ts", test: "s > bad", message: "[ …(60) ]", diff }]);
      expect(out.unloaded).toEqual([{ file: "test/b.test.ts", message: "Cannot find package 'x'" }]);
      expect(early.receivedLines(out.failures[0]).filter((l: string) => l.includes(".ts:"))).toHaveLength(60);
    } finally {
      if (saved === undefined) delete process.env.EARLY_TESTS_OUT;
      else process.env.EARLY_TESTS_OUT = saved;
    }
  });
});

describe("what a failure points at, and whose it is", () => {
  it("lists every file:line of the received side, a second one on the same line included", () => {
    const diff = [
      "- Expected",
      "+ Received",
      '- "gone.ts:1 f",',
      '+   "a/x.ts:2 Math.min",',
      '+   "a/x.ts:2 Math.max",',
      '+   "scripts/y.mjs:7 z",',
    ].join("\n");
    const hits: Hit[] = early.hitsOf(
      { file: "test/g.test.ts", test: "t", message: "m", diff },
      ["src/a/x.ts", "scripts/y.mjs"],
      () => "",
    );
    expect(hits).toEqual([
      { path: "src/a/x.ts", line: 2, text: "Math.min" },
      { path: "src/a/x.ts", line: 2, text: "Math.max" },
      { path: "scripts/y.mjs", line: 7, text: "z" },
    ]);
  });

  it("finds a named step in the workflow the guard reads", () => {
    const text: Record<string, string> = {
      "test/g.test.ts": 'read("../.github/workflows/ci.yml")',
      ".github/workflows/ci.yml": "jobs:\n  e2e:\n    steps:\n      - name: Build hosted MCP Worker\n",
    };
    const diff = '+ Received\n+   "e2e: Build hosted MCP Worker": "env.X",';
    expect(
      early.hitsOf({ file: "test/g.test.ts", test: "t", message: "", diff }, Object.keys(text), (f: string) => text[f]),
    ).toEqual([{ path: ".github/workflows/ci.yml", line: 4, text: "Build hosted MCP Worker" }]);
  });

  /** `main` with one line, then two members that each add a file and one that changes the guard, merged in turn. */
  const train = () => {
    const r = repo();
    const base = r.commit({ "src/m.ts": "old\n", "test/g.test.ts": 'read("../src/m.ts")\n' });
    const members = [1, 2].map((number) => {
      r.git("checkout", "-q", "-b", `pr${number}`, base);
      const files: Record<string, string> = { [`src/p${number}.ts`]: "ok\nbad\n" };
      if (number === 2) files["test/g.test.ts"] = 'read("../src/m.ts") // stricter\n';
      return { number, pinned: r.commit(files) };
    });
    r.git("checkout", "-q", "-b", "train/x", base);
    for (const m of members) r.git("merge", "-q", "--no-ff", "-m", "merge", m.pinned);
    return { ...r, base, members };
  };

  it("names the member that wrote each line, main for an old one, and who changed the guard", () => {
    const t = train();
    const report: string[] = early.guardReport(
      t.dir,
      [{ file: "test/g.test.ts", test: "scan", message: "m", diff: '+ "p1.ts:2 a"\n+ "p2.ts:2 b"\n+ "m.ts:1 c"' }],
      t,
    );
    expect(report).toEqual([
      "test/g.test.ts > scan (this guard: changed by #2)",
      "  #1  src/p1.ts:2  a",
      "  #2  src/p2.ts:2  b",
      "  main  src/m.ts:1  c",
    ]);
  });

  it("without a line to name, gives the message and who changed what the guard reads", () => {
    const t = train();
    writeFileSync(join(t.dir, "src/m.ts"), "new\n");
    const third = t.commit({ "src/m.ts": "new\n" });
    const report: string[] = early.guardReport(
      t.dir,
      [{ file: "test/g.test.ts", test: "scan", message: "expected 3 to be 2", diff: "" }],
      { base: t.base, members: [...t.members, { number: 3, pinned: third }] },
    );
    expect(report).toEqual([
      "test/g.test.ts > scan (this guard: changed by #2)",
      "  expected 3 to be 2",
      "  it reads src/m.ts, changed by #3",
    ]);
  });
});

describe("a guard new to main, on the open PRs", () => {
  it("finds the read-only guards a push adds or changes, and no other test", () => {
    const r = repo();
    const scan =
      'import { readdirSync, readFileSync } from "node:fs";\nreaddirSync("src").map((f) => readFileSync(f));\n';
    const before = r.commit({ "test/old.test.ts": scan, "test/kept.test.ts": scan, "src/a.ts": "" });
    const sha = r.commit({
      "test/old.test.ts": `${scan}// changed\n`,
      "test/new.test.ts": scan,
      "test/unit.test.ts": 'import { compile } from "../src/index.js";\ncompile("");\n',
    });
    expect(fresh.newGuards(r.dir, before, sha)).toEqual(["test/new.test.ts", "test/old.test.ts"]);
    expect(fresh.newGuards(r.dir, sha, sha)).toEqual([]);
  });

  it("judges each PR merged with main: a conflicting file is main's and named, the PR's lines are its own", () => {
    const r = repo();
    const base = r.commit({ "src/a.ts": "a\n", "CHANGELOG.md": "x\n" });
    r.git("checkout", "-q", "-b", "p");
    const pr = r.commit({ "src/b.ts": "bad\n", "CHANGELOG.md": "theirs\n" });
    r.git("checkout", "-q", "-b", "clean", base);
    const clean = r.commit({ "src/c.ts": "fine\n" });
    r.git("checkout", "-q", "main");
    const sha = r.commit({ "src/a.ts": "a2\n", "CHANGELOG.md": "ours\n", "test/g.test.ts": "guard\n" });
    const seen: string[] = [];
    const run = (wt: string, guards: string[]) => {
      expect(guards).toEqual(["test/g.test.ts"]);
      seen.push(readFileSync(join(wt, "CHANGELOG.md"), "utf8") + readFileSync(join(wt, "src/a.ts"), "utf8"));
      const bad = existsSync(join(wt, "src/b.ts"));
      return {
        ran: 1,
        unloaded: [],
        failures: bad ? [{ file: "test/g.test.ts", test: "scan", message: "", diff: '+ "b.ts:1 f"' }] : [],
      };
    };
    const prs = [
      { number: 7, sha: pr },
      { number: 8, sha: clean },
      { number: 9, sha: "f".repeat(40) },
    ];
    const rows = fresh.scan(r.dir, { sha, guards: ["test/g.test.ts"], prs, run });
    expect(rows[0]).toEqual({
      number: 7,
      head: pr,
      conflicts: ["CHANGELOG.md"],
      report: ["test/g.test.ts > scan (this guard: main's)", "  #7  src/b.ts:1  f"],
    });
    expect(rows[1]).toEqual({ number: 8, head: clean, conflicts: [], report: [] });
    // One PR that cannot be read stops no other.
    expect(rows[2]).toMatchObject({ number: 9, error: expect.any(String) });
    expect(seen).toEqual(["ours\na2\n", "ours\na2\n"]);
    // No worktree, branch or index change stays behind.
    expect(r.git("worktree", "list").split("\n")).toHaveLength(1);
    expect(r.git("status", "--porcelain")).toBe("");
  });

  it("scans this repository's PRs into main only: no fork, no other base, no train", () => {
    const pr = (number: number, ref: string, full_name = "o/r", base = "main") => ({
      number,
      base: { ref: base },
      head: { ref, repo: { full_name } },
    });
    const all = [pr(1, "a"), pr(2, "a", "fork/r"), pr(3, "a", "o/r", "other"), pr(4, "train/1"), { number: 5 }];
    expect(fresh.scannable(all, "o/r").map((p: { number: number }) => p.number)).toEqual([1]);
  });

  const results = (rows: unknown[]) => ({ sha: "s", guards: ["test/g.test.ts"], rows });

  it("comments only on a PR with a hit, edits its own comment, and leaves a person's alone", async () => {
    const calls: string[] = [];
    const mine = { id: 5, user: { type: "Bot" }, body: `${fresh.MARKER}\nold` };
    const quoted = { id: 4, user: { type: "User" }, body: `${fresh.MARKER}\nquoted` };
    const api = async (method: string, path: string) => {
      calls.push(`${method} ${path}`);
      return path.includes("/issues/7/") ? [quoted, mine] : [quoted];
    };
    const rows = [
      { number: 7, head: "h", report: ["x"] },
      { number: 8, head: "h", report: ["x"] },
      { number: 9, head: "h", report: [] },
      { number: 10, head: "h", error: "e" },
      { number: "11/../1", head: "h", report: ["x"] },
    ];
    expect(await fresh.post(api, "o/r", results(rows))).toEqual([7, 8]);
    expect(calls.filter((c) => !c.startsWith("GET"))).toEqual([
      "PATCH /repos/o/r/issues/comments/5",
      "POST /repos/o/r/issues/8/comments",
    ]);
  });

  it("a report cannot leave its code block, and is capped", () => {
    const report = ["```\n@someone <img>", ...Array.from({ length: 150 }, () => "x".repeat(1000))];
    const body: string = fresh.commentBody({ number: 7, head: "h", conflicts: [], report }, results([]));
    expect(body.match(/```/g)).toHaveLength(2);
    expect(body).toContain("… and 51 more lines");
    expect(body.length).toBeLessThan(60_000);
  });

  it("new-guards.yml: the job that runs the PRs' code cannot write, the job that writes runs none of it", () => {
    const yml = readFileSync(join(ROOT, ".github/workflows/new-guards.yml"), "utf8").replace(/\r\n/g, "\n");
    const [scan, comment] = [
      yml.slice(yml.indexOf("\n  scan:"), yml.indexOf("\n  comment:")),
      yml.slice(yml.indexOf("\n  comment:")),
    ];
    expect(scan).toContain("new-guards.mjs scan");
    expect(scan).not.toMatch(/: write|cache:|secrets\./);
    expect(scan).toContain("persist-credentials: false");
    expect(comment).toContain("pull-requests: write");
    expect(comment).toContain("new-guards.mjs post");
    expect(comment).not.toMatch(/npm ci|vitest|new-guards\.mjs scan|contents: write/);
  });
});

describe("the hint for a test that holds the event loop", () => {
  it("names the test, its seconds and the way out, from half the worker's limit on", () => {
    expect(stretchHint("test/a.test.ts", "slow", LONG_STRETCH_MS - 1)).toBeUndefined();
    const hint = stretchHint("test/a.test.ts", "slow", 41_234);
    for (const part of ["test/a.test.ts > slow", "41.2 s", "settleWorkerRpc()", "test/helpers/event-loop.ts"])
      expect(hint).toContain(part);
  });

  it("measures the longest stretch without a turn, not the test's whole time", () => {
    startStretch(0);
    noteTurn(20_000);
    noteTurn(45_000);
    expect(longestStretch(50_000)).toBe(25_000);
    expect(longestStretch(90_000)).toBe(45_000);
    startStretch(100_000);
    expect(longestStretch(100_001)).toBe(1);
    startStretch();
  });
});
